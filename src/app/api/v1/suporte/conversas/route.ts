import { NextRequest, NextResponse } from 'next/server';
import { authenticateSistemaRequest } from '@/lib/api-auth';
import { query, withTransaction } from '@/lib/db';
import { notificarNovaMensagemSuporte } from '@/lib/evolution';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  const auth = await authenticateSistemaRequest(req);
  if ('error' in auth) return auth.error;

  try {
    const res = await query(
      `SELECT id, assunto, usuario_externo_nome, usuario_externo_email, status, prioridade,
              nao_lidas_cliente, ultima_mensagem_preview, ultima_mensagem_em, criado_em, fechado_em
       FROM public.suporte_conversas
       WHERE sistema_id = $1
       ORDER BY
         CASE WHEN status = 'RESOLVIDO' THEN 1 ELSE 0 END ASC,
         ultima_mensagem_em DESC
       LIMIT 30`,
      [auth.sistema.id]
    );

    const totalNaoLidas = res.rows.reduce(
      (acc, c) => acc + (c.status !== 'RESOLVIDO' ? Number(c.nao_lidas_cliente || 0) : 0),
      0
    );

    return NextResponse.json({
      ok: true,
      total_nao_lidas: totalNaoLidas,
      conversas: res.rows,
    });
  } catch (err) {
    console.error('[v1/suporte/conversas GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao listar conversas.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticateSistemaRequest(req);
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const assunto = String(body.assunto || 'Suporte').trim().slice(0, 160);
    const usuarioNome = String(body.usuario_nome || auth.sistema.cliente_nome || 'Cliente').trim().slice(0, 120);
    const usuarioEmail = body.usuario_email ? String(body.usuario_email).trim().slice(0, 150) : null;
    const mensagem = String(body.mensagem || '').trim();

    if (!mensagem) {
      return NextResponse.json({ ok: false, erro: 'Digite uma mensagem para iniciar o atendimento.' }, { status: 400 });
    }

    const result = await withTransaction(async (client) => {
      const convRes = await client.query(
        `INSERT INTO public.suporte_conversas
           (sistema_id, assunto, usuario_externo_nome, usuario_externo_email, status,
            nao_lidas_admin, nao_lidas_cliente, ultima_mensagem_preview, ultima_mensagem_em)
         VALUES ($1, $2, $3, $4, 'ABERTO', 1, 0, $5, CURRENT_TIMESTAMP)
         RETURNING *`,
        [auth.sistema.id, assunto, usuarioNome, usuarioEmail, mensagem.slice(0, 140)]
      );

      const msgRes = await client.query(
        `INSERT INTO public.suporte_mensagens
           (conversa_id, remetente_tipo, remetente_nome, conteudo)
         VALUES ($1, 'CLIENTE', $2, $3)
         RETURNING *`,
        [convRes.rows[0].id, usuarioNome, mensagem]
      );

      return { conversa: convRes.rows[0], mensagem: msgRes.rows[0] };
    });

    // Dispara notificação WhatsApp via Evolution API em background (sem expor conteúdo da mensagem)
    void notificarNovaMensagemSuporte({
      sistemaNome: auth.sistema.nome,
      usuarioNome,
      novaConversa: true,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    console.error('[v1/suporte/conversas POST]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao iniciar conversa de suporte.' }, { status: 500 });
  }
}

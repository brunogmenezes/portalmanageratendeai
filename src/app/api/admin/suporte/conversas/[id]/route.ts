import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { salvarAnexoSuporte } from '@/lib/uploads';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { id } = await context.params;
    const conversaId = Number(id);
    if (!Number.isInteger(conversaId) || conversaId <= 0) {
      return NextResponse.json({ ok: false, erro: 'ID de conversa inválido.' }, { status: 400 });
    }

    const convRes = await query(
      `SELECT c.*, s.nome AS sistema_nome, s.cliente_nome, s.url_sistema, s.whatsapp,
              s.plano_nome, s.valor_mensal, s.proximo_vencimento, s.status AS sistema_status
       FROM public.suporte_conversas c
       INNER JOIN public.sistemas s ON s.id = c.sistema_id
       WHERE c.id = $1`,
      [conversaId]
    );
    if (convRes.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Conversa não encontrada.' }, { status: 404 });
    }

    // Zerar não lidas do admin ao abrir o chat
    if (convRes.rows[0].nao_lidas_admin > 0) {
      await query(
        'UPDATE public.suporte_conversas SET nao_lidas_admin = 0 WHERE id = $1',
        [conversaId]
      );
      await query(
        `UPDATE public.suporte_mensagens
         SET lida_em = CURRENT_TIMESTAMP
         WHERE conversa_id = $1 AND remetente_tipo = 'CLIENTE' AND lida_em IS NULL`,
        [conversaId]
      );
    }

    const msgRes = await query(
      'SELECT * FROM public.suporte_mensagens WHERE conversa_id = $1 ORDER BY id ASC',
      [conversaId]
    );

    return NextResponse.json({
      ok: true,
      conversa: { ...convRes.rows[0], nao_lidas_admin: 0 },
      mensagens: msgRes.rows,
    });
  } catch (err) {
    console.error('[admin/suporte/conversas/:id GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao carregar mensagens.' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { id } = await context.params;
    const conversaId = Number(id);
    if (!Number.isInteger(conversaId) || conversaId <= 0) {
      return NextResponse.json({ ok: false, erro: 'ID de conversa inválido.' }, { status: 400 });
    }

    const contentType = req.headers.get('content-type') || '';
    let conteudo = '';
    let anexoUrl: string | null = null;
    let anexoNome: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      conteudo = String(formData.get('conteudo') || '').trim();
      const file = formData.get('anexo');
      if (file && file instanceof File && file.size > 0) {
        const saved = await salvarAnexoSuporte(file);
        anexoUrl = saved.url;
        anexoNome = saved.nome;
      }
    } else {
      const body = await req.json();
      conteudo = String(body.conteudo || '').trim();
    }

    if (!conteudo && !anexoUrl) {
      return NextResponse.json({ ok: false, erro: 'Digite uma mensagem ou envie um anexo.' }, { status: 400 });
    }

    const mensagem = await withTransaction(async (client) => {
      const convRes = await client.query(
        'SELECT id, status FROM public.suporte_conversas WHERE id = $1 FOR UPDATE',
        [conversaId]
      );
      if (convRes.rowCount === 0) {
        throw new Error('Conversa não encontrada.');
      }

      const ins = await client.query(
        `INSERT INTO public.suporte_mensagens
           (conversa_id, remetente_tipo, remetente_nome, admin_id, conteudo, anexo_url, anexo_nome)
         VALUES ($1, 'ADMIN', $2, $3, $4, $5, $6)
         RETURNING *`,
        [conversaId, auth.user.nome, auth.user.id, conteudo, anexoUrl, anexoNome]
      );

      const preview = conteudo || (anexoNome ? `📎 ${anexoNome}` : 'Anexo enviado');
      const nextStatus = convRes.rows[0].status === 'ABERTO' ? 'EM_ATENDIMENTO' : convRes.rows[0].status;

      await client.query(
        `UPDATE public.suporte_conversas
         SET status = $2,
             nao_lidas_admin = 0,
             nao_lidas_cliente = nao_lidas_cliente + 1,
             ultima_mensagem_preview = $3,
             ultima_mensagem_em = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [conversaId, nextStatus, preview.slice(0, 140)]
      );

      return ins.rows[0];
    });

    return NextResponse.json({ ok: true, mensagem }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao enviar mensagem.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { id } = await context.params;
    const conversaId = Number(id);
    const body = await req.json();

    const status = body.status ? String(body.status).toUpperCase() : null;
    const prioridade = body.prioridade ? String(body.prioridade).toUpperCase() : null;

    if (status && !['ABERTO', 'EM_ATENDIMENTO', 'RESOLVIDO'].includes(status)) {
      return NextResponse.json({ ok: false, erro: 'Status inválido.' }, { status: 400 });
    }
    if (prioridade && !['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'].includes(prioridade)) {
      return NextResponse.json({ ok: false, erro: 'Prioridade inválida.' }, { status: 400 });
    }

    const upd = await query(
      `UPDATE public.suporte_conversas
       SET status = COALESCE($2, status),
           prioridade = COALESCE($3, prioridade),
           fechado_em = CASE WHEN $2 = 'RESOLVIDO' THEN CURRENT_TIMESTAMP WHEN $2 IN ('ABERTO', 'EM_ATENDIMENTO') THEN NULL ELSE fechado_em END
       WHERE id = $1
       RETURNING *`,
      [conversaId, status, prioridade]
    );

    if (upd.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Conversa não encontrada.' }, { status: 404 });
    }

    if (status) {
      const label =
        status === 'RESOLVIDO'
          ? 'Atendimento marcado como resolvido.'
          : status === 'EM_ATENDIMENTO'
            ? `${auth.user.nome} assumiu o atendimento.`
            : 'Atendimento reaberto.';
      await query(
        `INSERT INTO public.suporte_mensagens (conversa_id, remetente_tipo, remetente_nome, admin_id, conteudo)
         VALUES ($1, 'SISTEMA', 'Sistema', $2, $3)`,
        [conversaId, auth.user.id, label]
      );
    }

    return NextResponse.json({ ok: true, conversa: upd.rows[0] });
  } catch (err) {
    console.error('[admin/suporte/conversas/:id PATCH]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao atualizar conversa.' }, { status: 500 });
  }
}

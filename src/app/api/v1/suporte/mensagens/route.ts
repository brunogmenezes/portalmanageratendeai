import { NextRequest, NextResponse } from 'next/server';
import { authenticateSistemaRequest } from '@/lib/api-auth';
import { query, withTransaction } from '@/lib/db';
import { notificarNovaMensagemSuporte } from '@/lib/evolution';
import { salvarAnexoSuporte } from '@/lib/uploads';

let suporteColEnsured = false;
async function ensureUsuarioExternoIdColumn() {
  if (suporteColEnsured) return;
  await query('ALTER TABLE public.suporte_conversas ADD COLUMN IF NOT EXISTS usuario_externo_id VARCHAR(80)');
  suporteColEnsured = true;
}

function conversaPertenceAoUsuario(
  conv: { usuario_externo_id?: string | null; usuario_externo_nome?: string | null },
  usuarioId: string,
  usuarioNome: string
): boolean {
  if (!usuarioId && !usuarioNome) return true;
  const convUid = String(conv.usuario_externo_id || '').trim();
  if (convUid !== '') {
    return usuarioId !== '' && convUid === usuarioId;
  }
  const convNome = String(conv.usuario_externo_nome || '').trim().toLowerCase();
  return usuarioNome !== '' && convNome === usuarioNome.trim().toLowerCase();
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  const auth = await authenticateSistemaRequest(req);
  if ('error' in auth) return auth.error;

  try {
    await ensureUsuarioExternoIdColumn();

    const conversaId = Number(req.nextUrl.searchParams.get('conversa_id') || 0);
    const usuarioId = (req.nextUrl.searchParams.get('usuario_id') || '').trim().slice(0, 80);
    const usuarioNome = (req.nextUrl.searchParams.get('usuario_nome') || '').trim().slice(0, 120);

    if (!Number.isInteger(conversaId) || conversaId <= 0) {
      return NextResponse.json({ ok: false, erro: 'Informe conversa_id válido.' }, { status: 400 });
    }

    const convRes = await query(
      'SELECT * FROM public.suporte_conversas WHERE id = $1 AND sistema_id = $2 LIMIT 1',
      [conversaId, auth.sistema.id]
    );
    if (convRes.rowCount === 0 || !conversaPertenceAoUsuario(convRes.rows[0], usuarioId, usuarioNome)) {
      return NextResponse.json({ ok: false, erro: 'Conversa não encontrada.' }, { status: 404 });
    }

    if (convRes.rows[0].nao_lidas_cliente > 0) {
      await query('UPDATE public.suporte_conversas SET nao_lidas_cliente = 0 WHERE id = $1', [conversaId]);
      await query(
        `UPDATE public.suporte_mensagens
         SET lida_em = CURRENT_TIMESTAMP
         WHERE conversa_id = $1 AND remetente_tipo = 'ADMIN' AND lida_em IS NULL`,
        [conversaId]
      );
    }

    const msgRes = await query(
      'SELECT * FROM public.suporte_mensagens WHERE conversa_id = $1 ORDER BY id ASC',
      [conversaId]
    );

    const baseUrl = (process.env.PORTAL_BASE_URL || '').replace(/\/+$/, '');
    const mensagens = msgRes.rows.map((m) => ({
      ...m,
      anexo_url_completa: m.anexo_url && baseUrl ? `${baseUrl}${m.anexo_url}` : m.anexo_url,
    }));

    return NextResponse.json({
      ok: true,
      conversa: { ...convRes.rows[0], nao_lidas_cliente: 0 },
      mensagens,
    });
  } catch (err) {
    console.error('[v1/suporte/mensagens GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao carregar mensagens.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticateSistemaRequest(req);
  if ('error' in auth) return auth.error;

  try {
    await ensureUsuarioExternoIdColumn();

    const contentType = req.headers.get('content-type') || '';
    let conversaId = 0;
    let conteudo = '';
    let usuarioId = '';
    let usuarioNome = auth.sistema.cliente_nome || 'Cliente';
    let anexoUrl: string | null = null;
    let anexoNome: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      conversaId = Number(formData.get('conversa_id') || 0);
      conteudo = String(formData.get('conteudo') || '').trim();
      usuarioId = String(formData.get('usuario_id') || '').trim().slice(0, 80);
      usuarioNome = String(formData.get('usuario_nome') || usuarioNome).trim().slice(0, 120);
      const file = formData.get('anexo');
      if (file && file instanceof File && file.size > 0) {
        const saved = await salvarAnexoSuporte(file);
        anexoUrl = saved.url;
        anexoNome = saved.nome;
      }
    } else {
      const body = await req.json();
      conversaId = Number(body.conversa_id || 0);
      conteudo = String(body.conteudo || '').trim();
      usuarioId = String(body.usuario_id || '').trim().slice(0, 80);
      usuarioNome = String(body.usuario_nome || usuarioNome).trim().slice(0, 120);
    }

    if (!conversaId) {
      return NextResponse.json({ ok: false, erro: 'Informe conversa_id.' }, { status: 400 });
    }
    if (!conteudo && !anexoUrl) {
      return NextResponse.json({ ok: false, erro: 'Digite uma mensagem ou envie um anexo.' }, { status: 400 });
    }

    const mensagem = await withTransaction(async (client) => {
      const convRes = await client.query(
        'SELECT * FROM public.suporte_conversas WHERE id = $1 AND sistema_id = $2 FOR UPDATE',
        [conversaId, auth.sistema.id]
      );
      if (convRes.rowCount === 0 || !conversaPertenceAoUsuario(convRes.rows[0], usuarioId, usuarioNome)) {
        throw new Error('Conversa não encontrada para este usuário.');
      }

      const ins = await client.query(
        `INSERT INTO public.suporte_mensagens
           (conversa_id, remetente_tipo, remetente_nome, conteudo, anexo_url, anexo_nome)
         VALUES ($1, 'CLIENTE', $2, $3, $4, $5)
         RETURNING *`,
        [conversaId, usuarioNome, conteudo, anexoUrl, anexoNome]
      );

      const preview = conteudo || (anexoNome ? `📎 ${anexoNome}` : 'Anexo enviado');
      // Reabrir automaticamente caso o cliente envie nova mensagem em conversa resolvida
      const novoStatus = convRes.rows[0].status === 'RESOLVIDO' ? 'ABERTO' : convRes.rows[0].status;
      const usuarioExternoIdFinal =
        String(convRes.rows[0].usuario_externo_id || '').trim() || usuarioId || null;

      await client.query(
        `UPDATE public.suporte_conversas
         SET status = $2,
             usuario_externo_id = $4,
             nao_lidas_admin = nao_lidas_admin + 1,
             nao_lidas_cliente = 0,
             ultima_mensagem_preview = $3,
             ultima_mensagem_em = CURRENT_TIMESTAMP,
             fechado_em = CASE WHEN $5::boolean THEN NULL ELSE fechado_em END
         WHERE id = $1`,
        [conversaId, novoStatus, preview.slice(0, 140), usuarioExternoIdFinal, novoStatus === 'ABERTO']
      );

      return ins.rows[0];
    });

    // Dispara notificação WhatsApp via Evolution API em background (sem expor conteúdo da mensagem)
    void notificarNovaMensagemSuporte({
      sistemaNome: auth.sistema.nome,
      usuarioNome,
      novaConversa: false,
    });

    return NextResponse.json({ ok: true, mensagem }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao enviar mensagem.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

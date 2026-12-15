import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { SistemaRow, calcularLicenca } from '@/lib/licenca';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const status = (req.nextUrl.searchParams.get('status') || '').trim().toUpperCase();
    const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();

    const params: unknown[] = [];
    const conditions: string[] = [];

    if (status && ['ABERTO', 'EM_ATENDIMENTO', 'RESOLVIDO'].includes(status)) {
      params.push(status);
      conditions.push(`c.status = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const res = await query<Record<string, unknown>>(
      `SELECT c.*,
              s.nome AS sistema_nome,
              s.cliente_nome,
              s.url_sistema,
              s.whatsapp,
              s.plano_nome,
              s.valor_mensal,
              s.dia_vencimento,
              s.proximo_vencimento,
              s.dias_tolerancia,
              s.status AS sistema_status,
              s.tipo_sistema
       FROM public.suporte_conversas c
       INNER JOIN public.sistemas s ON s.id = c.sistema_id
       ${where}
       ORDER BY
         CASE WHEN c.status = 'RESOLVIDO' THEN 1 ELSE 0 END ASC,
         c.nao_lidas_admin DESC,
         c.ultima_mensagem_em DESC
       LIMIT 100`,
      params
    );

    let conversas: Array<Record<string, unknown>> = res.rows.map((row) => {
      const licenca = calcularLicenca({
        id: Number(row.sistema_id),
        nome: String(row.sistema_nome || ''),
        cliente_nome: String(row.cliente_nome || ''),
        cnpj_cpf: null,
        email_contato: null,
        whatsapp: row.whatsapp ? String(row.whatsapp) : null,
        tipo_sistema: String(row.tipo_sistema || ''),
        url_sistema: row.url_sistema ? String(row.url_sistema) : null,
        api_key: '',
        plano_nome: String(row.plano_nome || ''),
        valor_mensal: Number(row.valor_mensal || 0),
        dia_vencimento: Number(row.dia_vencimento || 10),
        proximo_vencimento: row.proximo_vencimento as string | Date,
        dias_tolerancia: Number(row.dias_tolerancia || 5),
        status: String(row.sistema_status || 'ATIVA') as SistemaRow['status'],
        observacoes: null,
        ultimo_ping_em: null,
        criado_em: '',
        atualizado_em: '',
      });

      return { ...row, licenca };
    });

    if (q) {
      conversas = conversas.filter(
        (c) =>
          String(c.sistema_nome || '').toLowerCase().includes(q) ||
          String(c.cliente_nome || '').toLowerCase().includes(q) ||
          String(c.assunto || '').toLowerCase().includes(q) ||
          String(c.usuario_externo_nome || '').toLowerCase().includes(q)
      );
    }

    return NextResponse.json({ ok: true, conversas });
  } catch (err) {
    console.error('[admin/suporte/conversas GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao listar conversas.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const sistemaId = Number(body.sistema_id);
    const assunto = String(body.assunto || 'Contato da equipe de suporte').trim().slice(0, 160);
    const mensagem = String(body.mensagem || '').trim();

    if (!sistemaId || !mensagem) {
      return NextResponse.json(
        { ok: false, erro: 'Selecione um sistema e digite uma mensagem inicial.' },
        { status: 400 }
      );
    }

    const conversa = await withTransaction(async (client) => {
      const sisRes = await client.query('SELECT id, cliente_nome FROM public.sistemas WHERE id = $1', [sistemaId]);
      if (sisRes.rowCount === 0) {
        throw new Error('Sistema não encontrado.');
      }

      const convRes = await client.query(
        `INSERT INTO public.suporte_conversas
           (sistema_id, assunto, usuario_externo_nome, status, nao_lidas_admin, nao_lidas_cliente, ultima_mensagem_preview, ultima_mensagem_em)
         VALUES ($1, $2, $3, 'EM_ATENDIMENTO', 0, 1, $4, CURRENT_TIMESTAMP)
         RETURNING *`,
        [sistemaId, assunto, sisRes.rows[0].cliente_nome, mensagem.slice(0, 140)]
      );

      await client.query(
        `INSERT INTO public.suporte_mensagens
           (conversa_id, remetente_tipo, remetente_nome, admin_id, conteudo)
         VALUES ($1, 'ADMIN', $2, $3, $4)`,
        [convRes.rows[0].id, auth.user.nome, auth.user.id, mensagem]
      );

      return convRes.rows[0];
    });

    return NextResponse.json({ ok: true, conversa }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao criar conversa.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

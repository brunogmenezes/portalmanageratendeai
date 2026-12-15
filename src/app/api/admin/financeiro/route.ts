import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query } from '@/lib/db';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const status = (req.nextUrl.searchParams.get('status') || '').trim().toUpperCase();
    const sistemaId = Number(req.nextUrl.searchParams.get('sistema_id') || 0);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (status && ['PENDENTE', 'PAGO', 'EXPIRADO', 'CANCELADO'].includes(status)) {
      params.push(status);
      conditions.push(`p.status = $${params.length}`);
    }
    if (sistemaId > 0) {
      params.push(sistemaId);
      conditions.push(`p.sistema_id = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [pagRes, resumoRes] = await Promise.all([
      query(
        `SELECT p.*, s.nome AS sistema_nome, s.cliente_nome, s.proximo_vencimento, s.status AS sistema_status
         FROM public.pagamentos p
         INNER JOIN public.sistemas s ON s.id = p.sistema_id
         ${where}
         ORDER BY p.criado_em DESC
         LIMIT 150`,
        params
      ),
      query<{
        recebido_total: string;
        recebido_mes: string;
        pendente_total: string;
        qtd_pagos: number;
        qtd_pendentes: number;
      }>(
        `SELECT
           COALESCE(SUM(valor) FILTER (WHERE status = 'PAGO'), 0)::numeric(10,2) AS recebido_total,
           COALESCE(SUM(valor) FILTER (
             WHERE status = 'PAGO'
               AND DATE_TRUNC('month', COALESCE(pago_em, criado_em)) = DATE_TRUNC('month', CURRENT_DATE)
           ), 0)::numeric(10,2) AS recebido_mes,
           COALESCE(SUM(valor) FILTER (WHERE status = 'PENDENTE'), 0)::numeric(10,2) AS pendente_total,
           COUNT(*) FILTER (WHERE status = 'PAGO')::int AS qtd_pagos,
           COUNT(*) FILTER (WHERE status = 'PENDENTE')::int AS qtd_pendentes
         FROM public.pagamentos`
      ),
    ]);

    const r = resumoRes.rows[0];
    return NextResponse.json({
      ok: true,
      pagamentos: pagRes.rows.map((p) => ({ ...p, valor: Number(p.valor) })),
      resumo: {
        recebido_total: Number(r?.recebido_total || 0),
        recebido_mes: Number(r?.recebido_mes || 0),
        pendente_total: Number(r?.pendente_total || 0),
        qtd_pagos: r?.qtd_pagos || 0,
        qtd_pendentes: r?.qtd_pendentes || 0,
      },
    });
  } catch (err) {
    console.error('[admin/financeiro GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao carregar financeiro.' }, { status: 500 });
  }
}

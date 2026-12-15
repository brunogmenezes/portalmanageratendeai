import { NextRequest, NextResponse } from 'next/server';
import { authenticateSistemaRequest } from '@/lib/api-auth';
import { query } from '@/lib/db';
import { calcularLicenca } from '@/lib/licenca';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  const auth = await authenticateSistemaRequest(req);
  if ('error' in auth) return auth.error;

  try {
    // Atualiza último ping (heartbeat) de forma leve
    await query(
      'UPDATE public.sistemas SET ultimo_ping_em = CURRENT_TIMESTAMP WHERE id = $1',
      [auth.sistema.id]
    );

    const licenca = calcularLicenca(auth.sistema);

    const [ultimoPagRes, naoLidasRes] = await Promise.all([
      query(
        `SELECT id, txid, referencia, valor, metodo, status, pago_em, criado_em
         FROM public.pagamentos
         WHERE sistema_id = $1 AND status = 'PAGO'
         ORDER BY COALESCE(pago_em, criado_em) DESC
         LIMIT 1`,
        [auth.sistema.id]
      ),
      query<{ total: number }>(
        `SELECT COALESCE(SUM(nao_lidas_cliente), 0)::int AS total
         FROM public.suporte_conversas
         WHERE sistema_id = $1 AND status <> 'RESOLVIDO'`,
        [auth.sistema.id]
      ),
    ]);

    return NextResponse.json({
      ok: true,
      licenca,
      ultimo_pagamento: ultimoPagRes.rows[0] || null,
      suporte_nao_lidas: naoLidasRes.rows[0]?.total || 0,
    });
  } catch (err) {
    console.error('[v1/licenca GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao consultar licença.' }, { status: 500 });
  }
}

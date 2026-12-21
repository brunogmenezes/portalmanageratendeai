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
    const res = await query(
      `SELECT id, txid, loc_id, e2eid, referencia, valor, metodo, status, ambiente,
              pix_copia_cola, qrcode_base64, link_visualizacao, expira_em, pago_em, criado_em,
              GREATEST(0, EXTRACT(EPOCH FROM (expira_em - CURRENT_TIMESTAMP))::int) AS segundos_restantes
       FROM public.pagamentos
       WHERE sistema_id = $1
       ORDER BY criado_em DESC
       LIMIT 30`,
      [auth.sistema.id]
    );

    return NextResponse.json({
      ok: true,
      licenca: calcularLicenca(auth.sistema),
      pagamentos: res.rows.map((p) => ({ ...p, valor: Number(p.valor) })),
    });
  } catch (err) {
    console.error('[v1/pagamentos GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao consultar histórico de pagamentos.' }, { status: 500 });
  }
}

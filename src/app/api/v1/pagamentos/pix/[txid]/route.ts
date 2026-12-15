import { NextRequest, NextResponse } from 'next/server';
import { authenticateSistemaRequest } from '@/lib/api-auth';
import { query } from '@/lib/db';
import { SistemaRow, calcularLicenca } from '@/lib/licenca';
import { sincronizarStatusPixPorTxid } from '@/lib/pix-service';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ txid: string }> }
) {
  const auth = await authenticateSistemaRequest(req);
  if ('error' in auth) return auth.error;

  try {
    const { txid } = await context.params;
    // Garantir que o txid pertence a este sistema
    const own = await query(
      'SELECT id FROM public.pagamentos WHERE txid = $1 AND sistema_id = $2 LIMIT 1',
      [txid, auth.sistema.id]
    );
    if (own.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Cobrança não encontrada para este sistema.' }, { status: 404 });
    }

    const sync = await sincronizarStatusPixPorTxid(txid);
    const sisAtual = await query<SistemaRow>('SELECT * FROM public.sistemas WHERE id = $1', [auth.sistema.id]);

    return NextResponse.json({
      ok: true,
      pago: sync.pago,
      confirmado_agora: sync.confirmadoAgora,
      cobranca: sync.pagamento,
      licenca: sisAtual.rows[0] ? calcularLicenca(sisAtual.rows[0]) : calcularLicenca(auth.sistema),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao consultar pagamento Pix.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

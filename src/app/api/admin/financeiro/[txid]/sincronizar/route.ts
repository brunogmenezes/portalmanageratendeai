import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { sincronizarStatusPixPorTxid } from '@/lib/pix-service';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ txid: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { txid } = await context.params;
    const res = await sincronizarStatusPixPorTxid(txid);
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao sincronizar cobrança Pix.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

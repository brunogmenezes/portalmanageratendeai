import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { excluirCobrancaPagamento, revogarCobrancaPix } from '@/lib/pix-service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { id } = await context.params;
    const pagamentoId = Number(id);
    if (!Number.isInteger(pagamentoId) || pagamentoId <= 0) {
      return NextResponse.json({ ok: false, erro: 'ID de pagamento inválido.' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const acao = String(body.acao || 'revogar');

    if (acao === 'revogar') {
      const res = await revogarCobrancaPix({ id: pagamentoId, adminId: auth.user.id });
      return NextResponse.json({ ok: true, ...res });
    }

    return NextResponse.json({ ok: false, erro: 'Ação inválida.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao revogar cobrança Pix.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { id } = await context.params;
    const pagamentoId = Number(id);
    if (!Number.isInteger(pagamentoId) || pagamentoId <= 0) {
      return NextResponse.json({ ok: false, erro: 'ID de pagamento inválido.' }, { status: 400 });
    }

    const res = await excluirCobrancaPagamento({ id: pagamentoId, adminId: auth.user.id });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao excluir cobrança.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

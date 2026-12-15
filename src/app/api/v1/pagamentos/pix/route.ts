import { NextRequest, NextResponse } from 'next/server';
import { authenticateSistemaRequest } from '@/lib/api-auth';
import { gerarOuReutilizarPixParaSistema } from '@/lib/pix-service';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateSistemaRequest(req);
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const res = await gerarOuReutilizarPixParaSistema({
      sistema: auth.sistema,
      forcarNovo: Boolean(body.forcar_novo),
    });

    return NextResponse.json({
      ok: true,
      reutilizado: res.reutilizado,
      cobranca: {
        ...res.pagamento,
        valor: Number(res.pagamento.valor),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Não foi possível gerar a cobrança Pix.';
    console.error('[v1/pagamentos/pix POST]', err);
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

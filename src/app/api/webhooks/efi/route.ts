import { NextRequest, NextResponse } from 'next/server';
import { getEfiConfig } from '@/lib/efi';
import { confirmarPagamentoPorTxid } from '@/lib/licenca';

function isTokenValid(req: NextRequest): boolean {
  const cfg = getEfiConfig();
  if (!cfg.webhookToken) return true;
  const queryToken = req.nextUrl.searchParams.get('token') || '';
  return queryToken === cfg.webhookToken;
}

export async function GET(req: NextRequest) {
  if (!isTokenValid(req)) {
    return NextResponse.json({ ok: false, erro: 'Token inválido.' }, { status: 401 });
  }
  // Efí faz chamada de verificação (handshake) ao cadastrar o webhook
  return NextResponse.json({ ok: true, status: 'webhook_efi_ativo' });
}

export async function POST(req: NextRequest) {
  if (!isTokenValid(req)) {
    return NextResponse.json({ ok: false, erro: 'Token inválido.' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const eventos = Array.isArray(body?.pix) ? body.pix : [];

    // Handshake vazio da Efí (POST com {} ou sem pix[])
    if (eventos.length === 0) {
      return NextResponse.json({ ok: true, processados: 0 });
    }

    let confirmados = 0;
    for (const item of eventos) {
      if (!item || typeof item !== 'object') continue;
      const txid = typeof item.txid === 'string' ? item.txid.trim() : '';
      if (!txid) continue;

      const res = await confirmarPagamentoPorTxid({
        txid,
        e2eid: typeof item.endToEndId === 'string' ? item.endToEndId : null,
        pagoEm: typeof item.horario === 'string' ? item.horario : null,
        payload: item,
        origem: 'WEBHOOK_EFI',
      });

      if (res.confirmadoAgora) {
        confirmados++;
      }
    }

    return NextResponse.json({ ok: true, recebidos: eventos.length, confirmados });
  } catch (err) {
    console.error('[webhooks/efi POST]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao processar webhook.' }, { status: 500 });
  }
}

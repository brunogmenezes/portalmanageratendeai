import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { query } from '@/lib/db';

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, usuario: null }, { status: 401 });
  }

  let naoLidasSuporte = 0;
  try {
    const res = await query<{ total: number }>(
      "SELECT COALESCE(SUM(nao_lidas_admin), 0)::int AS total FROM public.suporte_conversas WHERE status <> 'RESOLVIDO'"
    );
    naoLidasSuporte = res.rows[0]?.total || 0;
  } catch {
    naoLidasSuporte = 0;
  }

  return NextResponse.json({
    ok: true,
    usuario: user,
    nao_lidas_suporte: naoLidasSuporte,
  });
}

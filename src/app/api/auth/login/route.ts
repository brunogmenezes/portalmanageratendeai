import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth';
import { query } from '@/lib/db';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body.email || '').toLowerCase().trim();
    const senha = String(body.senha || '');

    if (!email || !senha) {
      return NextResponse.json({ ok: false, erro: 'Informe e-mail e senha.' }, { status: 400 });
    }

    const res = await query<{
      id: number;
      nome: string;
      email: string;
      senha_hash: string;
      papel: 'ADMIN' | 'SUPORTE';
      ativo: boolean;
    }>(
      'SELECT id, nome, email, senha_hash, papel, ativo FROM public.portal_usuarios WHERE LOWER(email) = $1 LIMIT 1',
      [email]
    );

    if (res.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Credenciais inválidas.' }, { status: 401 });
    }

    const user = res.rows[0];
    if (!user.ativo) {
      return NextResponse.json({ ok: false, erro: 'Usuário desativado.' }, { status: 403 });
    }

    const valid = await bcrypt.compare(senha, user.senha_hash);
    if (!valid) {
      return NextResponse.json({ ok: false, erro: 'Credenciais inválidas.' }, { status: 401 });
    }

    await query(
      'UPDATE public.portal_usuarios SET ultimo_login_em = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );

    const token = await signSessionToken({
      id: user.id,
      nome: user.nome,
      email: user.email,
      papel: user.papel,
    });

    const response = NextResponse.json({
      ok: true,
      usuario: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        papel: user.papel,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production' && (process.env.PORTAL_BASE_URL || '').startsWith('https://'),
      path: '/',
      maxAge: 60 * 60 * 12,
    });

    return response;
  } catch (err) {
    console.error('[auth/login]', err);
    return NextResponse.json({ ok: false, erro: 'Erro interno ao autenticar.' }, { status: 500 });
  }
}

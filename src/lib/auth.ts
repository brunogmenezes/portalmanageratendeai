import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'pm_session';

export interface SessionUser {
  id: number;
  nome: string;
  email: string;
  papel: 'ADMIN' | 'SUPORTE';
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || 'portal-manager-dev-secret-change-in-production';
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    sub: String(user.id),
    nome: user.nome,
    email: user.email,
    papel: user.papel,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const id = Number(payload.sub);
    if (!id || !payload.email) return null;
    return {
      id,
      nome: String(payload.nome || ''),
      email: String(payload.email || ''),
      papel: payload.papel === 'SUPORTE' ? 'SUPORTE' : 'ADMIN',
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireAdminApi(): Promise<{ user: SessionUser } | { error: NextResponse }> {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json({ ok: false, erro: 'Não autenticado.' }, { status: 401 }),
    };
  }
  return { user };
}

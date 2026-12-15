import { NextRequest, NextResponse } from 'next/server';
import { query } from './db';
import { SistemaRow } from './licenca';

export async function authenticateSistemaRequest(
  req: NextRequest
): Promise<{ sistema: SistemaRow } | { error: NextResponse }> {
  const headerKey = req.headers.get('x-api-key')?.trim();
  const authHeader = req.headers.get('authorization')?.trim();
  const bearerKey = authHeader?.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';

  const apiKey = headerKey || bearerKey;
  if (!apiKey) {
    return {
      error: NextResponse.json(
        { ok: false, erro: 'Chave de API ausente. Envie o header X-API-Key ou Authorization: Bearer <chave>.' },
        { status: 401 }
      ),
    };
  }

  const res = await query<SistemaRow>(
    'SELECT * FROM public.sistemas WHERE api_key = $1 LIMIT 1',
    [apiKey]
  );

  if (res.rowCount === 0) {
    return {
      error: NextResponse.json(
        { ok: false, erro: 'Chave de API inválida ou revogada.' },
        { status: 401 }
      ),
    };
  }

  return { sistema: res.rows[0] };
}

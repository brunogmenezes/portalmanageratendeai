import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query } from '@/lib/db';
import { SistemaRow, registrarLogSistema } from '@/lib/licenca';
import {
  getProvisionDefaults,
  provisionarSistema,
  validarDominio,
  validarGitRepo,
  validarNomeDb,
  validarNomePasta,
} from '@/lib/provisioner';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  if (auth.user.papel !== 'ADMIN') {
    return NextResponse.json(
      { ok: false, erro: 'Apenas administradores podem provisionar infraestrutura no servidor.' },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const sistemaId = Number(id);
    if (!Number.isInteger(sistemaId) || sistemaId <= 0) {
      return NextResponse.json({ ok: false, erro: 'ID inválido.' }, { status: 400 });
    }

    const sisRes = await query<SistemaRow>('SELECT * FROM public.sistemas WHERE id = $1', [sistemaId]);
    if (sisRes.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Sistema não encontrado.' }, { status: 404 });
    }
    const sistema = sisRes.rows[0];
    const body = await req.json().catch(() => ({}));

    const pastaRaw = String(body.pasta_nome ?? sistema.pasta_nome ?? '').trim();
    const dbRaw = String(body.db_nome ?? sistema.db_nome ?? '').trim();
    const dominioRaw = String(body.nginx_dominio ?? sistema.nginx_dominio ?? '').trim();
    const defaults = getProvisionDefaults();

    const pastaNome = pastaRaw ? validarNomePasta(pastaRaw) : null;
    const dbNome = dbRaw ? validarNomeDb(dbRaw) : null;
    const gitRepo = defaults.default_git_repo ? validarGitRepo(defaults.default_git_repo) : null;
    const nginxDominio = dominioRaw ? validarDominio(dominioRaw) : null;

    // Salva metadados atualizados no registro do sistema
    await query(
      `UPDATE public.sistemas
       SET pasta_nome = COALESCE($2, pasta_nome),
           db_nome = COALESCE($3, db_nome),
           git_repo = COALESCE($4, git_repo),
           nginx_dominio = COALESCE($5, nginx_dominio),
           atualizado_em = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [sistemaId, pastaNome, dbNome, gitRepo, nginxDominio]
    );

    const resultado = await provisionarSistema({
      pasta_nome: pastaNome,
      db_nome: dbNome,
      git_repo: gitRepo,
      nginx_dominio: nginxDominio,
      api_key: sistema.api_key,
      criar_pasta: Boolean(body.criar_pasta),
      criar_db: Boolean(body.criar_db),
      importar_sql: body.importar_sql !== false,
      criar_nginx: Boolean(body.criar_nginx),
      executar_certbot: Boolean(body.executar_certbot),
    });

    await registrarLogSistema(
      sistemaId,
      'SISTEMA_PROVISIONADO',
      { ok: resultado.ok, etapas: resultado.etapas },
      auth.user.id
    );

    return NextResponse.json({ ok: true, provisionamento: resultado });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao provisionar sistema.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

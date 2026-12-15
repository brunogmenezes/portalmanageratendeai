import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query } from '@/lib/db';
import { SistemaRow, calcularLicenca, gerarApiKey, registrarLogSistema } from '@/lib/licenca';
import {
  getProvisionDefaults,
  provisionarSistema,
  validarDominio,
  validarGitRepo,
  validarNomeDb,
  validarNomePasta,
} from '@/lib/provisioner';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
    const filtroStatus = (req.nextUrl.searchParams.get('status') || '').trim().toUpperCase();

    const res = await query<SistemaRow>(
      `SELECT * FROM public.sistemas ORDER BY criado_em DESC`
    );

    let list = res.rows.map((s) => ({
      ...s,
      valor_mensal: Number(s.valor_mensal),
      licenca: calcularLicenca(s),
    }));

    if (q) {
      list = list.filter(
        (s) =>
          s.nome.toLowerCase().includes(q) ||
          s.cliente_nome.toLowerCase().includes(q) ||
          (s.url_sistema || '').toLowerCase().includes(q) ||
          (s.tipo_sistema || '').toLowerCase().includes(q) ||
          (s.cnpj_cpf || '').toLowerCase().includes(q) ||
          (s.pasta_nome || '').toLowerCase().includes(q) ||
          (s.db_nome || '').toLowerCase().includes(q)
      );
    }

    if (filtroStatus) {
      if (filtroStatus === 'BLOQUEADO') {
        list = list.filter((s) => s.licenca.bloqueado);
      } else if (filtroStatus === 'AVISO') {
        list = list.filter(
          (s) => s.licenca.situacao === 'AVISO_VENCIMENTO' || s.licenca.situacao === 'TOLERANCIA'
        );
      } else if (filtroStatus === 'EM_DIA') {
        list = list.filter((s) => !s.licenca.bloqueado && s.licenca.situacao === 'EM_DIA');
      } else {
        list = list.filter((s) => s.status === filtroStatus);
      }
    }

    const defaults = getProvisionDefaults();
    return NextResponse.json({
      ok: true,
      sistemas: list,
      provision_defaults: {
        base_dir: defaults.base_dir,
        default_git_repo: defaults.default_git_repo,
      },
    });
  } catch (err) {
    console.error('[admin/sistemas GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao listar sistemas.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const nome = String(body.nome || '').trim();
    const clienteNome = String(body.cliente_nome || '').trim();

    if (!nome || !clienteNome) {
      return NextResponse.json(
        { ok: false, erro: 'Nome do sistema e nome do cliente são obrigatórios.' },
        { status: 400 }
      );
    }

    const prov = body.provisionar && typeof body.provisionar === 'object' ? body.provisionar : {};
    const querProvisionar = Boolean(
      prov.criar_pasta || prov.criar_db || prov.criar_nginx
    );

    if (querProvisionar && auth.user.papel !== 'ADMIN') {
      return NextResponse.json(
        { ok: false, erro: 'Apenas administradores podem provisionar pasta, banco ou Nginx no servidor.' },
        { status: 403 }
      );
    }

    const pastaRaw = String(body.pasta_nome || '').trim();
    const dbRaw = String(body.db_nome || '').trim();
    const gitRaw = String(body.git_repo || '').trim();
    const dominioRaw = String(body.nginx_dominio || '').trim();

    const pastaNome = pastaRaw ? validarNomePasta(pastaRaw) : null;
    const dbNome = dbRaw ? validarNomeDb(dbRaw) : null;
    const gitRepo = gitRaw ? validarGitRepo(gitRaw) : null;
    const nginxDominio = dominioRaw ? validarDominio(dominioRaw) : null;

    if (prov.criar_pasta && !pastaNome) {
      return NextResponse.json(
        { ok: false, erro: 'Informe o nome da pasta para criá-la em /var/www/html/.' },
        { status: 400 }
      );
    }
    if (prov.criar_db && !dbNome) {
      return NextResponse.json(
        { ok: false, erro: 'Informe o nome do banco de dados PostgreSQL.' },
        { status: 400 }
      );
    }
    if (prov.criar_nginx && (!nginxDominio || !pastaNome)) {
      return NextResponse.json(
        { ok: false, erro: 'Informe o domínio e o nome da pasta para gerar a configuração do Nginx.' },
        { status: 400 }
      );
    }

    const valorMensal = Number(body.valor_mensal ?? 99.9);
    const diaVencimento = Math.min(28, Math.max(1, Number(body.dia_vencimento ?? 10)));
    const diasTolerancia = Math.max(0, Number(body.dias_tolerancia ?? 5));
    const status = ['ATIVA', 'VENCIDA', 'SUSPENSA', 'ISENTA'].includes(String(body.status || '').toUpperCase())
      ? String(body.status).toUpperCase()
      : 'ATIVA';

    const defaultVenc = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const proximoVencimento = String(body.proximo_vencimento || defaultVenc).slice(0, 10);
    const apiKey = gerarApiKey();

    let urlSistema = body.url_sistema ? String(body.url_sistema).trim() : null;
    if (!urlSistema && nginxDominio) {
      urlSistema = `${prov.executar_certbot ? 'https' : 'http'}://${nginxDominio}`;
    }

    const ins = await query<SistemaRow>(
      `INSERT INTO public.sistemas
         (nome, cliente_nome, cnpj_cpf, email_contato, whatsapp, tipo_sistema, url_sistema,
          api_key, plano_nome, valor_mensal, dia_vencimento, proximo_vencimento,
          dias_tolerancia, status, observacoes, pasta_nome, db_nome, git_repo, nginx_dominio)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::date, $13, $14, $15, $16, $17, $18, $19)
       RETURNING *`,
      [
        nome,
        clienteNome,
        body.cnpj_cpf ? String(body.cnpj_cpf).trim() : null,
        body.email_contato ? String(body.email_contato).trim() : null,
        body.whatsapp ? String(body.whatsapp).trim() : null,
        String(body.tipo_sistema || 'AtendeAí').trim(),
        urlSistema,
        apiKey,
        String(body.plano_nome || 'Plano Mensal AtendeAí').trim(),
        Number.isFinite(valorMensal) ? valorMensal.toFixed(2) : '99.90',
        diaVencimento,
        proximoVencimento,
        diasTolerancia,
        status,
        body.observacoes ? String(body.observacoes).trim() : null,
        pastaNome,
        dbNome,
        gitRepo,
        nginxDominio,
      ]
    );

    const novo = ins.rows[0];
    await registrarLogSistema(
      novo.id,
      'SISTEMA_CRIADO',
      { nome: novo.nome, valor_mensal: valorMensal, pasta_nome: pastaNome, db_nome: dbNome },
      auth.user.id
    );

    let provisionamento = null;
    if (querProvisionar) {
      provisionamento = await provisionarSistema({
        pasta_nome: pastaNome,
        db_nome: dbNome,
        git_repo: gitRepo,
        nginx_dominio: nginxDominio,
        api_key: novo.api_key,
        criar_pasta: Boolean(prov.criar_pasta),
        criar_db: Boolean(prov.criar_db),
        importar_sql: prov.importar_sql !== false,
        criar_nginx: Boolean(prov.criar_nginx),
        executar_certbot: Boolean(prov.executar_certbot),
      });

      await registrarLogSistema(
        novo.id,
        'SISTEMA_PROVISIONADO',
        { ok: provisionamento.ok, etapas: provisionamento.etapas },
        auth.user.id
      );
    }

    return NextResponse.json(
      {
        ok: true,
        sistema: {
          ...novo,
          valor_mensal: Number(novo.valor_mensal),
          licenca: calcularLicenca(novo),
        },
        provisionamento,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao cadastrar sistema.';
    console.error('[admin/sistemas POST]', err);
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

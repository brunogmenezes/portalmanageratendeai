'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  FolderGit2,
  Globe,
  Plus,
  Search,
  Server,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { LicencaBadge } from '@/components/StatusBadge';
import { formatBRL, formatDateBR, formatRelativeTime } from '@/lib/format';

interface SistemaItem {
  id: number;
  nome: string;
  cliente_nome: string;
  cnpj_cpf: string | null;
  whatsapp: string | null;
  tipo_sistema: string;
  url_sistema: string | null;
  pasta_nome: string | null;
  db_nome: string | null;
  nginx_dominio: string | null;
  plano_nome: string;
  valor_mensal: number;
  dia_vencimento: number;
  proximo_vencimento: string;
  dias_tolerancia: number;
  status: string;
  ultimo_ping_em: string | null;
  licenca: {
    situacao: string;
    dias_restantes: number;
    dias_atraso: number;
    bloqueado: boolean;
  };
}

interface ProvisionStep {
  etapa: string;
  ok: boolean;
  detalhe: string;
}

function toSlugPasta(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 40);
}

function toSlugDb(str: string): string {
  const base = str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 45);
  return base && /^[0-9]/.test(base) ? `db_${base}` : base;
}

function SistemasContent() {
  const searchParams = useSearchParams();
  const [sistemas, setSistemas] = useState<SistemaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFiltro, setStatusFiltro] = useState('');
  const [modalAberto, setModalAberto] = useState(searchParams.get('novo') === '1');
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  const [baseDir, setBaseDir] = useState('/var/www/html');
  const [defaultGitRepo, setDefaultGitRepo] = useState('https://github.com/brunogmenezes/atendeai.git');

  const [pastaEditadaManual, setPastaEditadaManual] = useState(false);
  const [dbEditadoManual, setDbEditadoManual] = useState(false);
  const [resultadoProvisionamento, setResultadoProvisionamento] = useState<{
    sistemaId: number;
    sistemaNome: string;
    ok: boolean;
    etapas: ProvisionStep[];
  } | null>(null);

  const defaultVenc = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const [form, setForm] = useState({
    nome: '',
    cliente_nome: '',
    cnpj_cpf: '',
    email_contato: '',
    whatsapp: '',
    tipo_sistema: 'AtendeAí',
    url_sistema: '',
    plano_nome: 'Plano Mensal AtendeAí',
    valor_mensal: '99.90',
    dia_vencimento: '10',
    proximo_vencimento: defaultVenc,
    dias_tolerancia: '5',
    status: 'ATIVA',
    observacoes: '',
    pasta_nome: '',
    db_nome: '',
    git_repo: 'https://github.com/brunogmenezes/atendeai.git',
    nginx_dominio: '',
    criar_pasta: true,
    criar_db: true,
    importar_sql: true,
    criar_nginx: false,
    executar_certbot: false,
  });

  async function carregar() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (statusFiltro) params.set('status', statusFiltro);
      const res = await fetch(`/api/admin/sistemas?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) {
        setSistemas(data.sistemas || []);
        if (data.provision_defaults?.base_dir) setBaseDir(data.provision_defaults.base_dir);
        if (data.provision_defaults?.default_git_repo) {
          setDefaultGitRepo(data.provision_defaults.default_git_repo);
          setForm((prev) =>
            prev.git_repo ? prev : { ...prev, git_repo: data.provision_defaults.default_git_repo }
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFiltro]);

  function handleNomeChange(valor: string) {
    setForm((prev) => ({
      ...prev,
      nome: valor,
      pasta_nome: pastaEditadaManual ? prev.pasta_nome : toSlugPasta(valor),
      db_nome: dbEditadoManual ? prev.db_nome : toSlugDb(valor),
    }));
  }

  function handleDominioChange(valor: string) {
    const clean = valor.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    setForm((prev) => ({
      ...prev,
      nginx_dominio: valor,
      url_sistema: clean ? `https://${clean}` : prev.url_sistema,
    }));
  }

  function abrirNovoModal() {
    setErroForm('');
    setResultadoProvisionamento(null);
    setPastaEditadaManual(false);
    setDbEditadoManual(false);
    setModalAberto(true);
  }

  async function handleCriar(e: React.FormEvent) {
    e.preventDefault();
    setErroForm('');
    setSalvando(true);
    try {
      const res = await fetch('/api/admin/sistemas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: form.nome,
          cliente_nome: form.cliente_nome,
          cnpj_cpf: form.cnpj_cpf,
          email_contato: form.email_contato,
          whatsapp: form.whatsapp,
          tipo_sistema: form.tipo_sistema,
          url_sistema: form.url_sistema,
          plano_nome: form.plano_nome,
          valor_mensal: Number(form.valor_mensal),
          dia_vencimento: Number(form.dia_vencimento),
          proximo_vencimento: form.proximo_vencimento,
          dias_tolerancia: Number(form.dias_tolerancia),
          status: form.status,
          observacoes: form.observacoes,
          pasta_nome: form.pasta_nome,
          db_nome: form.db_nome,
          git_repo: form.git_repo,
          nginx_dominio: form.nginx_dominio,
          provisionar: {
            criar_pasta: form.criar_pasta,
            criar_db: form.criar_db,
            importar_sql: form.importar_sql,
            criar_nginx: form.criar_nginx,
            executar_certbot: form.criar_nginx && form.executar_certbot,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErroForm(data.erro || 'Erro ao cadastrar sistema.');
        return;
      }

      setForm({
        ...form,
        nome: '',
        cliente_nome: '',
        cnpj_cpf: '',
        email_contato: '',
        whatsapp: '',
        url_sistema: '',
        observacoes: '',
        pasta_nome: '',
        db_nome: '',
        git_repo: defaultGitRepo,
        nginx_dominio: '',
      });
      setPastaEditadaManual(false);
      setDbEditadoManual(false);
      await carregar();

      if (data.provisionamento && Array.isArray(data.provisionamento.etapas) && data.provisionamento.etapas.length > 0) {
        setResultadoProvisionamento({
          sistemaId: data.sistema.id,
          sistemaNome: data.sistema.nome,
          ok: Boolean(data.provisionamento.ok),
          etapas: data.provisionamento.etapas,
        });
      } else {
        setModalAberto(false);
      }
    } catch {
      setErroForm('Erro de conexão.');
    } finally {
      setSalvando(false);
    }
  }

  function isOnline(ping: string | null) {
    if (!ping) return false;
    return Date.now() - new Date(ping).getTime() < 24 * 60 * 60 * 1000;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sistemas Gerenciados</h1>
          <p className="text-sm text-slate-500">
            Cadastre e provisione automaticamente novas instâncias (pasta, banco PostgreSQL e Nginx).
          </p>
        </div>
        <button
          onClick={abrirNovoModal}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Novo Sistema
        </button>
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            carregar();
          }}
          className="relative flex-1"
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por sistema, cliente, pasta, banco ou URL..."
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          />
        </form>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { value: '', label: 'Todos' },
            { value: 'EM_DIA', label: 'Em dia' },
            { value: 'AVISO', label: 'Atenção' },
            { value: 'BLOQUEADO', label: 'Bloqueados' },
            { value: 'ISENTA', label: 'Isentos' },
          ].map((tab) => (
            <button
              key={tab.value}
              onClick={() => setStatusFiltro(tab.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFiltro === tab.value
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabela */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Carregando sistemas...</div>
        ) : sistemas.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-400">
              <Server className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-slate-900">Nenhum sistema encontrado</p>
            <p className="mt-1 text-xs text-slate-500">
              Clique em &quot;Novo Sistema&quot; para cadastrar e provisionar uma nova instalação.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Sistema / Cliente</th>
                  <th className="px-5 py-3.5 font-medium">Infraestrutura</th>
                  <th className="px-5 py-3.5 font-medium">Plano & Valor</th>
                  <th className="px-5 py-3.5 font-medium">Vencimento</th>
                  <th className="px-5 py-3.5 font-medium">Situação</th>
                  <th className="px-5 py-3.5 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sistemas.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <Link href={`/sistemas/${s.id}`} className="font-semibold text-slate-900 hover:text-indigo-600">
                        {s.nome}
                      </Link>
                      <p className="text-xs text-slate-500">{s.cliente_nome}</p>
                      {s.url_sistema && (
                        <a
                          href={s.url_sistema}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                        >
                          {s.url_sistema.replace(/^https?:\/\//, '')}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {s.tipo_sistema}
                        </span>
                        {s.pasta_nome && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] text-indigo-700">
                            /{s.pasta_nome}
                          </span>
                        )}
                        {s.db_nome && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] text-emerald-700">
                            db:{s.db_nome}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                        {isOnline(s.ultimo_ping_em) ? (
                          <Wifi className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <WifiOff className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        <span>{formatRelativeTime(s.ultimo_ping_em)}</span>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-900">{formatBRL(s.valor_mensal)}</p>
                      <p className="text-xs text-slate-500">{s.plano_nome}</p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-800">{formatDateBR(s.proximo_vencimento)}</p>
                      <p className="text-xs text-slate-500">Dia fixo: {s.dia_vencimento}</p>
                    </td>
                    <td className="px-5 py-4">
                      <LicencaBadge situacao={s.licenca.situacao} />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/sistemas/${s.id}`}
                        className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600"
                      >
                        Gerenciar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Novo Sistema */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {resultadoProvisionamento ? 'Relatório de Provisionamento' : 'Cadastrar & Provisionar Novo Sistema'}
                </h2>
                <p className="text-xs text-slate-500">
                  {resultadoProvisionamento
                    ? `Resumo da criação de "${resultadoProvisionamento.sistemaNome}".`
                    : 'Cria o cadastro com API Key e opcionalmente já cria a pasta, banco PostgreSQL e Nginx.'}
                </p>
              </div>
              <button
                onClick={() => {
                  setModalAberto(false);
                  setResultadoProvisionamento(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {resultadoProvisionamento ? (
              <div className="space-y-4">
                <div
                  className={`rounded-xl border p-4 text-sm font-medium ${
                    resultadoProvisionamento.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  {resultadoProvisionamento.ok
                    ? 'Sistema cadastrado e todas as etapas de provisionamento concluídas com sucesso!'
                    : 'Sistema cadastrado, mas uma ou mais etapas de provisionamento tiveram aviso/erro. Veja o detalhe abaixo:'}
                </div>

                <div className="space-y-2">
                  {resultadoProvisionamento.etapas.map((et, idx) => (
                    <div
                      key={idx}
                      className={`flex items-start gap-3 rounded-xl border p-3.5 text-xs ${
                        et.ok
                          ? 'border-emerald-100 bg-emerald-50/40 text-slate-700'
                          : 'border-rose-200 bg-rose-50/60 text-rose-900'
                      }`}
                    >
                      {et.ok ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      )}
                      <div>
                        <p className="font-bold text-slate-900">{et.etapa}</p>
                        <p className="mt-0.5 break-all">{et.detalhe}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setModalAberto(false);
                      setResultadoProvisionamento(null);
                    }}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Fechar
                  </button>
                  <Link
                    href={`/sistemas/${resultadoProvisionamento.sistemaId}`}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Abrir Sistema →
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {erroForm && (
                  <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                    {erroForm}
                  </div>
                )}

                <form onSubmit={handleCriar} className="space-y-5">
                  {/* Dados do Cliente/Sistema */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Nome do Sistema / Instância *
                      </label>
                      <input
                        required
                        value={form.nome}
                        onChange={(e) => handleNomeChange(e.target.value)}
                        placeholder="Ex: AtendeAí — Loja Centro"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Cliente / Empresa *
                      </label>
                      <input
                        required
                        value={form.cliente_nome}
                        onChange={(e) => setForm({ ...form, cliente_nome: e.target.value })}
                        placeholder="Ex: Comercial Silva Ltda"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Provisionamento no Servidor */}
                  <div className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                    <div className="flex items-center gap-2 text-indigo-950">
                      <FolderGit2 className="h-4 w-4 text-indigo-600" />
                      <h3 className="text-xs font-bold uppercase tracking-wider">
                        Provisionamento Automático no Servidor
                      </h3>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Nome da Pasta (em {baseDir}/)
                        </label>
                        <div className="flex items-center overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-indigo-500">
                          <span className="border-r border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-500">
                            {baseDir}/
                          </span>
                          <input
                            value={form.pasta_nome}
                            onChange={(e) => {
                              setPastaEditadaManual(true);
                              setForm({ ...form, pasta_nome: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') });
                            }}
                            placeholder="lojacentro"
                            className="w-full px-2.5 py-2 font-mono text-sm outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                          <Database className="h-3.5 w-3.5 text-emerald-600" />
                          Nome do Banco (PostgreSQL)
                        </label>
                        <input
                          value={form.db_nome}
                          onChange={(e) => {
                            setDbEditadoManual(true);
                            setForm({ ...form, db_nome: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') });
                          }}
                          placeholder="atendeai_lojacentro"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Repositório Git para Clonar
                        </label>
                        <input
                          value={form.git_repo}
                          onChange={(e) => setForm({ ...form, git_repo: e.target.value })}
                          placeholder="Deixe vazio para criar apenas pasta vazia"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                          <Globe className="h-3.5 w-3.5 text-indigo-600" />
                          Domínio / Subdomínio (Nginx)
                        </label>
                        <input
                          value={form.nginx_dominio}
                          onChange={(e) => handleDominioChange(e.target.value)}
                          placeholder="lojacentro.netsolutions.com.br"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid gap-2 pt-1 text-xs text-slate-700 sm:grid-cols-2">
                      <label className="flex items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={form.criar_pasta}
                          onChange={(e) => setForm({ ...form, criar_pasta: e.target.checked })}
                          className="rounded border-slate-300"
                        />
                        Criar pasta + clonar Git + gerar config.php
                      </label>
                      <label className="flex items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={form.criar_db}
                          onChange={(e) => setForm({ ...form, criar_db: e.target.checked })}
                          className="rounded border-slate-300"
                        />
                        Criar banco PostgreSQL automaticamente
                      </label>
                      <label className="flex items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          disabled={!form.criar_db}
                          checked={form.criar_db && form.importar_sql}
                          onChange={(e) => setForm({ ...form, importar_sql: e.target.checked })}
                          className="rounded border-slate-300"
                        />
                        Importar estruturadb.sql + migrations no banco
                      </label>
                      <label className="flex items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={form.criar_nginx}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              criar_nginx: e.target.checked,
                              executar_certbot: e.target.checked ? form.executar_certbot : false,
                            })
                          }
                          className="rounded border-slate-300"
                        />
                        Gerar VirtualHost no Nginx e recarregar
                      </label>
                      {form.criar_nginx && (
                        <label className="flex items-center gap-2 font-semibold text-indigo-700 sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={form.executar_certbot}
                            onChange={(e) => setForm({ ...form, executar_certbot: e.target.checked })}
                            className="rounded border-indigo-400"
                          />
                          Emitir HTTPS via Certbot automaticamente (o DNS do subdomínio já precisa estar apontado)
                        </label>
                      )}
                    </div>
                  </div>

                  {/* Contatos */}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Tipo de Sistema</label>
                      <input
                        value={form.tipo_sistema}
                        onChange={(e) => setForm({ ...form, tipo_sistema: e.target.value })}
                        placeholder="AtendeAí"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">CNPJ / CPF</label>
                      <input
                        value={form.cnpj_cpf}
                        onChange={(e) => setForm({ ...form, cnpj_cpf: e.target.value })}
                        placeholder="00.000.000/0001-00"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">WhatsApp</label>
                      <input
                        value={form.whatsapp}
                        onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                        placeholder="(11) 99999-9999"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">URL do Sistema</label>
                      <input
                        value={form.url_sistema}
                        onChange={(e) => setForm({ ...form, url_sistema: e.target.value })}
                        placeholder="https://cliente.netsolutions.com.br"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">E-mail de Contato</label>
                      <input
                        type="email"
                        value={form.email_contato}
                        onChange={(e) => setForm({ ...form, email_contato: e.target.value })}
                        placeholder="financeiro@cliente.com"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Plano & Vencimento */}
                  <div className="grid gap-4 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Plano</label>
                      <input
                        value={form.plano_nome}
                        onChange={(e) => setForm({ ...form, plano_nome: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Valor Mensal (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={form.valor_mensal}
                        onChange={(e) => setForm({ ...form, valor_mensal: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Dia Venc.</label>
                      <input
                        type="number"
                        min="1"
                        max="28"
                        required
                        value={form.dia_vencimento}
                        onChange={(e) => setForm({ ...form, dia_vencimento: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Próximo Vencimento</label>
                      <input
                        type="date"
                        required
                        value={form.proximo_vencimento}
                        onChange={(e) => setForm({ ...form, proximo_vencimento: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Tolerância (dias)</label>
                      <input
                        type="number"
                        min="0"
                        max="60"
                        value={form.dias_tolerancia}
                        onChange={(e) => setForm({ ...form, dias_tolerancia: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Status Inicial</label>
                      <select
                        value={form.status}
                        onChange={(e) => setForm({ ...form, status: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      >
                        <option value="ATIVA">Ativa</option>
                        <option value="ISENTA">Isenta</option>
                        <option value="SUSPENSA">Suspensa</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Observações</label>
                    <textarea
                      rows={2}
                      value={form.observacoes}
                      onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                      placeholder="Anotações internas sobre esta instalação..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      onClick={() => setModalAberto(false)}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={salvando}
                      className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    >
                      {salvando ? 'Provisionando e salvando...' : 'Cadastrar & Provisionar'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SistemasPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Carregando...</div>}>
      <SistemasContent />
    </Suspense>
  );
}

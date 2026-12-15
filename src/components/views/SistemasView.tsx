'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  ExternalLink,
  Plus,
  Search,
  Server,
  Wifi,
  WifiOff,
  X,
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

function SistemasContent() {
  const searchParams = useSearchParams();
  const [sistemas, setSistemas] = useState<SistemaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFiltro, setStatusFiltro] = useState('');
  const [modalAberto, setModalAberto] = useState(searchParams.get('novo') === '1');
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');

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
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFiltro]);

  async function handleCriar(e: React.FormEvent) {
    e.preventDefault();
    setErroForm('');
    setSalvando(true);
    try {
      const res = await fetch('/api/admin/sistemas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          valor_mensal: Number(form.valor_mensal),
          dia_vencimento: Number(form.dia_vencimento),
          dias_tolerancia: Number(form.dias_tolerancia),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErroForm(data.erro || 'Erro ao cadastrar sistema.');
        return;
      }
      setModalAberto(false);
      setForm({
        ...form,
        nome: '',
        cliente_nome: '',
        cnpj_cpf: '',
        email_contato: '',
        whatsapp: '',
        url_sistema: '',
        observacoes: '',
      });
      carregar();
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
            Cadastre seus sistemas clientes, controle vencimentos, chaves de API e bloqueios remotos.
          </p>
        </div>
        <button
          onClick={() => setModalAberto(true)}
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
            placeholder="Buscar por sistema, cliente, CNPJ ou URL..."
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
              Clique em &quot;Novo Sistema&quot; para cadastrar o AtendeAí ou outra instalação cliente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Sistema / Cliente</th>
                  <th className="px-5 py-3.5 font-medium">Tipo / Conexão</th>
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
                      <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {s.tipo_sistema}
                      </span>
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
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Cadastrar Novo Sistema</h2>
                <p className="text-xs text-slate-500">
                  Uma chave de API exclusiva será gerada automaticamente para integração.
                </p>
              </div>
              <button
                onClick={() => setModalAberto(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {erroForm && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {erroForm}
              </div>
            )}

            <form onSubmit={handleCriar} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nome do Sistema / Instância *
                  </label>
                  <input
                    required
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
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
                    placeholder="https://cliente.seudominio.com"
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
                  {salvando ? 'Salvando...' : 'Cadastrar Sistema'}
                </button>
              </div>
            </form>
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

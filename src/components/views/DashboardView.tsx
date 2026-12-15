'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  MessageSquare,
  Plus,
  RefreshCw,
  Server,
  TrendingUp,
} from 'lucide-react';
import { LicencaBadge, PagamentoBadge, SuporteBadge } from '@/components/StatusBadge';
import { formatBRL, formatDateBR, formatRelativeTime } from '@/lib/format';

interface DashboardData {
  kpis: {
    total_sistemas: number;
    ativos: number;
    aviso_vencimento: number;
    tolerancia: number;
    bloqueados: number;
    isentos: number;
    mrr_previsto: number;
    recebido_mes: number;
    pagamentos_mes_qtd: number;
    suporte_abertos: number;
    suporte_nao_lidas: number;
  };
  proximos_vencimentos: Array<{
    id: number;
    nome: string;
    cliente_nome: string;
    valor_mensal: number;
    proximo_vencimento: string;
    licenca: {
      situacao: string;
      dias_restantes: number;
      dias_atraso: number;
      bloqueado: boolean;
    };
  }>;
  ultimos_pagamentos: Array<{
    id: number;
    sistema_id: number;
    sistema_nome: string;
    cliente_nome: string;
    referencia: string;
    valor: number;
    metodo: string;
    status: string;
    pago_em: string | null;
    criado_em: string;
  }>;
  conversas_pendentes: Array<{
    id: number;
    sistema_id: number;
    sistema_nome: string;
    assunto: string;
    usuario_externo_nome: string;
    status: string;
    nao_lidas_admin: number;
    ultima_mensagem_preview: string | null;
    ultima_mensagem_em: string;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setErro('');
    try {
      const res = await fetch('/api/admin/dashboard', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setErro(json.erro || 'Erro ao carregar dados.');
        return;
      }
      setData(json);
    } catch {
      setErro('Falha ao conectar com o servidor.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-500">
        Carregando visão geral...
      </div>
    );
  }

  if (erro) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {erro}
      </div>
    );
  }

  const kpis = data!.kpis;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard Geral</h1>
          <p className="text-sm text-slate-500">
            Visão consolidada dos sistemas clientes, mensalidades e fila de suporte.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadDashboard}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <Link
            href="/sistemas?novo=1"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Novo Sistema
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Recebido no mês
            </p>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{formatBRL(kpis.recebido_mes)}</p>
          <p className="mt-1 text-xs text-slate-500">
            Previsto (MRR): <strong className="text-slate-700">{formatBRL(kpis.mrr_previsto)}</strong> · {kpis.pagamentos_mes_qtd} pago(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Sistemas Ativos
            </p>
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <Server className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {kpis.ativos} <span className="text-sm font-normal text-slate-400">/ {kpis.total_sistemas}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.aviso_vencimento} a vencer em 5d · {kpis.isentos} isento(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Atenção / Bloqueados
            </p>
            <div className="rounded-lg bg-rose-50 p-2 text-rose-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{kpis.bloqueados}</p>
          <p className="mt-1 text-xs text-slate-500">
            Bloqueados · <strong className="text-orange-600">{kpis.tolerancia}</strong> em período de tolerância
          </p>
        </div>

        <Link
          href="/suporte"
          className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Chat de Suporte
            </p>
            <div className="rounded-lg bg-amber-50 p-2 text-amber-600">
              <MessageSquare className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {kpis.suporte_abertos} <span className="text-sm font-normal text-slate-400">abertos</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.suporte_nao_lidas > 0 ? (
              <span className="font-semibold text-rose-600">
                {kpis.suporte_nao_lidas} mensagem(ns) não lida(s)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-600">
                <CheckCircle2 className="h-3.5 w-3.5" /> Tudo respondido
              </span>
            )}
          </p>
        </Link>
      </div>

      {/* Two columns: Próximos Vencimentos & Suporte Pendente */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Próximos Vencimentos & Atrasos</h2>
            <Link
              href="/sistemas"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Ver todos <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {data!.proximos_vencimentos.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhum sistema cadastrado ainda.{' '}
              <Link href="/sistemas?novo=1" className="font-medium text-indigo-600 hover:underline">
                Cadastrar o primeiro sistema
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Sistema / Cliente</th>
                    <th className="px-5 py-3 font-medium">Vencimento</th>
                    <th className="px-5 py-3 font-medium">Valor</th>
                    <th className="px-5 py-3 font-medium">Situação</th>
                    <th className="px-5 py-3 text-right font-medium">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data!.proximos_vencimentos.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900">{s.nome}</p>
                        <p className="text-xs text-slate-500">{s.cliente_nome}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-800">{formatDateBR(s.proximo_vencimento)}</p>
                        <p className="text-xs text-slate-500">
                          {s.licenca.dias_restantes < 0
                            ? `${s.licenca.dias_atraso}d em atraso`
                            : s.licenca.dias_restantes === 0
                              ? 'Vence hoje'
                              : `em ${s.licenca.dias_restantes}d`}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-800">
                        {formatBRL(s.valor_mensal)}
                      </td>
                      <td className="px-5 py-3.5">
                        <LicencaBadge situacao={s.licenca.situacao} />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/sistemas/${s.id}`}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                        >
                          Gerenciar →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Conversas abertas */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Suporte em Aberto</h2>
            <Link
              href="/suporte"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Abrir chat <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {data!.conversas_pendentes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhum atendimento aberto no momento.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data!.conversas_pendentes.map((c) => (
                <Link
                  key={c.id}
                  href={`/suporte?conversa=${c.id}`}
                  className="block px-5 py-3.5 transition hover:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {c.sistema_nome}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {c.usuario_externo_nome} · {c.assunto}
                      </p>
                    </div>
                    {c.nao_lidas_admin > 0 ? (
                      <span className="shrink-0 rounded-full bg-rose-500 px-2 py-0.5 text-xs font-bold text-white">
                        {c.nao_lidas_admin}
                      </span>
                    ) : (
                      <SuporteBadge status={c.status} />
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-slate-600">
                      {c.ultima_mensagem_preview || 'Sem mensagens'}
                    </p>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatRelativeTime(c.ultima_mensagem_em)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Últimos Pagamentos */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-slate-400" />
            <h2 className="text-base font-semibold text-slate-900">Últimas Cobranças e Pagamentos</h2>
          </div>
          <Link
            href="/financeiro"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
          >
            Ver financeiro <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {data!.ultimos_pagamentos.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhuma cobrança registrada ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Sistema</th>
                  <th className="px-5 py-3 font-medium">Referência</th>
                  <th className="px-5 py-3 font-medium">Método</th>
                  <th className="px-5 py-3 font-medium">Valor</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Data</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data!.ultimos_pagamentos.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <Link href={`/sistemas/${p.sistema_id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                        {p.sistema_nome}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{p.referencia}</td>
                    <td className="px-5 py-3 text-xs font-medium text-slate-500">
                      {p.metodo === 'MANUAL' ? 'Manual' : 'Pix Efí'}
                    </td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{formatBRL(p.valor)}</td>
                    <td className="px-5 py-3">
                      <PagamentoBadge status={p.status} />
                    </td>
                    <td className="px-5 py-3 text-right text-xs text-slate-500">
                      {formatDateBR(p.pago_em || p.criado_em)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

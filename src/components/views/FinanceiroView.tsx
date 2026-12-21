'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  QrCode,
  RefreshCw,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { PagamentoBadge } from '@/components/StatusBadge';
import { formatBRL, formatDateTimeBR } from '@/lib/format';

interface PagamentoItem {
  id: number;
  sistema_id: number;
  sistema_nome: string;
  cliente_nome: string;
  txid: string;
  referencia: string;
  valor: number;
  metodo: string;
  status: string;
  ambiente: string;
  pix_copia_cola: string | null;
  qrcode_base64: string | null;
  pago_em: string | null;
  criado_em: string;
}

interface ResumoFinanceiro {
  recebido_total: number;
  recebido_mes: number;
  pendente_total: number;
  qtd_pagos: number;
  qtd_pendentes: number;
}

export default function FinanceiroPage() {
  const [pagamentos, setPagamentos] = useState<PagamentoItem[]>([]);
  const [resumo, setResumo] = useState<ResumoFinanceiro>({
    recebido_total: 0,
    recebido_mes: 0,
    pendente_total: 0,
    qtd_pagos: 0,
    qtd_pendentes: 0,
  });
  const [statusFiltro, setStatusFiltro] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncTxid, setSyncTxid] = useState('');
  const [actionId, setActionId] = useState<number | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [qrModal, setQrModal] = useState<PagamentoItem | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    tipo: 'revogar' | 'excluir';
    item: PagamentoItem;
  } | null>(null);
  const [copiado, setCopiado] = useState(false);

  async function carregar() {
    setLoading(true);
    try {
      const qs = statusFiltro ? `?status=${statusFiltro}` : '';
      const res = await fetch(`/api/admin/financeiro${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) {
        setPagamentos(data.pagamentos || []);
        if (data.resumo) setResumo(data.resumo);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFiltro]);

  async function sincronizar(txid: string) {
    setSyncTxid(txid);
    setAviso(null);
    try {
      const res = await fetch(`/api/admin/financeiro/${encodeURIComponent(txid)}/sincronizar`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAviso({ tipo: 'erro', texto: data.erro || 'Erro ao consultar na Efí.' });
        return;
      }
      setAviso({
        tipo: 'ok',
        texto: data.pago
          ? 'Pagamento confirmado! Vencimento do sistema renovado automaticamente.'
          : `Status na Efí: ${data.statusEfi || data.pagamento?.status || 'PENDENTE'}.`,
      });
      await carregar();
    } finally {
      setSyncTxid('');
    }
  }

  async function executarAcaoConfirmada() {
    if (!confirmModal) return;
    const { tipo, item } = confirmModal;
    setActionId(item.id);
    setAviso(null);
    try {
      const res =
        tipo === 'revogar'
          ? await fetch(`/api/admin/financeiro/item/${item.id}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ acao: 'revogar' }),
            })
          : await fetch(`/api/admin/financeiro/item/${item.id}`, {
              method: 'DELETE',
            });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAviso({ tipo: 'erro', texto: data.erro || 'Não foi possível concluir a ação.' });
        return;
      }
      if (tipo === 'revogar') {
        setAviso({
          tipo: 'ok',
          texto: data.revogadoNaEfi
            ? 'Código Pix revogado diretamente na Efí Bank e cobrança encerrada!'
            : 'Cobrança encerrada e marcada como cancelada.',
        });
      } else {
        setAviso({
          tipo: 'ok',
          texto: data.revogadoNaEfi
            ? 'Código Pix revogado na Efí e cobrança excluída do histórico.'
            : 'Cobrança excluída do histórico com sucesso.',
        });
      }
      setConfirmModal(null);
      await carregar();
    } finally {
      setActionId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pagamentos & Vencimentos</h1>
          <p className="text-sm text-slate-500">
            Histórico unificado de cobranças Pix Efí e baixas manuais de todos os sistemas.
          </p>
        </div>
        <button
          onClick={carregar}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {/* KPIs Financeiro */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Recebido no Mês</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatBRL(resumo.recebido_mes)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Total Recebido</span>
            <CheckCircle2 className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatBRL(resumo.recebido_total)}</p>
          <p className="mt-1 text-xs text-slate-500">{resumo.qtd_pagos} pagamento(s) concluído(s)</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Cobranças Pendentes</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatBRL(resumo.pendente_total)}</p>
          <p className="mt-1 text-xs text-slate-500">{resumo.qtd_pendentes} aguardando pagamento</p>
        </div>
      </div>

      {aviso && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            aviso.tipo === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {aviso.texto}
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { value: '', label: 'Todos' },
          { value: 'PAGO', label: 'Pagos' },
          { value: 'PENDENTE', label: 'Pendentes' },
          { value: 'EXPIRADO', label: 'Expirados' },
          { value: 'CANCELADO', label: 'Cancelados' },
        ].map((f) => (
          <button
            key={f.value}
            onClick={() => setStatusFiltro(f.value)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFiltro === f.value
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Tabela */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Carregando pagamentos...</div>
        ) : pagamentos.length === 0 ? (
          <div className="flex flex-col items-center p-12 text-center">
            <CreditCard className="mb-3 h-7 w-7 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">Nenhum registro encontrado.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Sistema / Cliente</th>
                  <th className="px-5 py-3">Ref.</th>
                  <th className="px-5 py-3">Método</th>
                  <th className="px-5 py-3">Valor</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Data</th>
                  <th className="px-5 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagamentos.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <Link href={`/sistemas/${p.sistema_id}`} className="font-semibold text-slate-900 hover:text-indigo-600">
                        {p.sistema_nome}
                      </Link>
                      <p className="text-xs text-slate-500">{p.cliente_nome}</p>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-700">{p.referencia}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {p.metodo === 'MANUAL' ? 'Manual' : `Pix Efí (${p.ambiente})`}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{formatBRL(p.valor)}</td>
                    <td className="px-5 py-3.5">
                      <PagamentoBadge status={p.status} />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {p.pago_em ? formatDateTimeBR(p.pago_em) : formatDateTimeBR(p.criado_em)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {p.pix_copia_cola && p.status === 'PENDENTE' && (
                          <button
                            onClick={() => {
                              setCopiado(false);
                              setQrModal(p);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            QR
                          </button>
                        )}
                        {p.metodo === 'PIX_EFI' && p.status === 'PENDENTE' && (
                          <button
                            disabled={syncTxid === p.txid}
                            onClick={() => sincronizar(p.txid)}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${syncTxid === p.txid ? 'animate-spin' : ''}`} />
                            Consultar Efí
                          </button>
                        )}
                        {p.status === 'PENDENTE' && (
                          <button
                            disabled={actionId === p.id}
                            onClick={() => setConfirmModal({ tipo: 'revogar', item: p })}
                            title="Revogar QR Code Pix na Efí e encerrar cobrança"
                            className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Revogar Pix
                          </button>
                        )}
                        {p.status !== 'PAGO' && (
                          <button
                            disabled={actionId === p.id}
                            onClick={() => setConfirmModal({ tipo: 'excluir', item: p })}
                            title="Excluir cobrança"
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal QR */}
      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">{qrModal.sistema_nome}</h3>
                <p className="text-xs text-slate-500">
                  Ref. {qrModal.referencia} · {formatBRL(qrModal.valor)}
                </p>
              </div>
              <button onClick={() => setQrModal(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            {qrModal.qrcode_base64 && (
              <div className="mb-4 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrModal.qrcode_base64}
                  alt="QR Code Pix"
                  className="h-56 w-56 rounded-xl border border-slate-200 p-2"
                />
              </div>
            )}
            <textarea
              readOnly
              rows={3}
              value={qrModal.pix_copia_cola || ''}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-xs"
            />
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(qrModal.pix_copia_cola || '');
                setCopiado(true);
              }}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Copy className="h-3.5 w-3.5" />
              {copiado ? 'Código Pix copiado!' : 'Copiar Pix Copia e Cola'}
            </button>
          </div>
        </div>
      )}

      {/* Modal Confirmar Revogação / Exclusão */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-3 flex items-start gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  confirmModal.tipo === 'revogar'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {confirmModal.tipo === 'revogar' ? (
                  <Ban className="h-5 w-5" />
                ) : (
                  <Trash2 className="h-5 w-5" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {confirmModal.tipo === 'revogar' ? 'Revogar Código Pix?' : 'Excluir Cobrança?'}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {confirmModal.item.sistema_nome} · Ref. {confirmModal.item.referencia} ·{' '}
                  {formatBRL(confirmModal.item.valor)}
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600">
              {confirmModal.tipo === 'revogar'
                ? 'Esta cobrança será cancelada diretamente na Efí Bank e o QR Code deixará de aceitar pagamentos imediatamente.'
                : confirmModal.item.status === 'PENDENTE'
                  ? 'A cobrança será revogada na Efí Bank (encerrando o QR Code) e removida permanentemente do histórico.'
                  : 'Este registro será removido permanentemente do histórico de pagamentos.'}
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionId !== null}
                onClick={() => setConfirmModal(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={actionId !== null}
                onClick={executarAcaoConfirmada}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                  confirmModal.tipo === 'revogar'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {actionId !== null
                  ? 'Processando...'
                  : confirmModal.tipo === 'revogar'
                    ? 'Sim, revogar Pix'
                    : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

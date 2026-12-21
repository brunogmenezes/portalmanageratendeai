'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  FolderGit2,
  KeyRound,
  Play,
  QrCode,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { LicencaBadge, PagamentoBadge } from '@/components/StatusBadge';
import { formatBRL, formatDateBR, formatDateTimeBR } from '@/lib/format';

interface SistemaDetail {
  id: number;
  nome: string;
  cliente_nome: string;
  cnpj_cpf: string | null;
  email_contato: string | null;
  whatsapp: string | null;
  tipo_sistema: string;
  url_sistema: string | null;
  api_key: string;
  plano_nome: string;
  valor_mensal: number;
  dia_vencimento: number;
  proximo_vencimento: string;
  dias_tolerancia: number;
  status: string;
  observacoes: string | null;
  pasta_nome: string | null;
  db_nome: string | null;
  git_repo: string | null;
  nginx_dominio: string | null;
  ultimo_ping_em: string | null;
  licenca: {
    situacao: string;
    dias_restantes: number;
    dias_atraso: number;
    bloqueado: boolean;
    mensagem: string;
  };
}

interface PagamentoRow {
  id: number;
  txid: string;
  referencia: string;
  valor: number;
  metodo: string;
  status: string;
  pix_copia_cola: string | null;
  qrcode_base64: string | null;
  pago_em: string | null;
  criado_em: string;
}

interface LogRow {
  id: number;
  acao: string;
  admin_nome: string | null;
  detalhes: Record<string, unknown>;
  criado_em: string;
}

export default function SistemaDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id);

  const [sistema, setSistema] = useState<SistemaDetail | null>(null);
  const [pagamentos, setPagamentos] = useState<PagamentoRow[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [copiado, setCopiado] = useState('');
  const [busy, setBusy] = useState(false);

  const [pixModal, setPixModal] = useState<PagamentoRow | null>(null);
  const [confirmPagModal, setConfirmPagModal] = useState<{
    tipo: 'revogar' | 'excluir';
    item: PagamentoRow;
  } | null>(null);
  const [manualModal, setManualModal] = useState(false);
  const [manualForm, setManualForm] = useState({ valor: '', observacoes: '', renovar: true });
  const [provOpts, setProvOpts] = useState({
    criar_pasta: true,
    criar_db: true,
    importar_sql: true,
    criar_nginx: false,
    executar_certbot: false,
  });
  const [provEtapas, setProvEtapas] = useState<Array<{ etapa: string; ok: boolean; detalhe: string }>>([]);

  const [editForm, setEditForm] = useState({
    nome: '',
    cliente_nome: '',
    cnpj_cpf: '',
    email_contato: '',
    whatsapp: '',
    tipo_sistema: '',
    url_sistema: '',
    plano_nome: '',
    valor_mensal: '',
    dia_vencimento: '',
    proximo_vencimento: '',
    dias_tolerancia: '',
    status: 'ATIVA',
    observacoes: '',
    pasta_nome: '',
    db_nome: '',
    nginx_dominio: '',
  });

  async function carregar() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/sistemas/${id}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ tipo: 'erro', texto: data.erro || 'Sistema não encontrado.' });
        return;
      }
      const s: SistemaDetail = data.sistema;
      setSistema(s);
      setPagamentos(data.pagamentos || []);
      setLogs(data.logs || []);
      setManualForm((prev) => ({ ...prev, valor: String(s.valor_mensal) }));
      setEditForm({
        nome: s.nome || '',
        cliente_nome: s.cliente_nome || '',
        cnpj_cpf: s.cnpj_cpf || '',
        email_contato: s.email_contato || '',
        whatsapp: s.whatsapp || '',
        tipo_sistema: s.tipo_sistema || '',
        url_sistema: s.url_sistema || '',
        plano_nome: s.plano_nome || '',
        valor_mensal: String(s.valor_mensal ?? 0),
        dia_vencimento: String(s.dia_vencimento ?? 10),
        proximo_vencimento: String(s.proximo_vencimento || '').slice(0, 10),
        dias_tolerancia: String(s.dias_tolerancia ?? 5),
        status: s.status || 'ATIVA',
        observacoes: s.observacoes || '',
        pasta_nome: s.pasta_nome || '',
        db_nome: s.db_nome || '',
        nginx_dominio: s.nginx_dominio || '',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function notify(tipo: 'ok' | 'erro', texto: string) {
    setFeedback({ tipo, texto });
    setTimeout(() => setFeedback(null), 6000);
  }

  async function copiarTexto(key: string, texto: string) {
    await navigator.clipboard.writeText(texto);
    setCopiado(key);
    setTimeout(() => setCopiado(''), 2000);
  }

  async function acaoRapida(payload: Record<string, unknown>, msgSucesso: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sistemas/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify('erro', data.erro || 'Erro ao executar ação.');
        return;
      }
      notify('ok', msgSucesso);
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleSalvarEdicao(e: React.FormEvent) {
    e.preventDefault();
    await acaoRapida(
      {
        ...editForm,
        valor_mensal: Number(editForm.valor_mensal),
        dia_vencimento: Number(editForm.dia_vencimento),
        dias_tolerancia: Number(editForm.dias_tolerancia),
      },
      'Dados do sistema salvos com sucesso.'
    );
  }

  async function handleGerarPix(forcarNovo = false) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sistemas/${id}/pix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: 'pix', forcar_novo: forcarNovo }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify('erro', data.erro || 'Erro ao gerar Pix.');
        return;
      }
      setPixModal(data.pagamento);
      notify('ok', data.reutilizado ? 'Cobrança Pix ativa recuperada.' : 'Nova cobrança Pix gerada na Efí!');
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleBaixaManual(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sistemas/${id}/pix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: 'manual',
          valor: Number(manualForm.valor),
          observacoes: manualForm.observacoes,
          renovar: manualForm.renovar,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify('erro', data.erro || 'Erro ao registrar baixa manual.');
        return;
      }
      setManualModal(false);
      notify('ok', 'Pagamento manual registrado e assinatura atualizada!');
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleSincronizarPix(txid: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/financeiro/${encodeURIComponent(txid)}/sincronizar`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify('erro', data.erro || 'Erro ao consultar na Efí.');
        return;
      }
      notify(
        'ok',
        data.pago
          ? 'Pagamento Pix confirmado! Assinatura renovada automaticamente.'
          : `Status atual na Efí: ${data.statusEfi || data.pagamento?.status || 'PENDENTE'}.`
      );
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmarAcaoPagamento() {
    if (!confirmPagModal) return;
    const { tipo, item } = confirmPagModal;
    setBusy(true);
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
        notify('erro', data.erro || 'Não foi possível concluir a ação.');
        return;
      }
      setConfirmPagModal(null);
      notify(
        'ok',
        tipo === 'revogar'
          ? data.revogadoNaEfi
            ? 'Código Pix revogado diretamente na Efí Bank e cobrança encerrada!'
            : 'Cobrança encerrada e marcada como cancelada.'
          : data.revogadoNaEfi
            ? 'Código Pix revogado na Efí e cobrança excluída.'
            : 'Cobrança excluída do histórico.'
      );
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleProvisionarAgora() {
    setBusy(true);
    setProvEtapas([]);
    try {
      const res = await fetch(`/api/admin/sistemas/${id}/provisionar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pasta_nome: editForm.pasta_nome,
          db_nome: editForm.db_nome,
          nginx_dominio: editForm.nginx_dominio,
          ...provOpts,
          executar_certbot: provOpts.criar_nginx && provOpts.executar_certbot,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify('erro', data.erro || 'Erro ao provisionar sistema.');
        return;
      }
      setProvEtapas(data.provisionamento?.etapas || []);
      notify(
        data.provisionamento?.ok ? 'ok' : 'erro',
        data.provisionamento?.ok
          ? 'Provisionamento concluído com sucesso!'
          : 'Provisionamento executado com avisos/erros — confira as etapas abaixo.'
      );
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleExcluir() {
    if (!confirm(`Tem certeza que deseja excluir o sistema "${sistema?.nome}" e todo seu histórico?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sistemas/${id}`, { method: 'DELETE' });
      if (res.ok) {
        router.push('/sistemas');
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading && !sistema) {
    return <div className="p-8 text-sm text-slate-500">Carregando sistema...</div>;
  }
  if (!sistema) {
    return (
      <div className="space-y-3 p-8">
        <p className="text-sm text-rose-600">{feedback?.texto || 'Sistema não encontrado.'}</p>
        <Link href="/sistemas" className="text-sm font-medium text-indigo-600 hover:underline">
          ← Voltar para Sistemas
        </Link>
      </div>
    );
  }

  const portalOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://SEU_SERVIDOR:3005';
  const phpSnippet = `<?php
define('MANAGER_API_URL', '${portalOrigin}');
define('MANAGER_API_KEY', '${sistema.api_key}');`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Link
            href="/sistemas"
            className="mt-1 rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">{sistema.nome}</h1>
              <LicencaBadge situacao={sistema.licenca.situacao} />
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              {sistema.cliente_nome} · {sistema.licenca.mensagem}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={busy}
            onClick={() => handleGerarPix(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <QrCode className="h-4 w-4" />
            Gerar Pix
          </button>
          <button
            disabled={busy}
            onClick={() => setManualModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            Baixa Manual
          </button>
          <button
            disabled={busy}
            onClick={() => acaoRapida({ acao: 'prorrogar', dias: 15 }, 'Vencimento prorrogado em +15 dias.')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CalendarPlus className="h-4 w-4" />
            +15 dias
          </button>
          {sistema.status === 'SUSPENSA' ? (
            <button
              disabled={busy}
              onClick={() => acaoRapida({ acao: 'alterar_status', status: 'ATIVA' }, 'Sistema liberado!')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              <Shield className="h-4 w-4" />
              Liberar
            </button>
          ) : (
            <button
              disabled={busy}
              onClick={() => acaoRapida({ acao: 'alterar_status', status: 'SUSPENSA' }, 'Sistema suspenso.')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Ban className="h-4 w-4" />
              Bloquear
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.tipo === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.texto}
        </div>
      )}

      {/* Integração API Key */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-indigo-950">
            <KeyRound className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-bold">Credencial de Integração (API Key)</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => copiarTexto('apikey', sistema.api_key)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-xs ring-1 ring-indigo-200 hover:bg-indigo-50"
            >
              {copiado === 'apikey' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiado === 'apikey' ? 'Copiada!' : 'Copiar API Key'}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (confirm('Gerar nova API Key? A chave antiga deixará de funcionar imediatamente.')) {
                  acaoRapida({ acao: 'regenerar_api_key' }, 'Nova API Key gerada.');
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerar
            </button>
          </div>
        </div>
        <p className="mt-2 break-all rounded-lg bg-slate-900 px-3.5 py-2.5 font-mono text-xs text-indigo-200">
          {sistema.api_key}
        </p>
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium text-indigo-900">
              Snippet pronto para <code className="rounded bg-white/80 px-1 py-0.5">config_manager.php</code> (AtendeAí / PHP):
            </span>
            <button
              onClick={() => copiarTexto('snippet', phpSnippet)}
              className="text-xs font-semibold text-indigo-700 hover:underline"
            >
              {copiado === 'snippet' ? 'Copiado!' : 'Copiar snippet'}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-200">
            {phpSnippet}
          </pre>
        </div>
      </div>

      {/* Formulário de Edição */}
      <form onSubmit={handleSalvarEdicao} className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Dados do Sistema & Assinatura</h2>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            Salvar Alterações
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Nome do Sistema</label>
            <input
              required
              value={editForm.nome}
              onChange={(e) => setEditForm({ ...editForm, nome: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Cliente / Empresa</label>
            <input
              required
              value={editForm.cliente_nome}
              onChange={(e) => setEditForm({ ...editForm, cliente_nome: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Tipo</label>
            <input
              value={editForm.tipo_sistema}
              onChange={(e) => setEditForm({ ...editForm, tipo_sistema: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">CNPJ / CPF</label>
            <input
              value={editForm.cnpj_cpf}
              onChange={(e) => setEditForm({ ...editForm, cnpj_cpf: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">WhatsApp</label>
            <input
              value={editForm.whatsapp}
              onChange={(e) => setEditForm({ ...editForm, whatsapp: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">URL do Sistema</label>
            <input
              value={editForm.url_sistema}
              onChange={(e) => setEditForm({ ...editForm, url_sistema: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Plano</label>
            <input
              value={editForm.plano_nome}
              onChange={(e) => setEditForm({ ...editForm, plano_nome: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Valor Mensal (R$)</label>
            <input
              type="number"
              step="0.01"
              value={editForm.valor_mensal}
              onChange={(e) => setEditForm({ ...editForm, valor_mensal: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
            <select
              value={editForm.status}
              onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="ATIVA">ATIVA</option>
              <option value="VENCIDA">VENCIDA</option>
              <option value="SUSPENSA">SUSPENSA</option>
              <option value="ISENTA">ISENTA</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Próximo Vencimento</label>
            <input
              type="date"
              value={editForm.proximo_vencimento}
              onChange={(e) => setEditForm({ ...editForm, proximo_vencimento: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Dia Vencimento</label>
            <input
              type="number"
              min="1"
              max="28"
              value={editForm.dia_vencimento}
              onChange={(e) => setEditForm({ ...editForm, dia_vencimento: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Dias de Tolerância</label>
            <input
              type="number"
              min="0"
              value={editForm.dias_tolerancia}
              onChange={(e) => setEditForm({ ...editForm, dias_tolerancia: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="mt-4">
          <label className="mb-1 block text-xs font-medium text-slate-600">Observações</label>
          <textarea
            rows={2}
            value={editForm.observacoes}
            onChange={(e) => setEditForm({ ...editForm, observacoes: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </form>

      {/* Infraestrutura & Provisionamento */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FolderGit2 className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Infraestrutura & Provisionamento</h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleProvisionarAgora}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {busy ? 'Executando...' : 'Executar Provisionamento'}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Pasta (/var/www/html/...)</label>
            <input
              value={editForm.pasta_nome}
              onChange={(e) => setEditForm({ ...editForm, pasta_nome: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })}
              placeholder="lojacentro"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Banco PostgreSQL</label>
            <input
              value={editForm.db_nome}
              onChange={(e) => setEditForm({ ...editForm, db_nome: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
              placeholder="atendeai_lojacentro"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Domínio Nginx</label>
            <input
              value={editForm.nginx_dominio}
              onChange={(e) => setEditForm({ ...editForm, nginx_dominio: e.target.value })}
              placeholder="cliente.netsolutions.com.br"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-700">
          <label className="flex items-center gap-1.5 font-medium">
            <input
              type="checkbox"
              checked={provOpts.criar_pasta}
              onChange={(e) => setProvOpts({ ...provOpts, criar_pasta: e.target.checked })}
            />
            Criar pasta / Clonar Git
          </label>
          <label className="flex items-center gap-1.5 font-medium">
            <input
              type="checkbox"
              checked={provOpts.criar_db}
              onChange={(e) => setProvOpts({ ...provOpts, criar_db: e.target.checked })}
            />
            Criar banco DB
          </label>
          <label className="flex items-center gap-1.5 font-medium">
            <input
              type="checkbox"
              disabled={!provOpts.criar_db}
              checked={provOpts.criar_db && provOpts.importar_sql}
              onChange={(e) => setProvOpts({ ...provOpts, importar_sql: e.target.checked })}
            />
            Importar estruturadb.sql
          </label>
          <label className="flex items-center gap-1.5 font-medium">
            <input
              type="checkbox"
              checked={provOpts.criar_nginx}
              onChange={(e) =>
                setProvOpts({
                  ...provOpts,
                  criar_nginx: e.target.checked,
                  executar_certbot: e.target.checked ? provOpts.executar_certbot : false,
                })
              }
            />
            Configurar Nginx
          </label>
          {provOpts.criar_nginx && (
            <label className="flex items-center gap-1.5 font-semibold text-indigo-700">
              <input
                type="checkbox"
                checked={provOpts.executar_certbot}
                onChange={(e) => setProvOpts({ ...provOpts, executar_certbot: e.target.checked })}
              />
              Rodar Certbot SSL
            </label>
          )}
        </div>

        {provEtapas.length > 0 && (
          <div className="mt-4 space-y-2">
            {provEtapas.map((et, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                  et.ok ? 'border-emerald-200 bg-emerald-50/50 text-slate-700' : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                {et.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <div>
                  <span className="font-bold">{et.etapa}:</span> {et.detalhe}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Histórico de Pagamentos */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Histórico de Pagamentos</h2>
        </div>
        {pagamentos.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Nenhum pagamento registrado para este sistema.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Referência</th>
                  <th className="px-5 py-3">Método</th>
                  <th className="px-5 py-3">Valor</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Criado / Pago</th>
                  <th className="px-5 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagamentos.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{p.referencia}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {p.metodo === 'MANUAL' ? 'Manual' : 'Pix Efí'}
                    </td>
                    <td className="px-5 py-3 font-semibold">{formatBRL(p.valor)}</td>
                    <td className="px-5 py-3">
                      <PagamentoBadge status={p.status} />
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {p.pago_em ? `Pago em ${formatDateTimeBR(p.pago_em)}` : `Criado em ${formatDateTimeBR(p.criado_em)}`}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        {p.pix_copia_cola && p.status === 'PENDENTE' && (
                          <>
                            <button
                              onClick={() => setPixModal(p)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              QR
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => handleSincronizarPix(p.txid)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Verificar Efí
                            </button>
                          </>
                        )}
                        {p.status === 'PENDENTE' && (
                          <button
                            disabled={busy}
                            onClick={() => setConfirmPagModal({ tipo: 'revogar', item: p })}
                            title="Revogar código Pix na Efí e encerrar cobrança"
                            className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Revogar Pix
                          </button>
                        )}
                        {p.status !== 'PAGO' && (
                          <button
                            disabled={busy}
                            onClick={() => setConfirmPagModal({ tipo: 'excluir', item: p })}
                            title="Excluir cobrança"
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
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

      {/* Auditoria + Zona de perigo */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Logs Recentes</h2>
          {logs.length === 0 ? (
            <p className="text-xs text-slate-500">Sem registros ainda.</p>
          ) : (
            <div className="space-y-2">
              {logs.slice(0, 10).map((l) => (
                <div key={l.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-800">{l.acao}</span>
                    {l.admin_nome && <span className="ml-2 text-slate-500">por {l.admin_nome}</span>}
                  </div>
                  <span className="text-slate-400">{formatDateTimeBR(l.criado_em)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-5">
          <h2 className="text-sm font-bold text-rose-900">Zona de Perigo</h2>
          <p className="mt-1 text-xs text-rose-700">
            Excluir este sistema removerá definitivamente seus pagamentos e conversas de suporte.
          </p>
          <button
            disabled={busy}
            onClick={handleExcluir}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Excluir Sistema
          </button>
        </div>
      </div>

      {/* Modal QR Code Pix */}
      {pixModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Cobrança Pix — {formatBRL(pixModal.valor)}</h3>
              <button onClick={() => setPixModal(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            {pixModal.qrcode_base64 && (
              <div className="mb-4 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pixModal.qrcode_base64}
                  alt="QR Code Pix"
                  className="h-56 w-56 rounded-xl border border-slate-200 p-2"
                />
              </div>
            )}
            {pixModal.pix_copia_cola && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Pix Copia e Cola</label>
                <textarea
                  readOnly
                  rows={3}
                  value={pixModal.pix_copia_cola}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-xs text-slate-700"
                />
                <button
                  onClick={() => copiarTexto('pixmodal', pixModal.pix_copia_cola || '')}
                  className="mt-2 w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {copiado === 'pixmodal' ? 'Código Pix copiado!' : 'Copiar Código Pix'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Baixa Manual */}
      {manualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Registrar Pagamento Manual</h3>
              <button onClick={() => setManualModal(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleBaixaManual} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Valor Pago (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={manualForm.valor}
                  onChange={(e) => setManualForm({ ...manualForm, valor: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Observações</label>
                <input
                  value={manualForm.observacoes}
                  onChange={(e) => setManualForm({ ...manualForm, observacoes: e.target.value })}
                  placeholder="Ex: Pix direto / transferência bancária"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={manualForm.renovar}
                  onChange={(e) => setManualForm({ ...manualForm, renovar: e.target.checked })}
                  className="rounded border-slate-300"
                />
                Renovar próximo vencimento (+1 mês) e liberar acesso
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Confirmar Pagamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Revogação / Exclusão de Cobrança */}
      {confirmPagModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-3 flex items-start gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  confirmPagModal.tipo === 'revogar'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {confirmPagModal.tipo === 'revogar' ? (
                  <Ban className="h-5 w-5" />
                ) : (
                  <Trash2 className="h-5 w-5" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {confirmPagModal.tipo === 'revogar' ? 'Revogar Código Pix?' : 'Excluir Cobrança?'}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Ref. {confirmPagModal.item.referencia} · {formatBRL(confirmPagModal.item.valor)}
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600">
              {confirmPagModal.tipo === 'revogar'
                ? 'Esta cobrança será cancelada diretamente na Efí Bank e o QR Code deixará de aceitar pagamentos imediatamente.'
                : confirmPagModal.item.status === 'PENDENTE'
                  ? 'A cobrança será revogada na Efí Bank (encerrando o QR Code) e removida permanentemente do histórico.'
                  : 'Este registro será removido permanentemente do histórico de pagamentos.'}
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmPagModal(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmarAcaoPagamento}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                  confirmPagModal.tipo === 'revogar'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {busy
                  ? 'Processando...'
                  : confirmPagModal.tipo === 'revogar'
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

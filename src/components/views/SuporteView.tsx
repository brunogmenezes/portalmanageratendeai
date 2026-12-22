'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Send,
  X,
} from 'lucide-react';
import { LicencaBadge, SuporteBadge } from '@/components/StatusBadge';
import { formatBRL, formatDateBR, formatDateTimeBR, formatRelativeTime } from '@/lib/format';

interface ConversaResumo {
  id: number;
  sistema_id: number;
  sistema_nome: string;
  cliente_nome: string;
  url_sistema: string | null;
  whatsapp: string | null;
  plano_nome: string;
  valor_mensal: number;
  proximo_vencimento: string;
  assunto: string;
  usuario_externo_nome: string;
  status: 'ABERTO' | 'EM_ATENDIMENTO' | 'RESOLVIDO';
  nao_lidas_admin: number;
  ultima_mensagem_preview: string | null;
  ultima_mensagem_em: string;
  licenca: {
    situacao: string;
    bloqueado: boolean;
    dias_restantes: number;
  };
}

interface Mensagem {
  id: number;
  remetente_tipo: 'CLIENTE' | 'ADMIN' | 'SISTEMA';
  remetente_nome: string;
  conteudo: string;
  anexo_url: string | null;
  anexo_nome: string | null;
  criado_em: string;
}

interface SistemaOption {
  id: number;
  nome: string;
  cliente_nome: string;
}

function SuporteContent() {
  const searchParams = useSearchParams();
  const initialConvId = Number(searchParams.get('conversa') || 0);

  const [conversas, setConversas] = useState<ConversaResumo[]>([]);
  const [selectedId, setSelectedId] = useState<number>(initialConvId);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [filtroStatus, setFiltroStatus] = useState('');
  const [busca, setBusca] = useState('');
  const [texto, setTexto] = useState('');
  const [anexo, setAnexo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);

  const [novaModal, setNovaModal] = useState(false);
  const [sistemasList, setSistemasList] = useState<SistemaOption[]>([]);
  const [novaForm, setNovaForm] = useState({ sistema_id: '', assunto: '', mensagem: '' });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastMsgCountRef = useRef(0);
  const selectedIdRef = useRef<number>(initialConvId);
  selectedIdRef.current = selectedId;

  const selectedConversa = conversas.find((c) => c.id === selectedId) || null;

  async function carregarConversas() {
    const qs = new URLSearchParams();
    if (filtroStatus) qs.set('status', filtroStatus);
    if (busca.trim()) qs.set('q', busca.trim());
    const res = await fetch(`/api/admin/suporte/conversas?${qs.toString()}`, { cache: 'no-store' });
    const data = await res.json();
    if (data.ok) {
      const list: ConversaResumo[] = data.conversas || [];
      setConversas(list);
      if (list.length > 0) {
        setSelectedId((prev) => (prev ? prev : list[0].id));
      }
    }
  }

  async function carregarMensagens(convId: number) {
    if (!convId) return;
    const res = await fetch(`/api/admin/suporte/conversas/${convId}`, { cache: 'no-store' });
    const data = await res.json();
    if (data.ok && selectedIdRef.current === convId) {
      const list: Mensagem[] = data.mensagens || [];
      setMensagens(list);
      if (list.length !== lastMsgCountRef.current) {
        lastMsgCountRef.current = list.length;
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      }
    }
  }

  useEffect(() => {
    carregarConversas();
    const timer = setInterval(carregarConversas, 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtroStatus, busca]);

  useEffect(() => {
    if (!selectedId) {
      setMensagens([]);
      return;
    }
    lastMsgCountRef.current = 0;
    carregarMensagens(selectedId);
    const timer = setInterval(() => carregarMensagens(selectedId), 3000);
    return () => clearInterval(timer);
  }, [selectedId]);

  async function abrirModalNovaConversa() {
    setNovaModal(true);
    const res = await fetch('/api/admin/sistemas', { cache: 'no-store' });
    const data = await res.json();
    if (data.ok) {
      setSistemasList(data.sistemas || []);
    }
  }

  async function handleCriarConversa(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/suporte/conversas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sistema_id: Number(novaForm.sistema_id),
        assunto: novaForm.assunto || 'Contato da equipe de suporte',
        mensagem: novaForm.mensagem,
      }),
    });
    const data = await res.json();
    if (data.ok && data.conversa) {
      setNovaModal(false);
      setNovaForm({ sistema_id: '', assunto: '', mensagem: '' });
      await carregarConversas();
      setSelectedId(data.conversa.id);
    }
  }

  async function handleEnviarMensagem(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || (!texto.trim() && !anexo)) return;
    setEnviando(true);
    try {
      let res: Response;
      if (anexo) {
        const fd = new FormData();
        fd.append('conteudo', texto.trim());
        fd.append('anexo', anexo);
        res = await fetch(`/api/admin/suporte/conversas/${selectedId}`, {
          method: 'POST',
          body: fd,
        });
      } else {
        res = await fetch(`/api/admin/suporte/conversas/${selectedId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conteudo: texto.trim() }),
        });
      }
      if (res.ok) {
        setTexto('');
        setAnexo(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        await Promise.all([carregarMensagens(selectedId), carregarConversas()]);
      }
    } finally {
      setEnviando(false);
    }
  }

  async function alterarStatusConversa(status: 'ABERTO' | 'EM_ATENDIMENTO' | 'RESOLVIDO') {
    if (!selectedId) return;
    await fetch(`/api/admin/suporte/conversas/${selectedId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    await Promise.all([carregarMensagens(selectedId), carregarConversas()]);
  }

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Central de Suporte</h1>
          <p className="text-sm text-slate-500">
            Atendimento em formato de chat conectado diretamente aos sistemas dos seus clientes.
          </p>
        </div>
        <button
          onClick={abrirModalNovaConversa}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Iniciar Conversa
        </button>
      </div>

      {/* Layout Chat 3 Colunas */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:grid-cols-12">
        {/* Lista de Conversas */}
        <div className="flex min-h-0 flex-col border-b border-slate-200 lg:col-span-4 lg:border-b-0 lg:border-r xl:col-span-3">
          <div className="space-y-2.5 border-b border-slate-100 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar sistema ou assunto..."
                className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex gap-1">
              {[
                { v: '', l: 'Todos' },
                { v: 'ABERTO', l: 'Abertos' },
                { v: 'EM_ATENDIMENTO', l: 'Atendendo' },
                { v: 'RESOLVIDO', l: 'Resolvidos' },
              ].map((t) => (
                <button
                  key={t.v}
                  onClick={() => setFiltroStatus(t.v)}
                  className={`flex-1 rounded-md py-1 text-[11px] font-semibold transition ${
                    filtroStatus === t.v
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {t.l}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {conversas.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Nenhuma conversa de suporte encontrada.
              </div>
            ) : (
              conversas.map((c) => {
                const active = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full px-3.5 py-3 text-left transition ${
                      active ? 'bg-indigo-50/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {c.sistema_nome}
                      </p>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {formatRelativeTime(c.ultima_mensagem_em)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-medium text-slate-600">
                      {c.usuario_externo_nome} · {c.assunto}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-slate-500">
                        {c.ultima_mensagem_preview || 'Sem mensagens'}
                      </p>
                      {c.nao_lidas_admin > 0 ? (
                        <span className="shrink-0 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {c.nao_lidas_admin}
                        </span>
                      ) : (
                        <SuporteBadge status={c.status} />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Área do Chat */}
        <div className="flex min-h-0 flex-col lg:col-span-8 xl:col-span-6">
          {!selectedConversa ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
              <MessageSquare className="mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm font-medium text-slate-600">Selecione uma conversa para atender</p>
              <p className="mt-1 text-xs">
                As mensagens enviadas pelo widget de suporte nos sistemas clientes aparecem aqui em tempo real.
              </p>
            </div>
          ) : (
            <>
              {/* Header do Chat */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-sm font-bold text-slate-900">
                      {selectedConversa.sistema_nome}
                    </h2>
                    <SuporteBadge status={selectedConversa.status} />
                  </div>
                  <p className="truncate text-xs text-slate-500">
                    {selectedConversa.usuario_externo_nome} · {selectedConversa.assunto}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedConversa.status !== 'RESOLVIDO' ? (
                    <button
                      onClick={() => alterarStatusConversa('RESOLVIDO')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resolver
                    </button>
                  ) : (
                    <button
                      onClick={() => alterarStatusConversa('ABERTO')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reabrir
                    </button>
                  )}
                </div>
              </div>

              {/* Mensagens */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/40 p-4">
                {mensagens.map((m) => {
                  if (m.remetente_tipo === 'SISTEMA') {
                    return (
                      <div key={m.id} className="flex justify-center">
                        <span className="rounded-full bg-slate-200/80 px-3 py-1 text-[11px] font-medium text-slate-600">
                          {m.conteudo}
                        </span>
                      </div>
                    );
                  }
                  const isAdmin = m.remetente_tipo === 'ADMIN';
                  const isImage =
                    m.anexo_url && /\.(png|jpe?g|webp|gif)$/i.test(m.anexo_url);
                  return (
                    <div key={m.id} className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-2xl px-4 py-2.5 shadow-xs ${
                          isAdmin
                            ? 'rounded-br-sm bg-indigo-600 text-white'
                            : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        <p
                          className={`mb-1 text-[11px] font-semibold ${
                            isAdmin ? 'text-indigo-200' : 'text-slate-500'
                          }`}
                        >
                          {m.remetente_nome}
                        </p>
                        {m.conteudo && (
                          <p className="whitespace-pre-wrap break-words text-sm">{m.conteudo}</p>
                        )}
                        {m.anexo_url && (
                          <div className="mt-2">
                            {isImage ? (
                              <a href={m.anexo_url} target="_blank" rel="noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={m.anexo_url}
                                  alt={m.anexo_nome || 'Anexo'}
                                  className="max-h-56 rounded-lg border border-black/10"
                                />
                              </a>
                            ) : (
                              <a
                                href={m.anexo_url}
                                target="_blank"
                                rel="noreferrer"
                                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs underline ${
                                  isAdmin ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                <Paperclip className="h-3.5 w-3.5" />
                                {m.anexo_nome || 'Baixar anexo'}
                              </a>
                            )}
                          </div>
                        )}
                        <p
                          className={`mt-1 text-right text-[10px] ${
                            isAdmin ? 'text-indigo-200/80' : 'text-slate-400'
                          }`}
                        >
                          {formatDateTimeBR(m.criado_em)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <form onSubmit={handleEnviarMensagem} className="border-t border-slate-200 bg-white p-3">
                {anexo && (
                  <div className="mb-2 flex items-center justify-between rounded-lg bg-indigo-50 px-3 py-1.5 text-xs text-indigo-800">
                    <span className="flex items-center gap-1.5 truncate">
                      <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                      {anexo.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAnexo(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="text-indigo-600 hover:text-indigo-900"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setAnexo(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Anexar imagem ou PDF"
                    className="rounded-lg border border-slate-200 p-2.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>
                  <input
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    placeholder="Digite sua resposta para o cliente..."
                    className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={enviando || (!texto.trim() && !anexo)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    Enviar
                  </button>
                </div>
              </form>
            </>
          )}
        </div>

        {/* Painel lateral de contexto do cliente */}
        <div className="hidden min-h-0 flex-col border-l border-slate-200 bg-slate-50/50 p-4 xl:col-span-3 xl:flex">
          {!selectedConversa ? (
            <p className="text-xs text-slate-400">Informações do cliente aparecerão aqui.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Contexto do Cliente
                </p>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  {selectedConversa.sistema_nome}
                </h3>
                <p className="text-xs text-slate-500">{selectedConversa.cliente_nome}</p>
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Situação</span>
                  <LicencaBadge situacao={selectedConversa.licenca.situacao} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Plano</span>
                  <span className="font-medium text-slate-800">{selectedConversa.plano_nome}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Mensalidade</span>
                  <span className="font-semibold text-slate-900">
                    {formatBRL(selectedConversa.valor_mensal)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Vencimento</span>
                  <span className="font-medium text-slate-800">
                    {formatDateBR(selectedConversa.proximo_vencimento)}
                  </span>
                </div>
                {selectedConversa.whatsapp && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">WhatsApp</span>
                    <span className="font-medium text-slate-800">{selectedConversa.whatsapp}</span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Link
                  href={`/sistemas/${selectedConversa.sistema_id}`}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Gerenciar Assinatura / Pix
                </Link>
                {selectedConversa.url_sistema && (
                  <a
                    href={selectedConversa.url_sistema}
                    target="_blank"
                    rel="noreferrer"
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Abrir Sistema
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Nova Conversa */}
      {novaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Iniciar Conversa com Cliente</h3>
              <button onClick={() => setNovaModal(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCriarConversa} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Sistema *</label>
                <select
                  required
                  value={novaForm.sistema_id}
                  onChange={(e) => setNovaForm({ ...novaForm, sistema_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Selecione um sistema...</option>
                  {sistemasList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome} ({s.cliente_nome})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Assunto</label>
                <input
                  value={novaForm.assunto}
                  onChange={(e) => setNovaForm({ ...novaForm, assunto: e.target.value })}
                  placeholder="Ex: Atualização do sistema / Aviso financeiro"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Mensagem *</label>
                <textarea
                  required
                  rows={3}
                  value={novaForm.mensagem}
                  onChange={(e) => setNovaForm({ ...novaForm, mensagem: e.target.value })}
                  placeholder="Escreva a primeira mensagem..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNovaModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Enviar Mensagem
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SuportePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Carregando chat...</div>}>
      <SuporteContent />
    </Suspense>
  );
}

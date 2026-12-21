'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { ConfirmModal } from '@/components/ConfirmModal';
import { formatDateTimeBR } from '@/lib/format';

interface UsuarioItem {
  id: number;
  nome: string;
  email: string;
  telefone: string | null;
  papel: string;
  ativo: boolean;
  ultimo_login_em: string | null;
  grupos_ids: number[];
}

interface GrupoItem {
  id: number;
  nome: string;
  descricao: string | null;
  ativo: boolean;
  notificar_suporte: boolean;
  membros_ids: number[];
  membros_count: number;
}

interface ConfigResponse {
  usuario_atual_id: number;
  usuario_atual_papel: string;
  efi: {
    ambiente: string;
    client_id_configurado: boolean;
    certificado_path: string;
    chave_pix: string;
    expiracao_pix: number;
    webhook_url: string;
    pendencias: string[];
  };
  evolution: {
    api_url: string;
    instancia: string;
    api_key_configurada: boolean;
    api_key_mascarada: string;
    ativo: boolean;
    ignorar_ssl: boolean;
    origem: string;
    total_destinatarios_ativos: number;
  };
  usuarios: UsuarioItem[];
  grupos: GrupoItem[];
}

export default function ConfiguracoesPage() {
  const [data, setData] = useState<ConfigResponse | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [testandoEfi, setTestandoEfi] = useState(false);
  const [testandoEvo, setTestandoEvo] = useState(false);
  const [copiado, setCopiado] = useState(false);

  // Form Evolution
  const [evoForm, setEvoForm] = useState({
    api_url: '',
    instancia: '',
    api_key: '',
    ativo: true,
    ignorar_ssl: true,
  });
  const [telefoneTesteEvo, setTelefoneTesteEvo] = useState('');

  // Form Novo Usuário
  const [novoUser, setNovoUser] = useState({
    nome: '',
    email: '',
    telefone: '',
    senha: '',
    papel: 'SUPORTE',
    grupos_ids: [] as number[],
  });

  // Modal Editar Usuário
  const [editUserModal, setEditUserModal] = useState<{
    id: number;
    nome: string;
    email: string;
    telefone: string;
    papel: string;
    ativo: boolean;
    nova_senha: string;
    grupos_ids: number[];
  } | null>(null);

  // Modal Grupo (criar ou editar)
  const [grupoModal, setGrupoModal] = useState<{
    id: number | null;
    nome: string;
    descricao: string;
    ativo: boolean;
    notificar_suporte: boolean;
    membros_ids: number[];
  } | null>(null);

  // Modal Confirmação
  const [confirmModal, setConfirmModal] = useState<{
    tipo: 'excluir_usuario' | 'excluir_grupo';
    id: number;
    nome: string;
  } | null>(null);

  // Senha própria
  const [novaSenha, setNovaSenha] = useState('');

  function mostrarAviso(tipo: 'ok' | 'erro', texto: string) {
    setAviso({ tipo, texto });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function carregar() {
    const res = await fetch('/api/admin/configuracoes', { cache: 'no-store' });
    const json: ConfigResponse & { ok?: boolean } = await res.json();
    if (json.ok) {
      setData(json);
      setEvoForm({
        api_url: json.evolution.api_url || '',
        instancia: json.evolution.instancia || '',
        api_key: '',
        ativo: json.evolution.ativo,
        ignorar_ssl: json.evolution.ignorar_ssl,
      });
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  function toggleId(list: number[], id: number): number[] {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  async function salvarEvolution(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'salvar_evolution', ...evoForm }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        mostrarAviso('erro', json.erro || 'Erro ao salvar configuração da Evolution API.');
        return;
      }
      mostrarAviso('ok', json.mensagem || 'Evolution API salva!');
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function testarEvolution() {
    setTestandoEvo(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'testar_evolution', telefone: telefoneTesteEvo }),
      });
      const json = await res.json();
      mostrarAviso(
        res.ok && json.ok ? 'ok' : 'erro',
        res.ok && json.ok ? json.mensagem : json.erro || 'Erro ao testar Evolution API.'
      );
    } finally {
      setTestandoEvo(false);
    }
  }

  async function testarEfi() {
    setTestandoEfi(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'testar_efi' }),
      });
      const json = await res.json();
      mostrarAviso(
        json.ok ? 'ok' : 'erro',
        json.ok ? json.mensagem : json.erro || 'Erro ao testar conexão Efí.'
      );
    } finally {
      setTestandoEfi(false);
    }
  }

  async function criarUsuario(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'criar_usuario', ...novoUser }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        mostrarAviso('erro', json.erro || 'Erro ao criar usuário.');
        return;
      }
      mostrarAviso('ok', 'Membro adicionado à equipe com sucesso!');
      setNovoUser({ nome: '', email: '', telefone: '', senha: '', papel: 'SUPORTE', grupos_ids: [] });
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function salvarEdicaoUsuario(e: React.FormEvent) {
    e.preventDefault();
    if (!editUserModal) return;
    setBusy(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'editar_usuario', ...editUserModal }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        mostrarAviso('erro', json.erro || 'Erro ao atualizar usuário.');
        return;
      }
      setEditUserModal(null);
      mostrarAviso('ok', json.mensagem || 'Usuário atualizado!');
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function salvarGrupo(e: React.FormEvent) {
    e.preventDefault();
    if (!grupoModal) return;
    setBusy(true);
    setAviso(null);
    try {
      const isEdit = grupoModal.id !== null;
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: isEdit ? 'editar_grupo' : 'criar_grupo',
          ...grupoModal,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        mostrarAviso('erro', json.erro || 'Erro ao salvar grupo.');
        return;
      }
      setGrupoModal(null);
      mostrarAviso('ok', json.mensagem || 'Grupo salvo com sucesso!');
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function executarExclusaoConfirmada() {
    if (!confirmModal) return;
    setBusy(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: confirmModal.tipo, id: confirmModal.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        mostrarAviso('erro', json.erro || 'Erro ao excluir registro.');
        return;
      }
      setConfirmModal(null);
      mostrarAviso('ok', json.mensagem || 'Removido com sucesso!');
      await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function alterarSenha(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'alterar_senha', nova_senha: novaSenha }),
      });
      const json = await res.json();
      mostrarAviso(
        json.ok ? 'ok' : 'erro',
        json.ok ? json.mensagem : json.erro || 'Erro ao alterar senha.'
      );
      if (json.ok) setNovaSenha('');
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Carregando configurações...</div>;
  }

  const isAdmin = data.usuario_atual_papel === 'ADMIN';
  const grupoNomePorId = new Map(data.grupos.map((g) => [g.id, g.nome]));
  const usuarioPorId = new Map(data.usuarios.map((u) => [u.id, u]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Configurações</h1>
        <p className="text-sm text-slate-500">
          Alertas WhatsApp (Evolution API), grupos de atendimento, equipe do portal e Efí Bank.
        </p>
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

      {/* Evolution API — Notificações de Suporte */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Notificações WhatsApp (Evolution API)</h2>
              <p className="text-xs text-slate-500">
                Dispara um alerta aos grupos ativos quando chegar uma nova mensagem no Suporte (sem exibir o texto do chat).
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              data.evolution.ativo && data.evolution.api_key_configurada
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {data.evolution.ativo && data.evolution.api_key_configurada ? (
              <>
                <Bell className="h-3.5 w-3.5" />
                Ativo · {data.evolution.total_destinatarios_ativos} destinatário(s)
              </>
            ) : (
              <>
                <BellOff className="h-3.5 w-3.5" />
                Não configurado / Inativo
              </>
            )}
          </span>
        </div>

        <form onSubmit={salvarEvolution} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">URL da Evolution API</label>
              <input
                type="url"
                disabled={!isAdmin}
                placeholder="https://143.95.186.93"
                value={evoForm.api_url}
                onChange={(e) => setEvoForm({ ...evoForm, api_url: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Instância</label>
              <input
                type="text"
                disabled={!isAdmin}
                placeholder="ZAPNETSOLUTIONS"
                value={evoForm.instancia}
                onChange={(e) => setEvoForm({ ...evoForm, instancia: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                API Key{' '}
                {data.evolution.api_key_configurada && (
                  <span className="font-normal text-emerald-700">({data.evolution.api_key_mascarada})</span>
                )}
              </label>
              <input
                type="password"
                disabled={!isAdmin}
                placeholder={
                  data.evolution.api_key_configurada
                    ? 'Deixe em branco para manter a chave atual'
                    : 'Cole a API Key da Evolution'
                }
                value={evoForm.api_key}
                onChange={(e) => setEvoForm({ ...evoForm, api_key: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={evoForm.ativo}
                  onChange={(e) => setEvoForm({ ...evoForm, ativo: e.target.checked })}
                  className="rounded border-slate-300"
                />
                Ativar disparo automático ao chegar mensagem de suporte
              </label>
              <label className="flex items-center gap-2 text-slate-500">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={evoForm.ignorar_ssl}
                  onChange={(e) => setEvoForm({ ...evoForm, ignorar_ssl: e.target.checked })}
                  className="rounded border-slate-300"
                />
                Aceitar certificado SSL autoassinado (IP HTTPS)
              </label>
            </div>

            {isAdmin && (
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar Evolution
              </button>
            )}
          </div>
        </form>

        {/* Teste de Envio */}
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3.5 sm:flex-row sm:items-center">
          <div className="flex-1">
            <input
              type="tel"
              placeholder="Número para teste (ex: 99999999999) — ou deixe vazio para testar nos grupos ativos"
              value={telefoneTesteEvo}
              onChange={(e) => setTelefoneTesteEvo(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={testandoEvo || !data.evolution.api_key_configurada}
            onClick={testarEvolution}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {testandoEvo ? 'Enviando...' : 'Testar Envio WhatsApp'}
          </button>
        </div>
      </div>

      {/* Grupos de Atendimento & Notificação */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Grupos de Atendimento</h2>
              <p className="text-xs text-slate-500">
                Associe membros da equipe aos grupos que devem receber alertas de novas mensagens de suporte.
              </p>
            </div>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() =>
                setGrupoModal({
                  id: null,
                  nome: '',
                  descricao: '',
                  ativo: true,
                  notificar_suporte: true,
                  membros_ids: [],
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo Grupo
            </button>
          )}
        </div>

        {data.grupos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
            <Users className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            <p className="text-sm font-medium text-slate-700">Nenhum grupo cadastrado ainda</p>
            <p className="mt-1 text-xs text-slate-500">
              Crie um grupo (ex.: &ldquo;Suporte Técnico&rdquo;) e associe os usuários com telefone cadastrado para receberem os avisos no WhatsApp.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data.grupos.map((g) => (
              <div key={g.id} className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{g.nome}</h3>
                      {g.ativo && g.notificar_suporte ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <Bell className="h-3 w-3" /> Notifica WhatsApp
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          <BellOff className="h-3 w-3" /> Silenciado
                        </span>
                      )}
                    </div>
                    {g.descricao && <p className="mt-1 text-xs text-slate-500">{g.descricao}</p>}
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setGrupoModal({
                            id: g.id,
                            nome: g.nome,
                            descricao: g.descricao || '',
                            ativo: g.ativo,
                            notificar_suporte: g.notificar_suporte,
                            membros_ids: [...g.membros_ids],
                          })
                        }
                        title="Editar grupo e membros"
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmModal({ tipo: 'excluir_grupo', id: g.id, nome: g.nome })}
                        title="Excluir grupo"
                        className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {g.membros_ids.length === 0 ? (
                    <span className="text-xs italic text-slate-400">Nenhum membro associado</span>
                  ) : (
                    g.membros_ids.map((uid) => {
                      const u = usuarioPorId.get(uid);
                      if (!u) return null;
                      const temTel = Boolean(u.telefone && u.telefone.replace(/\D/g, '').length >= 10);
                      return (
                        <span
                          key={uid}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                            temTel
                              ? 'border-indigo-200 bg-white text-slate-800'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                          title={temTel ? `WhatsApp: ${u.telefone}` : 'Usuário sem telefone cadastrado'}
                        >
                          {u.nome}
                          {temTel ? (
                            <Phone className="h-2.5 w-2.5 text-emerald-600" />
                          ) : (
                            <AlertCircle className="h-2.5 w-2.5 text-amber-600" />
                          )}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Equipe & Senha */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Equipe do Portal</h2>
          </div>

          <div className="mb-5 divide-y divide-slate-100 rounded-lg border border-slate-100">
            {data.usuarios.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900">{u.nome}</p>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      {u.papel}
                    </span>
                    {!u.ativo && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        Inativo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{u.email}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    {u.telefone ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <Phone className="h-3 w-3" /> {u.telefone}
                      </span>
                    ) : (
                      <span className="text-amber-600">Sem telefone cadastrado</span>
                    )}
                    {u.grupos_ids.length > 0 && (
                      <span className="text-slate-400">
                        · {u.grupos_ids.map((gid) => grupoNomePorId.get(gid)).filter(Boolean).join(', ')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <p className="hidden text-[10px] text-slate-400 sm:block">
                    {u.ultimo_login_em ? formatDateTimeBR(u.ultimo_login_em) : 'Nunca entrou'}
                  </p>
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setEditUserModal({
                            id: u.id,
                            nome: u.nome,
                            email: u.email,
                            telefone: u.telefone || '',
                            papel: u.papel,
                            ativo: u.ativo,
                            nova_senha: '',
                            grupos_ids: [...u.grupos_ids],
                          })
                        }
                        title="Editar membro / telefone / grupos"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {u.id !== data.usuario_atual_id && (
                        <button
                          type="button"
                          onClick={() => setConfirmModal({ tipo: 'excluir_usuario', id: u.id, nome: u.nome })}
                          title="Excluir membro"
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {isAdmin && (
            <form onSubmit={criarUsuario} className="space-y-3 border-t border-slate-100 pt-4">
              <p className="text-xs font-bold uppercase text-slate-500">Adicionar membro</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="Nome"
                  value={novoUser.nome}
                  onChange={(e) => setNovoUser({ ...novoUser, nome: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  type="email"
                  placeholder="E-mail"
                  value={novoUser.email}
                  onChange={(e) => setNovoUser({ ...novoUser, email: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="tel"
                  placeholder="WhatsApp / Telefone (com DDD)"
                  value={novoUser.telefone}
                  onChange={(e) => setNovoUser({ ...novoUser, telefone: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  type="password"
                  minLength={6}
                  placeholder="Senha (mín. 6 caracteres)"
                  value={novoUser.senha}
                  onChange={(e) => setNovoUser({ ...novoUser, senha: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={novoUser.papel}
                  onChange={(e) => setNovoUser({ ...novoUser, papel: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                >
                  <option value="SUPORTE">Suporte</option>
                  <option value="ADMIN">Administrador</option>
                </select>
              </div>

              {data.grupos.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600">Associar aos grupos:</p>
                  <div className="flex flex-wrap gap-2">
                    {data.grupos.map((g) => (
                      <label
                        key={g.id}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={novoUser.grupos_ids.includes(g.id)}
                          onChange={() =>
                            setNovoUser({
                              ...novoUser,
                              grupos_ids: toggleId(novoUser.grupos_ids, g.id),
                            })
                          }
                          className="rounded border-slate-300"
                        />
                        {g.nome}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                Adicionar à Equipe
              </button>
            </form>
          )}
        </div>

        {/* Efí Bank + Minha Senha */}
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">Integração Efí Bank (API Pix)</h2>
              </div>
              <button
                disabled={testandoEfi}
                onClick={testarEfi}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Zap className="h-3.5 w-3.5" />
                {testandoEfi ? 'Testando...' : 'Testar Efí'}
              </button>
            </div>

            {data.efi.pendencias.length > 0 ? (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="mb-1 flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="h-4 w-4" /> Pendências no .env.local:
                </p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {data.efi.pendencias.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                Credenciais, certificado mTLS e chave Pix configurados.
              </div>
            )}

            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Ambiente</p>
                <p className="font-semibold uppercase text-slate-900">{data.efi.ambiente}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Chave Pix</p>
                <p className="break-all font-mono text-xs font-semibold text-slate-900">
                  {data.efi.chave_pix || 'Não definida'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-slate-500">URL do Webhook Único</p>
                  <button
                    onClick={async () => {
                      await navigator.clipboard.writeText(data.efi.webhook_url);
                      setCopiado(true);
                      setTimeout(() => setCopiado(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiado ? 'Copiado!' : 'Copiar'}
                  </button>
                </div>
                <p className="mt-1 break-all font-mono text-xs text-slate-800">{data.efi.webhook_url}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Alterar Minha Senha</h2>
            </div>
            <form onSubmit={alterarSenha} className="space-y-3">
              <input
                type="password"
                required
                minLength={6}
                placeholder="Nova senha (mín. 6 caracteres)"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                Atualizar Senha
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Modal Criar / Editar Grupo */}
      {grupoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {grupoModal.id ? 'Editar Grupo de Atendimento' : 'Novo Grupo de Atendimento'}
              </h3>
              <button
                type="button"
                onClick={() => setGrupoModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={salvarGrupo} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Nome do Grupo</label>
                <input
                  required
                  placeholder="Ex: Suporte Técnico"
                  value={grupoModal.nome}
                  onChange={(e) => setGrupoModal({ ...grupoModal, nome: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Descrição (opcional)</label>
                <input
                  placeholder="Ex: Equipe responsável pelos chamados do AtendeAí"
                  value={grupoModal.descricao}
                  onChange={(e) => setGrupoModal({ ...grupoModal, descricao: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={grupoModal.notificar_suporte}
                    onChange={(e) => setGrupoModal({ ...grupoModal, notificar_suporte: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  Receber notificações de suporte no WhatsApp
                </label>
                {grupoModal.id !== null && (
                  <label className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={grupoModal.ativo}
                      onChange={(e) => setGrupoModal({ ...grupoModal, ativo: e.target.checked })}
                      className="rounded border-slate-300"
                    />
                    Grupo ativo
                  </label>
                )}
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700">
                  Membros associados a este grupo:
                </label>
                <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2.5">
                  {data.usuarios.map((u) => {
                    const checked = grupoModal.membros_ids.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-xs transition ${
                          checked ? 'bg-indigo-50 text-indigo-950' : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setGrupoModal({
                                ...grupoModal,
                                membros_ids: toggleId(grupoModal.membros_ids, u.id),
                              })
                            }
                            className="rounded border-slate-300"
                          />
                          <span>{u.nome}</span>
                          <span className="text-slate-400">({u.papel})</span>
                        </span>
                        <span className={u.telefone ? 'font-mono text-emerald-700' : 'text-amber-600'}>
                          {u.telefone || 'Sem telefone'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGrupoModal(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {busy ? 'Salvando...' : 'Salvar Grupo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Usuário */}
      {editUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Editar Membro da Equipe</h3>
              <button
                type="button"
                onClick={() => setEditUserModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={salvarEdicaoUsuario} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Nome</label>
                  <input
                    required
                    value={editUserModal.nome}
                    onChange={(e) => setEditUserModal({ ...editUserModal, nome: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">E-mail</label>
                  <input
                    required
                    type="email"
                    value={editUserModal.email}
                    onChange={(e) => setEditUserModal({ ...editUserModal, email: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Telefone / WhatsApp</label>
                  <input
                    type="tel"
                    placeholder="Ex: 99999999999"
                    value={editUserModal.telefone}
                    onChange={(e) => setEditUserModal({ ...editUserModal, telefone: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Papel</label>
                  <select
                    value={editUserModal.papel}
                    onChange={(e) => setEditUserModal({ ...editUserModal, papel: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="ADMIN">Administrador</option>
                    <option value="SUPORTE">Suporte</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nova senha (opcional — deixe vazio para manter)
                </label>
                <input
                  type="password"
                  minLength={6}
                  placeholder="••••••"
                  value={editUserModal.nova_senha}
                  onChange={(e) => setEditUserModal({ ...editUserModal, nova_senha: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {data.grupos.length > 0 && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Grupos associados:</label>
                  <div className="flex flex-wrap gap-2">
                    {data.grupos.map((g) => (
                      <label
                        key={g.id}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={editUserModal.grupos_ids.includes(g.id)}
                          onChange={() =>
                            setEditUserModal({
                              ...editUserModal,
                              grupos_ids: toggleId(editUserModal.grupos_ids, g.id),
                            })
                          }
                          className="rounded border-slate-300"
                        />
                        {g.nome}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {editUserModal.id !== data.usuario_atual_id && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={editUserModal.ativo}
                    onChange={(e) => setEditUserModal({ ...editUserModal, ativo: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  Usuário ativo (pode acessar o portal e receber notificações)
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditUserModal(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {busy ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmação */}
      <ConfirmModal
        open={Boolean(confirmModal)}
        tone="danger"
        icon="trash"
        title={confirmModal?.tipo === 'excluir_grupo' ? 'Excluir Grupo?' : 'Remover Membro da Equipe?'}
        subtitle={confirmModal?.nome}
        description={
          confirmModal?.tipo === 'excluir_grupo'
            ? 'O grupo e suas associações serão removidos. Os usuários continuarão cadastrados na equipe.'
            : 'Este usuário perderá o acesso ao Portal Manager e deixará de receber notificações.'
        }
        confirmLabel="Sim, excluir"
        loading={busy}
        onConfirm={executarExclusaoConfirmada}
        onCancel={() => setConfirmModal(null)}
      />
    </div>
  );
}

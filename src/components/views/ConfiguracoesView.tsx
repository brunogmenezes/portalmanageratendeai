'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  ShieldCheck,
  UserPlus,
  Zap,
} from 'lucide-react';
import { formatDateTimeBR } from '@/lib/format';

interface ConfigResponse {
  efi: {
    ambiente: string;
    client_id_configurado: boolean;
    certificado_path: string;
    chave_pix: string;
    expiracao_pix: number;
    webhook_url: string;
    pendencias: string[];
  };
  usuarios: Array<{
    id: number;
    nome: string;
    email: string;
    papel: string;
    ativo: boolean;
    ultimo_login_em: string | null;
  }>;
}

export default function ConfiguracoesPage() {
  const [data, setData] = useState<ConfigResponse | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [testando, setTestando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const [novoUser, setNovoUser] = useState({ nome: '', email: '', senha: '', papel: 'SUPORTE' });
  const [novaSenha, setNovaSenha] = useState('');

  async function carregar() {
    const res = await fetch('/api/admin/configuracoes', { cache: 'no-store' });
    const json = await res.json();
    if (json.ok) setData(json);
  }

  useEffect(() => {
    carregar();
  }, []);

  async function testarEfi() {
    setTestando(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'testar_efi' }),
      });
      const json = await res.json();
      setAviso({
        tipo: json.ok ? 'ok' : 'erro',
        texto: json.ok ? json.mensagem : json.erro || 'Erro ao testar conexão Efí.',
      });
    } finally {
      setTestando(false);
    }
  }

  async function criarUsuario(e: React.FormEvent) {
    e.preventDefault();
    setAviso(null);
    const res = await fetch('/api/admin/configuracoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'criar_usuario', ...novoUser }),
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      setAviso({ tipo: 'erro', texto: json.erro || 'Erro ao criar usuário.' });
      return;
    }
    setAviso({ tipo: 'ok', texto: 'Usuário criado com sucesso!' });
    setNovoUser({ nome: '', email: '', senha: '', papel: 'SUPORTE' });
    carregar();
  }

  async function alterarSenha(e: React.FormEvent) {
    e.preventDefault();
    setAviso(null);
    const res = await fetch('/api/admin/configuracoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'alterar_senha', nova_senha: novaSenha }),
    });
    const json = await res.json();
    setAviso({
      tipo: json.ok ? 'ok' : 'erro',
      texto: json.ok ? json.mensagem : json.erro || 'Erro ao alterar senha.',
    });
    if (json.ok) setNovaSenha('');
  }

  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Carregando configurações...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Configurações</h1>
        <p className="text-sm text-slate-500">
          Diagnóstico da Efí Bank (mTLS/Pix), webhook único e equipe do Portal Manager.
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

      {/* Efí Bank */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Integração Efí Bank (API Pix)</h2>
          </div>
          <button
            disabled={testando}
            onClick={testarEfi}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Zap className="h-3.5 w-3.5" />
            {testando ? 'Testando mTLS...' : 'Testar Conexão Efí'}
          </button>
        </div>

        {data.efi.pendencias.length > 0 ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <p className="mb-1 flex items-center gap-1.5 font-semibold">
              <AlertCircle className="h-4 w-4" /> Pendências detectadas no .env.local:
            </p>
            <ul className="list-disc space-y-0.5 pl-5">
              {data.efi.pendencias.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            Credenciais, certificado mTLS e chave Pix configurados.
          </div>
        )}

        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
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
            <p className="text-xs text-slate-500">Certificado mTLS</p>
            <p className="break-all font-mono text-xs text-slate-800">{data.efi.certificado_path}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 sm:col-span-2">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">URL do Webhook Único (cadastre na Efí)</p>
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

      {/* Equipe & Senha */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Equipe do Portal</h2>
          </div>

          <div className="mb-5 divide-y divide-slate-100 rounded-lg border border-slate-100">
            {data.usuarios.map((u) => (
              <div key={u.id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">{u.nome}</p>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </div>
                <div className="text-right">
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                    {u.papel}
                  </span>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {u.ultimo_login_em ? `Login: ${formatDateTimeBR(u.ultimo_login_em)}` : 'Nunca entrou'}
                  </p>
                </div>
              </div>
            ))}
          </div>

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
                required
                type="password"
                minLength={6}
                placeholder="Senha (mín. 6)"
                value={novoUser.senha}
                onChange={(e) => setNovoUser({ ...novoUser, senha: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={novoUser.papel}
                onChange={(e) => setNovoUser({ ...novoUser, papel: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="SUPORTE">Atendente de Suporte</option>
                <option value="ADMIN">Administrador</option>
              </select>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Cadastrar Usuário
            </button>
          </form>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Alterar Minha Senha</h2>
          </div>
          <form onSubmit={alterarSenha} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Nova senha</label>
              <input
                type="password"
                required
                minLength={6}
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Atualizar Senha
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

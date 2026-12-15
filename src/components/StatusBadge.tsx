'use client';

export function LicencaBadge({ situacao }: { situacao: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    EM_DIA: { label: 'Em dia', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' },
    AVISO_VENCIMENTO: { label: 'Vence em breve', cls: 'bg-amber-50 text-amber-700 ring-amber-600/20' },
    TOLERANCIA: { label: 'Em tolerância', cls: 'bg-orange-50 text-orange-700 ring-orange-600/20' },
    BLOQUEADO: { label: 'Bloqueado', cls: 'bg-rose-50 text-rose-700 ring-rose-600/20' },
    ISENTA: { label: 'Isento', cls: 'bg-sky-50 text-sky-700 ring-sky-600/20' },
  };
  const item = map[situacao] || { label: situacao, cls: 'bg-slate-100 text-slate-700 ring-slate-500/20' };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function PagamentoBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    PAGO: { label: 'Pago', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' },
    PENDENTE: { label: 'Pendente', cls: 'bg-amber-50 text-amber-700 ring-amber-600/20' },
    EXPIRADO: { label: 'Expirado', cls: 'bg-slate-100 text-slate-600 ring-slate-500/20' },
    CANCELADO: { label: 'Cancelado', cls: 'bg-rose-50 text-rose-700 ring-rose-600/20' },
  };
  const item = map[status] || { label: status, cls: 'bg-slate-100 text-slate-700 ring-slate-500/20' };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function SuporteBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    ABERTO: { label: 'Aberto', cls: 'bg-rose-50 text-rose-700 ring-rose-600/20' },
    EM_ATENDIMENTO: { label: 'Em atendimento', cls: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20' },
    RESOLVIDO: { label: 'Resolvido', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' },
  };
  const item = map[status] || { label: status, cls: 'bg-slate-100 text-slate-700 ring-slate-500/20' };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${item.cls}`}>
      {item.label}
    </span>
  );
}

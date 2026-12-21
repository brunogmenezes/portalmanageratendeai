'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, Ban, KeyRound, Trash2, X } from 'lucide-react';

export type ConfirmModalTone = 'danger' | 'warning' | 'info';
export type ConfirmModalIcon = 'trash' | 'ban' | 'key' | 'alert';

interface ConfirmModalProps {
  open: boolean;
  tone?: ConfirmModalTone;
  icon?: ConfirmModalIcon;
  title: string;
  subtitle?: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE_STYLES: Record<
  ConfirmModalTone,
  { iconBg: string; iconText: string; btn: string }
> = {
  danger: {
    iconBg: 'bg-rose-100',
    iconText: 'text-rose-700',
    btn: 'bg-rose-600 hover:bg-rose-700',
  },
  warning: {
    iconBg: 'bg-amber-100',
    iconText: 'text-amber-700',
    btn: 'bg-amber-600 hover:bg-amber-700',
  },
  info: {
    iconBg: 'bg-indigo-100',
    iconText: 'text-indigo-700',
    btn: 'bg-indigo-600 hover:bg-indigo-700',
  },
};

export function ConfirmModal({
  open,
  tone = 'danger',
  icon = 'alert',
  title,
  subtitle,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  const style = TONE_STYLES[tone];

  function renderIcon() {
    switch (icon) {
      case 'trash':
        return <Trash2 className="h-5 w-5" />;
      case 'ban':
        return <Ban className="h-5 w-5" />;
      case 'key':
        return <KeyRound className="h-5 w-5" />;
      default:
        return <AlertTriangle className="h-5 w-5" />;
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${style.iconBg} ${style.iconText}`}
            >
              {renderIcon()}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{title}</h3>
              {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="text-sm leading-relaxed text-slate-600">{description}</div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${style.btn}`}
          >
            {loading ? 'Processando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

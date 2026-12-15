import crypto from 'node:crypto';
import { query, withTransaction } from './db';

export interface SistemaRow {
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
  valor_mensal: string | number;
  dia_vencimento: number;
  proximo_vencimento: string | Date;
  dias_tolerancia: number;
  status: 'ATIVA' | 'VENCIDA' | 'SUSPENSA' | 'ISENTA';
  observacoes: string | null;
  pasta_nome?: string | null;
  db_nome?: string | null;
  git_repo?: string | null;
  nginx_dominio?: string | null;
  ultimo_ping_em: string | Date | null;
  criado_em: string | Date;
  atualizado_em: string | Date;
}

export interface LicencaCalculada {
  sistema_id: number;
  sistema_nome: string;
  plano_nome: string;
  valor_mensal: number;
  dia_vencimento: number;
  proximo_vencimento: string; // YYYY-MM-DD
  dias_tolerancia: number;
  dias_restantes: number;
  dias_atraso: number;
  status: string;
  situacao: 'EM_DIA' | 'AVISO_VENCIMENTO' | 'TOLERANCIA' | 'BLOQUEADO' | 'ISENTA';
  bloqueado: boolean;
  mensagem: string;
}

export function gerarApiKey(): string {
  return `pm_live_${crypto.randomBytes(24).toString('hex')}`;
}

export function formatDateISO(input: string | Date): string {
  if (input instanceof Date) {
    const y = input.getFullYear();
    const m = String(input.getMonth() + 1).padStart(2, '0');
    const d = String(input.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(input).slice(0, 10);
}

export function calcularLicenca(sistema: SistemaRow, diasAviso = 5): LicencaCalculada {
  const vencISO = formatDateISO(sistema.proximo_vencimento);
  const [vy, vm, vd] = vencISO.split('-').map(Number);
  const vencDate = new Date(Date.UTC(vy, vm - 1, vd));

  const now = new Date();
  const hojeUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const diffDays = Math.round((vencDate.getTime() - hojeUtc.getTime()) / 86_400_000);
  const diasAtraso = diffDays < 0 ? Math.abs(diffDays) : 0;
  const tolerancia = Math.max(0, Number(sistema.dias_tolerancia ?? 5));
  const status = (sistema.status || 'ATIVA').toUpperCase();

  let situacao: LicencaCalculada['situacao'] = 'EM_DIA';
  let bloqueado = false;
  let mensagem = 'Assinatura em dia.';

  if (status === 'ISENTA') {
    situacao = 'ISENTA';
    bloqueado = false;
    mensagem = 'Assinatura isenta de cobrança.';
  } else if (status === 'SUSPENSA') {
    situacao = 'BLOQUEADO';
    bloqueado = true;
    mensagem = 'Sistema suspenso manualmente pelo administrador.';
  } else if (diffDays < 0) {
    if (diasAtraso > tolerancia || status === 'VENCIDA') {
      situacao = 'BLOQUEADO';
      bloqueado = true;
      mensagem = `Mensalidade vencida há ${diasAtraso} dia(s). Regularize para liberar o acesso.`;
    } else {
      situacao = 'TOLERANCIA';
      bloqueado = false;
      const restTol = Math.max(0, tolerancia - diasAtraso);
      mensagem = `Mensalidade vencida há ${diasAtraso} dia(s). Período de tolerância: ${restTol} dia(s) restante(s).`;
    }
  } else if (diffDays <= diasAviso) {
    situacao = 'AVISO_VENCIMENTO';
    bloqueado = false;
    mensagem =
      diffDays === 0
        ? 'Sua mensalidade vence hoje.'
        : `Sua mensalidade vence em ${diffDays} dia(s).`;
  }

  return {
    sistema_id: sistema.id,
    sistema_nome: sistema.nome,
    plano_nome: sistema.plano_nome,
    valor_mensal: Number(sistema.valor_mensal),
    dia_vencimento: Number(sistema.dia_vencimento),
    proximo_vencimento: vencISO,
    dias_tolerancia: tolerancia,
    dias_restantes: diffDays,
    dias_atraso: diasAtraso,
    status,
    situacao,
    bloqueado,
    mensagem,
  };
}

export function calcularReferenciaMensalidade(proximoVencimento: string | Date): string {
  const iso = formatDateISO(proximoVencimento);
  const [y, m] = iso.split('-');
  return `${m}/${y}`;
}

export function avancarProximoVencimento(vencimentoAtual: string | Date, diaVencimento: number): string {
  const atualISO = formatDateISO(vencimentoAtual);
  const [ay, am, ad] = atualISO.split('-').map(Number);
  const atualDate = new Date(Date.UTC(ay, am - 1, ad));

  const now = new Date();
  const hojeDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  // Se já está vencido, renova a partir de hoje; se está em dia, soma 1 mês a partir do vencimento atual
  const base = atualDate.getTime() < hojeDate.getTime() ? hojeDate : atualDate;
  const targetYear = base.getUTCFullYear() + (base.getUTCMonth() === 11 ? 1 : 0);
  const targetMonth = (base.getUTCMonth() + 1) % 12;

  const lastDayOfMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const desiredDay = Math.min(Math.max(1, diaVencimento || base.getUTCDate()), lastDayOfMonth);

  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(desiredDay).padStart(2, '0')}`;
}

/**
 * Confirma um pagamento de forma IDEMPOTENTE (com lock transacional)
 * e renova automaticamente o proximo_vencimento + reativa o sistema.
 */
export async function confirmarPagamentoPorTxid(params: {
  txid: string;
  e2eid?: string | null;
  pagoEm?: string | null;
  payload?: Record<string, unknown> | null;
  origem?: string;
}): Promise<{ confirmadoAgora: boolean; pagamento: Record<string, unknown> | null; novoVencimento?: string }> {
  return withTransaction(async (client) => {
    const pagRes = await client.query(
      'SELECT * FROM public.pagamentos WHERE txid = $1 FOR UPDATE',
      [params.txid]
    );
    if (pagRes.rowCount === 0) {
      return { confirmadoAgora: false, pagamento: null };
    }

    const pagamento = pagRes.rows[0];
    if (pagamento.status === 'PAGO') {
      return { confirmadoAgora: false, pagamento };
    }

    const sisRes = await client.query<SistemaRow>(
      'SELECT * FROM public.sistemas WHERE id = $1 FOR UPDATE',
      [pagamento.sistema_id]
    );
    if (sisRes.rowCount === 0) {
      throw new Error('Sistema vinculado ao pagamento não encontrado.');
    }

    const sistema = sisRes.rows[0];
    const novoVencimento = avancarProximoVencimento(sistema.proximo_vencimento, sistema.dia_vencimento);
    const novoStatus = sistema.status === 'ISENTA' ? 'ISENTA' : 'ATIVA';

    const updPag = await client.query(
      `UPDATE public.pagamentos
       SET status = 'PAGO',
           e2eid = COALESCE($2, e2eid),
           pago_em = COALESCE($3::timestamp, CURRENT_TIMESTAMP),
           payload_retorno = COALESCE($4::jsonb, payload_retorno),
           atualizado_em = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [
        pagamento.id,
        params.e2eid || null,
        params.pagoEm ? new Date(params.pagoEm).toISOString() : null,
        params.payload ? JSON.stringify(params.payload) : null,
      ]
    );

    await client.query(
      `UPDATE public.sistemas
       SET proximo_vencimento = $2::date,
           status = $3,
           atualizado_em = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [sistema.id, novoVencimento, novoStatus]
    );

    await client.query(
      `INSERT INTO public.sistema_logs (sistema_id, acao, detalhes)
       VALUES ($1, 'PAGAMENTO_CONFIRMADO', $2::jsonb)`,
      [
        sistema.id,
        JSON.stringify({
          txid: params.txid,
          valor: Number(pagamento.valor),
          e2eid: params.e2eid || null,
          origem: params.origem || 'EFI',
          novo_vencimento: novoVencimento,
        }),
      ]
    );

    return {
      confirmadoAgora: true,
      pagamento: updPag.rows[0],
      novoVencimento,
    };
  });
}

export async function registrarLogSistema(
  sistemaId: number,
  acao: string,
  detalhes: Record<string, unknown>,
  adminId?: number | null
): Promise<void> {
  await query(
    `INSERT INTO public.sistema_logs (sistema_id, admin_id, acao, detalhes)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [sistemaId, adminId ?? null, acao, JSON.stringify(detalhes)]
  );
}

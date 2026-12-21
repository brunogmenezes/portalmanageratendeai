import { query } from './db';
import { consultarCobrancaPixEfi, criarCobrancaPixEfi, getEfiConfig, revogarCobrancaPixEfi } from './efi';
import {
  SistemaRow,
  calcularReferenciaMensalidade,
  confirmarPagamentoPorTxid,
  registrarLogSistema,
} from './licenca';

export async function gerarOuReutilizarPixParaSistema(params: {
  sistema: SistemaRow;
  forcarNovo?: boolean;
  adminId?: number | null;
}) {
  const { sistema, forcarNovo = false, adminId = null } = params;
  const cfg = getEfiConfig();
  const valor = Number(sistema.valor_mensal);

  if (!Number.isFinite(valor) || valor <= 0) {
    throw new Error('O valor mensal deste sistema deve ser maior que zero.');
  }

  // Expirar pendentes vencidos deste sistema
  await query(
    `UPDATE public.pagamentos
     SET status = 'EXPIRADO', atualizado_em = CURRENT_TIMESTAMP
     WHERE sistema_id = $1 AND status = 'PENDENTE' AND expira_em IS NOT NULL AND expira_em < CURRENT_TIMESTAMP`,
    [sistema.id]
  );

  if (!forcarNovo) {
    const existing = await query(
      `SELECT *,
              GREATEST(0, EXTRACT(EPOCH FROM (expira_em - CURRENT_TIMESTAMP))::int) AS segundos_restantes
       FROM public.pagamentos
       WHERE sistema_id = $1
         AND status = 'PENDENTE'
         AND metodo = 'PIX_EFI'
         AND ambiente = $2
         AND valor = $3
         AND (expira_em IS NULL OR expira_em > CURRENT_TIMESTAMP + INTERVAL '2 minutes')
       ORDER BY criado_em DESC
       LIMIT 1`,
      [sistema.id, cfg.ambiente, valor.toFixed(2)]
    );
    if (existing.rowCount && existing.rows[0]?.pix_copia_cola) {
      return { reutilizado: true, pagamento: existing.rows[0] };
    }
  }

  const referencia = calcularReferenciaMensalidade(sistema.proximo_vencimento);
  const descricao = `Mensalidade ${sistema.nome} (${referencia})`;

  const res = await criarCobrancaPixEfi({
    valor,
    descricao,
    expiracaoSegundos: cfg.expiracaoPix,
    devedor: sistema.cnpj_cpf
      ? { nome: sistema.cliente_nome || sistema.nome, documento: sistema.cnpj_cpf }
      : null,
  });

  const ins = await query(
    `INSERT INTO public.pagamentos
       (sistema_id, txid, loc_id, referencia, valor, metodo, status, ambiente,
        pix_copia_cola, qrcode_base64, link_visualizacao, expira_em, payload_retorno)
     VALUES ($1, $2, $3, $4, $5, 'PIX_EFI', 'PENDENTE', $6, $7, $8, $9, CURRENT_TIMESTAMP + ($10::int * INTERVAL '1 second'), $11::jsonb)
     RETURNING *,
               GREATEST(0, EXTRACT(EPOCH FROM (expira_em - CURRENT_TIMESTAMP))::int) AS segundos_restantes`,
    [
      sistema.id,
      res.txid,
      res.loc_id,
      referencia,
      valor.toFixed(2),
      cfg.ambiente,
      res.pix_copia_cola,
      res.qrcode_base64,
      res.link_visualizacao,
      cfg.expiracaoPix,
      JSON.stringify(res.raw),
    ]
  );

  await registrarLogSistema(
    sistema.id,
    'PIX_GERADO',
    { txid: res.txid, valor, referencia, ambiente: cfg.ambiente },
    adminId
  );

  return { reutilizado: false, pagamento: ins.rows[0] };
}

export async function sincronizarStatusPixPorTxid(txid: string) {
  const pagRes = await query('SELECT * FROM public.pagamentos WHERE txid = $1 LIMIT 1', [txid]);
  if (pagRes.rowCount === 0) {
    throw new Error('Cobrança Pix não encontrada.');
  }

  const pagamento = pagRes.rows[0];
  if (pagamento.status === 'PAGO') {
    return { pago: true, confirmadoAgora: false, pagamento };
  }

  const efiStatus = await consultarCobrancaPixEfi(txid);
  if (efiStatus.pago) {
    const conf = await confirmarPagamentoPorTxid({
      txid,
      e2eid: efiStatus.e2eid,
      pagoEm: efiStatus.pago_em,
      payload: efiStatus.raw,
      origem: 'SINCRONIZACAO_EFI',
    });
    return {
      pago: true,
      confirmadoAgora: conf.confirmadoAgora,
      pagamento: conf.pagamento,
      novoVencimento: conf.novoVencimento,
    };
  }

  if (
    efiStatus.status === 'REMOVIDA_PELO_USUARIO_RECEBEDOR' ||
    efiStatus.status === 'REMOVIDA_PELO_PSP'
  ) {
    const upd = await query(
      `UPDATE public.pagamentos
       SET status = 'CANCELADO', payload_retorno = $2::jsonb, atualizado_em = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [pagamento.id, JSON.stringify(efiStatus.raw)]
    );
    return { pago: false, confirmadoAgora: false, pagamento: upd.rows[0] };
  }

  return { pago: false, confirmadoAgora: false, pagamento, statusEfi: efiStatus.status };
}

/**
 * Revoga uma cobrança Pix pendente diretamente na Efí Bank e marca como CANCELADO.
 */
export async function revogarCobrancaPix(params: { id: number; adminId?: number | null }) {
  const pagRes = await query('SELECT * FROM public.pagamentos WHERE id = $1 LIMIT 1', [params.id]);
  if (pagRes.rowCount === 0) {
    throw new Error('Cobrança não encontrada.');
  }

  const pagamento = pagRes.rows[0];
  const statusAtual = String(pagamento.status || '').toUpperCase();

  if (statusAtual === 'PAGO') {
    throw new Error('Não é possível revogar um pagamento já confirmado.');
  }

  let revogadoNaEfi = false;
  let avisoEfi: string | null = null;
  let payloadRetorno: Record<string, unknown> | null = null;

  if (pagamento.metodo === 'PIX_EFI' && pagamento.txid && statusAtual === 'PENDENTE') {
    try {
      const resEfi = await revogarCobrancaPixEfi(String(pagamento.txid));
      revogadoNaEfi = resEfi.revogadoNaEfi;
      payloadRetorno = resEfi.raw;
    } catch (err) {
      if (err instanceof Error && err.message === 'COBRANCA_JA_PAGA') {
        await sincronizarStatusPixPorTxid(String(pagamento.txid));
        throw new Error('Esta cobrança acabou de ser paga na Efí e já foi confirmada automaticamente!');
      }
      // Mesmo se a Efí não responder (ex: cobrança antiga/sandbox), encerra localmente com aviso
      avisoEfi = err instanceof Error ? err.message : 'Não foi possível revogar na Efí; encerrada localmente.';
    }
  }

  const upd = await query(
    `UPDATE public.pagamentos
     SET status = 'CANCELADO',
         payload_retorno = COALESCE($2::jsonb, payload_retorno),
         atualizado_em = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING *`,
    [pagamento.id, payloadRetorno ? JSON.stringify(payloadRetorno) : null]
  );

  await registrarLogSistema(
    Number(pagamento.sistema_id),
    'PIX_REVOGADO',
    {
      pagamento_id: pagamento.id,
      txid: pagamento.txid,
      valor: Number(pagamento.valor),
      revogado_na_efi: revogadoNaEfi,
      aviso_efi: avisoEfi,
    },
    params.adminId ?? null
  );

  return {
    pagamento: upd.rows[0],
    revogadoNaEfi,
    avisoEfi,
  };
}

/**
 * Exclui uma cobrança não paga (se ainda estiver pendente na Efí, revoga primeiro).
 */
export async function excluirCobrancaPagamento(params: { id: number; adminId?: number | null }) {
  const pagRes = await query('SELECT * FROM public.pagamentos WHERE id = $1 LIMIT 1', [params.id]);
  if (pagRes.rowCount === 0) {
    throw new Error('Cobrança não encontrada.');
  }

  const pagamento = pagRes.rows[0];
  const statusAtual = String(pagamento.status || '').toUpperCase();

  if (statusAtual === 'PAGO') {
    throw new Error('Não é possível excluir um pagamento já confirmado.');
  }

  let revogadoNaEfi = false;
  if (pagamento.metodo === 'PIX_EFI' && pagamento.txid && statusAtual === 'PENDENTE') {
    try {
      const resEfi = await revogarCobrancaPixEfi(String(pagamento.txid));
      revogadoNaEfi = resEfi.revogadoNaEfi;
    } catch (err) {
      if (err instanceof Error && err.message === 'COBRANCA_JA_PAGA') {
        await sincronizarStatusPixPorTxid(String(pagamento.txid));
        throw new Error('Esta cobrança acabou de ser paga na Efí e não pode ser excluída!');
      }
      // Prossegue com exclusão local caso já esteja expirada/inexistente na Efí
    }
  }

  await query('DELETE FROM public.pagamentos WHERE id = $1', [pagamento.id]);

  await registrarLogSistema(
    Number(pagamento.sistema_id),
    'PAGAMENTO_EXCLUIDO',
    {
      pagamento_id: pagamento.id,
      txid: pagamento.txid,
      status_anterior: statusAtual,
      valor: Number(pagamento.valor),
      revogado_na_efi: revogadoNaEfi,
    },
    params.adminId ?? null
  );

  return {
    excluido: true,
    revogadoNaEfi,
  };
}

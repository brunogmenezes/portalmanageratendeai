import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';

export interface EfiConfig {
  ambiente: 'homologacao' | 'producao';
  clientId: string;
  clientSecret: string;
  certificadoPath: string;
  certificadoSenha: string;
  chavePix: string;
  webhookToken: string;
  expiracaoPix: number;
}

export interface EfiPixChargeResult {
  txid: string;
  loc_id: string | null;
  status: string;
  pix_copia_cola: string;
  qrcode_base64: string;
  link_visualizacao: string;
  expira_em: string;
  raw: Record<string, unknown>;
}

let cachedToken: { token: string; expiresAt: number; envKey: string } | null = null;

export function getEfiConfig(): EfiConfig {
  const ambiente =
    (process.env.EFI_AMBIENTE || 'homologacao').toLowerCase().trim() === 'producao'
      ? 'producao'
      : 'homologacao';

  return {
    ambiente,
    clientId: (process.env.EFI_CLIENT_ID || '').trim(),
    clientSecret: (process.env.EFI_CLIENT_SECRET || '').trim(),
    certificadoPath: (
      process.env.EFI_CERTIFICADO ||
      path.join(process.cwd(), 'certs', `efi_${ambiente}.pem`)
    ).trim(),
    certificadoSenha: process.env.EFI_CERTIFICADO_SENHA || '',
    chavePix: (process.env.EFI_CHAVE_PIX || '').trim(),
    webhookToken: (process.env.EFI_WEBHOOK_TOKEN || '').trim(),
    expiracaoPix: Math.max(300, Number(process.env.EFI_EXPIRACAO_PIX || 600)),
  };
}

export function getEfiPendencias(cfg = getEfiConfig()): string[] {
  const list: string[] = [];
  if (!cfg.clientId || !cfg.clientSecret) {
    list.push('EFI_CLIENT_ID / EFI_CLIENT_SECRET não configurados no .env.local.');
  }
  if (!cfg.certificadoPath || !fs.existsSync(cfg.certificadoPath)) {
    list.push(`Certificado mTLS não encontrado em: ${cfg.certificadoPath}`);
  }
  if (!cfg.chavePix) {
    list.push('EFI_CHAVE_PIX não configurada no .env.local.');
  }
  return list;
}

function getBaseHostname(ambiente: 'homologacao' | 'producao'): string {
  return ambiente === 'producao' ? 'pix.api.efipay.com.br' : 'pix-h.api.efipay.com.br';
}

function buildMtlsAgent(cfg: EfiConfig): https.Agent {
  if (!cfg.certificadoPath || !fs.existsSync(cfg.certificadoPath)) {
    throw new Error(
      `Certificado mTLS da Efí não encontrado em: ${cfg.certificadoPath}. Salve o arquivo .pem em certs/.`
    );
  }

  const ext = path.extname(cfg.certificadoPath).toLowerCase();
  const content = fs.readFileSync(cfg.certificadoPath);

  if (ext === '.p12' || ext === '.pfx') {
    return new https.Agent({
      pfx: content,
      passphrase: cfg.certificadoSenha || undefined,
      rejectUnauthorized: true,
    });
  }

  return new https.Agent({
    cert: content,
    key: content,
    passphrase: cfg.certificadoSenha || undefined,
    rejectUnauthorized: true,
  });
}

function extractEfiError(data: unknown, statusCode: number): string {
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const parts: string[] = [];
    for (const key of ['mensagem', 'title', 'detail', 'error_description']) {
      if (typeof obj[key] === 'string' && obj[key]) {
        parts.push(obj[key] as string);
      }
    }
    if (Array.isArray(obj.violacoes)) {
      for (const v of obj.violacoes) {
        if (v && typeof v === 'object') {
          const vo = v as Record<string, unknown>;
          if (typeof vo.razao === 'string') {
            parts.push(vo.propriedade ? `${vo.propriedade}: ${vo.razao}` : vo.razao);
          }
        }
      }
    }
    if (parts.length > 0) {
      return `${Array.from(new Set(parts)).join(' | ')} (HTTP ${statusCode})`;
    }
  }
  return `Erro inesperado na API Efí (HTTP ${statusCode}).`;
}

async function efiRequest(
  cfg: EfiConfig,
  method: string,
  reqPath: string,
  body: Record<string, unknown> | null,
  headers: Record<string, string>
): Promise<{ statusCode: number; data: Record<string, unknown> }> {
  const agent = buildMtlsAgent(cfg);
  const payload = body !== null ? JSON.stringify(body) : null;
  const finalHeaders: Record<string, string> = { ...headers };
  if (payload !== null) {
    finalHeaders['Content-Length'] = String(Buffer.byteLength(payload));
  }

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: getBaseHostname(cfg.ambiente),
        port: 443,
        path: reqPath,
        method,
        headers: finalHeaders,
        agent,
        timeout: 30000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed: Record<string, unknown>;
          try {
            parsed = raw ? JSON.parse(raw) : {};
          } catch {
            parsed = { raw };
          }
          resolve({ statusCode: res.statusCode || 0, data: parsed });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Tempo limite esgotado ao conectar com a Efí Bank.'));
    });

    req.on('error', (err) => {
      reject(new Error(`Erro de conexão mTLS com a Efí Bank: ${err.message}`));
    });

    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

export async function autenticarEfi(cfg = getEfiConfig()): Promise<string> {
  const pendencias = getEfiPendencias(cfg);
  if (pendencias.length > 0) {
    throw new Error(pendencias[0]);
  }

  const envKey = `${cfg.ambiente}:${cfg.clientId}`;
  if (cachedToken && cachedToken.envKey === envKey && Date.now() < cachedToken.expiresAt - 30_000) {
    return cachedToken.token;
  }

  const authBasic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
  const res = await efiRequest(
    cfg,
    'POST',
    '/oauth/token',
    { grant_type: 'client_credentials' },
    {
      Authorization: `Basic ${authBasic}`,
      'Content-Type': 'application/json',
    }
  );

  if (typeof res.data.access_token !== 'string' || !res.data.access_token) {
    throw new Error(`Falha OAuth2 Efí Bank: ${extractEfiError(res.data, res.statusCode)}`);
  }

  const expiresIn = Number(res.data.expires_in || 3600);
  cachedToken = {
    token: res.data.access_token,
    expiresAt: Date.now() + expiresIn * 1000,
    envKey,
  };

  return cachedToken.token;
}

export async function criarCobrancaPixEfi(params: {
  valor: number;
  descricao: string;
  expiracaoSegundos?: number;
  devedor?: { nome: string; documento?: string | null } | null;
}): Promise<EfiPixChargeResult> {
  const cfg = getEfiConfig();
  const token = await autenticarEfi(cfg);
  const expiracao = Math.max(300, params.expiracaoSegundos || cfg.expiracaoPix);

  const payload: Record<string, unknown> = {
    calendario: { expiracao },
    valor: { original: params.valor.toFixed(2) },
    chave: cfg.chavePix,
    solicitacaoPagador: params.descricao.slice(0, 140),
  };

  if (params.devedor?.nome && params.devedor.documento) {
    const doc = params.devedor.documento.replace(/\D/g, '');
    const nome = params.devedor.nome.trim().slice(0, 100);
    if (doc.length === 11) {
      payload.devedor = { cpf: doc, nome };
    } else if (doc.length === 14) {
      payload.devedor = { cnpj: doc, nome };
    }
  }

  const cobRes = await efiRequest(cfg, 'POST', '/v2/cob', payload, {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  });

  if (cobRes.statusCode < 200 || cobRes.statusCode >= 300 || typeof cobRes.data.txid !== 'string') {
    throw new Error(`Erro ao criar cobrança Pix na Efí: ${extractEfiError(cobRes.data, cobRes.statusCode)}`);
  }

  const cob = cobRes.data;
  const txid = cob.txid as string;
  const locObj = cob.loc as Record<string, unknown> | undefined;
  const locId = locObj && locObj.id != null ? String(locObj.id) : null;

  let pixCopiaCola = typeof cob.pixCopiaECola === 'string' ? cob.pixCopiaECola : '';
  let qrcodeBase64 = '';
  let linkVisualizacao = '';

  if (locId) {
    const qrRes = await efiRequest(cfg, 'GET', `/v2/loc/${encodeURIComponent(locId)}/qrcode`, null, {
      Authorization: `Bearer ${token}`,
    });
    if (qrRes.statusCode >= 200 && qrRes.statusCode < 300) {
      if (typeof qrRes.data.qrcode === 'string') pixCopiaCola = qrRes.data.qrcode;
      if (typeof qrRes.data.imagemQrcode === 'string') qrcodeBase64 = qrRes.data.imagemQrcode;
      if (typeof qrRes.data.linkVisualizacao === 'string') linkVisualizacao = qrRes.data.linkVisualizacao;
    }
  }

  const expiraEm = new Date(Date.now() + expiracao * 1000).toISOString();

  return {
    txid,
    loc_id: locId,
    status: typeof cob.status === 'string' ? cob.status : 'ATIVA',
    pix_copia_cola: pixCopiaCola,
    qrcode_base64: qrcodeBase64,
    link_visualizacao: linkVisualizacao,
    expira_em: expiraEm,
    raw: cob,
  };
}

export async function consultarCobrancaPixEfi(txid: string): Promise<{
  txid: string;
  status: string;
  pago: boolean;
  e2eid: string | null;
  pago_em: string | null;
  raw: Record<string, unknown>;
}> {
  const cfg = getEfiConfig();
  const token = await autenticarEfi(cfg);

  const res = await efiRequest(cfg, 'GET', `/v2/cob/${encodeURIComponent(txid)}`, null, {
    Authorization: `Bearer ${token}`,
  });

  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`Erro ao consultar cobrança na Efí: ${extractEfiError(res.data, res.statusCode)}`);
  }

  const data = res.data;
  const status = String(data.status || 'DESCONHECIDO').toUpperCase();
  const pixArr = Array.isArray(data.pix) ? (data.pix as Record<string, unknown>[]) : [];
  const pago = status === 'CONCLUIDA' || pixArr.length > 0;
  const firstPix = pixArr[0];

  return {
    txid,
    status,
    pago,
    e2eid: firstPix && typeof firstPix.endToEndId === 'string' ? firstPix.endToEndId : null,
    pago_em: firstPix && typeof firstPix.horario === 'string' ? firstPix.horario : null,
    raw: data,
  };
}

/**
 * Revoga uma cobrança Pix ativa diretamente na Efí Bank (status REMOVIDA_PELO_USUARIO_RECEBEDOR).
 * Impede que o cliente pague um QR Code já encerrado.
 */
export async function revogarCobrancaPixEfi(txid: string): Promise<{
  revogadoNaEfi: boolean;
  statusEfi: string;
  raw: Record<string, unknown>;
}> {
  const cfg = getEfiConfig();
  const token = await autenticarEfi(cfg);

  const res = await efiRequest(
    cfg,
    'PATCH',
    `/v2/cob/${encodeURIComponent(txid)}`,
    { status: 'REMOVIDA_PELO_USUARIO_RECEBEDOR' },
    {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    }
  );

  if (res.statusCode >= 200 && res.statusCode < 300) {
    return {
      revogadoNaEfi: true,
      statusEfi: String(res.data.status || 'REMOVIDA_PELO_USUARIO_RECEBEDOR').toUpperCase(),
      raw: res.data,
    };
  }

  // Se falhar o PATCH (ex: cobrança já expirada, já removida ou já paga), consulta o estado real
  try {
    const atual = await consultarCobrancaPixEfi(txid);
    if (atual.pago) {
      throw new Error('COBRANCA_JA_PAGA');
    }
    return {
      revogadoNaEfi: atual.status === 'REMOVIDA_PELO_USUARIO_RECEBEDOR' || atual.status === 'REMOVIDA_PELO_PSP',
      statusEfi: atual.status,
      raw: atual.raw,
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'COBRANCA_JA_PAGA') {
      throw err;
    }
    throw new Error(`Erro ao revogar cobrança na Efí: ${extractEfiError(res.data, res.statusCode)}`);
  }
}

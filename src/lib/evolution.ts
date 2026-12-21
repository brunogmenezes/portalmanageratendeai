import http from 'node:http';
import https from 'node:https';
import { query } from './db';

export interface EvolutionConfig {
  api_url: string;
  instancia: string;
  api_key: string;
  ativo: boolean;
  ignorar_ssl: boolean;
  origem: 'banco' | 'env' | 'nenhuma';
}

let schemaReadyPromise: Promise<void> | null = null;

/**
 * Garante de forma idempotente as colunas/tabelas de telefone da equipe,
 * grupos de atendimento e configuração da Evolution API.
 */
export async function ensureNotificacaoSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await query('ALTER TABLE public.portal_usuarios ADD COLUMN IF NOT EXISTS telefone VARCHAR(30)');
      await query(`
        CREATE TABLE IF NOT EXISTS public.suporte_grupos (
          id SERIAL PRIMARY KEY,
          nome VARCHAR(120) NOT NULL UNIQUE,
          descricao TEXT,
          ativo BOOLEAN NOT NULL DEFAULT TRUE,
          notificar_suporte BOOLEAN NOT NULL DEFAULT TRUE,
          criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          atualizado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS public.suporte_grupo_usuarios (
          grupo_id INT NOT NULL REFERENCES public.suporte_grupos(id) ON DELETE CASCADE,
          usuario_id INT NOT NULL REFERENCES public.portal_usuarios(id) ON DELETE CASCADE,
          criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (grupo_id, usuario_id)
        )
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS public.evolution_config (
          id SERIAL PRIMARY KEY,
          api_url VARCHAR(255) NOT NULL DEFAULT '',
          instancia VARCHAR(120) NOT NULL DEFAULT '',
          api_key VARCHAR(255) NOT NULL DEFAULT '',
          ativo BOOLEAN NOT NULL DEFAULT TRUE,
          ignorar_ssl BOOLEAN NOT NULL DEFAULT TRUE,
          atualizado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export function normalizarNumeroWhatsApp(telefone: string | null | undefined): string | null {
  const digits = String(telefone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function mascararApiKey(key: string): string {
  const k = key.trim();
  if (!k) return '';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 6)}••••••${k.slice(-4)}`;
}

export async function obterConfigEvolution(): Promise<EvolutionConfig> {
  await ensureNotificacaoSchema();

  const res = await query<{
    api_url: string;
    instancia: string;
    api_key: string;
    ativo: boolean;
    ignorar_ssl: boolean;
  }>('SELECT api_url, instancia, api_key, ativo, ignorar_ssl FROM public.evolution_config ORDER BY id DESC LIMIT 1');

  if (res.rowCount && res.rows[0]) {
    const row = res.rows[0];
    return {
      api_url: String(row.api_url || '').trim().replace(/\/+$/, ''),
      instancia: String(row.instancia || '').trim(),
      api_key: String(row.api_key || '').trim(),
      ativo: Boolean(row.ativo),
      ignorar_ssl: Boolean(row.ignorar_ssl),
      origem: 'banco',
    };
  }

  const envUrl = String(process.env.EVOLUTION_API_URL || '').trim().replace(/\/+$/, '');
  const envInst = String(process.env.EVOLUTION_INSTANCE || '').trim();
  const envKey = String(process.env.EVOLUTION_API_KEY || '').trim();
  const envIgnoreSsl = String(process.env.EVOLUTION_IGNORE_SSL ?? 'true').toLowerCase() !== 'false';

  if (envUrl || envInst || envKey) {
    return {
      api_url: envUrl,
      instancia: envInst,
      api_key: envKey,
      ativo: true,
      ignorar_ssl: envIgnoreSsl,
      origem: 'env',
    };
  }

  return {
    api_url: '',
    instancia: '',
    api_key: '',
    ativo: false,
    ignorar_ssl: true,
    origem: 'nenhuma',
  };
}

function postJsonEvolution(
  fullUrl: string,
  apiKey: string,
  body: Record<string, unknown>,
  ignorarSsl: boolean
): Promise<{ statusCode: number; data: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(fullUrl);
    const isHttps = parsed.protocol === 'https:';
    const payload = JSON.stringify(body);

    const requestOptions: https.RequestOptions = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        apikey: apiKey,
      },
      timeout: 15000,
    };

    if (isHttps) {
      requestOptions.agent = new https.Agent({
        rejectUnauthorized: !ignorarSsl,
      });
    }

    const transport = isHttps ? https : http;
    const req = transport.request(requestOptions, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let data: Record<string, unknown>;
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          data = { raw };
        }
        resolve({ statusCode: res.statusCode || 0, data });
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error('Tempo limite esgotado ao conectar à Evolution API.'));
    });

    req.on('error', (err) => {
      reject(new Error(`Falha ao conectar à Evolution API: ${err.message}`));
    });

    req.write(payload);
    req.end();
  });
}

/**
 * Envia mensagem de texto via Evolution API (suporta formato v2 e fallback automático v1).
 */
export async function enviarTextoEvolution(params: {
  config: EvolutionConfig;
  numero: string;
  texto: string;
}): Promise<{ ok: boolean; statusCode: number; erro?: string }> {
  const { config, texto } = params;
  const numeroLimpo = normalizarNumeroWhatsApp(params.numero);

  if (!config.api_url || !config.instancia || !config.api_key) {
    throw new Error('Evolution API não está completamente configurada (URL, Instância e API Key).');
  }
  if (!numeroLimpo) {
    throw new Error(`Número de WhatsApp inválido: ${params.numero}`);
  }

  const endpoint = `${config.api_url.replace(/\/+$/, '')}/message/sendText/${encodeURIComponent(config.instancia)}`;

  // Formato padrão Evolution API v2
  let res = await postJsonEvolution(
    endpoint,
    config.api_key,
    { number: numeroLimpo, text: texto },
    config.ignorar_ssl
  );

  // Fallback automático para Evolution API v1 caso retorne 400
  if (res.statusCode === 400) {
    const resV1 = await postJsonEvolution(
      endpoint,
      config.api_key,
      { number: numeroLimpo, textMessage: { text: texto } },
      config.ignorar_ssl
    );
    if (resV1.statusCode >= 200 && resV1.statusCode < 300) {
      res = resV1;
    }
  }

  if (res.statusCode >= 200 && res.statusCode < 300) {
    return { ok: true, statusCode: res.statusCode };
  }

  const detalhe =
    typeof res.data.message === 'string'
      ? res.data.message
      : Array.isArray(res.data.message)
        ? res.data.message.join(', ')
        : typeof res.data.error === 'string'
          ? res.data.error
          : JSON.stringify(res.data).slice(0, 200);

  return {
    ok: false,
    statusCode: res.statusCode,
    erro: `HTTP ${res.statusCode}: ${detalhe}`,
  };
}

/**
 * Busca destinatários (usuários ativos com telefone associados a grupos ativos com notificação ligada).
 */
export async function listarDestinatariosNotificacaoSuporte(): Promise<
  Array<{ id: number; nome: string; telefone: string; numero: string; grupos: string[] }>
> {
  await ensureNotificacaoSchema();

  const res = await query<{
    id: number;
    nome: string;
    telefone: string;
    grupos: string[];
  }>(`
    SELECT u.id, u.nome, u.telefone,
           ARRAY_AGG(DISTINCT g.nome ORDER BY g.nome) AS grupos
    FROM public.portal_usuarios u
    INNER JOIN public.suporte_grupo_usuarios gu ON gu.usuario_id = u.id
    INNER JOIN public.suporte_grupos g ON g.id = gu.grupo_id
    WHERE u.ativo = TRUE
      AND g.ativo = TRUE
      AND g.notificar_suporte = TRUE
      AND COALESCE(TRIM(u.telefone), '') <> ''
    GROUP BY u.id, u.nome, u.telefone
    ORDER BY u.id ASC
  `);

  const vistos = new Set<string>();
  const lista: Array<{ id: number; nome: string; telefone: string; numero: string; grupos: string[] }> = [];

  for (const row of res.rows) {
    const numero = normalizarNumeroWhatsApp(row.telefone);
    if (!numero || vistos.has(numero)) continue;
    vistos.add(numero);
    lista.push({
      id: row.id,
      nome: row.nome,
      telefone: row.telefone,
      numero,
      grupos: Array.isArray(row.grupos) ? row.grupos : [],
    });
  }

  return lista;
}

/**
 * Dispara alerta via Evolution API quando chega nova mensagem de suporte.
 * NÃO inclui o conteúdo da mensagem enviada pelo cliente — apenas sistema e usuário.
 */
export async function notificarNovaMensagemSuporte(params: {
  sistemaNome: string;
  usuarioNome: string;
  novaConversa?: boolean;
}): Promise<{ enviados: number; falhas: number; totalDestinatarios: number }> {
  try {
    const config = await obterConfigEvolution();
    if (!config.ativo || !config.api_url || !config.instancia || !config.api_key) {
      return { enviados: 0, falhas: 0, totalDestinatarios: 0 };
    }

    const destinatarios = await listarDestinatariosNotificacaoSuporte();
    if (destinatarios.length === 0) {
      return { enviados: 0, falhas: 0, totalDestinatarios: 0 };
    }

    const portalUrl = String(process.env.PORTAL_BASE_URL || '').trim().replace(/\/+$/, '');
    const cabecalho = params.novaConversa
      ? '🔔 *Novo atendimento no Suporte*'
      : '🔔 *Nova mensagem no Suporte*';

    const linhas = [
      cabecalho,
      '',
      `• *Sistema:* ${params.sistemaNome}`,
      `• *Usuário:* ${params.usuarioNome}`,
      '',
      'Há uma nova mensagem aguardando atendimento no Portal Manager.',
    ];

    if (portalUrl && !portalUrl.includes('localhost') && !portalUrl.includes('127.0.0.1')) {
      linhas.push(`🔗 ${portalUrl}/suporte`);
    }

    const texto = linhas.join('\n');

    const resultados = await Promise.allSettled(
      destinatarios.map((dest) =>
        enviarTextoEvolution({
          config,
          numero: dest.numero,
          texto,
        })
      )
    );

    let enviados = 0;
    let falhas = 0;

    resultados.forEach((r, idx) => {
      if (r.status === 'fulfilled' && r.value.ok) {
        enviados++;
      } else {
        falhas++;
        const motivo =
          r.status === 'rejected'
            ? r.reason instanceof Error
              ? r.reason.message
              : String(r.reason)
            : r.value.erro;
        console.error(
          `[evolution] Falha ao notificar ${destinatarios[idx]?.nome} (${destinatarios[idx]?.numero}):`,
          motivo
        );
      }
    });

    return { enviados, falhas, totalDestinatarios: destinatarios.length };
  } catch (err) {
    console.error('[evolution] Erro ao disparar notificação de suporte:', err);
    return { enviados: 0, falhas: 0, totalDestinatarios: 0 };
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query } from '@/lib/db';
import {
  SistemaRow,
  calcularLicenca,
  formatDateISO,
  gerarApiKey,
  registrarLogSistema,
} from '@/lib/licenca';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { id } = await context.params;
    const sistemaId = Number(id);
    if (!Number.isInteger(sistemaId) || sistemaId <= 0) {
      return NextResponse.json({ ok: false, erro: 'ID inválido.' }, { status: 400 });
    }

    const sisRes = await query<SistemaRow>('SELECT * FROM public.sistemas WHERE id = $1', [sistemaId]);
    if (sisRes.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Sistema não encontrado.' }, { status: 404 });
    }

    const [pagRes, convRes, logRes] = await Promise.all([
      query(
        'SELECT * FROM public.pagamentos WHERE sistema_id = $1 ORDER BY criado_em DESC LIMIT 50',
        [sistemaId]
      ),
      query(
        'SELECT * FROM public.suporte_conversas WHERE sistema_id = $1 ORDER BY ultima_mensagem_em DESC LIMIT 20',
        [sistemaId]
      ),
      query(
        `SELECT l.*, u.nome AS admin_nome
         FROM public.sistema_logs l
         LEFT JOIN public.portal_usuarios u ON u.id = l.admin_id
         WHERE l.sistema_id = $1
         ORDER BY l.criado_em DESC
         LIMIT 30`,
        [sistemaId]
      ),
    ]);

    const sistema = sisRes.rows[0];
    return NextResponse.json({
      ok: true,
      sistema: {
        ...sistema,
        valor_mensal: Number(sistema.valor_mensal),
        licenca: calcularLicenca(sistema),
      },
      pagamentos: pagRes.rows,
      conversas: convRes.rows,
      logs: logRes.rows,
    });
  } catch (err) {
    console.error('[admin/sistemas/:id GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao carregar detalhes do sistema.' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { id } = await context.params;
    const sistemaId = Number(id);
    if (!Number.isInteger(sistemaId) || sistemaId <= 0) {
      return NextResponse.json({ ok: false, erro: 'ID inválido.' }, { status: 400 });
    }

    const existingRes = await query<SistemaRow>('SELECT * FROM public.sistemas WHERE id = $1', [sistemaId]);
    if (existingRes.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Sistema não encontrado.' }, { status: 404 });
    }
    const current = existingRes.rows[0];

    const body = await req.json();
    const acao = String(body.acao || '').trim();

    if (acao === 'regenerar_api_key') {
      const novaKey = gerarApiKey();
      const upd = await query<SistemaRow>(
        'UPDATE public.sistemas SET api_key = $2, atualizado_em = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *',
        [sistemaId, novaKey]
      );
      await registrarLogSistema(sistemaId, 'API_KEY_REGENERADA', {}, auth.user.id);
      return NextResponse.json({
        ok: true,
        sistema: { ...upd.rows[0], valor_mensal: Number(upd.rows[0].valor_mensal), licenca: calcularLicenca(upd.rows[0]) },
      });
    }

    if (acao === 'prorrogar') {
      const dias = Math.max(1, Math.min(365, Number(body.dias || 15)));
      const baseISO = formatDateISO(current.proximo_vencimento);
      const baseDate = new Date(`${baseISO}T00:00:00Z`);
      const today = new Date();
      const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
      const start = baseDate.getTime() < todayUtc.getTime() ? todayUtc : baseDate;
      start.setUTCDate(start.getUTCDate() + dias);
      const novaData = start.toISOString().slice(0, 10);

      const novoStatus = current.status === 'ISENTA' ? 'ISENTA' : 'ATIVA';
      const upd = await query<SistemaRow>(
        `UPDATE public.sistemas
         SET proximo_vencimento = $2::date, status = $3, atualizado_em = CURRENT_TIMESTAMP
         WHERE id = $1 RETURNING *`,
        [sistemaId, novaData, novoStatus]
      );
      await registrarLogSistema(
        sistemaId,
        'VENCIMENTO_PRORROGADO',
        { dias, vencimento_anterior: baseISO, novo_vencimento: novaData },
        auth.user.id
      );
      return NextResponse.json({
        ok: true,
        sistema: { ...upd.rows[0], valor_mensal: Number(upd.rows[0].valor_mensal), licenca: calcularLicenca(upd.rows[0]) },
      });
    }

    if (acao === 'alterar_status') {
      const novoStatus = String(body.status || '').toUpperCase();
      if (!['ATIVA', 'VENCIDA', 'SUSPENSA', 'ISENTA'].includes(novoStatus)) {
        return NextResponse.json({ ok: false, erro: 'Status inválido.' }, { status: 400 });
      }
      const upd = await query<SistemaRow>(
        'UPDATE public.sistemas SET status = $2, atualizado_em = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *',
        [sistemaId, novoStatus]
      );
      await registrarLogSistema(
        sistemaId,
        'STATUS_ALTERADO',
        { status_anterior: current.status, novo_status: novoStatus },
        auth.user.id
      );
      return NextResponse.json({
        ok: true,
        sistema: { ...upd.rows[0], valor_mensal: Number(upd.rows[0].valor_mensal), licenca: calcularLicenca(upd.rows[0]) },
      });
    }

    // Edição geral dos campos
    const nome = body.nome !== undefined ? String(body.nome).trim() : current.nome;
    const clienteNome = body.cliente_nome !== undefined ? String(body.cliente_nome).trim() : current.cliente_nome;
    const valorMensal = body.valor_mensal !== undefined ? Number(body.valor_mensal) : Number(current.valor_mensal);
    const diaVencimento =
      body.dia_vencimento !== undefined
        ? Math.min(28, Math.max(1, Number(body.dia_vencimento)))
        : current.dia_vencimento;
    const diasTolerancia =
      body.dias_tolerancia !== undefined ? Math.max(0, Number(body.dias_tolerancia)) : current.dias_tolerancia;
    const proximoVencimento =
      body.proximo_vencimento !== undefined
        ? String(body.proximo_vencimento).slice(0, 10)
        : formatDateISO(current.proximo_vencimento);
    const status =
      body.status && ['ATIVA', 'VENCIDA', 'SUSPENSA', 'ISENTA'].includes(String(body.status).toUpperCase())
        ? String(body.status).toUpperCase()
        : current.status;

    const upd = await query<SistemaRow>(
      `UPDATE public.sistemas
       SET nome = $2,
           cliente_nome = $3,
           cnpj_cpf = $4,
           email_contato = $5,
           whatsapp = $6,
           tipo_sistema = $7,
           url_sistema = $8,
           plano_nome = $9,
           valor_mensal = $10,
           dia_vencimento = $11,
           proximo_vencimento = $12::date,
           dias_tolerancia = $13,
           status = $14,
           observacoes = $15,
           pasta_nome = $16,
           db_nome = $17,
           git_repo = $18,
           nginx_dominio = $19,
           atualizado_em = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [
        sistemaId,
        nome,
        clienteNome,
        body.cnpj_cpf !== undefined ? (String(body.cnpj_cpf).trim() || null) : current.cnpj_cpf,
        body.email_contato !== undefined ? (String(body.email_contato).trim() || null) : current.email_contato,
        body.whatsapp !== undefined ? (String(body.whatsapp).trim() || null) : current.whatsapp,
        body.tipo_sistema !== undefined ? String(body.tipo_sistema).trim() : current.tipo_sistema,
        body.url_sistema !== undefined ? (String(body.url_sistema).trim() || null) : current.url_sistema,
        body.plano_nome !== undefined ? String(body.plano_nome).trim() : current.plano_nome,
        valorMensal.toFixed(2),
        diaVencimento,
        proximoVencimento,
        diasTolerancia,
        status,
        body.observacoes !== undefined ? (String(body.observacoes).trim() || null) : current.observacoes,
        body.pasta_nome !== undefined ? (String(body.pasta_nome).trim().toLowerCase() || null) : (current.pasta_nome ?? null),
        body.db_nome !== undefined ? (String(body.db_nome).trim().toLowerCase() || null) : (current.db_nome ?? null),
        body.git_repo !== undefined ? (String(body.git_repo).trim() || null) : (current.git_repo ?? null),
        body.nginx_dominio !== undefined ? (String(body.nginx_dominio).trim().toLowerCase() || null) : (current.nginx_dominio ?? null),
      ]
    );

    await registrarLogSistema(sistemaId, 'SISTEMA_ATUALIZADO', { status, proximo_vencimento: proximoVencimento, valor_mensal: valorMensal }, auth.user.id);

    return NextResponse.json({
      ok: true,
      sistema: { ...upd.rows[0], valor_mensal: Number(upd.rows[0].valor_mensal), licenca: calcularLicenca(upd.rows[0]) },
    });
  } catch (err) {
    console.error('[admin/sistemas/:id PATCH]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao atualizar sistema.' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const { id } = await context.params;
    const sistemaId = Number(id);
    if (!Number.isInteger(sistemaId) || sistemaId <= 0) {
      return NextResponse.json({ ok: false, erro: 'ID inválido.' }, { status: 400 });
    }

    const del = await query('DELETE FROM public.sistemas WHERE id = $1 RETURNING id', [sistemaId]);
    if (del.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Sistema não encontrado.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[admin/sistemas/:id DELETE]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao remover sistema.' }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query } from '@/lib/db';
import { SistemaRow, calcularLicenca } from '@/lib/licenca';

export async function GET() {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const [sistemasRes, recebidoMesRes, ultimosPagRes, suporteRes] = await Promise.all([
      query<SistemaRow>('SELECT * FROM public.sistemas ORDER BY proximo_vencimento ASC'),
      query<{ total: string; qtd: number }>(
        `SELECT COALESCE(SUM(valor), 0)::numeric(10,2) AS total, COUNT(*)::int AS qtd
         FROM public.pagamentos
         WHERE status = 'PAGO'
           AND DATE_TRUNC('month', COALESCE(pago_em, criado_em)) = DATE_TRUNC('month', CURRENT_DATE)`
      ),
      query(
        `SELECT p.id, p.txid, p.referencia, p.valor, p.metodo, p.status, p.pago_em, p.criado_em,
                s.id AS sistema_id, s.nome AS sistema_nome, s.cliente_nome
         FROM public.pagamentos p
         INNER JOIN public.sistemas s ON s.id = p.sistema_id
         ORDER BY p.criado_em DESC
         LIMIT 8`
      ),
      query<{ abertos: number; nao_lidas: number }>(
        `SELECT
           COUNT(*) FILTER (WHERE status <> 'RESOLVIDO')::int AS abertos,
           COALESCE(SUM(nao_lidas_admin) FILTER (WHERE status <> 'RESOLVIDO'), 0)::int AS nao_lidas
         FROM public.suporte_conversas`
      ),
    ]);

    const sistemas = sistemasRes.rows.map((s) => ({
      ...s,
      valor_mensal: Number(s.valor_mensal),
      licenca: calcularLicenca(s),
    }));

    let mrrPrevisto = 0;
    let ativos = 0;
    let avisoVencimento = 0;
    let tolerancia = 0;
    let bloqueados = 0;
    let isentos = 0;

    for (const s of sistemas) {
      if (s.licenca.situacao === 'ISENTA') {
        isentos++;
      } else {
        mrrPrevisto += s.licenca.valor_mensal;
        if (s.licenca.bloqueado) {
          bloqueados++;
        } else if (s.licenca.situacao === 'TOLERANCIA') {
          tolerancia++;
        } else if (s.licenca.situacao === 'AVISO_VENCIMENTO') {
          avisoVencimento++;
          ativos++;
        } else {
          ativos++;
        }
      }
    }

    const proximosVencimentos = sistemas
      .filter((s) => s.licenca.situacao !== 'ISENTA')
      .sort((a, b) => a.licenca.dias_restantes - b.licenca.dias_restantes)
      .slice(0, 8);

    const conversasRecentesRes = await query(
      `SELECT c.id, c.assunto, c.usuario_externo_nome, c.status, c.nao_lidas_admin,
              c.ultima_mensagem_preview, c.ultima_mensagem_em,
              s.id AS sistema_id, s.nome AS sistema_nome
       FROM public.suporte_conversas c
       INNER JOIN public.sistemas s ON s.id = c.sistema_id
       WHERE c.status <> 'RESOLVIDO'
       ORDER BY c.nao_lidas_admin DESC, c.ultima_mensagem_em DESC
       LIMIT 6`
    );

    return NextResponse.json({
      ok: true,
      kpis: {
        total_sistemas: sistemas.length,
        ativos,
        aviso_vencimento: avisoVencimento,
        tolerancia,
        bloqueados,
        isentos,
        mrr_previsto: Number(mrrPrevisto.toFixed(2)),
        recebido_mes: Number(recebidoMesRes.rows[0]?.total || 0),
        pagamentos_mes_qtd: recebidoMesRes.rows[0]?.qtd || 0,
        suporte_abertos: suporteRes.rows[0]?.abertos || 0,
        suporte_nao_lidas: suporteRes.rows[0]?.nao_lidas || 0,
      },
      proximos_vencimentos: proximosVencimentos,
      ultimos_pagamentos: ultimosPagRes.rows,
      conversas_pendentes: conversasRecentesRes.rows,
    });
  } catch (err) {
    console.error('[admin/dashboard]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao carregar dashboard.' }, { status: 500 });
  }
}

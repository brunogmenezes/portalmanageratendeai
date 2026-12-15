import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import {
  SistemaRow,
  avancarProximoVencimento,
  calcularLicenca,
  calcularReferenciaMensalidade,
} from '@/lib/licenca';
import { gerarOuReutilizarPixParaSistema } from '@/lib/pix-service';

export async function POST(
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

    const sisRes = await query<SistemaRow>('SELECT * FROM public.sistemas WHERE id = $1', [sistemaId]);
    if (sisRes.rowCount === 0) {
      return NextResponse.json({ ok: false, erro: 'Sistema não encontrado.' }, { status: 404 });
    }
    const sistema = sisRes.rows[0];

    const body = await req.json().catch(() => ({}));
    const tipo = String(body.tipo || 'pix').toLowerCase();

    if (tipo === 'manual') {
      const valor = Number(body.valor ?? sistema.valor_mensal);
      if (!Number.isFinite(valor) || valor <= 0) {
        return NextResponse.json({ ok: false, erro: 'Valor inválido.' }, { status: 400 });
      }
      const observacoes = String(body.observacoes || 'Pagamento registrado manualmente pelo administrador.').trim();
      const renovar = body.renovar !== false;

      const result = await withTransaction(async (client) => {
        const referencia = String(body.referencia || calcularReferenciaMensalidade(sistema.proximo_vencimento)).trim();
        const txid = `manual_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

        const ins = await client.query(
          `INSERT INTO public.pagamentos
             (sistema_id, txid, referencia, valor, metodo, status, ambiente, pago_em, observacoes)
           VALUES ($1, $2, $3, $4, 'MANUAL', 'PAGO', 'manual', CURRENT_TIMESTAMP, $5)
           RETURNING *`,
          [sistema.id, txid, referencia, valor.toFixed(2), observacoes]
        );

        let updatedSistema = sistema;
        if (renovar) {
          const novoVencimento = avancarProximoVencimento(sistema.proximo_vencimento, sistema.dia_vencimento);
          const novoStatus = sistema.status === 'ISENTA' ? 'ISENTA' : 'ATIVA';
          const upd = await client.query<SistemaRow>(
            `UPDATE public.sistemas
             SET proximo_vencimento = $2::date, status = $3, atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $1 RETURNING *`,
            [sistema.id, novoVencimento, novoStatus]
          );
          updatedSistema = upd.rows[0];
        }

        await client.query(
          `INSERT INTO public.sistema_logs (sistema_id, admin_id, acao, detalhes)
           VALUES ($1, $2, 'PAGAMENTO_MANUAL', $3::jsonb)`,
          [
            sistema.id,
            auth.user.id,
            JSON.stringify({ valor, referencia, observacoes, renovou: renovar }),
          ]
        );

        return { pagamento: ins.rows[0], sistema: updatedSistema };
      });

      return NextResponse.json({
        ok: true,
        pagamento: result.pagamento,
        sistema: {
          ...result.sistema,
          valor_mensal: Number(result.sistema.valor_mensal),
          licenca: calcularLicenca(result.sistema),
        },
      });
    }

    // Gerar cobrança Pix via Efí Bank
    const res = await gerarOuReutilizarPixParaSistema({
      sistema,
      forcarNovo: Boolean(body.forcar_novo),
      adminId: auth.user.id,
    });

    return NextResponse.json({
      ok: true,
      reutilizado: res.reutilizado,
      pagamento: res.pagamento,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao processar pagamento.';
    console.error('[admin/sistemas/:id/pix POST]', err);
    return NextResponse.json({ ok: false, erro: message }, { status: 400 });
  }
}

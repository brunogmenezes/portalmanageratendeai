import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query } from '@/lib/db';
import { autenticarEfi, getEfiConfig, getEfiPendencias } from '@/lib/efi';

export async function GET() {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const cfg = getEfiConfig();
    const pendencias = getEfiPendencias(cfg);
    const usuariosRes = await query(
      'SELECT id, nome, email, papel, ativo, ultimo_login_em, criado_em FROM public.portal_usuarios ORDER BY id ASC'
    );

    const baseUrl = (process.env.PORTAL_BASE_URL || 'http://localhost:3005').replace(/\/+$/, '');
    const webhookUrl = `${baseUrl}/api/webhooks/efi?token=${cfg.webhookToken}`;

    return NextResponse.json({
      ok: true,
      efi: {
        ambiente: cfg.ambiente,
        client_id_configurado: Boolean(cfg.clientId),
        certificado_path: cfg.certificadoPath,
        chave_pix: cfg.chavePix,
        expiracao_pix: cfg.expiracaoPix,
        webhook_url: webhookUrl,
        pendencias,
      },
      usuarios: usuariosRes.rows,
    });
  } catch (err) {
    console.error('[admin/configuracoes GET]', err);
    return NextResponse.json({ ok: false, erro: 'Erro ao carregar configurações.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const acao = String(body.acao || '').trim();

    if (acao === 'testar_efi') {
      await autenticarEfi();
      return NextResponse.json({
        ok: true,
        mensagem: 'Conexão mTLS e autenticação OAuth2 com a Efí Bank validadas com sucesso!',
      });
    }

    if (acao === 'criar_usuario') {
      if (auth.user.papel !== 'ADMIN') {
        return NextResponse.json({ ok: false, erro: 'Apenas administradores podem criar usuários.' }, { status: 403 });
      }
      const nome = String(body.nome || '').trim();
      const email = String(body.email || '').toLowerCase().trim();
      const senha = String(body.senha || '');
      const papel = body.papel === 'SUPORTE' ? 'SUPORTE' : 'ADMIN';

      if (!nome || !email || senha.length < 6) {
        return NextResponse.json(
          { ok: false, erro: 'Informe nome, e-mail válido e senha com pelo menos 6 caracteres.' },
          { status: 400 }
        );
      }

      const hash = await bcrypt.hash(senha, 10);
      const ins = await query(
        `INSERT INTO public.portal_usuarios (nome, email, senha_hash, papel, ativo)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id, nome, email, papel, ativo, criado_em`,
        [nome, email, hash, papel]
      );
      return NextResponse.json({ ok: true, usuario: ins.rows[0] }, { status: 201 });
    }

    if (acao === 'alterar_senha') {
      const novaSenha = String(body.nova_senha || '');
      if (novaSenha.length < 6) {
        return NextResponse.json(
          { ok: false, erro: 'A nova senha deve ter pelo menos 6 caracteres.' },
          { status: 400 }
        );
      }
      const hash = await bcrypt.hash(novaSenha, 10);
      await query(
        'UPDATE public.portal_usuarios SET senha_hash = $2, atualizado_em = CURRENT_TIMESTAMP WHERE id = $1',
        [auth.user.id, hash]
      );
      return NextResponse.json({ ok: true, mensagem: 'Senha atualizada com sucesso.' });
    }

    return NextResponse.json({ ok: false, erro: 'Ação desconhecida.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao executar ação.';
    return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
  }
}

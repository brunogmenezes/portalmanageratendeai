import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { autenticarEfi, getEfiConfig, getEfiPendencias } from '@/lib/efi';
import {
  ensureNotificacaoSchema,
  enviarTextoEvolution,
  listarDestinatariosNotificacaoSuporte,
  mascararApiKey,
  normalizarNumeroWhatsApp,
  obterConfigEvolution,
} from '@/lib/evolution';

function normalizarIds(input: unknown): number[] {
  if (!Array.isArray(input)) return [];
  const set = new Set<number>();
  for (const v of input) {
    const n = Number(v);
    if (Number.isInteger(n) && n > 0) set.add(n);
  }
  return Array.from(set);
}

export async function GET() {
  const auth = await requireAdminApi();
  if ('error' in auth) return auth.error;

  try {
    await ensureNotificacaoSchema();

    const cfg = getEfiConfig();
    const pendencias = getEfiPendencias(cfg);
    const evo = await obterConfigEvolution();

    const [usuariosRes, gruposRes, vinculosRes, destinatarios] = await Promise.all([
      query(
        `SELECT id, nome, email, telefone, papel, ativo, ultimo_login_em, criado_em
         FROM public.portal_usuarios
         ORDER BY id ASC`
      ),
      query(
        `SELECT id, nome, descricao, ativo, notificar_suporte, criado_em, atualizado_em
         FROM public.suporte_grupos
         ORDER BY nome ASC`
      ),
      query<{ grupo_id: number; usuario_id: number }>(
        'SELECT grupo_id, usuario_id FROM public.suporte_grupo_usuarios'
      ),
      listarDestinatariosNotificacaoSuporte(),
    ]);

    const gruposPorUsuario = new Map<number, number[]>();
    const usuariosPorGrupo = new Map<number, number[]>();

    for (const v of vinculosRes.rows) {
      const gid = Number(v.grupo_id);
      const uid = Number(v.usuario_id);
      if (!gruposPorUsuario.has(uid)) gruposPorUsuario.set(uid, []);
      gruposPorUsuario.get(uid)!.push(gid);
      if (!usuariosPorGrupo.has(gid)) usuariosPorGrupo.set(gid, []);
      usuariosPorGrupo.get(gid)!.push(uid);
    }

    const usuarios = usuariosRes.rows.map((u) => ({
      ...u,
      grupos_ids: gruposPorUsuario.get(Number(u.id)) || [],
    }));

    const grupos = gruposRes.rows.map((g) => {
      const membrosIds = usuariosPorGrupo.get(Number(g.id)) || [];
      return {
        ...g,
        membros_ids: membrosIds,
        membros_count: membrosIds.length,
      };
    });

    const baseUrl = (process.env.PORTAL_BASE_URL || 'http://localhost:3005').replace(/\/+$/, '');
    const webhookUrl = `${baseUrl}/api/webhooks/efi?token=${cfg.webhookToken}`;

    return NextResponse.json({
      ok: true,
      usuario_atual_id: auth.user.id,
      usuario_atual_papel: auth.user.papel,
      efi: {
        ambiente: cfg.ambiente,
        client_id_configurado: Boolean(cfg.clientId),
        certificado_path: cfg.certificadoPath,
        chave_pix: cfg.chavePix,
        expiracao_pix: cfg.expiracaoPix,
        webhook_url: webhookUrl,
        pendencias,
      },
      evolution: {
        api_url: evo.api_url,
        instancia: evo.instancia,
        api_key_configurada: Boolean(evo.api_key),
        api_key_mascarada: mascararApiKey(evo.api_key),
        ativo: evo.ativo,
        ignorar_ssl: evo.ignorar_ssl,
        origem: evo.origem,
        total_destinatarios_ativos: destinatarios.length,
      },
      usuarios,
      grupos,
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
    await ensureNotificacaoSchema();

    const body = await req.json();
    const acao = String(body.acao || '').trim();

    if (acao === 'testar_efi') {
      await autenticarEfi();
      return NextResponse.json({
        ok: true,
        mensagem: 'Conexão mTLS e autenticação OAuth2 com a Efí Bank validadas com sucesso!',
      });
    }

    if (acao === 'salvar_evolution') {
      if (auth.user.papel !== 'ADMIN') {
        return NextResponse.json(
          { ok: false, erro: 'Apenas administradores podem configurar a Evolution API.' },
          { status: 403 }
        );
      }

      const atual = await obterConfigEvolution();
      const apiUrl = String(body.api_url || '').trim().replace(/\/+$/, '');
      const instancia = String(body.instancia || '').trim();
      const apiKeyInformada = String(body.api_key || '').trim();
      const apiKeyFinal = apiKeyInformada || atual.api_key;
      const ativo = body.ativo !== undefined ? Boolean(body.ativo) : true;
      const ignorarSsl = body.ignorar_ssl !== undefined ? Boolean(body.ignorar_ssl) : true;

      if (apiUrl && !/^https?:\/\/[^\s]+$/i.test(apiUrl)) {
        return NextResponse.json(
          { ok: false, erro: 'URL da Evolution API inválida. Use o formato https://...' },
          { status: 400 }
        );
      }
      if (ativo && (!apiUrl || !instancia || !apiKeyFinal)) {
        return NextResponse.json(
          { ok: false, erro: 'Para ativar a Evolution API, preencha URL, Instância e API Key.' },
          { status: 400 }
        );
      }

      await withTransaction(async (client) => {
        await client.query('DELETE FROM public.evolution_config');
        await client.query(
          `INSERT INTO public.evolution_config (api_url, instancia, api_key, ativo, ignorar_ssl, atualizado_em)
           VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
          [apiUrl, instancia, apiKeyFinal, ativo, ignorarSsl]
        );
      });

      return NextResponse.json({
        ok: true,
        mensagem: 'Configuração da Evolution API salva com sucesso!',
      });
    }

    if (acao === 'testar_evolution') {
      const cfg = await obterConfigEvolution();
      if (!cfg.api_url || !cfg.instancia || !cfg.api_key) {
        return NextResponse.json(
          { ok: false, erro: 'Salve a URL, Instância e API Key da Evolution antes de testar.' },
          { status: 400 }
        );
      }

      const telefoneTeste = String(body.telefone || '').trim();
      const textoTeste = [
        '🔔 *Teste de Notificação — Portal Manager*',
        '',
        '• *Sistema:* Teste de Conexão',
        `• *Usuário:* ${auth.user.nome}`,
        '',
        'Integração Evolution API funcionando corretamente!',
      ].join('\n');

      if (telefoneTeste) {
        const numero = normalizarNumeroWhatsApp(telefoneTeste);
        if (!numero) {
          return NextResponse.json(
            { ok: false, erro: 'Informe um número de WhatsApp válido com DDD (ex: 99999999999).' },
            { status: 400 }
          );
        }
        const resEnvio = await enviarTextoEvolution({ config: cfg, numero, texto: textoTeste });
        if (!resEnvio.ok) {
          return NextResponse.json(
            { ok: false, erro: `Erro ao enviar teste pela Evolution: ${resEnvio.erro}` },
            { status: 400 }
          );
        }
        return NextResponse.json({
          ok: true,
          mensagem: `Mensagem de teste enviada com sucesso para ${numero}!`,
        });
      }

      // Se não informar número específico, envia para todos os destinatários dos grupos ativos
      const destinatarios = await listarDestinatariosNotificacaoSuporte();
      if (destinatarios.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            erro: 'Nenhum membro com telefone associado a um grupo ativo de notificação. Informe um número de teste ou associe um usuário com telefone a um grupo.',
          },
          { status: 400 }
        );
      }

      let okCount = 0;
      const erros: string[] = [];
      for (const d of destinatarios) {
        try {
          const r = await enviarTextoEvolution({ config: cfg, numero: d.numero, texto: textoTeste });
          if (r.ok) okCount++;
          else erros.push(`${d.nome}: ${r.erro}`);
        } catch (e) {
          erros.push(`${d.nome}: ${e instanceof Error ? e.message : 'erro'}`);
        }
      }

      if (okCount === 0) {
        return NextResponse.json(
          { ok: false, erro: `Falha no envio: ${erros.join(' | ')}` },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        mensagem:
          erros.length > 0
            ? `Teste enviado para ${okCount} de ${destinatarios.length} destinatário(s). Falhas: ${erros.join(' | ')}`
            : `Teste enviado com sucesso para ${okCount} membro(s) dos grupos ativos!`,
      });
    }

    if (acao === 'criar_usuario') {
      if (auth.user.papel !== 'ADMIN') {
        return NextResponse.json({ ok: false, erro: 'Apenas administradores podem criar usuários.' }, { status: 403 });
      }
      const nome = String(body.nome || '').trim();
      const email = String(body.email || '').toLowerCase().trim();
      const telefone = String(body.telefone || '').trim().slice(0, 30) || null;
      const senha = String(body.senha || '');
      const papel = body.papel === 'SUPORTE' ? 'SUPORTE' : 'ADMIN';
      const gruposIds = normalizarIds(body.grupos_ids);

      if (!nome || !email || senha.length < 6) {
        return NextResponse.json(
          { ok: false, erro: 'Informe nome, e-mail válido e senha com pelo menos 6 caracteres.' },
          { status: 400 }
        );
      }

      const hash = await bcrypt.hash(senha, 10);
      const usuario = await withTransaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO public.portal_usuarios (nome, email, telefone, senha_hash, papel, ativo)
           VALUES ($1, $2, $3, $4, $5, TRUE)
           RETURNING id, nome, email, telefone, papel, ativo, criado_em`,
          [nome, email, telefone, hash, papel]
        );
        const novoId = Number(ins.rows[0].id);
        for (const gid of gruposIds) {
          await client.query(
            `INSERT INTO public.suporte_grupo_usuarios (grupo_id, usuario_id)
             VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [gid, novoId]
          );
        }
        return ins.rows[0];
      });
      return NextResponse.json({ ok: true, usuario }, { status: 201 });
    }

    if (acao === 'editar_usuario') {
      if (auth.user.papel !== 'ADMIN') {
        return NextResponse.json({ ok: false, erro: 'Apenas administradores podem editar usuários.' }, { status: 403 });
      }
      const usuarioId = Number(body.id || 0);
      const nome = String(body.nome || '').trim();
      const email = String(body.email || '').toLowerCase().trim();
      const telefone = String(body.telefone || '').trim().slice(0, 30) || null;
      const papel = body.papel === 'SUPORTE' ? 'SUPORTE' : 'ADMIN';
      const ativo = body.ativo !== undefined ? Boolean(body.ativo) : true;
      const novaSenha = String(body.nova_senha || '');
      const gruposIds = Array.isArray(body.grupos_ids) ? normalizarIds(body.grupos_ids) : null;

      if (!Number.isInteger(usuarioId) || usuarioId <= 0 || !nome || !email) {
        return NextResponse.json({ ok: false, erro: 'Dados do usuário inválidos.' }, { status: 400 });
      }
      if (novaSenha && novaSenha.length < 6) {
        return NextResponse.json(
          { ok: false, erro: 'A nova senha deve ter pelo menos 6 caracteres.' },
          { status: 400 }
        );
      }
      if (usuarioId === auth.user.id && !ativo) {
        return NextResponse.json(
          { ok: false, erro: 'Você não pode desativar sua própria conta.' },
          { status: 400 }
        );
      }

      await withTransaction(async (client) => {
        if (novaSenha) {
          const hash = await bcrypt.hash(novaSenha, 10);
          await client.query(
            `UPDATE public.portal_usuarios
             SET nome = $2, email = $3, telefone = $4, papel = $5, ativo = $6,
                 senha_hash = $7, atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $1`,
            [usuarioId, nome, email, telefone, papel, ativo, hash]
          );
        } else {
          await client.query(
            `UPDATE public.portal_usuarios
             SET nome = $2, email = $3, telefone = $4, papel = $5, ativo = $6,
                 atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $1`,
            [usuarioId, nome, email, telefone, papel, ativo]
          );
        }

        if (gruposIds !== null) {
          await client.query('DELETE FROM public.suporte_grupo_usuarios WHERE usuario_id = $1', [usuarioId]);
          for (const gid of gruposIds) {
            await client.query(
              `INSERT INTO public.suporte_grupo_usuarios (grupo_id, usuario_id)
               VALUES ($1, $2) ON CONFLICT DO NOTHING`,
              [gid, usuarioId]
            );
          }
        }
      });

      return NextResponse.json({ ok: true, mensagem: 'Usuário atualizado com sucesso!' });
    }

    if (acao === 'excluir_usuario') {
      if (auth.user.papel !== 'ADMIN') {
        return NextResponse.json({ ok: false, erro: 'Apenas administradores podem excluir usuários.' }, { status: 403 });
      }
      const usuarioId = Number(body.id || 0);
      if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
        return NextResponse.json({ ok: false, erro: 'ID de usuário inválido.' }, { status: 400 });
      }
      if (usuarioId === auth.user.id) {
        return NextResponse.json({ ok: false, erro: 'Você não pode excluir seu próprio usuário.' }, { status: 400 });
      }
      await query('DELETE FROM public.portal_usuarios WHERE id = $1', [usuarioId]);
      return NextResponse.json({ ok: true, mensagem: 'Usuário removido da equipe.' });
    }

    if (acao === 'criar_grupo') {
      if (auth.user.papel !== 'ADMIN') {
        return NextResponse.json({ ok: false, erro: 'Apenas administradores podem criar grupos.' }, { status: 403 });
      }
      const nome = String(body.nome || '').trim().slice(0, 120);
      const descricao = String(body.descricao || '').trim() || null;
      const notificarSuporte = body.notificar_suporte !== undefined ? Boolean(body.notificar_suporte) : true;
      const membrosIds = normalizarIds(body.membros_ids);

      if (!nome) {
        return NextResponse.json({ ok: false, erro: 'Informe o nome do grupo.' }, { status: 400 });
      }

      const grupo = await withTransaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO public.suporte_grupos (nome, descricao, ativo, notificar_suporte)
           VALUES ($1, $2, TRUE, $3)
           RETURNING *`,
          [nome, descricao, notificarSuporte]
        );
        const gid = Number(ins.rows[0].id);
        for (const uid of membrosIds) {
          await client.query(
            `INSERT INTO public.suporte_grupo_usuarios (grupo_id, usuario_id)
             VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [gid, uid]
          );
        }
        return ins.rows[0];
      });

      return NextResponse.json({ ok: true, grupo, mensagem: 'Grupo criado com sucesso!' }, { status: 201 });
    }

    if (acao === 'editar_grupo') {
      if (auth.user.papel !== 'ADMIN') {
        return NextResponse.json({ ok: false, erro: 'Apenas administradores podem editar grupos.' }, { status: 403 });
      }
      const grupoId = Number(body.id || 0);
      const nome = String(body.nome || '').trim().slice(0, 120);
      const descricao = String(body.descricao || '').trim() || null;
      const ativo = body.ativo !== undefined ? Boolean(body.ativo) : true;
      const notificarSuporte = body.notificar_suporte !== undefined ? Boolean(body.notificar_suporte) : true;
      const membrosIds = Array.isArray(body.membros_ids) ? normalizarIds(body.membros_ids) : null;

      if (!Number.isInteger(grupoId) || grupoId <= 0 || !nome) {
        return NextResponse.json({ ok: false, erro: 'Informe um grupo válido.' }, { status: 400 });
      }

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE public.suporte_grupos
           SET nome = $2, descricao = $3, ativo = $4, notificar_suporte = $5,
               atualizado_em = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [grupoId, nome, descricao, ativo, notificarSuporte]
        );

        if (membrosIds !== null) {
          await client.query('DELETE FROM public.suporte_grupo_usuarios WHERE grupo_id = $1', [grupoId]);
          for (const uid of membrosIds) {
            await client.query(
              `INSERT INTO public.suporte_grupo_usuarios (grupo_id, usuario_id)
               VALUES ($1, $2) ON CONFLICT DO NOTHING`,
              [grupoId, uid]
            );
          }
        }
      });

      return NextResponse.json({ ok: true, mensagem: 'Grupo atualizado com sucesso!' });
    }

    if (acao === 'excluir_grupo') {
      if (auth.user.papel !== 'ADMIN') {
        return NextResponse.json({ ok: false, erro: 'Apenas administradores podem excluir grupos.' }, { status: 403 });
      }
      const grupoId = Number(body.id || 0);
      if (!Number.isInteger(grupoId) || grupoId <= 0) {
        return NextResponse.json({ ok: false, erro: 'ID de grupo inválido.' }, { status: 400 });
      }
      await query('DELETE FROM public.suporte_grupos WHERE id = $1', [grupoId]);
      return NextResponse.json({ ok: true, mensagem: 'Grupo excluído com sucesso!' });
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

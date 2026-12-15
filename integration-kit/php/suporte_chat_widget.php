<?php
/**
 * suporte_chat_widget.php
 * Widget flutuante de Chat de Suporte conectado ao Portal Manager via endpoint_suporte_manager.php.
 * Inclua antes do </body> no seu sistema (ex: <?php include 'components/suporte_chat_widget.php'; ?>).
 */
?>
<style>
  #pm-chat-fab {
    position: fixed; right: 22px; bottom: 22px; z-index: 9998;
    width: 56px; height: 56px; border-radius: 9999px; border: none;
    background: #4f46e5; color: #fff; cursor: pointer;
    box-shadow: 0 10px 25px rgba(79, 70, 229, 0.35);
    display: flex; align-items: center; justify-content: center;
    font-size: 22px; transition: transform .15s ease, background .15s ease;
  }
  #pm-chat-fab:hover { transform: scale(1.06); background: #4338ca; }
  #pm-chat-badge {
    position: absolute; top: -4px; right: -4px;
    min-width: 20px; height: 20px; padding: 0 6px; border-radius: 9999px;
    background: #e11d48; color: #fff; font-size: 11px; font-weight: 700;
    display: none; align-items: center; justify-content: center;
  }
  #pm-chat-box {
    position: fixed; right: 22px; bottom: 88px; z-index: 9999;
    width: 370px; max-width: calc(100vw - 24px); height: 520px; max-height: calc(100vh - 110px);
    background: #fff; border: 1px solid #e2e8f0; border-radius: 16px;
    box-shadow: 0 20px 45px rgba(15, 23, 42, 0.22);
    display: none; flex-direction: column; overflow: hidden;
    font-family: system-ui, -apple-system, sans-serif;
  }
  .pm-chat-header {
    background: #1e1b4b; color: #fff; padding: 14px 16px;
    display: flex; align-items: center; justify-content: space-between;
  }
  .pm-chat-header h4 { margin: 0; font-size: 14px; font-weight: 700; color: #fff; }
  .pm-chat-header small { font-size: 11px; color: #c7d2fe; display: block; }
  .pm-chat-btn-icon {
    background: transparent; border: none; color: #cbd5e1; cursor: pointer;
    font-size: 16px; padding: 4px 6px; border-radius: 6px;
  }
  .pm-chat-btn-icon:hover { background: rgba(255,255,255,.12); color: #fff; }
  .pm-chat-body { flex: 1; overflow-y: auto; padding: 12px; background: #f8fafc; }
  .pm-chat-conv-item {
    background: #fff; border: 1px solid #e2e8f0; border-radius: 10px;
    padding: 10px 12px; margin-bottom: 8px; cursor: pointer; text-align: left; width: 100%;
  }
  .pm-chat-conv-item:hover { border-color: #6366f1; }
  .pm-msg-row { display: flex; margin-bottom: 10px; }
  .pm-msg-row.me { justify-content: flex-end; }
  .pm-msg-row.sys { justify-content: center; }
  .pm-msg-bubble {
    max-width: 82%; padding: 8px 12px; border-radius: 14px; font-size: 13px; line-height: 1.4;
    word-break: break-word; white-space: pre-wrap;
  }
  .pm-msg-row.me .pm-msg-bubble { background: #4f46e5; color: #fff; border-bottom-right-radius: 4px; }
  .pm-msg-row.other .pm-msg-bubble { background: #fff; color: #1e293b; border: 1px solid #e2e8f0; border-bottom-left-radius: 4px; }
  .pm-msg-row.sys .pm-msg-bubble { background: #e2e8f0; color: #475569; font-size: 11px; border-radius: 999px; padding: 4px 10px; }
  .pm-chat-footer {
    border-top: 1px solid #e2e8f0; padding: 10px; background: #fff; display: flex; gap: 6px; align-items: center;
  }
  .pm-chat-input {
    flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; font-size: 13px; outline: none;
  }
  .pm-chat-input:focus { border-color: #4f46e5; }
  .pm-chat-send {
    background: #4f46e5; color: #fff; border: none; border-radius: 8px;
    padding: 8px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
  }
  .pm-chat-send:hover { background: #4338ca; }
</style>

<button id="pm-chat-fab" type="button" title="Suporte Online">
  💬
  <span id="pm-chat-badge">0</span>
</button>

<div id="pm-chat-box">
  <div class="pm-chat-header">
    <div>
      <h4 id="pm-chat-title">Suporte Online</h4>
      <small id="pm-chat-subtitle">Fale direto com nossa equipe</small>
    </div>
    <div style="display:flex;gap:4px;">
      <button id="pm-chat-back" type="button" class="pm-chat-btn-icon" style="display:none;" title="Voltar">←</button>
      <button id="pm-chat-close" type="button" class="pm-chat-btn-icon" title="Fechar">✕</button>
    </div>
  </div>

  <!-- Tela Lista de Conversas -->
  <div id="pm-view-list" class="pm-chat-body">
    <button id="pm-btn-nova" type="button" class="pm-chat-send" style="width:100%;margin-bottom:10px;">
      + Novo Atendimento
    </button>
    <div id="pm-conv-list" style="font-size:12px;color:#64748b;">Carregando conversas...</div>
  </div>

  <!-- Tela Nova Conversa -->
  <form id="pm-view-new" class="pm-chat-body" style="display:none;">
    <div style="margin-bottom:10px;">
      <label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">Assunto</label>
      <input id="pm-new-assunto" type="text" class="pm-chat-input" style="width:100%;" placeholder="Ex: Dúvida no PDV / Pagamento" required>
    </div>
    <div style="margin-bottom:10px;">
      <label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">Mensagem</label>
      <textarea id="pm-new-msg" rows="4" class="pm-chat-input" style="width:100%;" placeholder="Descreva como podemos ajudar..." required></textarea>
    </div>
    <button type="submit" class="pm-chat-send" style="width:100%;">Iniciar Chat</button>
  </form>

  <!-- Tela Mensagens -->
  <div id="pm-view-chat" style="display:none;flex:1;flex-direction:column;min-height:0;">
    <div id="pm-messages" class="pm-chat-body"></div>
    <form id="pm-chat-form" class="pm-chat-footer">
      <input id="pm-file" type="file" accept="image/*,.pdf" style="display:none;">
      <button id="pm-file-btn" type="button" class="pm-chat-btn-icon" style="color:#475569;" title="Anexar print/PDF">📎</button>
      <input id="pm-msg-input" type="text" class="pm-chat-input" placeholder="Digite sua mensagem...">
      <button type="submit" class="pm-chat-send">Enviar</button>
    </form>
  </div>
</div>

<script>
(function () {
  const ENDPOINT = 'endpoint_suporte_manager.php';
  const fab = document.getElementById('pm-chat-fab');
  const badge = document.getElementById('pm-chat-badge');
  const box = document.getElementById('pm-chat-box');
  const btnClose = document.getElementById('pm-chat-close');
  const btnBack = document.getElementById('pm-chat-back');
  const titleEl = document.getElementById('pm-chat-title');
  const subtitleEl = document.getElementById('pm-chat-subtitle');

  const viewList = document.getElementById('pm-view-list');
  const viewNew = document.getElementById('pm-view-new');
  const viewChat = document.getElementById('pm-view-chat');
  const convListEl = document.getElementById('pm-conv-list');
  const messagesEl = document.getElementById('pm-messages');
  const msgInput = document.getElementById('pm-msg-input');
  const fileInput = document.getElementById('pm-file');

  let open = false;
  let activeConvId = null;
  let pollTimer = null;

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function showView(name) {
    viewList.style.display = name === 'list' ? 'block' : 'none';
    viewNew.style.display = name === 'new' ? 'block' : 'none';
    viewChat.style.display = name === 'chat' ? 'flex' : 'none';
    btnBack.style.display = name === 'list' ? 'none' : 'inline-block';
    if (name === 'list') {
      activeConvId = null;
      titleEl.textContent = 'Suporte Online';
      subtitleEl.textContent = 'Fale direto com nossa equipe';
    }
  }

  async function fetchConversas() {
    try {
      const r = await fetch(ENDPOINT + '?acao=listar_conversas', { cache: 'no-store' });
      const data = await r.json();
      if (!data.ok) {
        if (open) convListEl.innerHTML = '<p style="color:#e11d48;">' + esc(data.erro || 'Suporte indisponível.') + '</p>';
        return;
      }
      const unread = Number(data.total_nao_lidas || 0);
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.style.display = unread > 0 ? 'flex' : 'none';

      if (!open || activeConvId) return;
      const list = data.conversas || [];
      if (list.length === 0) {
        convListEl.innerHTML = '<p style="text-align:center;margin-top:20px;">Você ainda não abriu nenhum atendimento.</p>';
        return;
      }
      convListEl.innerHTML = list.map((c) => {
        const unreadTag = c.nao_lidas_cliente > 0
          ? '<span style="background:#e11d48;color:#fff;border-radius:999px;padding:1px 6px;font-size:10px;font-weight:700;">' + c.nao_lidas_cliente + '</span>'
          : '<span style="font-size:10px;color:#64748b;">' + esc(c.status) + '</span>';
        return '<button type="button" class="pm-chat-conv-item" data-id="' + c.id + '" data-assunto="' + esc(c.assunto) + '">'
          + '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">'
          + '<strong style="font-size:13px;color:#0f172a;">' + esc(c.assunto) + '</strong>' + unreadTag + '</div>'
          + '<div style="font-size:12px;color:#64748b;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
          + esc(c.ultima_mensagem_preview || '') + '</div></button>';
      }).join('');

      convListEl.querySelectorAll('.pm-chat-conv-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeConvId = Number(btn.getAttribute('data-id'));
          titleEl.textContent = btn.getAttribute('data-assunto') || 'Atendimento';
          subtitleEl.textContent = 'Conversa #' + activeConvId;
          showView('chat');
          fetchMensagens(true);
        });
      });
    } catch (e) {
      // silencioso em background
    }
  }

  async function fetchMensagens(scrollBottom) {
    if (!activeConvId) return;
    const r = await fetch(ENDPOINT + '?acao=listar_mensagens&conversa_id=' + activeConvId, { cache: 'no-store' });
    const data = await r.json();
    if (!data.ok) return;
    const msgs = data.mensagens || [];
    messagesEl.innerHTML = msgs.map((m) => {
      const cls = m.remetente_tipo === 'SISTEMA' ? 'sys' : (m.remetente_tipo === 'CLIENTE' ? 'me' : 'other');
      let anexoHtml = '';
      if (m.anexo_url_completa || m.anexo_url) {
        const url = m.anexo_url_completa || m.anexo_url;
        if (/\.(png|jpe?g|webp|gif)$/i.test(url)) {
          anexoHtml = '<div style="margin-top:6px;"><a href="' + esc(url) + '" target="_blank"><img src="' + esc(url) + '" style="max-width:100%;max-height:180px;border-radius:8px;"></a></div>';
        } else {
          anexoHtml = '<div style="margin-top:6px;"><a href="' + esc(url) + '" target="_blank" style="color:inherit;text-decoration:underline;">📎 ' + esc(m.anexo_nome || 'Anexo') + '</a></div>';
        }
      }
      const autor = cls === 'other' ? '<div style="font-size:10px;font-weight:700;color:#64748b;margin-bottom:2px;">' + esc(m.remetente_nome) + '</div>' : '';
      return '<div class="pm-msg-row ' + cls + '"><div class="pm-msg-bubble">' + autor + esc(m.conteudo) + anexoHtml + '</div></div>';
    }).join('');
    if (scrollBottom) {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  }

  fab.addEventListener('click', () => {
    open = !open;
    box.style.display = open ? 'flex' : 'none';
    if (open) {
      if (!activeConvId) {
        showView('list');
        fetchConversas();
      } else {
        fetchMensagens(true);
      }
    }
  });

  btnClose.addEventListener('click', () => {
    open = false;
    box.style.display = 'none';
  });

  btnBack.addEventListener('click', () => {
    showView('list');
    fetchConversas();
  });

  document.getElementById('pm-btn-nova').addEventListener('click', () => {
    titleEl.textContent = 'Novo Atendimento';
    subtitleEl.textContent = 'Descreva sua solicitação';
    showView('new');
  });

  viewNew.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('acao', 'criar_conversa');
    fd.append('assunto', document.getElementById('pm-new-assunto').value.trim());
    fd.append('mensagem', document.getElementById('pm-new-msg').value.trim());
    const r = await fetch(ENDPOINT, { method: 'POST', body: fd });
    const data = await r.json();
    if (data.ok && data.conversa) {
      document.getElementById('pm-new-assunto').value = '';
      document.getElementById('pm-new-msg').value = '';
      activeConvId = data.conversa.id;
      titleEl.textContent = data.conversa.assunto;
      subtitleEl.textContent = 'Conversa #' + activeConvId;
      showView('chat');
      fetchMensagens(true);
    }
  });

  document.getElementById('pm-file-btn').addEventListener('click', () => fileInput.click());

  document.getElementById('pm-chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeConvId) return;
    const text = msgInput.value.trim();
    const file = fileInput.files[0];
    if (!text && !file) return;

    const fd = new FormData();
    fd.append('acao', 'enviar_mensagem');
    fd.append('conversa_id', String(activeConvId));
    fd.append('conteudo', text);
    if (file) fd.append('anexo', file);

    msgInput.value = '';
    fileInput.value = '';
    await fetch(ENDPOINT, { method: 'POST', body: fd });
    await fetchMensagens(true);
  });

  fetchConversas();
  pollTimer = setInterval(() => {
    if (open && activeConvId) {
      fetchMensagens(false);
    } else {
      fetchConversas();
    }
  }, 4500);
})();
</script>

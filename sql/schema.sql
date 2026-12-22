-- ============================================================================
-- Portal Manager — Schema PostgreSQL
-- Seguro para execução repetida (idempotente com IF NOT EXISTS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.portal_usuarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    telefone VARCHAR(30),
    senha_hash VARCHAR(255) NOT NULL,
    papel VARCHAR(20) NOT NULL DEFAULT 'ADMIN',
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_login_em TIMESTAMP WITHOUT TIME ZONE,
    criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.portal_usuarios ADD COLUMN IF NOT EXISTS telefone VARCHAR(30);

CREATE TABLE IF NOT EXISTS public.suporte_grupos (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(120) NOT NULL UNIQUE,
    descricao TEXT,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    notificar_suporte BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.suporte_grupo_usuarios (
    grupo_id INT NOT NULL REFERENCES public.suporte_grupos(id) ON DELETE CASCADE,
    usuario_id INT NOT NULL REFERENCES public.portal_usuarios(id) ON DELETE CASCADE,
    criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (grupo_id, usuario_id)
);

CREATE TABLE IF NOT EXISTS public.evolution_config (
    id SERIAL PRIMARY KEY,
    api_url VARCHAR(255) NOT NULL DEFAULT '',
    instancia VARCHAR(120) NOT NULL DEFAULT '',
    api_key VARCHAR(255) NOT NULL DEFAULT '',
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ignorar_ssl BOOLEAN NOT NULL DEFAULT TRUE,
    atualizado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.sistemas (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    cliente_nome VARCHAR(150) NOT NULL,
    cnpj_cpf VARCHAR(25),
    email_contato VARCHAR(150),
    whatsapp VARCHAR(30),
    tipo_sistema VARCHAR(60) NOT NULL DEFAULT 'AtendeAí',
    url_sistema VARCHAR(255),
    api_key VARCHAR(96) NOT NULL UNIQUE,
    plano_nome VARCHAR(100) NOT NULL DEFAULT 'Plano Mensal AtendeAí',
    valor_mensal NUMERIC(10, 2) NOT NULL DEFAULT 99.90,
    dia_vencimento INT NOT NULL DEFAULT 10,
    proximo_vencimento DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days'),
    dias_tolerancia INT NOT NULL DEFAULT 5,
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVA',
    observacoes TEXT,
    pasta_nome VARCHAR(80),
    db_nome VARCHAR(80),
    git_repo VARCHAR(255),
    nginx_dominio VARCHAR(160),
    ultimo_ping_em TIMESTAMP WITHOUT TIME ZONE,
    criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.sistemas ADD COLUMN IF NOT EXISTS pasta_nome VARCHAR(80);
ALTER TABLE public.sistemas ADD COLUMN IF NOT EXISTS db_nome VARCHAR(80);
ALTER TABLE public.sistemas ADD COLUMN IF NOT EXISTS git_repo VARCHAR(255);
ALTER TABLE public.sistemas ADD COLUMN IF NOT EXISTS nginx_dominio VARCHAR(160);

CREATE INDEX IF NOT EXISTS idx_sistemas_status ON public.sistemas (status);
CREATE INDEX IF NOT EXISTS idx_sistemas_proximo_vencimento ON public.sistemas (proximo_vencimento);

CREATE TABLE IF NOT EXISTS public.pagamentos (
    id SERIAL PRIMARY KEY,
    sistema_id INT NOT NULL REFERENCES public.sistemas(id) ON DELETE CASCADE,
    txid VARCHAR(64) UNIQUE,
    loc_id VARCHAR(64),
    e2eid VARCHAR(64),
    referencia VARCHAR(40) NOT NULL,
    valor NUMERIC(10, 2) NOT NULL,
    metodo VARCHAR(20) NOT NULL DEFAULT 'PIX_EFI',
    status VARCHAR(30) NOT NULL DEFAULT 'PENDENTE',
    ambiente VARCHAR(20) NOT NULL DEFAULT 'homologacao',
    pix_copia_cola TEXT,
    qrcode_base64 TEXT,
    link_visualizacao TEXT,
    expira_em TIMESTAMP WITHOUT TIME ZONE,
    pago_em TIMESTAMP WITHOUT TIME ZONE,
    observacoes TEXT,
    payload_retorno JSONB,
    criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pagamentos_sistema ON public.pagamentos (sistema_id);
CREATE INDEX IF NOT EXISTS idx_pagamentos_status ON public.pagamentos (status);
CREATE INDEX IF NOT EXISTS idx_pagamentos_criado_em ON public.pagamentos (criado_em DESC);

CREATE TABLE IF NOT EXISTS public.suporte_conversas (
    id SERIAL PRIMARY KEY,
    sistema_id INT NOT NULL REFERENCES public.sistemas(id) ON DELETE CASCADE,
    assunto VARCHAR(160) NOT NULL DEFAULT 'Atendimento Geral',
    usuario_externo_id VARCHAR(80),
    usuario_externo_nome VARCHAR(120) NOT NULL DEFAULT 'Cliente',
    usuario_externo_email VARCHAR(150),
    status VARCHAR(25) NOT NULL DEFAULT 'ABERTO',
    prioridade VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
    nao_lidas_admin INT NOT NULL DEFAULT 0,
    nao_lidas_cliente INT NOT NULL DEFAULT 0,
    ultima_mensagem_preview TEXT,
    ultima_mensagem_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    fechado_em TIMESTAMP WITHOUT TIME ZONE
);

ALTER TABLE public.suporte_conversas ADD COLUMN IF NOT EXISTS usuario_externo_id VARCHAR(80);

CREATE INDEX IF NOT EXISTS idx_suporte_conversas_sistema ON public.suporte_conversas (sistema_id);
CREATE INDEX IF NOT EXISTS idx_suporte_conversas_status ON public.suporte_conversas (status);
CREATE INDEX IF NOT EXISTS idx_suporte_conversas_ultima ON public.suporte_conversas (ultima_mensagem_em DESC);

CREATE TABLE IF NOT EXISTS public.suporte_mensagens (
    id SERIAL PRIMARY KEY,
    conversa_id INT NOT NULL REFERENCES public.suporte_conversas(id) ON DELETE CASCADE,
    remetente_tipo VARCHAR(20) NOT NULL,
    remetente_nome VARCHAR(120) NOT NULL,
    admin_id INT REFERENCES public.portal_usuarios(id) ON DELETE SET NULL,
    conteudo TEXT NOT NULL DEFAULT '',
    anexo_url TEXT,
    anexo_nome VARCHAR(255),
    lida_em TIMESTAMP WITHOUT TIME ZONE,
    criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_suporte_mensagens_conversa ON public.suporte_mensagens (conversa_id, id ASC);

CREATE TABLE IF NOT EXISTS public.sistema_logs (
    id SERIAL PRIMARY KEY,
    sistema_id INT REFERENCES public.sistemas(id) ON DELETE CASCADE,
    admin_id INT REFERENCES public.portal_usuarios(id) ON DELETE SET NULL,
    acao VARCHAR(60) NOT NULL,
    detalhes JSONB,
    criado_em TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sistema_logs_sistema ON public.sistema_logs (sistema_id, criado_em DESC);

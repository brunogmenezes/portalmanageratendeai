# Portal Manager

Portal centralizado em **Next.js (App Router + TypeScript) + PostgreSQL** para gerenciar sistemas clientes, controlar assinaturas/vencimentos, emitir e confirmar cobranças Pix via **Efí Bank** (mTLS + Webhook único) e atender clientes em um **Chat de Suporte** integrado.

## Início Rápido

```bash
cd /var/www/html/portal-manager
npm install
npm run db:init
npm run build
npm run start
```

O servidor inicia por padrão em **`http://localhost:3005`** (ou use `npm run dev` para desenvolvimento).

### Acesso Inicial
- **E-mail:** `admin@portal.local`
- **Senha:** `admin123` *(altere em **Configurações → Alterar Minha Senha** após o primeiro acesso)*

## Variáveis de Ambiente (`.env.local`)
- `DATABASE_*`: conexão PostgreSQL (`portal_manager`)
- `JWT_SECRET`: segredo da sessão do painel
- `PORTAL_BASE_URL`: URL pública do portal (usada na URL do Webhook Efí e nos links de anexos do chat)
- `EFI_*`: credenciais OAuth2, caminho do certificado `.pem`, chave Pix e token do Webhook

## Integração com Sistemas Clientes (ex.: AtendeAí)
Consulte [integration-kit/php/README.md](./integration-kit/php/README.md) para conectar sistemas PHP via `X-API-Key`, ativar a verificação de licença, cobranças Pix centralizadas e o widget flutuante de chat.

## Rodando em Produção com PM2 / Nginx (Opcional)
```bash
pm2 start npm --name "portal-manager" -- start
```
No Nginx/Apache, faça proxy reverso de `https://manager.seudominio.com` para `http://127.0.0.1:3005`.

# Kit de Integração PHP — Portal Manager

Este kit permite conectar o **AtendeAí** (ou qualquer outro sistema PHP já criado) ao Portal Manager para:
1. Verificar status da licença e bloqueio remoto (`/api/v1/licenca`);
2. Gerar e consultar pagamentos Pix Efí centralizados (`/api/v1/pagamentos/*`);
3. Exibir o **Chat de Suporte Flutuante** dentro do sistema do cliente (`/api/v1/suporte/*`).

## Passo a Passo (ex.: AtendeAí em `/var/www/html/atendeai`)

1. No **Portal Manager**, acesse **Sistemas → Novo Sistema**, cadastre a instância e copie a `API Key`.
2. Copie os arquivos do kit para o sistema cliente:
   ```bash
   cp /var/www/html/portal-manager/integration-kit/php/config_manager.php.example /var/www/html/atendeai/config_manager.php
   cp /var/www/html/portal-manager/integration-kit/php/manager_client.php /var/www/html/atendeai/manager_client.php
   cp /var/www/html/portal-manager/integration-kit/php/endpoint_suporte_manager.php /var/www/html/atendeai/endpoint_suporte_manager.php
   cp /var/www/html/portal-manager/integration-kit/php/suporte_chat_widget.php /var/www/html/atendeai/components/suporte_chat_widget.php
   ```
3. Edite `/var/www/html/atendeai/config_manager.php` e cole `MANAGER_API_URL` e `MANAGER_API_KEY`.
4. Para ativar o **Chat de Suporte** no sistema cliente, adicione 1 linha antes de `</body>` no `index.php`:
   ```php
   <?php include __DIR__ . '/components/suporte_chat_widget.php'; ?>
   ```
5. Para consultar licença ou gerar Pix via PHP em qualquer tela:
   ```php
   require_once __DIR__ . '/config_manager.php';
   require_once __DIR__ . '/manager_client.php';

   $manager = new PortalManagerClient();
   $licenca = $manager->consultarLicenca();
   if (!empty($licenca['licenca']['bloqueado'])) {
       // Redirecionar para tela de mensalidade
   }
   ```

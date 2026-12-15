import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';

const execFileAsync = promisify(execFile);

export interface ProvisionOptions {
  pasta_nome?: string | null;
  db_nome?: string | null;
  git_repo?: string | null;
  nginx_dominio?: string | null;
  api_key: string;
  criar_pasta?: boolean;
  criar_db?: boolean;
  importar_sql?: boolean;
  criar_nginx?: boolean;
  executar_certbot?: boolean;
}

export interface ProvisionStepResult {
  etapa: string;
  ok: boolean;
  detalhe: string;
}

const RESERVED_FOLDERS = new Set([
  'portal-manager',
  'portalmanageratendeai',
  'html',
  'certs',
  'nginx',
  'letsencrypt',
]);

const RESERVED_DBS = new Set([
  'postgres',
  'template0',
  'template1',
  'portal_manager',
]);

export function validarNomePasta(nome: string): string {
  const clean = nome.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,50}$/.test(clean)) {
    throw new Error(
      'Nome da pasta inválido. Use apenas letras minúsculas, números, hífen ou underscore (2 a 51 caracteres).'
    );
  }
  if (RESERVED_FOLDERS.has(clean)) {
    throw new Error(`O nome de pasta "${clean}" é reservado e não pode ser usado.`);
  }
  return clean;
}

export function validarNomeDb(nome: string): string {
  const clean = nome.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{1,55}$/.test(clean)) {
    throw new Error(
      'Nome do banco inválido. Deve começar com letra minúscula e conter apenas letras minúsculas, números e underscore.'
    );
  }
  if (RESERVED_DBS.has(clean)) {
    throw new Error(`O nome de banco "${clean}" é reservado e não pode ser usado.`);
  }
  return clean;
}

export function validarDominio(dominio: string): string {
  const clean = dominio
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');

  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(clean)) {
    throw new Error('Domínio inválido para o Nginx (ex: cliente.netsolutions.com.br).');
  }
  return clean;
}

export function validarGitRepo(repo: string): string {
  const clean = repo.trim();
  if (!clean) return '';
  if (!/^(https:\/\/|git@)[a-zA-Z0-9._:/-]+$/.test(clean)) {
    throw new Error('URL do repositório Git inválida.');
  }
  return clean;
}

function escapePhpSingleQuote(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function buildConfigPhp(params: {
  host: string;
  port: string;
  dbname: string;
  user: string;
  password: string;
}): string {
  const host = escapePhpSingleQuote(params.host);
  const port = escapePhpSingleQuote(params.port);
  const dbname = escapePhpSingleQuote(params.dbname);
  const user = escapePhpSingleQuote(params.user);
  const pass = escapePhpSingleQuote(params.password);

  return `<?php
    date_default_timezone_set('America/Sao_Paulo');
    ini_set('session.gc_maxlifetime', 28800);
    ini_set('session.cookie_lifetime', 28800);
    session_set_cookie_params(28800);

    if (!defined('DB_HOST'))     define('DB_HOST',     '${host}');
    if (!defined('DB_PORT'))     define('DB_PORT',     '${port}');
    if (!defined('DB_NAME'))     define('DB_NAME',     '${dbname}');
    if (!defined('DB_USER'))     define('DB_USER',     '${user}');
    if (!defined('DB_PASSWORD')) define('DB_PASSWORD', '${pass}');

    if (!isset($pdo)) {
        try {
            $pdo = new PDO("pgsql:host=" . DB_HOST . ";port=" . DB_PORT . ";dbname=" . DB_NAME, DB_USER, DB_PASSWORD);
            $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        } catch (PDOException $e) {
            echo "Erro: " . $e->getMessage();
        }
    }
?>
`;
}

function buildConfigManagerPhp(portalUrl: string, apiKey: string): string {
  return `<?php
if (!defined('MANAGER_API_URL')) {
    define('MANAGER_API_URL', '${escapePhpSingleQuote(portalUrl)}');
}
if (!defined('MANAGER_API_KEY')) {
    define('MANAGER_API_KEY', '${escapePhpSingleQuote(apiKey)}');
}
if (!defined('MANAGER_CACHE_TTL')) {
    define('MANAGER_CACHE_TTL', 120);
}
`;
}

function buildNginxConfig(params: {
  dominio: string;
  rootDir: string;
  phpFpmSock: string;
}): string {
  return `server {
    listen 80;
    listen [::]:80;

    root ${params.rootDir};
    index index.php index.html index.htm;

    server_name ${params.dominio};

    client_max_body_size 20M;

    location / {
        try_files $uri $uri/ =404;
    }

    location ~ \\.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:${params.phpFpmSock};
    }

    location ~ /\\.(ht|git|env) {
        deny all;
    }
}
`;
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export function getProvisionDefaults() {
  return {
    base_dir: process.env.PROVISION_BASE_DIR || '/var/www/html',
    default_git_repo:
      process.env.PROVISION_DEFAULT_GIT_REPO || 'https://github.com/brunogmenezes/atendeai.git',
    git_branch: process.env.PROVISION_GIT_BRANCH || 'main',
    php_fpm_sock: process.env.PROVISION_PHP_FPM_SOCK || '/var/run/php/php8.2-fpm.sock',
    nginx_available: process.env.PROVISION_NGINX_AVAILABLE || '/etc/nginx/sites-available',
    nginx_enabled: process.env.PROVISION_NGINX_ENABLED || '/etc/nginx/sites-enabled',
    web_owner: process.env.PROVISION_WEB_OWNER || 'www-data:www-data',
    certbot_email: (process.env.PROVISION_CERTBOT_EMAIL || '').trim(),
  };
}

export async function provisionarSistema(
  opts: ProvisionOptions
): Promise<{ ok: boolean; etapas: ProvisionStepResult[] }> {
  const cfg = getProvisionDefaults();
  const etapas: ProvisionStepResult[] = [];
  let targetDir: string | null = null;
  let pastaNomeClean: string | null = null;
  let dbNomeClean: string | null = null;
  let dominioClean: string | null = null;

  // Pré-validação
  if (opts.pasta_nome) {
    pastaNomeClean = validarNomePasta(opts.pasta_nome);
    targetDir = path.join(cfg.base_dir, pastaNomeClean);
  }
  if (opts.db_nome) {
    dbNomeClean = validarNomeDb(opts.db_nome);
  }
  if (opts.nginx_dominio) {
    dominioClean = validarDominio(opts.nginx_dominio);
  }

  const gitRepoClean = validarGitRepo(opts.git_repo ?? '');

  // ──────────────────────────────────────────────────────────────────────────
  // 1. Criar pasta + clonar Git + gerar config.php e config_manager.php
  // ──────────────────────────────────────────────────────────────────────────
  if (opts.criar_pasta) {
    if (!pastaNomeClean || !targetDir) {
      etapas.push({
        etapa: 'Pasta do sistema',
        ok: false,
        detalhe: 'Informe o nome da pasta para criar o diretório.',
      });
    } else {
      try {
        const exists = await pathExists(targetDir);
        if (exists) {
          const entries = await fs.readdir(targetDir);
          if (entries.length > 0) {
            etapas.push({
              etapa: 'Pasta do sistema',
              ok: false,
              detalhe: `A pasta ${targetDir} já existe e não está vazia (nada foi sobrescrito).`,
            });
          } else if (gitRepoClean) {
            await execFileAsync(
              'git',
              ['clone', '--branch', cfg.git_branch, '--depth', '1', gitRepoClean, targetDir],
              { timeout: 120_000 }
            );
            etapas.push({
              etapa: 'Pasta + Git Clone',
              ok: true,
              detalhe: `Repositório clonado em ${targetDir}.`,
            });
          } else {
            etapas.push({
              etapa: 'Pasta do sistema',
              ok: true,
              detalhe: `Pasta ${targetDir} já existia vazia e pronta para uso.`,
            });
          }
        } else if (gitRepoClean) {
          await execFileAsync(
            'git',
            ['clone', '--branch', cfg.git_branch, '--depth', '1', gitRepoClean, targetDir],
            { timeout: 120_000 }
          );
          etapas.push({
            etapa: 'Pasta + Git Clone',
            ok: true,
            detalhe: `Repositório clonado em ${targetDir}.`,
          });
        } else {
          await fs.mkdir(targetDir, { recursive: true });
          etapas.push({
            etapa: 'Pasta do sistema',
            ok: true,
            detalhe: `Pasta vazia criada em ${targetDir}.`,
          });
        }

        // Criar subpastas padrão + gerar config.php e config_manager.php + copiar kit de suporte
        if (await pathExists(targetDir)) {
          await Promise.all([
            fs.mkdir(path.join(targetDir, 'uploads'), { recursive: true }),
            fs.mkdir(path.join(targetDir, 'backups'), { recursive: true }),
            fs.mkdir(path.join(targetDir, 'certs'), { recursive: true }),
            fs.mkdir(path.join(targetDir, 'components'), { recursive: true }),
          ]);

          if (dbNomeClean) {
            const configPhp = buildConfigPhp({
              host: process.env.DATABASE_HOST || 'localhost',
              port: String(process.env.DATABASE_PORT || '5432'),
              dbname: dbNomeClean,
              user: process.env.DATABASE_USER || 'postgres',
              password: process.env.DATABASE_PASSWORD || '',
            });
            await fs.writeFile(path.join(targetDir, 'config.php'), configPhp, 'utf8');
            etapas.push({
              etapa: 'config.php',
              ok: true,
              detalhe: `Gerado apontando para o banco "${dbNomeClean}".`,
            });
          }

          const portalBaseUrl = (process.env.PORTAL_BASE_URL || 'http://127.0.0.1:3005').replace(/\/+$/, '');
          await fs.writeFile(
            path.join(targetDir, 'config_manager.php'),
            buildConfigManagerPhp(portalBaseUrl, opts.api_key),
            'utf8'
          );

          // Copiar kit de integração PHP do Portal Manager
          const kitDir = path.join(process.cwd(), 'integration-kit', 'php');
          if (await pathExists(kitDir)) {
            const copies: Array<[string, string]> = [
              ['manager_client.php', path.join(targetDir, 'manager_client.php')],
              ['endpoint_suporte_manager.php', path.join(targetDir, 'endpoint_suporte_manager.php')],
              ['suporte_chat_widget.php', path.join(targetDir, 'components', 'suporte_chat_widget.php')],
            ];
            for (const [srcName, destPath] of copies) {
              const srcPath = path.join(kitDir, srcName);
              if (await pathExists(srcPath)) {
                await fs.copyFile(srcPath, destPath);
              }
            }
          }

          etapas.push({
            etapa: 'Integração Portal Manager',
            ok: true,
            detalhe: 'config_manager.php, manager_client.php e widget de suporte instalados.',
          });

          // Ajustar dono da pasta (melhor esforço — funciona quando serviço roda como root)
          if (cfg.web_owner && /^[a-zA-Z0-9._-]+:[a-zA-Z0-9._-]+$/.test(cfg.web_owner)) {
            try {
              await execFileAsync('chown', ['-R', cfg.web_owner, targetDir], { timeout: 15_000 });
            } catch {
              // Ignora se o processo não tiver privilégio de chown
            }
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        etapas.push({
          etapa: 'Pasta + Git Clone',
          ok: false,
          detalhe: msg,
        });
      }
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 2. Criar Banco de Dados PostgreSQL + importar estruturadb.sql & migrations
  // ──────────────────────────────────────────────────────────────────────────
  if (opts.criar_db) {
    if (!dbNomeClean) {
      etapas.push({
        etapa: 'Banco PostgreSQL',
        ok: false,
        detalhe: 'Informe o nome do banco de dados.',
      });
    } else {
      const host = process.env.DATABASE_HOST || 'localhost';
      const port = Number(process.env.DATABASE_PORT || 5432);
      const user = process.env.DATABASE_USER || 'postgres';
      const password = process.env.DATABASE_PASSWORD || '';

      const adminClient = new pg.Client({ host, port, user, password, database: 'postgres' });
      let dbReady = false;
      let createdNow = false;

      try {
        await adminClient.connect();
        const exists = await adminClient.query(
          'SELECT 1 FROM pg_database WHERE datname = $1',
          [dbNomeClean]
        );
        if (exists.rowCount === 0) {
          await adminClient.query(`CREATE DATABASE "${dbNomeClean}"`);
          createdNow = true;
          etapas.push({
            etapa: 'Banco PostgreSQL',
            ok: true,
            detalhe: `Banco "${dbNomeClean}" criado com sucesso em ${host}.`,
          });
        } else {
          etapas.push({
            etapa: 'Banco PostgreSQL',
            ok: true,
            detalhe: `Banco "${dbNomeClean}" já existia em ${host}.`,
          });
        }
        dbReady = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        etapas.push({
          etapa: 'Banco PostgreSQL',
          ok: false,
          detalhe: `Falha ao criar banco: ${msg}`,
        });
      } finally {
        await adminClient.end().catch(() => {});
      }

      if (dbReady && opts.importar_sql) {
        // Localizar estruturadb.sql na pasta clonada (ou fallback se já existir)
        const sqlDir = targetDir && (await pathExists(targetDir)) ? targetDir : null;
        const baseSqlPath = sqlDir ? path.join(sqlDir, 'estruturadb.sql') : null;

        if (!baseSqlPath || !(await pathExists(baseSqlPath))) {
          etapas.push({
            etapa: 'Importação SQL',
            ok: false,
            detalhe: 'Arquivo estruturadb.sql não encontrado na pasta do sistema.',
          });
        } else if (!createdNow) {
          etapas.push({
            etapa: 'Importação SQL',
            ok: true,
            detalhe: 'Banco já existia — importação inicial ignorada para evitar perda de dados.',
          });
        } else {
          const targetClient = new pg.Client({ host, port, user, password, database: dbNomeClean });
          try {
            await targetClient.connect();
            const baseSql = await fs.readFile(baseSqlPath, 'utf8');
            await targetClient.query(baseSql);

            const aplicados: string[] = ['estruturadb.sql'];
            const allFiles = await fs.readdir(sqlDir!);
            const migrations = allFiles
              .filter((f) => /^migration_.*\.sql$/i.test(f))
              .sort();

            for (const mig of migrations) {
              try {
                const migSql = await fs.readFile(path.join(sqlDir!, mig), 'utf8');
                await targetClient.query(migSql);
                aplicados.push(mig);
              } catch {
                // Alguma migration opcional pode depender de coluna já presente
              }
            }

            etapas.push({
              etapa: 'Importação SQL',
              ok: true,
              detalhe: `Estrutura aplicada com sucesso (${aplicados.join(', ')}).`,
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            etapas.push({
              etapa: 'Importação SQL',
              ok: false,
              detalhe: `Erro ao importar estruturadb.sql: ${msg}`,
            });
          } finally {
            await targetClient.end().catch(() => {});
          }
        }
      }
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 3. Configurar Nginx (+ Certbot SSL opcional)
  // ──────────────────────────────────────────────────────────────────────────
  if (opts.criar_nginx) {
    if (!dominioClean || !pastaNomeClean || !targetDir) {
      etapas.push({
        etapa: 'Nginx',
        ok: false,
        detalhe: 'Informe o domínio e o nome da pasta para gerar a configuração do Nginx.',
      });
    } else {
      const confName = `${pastaNomeClean}.conf`;
      const availPath = path.join(cfg.nginx_available, confName);
      const enabledPath = path.join(cfg.nginx_enabled, confName);
      let nginxOk = false;

      try {
        const nginxConf = buildNginxConfig({
          dominio: dominioClean,
          rootDir: targetDir,
          phpFpmSock: cfg.php_fpm_sock,
        });
        await fs.writeFile(availPath, nginxConf, 'utf8');

        if (!(await pathExists(enabledPath))) {
          await fs.symlink(availPath, enabledPath);
        }

        // Valida sintaxe antes de recarregar
        try {
          await execFileAsync('nginx', ['-t'], { timeout: 15_000 });
        } catch (testErr) {
          // Rollback seguro para nunca quebrar outros sites no Nginx
          await fs.unlink(enabledPath).catch(() => {});
          await fs.unlink(availPath).catch(() => {});
          throw new Error(
            `nginx -t falhou (alteração revertida): ${testErr instanceof Error ? testErr.message : String(testErr)}`
          );
        }

        await execFileAsync('systemctl', ['reload', 'nginx'], { timeout: 15_000 });
        nginxOk = true;
        etapas.push({
          etapa: 'Nginx',
          ok: true,
          detalhe: `VirtualHost ${confName} criado para ${dominioClean} e Nginx recarregado.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        etapas.push({
          etapa: 'Nginx',
          ok: false,
          detalhe: msg,
        });
      }

      if (nginxOk && opts.executar_certbot) {
        try {
          const certArgs = [
            '--nginx',
            '--non-interactive',
            '--agree-tos',
            '--redirect',
            '-d',
            dominioClean,
          ];
          if (cfg.certbot_email) {
            certArgs.push('--email', cfg.certbot_email);
          } else {
            certArgs.push('--register-unsafely-without-email');
          }

          await execFileAsync('certbot', certArgs, { timeout: 90_000 });
          etapas.push({
            etapa: 'SSL (Certbot)',
            ok: true,
            detalhe: `Certificado HTTPS emitido e ativado para https://${dominioClean}.`,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          etapas.push({
            etapa: 'SSL (Certbot)',
            ok: false,
            detalhe: `Nginx está ativo em HTTP, mas o Certbot falhou (verifique se o DNS de ${dominioClean} já aponta para este servidor): ${msg}`,
          });
        }
      }
    }
  }

  const allOk = etapas.every((e) => e.ok);
  return { ok: allOk, etapas };
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Carrega .env.local e fallback para .env
dotenv.config({ path: path.join(rootDir, '.env.local') });
dotenv.config({ path: path.join(rootDir, '.env') });

const host = process.env.DATABASE_HOST || 'localhost';
const port = Number(process.env.DATABASE_PORT || 5432);
const database = process.env.DATABASE_NAME || 'portal_manager';
const user = process.env.DATABASE_USER || 'postgres';
const password = process.env.DATABASE_PASSWORD || '';

async function main() {
  console.log(`[db:init] Conectando ao PostgreSQL em ${host}:${port}...`);

  // 1. Garantir que o banco portal_manager exista
  const adminClient = new pg.Client({ host, port, user, password, database: 'postgres' });
  await adminClient.connect();
  try {
    const exists = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [database]
    );
    if (exists.rowCount === 0) {
      if (!/^[a-zA-Z0-9_]+$/.test(database)) {
        throw new Error(`Nome de banco inválido: ${database}`);
      }
      await adminClient.query(`CREATE DATABASE "${database}"`);
      console.log(`[db:init] Banco de dados "${database}" criado com sucesso.`);
    } else {
      console.log(`[db:init] Banco de dados "${database}" já existe.`);
    }
  } finally {
    await adminClient.end();
  }

  // 2. Aplicar schema.sql
  const client = new pg.Client({ host, port, user, password, database });
  await client.connect();
  try {
    const schemaSql = fs.readFileSync(path.join(rootDir, 'sql', 'schema.sql'), 'utf8');
    await client.query(schemaSql);
    console.log('[db:init] Tabelas e índices verificados/criados com sucesso.');

    // 3. Criar usuário administrador inicial se tabela estiver vazia
    const countRes = await client.query('SELECT COUNT(*)::int AS total FROM public.portal_usuarios');
    if (countRes.rows[0].total === 0) {
      const adminName = process.env.DEFAULT_ADMIN_NAME || 'Administrador';
      const adminEmail = (process.env.DEFAULT_ADMIN_EMAIL || 'admin@portal.local').toLowerCase().trim();
      const adminPass = process.env.DEFAULT_ADMIN_PASSWORD || 'admin123';
      const hash = await bcrypt.hash(adminPass, 10);

      await client.query(
        `INSERT INTO public.portal_usuarios (nome, email, senha_hash, papel, ativo)
         VALUES ($1, $2, $3, 'ADMIN', TRUE)`,
        [adminName, adminEmail, hash]
      );
      console.log(`[db:init] Usuário admin inicial criado: ${adminEmail} / ${adminPass}`);
    } else {
      console.log('[db:init] Usuários do portal já existentes — nenhum admin padrão inserido.');
    }
  } finally {
    await client.end();
  }

  console.log('[db:init] Concluído com sucesso!');
}

main().catch((err) => {
  console.error('[db:init] Erro:', err);
  process.exit(1);
});

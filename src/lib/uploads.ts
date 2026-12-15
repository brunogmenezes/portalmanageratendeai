import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

export async function salvarAnexoSuporte(file: File): Promise<{ url: string; nome: string }> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Arquivo excede o limite máximo de 5MB.');
  }

  const originalName = file.name || 'anexo.png';
  const ext = path.extname(originalName).toLowerCase() || '.png';
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error('Formato de arquivo não permitido. Envie PNG, JPG, WEBP, GIF ou PDF.');
  }

  const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'suporte');
  await fs.mkdir(uploadDir, { recursive: true });

  const safeFileName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(uploadDir, safeFileName);
  const bytes = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(fullPath, bytes);

  return {
    url: `/uploads/suporte/${safeFileName}`,
    nome: originalName.slice(0, 200),
  };
}

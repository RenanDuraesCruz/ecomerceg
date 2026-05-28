import "dotenv/config";
import Database from "better-sqlite3";
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";

// Backup consistente do SQLite via API de backup online do better-sqlite3
// (seguro com o servidor rodando — não corrompe como uma cópia crua faria).
// Rotação: mantém os KEEP backups mais recentes. Destino fora do repo.
const PROJECT_DIR = "C:\\bruen-sistema";
const BACKUP_DIR = "C:\\bruen-backups";
const KEEP = 14;

const raw = (process.env.DATABASE_URL ?? "file:./prod.db").replace(/^file:/, "");
const SOURCE = path.resolve(PROJECT_DIR, raw);

async function main() {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace("T", "_")
    .slice(0, 19);
  const dest = path.join(BACKUP_DIR, `prod-${stamp}.db`);

  const db = new Database(SOURCE, { readonly: true });
  try {
    await db.backup(dest);
  } finally {
    db.close();
  }
  const sizeMb = (statSync(dest).size / 1024 / 1024).toFixed(1);
  console.log(`Backup OK: ${dest} (${sizeMb} MB)`);

  const files = readdirSync(BACKUP_DIR)
    .filter((f) => /^prod-.*\.db$/.test(f))
    .map((f) => ({ f, t: statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const { f } of files.slice(KEEP)) {
    unlinkSync(path.join(BACKUP_DIR, f));
    console.log(`Removido antigo: ${f}`);
  }
}

main().catch((err) => {
  console.error("Backup FALHOU:", err);
  process.exit(1);
});

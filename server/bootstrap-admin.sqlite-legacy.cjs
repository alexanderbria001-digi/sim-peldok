const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const username = String(process.env.SIMPEL_BOOTSTRAP_ADMIN_USERNAME || '').trim().toLowerCase();
const email = String(process.env.SIMPEL_BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
const password = String(process.env.SIMPEL_BOOTSTRAP_ADMIN_PASSWORD || '');
const name = String(process.env.SIMPEL_BOOTSTRAP_ADMIN_NAME || '').trim();
const dbFile = process.env.SIMPEL_DB_PATH || path.join(__dirname, 'data', 'simpel.sqlite');

if (!username || !email || !name || password.length < 12) {
  console.error('Atur SIMPEL_BOOTSTRAP_ADMIN_USERNAME, EMAIL, NAME, dan PASSWORD (minimal 12 karakter) pada .env sebelum bootstrap.');
  process.exit(1);
}
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
const db = new DatabaseSync(dbFile);
db.exec(`PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL, name TEXT NOT NULL, nip TEXT NOT NULL DEFAULT '-', position TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'employee', email_verified_at TEXT, active INTEGER NOT NULL DEFAULT 0,
  must_reset_password INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
); CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor_user_id TEXT, actor_username TEXT NOT NULL, actor_role TEXT NOT NULL,
  action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT, changed_fields_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL
);`);
if (db.prepare('SELECT id FROM users WHERE role="admin" LIMIT 1').get()) {
  console.error('Admin sudah ada. Gunakan panel admin untuk mengelola akun berikutnya.');
  process.exit(1);
}
const timestamp = new Date().toISOString(); const id = crypto.randomUUID(); const salt = crypto.randomBytes(16);
const key = crypto.scryptSync(password, salt, 64, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const passwordHash = `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`;
db.prepare(`INSERT INTO users (id,username,email,password_hash,name,nip,position,role,email_verified_at,active,created_at,updated_at)
  VALUES (?,?,?,?,?,'-','Admin kantor','admin',?,1,?,?)`).run(id, username, email, passwordHash, name, timestamp, timestamp, timestamp);
db.prepare(`INSERT INTO audit_log (actor_user_id,actor_username,actor_role,action,entity_type,entity_id,changed_fields_json,created_at)
  VALUES (?,?,?,'account.bootstrap_admin_created','user',?,'["role","active","emailVerified"]',?)`).run(id, username, 'system', id, timestamp);
db.close();
console.info(`Admin SIMPEL dibuat: ${username}. Simpan kredensial dari .env dengan aman, lalu hapus variabel bootstrap.`);

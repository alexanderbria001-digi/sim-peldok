const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const nodemailer = require('nodemailer');
const { isPastDeadline, parseReportDate, reportDeadline, todayInJakarta } = require('./business-days.cjs');
const holidaySeed = require('./holidays.json');

const port = Number(process.env.SIMPEL_PORT || 4000);
const host = process.env.SIMPEL_HOST || '0.0.0.0';
const appUrl = (process.env.SIMPEL_PUBLIC_URL || 'http://localhost:8081').replace(/\/$/, '');
const dataFile = process.env.SIMPEL_DB_PATH || path.join(__dirname, 'data', 'simpel.sqlite');
const isProduction = process.env.NODE_ENV === 'production';
const allowedOrigins = new Set((process.env.SIMPEL_WEB_ORIGINS || 'http://localhost:8081,http://127.0.0.1:8081').split(',').map((value) => value.trim()).filter(Boolean));
const maxBodyBytes = 1_500_000;
const sessionDays = 7;
const resetMinutes = 30;
const verificationHours = 24;

fs.mkdirSync(path.dirname(dataFile), { recursive: true });
const db = new DatabaseSync(dataFile);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    nip TEXT NOT NULL DEFAULT '-',
    position TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('employee','admin')),
    email_verified_at TEXT,
    active INTEGER NOT NULL DEFAULT 0,
    must_reset_password INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS email_tokens (
    token_hash TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL CHECK (purpose IN ('verify','reset')),
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS drafts (
    id TEXT PRIMARY KEY NOT NULL,
    owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    data_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_complete INTEGER NOT NULL DEFAULT 0,
    trip_end_date TEXT,
    deadline_date TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    hidden_at TEXT,
    restore_requested INTEGER NOT NULL DEFAULT 0,
    restored_at TEXT,
    updated_by_user_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS drafts_owner_updated ON drafts(owner_user_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS draft_versions (
    draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    data_json TEXT NOT NULL,
    actor_user_id TEXT NOT NULL REFERENCES users(id),
    actor_role TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (draft_id, version)
  );
  CREATE TABLE IF NOT EXISTS draft_conflicts (
    id TEXT PRIMARY KEY NOT NULL,
    draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
    base_version INTEGER NOT NULL,
    server_version INTEGER NOT NULL,
    client_json TEXT NOT NULL,
    client_actor_user_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','kept_server','kept_client','merged')),
    reconciled_from_id TEXT,
    created_at TEXT NOT NULL,
    resolved_at TEXT,
    resolved_by_user_id TEXT REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id TEXT REFERENCES users(id),
    actor_username TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    changed_fields_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS holidays (
    date TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'national',
    source TEXT NOT NULL DEFAULT 'admin',
    updated_by_user_id TEXT REFERENCES users(id),
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
`);
const draftConflictColumns = db.prepare('PRAGMA table_info(draft_conflicts)').all();
if (!draftConflictColumns.some((column) => column.name === 'reconciled_from_id')) db.exec('ALTER TABLE draft_conflicts ADD COLUMN reconciled_from_id TEXT');

if (!db.prepare("SELECT value FROM app_settings WHERE key='national_holidays_seed_v1'").get()) {
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const holiday of holidaySeed.holidays) {
      db.prepare('INSERT OR IGNORE INTO holidays (date, name, kind, source, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(holiday.date, holiday.name, 'national', 'SKB 3 Menteri 2026/2027', new Date().toISOString());
    }
    db.prepare("INSERT INTO app_settings (key,value) VALUES ('national_holidays_seed_v1',?)").run(holidaySeed.source);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const mailer = makeMailer();
const rateBuckets = new Map();

function makeMailer() {
  const { SIMPEL_SMTP_HOST, SIMPEL_SMTP_PORT, SIMPEL_SMTP_USER, SIMPEL_SMTP_PASSWORD, SIMPEL_SMTP_SECURE, SIMPEL_SMTP_FROM } = process.env;
  if (!SIMPEL_SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: SIMPEL_SMTP_HOST,
    port: Number(SIMPEL_SMTP_PORT || 587),
    secure: SIMPEL_SMTP_SECURE === 'true',
    auth: SIMPEL_SMTP_USER ? { user: SIMPEL_SMTP_USER, pass: SIMPEL_SMTP_PASSWORD || '' } : undefined,
    tls: { minVersion: 'TLSv1.2' },
  });
}

function nowIso() { return new Date().toISOString(); }
function makeId() { return crypto.randomUUID(); }
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function newToken() { return crypto.randomBytes(32).toString('base64url'); }
function passwordPolicy(password) {
  return typeof password === 'string' && password.length >= 12 && password.length <= 256;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

function verifyPassword(password, stored) {
  try {
    const [scheme, saltText, hashText] = String(stored).split('$');
    if (scheme !== 'scrypt' || !saltText || !hashText) return false;
    const expected = Buffer.from(hashText, 'base64url');
    const actual = crypto.scryptSync(password, Buffer.from(saltText, 'base64url'), expected.length, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch { return false; }
}

function safeUser(row) {
  return {
    id: row.id, username: row.username, email: row.email, name: row.name,
    nip: row.nip, position: row.position, role: row.role,
    emailVerified: Boolean(row.email_verified_at), active: Boolean(row.active),
    mustResetPassword: Boolean(row.must_reset_password),
  };
}

function audit(actor, action, entityType, entityId, fields = []) {
  db.prepare(`INSERT INTO audit_log (actor_user_id, actor_username, actor_role, action, entity_type, entity_id, changed_fields_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(actor?.id ?? null, actor?.username ?? 'system', actor?.role ?? 'system', action, entityType, entityId ?? null, JSON.stringify(fields), nowIso());
}

function sendCookie(response, token, maxAge = sessionDays * 86_400) {
  const secure = isProduction ? '; Secure' : '';
  response.setHeader('Set-Cookie', `simpel_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
}

function clearCookie(response) {
  const secure = isProduction ? '; Secure' : '';
  response.setHeader('Set-Cookie', `simpel_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

function cookieToken(request) {
  const cookie = request.headers.cookie || '';
  const item = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('simpel_session='));
  return item ? decodeURIComponent(item.slice('simpel_session='.length)) : '';
}

function authenticatedUser(request) {
  const bearer = request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const raw = bearer || cookieToken(request);
  if (!raw) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>?`).get(hashToken(raw), nowIso());
  if (!row || !row.active || !row.email_verified_at) return null;
  return { ...safeUser(row), _rawToken: raw };
}

function requireUser(request, response) {
  const user = authenticatedUser(request);
  if (!user) { json(response, 401, { error: 'Sesi tidak valid. Silakan masuk kembali.', code: 'unauthorized' }); return null; }
  return user;
}

function requireAdmin(user, response) {
  if (!user || user.role !== 'admin') { json(response, 403, { error: 'Akses admin diperlukan.', code: 'forbidden' }); return false; }
  return true;
}

function json(response, status, data, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(data));
}

function html(response, status, title, message) {
  response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title><body style="font:16px Arial,sans-serif;background:#f5f7f8;color:#17394d;max-width:620px;margin:12vh auto;padding:28px"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p>SIMPEL</p></body></html>`);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

async function readBody(request) {
  let total = 0;
  const parts = [];
  for await (const chunk of request) {
    total += chunk.length;
    if (total > maxBodyBytes) throw Object.assign(new Error('Ukuran permintaan terlalu besar.'), { status: 413 });
    parts.push(chunk);
  }
  if (!parts.length) return {};
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { throw Object.assign(new Error('Format permintaan tidak valid.'), { status: 400 }); }
}

function allowRequest(request, response) {
  const origin = request.headers.origin;
  if (!origin) return true;
  if (!allowedOrigins.has(origin)) { json(response, 403, { error: 'Asal permintaan tidak diizinkan.' }); return false; }
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  response.setHeader('Access-Control-Allow-Credentials', 'true');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Simpel-Client');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return false; }
  return true;
}

function rateLimit(request, response, key, limit, windowMs) {
  const ip = request.socket.remoteAddress || 'unknown';
  const bucketKey = `${ip}:${key}`;
  const now = Date.now();
  const existing = rateBuckets.get(bucketKey);
  if (!existing || existing.until <= now) {
    rateBuckets.set(bucketKey, { count: 1, until: now + windowMs });
    return true;
  }
  existing.count += 1;
  if (existing.count <= limit) return true;
  json(response, 429, { error: 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.' }, { 'Retry-After': String(Math.ceil((existing.until - now) / 1000)) });
  return false;
}

async function deliverEmail({ to, subject, text, html: htmlBody, devLink }) {
  if (mailer) {
    await mailer.sendMail({ from: process.env.SIMPEL_SMTP_FROM || process.env.SIMPEL_SMTP_USER, to, subject, text, html: htmlBody });
    return { sent: true };
  }
  if (isProduction) throw new Error('SMTP belum dikonfigurasi. Email tidak dapat dikirim.');
  console.info(`[SIMPEL email dev] ${to} | ${subject} | ${devLink}`);
  return { sent: false, developmentLink: devLink };
}

async function createEmailToken(userId, purpose) {
  const token = newToken();
  const hours = purpose === 'verify' ? verificationHours : resetMinutes / 60;
  const expiresAt = new Date(Date.now() + hours * 3_600_000).toISOString();
  db.prepare('DELETE FROM email_tokens WHERE user_id=? AND purpose=?').run(userId, purpose);
  db.prepare('INSERT INTO email_tokens (token_hash,user_id,purpose,expires_at,created_at) VALUES (?,?,?,?,?)')
    .run(hashToken(token), userId, purpose, expiresAt, nowIso());
  return token;
}

async function sendVerificationEmail(user) {
  const token = await createEmailToken(user.id, 'verify');
  const link = `${appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  return deliverEmail({ to: user.email, subject: 'Verifikasi email SIMPEL', text: `Buka tautan ini untuk memverifikasi email Anda: ${link}`, html: `<p>Verifikasi alamat email untuk akun SIMPEL:</p><p><a href="${escapeHtml(link)}">Verifikasi email</a></p><p>Tautan berlaku 24 jam.</p>`, devLink: link });
}

async function sendResetEmail(user) {
  const token = await createEmailToken(user.id, 'reset');
  const link = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;
  return deliverEmail({ to: user.email, subject: 'Atur ulang kata sandi SIMPEL', text: `Buka tautan ini untuk membuat kata sandi baru: ${link}`, html: `<p>Gunakan tautan ini untuk membuat kata sandi SIMPEL yang baru:</p><p><a href="${escapeHtml(link)}">Atur ulang kata sandi</a></p><p>Tautan berlaku 30 menit.</p>`, devLink: link });
}

function validateRegistration(body) {
  const username = String(body.username ?? '').trim().toLowerCase();
  const email = String(body.email ?? '').trim().toLowerCase();
  const name = String(body.name ?? '').trim();
  const password = String(body.password ?? '');
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) return { error: 'Username harus 3–40 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { error: 'Alamat email tidak valid.' };
  if (!name || name.length > 160) return { error: 'Nama lengkap harus diisi.' };
  if (!passwordPolicy(password)) return { error: 'Kata sandi harus memiliki minimal 12 karakter.' };
  return { username, email, name, password, nip: String(body.nip ?? '-').trim() || '-', position: String(body.position ?? '').trim() };
}

function userById(id) { return db.prepare('SELECT * FROM users WHERE id=?').get(id); }
function userListRow(row) {
  return { ...safeUser(row), createdAt: row.created_at, updatedAt: row.updated_at };
}

function assertSafeDraft(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Isi draft tidak valid.'), { status: 400 });
  const copy = JSON.parse(JSON.stringify(body));
  if (!copy.id || typeof copy.id !== 'string' || copy.id.length > 80) throw Object.assign(new Error('ID draft tidak valid.'), { status: 400 });
  if (!Array.isArray(copy.activities) || copy.activities.length > 1000) throw Object.assign(new Error('Rincian kegiatan tidak valid.'), { status: 400 });
  return copy;
}

function reportIsComplete(report) {
  const start = parseReportDate(report.tripStart);
  const end = parseReportDate(report.tripEnd);
  if (!report.employeeName?.trim() || !report.nip?.trim() || !report.position?.trim() || !report.taskNumber?.trim() || !report.purpose?.trim() || !report.village?.trim() || !report.district?.trim() || !start || !end || end < start || !String(report.titleYear ?? '').trim() || !parseReportDate(report.reportDate) || !report.place?.trim() || !report.activities?.length) return false;
  const startIso = start.toISOString().slice(0, 10);
  const endIso = end.toISOString().slice(0, 10);
  return report.activities.every((activity) => {
    const date = parseReportDate(activity.date);
    const timesOk = /^([01]?\d|2[0-3])[.:][0-5]\d$/.test(activity.startTime) && /^([01]?\d|2[0-3])[.:][0-5]\d$/.test(activity.endTime);
    const minuteValue = (time) => { const [hour, minute] = time.split(/[.:]/).map(Number); return hour * 60 + minute; };
    return date && date.toISOString().slice(0, 10) >= startIso && date.toISOString().slice(0, 10) <= endIso && timesOk && minuteValue(activity.endTime) >= minuteValue(activity.startTime) && Boolean(activity.description?.trim());
  });
}

function reportMeta(report) {
  const tripEnd = parseReportDate(report.tripEnd);
  const holidays = new Set(db.prepare("SELECT date FROM holidays WHERE kind IN ('national','closure')").all().map((row) => row.date));
  return {
    isComplete: reportIsComplete(report),
    tripEndDate: tripEnd ? tripEnd.toISOString().slice(0, 10) : null,
    deadlineDate: tripEnd ? reportDeadline(report.tripEnd, holidays, 3) : null,
  };
}

function draftRow(row, owner = null) {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    ownerUsername: owner?.username ?? null,
    ownerName: owner?.name ?? null,
    data: JSON.parse(row.data_json),
    version: row.version,
    isComplete: Boolean(row.is_complete),
    tripEndDate: row.trip_end_date,
    deadlineDate: row.deadline_date,
    hidden: Boolean(row.hidden),
    hiddenAt: row.hidden_at,
    restoreRequested: Boolean(row.restore_requested),
    restoredAt: row.restored_at,
    updatedByUserId: row.updated_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function refreshHiddenDrafts() {
  const holidays = new Set(db.prepare("SELECT date FROM holidays WHERE kind IN ('national','closure')").all().map((row) => row.date));
  const rows = db.prepare('SELECT id, data_json, hidden, restored_at FROM drafts WHERE is_complete=0').all();
  for (const row of rows) {
    if (row.hidden || row.restored_at) continue;
    const report = JSON.parse(row.data_json);
    const deadline = reportDeadline(report.tripEnd, holidays, 3);
    if (deadline && isPastDeadline(deadline)) {
      db.prepare('UPDATE drafts SET hidden=1, hidden_at=? WHERE id=?').run(nowIso(), row.id);
      audit(null, 'draft.hidden_after_deadline', 'draft', row.id, ['hidden']);
    }
  }
}

function changesBetween(before, after) {
  const keys = ['identityMode','employeeName','nip','position','taskNumber','purpose','village','district','tripStart','tripEnd','titleYear','reportDate','place','activities'];
  return keys.filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));
}

function saveVersion(row, report, actor, nextVersion) {
  const meta = reportMeta(report);
  const timestamp = nowIso();
  db.prepare(`INSERT INTO draft_versions (draft_id,version,data_json,actor_user_id,actor_role,created_at) VALUES (?,?,?,?,?,?)`)
    .run(row.id, nextVersion, JSON.stringify(report), actor.id, actor.role, timestamp);
  db.prepare(`UPDATE drafts SET data_json=?,version=?,is_complete=?,trip_end_date=?,deadline_date=?,hidden=CASE WHEN ?=1 THEN 0 ELSE hidden END,hidden_at=CASE WHEN ?=1 THEN NULL ELSE hidden_at END,restore_requested=CASE WHEN ?=1 THEN 0 ELSE restore_requested END,restored_at=CASE WHEN ?=1 THEN ? ELSE restored_at END,updated_by_user_id=?,updated_at=? WHERE id=?`)
    .run(JSON.stringify(report), nextVersion, meta.isComplete ? 1 : 0, meta.tripEndDate, meta.deadlineDate, actor.role === 'admin' ? 1 : 0, actor.role === 'admin' ? 1 : 0, actor.role === 'admin' ? 1 : 0, actor.role === 'admin' ? 1 : 0, actor.role === 'admin' ? timestamp : null, actor.id, timestamp, row.id);
  return { ...row, data_json: JSON.stringify(report), version: nextVersion, is_complete: meta.isComplete ? 1 : 0, trip_end_date: meta.tripEndDate, deadline_date: meta.deadlineDate, updated_by_user_id: actor.id, updated_at: timestamp };
}

async function handle(request, response) {
  if (!allowRequest(request, response)) return;
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  const route = url.pathname.replace(/\/$/, '') || '/';
  const method = request.method || 'GET';
  if (method === 'GET' && route === '/api/health') return json(response, 200, { status: 'ok', service: 'SIMPEL API' });

  if (method === 'POST' && route === '/api/auth/register') {
    if (!rateLimit(request, response, 'register', 8, 60 * 60 * 1000)) return;
    const body = await readBody(request);
    const input = validateRegistration(body);
    if (input.error) return json(response, 400, { error: input.error });
    const id = makeId(); const timestamp = nowIso();
    try {
      db.prepare(`INSERT INTO users (id,username,email,password_hash,name,nip,position,role,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'employee',0,?,?)`)
        .run(id, input.username, input.email, hashPassword(input.password), input.name, input.nip, input.position, timestamp, timestamp);
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) return json(response, 409, { error: 'Username atau email sudah digunakan.' });
      throw error;
    }
    const user = userById(id);
    let mail;
    try { mail = await sendVerificationEmail(user); }
    catch (error) { db.prepare('DELETE FROM users WHERE id=? AND email_verified_at IS NULL').run(id); throw error; }
    audit({ id, username: user.username, role: 'employee' }, 'account.registered', 'user', id, ['username','email','name']);
    return json(response, 201, { message: 'Akun dibuat. Verifikasi email, lalu tunggu admin mengaktifkan akun.', developmentLink: mail.developmentLink });
  }

  if (method === 'GET' && route === '/api/auth/verify-email') {
    const token = url.searchParams.get('token') || '';
    const row = db.prepare("SELECT * FROM email_tokens WHERE token_hash=? AND purpose='verify' AND expires_at>? ").get(hashToken(token), nowIso());
    if (!row) return html(response, 400, 'Tautan tidak berlaku', 'Tautan verifikasi sudah digunakan atau kedaluwarsa. Minta kirim ulang email verifikasi.');
    const user = userById(row.user_id);
    db.prepare('UPDATE users SET email_verified_at=?,updated_at=? WHERE id=?').run(nowIso(), nowIso(), row.user_id);
    db.prepare('DELETE FROM email_tokens WHERE token_hash=?').run(row.token_hash);
    audit({ id: user.id, username: user.username, role: user.role }, 'account.email_verified', 'user', user.id, ['emailVerified']);
    return html(response, 200, 'Email terverifikasi', 'Email Anda sudah terverifikasi. Akun menunggu aktivasi admin kantor sebelum dapat digunakan.');
  }

  if (method === 'POST' && route === '/api/auth/verify-email') {
    const body = await readBody(request); const token = String(body.token ?? '');
    const row = db.prepare("SELECT * FROM email_tokens WHERE token_hash=? AND purpose='verify' AND expires_at>?").get(hashToken(token), nowIso());
    if (!row) return json(response, 400, { error: 'Tautan verifikasi sudah digunakan atau kedaluwarsa.' });
    const user = userById(row.user_id);
    db.prepare('UPDATE users SET email_verified_at=?,updated_at=? WHERE id=?').run(nowIso(), nowIso(), row.user_id);
    db.prepare('DELETE FROM email_tokens WHERE token_hash=?').run(row.token_hash);
    audit({ id: user.id, username: user.username, role: user.role }, 'account.email_verified', 'user', user.id, ['emailVerified']);
    return json(response, 200, { message: 'Email berhasil diverifikasi. Akun menunggu aktivasi admin kantor.' });
  }

  if (method === 'POST' && route === '/api/auth/login') {
    if (!rateLimit(request, response, 'login', 12, 15 * 60 * 1000)) return;
    const body = await readBody(request);
    const identity = String(body.username ?? '').trim();
    const user = db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE').get(identity, identity);
    if (!user || !verifyPassword(String(body.password ?? ''), user.password_hash)) return json(response, 401, { error: 'Username/email atau kata sandi tidak cocok.', code: 'invalid_credentials' });
    if (!user.email_verified_at) return json(response, 403, { error: 'Verifikasi email sebelum masuk.', code: 'email_not_verified' });
    if (!user.active) return json(response, 403, { error: 'Akun menunggu aktivasi admin kantor.', code: 'account_not_active' });
    if (user.must_reset_password) return json(response, 403, { error: 'Atur ulang kata sandi melalui tautan email sebelum masuk.', code: 'password_reset_required' });
    const token = newToken(); const expires = new Date(Date.now() + sessionDays * 86_400_000).toISOString();
    db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)').run(hashToken(token), user.id, expires, nowIso());
    audit({ id: user.id, username: user.username, role: user.role }, 'session.login', 'user', user.id, []);
    if (request.headers['x-simpel-client'] === 'native') return json(response, 200, { user: safeUser(user), accessToken: token, expiresAt: expires });
    sendCookie(response, token);
    return json(response, 200, { user: safeUser(user), expiresAt: expires });
  }

  if (method === 'POST' && route === '/api/auth/logout') {
    const current = authenticatedUser(request);
    if (current) {
      db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(current._rawToken));
      audit(current, 'session.logout', 'user', current.id, []);
    }
    clearCookie(response);
    return json(response, 200, { ok: true });
  }

  if (method === 'GET' && route === '/api/auth/me') {
    const user = requireUser(request, response); if (!user) return;
    return json(response, 200, { user: { ...user, _rawToken: undefined } });
  }

  if (method === 'POST' && route === '/api/auth/profile') {
    const user = requireUser(request, response); if (!user) return;
    const body = await readBody(request);
    const name = String(body.name ?? '').trim(); const nip = String(body.nip ?? '').trim() || '-'; const position = String(body.position ?? '').trim();
    if (!name || name.length > 160 || nip.length > 40 || position.length > 160) return json(response, 400, { error: 'Periksa kembali nama, NIP, dan jabatan.' });
    const before = userById(user.id);
    db.prepare('UPDATE users SET name=?,nip=?,position=?,updated_at=? WHERE id=?').run(name, nip, position, nowIso(), user.id);
    const fields = ['name','nip','position'].filter((field) => before[field] !== ({ name, nip, position })[field]);
    if (fields.length) audit(user, 'account.profile_updated', 'user', user.id, fields);
    return json(response, 200, { user: safeUser(userById(user.id)) });
  }

  if (method === 'POST' && route === '/api/auth/forgot-password') {
    if (!rateLimit(request, response, 'forgot', 8, 60 * 60 * 1000)) return;
    const body = await readBody(request);
    const email = String(body.email ?? '').trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE AND email_verified_at IS NOT NULL').get(email);
    let developmentLink;
    if (user) {
      const sent = await sendResetEmail(user);
      developmentLink = sent.developmentLink;
      audit({ id: user.id, username: user.username, role: user.role }, 'password.reset_requested', 'user', user.id, []);
    }
    return json(response, 200, { message: 'Jika email terdaftar dan terverifikasi, tautan pengaturan ulang akan dikirim.', developmentLink });
  }

  if (method === 'POST' && route === '/api/auth/reset-password') {
    if (!rateLimit(request, response, 'reset', 8, 15 * 60 * 1000)) return;
    const body = await readBody(request); const token = String(body.token ?? ''); const password = String(body.password ?? '');
    if (!passwordPolicy(password)) return json(response, 400, { error: 'Kata sandi harus memiliki minimal 12 karakter.' });
    const row = db.prepare("SELECT * FROM email_tokens WHERE token_hash=? AND purpose='reset' AND expires_at>? ").get(hashToken(token), nowIso());
    if (!row) return json(response, 400, { error: 'Tautan pengaturan ulang tidak berlaku atau kedaluwarsa.' });
    const user = userById(row.user_id);
    db.prepare('UPDATE users SET password_hash=?,must_reset_password=0,updated_at=? WHERE id=?').run(hashPassword(password), nowIso(), user.id);
    db.prepare('DELETE FROM email_tokens WHERE user_id=? AND purpose="reset"').run(user.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
    audit({ id: user.id, username: user.username, role: user.role }, 'password.reset_completed', 'user', user.id, ['password']);
    return json(response, 200, { message: 'Kata sandi berhasil diubah. Silakan masuk kembali.' });
  }

  if (method === 'GET' && route === '/api/drafts/hidden') {
    const user = requireUser(request, response); if (!user) return;
    refreshHiddenDrafts();
    const rows = db.prepare(`SELECT id,data_json,hidden_at,deadline_date,restore_requested,updated_at FROM drafts WHERE owner_user_id=? AND hidden=1 ORDER BY hidden_at DESC`).all(user.id);
    return json(response, 200, { drafts: rows.map((row) => {
      const data = JSON.parse(row.data_json);
      return { id: row.id, title: data.employeeName || 'Laporan tanpa nama', purpose: data.purpose || '', deadlineDate: row.deadline_date, hiddenAt: row.hidden_at, restoreRequested: Boolean(row.restore_requested) };
    }) });
  }

  if (method === 'POST' && /^\/api\/drafts\/[^/]+\/request-restore$/.test(route)) {
    const user = requireUser(request, response); if (!user) return;
    const id = route.split('/')[3];
    const row = db.prepare('SELECT * FROM drafts WHERE id=? AND owner_user_id=? AND hidden=1').get(id, user.id);
    if (!row) return json(response, 404, { error: 'Draft tersembunyi tidak ditemukan.' });
    db.prepare('UPDATE drafts SET restore_requested=1 WHERE id=?').run(id);
    audit(user, 'draft.restore_requested', 'draft', id, ['restoreRequested']);
    return json(response, 200, { message: 'Permintaan pemunculan draft sudah dikirim kepada admin kantor.' });
  }

  if (method === 'GET' && route === '/api/conflicts') {
    const user = requireUser(request, response); if (!user) return;
    const rows = user.role === 'admin'
      ? db.prepare(`SELECT c.*,d.owner_user_id,v.data_json AS server_json,u.username AS actor_username
        FROM draft_conflicts c JOIN drafts d ON d.id=c.draft_id
        JOIN draft_versions v ON v.draft_id=c.draft_id AND v.version=c.server_version
        JOIN users u ON u.id=c.client_actor_user_id WHERE c.status='open' ORDER BY c.created_at DESC`).all()
      : db.prepare(`SELECT c.*,d.owner_user_id,v.data_json AS server_json,u.username AS actor_username
        FROM draft_conflicts c JOIN drafts d ON d.id=c.draft_id
        JOIN draft_versions v ON v.draft_id=c.draft_id AND v.version=c.server_version
        JOIN users u ON u.id=c.client_actor_user_id WHERE c.status='open' AND d.owner_user_id=? ORDER BY c.created_at DESC`).all(user.id);
    return json(response, 200, { conflicts: rows.map((row) => ({
      id: row.id, draftId: row.draft_id, ownerUserId: row.owner_user_id,
      baseVersion: row.base_version, serverVersion: row.server_version,
      serverData: JSON.parse(row.server_json), localVersion: JSON.parse(row.client_json),
      actorUsername: row.actor_username, createdAt: row.created_at,
    })) });
  }

  if (method === 'POST' && /^\/api\/drafts\/[^/]+\/reconcile$/.test(route)) {
    const user = requireUser(request, response); if (!user) return;
    const id = route.split('/')[3]; const body = await readBody(request);
    const draft = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
    if (!draft || (user.role !== 'admin' && draft.owner_user_id !== user.id)) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    const report = assertSafeDraft(body.report);
    if (report.id !== id) return json(response, 400, { error: 'ID draft tidak sesuai.' });
    const previousId = String(body.previousConflictId ?? '');
    const prior = db.prepare("SELECT * FROM draft_conflicts WHERE reconciled_from_id=? AND status='open'").get(previousId);
    if (prior) return json(response, 200, { conflictId: prior.id, serverVersion: prior.server_version, draft: draftRow(draft), localVersion: JSON.parse(prior.client_json) });
    const timestamp = nowIso(); const conflictId = makeId();
    db.prepare('INSERT INTO draft_conflicts (id,draft_id,base_version,server_version,client_json,client_actor_user_id,status,reconciled_from_id,created_at) VALUES (?,?,?,?,?,?,"open",?,?)')
      .run(conflictId, id, Number(body.baseVersion) || 0, draft.version, JSON.stringify(report), user.id, previousId, timestamp);
    audit(user, 'draft.conflict_requeued', 'draft', id, ['version']);
    return json(response, 201, { conflictId, serverVersion: draft.version, draft: draftRow(draft), localVersion: report });
  }

  if (method === 'GET' && route === '/api/drafts') {
    const user = requireUser(request, response); if (!user) return;
    refreshHiddenDrafts();
    const rows = user.role === 'admin'
      ? db.prepare('SELECT d.*,u.username,u.name FROM drafts d JOIN users u ON u.id=d.owner_user_id ORDER BY d.updated_at DESC').all()
      : db.prepare('SELECT d.*,u.username,u.name FROM drafts d JOIN users u ON u.id=d.owner_user_id WHERE d.owner_user_id=? AND d.hidden=0 ORDER BY d.updated_at DESC').all(user.id);
    return json(response, 200, { drafts: rows.map((row) => draftRow(row, { username: row.username, name: row.name })) });
  }

  if (method === 'POST' && route === '/api/drafts/sync') {
    const user = requireUser(request, response); if (!user) return;
    const body = await readBody(request);
    const report = assertSafeDraft(body.report);
    const id = String(body.id ?? report.id);
    if (id !== report.id) return json(response, 400, { error: 'ID draft tidak sesuai.' });
    const baseVersion = Number.isInteger(body.baseVersion) ? body.baseVersion : 0;
    const existing = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
    if (!existing) {
      if (baseVersion !== 0) return json(response, 409, { code: 'missing_on_server', error: 'Draft lokal memiliki versi server yang sudah tidak ditemukan. Salinan lokal tetap tersimpan.', local: report });
      const meta = reportMeta(report); const timestamp = nowIso();
      const ownerId = user.role === 'admin' && body.ownerUserId ? String(body.ownerUserId) : user.id;
      const owner = userById(ownerId);
      if (!owner || (user.role !== 'admin' && ownerId !== user.id)) return json(response, 403, { error: 'Pemilik draft tidak valid.' });
      const result = db.prepare(`INSERT INTO drafts (id,owner_user_id,data_json,version,is_complete,trip_end_date,deadline_date,updated_by_user_id,created_at,updated_at)
        VALUES (?,?,?,1,?,?,?,?,?,?)`).run(id, ownerId, JSON.stringify(report), meta.isComplete ? 1 : 0, meta.tripEndDate, meta.deadlineDate, user.id, timestamp, timestamp);
      void result;
      const inserted = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
      db.prepare('INSERT INTO draft_versions (draft_id,version,data_json,actor_user_id,actor_role,created_at) VALUES (?,?,?,?,?,?)').run(id, 1, JSON.stringify(report), user.id, user.role, timestamp);
      audit(user, 'draft.created', 'draft', id, ['report']);
      refreshHiddenDrafts();
      const current = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
      return json(response, 201, { draft: draftRow(current, owner), version: 1, synced: true });
    }
    if (user.role !== 'admin' && existing.owner_user_id !== user.id) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    if (existing.hidden && user.role !== 'admin') return json(response, 410, { code: 'hidden', error: 'Draft sudah disembunyikan. Minta admin menampilkannya kembali.' });
    const unresolved = db.prepare("SELECT id FROM draft_conflicts WHERE draft_id=? AND status='open' LIMIT 1").get(id);
    if (unresolved || baseVersion !== existing.version) {
      const conflictId = makeId(); const timestamp = nowIso();
      db.prepare(`INSERT INTO draft_conflicts (id,draft_id,base_version,server_version,client_json,client_actor_user_id,created_at) VALUES (?,?,?,?,?,?,?)`)
        .run(conflictId, id, baseVersion, existing.version, JSON.stringify(report), user.id, timestamp);
      audit(user, 'draft.conflict_detected', 'draft', id, ['version']);
      return json(response, 409, { code: 'version_conflict', error: 'Ada perubahan lain pada draft. Kedua versi sudah disimpan untuk ditinjau.', conflictId, draft: draftRow(existing), serverVersion: existing.version, localVersion: report });
    }
    const previous = JSON.parse(existing.data_json);
    const newVersion = existing.version + 1;
    const updated = saveVersion(existing, report, user, newVersion);
    const fields = changesBetween(previous, report);
    audit(user, user.role === 'admin' ? 'draft.edited_by_admin' : 'draft.edited_by_employee', 'draft', id, fields);
    const owner = userById(existing.owner_user_id);
    return json(response, 200, { draft: draftRow(updated, owner), version: newVersion, synced: true });
  }

  if (method === 'GET' && /^\/api\/drafts\/[^/]+\/conflicts$/.test(route)) {
    const user = requireUser(request, response); if (!user) return;
    const id = route.split('/')[3];
    const draft = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
    if (!draft || (user.role !== 'admin' && draft.owner_user_id !== user.id)) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    const rows = db.prepare(`SELECT c.*,u.username AS actor_username FROM draft_conflicts c JOIN users u ON u.id=c.client_actor_user_id WHERE c.draft_id=? AND c.status='open' ORDER BY c.created_at DESC`).all(id);
    return json(response, 200, { conflicts: rows.map((row) => ({ id: row.id, baseVersion: row.base_version, serverVersion: row.server_version, localVersion: JSON.parse(row.client_json), actorUsername: row.actor_username, createdAt: row.created_at })), serverDraft: draftRow(draft) });
  }

  if (method === 'POST' && /^\/api\/drafts\/[^/]+\/resolve$/.test(route)) {
    const user = requireUser(request, response); if (!user) return;
    const id = route.split('/')[3]; const body = await readBody(request);
    const draft = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
    if (!draft || (user.role !== 'admin' && draft.owner_user_id !== user.id)) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    const conflict = db.prepare("SELECT * FROM draft_conflicts WHERE id=? AND draft_id=? AND status='open'").get(String(body.conflictId ?? ''), id);
    if (!conflict) return json(response, 404, { error: 'Konflik tidak ditemukan atau sudah diselesaikan.' });
    if (conflict.server_version !== draft.version) return json(response, 409, { error: 'Draft berubah lagi sejak konflik dibuka. Sinkronkan ulang sebelum memilih versi.' });
    const strategy = body.strategy;
    if (!['server','client','merged'].includes(strategy)) return json(response, 400, { error: 'Pilihan versi tidak valid.' });
    let updated = draft;
    let status = 'kept_server';
    if (strategy === 'client' || strategy === 'merged') {
      const report = assertSafeDraft(strategy === 'merged' ? body.report : JSON.parse(conflict.client_json));
      if (report.id !== id) return json(response, 400, { error: 'ID draft tidak sesuai.' });
      updated = saveVersion(draft, report, user, draft.version + 1);
      status = strategy === 'merged' ? 'merged' : 'kept_client';
      audit(user, strategy === 'merged' ? 'draft.conflict_merged' : 'draft.conflict_kept_client', 'draft', id, changesBetween(JSON.parse(draft.data_json), report));
    } else {
      audit(user, 'draft.conflict_kept_server', 'draft', id, []);
    }
    db.prepare('UPDATE draft_conflicts SET status=?,resolved_at=?,resolved_by_user_id=? WHERE id=?').run(status, nowIso(), user.id, conflict.id);
    if (updated.version !== draft.version) {
      db.prepare("UPDATE draft_conflicts SET server_version=? WHERE draft_id=? AND status='open'").run(updated.version, id);
    }
    return json(response, 200, { draft: draftRow(updated), version: updated.version, strategy, synced: true });
  }

  if (method === 'GET' && route === '/api/admin/users') {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const rows = db.prepare('SELECT * FROM users ORDER BY active ASC,email_verified_at ASC,created_at ASC').all();
    return json(response, 200, { users: rows.map(userListRow) });
  }

  if (method === 'POST' && route === '/api/admin/users') {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const body = await readBody(request);
    const input = validateRegistration({ ...body, password: body.password || crypto.randomBytes(24).toString('base64url') });
    if (input.error) return json(response, 400, { error: input.error });
    const id = makeId(); const timestamp = nowIso();
    try {
      db.prepare(`INSERT INTO users (id,username,email,password_hash,name,nip,position,role,active,must_reset_password,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'employee',0,1,?,?)`)
        .run(id, input.username, input.email, hashPassword(input.password), input.name, input.nip, input.position, timestamp, timestamp);
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) return json(response, 409, { error: 'Username atau email sudah digunakan.' });
      throw error;
    }
    const created = userById(id);
    let mail;
    try { mail = await sendVerificationEmail(created); }
    catch (error) { db.prepare('DELETE FROM users WHERE id=? AND email_verified_at IS NULL').run(id); throw error; }
    audit(user, 'account.created_by_admin', 'user', id, ['username','email','name']);
    return json(response, 201, { user: userListRow(created), message: 'Akun dibuat. Pegawai perlu memverifikasi email sebelum dapat diaktifkan.', developmentLink: mail.developmentLink });
  }

  if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/activate$/.test(route)) {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const target = userById(id);
    if (!target) return json(response, 404, { error: 'Akun tidak ditemukan.' });
    if (!target.email_verified_at) return json(response, 409, { error: 'Akun belum memverifikasi email.' });
    db.prepare('UPDATE users SET active=1,updated_at=? WHERE id=?').run(nowIso(), id);
    const reset = await sendResetEmail(target);
    db.prepare('UPDATE users SET must_reset_password=1 WHERE id=?').run(id);
    audit(user, 'account.activated_by_admin', 'user', id, ['active']);
    return json(response, 200, { user: userListRow(userById(id)), message: 'Akun diaktifkan. Tautan untuk membuat kata sandi telah dikirim ke email pegawai.', developmentLink: reset.developmentLink });
  }

  if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/deactivate$/.test(route)) {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const target = userById(id);
    if (!target) return json(response, 404, { error: 'Akun tidak ditemukan.' });
    if (target.role === 'admin' && target.id === user.id) return json(response, 409, { error: 'Admin tidak dapat menonaktifkan akun sendiri.' });
    db.prepare('UPDATE users SET active=0,updated_at=? WHERE id=?').run(nowIso(), id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    audit(user, 'account.deactivated_by_admin', 'user', id, ['active']);
    return json(response, 200, { user: userListRow(userById(id)) });
  }

  if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/password-reset$/.test(route)) {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const target = userById(id);
    if (!target || !target.email_verified_at) return json(response, 404, { error: 'Akun terverifikasi tidak ditemukan.' });
    const result = await sendResetEmail(target);
    db.prepare('UPDATE users SET must_reset_password=1,updated_at=? WHERE id=?').run(nowIso(), id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    audit(user, 'password.reset_started_by_admin', 'user', id, ['password']);
    return json(response, 200, { message: 'Tautan reset dikirim ke email pemulihan pegawai.', developmentLink: result.developmentLink });
  }

  if (method === 'GET' && route === '/api/admin/audit') {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || 100)));
    const rows = db.prepare(`SELECT a.*,u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.id DESC LIMIT ?`).all(limit);
    return json(response, 200, { entries: rows.map((row) => ({ id: row.id, actor: row.actor_username, actorName: row.actor_name || row.actor_username, actorRole: row.actor_role, action: row.action, entityType: row.entity_type, entityId: row.entity_id, fields: JSON.parse(row.changed_fields_json), createdAt: row.created_at })) });
  }

  if (method === 'GET' && route === '/api/admin/holidays') {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const year = Number(url.searchParams.get('year') || todayInJakarta().slice(0, 4));
    const rows = db.prepare('SELECT date,name,kind,source,updated_at FROM holidays WHERE date LIKE ? ORDER BY date').all(`${year}-%`);
    return json(response, 200, { holidays: rows, seedSource: holidaySeed.source });
  }

  if (method === 'PUT' && route === '/api/admin/holidays') {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const body = await readBody(request); const rows = Array.isArray(body.holidays) ? body.holidays : [body];
    if (!rows.length || rows.length > 500) return json(response, 400, { error: 'Daftar hari libur tidak valid.' });
    const statement = db.prepare(`INSERT INTO holidays (date,name,kind,source,updated_by_user_id,updated_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT(date) DO UPDATE SET name=excluded.name,kind=excluded.kind,source='admin',updated_by_user_id=excluded.updated_by_user_id,updated_at=excluded.updated_at`);
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const item of rows) {
        const date = String(item.date ?? ''); const name = String(item.name ?? '').trim(); const kind = item.kind === 'closure' ? 'closure' : 'national';
        const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
        if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || !name || name.length > 200) throw Object.assign(new Error('Tanggal atau nama hari libur tidak valid.'), { status: 400 });
        statement.run(date, name, kind, 'admin', user.id, nowIso());
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      return json(response, error.status || 400, { error: error.message });
    }
    audit(user, 'holiday.calendar_updated', 'holiday_calendar', String(new Date().getFullYear()), ['holidays']);
    return json(response, 200, { updated: rows.length });
  }

  if (method === 'DELETE' && /^\/api\/admin\/holidays\/\d{4}-\d{2}-\d{2}$/.test(route)) {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const date = route.split('/').pop(); const existing = db.prepare('SELECT date FROM holidays WHERE date=?').get(date);
    if (!existing) return json(response, 404, { error: 'Hari libur tidak ditemukan.' });
    db.prepare('DELETE FROM holidays WHERE date=?').run(date);
    audit(user, 'holiday.removed', 'holiday_calendar', date, ['date']);
    return json(response, 200, { deleted: true });
  }

  if (method === 'POST' && /^\/api\/admin\/drafts\/[^/]+\/restore$/.test(route)) {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const row = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
    if (!row) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    db.prepare('UPDATE drafts SET hidden=0,hidden_at=NULL,restore_requested=0,restored_at=?,updated_at=? WHERE id=?').run(nowIso(), nowIso(), id);
    audit(user, 'draft.restored_by_admin', 'draft', id, ['hidden']);
    return json(response, 200, { draft: draftRow(db.prepare('SELECT * FROM drafts WHERE id=?').get(id)) });
  }

  if (method === 'DELETE' && /^\/api\/admin\/drafts\/[^/]+$/.test(route)) {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const row = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
    if (!row) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    db.prepare('INSERT INTO audit_log (actor_user_id,actor_username,actor_role,action,entity_type,entity_id,changed_fields_json,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(user.id, user.username, user.role, 'draft.permanently_deleted_by_admin', 'draft', id, JSON.stringify(['owner_user_id','report_data']), nowIso());
    db.prepare('DELETE FROM drafts WHERE id=?').run(id);
    return json(response, 200, { deleted: true });
  }

  if (method === 'GET' && route === '/api/admin/drafts') {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    refreshHiddenDrafts();
    const rows = db.prepare(`SELECT d.*,u.username,u.name FROM drafts d JOIN users u ON u.id=d.owner_user_id ORDER BY d.updated_at DESC`).all();
    return json(response, 200, { drafts: rows.map((row) => draftRow(row, { username: row.username, name: row.name })) });
  }

  if (method === 'GET' && /^\/api\/admin\/drafts\/[^/]+\/audit$/.test(route)) {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4];
    const rows = db.prepare('SELECT * FROM audit_log WHERE entity_type="draft" AND entity_id=? ORDER BY id DESC LIMIT 100').all(id);
    return json(response, 200, { entries: rows.map((row) => ({ id: row.id, actor: row.actor_username, actorRole: row.actor_role, action: row.action, fields: JSON.parse(row.changed_fields_json), createdAt: row.created_at })) });
  }

  if (method === 'GET' && route === '/api/admin/health') {
    const user = requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    return json(response, 200, { users: db.prepare('SELECT count(*) AS n FROM users').get().n, drafts: db.prepare('SELECT count(*) AS n FROM drafts').get().n, openConflicts: db.prepare("SELECT count(*) AS n FROM draft_conflicts WHERE status='open'").get().n, holidays: db.prepare('SELECT count(*) AS n FROM holidays').get().n });
  }

  json(response, 404, { error: 'Rute tidak ditemukan.' });
}

const server = http.createServer((request, response) => {
  void handle(request, response).catch((error) => {
    console.error('[SIMPEL API]', error.stack || error.message);
    if (!response.headersSent) json(response, error.status || 500, { error: error.status ? error.message : 'Terjadi kesalahan pada server.' });
    else response.end();
  });
});

server.listen(port, host, () => console.info(`SIMPEL API listening on http://${host}:${port}`));

for (const signal of ['SIGINT','SIGTERM']) {
  process.on(signal, () => {
    server.close(() => { db.close(); process.exit(0); });
    setTimeout(() => process.exit(1), 5_000).unref();
  });
}

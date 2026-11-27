const http = require('node:http');
const crypto = require('node:crypto');
const { Buffer } = require('node:buffer');
const nodemailer = require('nodemailer');
const store = require('./firestore-store.cjs');
const { isPastDeadline, parseReportDate, reportDeadline, todayInJakarta } = require('./business-days.cjs');
const holidaySeed = require('./holidays.json');

const port = Number(process.env.SIMPEL_PORT || 4000);
const host = process.env.SIMPEL_HOST || '0.0.0.0';
const appUrl = (process.env.SIMPEL_PUBLIC_URL || 'http://localhost:8081').replace(/\/$/, '');
const isProduction = process.env.NODE_ENV === 'production';
const allowedOrigins = new Set((process.env.SIMPEL_WEB_ORIGINS || 'http://localhost:8081,http://127.0.0.1:8081').split(',').map((value) => value.trim()).filter(Boolean));
const maxBodyBytes = 1_500_000;
const sessionDays = 7;
const rateBuckets = new Map();

function makeMailer() {
  const mailHost = process.env.SIMPEL_SMTP_HOST;
  const mailPort = process.env.SIMPEL_SMTP_PORT;
  const mailUser = process.env.SIMPEL_SMTP_USER;
  const mailPassword = process.env.SIMPEL_SMTP_PASSWORD;
  const mailSecure = process.env.SIMPEL_SMTP_SECURE;
  if (!mailHost) return null;
  return nodemailer.createTransport({
    host: mailHost,
    port: Number(mailPort || 587),
    secure: mailSecure === 'true',
    auth: mailUser ? { user: mailUser, pass: mailPassword || '' } : undefined,
    tls: { minVersion: 'TLSv1.2' },
  });
}
const mailer = makeMailer();

function nowIso() { return new Date().toISOString(); }
function makeId() { return crypto.randomUUID(); }
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function passwordPolicy(password) { return typeof password === 'string' && password.length >= 12 && password.length <= 256; }

function matchesLegacyPassword(password, stored) {
  try {
    const [scheme, saltText, hashText] = String(stored).split('$');
    if (scheme !== 'scrypt' || !saltText || !hashText) return false;
    const expected = Buffer.from(hashText, 'base64url');
    const actual = crypto.scryptSync(password, Buffer.from(saltText, 'base64url'), expected.length, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch { return false; }
}

function authErrorCode(error) { return String(error.firebaseCode || error.code || '').split(' ')[0]; }

async function firebaseAuthRequest(method, body) {
  const apiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!apiKey) throw new Error('FIREBASE_WEB_API_KEY belum diatur untuk Firebase Authentication.');
  const result = await fetch(`https://identitytoolkit.googleapis.com/v1/${method}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const payload = await result.json().catch(() => ({}));
  if (!result.ok) {
    const code = String(payload.error?.message || 'AUTH_ERROR').split(' ')[0];
    throw Object.assign(new Error(code), { firebaseCode: code, status: result.status });
  }
  return payload;
}

function firebaseActionCodeLink(firebaseLink, route) {
  const code = new URL(firebaseLink).searchParams.get('oobCode');
  if (!code) throw new Error('Firebase tidak mengembalikan kode tindakan email.');
  return `${appUrl}${route}?oobCode=${encodeURIComponent(code)}`;
}

function safeUser(row) {
  return {
    id: row.id, username: row.username, email: row.email, name: row.name,
    nip: row.nip, position: row.position, role: row.role,
    emailVerified: Boolean(row.email_verified_at), active: Boolean(row.active),
    mustResetPassword: Boolean(row.must_reset_password),
  };
}

function userListRow(row) { return { ...safeUser(row), createdAt: row.created_at, updatedAt: row.updated_at }; }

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

function assertSafeDraft(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Isi draft tidak valid.'), { status: 400 });
  const copy = JSON.parse(JSON.stringify(body));
  if (typeof copy.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(copy.id)) throw Object.assign(new Error('ID draft tidak valid.'), { status: 400 });
  if (!Array.isArray(copy.activities) || copy.activities.length > 1000) throw Object.assign(new Error('Rincian kegiatan tidak valid.'), { status: 400 });
  if (Buffer.byteLength(JSON.stringify(copy), 'utf8') > 900_000) throw Object.assign(new Error('Ukuran draft terlalu besar untuk disimpan.'), { status: 413 });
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

async function reportMeta(report) {
  const holidays = new Set((await store.listHolidays()).filter((item) => ['national', 'closure'].includes(item.kind)).map((item) => item.date));
  const tripEnd = parseReportDate(report.tripEnd);
  return {
    isComplete: reportIsComplete(report),
    tripEndDate: tripEnd ? tripEnd.toISOString().slice(0, 10) : null,
    deadlineDate: tripEnd ? reportDeadline(report.tripEnd, holidays, 3) : null,
  };
}

function draftRow(row, owner = null) {
  return {
    id: row.id, ownerUserId: row.owner_user_id,
    ownerUsername: owner?.username ?? null, ownerName: owner?.name ?? null,
    data: row.data, version: row.version, isComplete: Boolean(row.is_complete),
    tripEndDate: row.trip_end_date, deadlineDate: row.deadline_date,
    hidden: Boolean(row.hidden), hiddenAt: row.hidden_at,
    restoreRequested: Boolean(row.restore_requested), restoredAt: row.restored_at,
    updatedByUserId: row.updated_by_user_id, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

async function refreshHiddenDrafts() {
  const [holidays, drafts] = await Promise.all([store.listHolidays(), store.listIncompleteDrafts()]);
  const holidaySet = new Set(holidays.filter((item) => ['national', 'closure'].includes(item.kind)).map((item) => item.date));
  for (const draft of drafts) {
    if (draft.is_complete || draft.hidden || draft.restored_at) continue;
    const deadline = reportDeadline(draft.data.tripEnd, holidaySet, 3);
    if (deadline && isPastDeadline(deadline)) {
      await store.updateDraft(draft.id, { hidden: true, hidden_at: nowIso() });
      await store.audit(null, 'draft.hidden_after_deadline', 'draft', draft.id, ['hidden']);
    }
  }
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

async function sendVerificationEmail(user) {
  const firebaseLink = await store.auth.generateEmailVerificationLink(user.email, { url: appUrl });
  const link = firebaseActionCodeLink(firebaseLink, '/verify-email');
  return deliverEmail({ to: user.email, subject: 'Verifikasi email SIMPEL', text: `Buka tautan ini untuk memverifikasi email Anda: ${link}`, html: `<p>Verifikasi alamat email untuk akun SIMPEL:</p><p><a href="${escapeHtml(link)}">Verifikasi email</a></p>`, devLink: link });
}

async function sendResetEmail(user) {
  const firebaseLink = await store.auth.generatePasswordResetLink(user.email, { url: appUrl });
  const link = firebaseActionCodeLink(firebaseLink, '/reset-password');
  return deliverEmail({ to: user.email, subject: 'Atur ulang kata sandi SIMPEL', text: `Buka tautan ini untuk membuat kata sandi baru: ${link}`, html: `<p>Gunakan tautan ini untuk membuat kata sandi SIMPEL yang baru:</p><p><a href="${escapeHtml(link)}">Atur ulang kata sandi</a></p>`, devLink: link });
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

async function authenticatedUser(request) {
  const bearer = request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const raw = bearer || cookieToken(request);
  if (!raw) return null;
  let claims;
  try { claims = await store.auth.verifySessionCookie(raw, true); }
  catch { return null; }
  const session = await store.getSession(hashToken(raw));
  if (!session || session.user_id !== claims.uid || session.expires_at <= nowIso()) return null;
  const row = await store.getUser(claims.uid);
  if (!row || !row.active || !row.email_verified_at || !claims.email_verified) return null;
  return { ...safeUser(row), username: row.username, name: row.name, _rawToken: raw };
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

async function requireUser(request, response) {
  const user = await authenticatedUser(request);
  if (!user) { json(response, 401, { error: 'Sesi tidak valid. Silakan masuk kembali.', code: 'unauthorized' }); return null; }
  return user;
}

function requireAdmin(user, response) {
  if (!user || user.role !== 'admin') { json(response, 403, { error: 'Akses admin diperlukan.', code: 'forbidden' }); return false; }
  return true;
}

async function ownerInfo(draft) {
  const owner = await store.getUser(draft.owner_user_id);
  return owner ? { username: owner.username, name: owner.name } : null;
}

async function responseDraft(draft) { return draftRow(draft, await ownerInfo(draft)); }

async function handle(request, response) {
  if (!allowRequest(request, response)) return;
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  const route = url.pathname.replace(/\/$/, '') || '/';
  const method = request.method || 'GET';
  if (method === 'GET' && route === '/api/health') return json(response, 200, { status: 'ok', service: 'SIMPEL API', storage: 'firestore' });

  if (method === 'POST' && route === '/api/auth/register') {
    if (!rateLimit(request, response, 'register', 8, 60 * 60 * 1000)) return;
    const input = validateRegistration(await readBody(request));
    if (input.error) return json(response, 400, { error: input.error });
    const timestamp = nowIso(); const id = makeId();
    const record = { id, username: input.username, email: input.email, name: input.name, nip: input.nip, position: input.position, role: 'employee', email_verified_at: null, active: false, must_reset_password: false, created_at: timestamp, updated_at: timestamp };
    try {
      if (!await store.createUser(record, input.password)) return json(response, 409, { error: 'Username atau email sudah digunakan.' });
    } catch (error) {
      if (authErrorCode(error) === 'auth/email-already-exists') return json(response, 409, { error: 'Email sudah digunakan.' });
      throw error;
    }
    let mail;
    try { mail = await sendVerificationEmail(record); }
    catch (error) { await store.deleteUnverifiedUser(id); throw error; }
    await store.audit({ id, username: record.username, name: record.name, role: record.role }, 'account.registered', 'user', id, ['username','email','name']);
    return json(response, 201, { message: 'Akun dibuat. Verifikasi email, lalu tunggu admin mengaktifkan akun.', developmentLink: mail.developmentLink });
  }

  if (method === 'POST' && route === '/api/auth/resend-verification') {
    if (!rateLimit(request, response, 'resend-verification', 5, 60 * 60 * 1000)) return;
    const body = await readBody(request);
    const user = await store.getUserByIdentity(String(body.identity ?? '').trim());
    let developmentLink;
    if (user && !user.email_verified_at) {
      const authRecord = await store.auth.getUser(user.id).catch(() => null);
      if (authRecord && !authRecord.emailVerified) developmentLink = (await sendVerificationEmail(user)).developmentLink;
    }
    return json(response, 200, { message: 'Jika akun memerlukan verifikasi, tautan baru akan dikirim ke email pemulihannya.', developmentLink });
  }

  if ((method === 'GET' && route === '/api/auth/verify-email') || (method === 'POST' && route === '/api/auth/verify-email')) {
    const body = method === 'POST' ? await readBody(request) : {};
    const oobCode = String(method === 'GET' ? url.searchParams.get('oobCode') || '' : body.oobCode ?? '');
    if (!oobCode) return method === 'GET'
      ? html(response, 400, 'Tautan tidak lengkap', 'Buka tautan verifikasi dari email SIMPEL.')
      : json(response, 400, { error: 'Kode verifikasi tidak lengkap.' });
    let action;
    try { action = await firebaseAuthRequest('accounts:update', { oobCode }); }
    catch { return method === 'GET'
      ? html(response, 400, 'Tautan tidak berlaku', 'Tautan verifikasi sudah digunakan atau kedaluwarsa. Minta kirim ulang email verifikasi.')
      : json(response, 400, { error: 'Tautan verifikasi sudah digunakan atau kedaluwarsa.' }); }
    const user = await store.getUser(action.localId);
    if (!user) return method === 'GET'
      ? html(response, 400, 'Akun tidak ditemukan', 'Akun SIMPEL untuk tautan ini tidak ditemukan.')
      : json(response, 400, { error: 'Akun SIMPEL untuk tautan ini tidak ditemukan.' });
    if (!user.email_verified_at) await store.updateUser(user.id, { email_verified_at: nowIso(), updated_at: nowIso() });
    if (!user.email_verified_at) await store.audit({ id: user.id, username: user.username, name: user.name, role: user.role }, 'account.email_verified', 'user', user.id, ['emailVerified']);
    return method === 'GET'
      ? html(response, 200, 'Email terverifikasi', 'Email Anda sudah terverifikasi. Akun menunggu aktivasi admin kantor sebelum dapat digunakan.')
      : json(response, 200, { message: 'Email berhasil diverifikasi. Akun menunggu aktivasi admin kantor.' });
  }

  if (method === 'POST' && route === '/api/auth/login') {
    if (!rateLimit(request, response, 'login', 12, 15 * 60 * 1000)) return;
    const body = await readBody(request); const identity = String(body.username ?? '').trim();
    let user = await store.getUserByIdentity(identity);
    if (!user) return json(response, 401, { error: 'Username/email atau kata sandi tidak cocok.', code: 'invalid_credentials' });
    const password = String(body.password ?? '');
    let authAccountExists = true;
    try { await store.auth.getUser(user.id); }
    catch (error) {
      if (authErrorCode(error) === 'auth/user-not-found') authAccountExists = false;
      else throw error;
    }
    if (!authAccountExists && user.password_hash && matchesLegacyPassword(password, user.password_hash)) {
      await store.auth.createUser({ uid: user.id, email: user.email, password, displayName: user.name, emailVerified: Boolean(user.email_verified_at), disabled: false });
      await store.removeLegacyPasswordHash(user.id);
      user.password_hash = undefined;
    }
    let signedIn;
    try { signedIn = await firebaseAuthRequest('accounts:signInWithPassword', { email: user.email, password, returnSecureToken: true }); }
    catch (error) {
      const code = authErrorCode(error);
      if (code === 'USER_DISABLED') return json(response, 403, { error: 'Akun menunggu aktivasi admin kantor.', code: 'account_not_active' });
      if (['EMAIL_NOT_FOUND','INVALID_PASSWORD','INVALID_LOGIN_CREDENTIALS','INVALID_CREDENTIAL'].includes(code)) return json(response, 401, { error: 'Username/email atau kata sandi tidak cocok.', code: 'invalid_credentials' });
      throw error;
    }
    if (signedIn.localId !== user.id) return json(response, 401, { error: 'Username/email atau kata sandi tidak cocok.', code: 'invalid_credentials' });
    const authRecord = await store.auth.getUser(signedIn.localId);
    if (!authRecord.emailVerified) return json(response, 403, { error: 'Verifikasi email sebelum masuk.', code: 'email_not_verified' });
    if (!user.email_verified_at) user = await store.updateUser(user.id, { email_verified_at: nowIso(), updated_at: nowIso() });
    if (!user.active) return json(response, 403, { error: 'Akun menunggu aktivasi admin kantor.', code: 'account_not_active' });
    if (user.must_reset_password) return json(response, 403, { error: 'Atur ulang kata sandi melalui tautan email sebelum masuk.', code: 'password_reset_required' });
    const expires = new Date(Date.now() + sessionDays * 86_400_000).toISOString();
    const token = await store.auth.createSessionCookie(signedIn.idToken, { expiresIn: sessionDays * 86_400_000 });
    await store.createSession(hashToken(token), user.id, expires);
    await store.audit({ id: user.id, username: user.username, name: user.name, role: user.role }, 'session.login', 'user', user.id, []);
    if (request.headers['x-simpel-client'] === 'native') return json(response, 200, { user: safeUser(user), accessToken: token, expiresAt: expires });
    sendCookie(response, token);
    return json(response, 200, { user: safeUser(user), expiresAt: expires });
  }

  if (method === 'POST' && route === '/api/auth/logout') {
    const current = await authenticatedUser(request);
    if (current) {
      await store.deleteSession(hashToken(current._rawToken));
      await store.audit(current, 'session.logout', 'user', current.id, []);
    }
    clearCookie(response);
    return json(response, 200, { ok: true });
  }

  if (method === 'GET' && route === '/api/auth/me') {
    const user = await requireUser(request, response); if (!user) return;
    return json(response, 200, { user: { ...user, _rawToken: undefined } });
  }

  if (method === 'POST' && route === '/api/auth/profile') {
    const user = await requireUser(request, response); if (!user) return;
    const body = await readBody(request);
    const name = String(body.name ?? '').trim(); const nip = String(body.nip ?? '').trim() || '-'; const position = String(body.position ?? '').trim();
    if (!name || name.length > 160 || nip.length > 40 || position.length > 160) return json(response, 400, { error: 'Periksa kembali nama, NIP, dan jabatan.' });
    const before = await store.getUser(user.id); const timestamp = nowIso();
    await store.auth.updateUser(user.id, { displayName: name });
    const updated = await store.updateUser(user.id, { name, nip, position, updated_at: timestamp });
    const fields = ['name','nip','position'].filter((field) => before[field] !== ({ name, nip, position })[field]);
    if (fields.length) await store.audit(user, 'account.profile_updated', 'user', user.id, fields);
    return json(response, 200, { user: safeUser(updated) });
  }

  if (method === 'POST' && route === '/api/auth/forgot-password') {
    if (!rateLimit(request, response, 'forgot', 8, 60 * 60 * 1000)) return;
    const body = await readBody(request); const email = String(body.email ?? '').trim().toLowerCase();
    const user = await store.getUserByEmail(email);
    let developmentLink;
    if (user?.email_verified_at) {
      const sent = await sendResetEmail(user);
      developmentLink = sent.developmentLink;
      await store.updateUser(user.id, { must_reset_password: true, updated_at: nowIso() });
      await store.audit({ id: user.id, username: user.username, name: user.name, role: user.role }, 'password.reset_requested', 'user', user.id, []);
    }
    return json(response, 200, { message: 'Jika email terdaftar dan terverifikasi, tautan pengaturan ulang akan dikirim.', developmentLink });
  }

  if (method === 'POST' && route === '/api/auth/reset-password') {
    if (!rateLimit(request, response, 'reset', 8, 15 * 60 * 1000)) return;
    const body = await readBody(request); const oobCode = String(body.oobCode ?? ''); const password = String(body.password ?? '');
    if (!passwordPolicy(password)) return json(response, 400, { error: 'Kata sandi harus memiliki minimal 12 karakter.' });
    if (!oobCode) return json(response, 400, { error: 'Kode pengaturan ulang tidak lengkap.' });
    let action;
    try { action = await firebaseAuthRequest('accounts:resetPassword', { oobCode, newPassword: password }); }
    catch (error) {
      const code = authErrorCode(error);
      return json(response, 400, { error: code === 'WEAK_PASSWORD' ? 'Kata sandi harus memiliki minimal 12 karakter.' : 'Tautan pengaturan ulang tidak berlaku atau kedaluwarsa.' });
    }
    const user = await store.getUserByEmail(action.email);
    if (!user) return json(response, 400, { error: 'Akun SIMPEL untuk tautan ini tidak ditemukan.' });
    await store.auth.revokeRefreshTokens(user.id);
    await store.updateUser(user.id, { must_reset_password: false, updated_at: nowIso() });
    await store.deleteSessionsForUser(user.id);
    await store.audit({ id: user.id, username: user.username, name: user.name, role: user.role }, 'password.reset_completed', 'user', user.id, ['password']);
    return json(response, 200, { message: 'Kata sandi berhasil diubah. Silakan masuk kembali.' });
  }

  if (method === 'GET' && route === '/api/drafts/hidden') {
    const user = await requireUser(request, response); if (!user) return;
    await refreshHiddenDrafts();
    const rows = (await store.listDrafts(user.id)).filter((row) => row.hidden);
    return json(response, 200, { drafts: rows.map((row) => ({ id: row.id, title: row.data.employeeName || 'Laporan tanpa nama', purpose: row.data.purpose || '', deadlineDate: row.deadline_date, hiddenAt: row.hidden_at, restoreRequested: Boolean(row.restore_requested) })) });
  }

  if (method === 'POST' && /^\/api\/drafts\/[^/]+\/request-restore$/.test(route)) {
    const user = await requireUser(request, response); if (!user) return;
    const id = route.split('/')[3]; const row = await store.getDraft(id);
    if (!row || row.owner_user_id !== user.id || !row.hidden) return json(response, 404, { error: 'Draft tersembunyi tidak ditemukan.' });
    await store.updateDraft(id, { restore_requested: true });
    await store.audit(user, 'draft.restore_requested', 'draft', id, ['restoreRequested']);
    return json(response, 200, { message: 'Permintaan pemunculan draft sudah dikirim kepada admin kantor.' });
  }

  if (method === 'GET' && route === '/api/conflicts') {
    const user = await requireUser(request, response); if (!user) return;
    const rows = await store.listConflicts(null, true);
    const visible = user.role === 'admin' ? rows : rows.filter((row) => row.owner_user_id === user.id);
    const conflicts = await Promise.all(visible.map(async (row) => {
      const [draft, actor, serverVersion] = await Promise.all([store.getDraft(row.draft_id), store.getUser(row.client_actor_user_id), store.getDraftVersions(row.draft_id)]);
      return { id: row.id, draftId: row.draft_id, ownerUserId: row.owner_user_id || draft?.owner_user_id, baseVersion: row.base_version, serverVersion: row.server_version, serverData: serverVersion.find((item) => item.version === row.server_version)?.data || draft?.data, localVersion: row.client_data, actorUsername: actor?.username || '', createdAt: row.created_at };
    }));
    return json(response, 200, { conflicts: conflicts.filter((item) => item.serverData) });
  }

  if (method === 'POST' && /^\/api\/drafts\/[^/]+\/reconcile$/.test(route)) {
    const user = await requireUser(request, response); if (!user) return;
    const id = route.split('/')[3]; const body = await readBody(request); const report = assertSafeDraft(body.report);
    if (report.id !== id) return json(response, 400, { error: 'ID draft tidak sesuai.' });
    const result = await store.createReconcileConflict({ id, report, baseVersion: Number(body.baseVersion) || 0, actor: user, previousConflictId: String(body.previousConflictId ?? '') });
    if (result.kind === 'missing' || result.kind === 'not_found') return json(response, 404, { error: 'Draft tidak ditemukan.' });
    if (result.kind === 'existing') return json(response, 200, { conflictId: result.conflictId, serverVersion: result.serverVersion, draft: await responseDraft(result.draft), localVersion: result.localVersion });
    return json(response, 201, { conflictId: result.conflictId, serverVersion: result.serverVersion, draft: await responseDraft(result.draft), localVersion: report });
  }

  if (method === 'GET' && route === '/api/drafts') {
    const user = await requireUser(request, response); if (!user) return;
    await refreshHiddenDrafts();
    const rows = (await store.listDrafts(user.role === 'admin' ? null : user.id)).filter((row) => user.role === 'admin' || !row.hidden);
    const drafts = await Promise.all(rows.map(responseDraft));
    return json(response, 200, { drafts });
  }

  if (method === 'POST' && route === '/api/drafts/sync') {
    const user = await requireUser(request, response); if (!user) return;
    const body = await readBody(request); const report = assertSafeDraft(body.report);
    const id = String(body.id ?? report.id);
    if (id !== report.id) return json(response, 400, { error: 'ID draft tidak sesuai.' });
    const baseVersion = Number.isInteger(body.baseVersion) ? body.baseVersion : 0;
    const ownerId = user.role === 'admin' && body.ownerUserId ? String(body.ownerUserId) : user.id;
    if (user.role !== 'admin' && ownerId !== user.id) return json(response, 403, { error: 'Pemilik draft tidak valid.' });
    if (!await store.getUser(ownerId)) return json(response, 403, { error: 'Pemilik draft tidak valid.' });
    const meta = await reportMeta(report);
    const result = await store.syncDraft({ id, ownerId, report, baseVersion, actor: user, meta });
    if (result.kind === 'missing') return json(response, 409, { code: 'missing_on_server', error: 'Draft lokal memiliki versi server yang sudah tidak ditemukan. Salinan lokal tetap tersimpan.', local: report });
    if (result.kind === 'invalid_owner') return json(response, 403, { error: 'Pemilik draft tidak valid.' });
    if (result.kind === 'not_found') return json(response, 404, { error: 'Draft tidak ditemukan.' });
    if (result.kind === 'hidden') return json(response, 410, { code: 'hidden', error: 'Draft sudah disembunyikan. Minta admin menampilkannya kembali.' });
    if (result.kind === 'conflict') return json(response, 409, { code: 'version_conflict', error: 'Ada perubahan lain pada draft. Kedua versi sudah disimpan untuk ditinjau.', conflictId: result.conflictId, draft: await responseDraft(result.draft), serverVersion: result.serverVersion, localVersion: report });
    return json(response, result.kind === 'created' ? 201 : 200, { draft: await responseDraft(result.draft), version: result.version, synced: true });
  }

  if (method === 'GET' && /^\/api\/drafts\/[^/]+\/conflicts$/.test(route)) {
    const user = await requireUser(request, response); if (!user) return;
    const id = route.split('/')[3]; const draft = await store.getDraft(id);
    if (!draft || (user.role !== 'admin' && draft.owner_user_id !== user.id)) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    const conflicts = await store.listConflicts(id, true);
    const mapped = await Promise.all(conflicts.map(async (row) => ({ id: row.id, baseVersion: row.base_version, serverVersion: row.server_version, localVersion: row.client_data, actorUsername: (await store.getUser(row.client_actor_user_id))?.username || '', createdAt: row.created_at })));
    return json(response, 200, { conflicts: mapped, serverDraft: await responseDraft(draft) });
  }

  if (method === 'POST' && /^\/api\/drafts\/[^/]+\/resolve$/.test(route)) {
    const user = await requireUser(request, response); if (!user) return;
    const id = route.split('/')[3]; const body = await readBody(request); const strategy = body.strategy;
    if (!['server','client','merged'].includes(strategy)) return json(response, 400, { error: 'Pilihan versi tidak valid.' });
    const conflicts = await store.listConflicts(id, true); const conflict = conflicts.find((item) => item.id === String(body.conflictId ?? ''));
    if (!conflict) return json(response, 404, { error: 'Konflik tidak ditemukan atau sudah diselesaikan.' });
    const report = strategy === 'server' ? null : assertSafeDraft(strategy === 'merged' ? body.report : conflict.client_data);
    if (report && report.id !== id) return json(response, 400, { error: 'ID draft tidak sesuai.' });
    const meta = report ? await reportMeta(report) : null;
    const result = await store.resolveConflict({ id, conflictId: conflict.id, actor: user, strategy, report, meta });
    if (result.kind === 'not_found') return json(response, 404, { error: 'Draft tidak ditemukan.' });
    if (result.kind === 'conflict_not_found') return json(response, 404, { error: 'Konflik tidak ditemukan atau sudah diselesaikan.' });
    if (result.kind === 'stale') return json(response, 409, { error: 'Draft berubah lagi sejak konflik dibuka. Sinkronkan ulang sebelum memilih versi.' });
    return json(response, 200, { draft: await responseDraft(result.draft), version: result.version, strategy, synced: true });
  }

  if (method === 'GET' && route === '/api/admin/users') {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    return json(response, 200, { users: (await store.listUsers()).map(userListRow) });
  }

  if (method === 'POST' && route === '/api/admin/users') {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const body = await readBody(request); const input = validateRegistration({ ...body, password: body.password || crypto.randomBytes(24).toString('base64url') });
    if (input.error) return json(response, 400, { error: input.error });
    const timestamp = nowIso(); const id = makeId();
    const record = { id, username: input.username, email: input.email, name: input.name, nip: input.nip, position: input.position, role: 'employee', email_verified_at: null, active: false, must_reset_password: true, created_at: timestamp, updated_at: timestamp };
    try {
      if (!await store.createUser(record, input.password)) return json(response, 409, { error: 'Username atau email sudah digunakan.' });
    } catch (error) {
      if (authErrorCode(error) === 'auth/email-already-exists') return json(response, 409, { error: 'Email sudah digunakan.' });
      throw error;
    }
    let mail;
    try { mail = await sendVerificationEmail(record); }
    catch (error) { await store.deleteUnverifiedUser(id); throw error; }
    await store.audit(user, 'account.created_by_admin', 'user', id, ['username','email','name']);
    return json(response, 201, { user: userListRow(record), message: 'Akun dibuat. Pegawai perlu memverifikasi email sebelum dapat diaktifkan.', developmentLink: mail.developmentLink });
  }

  if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/activate$/.test(route)) {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const target = await store.getUser(id);
    if (!target) return json(response, 404, { error: 'Akun tidak ditemukan.' });
    if (!target.email_verified_at) return json(response, 409, { error: 'Akun belum memverifikasi email.' });
    const reset = await sendResetEmail(target);
    await store.auth.updateUser(id, { disabled: false });
    const updated = await store.updateUser(id, { active: true, must_reset_password: true, updated_at: nowIso() });
    await store.audit(user, 'account.activated_by_admin', 'user', id, ['active']);
    return json(response, 200, { user: userListRow(updated), message: 'Akun diaktifkan. Tautan untuk membuat kata sandi telah dikirim ke email pegawai.', developmentLink: reset.developmentLink });
  }

  if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/deactivate$/.test(route)) {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const target = await store.getUser(id);
    if (!target) return json(response, 404, { error: 'Akun tidak ditemukan.' });
    if (target.role === 'admin' && target.id === user.id) return json(response, 409, { error: 'Admin tidak dapat menonaktifkan akun sendiri.' });
    await store.auth.updateUser(id, { disabled: true });
    await store.auth.revokeRefreshTokens(id);
    const updated = await store.updateUser(id, { active: false, updated_at: nowIso() });
    await store.deleteSessionsForUser(id); await store.audit(user, 'account.deactivated_by_admin', 'user', id, ['active']);
    return json(response, 200, { user: userListRow(updated) });
  }

  if (method === 'POST' && /^\/api\/admin\/users\/[^/]+\/password-reset$/.test(route)) {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const target = await store.getUser(id);
    if (!target || !target.email_verified_at) return json(response, 404, { error: 'Akun terverifikasi tidak ditemukan.' });
    const result = await sendResetEmail(target);
    await store.updateUser(id, { must_reset_password: true, updated_at: nowIso() });
    await store.auth.revokeRefreshTokens(id);
    await store.deleteSessionsForUser(id); await store.audit(user, 'password.reset_started_by_admin', 'user', id, ['password']);
    return json(response, 200, { message: 'Tautan reset dikirim ke email pemulihan pegawai.', developmentLink: result.developmentLink });
  }

  if (method === 'GET' && route === '/api/admin/audit') {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || 100)));
    const entries = (await store.listAudit(limit)).map((row) => ({ id: row.id, actor: row.actor_username, actorName: row.actor_name || row.actor_username, actorRole: row.actor_role, action: row.action, entityType: row.entity_type, entityId: row.entity_id, fields: row.changed_fields || [], createdAt: row.created_at }));
    return json(response, 200, { entries });
  }

  if (method === 'GET' && route === '/api/admin/holidays') {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const year = Number(url.searchParams.get('year') || todayInJakarta().slice(0, 4));
    const holidays = (await store.listHolidays()).filter((row) => row.date.startsWith(`${year}-`));
    return json(response, 200, { holidays, seedSource: holidaySeed.source });
  }

  if (method === 'PUT' && route === '/api/admin/holidays') {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const body = await readBody(request); const rows = Array.isArray(body.holidays) ? body.holidays : [body];
    if (!rows.length || rows.length > 500) return json(response, 400, { error: 'Daftar hari libur tidak valid.' });
    const normalized = [];
    for (const item of rows) {
      const date = String(item.date ?? ''); const name = String(item.name ?? '').trim(); const kind = item.kind === 'closure' ? 'closure' : 'national';
      const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
      if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || !name || name.length > 200) return json(response, 400, { error: 'Tanggal atau nama hari libur tidak valid.' });
      normalized.push({ date, name, kind });
    }
    await store.saveHolidays(normalized, user);
    await store.audit(user, 'holiday.calendar_updated', 'holiday_calendar', String(new Date().getFullYear()), ['holidays']);
    return json(response, 200, { updated: normalized.length });
  }

  if (method === 'DELETE' && /^\/api\/admin\/holidays\/\d{4}-\d{2}-\d{2}$/.test(route)) {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const date = route.split('/').pop();
    if (!await store.deleteHoliday(date)) return json(response, 404, { error: 'Hari libur tidak ditemukan.' });
    await store.audit(user, 'holiday.removed', 'holiday_calendar', date, ['date']);
    return json(response, 200, { deleted: true });
  }

  if (method === 'POST' && /^\/api\/admin\/drafts\/[^/]+\/restore$/.test(route)) {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4]; const row = await store.getDraft(id);
    if (!row) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    const timestamp = nowIso();
    const updated = await store.updateDraft(id, { hidden: false, hidden_at: null, restore_requested: false, restored_at: timestamp });
    await store.audit(user, 'draft.restored_by_admin', 'draft', id, ['hidden']);
    return json(response, 200, { draft: await responseDraft(updated) });
  }

  if (method === 'DELETE' && /^\/api\/admin\/drafts\/[^/]+$/.test(route)) {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4];
    if (!await store.getDraft(id)) return json(response, 404, { error: 'Draft tidak ditemukan.' });
    await store.audit(user, 'draft.permanently_deleted_by_admin', 'draft', id, ['owner_user_id','report_data']);
    await store.deleteDraft(id);
    return json(response, 200, { deleted: true });
  }

  if (method === 'GET' && route === '/api/admin/drafts') {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    await refreshHiddenDrafts();
    const drafts = await Promise.all((await store.listDrafts()).map(responseDraft));
    return json(response, 200, { drafts });
  }

  if (method === 'GET' && /^\/api\/admin\/drafts\/[^/]+\/audit$/.test(route)) {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    const id = route.split('/')[4];
    const entries = (await store.listAudit(100, id)).filter((row) => row.entity_type === 'draft').map((row) => ({ id: row.id, actor: row.actor_username, actorRole: row.actor_role, action: row.action, fields: row.changed_fields || [], createdAt: row.created_at }));
    return json(response, 200, { entries });
  }

  if (method === 'GET' && route === '/api/admin/health') {
    const user = await requireUser(request, response); if (!user || !requireAdmin(user, response)) return;
    return json(response, 200, await store.counts());
  }

  return json(response, 404, { error: 'Rute tidak ditemukan.' });
}

async function start() {
  await store.ensureHolidaySeed();
  const server = http.createServer((request, response) => {
    void handle(request, response).catch((error) => {
      console.error('[SIMPEL API]', error.stack || error.message);
      if (!response.headersSent) json(response, error.status || 500, { error: error.status ? error.message : 'Terjadi kesalahan pada server.' });
      else response.end();
    });
  });
  server.listen(port, host, () => console.info(`SIMPEL Firestore API listening on http://${host}:${port}`));
  for (const signal of ['SIGINT','SIGTERM']) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(1), 5_000).unref();
    });
  }
  return server;
}

if (require.main === module) start().catch((error) => {
  console.error('[SIMPEL API startup]', error.message);
  process.exitCode = 1;
});

module.exports = { handle, start };

const crypto = require('node:crypto');
const store = require('./firestore-store.cjs');

async function main() {
  const username = String(process.env.SIMPEL_BOOTSTRAP_ADMIN_USERNAME || '').trim().toLowerCase();
  const email = String(process.env.SIMPEL_BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.SIMPEL_BOOTSTRAP_ADMIN_PASSWORD || '');
  const name = String(process.env.SIMPEL_BOOTSTRAP_ADMIN_NAME || '').trim();
  if (!username || !email || !name || password.length < 12) {
    throw new Error('Atur SIMPEL_BOOTSTRAP_ADMIN_USERNAME, EMAIL, NAME, dan PASSWORD (minimal 12 karakter) pada .env sebelum bootstrap.');
  }
  if ((await store.listUsers()).some((user) => user.role === 'admin')) throw new Error('Admin sudah ada. Gunakan panel admin untuk mengelola akun berikutnya.');
  const timestamp = new Date().toISOString();
  const id = crypto.randomUUID();
  const created = await store.createUser({
    id, username, email, name, nip: '-', position: 'Admin kantor',
    role: 'admin', email_verified_at: timestamp, active: true, must_reset_password: false,
    created_at: timestamp, updated_at: timestamp,
  }, password);
  if (!created) throw new Error('Username atau email sudah digunakan.');
  await store.audit({ username: 'system', name: 'system', role: 'system' }, 'account.bootstrap_admin_created', 'user', id, ['role','active','emailVerified']);
  await store.ensureHolidaySeed();
  console.info(`Admin SIMPEL dibuat: ${username}. Simpan kredensial dari .env dengan aman, lalu hapus variabel bootstrap.`);
}

main().catch((error) => {
  console.error(`[SIMPEL bootstrap] ${error.message}`);
  process.exitCode = 1;
});

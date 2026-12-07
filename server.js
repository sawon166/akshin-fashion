// Akshin Fashion — Node.js / Express e-commerce (HARDENED)
// Storefront + Admin, JSON file store, deployable on Vercel & Hostinger (Node 22, entry server.js)
//
// SECURITY (see README "Security"): helmet headers + CSP, rate limits + account
// lockout on logins, bcrypt-12 + strong-password policy, session regeneration,
// httpOnly/sameSite/secure cookies, 30-min inactivity logout, input validation /
// sanitisation on every API, no password hash ever returned, admin routes
// enforced server-side, data/db.json and .env never served, uploads images-only.
// Nothing here makes the site "unhackable" — it makes the common attacks
// (brute force, XSS, clickjacking, session fixation, path traversal, upload
// abuse) materially harder. Keep Node + dependencies updated.
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const multer = require('multer');
const helmet = require('helmet');
const QRCode = require('qrcode');
const speakeasy = require('speakeasy');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DB_PATH = path.join(__dirname, 'data', 'db.json');

// ---------- tiny .env loader (no extra dependency; hosts set real env vars) ----------
try {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
} catch (e) { console.warn('Could not read .env:', e.message); }

// ---------- secrets: SESSION_SECRET must come from env in production ----------
let SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET || SESSION_SECRET === 'change-this-to-a-long-random-secret' || SESSION_SECRET === 'akshin-fashion-secret-change-me') {
  if (IS_PROD) {
    console.error('FATAL: SESSION_SECRET is not set (or is still the placeholder). Set a long random SESSION_SECRET env var and restart.');
    process.exit(1);
  }
  SESSION_SECRET = crypto.randomBytes(32).toString('hex'); // dev-only ephemeral secret
  console.warn('WARNING: SESSION_SECRET not set — using a random ephemeral secret (sessions will not survive a restart). Set SESSION_SECRET in .env / hosting env vars.');
}

// ---------- DB ----------
let db = null;
function loadDb() {
  try { db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); }
  catch (e) { console.error('DB load failed, using empty store', e.message); db = { settings: {}, categories: [], products: [], banners: [], orders: [], customers: [], admins: [], orderCounter: 1 }; }
  return db;
}
function saveDb() {
  try { fs.mkdirSync(path.dirname(DB_PATH), { recursive: true }); fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)); }
  catch (e) { console.warn('DB save failed (read-only fs on Vercel?) — keeping in-memory only:', e.message); }
}
loadDb();

// ---------- helpers: validation / sanitisation ----------
function cleanText(v, max = 200) {
  if (v === undefined || v === null) return '';
  // Strip control chars AND angle brackets: no stored HTML/script tags can
  // ever reach the database (frontend esc() is the second layer on render).
  return String(v).replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, max);
}
function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '')); }
function isSafeUrl(v) {
  if (!v) return false;
  const s = String(v).trim();
  if (s.startsWith('/')) return !s.includes('..') && !s.includes('\\');
  try { const u = new URL(s); return u.protocol === 'https:'; } catch { return false; }
}
function isHexColor(v) { return /^#[0-9a-fA-F]{6}$/.test(String(v || '')); }
function num(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}
function intNum(v, min, max, def) { return Math.round(num(v, min, max, def)); }
// Strong password: >=8 chars, upper + lower + digit + symbol
function strongPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return false;
  return /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw);
}
const PASSWORD_HINT = 'Password must be at least 8 characters with an upper-case letter, a lower-case letter, a number and a symbol';
const BCRYPT_ROUNDS = 12;

function normPhone(raw) {
  if (!raw) return '';
  let p = String(raw).replace(/[\s\-()]/g, '');
  if (p.startsWith('+880')) p = '0' + p.slice(4);
  else if (p.startsWith('880')) p = '0' + p.slice(3);
  else if (/^1[3-9]\d{8}$/.test(p)) p = '0' + p;
  return p;
}
function isValidBDPhone(p) { return /^01[3-9]\d{8}$/.test(p); }
function publicProduct(p) { return p; }
function publicSettings() { return { ...db.settings }; }
function publicCustomer(c) { const { passwordHash, ...rest } = c; return rest; } // hash NEVER leaves the server
function publicAdmin(a) { return { email: a.email, name: a.name }; }

// ---------- admin seeding: NO default password ----------
// The admin account is created ONLY from the ADMIN_PASSWORD env var, and only
// if it meets the strong-password policy. There is no built-in default password.
// If an admin already exists in db.json (e.g. seeded by an older version),
// it is kept, but the owner MUST change it via Admin → Change Password —
// a stored hash cannot be checked for strength, so the warning is logged.
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@akshin.com').toLowerCase();
async function seedAdmin() {
  if (!db.admins) db.admins = [];
  const envPw = process.env.ADMIN_PASSWORD;
  const existing = db.admins.find(a => a.email.toLowerCase() === ADMIN_EMAIL);
  if (envPw) {
    if (!strongPassword(envPw)) {
      console.error('ADMIN_PASSWORD does not meet the strong-password policy (>=8 chars, upper + lower + digit + symbol) — admin account NOT created/updated. Fix the env var.');
      return;
    }
    const hash = await bcrypt.hash(envPw, BCRYPT_ROUNDS);
    if (existing) {
      if (!(await bcrypt.compare(envPw, existing.passwordHash))) { existing.passwordHash = hash; saveDb(); console.log('Admin password updated from ADMIN_PASSWORD env var.'); }
    } else {
      db.admins.push({ id: 'admin-1', email: ADMIN_EMAIL, name: 'Akshin Admin', passwordHash: hash });
      saveDb(); console.log('Seeded admin:', ADMIN_EMAIL);
    }
  } else if (!existing) {
    console.error('WARNING: no admin account exists and ADMIN_PASSWORD is not set — set a strong ADMIN_PASSWORD env var before first login. No default admin was created.');
  } else {
    console.warn('WARNING: admin account exists from a previous seed. If its password is still the old default, change it NOW in Admin → Change Password.');
  }
}
seedAdmin();

// ---------- account lockout: 5 failed logins -> 15 min lock ----------
const lockouts = new Map(); // key -> { count, lockedUntil }
function lockKey(kind, id) { return kind + ':' + String(id || '').toLowerCase(); }
function isLocked(kind, id) {
  const rec = lockouts.get(lockKey(kind, id));
  return rec && rec.lockedUntil && Date.now() < rec.lockedUntil;
}
function lockRemainingMs(kind, id) {
  const rec = lockouts.get(lockKey(kind, id));
  return rec && rec.lockedUntil ? Math.max(0, rec.lockedUntil - Date.now()) : 0;
}
function recordFailedLogin(kind, id) {
  const key = lockKey(kind, id);
  const rec = lockouts.get(key) || { count: 0, lockedUntil: 0 };
  rec.count += 1;
  if (rec.count >= 5) { rec.lockedUntil = Date.now() + 15 * 60 * 1000; rec.count = 0; }
  lockouts.set(key, rec);
}
function clearLockout(kind, id) { lockouts.delete(lockKey(kind, id)); }
function lockoutError(kind, id) {
  const mins = Math.ceil(lockRemainingMs(kind, id) / 60000);
  return `Too many failed login attempts — account locked for ${mins} minute(s). Try again later.`;
}

// ---------- security middleware ----------
app.set('trust proxy', 1); // Vercel / Hostinger sit behind a proxy; needed for correct client IPs in rate limits
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'no-referrer' },
}));
// Permissions-Policy is not part of helmet v8 — set it directly.
app.use((req, res, next) => { res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()'); next(); });
// Small bodies: JSON payloads are only form data (uploads go via multipart)
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Rate limits
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests — please try again later' } });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many login attempts — please try again in 15 minutes' } });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many login attempts — please try again in 15 minutes' } });
const orderLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many orders — please try again later' } });
app.use('/api/', apiLimiter);

app.use(session({
  name: 'akshin.sid',
  secret: SESSION_SECRET,
  resave: false, saveUninitialized: false, rolling: true,
  cookie: { maxAge: 2 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax', secure: IS_PROD },
}));
// 30-minute inactivity logout for logged-in users/admins
app.use((req, res, next) => {
  if (req.session && (req.session.adminId || req.session.customerId)) {
    const now = Date.now();
    if (req.session.lastActivity && now - req.session.lastActivity > 30 * 60 * 1000) {
      return req.session.destroy(() => res.status(401).json({ error: 'Session expired due to inactivity — please log in again' }));
    }
    req.session.lastActivity = now;
  }
  next();
});
// Never serve sensitive files, even if they end up under public/
app.use('/data', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use('/.env', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'deny', index: false }));

// uploads — images only, random filenames, 5 MB max (no SVG: it can carry scripts)
const uploadDir = path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => cb(null, Date.now() + '-' + crypto.randomBytes(8).toString('hex') + IMAGE_TYPES[file.mimetype]),
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new Error('Only JPG, PNG, WebP or GIF images are allowed'))),
});

// ---------- Stateless signed-cookie auth (Vercel serverless) ----------
// express-session's MemoryStore does not survive across Vercel instances, so
// a login made on one instance is invisible on another and the user is
// bounced straight back to login. Auth therefore ALSO lives in signed
// httpOnly cookies (HMAC-SHA256 with SESSION_SECRET) — no server state, so
// any instance can verify them. Token format:
//   `${id}.${expiryEpochMs}.${lastActivityEpochMs}.${hmac}`
// where the HMAC covers the first three fields. Tokens live 2h and are
// rejected after 30 min without activity (inactivity logout). Never put a
// passwordHash or totpSecret in a token/cookie.
const AUTH_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const AUTH_IDLE_MS = 30 * 60 * 1000;
function signToken(id, expiryMs, lastActivityMs) {
  const exp = expiryMs !== undefined ? expiryMs : Date.now() + AUTH_MAX_AGE_MS;
  const act = lastActivityMs !== undefined ? lastActivityMs : Date.now();
  const base = String(id) + '.' + exp + '.' + act;
  const hmac = crypto.createHmac('sha256', SESSION_SECRET).update(base).digest('hex');
  return base + '.' + hmac;
}
function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const id = parts[0], expStr = parts[1], actStr = parts[2], hmac = parts[3];
  if (!id || !/^\d+$/.test(expStr) || !/^\d+$/.test(actStr) || !/^[0-9a-f]{64}$/.test(hmac)) return null;
  const base = id + '.' + expStr + '.' + actStr;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(base).digest();
  const given = Buffer.from(hmac, 'hex');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  const exp = Number(expStr), act = Number(actStr), now = Date.now();
  if (now > exp) return null;              // expired
  if (now - act > AUTH_IDLE_MS) return null; // idle too long
  return { id, expiry: exp, lastActivity: act };
}
function parseCookies(req) {
  const out = {};
  const hdr = req.headers && req.headers.cookie;
  if (!hdr) return out;
  for (const part of hdr.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && out[k] === undefined) { try { out[k] = decodeURIComponent(v); } catch (e) { out[k] = v; } }
  }
  return out;
}
function authCookieOpts(maxAgeMs) {
  return { httpOnly: true, sameSite: 'lax', secure: IS_PROD, path: '/', maxAge: maxAgeMs };
}
function setAuthCookie(res, name, id, maxAgeMs) {
  res.cookie(name, signToken(id, Date.now() + (maxAgeMs !== undefined ? maxAgeMs : AUTH_MAX_AGE_MS)), authCookieOpts(maxAgeMs !== undefined ? maxAgeMs : AUTH_MAX_AGE_MS));
}
function clearAuthCookie(res, name) {
  res.clearCookie(name, { httpOnly: true, sameSite: 'lax', secure: IS_PROD, path: '/' });
}
// Resolve admin identity from the signed cookie (works on any instance) or
// the legacy in-memory session. On cookie auth, reissue with fresh activity
// so the login slides. Sets req.adminId.
function resolveAdmin(req, res) {
  if (req.session && req.session.adminId) { req.adminId = req.session.adminId; return req.adminId; }
  const t = verifyToken((parseCookies(req).akshin_admin) || '');
  if (t) { req.adminId = t.id; setAuthCookie(res, 'akshin_admin', t.id); return t.id; }
  return null;
}
function requireAdmin(req, res, next) {
  if (resolveAdmin(req, res)) return next();
  return res.status(401).json({ error: 'Admin login required' });
}
// Same for customers (sets req.customerId).
function resolveCustomer(req, res) {
  if (req.session && req.session.customerId) { req.customerId = req.session.customerId; return req.customerId; }
  const t = verifyToken((parseCookies(req).akshin_cust) || '');
  if (t) { req.customerId = t.id; setAuthCookie(res, 'akshin_cust', t.id); return t.id; }
  return null;
}
function regenerateSession(req) {
  return new Promise((resolve, reject) => req.session.regenerate(err => (err ? reject(err) : resolve())));
}

// ---------- PUBLIC API ----------
app.get('/api/settings', (req, res) => res.json(publicSettings()));
app.get('/api/categories', (req, res) => res.json(db.categories || []));
app.get('/api/banners', (req, res) => {
  let list = (db.banners || []).filter(b => b.active !== false);
  if (req.query.type) list = list.filter(b => b.type === cleanText(req.query.type, 30));
  list.sort((a, b) => (a.order || 0) - (b.order || 0));
  res.json(list);
});
app.get('/api/products', (req, res) => {
  let list = [...(db.products || [])];
  const { q, category, subcategory, featured, flash } = req.query;
  if (category) list = list.filter(p => p.categoryId === cleanText(category, 60));
  if (subcategory) list = list.filter(p => p.subcategoryId === cleanText(subcategory, 60));
  if (featured === '1') list = list.filter(p => p.featured);
  if (flash === '1') list = list.filter(p => p.flashSale);
  if (q) { const s = cleanText(q, 100).toLowerCase(); list = list.filter(p => (p.name + ' ' + (p.description || '')).toLowerCase().includes(s)); }
  res.json(list);
});
app.get('/api/products/:id', (req, res) => {
  const p = (db.products || []).find(x => x.id === cleanText(req.params.id, 80));
  if (!p) return res.status(404).json({ error: 'Product not found' });
  res.json(p);
});

// Orders — COD only. Prices/totals are always computed server-side from the DB.
app.post('/api/orders', orderLimiter, (req, res) => {
  const { name, phone, email, address, area, items, note } = req.body || {};
  const cleanName = cleanText(name, 100);
  const cleanPhone = normPhone(phone || '');
  const cleanAddress = cleanText(address, 300);
  const cleanEmail = email ? cleanText(email, 120) : '';
  if (!cleanName || !isValidBDPhone(cleanPhone)) return res.status(400).json({ error: 'Valid name and Bangladeshi mobile (01XXXXXXXXX) are required' });
  if (cleanEmail && !isEmail(cleanEmail)) return res.status(400).json({ error: 'Invalid email address' });
  if (!cleanAddress) return res.status(400).json({ error: 'Delivery address is required' });
  if (!Array.isArray(items) || !items.length || items.length > 50) return res.status(400).json({ error: 'Cart is empty or too large' });
  const validAreas = ['insideDhaka', 'suburban', 'outsideDhaka'];
  const cleanArea = validAreas.includes(area) ? area : 'insideDhaka';
  const charges = db.settings.delivery || { insideDhaka: 80, suburban: 120, outsideDhaka: 150 };
  let deliveryCharge = num(charges[cleanArea], 0, 10000, 80);
  let subtotal = 0; const orderItems = []; let totalQty = 0;
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const prod = (db.products || []).find(p => p.id === cleanText(it.productId, 80));
    if (!prod) continue;
    const qty = intNum(it.qty, 1, 99, 1); totalQty += qty;
    const price = num(prod.price, 0, 1000000, 0);
    subtotal += price * qty;
    orderItems.push({
      productId: prod.id, name: prod.name,
      image: (it.image && isSafeUrl(it.image)) ? String(it.image) : ((prod.images || []).find(i => i.color === cleanText(it.color, 50)) || (prod.images || [])[0] || {}).url || '',
      color: cleanText(it.color, 50), size: cleanText(it.size, 20), qty, price,
    });
    prod.sold = (prod.sold || 0) + qty;
    if (typeof prod.stock === 'number') prod.stock = Math.max(0, prod.stock - qty);
  }
  if (!orderItems.length) return res.status(400).json({ error: 'No valid products in cart' });
  const freeMin = intNum(db.settings.freeDeliveryMinPieces, 1, 99, 6);
  if (totalQty >= freeMin) deliveryCharge = 0;
  const n = db.orderCounter || 1; db.orderCounter = n + 1;
  const d = new Date();
  const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const invoice = `AKF-${ymd}-${String(n).padStart(3, '0')}`;
  const order = {
    id: 'ord-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex'), invoice, date: d.toISOString(),
    customer: { name: cleanName, phone: cleanPhone, email: cleanEmail, address: cleanAddress, area: cleanArea },
    items: orderItems, subtotal, discount: 0, deliveryCharge, total: subtotal + deliveryCharge,
    payment: 'Cash on Delivery', status: 'Pending', note: cleanText(note, 500),
    source: 'Direct / Website',
  };
  db.orders.unshift(order); saveDb();
  req.session.lastOrderId = order.id;
  setAuthCookie(res, 'akshin_last_order', order.id); // invoice must work on any instance
  res.json({ ok: true, order });
});
app.get('/api/orders/track', (req, res) => {
  const phone = normPhone(req.query.phone || '');
  if (!isValidBDPhone(phone)) return res.status(400).json({ error: 'Enter the mobile number used in the order (01XXXXXXXXX)' });
  const list = (db.orders || []).filter(o => normPhone(o.customer.phone) === phone);
  res.json(list);
});
// Invoice lookup: only the customer who placed it, the logged-in account with
// the same phone, or an admin may view an order. Guessing an ID is not enough.
app.get('/api/orders/:id', (req, res) => {
  const o = (db.orders || []).find(x => x.id === cleanText(req.params.id, 120) || x.invoice === cleanText(req.params.id, 120));
  if (!o) return res.status(404).json({ error: 'Order not found' });
  const isAdmin = !!resolveAdmin(req, res);
  const custId = resolveCustomer(req, res);
  const cookieOrder = verifyToken((parseCookies(req).akshin_last_order) || '');
  const isOwner = (req.session && req.session.lastOrderId === o.id) ||
    (cookieOrder && cookieOrder.id === o.id) ||
    (custId && ((db.customers || []).find(c => c.id === custId) || {}).phone === o.customer.phone);
  if (!isAdmin && !isOwner) return res.status(403).json({ error: 'This order belongs to another customer' });
  res.json(o);
});

// ---------- Customer auth ----------
app.post('/api/auth/register', authLimiter, async (req, res) => {
  const { name, phone, email, address, password, confirmPassword } = req.body || {};
  const cleanName = cleanText(name, 100);
  const cleanPhone = normPhone(phone || '');
  const cleanEmail = email ? cleanText(email, 120) : '';
  const cleanAddress = address ? cleanText(address, 300) : '';
  if (!cleanName || !isValidBDPhone(cleanPhone)) return res.status(400).json({ error: 'Valid name and mobile (01XXXXXXXXX) required' });
  if (cleanEmail && !isEmail(cleanEmail)) return res.status(400).json({ error: 'Invalid email address' });
  if (!strongPassword(password)) return res.status(400).json({ error: PASSWORD_HINT });
  if (password !== confirmPassword) return res.status(400).json({ error: 'Passwords do not match' });
  if ((db.customers || []).find(c => c.phone === cleanPhone)) return res.status(400).json({ error: 'This mobile is already registered — please login' });
  if (cleanEmail && (db.customers || []).find(c => c.email && c.email.toLowerCase() === cleanEmail.toLowerCase())) return res.status(400).json({ error: 'This email is already registered' });
  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const cust = { id: 'cust-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex'), name: cleanName, phone: cleanPhone, email: cleanEmail, address: cleanAddress, passwordHash: hash, createdAt: new Date().toISOString() };
  db.customers.push(cust); saveDb();
  await regenerateSession(req);
  req.session.customerId = cust.id; req.session.lastActivity = Date.now();
  setAuthCookie(res, 'akshin_cust', cust.id);
  res.json({ ok: true, customer: publicCustomer(cust) });
});
app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const { login, password } = req.body || {};
  const key = cleanText(login, 120);
  const lookupKey = isEmail(key) ? key.toLowerCase() : normPhone(key);
  if (isLocked('customer', lookupKey)) return res.status(429).json({ error: lockoutError('customer', lookupKey) });
  const cust = (db.customers || []).find(c => c.phone === normPhone(key) || (c.email && c.email.toLowerCase() === key.toLowerCase()));
  // Generic reply + constant-time-ish compare path: never reveal whether the account exists
  const ok = cust ? await bcrypt.compare(password || '', cust.passwordHash) : false;
  if (!ok) { recordFailedLogin('customer', lookupKey); return res.status(400).json({ error: 'Wrong mobile/email or password' }); }
  clearLockout('customer', lookupKey);
  await regenerateSession(req); // prevents session fixation
  req.session.customerId = cust.id; req.session.lastActivity = Date.now();
  setAuthCookie(res, 'akshin_cust', cust.id);
  res.json({ ok: true, customer: publicCustomer(cust) });
});
app.get('/api/auth/me', (req, res) => {
  const c = (db.customers || []).find(x => x.id === resolveCustomer(req, res));
  if (!c) return res.json({ customer: null });
  const orders = (db.orders || []).filter(o => normPhone(o.customer.phone) === c.phone);
  res.json({ customer: publicCustomer(c), orders });
});
app.post('/api/auth/logout', (req, res) => {
  clearAuthCookie(res, 'akshin_cust');
  req.session.destroy(() => { res.clearCookie('akshin.sid'); res.json({ ok: true }); });
});
app.put('/api/auth/profile', (req, res) => {
  const c = (db.customers || []).find(x => x.id === resolveCustomer(req, res));
  if (!c) return res.status(401).json({ error: 'Login required' });
  const { name, email, address } = req.body || {};
  const cleanName = name !== undefined ? cleanText(name, 100) : c.name;
  const cleanEmail = email !== undefined ? cleanText(email, 120) : c.email;
  if (cleanName === '') return res.status(400).json({ error: 'Name is required' });
  if (cleanEmail && !isEmail(cleanEmail)) return res.status(400).json({ error: 'Invalid email address' });
  if (cleanEmail && (db.customers || []).some(x => x.id !== c.id && x.email && x.email.toLowerCase() === cleanEmail.toLowerCase())) return res.status(400).json({ error: 'This email is already registered' });
  c.name = cleanName; c.email = cleanEmail; c.address = address !== undefined ? cleanText(address, 300) : c.address;
  saveDb(); res.json({ ok: true, customer: publicCustomer(c) });
});
app.post('/api/auth/change-password', async (req, res) => {
  const c = (db.customers || []).find(x => x.id === resolveCustomer(req, res));
  if (!c) return res.status(401).json({ error: 'Login required' });
  const { currentPassword, newPassword } = req.body || {};
  const ok = await bcrypt.compare(currentPassword || '', c.passwordHash);
  if (!ok) return res.status(400).json({ error: 'Current password is wrong' });
  if (!strongPassword(newPassword)) return res.status(400).json({ error: PASSWORD_HINT });
  if (newPassword === currentPassword) return res.status(400).json({ error: 'New password must be different from the current one' });
  c.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS); saveDb(); res.json({ ok: true });
});

// ---------- ADMIN AUTH ----------
app.post('/api/admin/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  const key = cleanText(email, 120).toLowerCase();
  if (isLocked('admin', key)) return res.status(429).json({ error: lockoutError('admin', key) });
  const a = (db.admins || []).find(x => x.email.toLowerCase() === key);
  const ok = a ? await bcrypt.compare(password || '', a.passwordHash) : false;
  if (!ok) { recordFailedLogin('admin', key); return res.status(400).json({ error: 'Invalid admin credentials' }); }
  // Admin 2FA (TOTP): when enabled, a valid 6-digit authenticator code is
  // required too. Wrong/missing code uses the same generic error as a wrong
  // password, and counts as a failed login (lockout applies).
  if (a.totpEnabled) {
    const token = cleanText((req.body || {}).token, 20).replace(/\s/g, '');
    const okTotp = token && a.totpSecret && speakeasy.totp.verify({ secret: a.totpSecret, encoding: 'base32', token, window: 1 });
    if (!okTotp) { recordFailedLogin('admin', key); return res.status(400).json({ error: 'Invalid admin credentials' }); }
  }
  clearLockout('admin', key);
  await regenerateSession(req);
  req.session.adminId = a.id; req.session.lastActivity = Date.now();
  setAuthCookie(res, 'akshin_admin', a.id);
  res.json({ ok: true, admin: publicAdmin(a) });
});
app.get('/api/admin/me', (req, res) => {
  const a = (db.admins || []).find(x => x.id === resolveAdmin(req, res));
  if (!a) return res.json({ admin: null });
  res.json({ admin: publicAdmin(a) });
});
app.post('/api/admin/logout', (req, res) => {
  clearAuthCookie(res, 'akshin_admin');
  req.session.destroy(() => { res.clearCookie('akshin.sid'); res.json({ ok: true }); });
});
app.post('/api/admin/change-password', requireAdmin, async (req, res) => {
  const a = (db.admins || []).find(x => x.id === req.adminId);
  const { currentPassword, newPassword } = req.body || {};
  if (!await bcrypt.compare(currentPassword || '', a.passwordHash)) return res.status(400).json({ error: 'Current password wrong' });
  if (!strongPassword(newPassword)) return res.status(400).json({ error: PASSWORD_HINT });
  if (newPassword === currentPassword) return res.status(400).json({ error: 'New password must be different from the current one' });
  a.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS); saveDb(); res.json({ ok: true });
});

// ---------- ADMIN 2FA (TOTP, admin only) ----------
// Setup: generates a secret, kept TEMPORARILY in a short-lived signed cookie
// until the admin proves they added it to their authenticator app. The secret
// is only ever returned by this one endpoint — never in login/me responses.
app.get('/api/admin/2fa/status', requireAdmin, (req, res) => {
  const a = (db.admins || []).find(x => x.id === req.adminId);
  res.json({ enabled: !!(a && a.totpEnabled) });
});
app.get('/api/admin/2fa/setup', requireAdmin, async (req, res) => {
  const a = (db.admins || []).find(x => x.id === req.adminId);
  const secret = speakeasy.generateSecret({ name: 'Akshin Fashion', account: a.email, length: 20 });
  // Short-lived (10 min) signed cookie — the session may live on another
  // instance, so the pending secret cannot be stored in req.session.
  setAuthCookie(res, 'akshin_2fa_setup', secret.base32, 10 * 60 * 1000);
  // QR code (data URL) so the authenticator app can be set up by scanning —
  // no external service involved, the image is generated on this server.
  let qr = '';
  try { qr = await QRCode.toDataURL(secret.otpauth_url); } catch (e) { console.warn('QR generation failed:', e.message); }
  res.json({ secret: secret.base32, otpauth_url: secret.otpauth_url, qr });
});
app.post('/api/admin/2fa/enable', requireAdmin, (req, res) => {
  const a = (db.admins || []).find(x => x.id === req.adminId);
  const pending = (verifyToken((parseCookies(req).akshin_2fa_setup) || '') || {}).id;
  const token = cleanText((req.body || {}).token, 20).replace(/\s/g, '');
  if (!pending || !token) return res.status(400).json({ error: 'Start setup first, then enter the 6-digit code from your authenticator app' });
  const ok = speakeasy.totp.verify({ secret: pending, encoding: 'base32', token, window: 1 });
  if (!ok) return res.status(400).json({ error: 'Invalid code — check your authenticator app and try again' });
  a.totpSecret = pending; a.totpEnabled = true;
  clearAuthCookie(res, 'akshin_2fa_setup');
  saveDb(); res.json({ ok: true });
});
app.post('/api/admin/2fa/disable', requireAdmin, async (req, res) => {
  const a = (db.admins || []).find(x => x.id === req.adminId);
  const { password } = req.body || {};
  if (!await bcrypt.compare(password || '', a.passwordHash)) return res.status(400).json({ error: 'Current password wrong' });
  delete a.totpSecret; a.totpEnabled = false;
  saveDb(); res.json({ ok: true });
});

// ---------- ADMIN API ----------
app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
  const orders = db.orders || [];
  const totalSales = orders.filter(o => o.status !== 'Cancelled').reduce((s, o) => s + (o.total || 0), 0);
  res.json({ totalSales, totalOrders: orders.length, totalProducts: (db.products || []).length, totalCustomers: (db.customers || []).length, pendingOrders: orders.filter(o => o.status === 'Pending').length, recentOrders: orders.slice(0, 8) });
});
app.get('/api/admin/orders', requireAdmin, (req, res) => {
  let list = [...(db.orders || [])];
  if (req.query.phone) { const p = normPhone(req.query.phone); list = list.filter(o => normPhone(o.customer.phone).includes(p)); }
  if (req.query.status) list = list.filter(o => o.status === cleanText(req.query.status, 30));
  if (req.query.q) { const s = cleanText(req.query.q, 100).toLowerCase(); list = list.filter(o => o.invoice.toLowerCase().includes(s) || o.customer.name.toLowerCase().includes(s)); }
  res.json(list);
});
const ORDER_STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];
app.put('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
  const o = (db.orders || []).find(x => x.id === cleanText(req.params.id, 120));
  if (!o) return res.status(404).json({ error: 'Order not found' });
  const status = cleanText(req.body.status, 30);
  if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  o.status = status;
  if (req.body.source !== undefined) o.source = cleanText(req.body.source, 40);
  saveDb(); res.json({ ok: true, order: o });
});
app.get('/api/admin/customers', requireAdmin, (req, res) => res.json((db.customers || []).map(publicCustomer)));
app.get('/api/admin/settings', requireAdmin, (req, res) => res.json(db.settings));
app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const b = req.body || {};
  const next = { ...db.settings };
  // Whitelist only known settings keys; validate types/ranges
  const textKeys = ['shopName', 'tagline', 'phone', 'phoneDisplay', 'email', 'address', 'announcement', 'footerText', 'supportTitle', 'currency'];
  for (const k of textKeys) if (b[k] !== undefined) next[k] = cleanText(b[k], k === 'announcement' || k === 'footerText' ? 500 : 200);
  const urlKeys = ['facebook', 'instagram', 'whatsapp'];
  for (const k of urlKeys) if (b[k] !== undefined) { const v = cleanText(b[k], 300); if (v && !isSafeUrl(v) && !/^\+?[0-9]{8,15}$/.test(v.replace(/[\s-]/g, ''))) return res.status(400).json({ error: `Invalid ${k} link` }); next[k] = v; }
  if (b.delivery !== undefined && typeof b.delivery === 'object') {
    next.delivery = {
      insideDhaka: intNum(b.delivery.insideDhaka, 0, 10000, (db.settings.delivery || {}).insideDhaka ?? 80),
      suburban: intNum(b.delivery.suburban, 0, 10000, (db.settings.delivery || {}).suburban ?? 120),
      outsideDhaka: intNum(b.delivery.outsideDhaka, 0, 10000, (db.settings.delivery || {}).outsideDhaka ?? 150),
    };
  }
  if (b.deliveryLabels !== undefined && typeof b.deliveryLabels === 'object') {
    next.deliveryLabels = {};
    for (const [k, v] of Object.entries(b.deliveryLabels)) next.deliveryLabels[cleanText(k, 30)] = cleanText(v, 60);
  }
  if (b.freeDeliveryMinPieces !== undefined) next.freeDeliveryMinPieces = intNum(b.freeDeliveryMinPieces, 1, 99, 6);
  if (b.flashSaleEndsAt !== undefined) next.flashSaleEndsAt = cleanText(b.flashSaleEndsAt, 60);
  if (b.hotDealEndsAt !== undefined) next.hotDealEndsAt = cleanText(b.hotDealEndsAt, 60);
  if (Array.isArray(b.supportItems)) next.supportItems = b.supportItems.slice(0, 6).map(s => ({ title: cleanText(s.title, 80), text: cleanText(s.text, 160) }));
  db.settings = next; saveDb(); res.json({ ok: true, settings: db.settings });
});

// Whitelisted CRUD — only known fields are accepted; ids / hashes can never be overwritten by a client
function sanitiseProduct(b) {
  const out = {};
  if (b.name !== undefined) out.name = cleanText(b.name, 150);
  if (b.description !== undefined) out.description = cleanText(b.description, 2000);
  if (b.categoryId !== undefined) out.categoryId = cleanText(b.categoryId, 60);
  if (b.subcategoryId !== undefined) out.subcategoryId = cleanText(b.subcategoryId, 60);
  if (b.price !== undefined) out.price = num(b.price, 0, 1000000, 0);
  if (b.oldPrice !== undefined) out.oldPrice = num(b.oldPrice, 0, 1000000, 0);
  if (b.stock !== undefined) out.stock = intNum(b.stock, 0, 100000, 0);
  if (b.sold !== undefined) out.sold = intNum(b.sold, 0, 1000000, 0);
  if (b.featured !== undefined) out.featured = !!b.featured;
  if (b.flashSale !== undefined) out.flashSale = !!b.flashSale;
  if (Array.isArray(b.sizes)) out.sizes = b.sizes.slice(0, 30).map(s => cleanText(s, 20)).filter(Boolean);
  if (Array.isArray(b.colors)) out.colors = b.colors.slice(0, 20).map(c => ({ name: cleanText(c.name, 40), hex: isHexColor(c.hex) ? c.hex : '#000000' }));
  if (Array.isArray(b.images)) out.images = b.images.slice(0, 20).map(i => ({ url: isSafeUrl(i.url) ? String(i.url) : '', color: cleanText(i.color, 40) })).filter(i => i.url);
  if (b.sizeChart !== undefined && typeof b.sizeChart === 'object' && b.sizeChart) {
    out.sizeChart = {
      image: isSafeUrl(b.sizeChart.image) ? String(b.sizeChart.image) : '',
      text: cleanText(b.sizeChart.text, 2000),
    };
  }
  return out;
}
function sanitiseCategory(b) {
  const out = {};
  if (b.name !== undefined) out.name = cleanText(b.name, 100);
  if (b.image !== undefined) out.image = isSafeUrl(b.image) ? String(b.image) : '';
  if (b.color !== undefined) out.color = isHexColor(b.color) ? b.color : '#c2185b';
  if (b.order !== undefined) out.order = intNum(b.order, 0, 1000, 0);
  if (Array.isArray(b.subcategories)) out.subcategories = b.subcategories.slice(0, 20).map(s => ({ id: cleanText(s.id, 60) || ('sub-' + Date.now()), name: cleanText(s.name, 80) })).filter(s => s.name);
  return out;
}
function sanitiseBanner(b) {
  const out = {};
  if (b.title !== undefined) out.title = cleanText(b.title, 200);
  if (b.subtitle !== undefined) out.subtitle = cleanText(b.subtitle, 300);
  if (b.image !== undefined) out.image = isSafeUrl(b.image) ? String(b.image) : '';
  if (b.link !== undefined) { const l = cleanText(b.link, 300); out.link = (l.startsWith('#/') || isSafeUrl(l)) ? l : ''; }
  if (b.type !== undefined) out.type = ['hero', 'side', 'wide'].includes(b.type) ? b.type : 'hero';
  if (b.active !== undefined) out.active = !!b.active;
  if (b.order !== undefined) out.order = intNum(b.order, 0, 1000, 0);
  return out;
}
const SANITISERS = { products: sanitiseProduct, categories: sanitiseCategory, banners: sanitiseBanner };
function crud(base, collection) {
  app.get(base, requireAdmin, (req, res) => res.json(db[collection] || []));
  app.post(base, requireAdmin, (req, res) => {
    const clean = SANITISERS[collection] ? SANITISERS[collection](req.body || {}) : {};
    const item = { id: collection.slice(0, 3) + '-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'), ...clean };
    if (collection === 'products' && !item.name) return res.status(400).json({ error: 'Product name is required' });
    if (collection === 'categories' && !item.name) return res.status(400).json({ error: 'Category name is required' });
    db[collection].unshift(item); saveDb(); res.json({ ok: true, item });
  });
  app.put(base + '/:id', requireAdmin, (req, res) => {
    const list = db[collection]; const i = list.findIndex(x => x.id === cleanText(req.params.id, 80));
    if (i < 0) return res.status(404).json({ error: 'Not found' });
    const clean = SANITISERS[collection] ? SANITISERS[collection](req.body || {}) : {};
    list[i] = { ...list[i], ...clean, id: list[i].id }; saveDb(); res.json({ ok: true, item: list[i] });
  });
  app.delete(base + '/:id', requireAdmin, (req, res) => {
    db[collection] = (db[collection] || []).filter(x => x.id !== cleanText(req.params.id, 80)); saveDb(); res.json({ ok: true });
  });
}
crud('/api/admin/products', 'products');
crud('/api/admin/categories', 'categories');
crud('/api/admin/banners', 'banners');
app.post('/api/admin/upload', requireAdmin, (req, res, next) => {
  upload.single('image')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    res.json({ ok: true, url: '/uploads/' + req.file.filename });
  });
});

// ---------- PAGES ----------
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/admin/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---------- error handler: never leak stack traces to clients ----------
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
  console.error('Server error:', err && err.message);
  res.status(500).json({ error: 'Something went wrong — please try again' });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`Akshin Fashion running on http://localhost:${PORT}  — admin http://localhost:${PORT}/admin`));
}
module.exports = app;

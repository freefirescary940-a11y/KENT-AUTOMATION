// Kent Service - Technician Stock backend (Express + JSON file storage)
// Load a ".env" file that sits next to this file (for hosts that have no screen for environment variables).
try {
  const envFile = require('path').join(__dirname, '.env');
  if (require('fs').existsSync(envFile)) for (const line of require('fs').readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch (e) {}
const express = require('express'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');

const PORT = process.env.PORT || 3000;
const IS_PROD = !!(process.env.VERCEL || process.env.RENDER || process.env.NODE_ENV === 'production');
const SECRET = process.env.JWT_SECRET || (IS_PROD ? '' : 'dev-local-only-secret');
if (!SECRET || (IS_PROD && (SECRET.length < 32 || SECRET === 'change-this-secret'))) {
  throw new Error('JWT_SECRET must be set to a strong random string (min 32 chars) in production.');
}
const ADMIN_ID = (process.env.ADMIN_ID || 'gnane').toLowerCase();
// Storage: if DATABASE_URL is set the data (and photos) live in a Postgres database (safe on Render free plan).
// Otherwise everything is saved in files inside DATA_DIR (needs a Render disk, or your own computer).
const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
let pool = null;
if (DATABASE_URL) {
  const { Pool } = require('pg');
  const cleanDbUrl = DATABASE_URL.replace(/([?&])sslmode=[^&]+&?/gi, '$1').replace(/[?&]$/, '');
  pool = new Pool({ connectionString: cleanDbUrl, ssl: { rejectUnauthorized: false }, max: 3 });
  pool.on('error', e => console.error('Database error:', e.message));
}
const R2_BUCKET = process.env.R2_BUCKET || '';
let r2 = null, r2Cmd = null;
if (R2_BUCKET && process.env.R2_ENDPOINT && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY) {
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');
  const ep = process.env.R2_ENDPOINT.startsWith('http') ? process.env.R2_ENDPOINT : 'https://' + process.env.R2_ENDPOINT;
  const b2Region = /s3\.([^.]+)\.backblazeb2\.com/i.exec(ep)?.[1];
  r2 = new S3Client({
    region: process.env.R2_REGION || b2Region || 'auto',
    endpoint: ep,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY }
  });
  r2Cmd = { PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command };
}
const LIMIT_MB = Number(process.env.DB_LIMIT_MB) || (r2 ? 500 : 1024);   // Supabase free DB = 500 MB; B2/R2 free = 10 GB
const OBJ_LIMIT_MB = Number(process.env.OBJECT_LIMIT_MB) || 10240;       // 10 GB free on Backblaze B2 / Cloudflare R2
let chain = Promise.resolve();
let saveError = '', failCount = 0, usageCache = { t: 0, v: null };
async function objectStorageUsage() {
  if (!r2) return null;
  try {
    let bytes = 0, count = 0, token, pages = 0;
    do {
      const resp = await r2.send(new r2Cmd.ListObjectsV2Command({ Bucket: R2_BUCKET, ContinuationToken: token, MaxKeys: 1000 }));
      for (const o of (resp.Contents || [])) { bytes += Number(o.Size) || 0; count++; }
      token = resp.IsTruncated ? resp.NextContinuationToken : null;
      pages++;
    } while (token && pages < 20);
    const usedMB = +(bytes / 1048576).toFixed(2);
    return {
      provider: /backblazeb2/i.test(process.env.R2_ENDPOINT || '') ? 'Backblaze B2' : 'Cloudflare R2',
      bucket: R2_BUCKET,
      usedMB,
      limitMB: OBJ_LIMIT_MB,
      percent: Math.min(100, Math.round(usedMB / OBJ_LIMIT_MB * 100)),
      photoCount: count
    };
  } catch (e) {
    return { provider: /backblazeb2/i.test(process.env.R2_ENDPOINT || '') ? 'Backblaze B2' : 'Cloudflare R2', bucket: R2_BUCKET, usedMB: 0, limitMB: OBJ_LIMIT_MB, percent: 0, photoCount: 0, error: e.message };
  }
}
async function dbUsage() {
  if (!pool) return null;
  if (usageCache.v && Date.now() - usageCache.t < 60000) return usageCache.v;
  try {
    const [r, obj] = await Promise.all([
      pool.query("select pg_database_size(current_database()) as total, (select coalesce(sum(length(data)), 0) from files) as photos, (select count(*) from files) as n"),
      objectStorageUsage()
    ]);
    const total = Number(r.rows[0].total), ph = Number(r.rows[0].photos);
    const v = {
      dbProvider: /supabase/i.test(DATABASE_URL || '') ? 'Supabase PostgreSQL' : 'PostgreSQL',
      usedMB: +(total / 1048576).toFixed(1),
      limitMB: LIMIT_MB,
      percent: Math.round(total / 1048576 / LIMIT_MB * 100),
      photosMB: obj ? obj.usedMB : +(ph / 1048576).toFixed(1),
      photoCount: obj ? obj.photoCount : Number(r.rows[0].n),
      r2: !!r2,
      objectStorage: obj,
      redis: redisOn,
      mailProvider: mailProvider()
    };
    usageCache = { t: Date.now(), v }; return v;
  } catch (e) { return null; }
}
const DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/kent-data' : path.join(__dirname, 'data')), FILE = path.join(DIR, 'db.json');
const UPLOADS = path.join(DIR, 'uploads');
if (!pool) { fs.mkdirSync(path.join(DIR, 'backups'), { recursive: true }); fs.mkdirSync(UPLOADS, { recursive: true }); }
const okImg = d => typeof d === 'string' && d.length < 4e6 && /^data:image\/(jpeg|png|webp);base64,/.test(d);
const imgMime = name => name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
function hasImgMagic(ext, buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  if (ext === 'jpg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === 'png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === 'webp') return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  return false;
}
const okImgStrict = d => {
  if (!okImg(d)) return false;
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/s.exec(d);
  if (!m) return false;
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  return hasImgMagic(ext, Buffer.from(m[2].slice(0, 64), 'base64'));
};
function putFile(name, buf) {
  if (r2) {
    chain = chain.then(() => r2.send(new r2Cmd.PutObjectCommand({ Bucket: R2_BUCKET, Key: name, Body: buf, ContentType: imgMime(name) }))).then(() => {}).catch(e => { failCount++; saveError = 'r2: ' + e.message; console.error('R2 photo save failed:', e.message); });
  } else if (pool) {
    chain = chain.then(() => pool.query('insert into files (name, data) values ($1, $2) on conflict (name) do update set data = excluded.data', [name, buf])).then(() => {}).catch(e => { failCount++; saveError = 'photo: ' + e.message; console.error('Photo save failed:', e.message); });
  } else fs.writeFileSync(path.join(UPLOADS, name), buf);
}
function delFile(name) {
  if (r2) chain = chain.then(() => r2.send(new r2Cmd.DeleteObjectCommand({ Bucket: R2_BUCKET, Key: name }))).then(() => {}).catch(() => {});
  else if (pool) chain = chain.then(() => pool.query('delete from files where name = $1', [name])).then(() => {}).catch(() => {});
  else { try { fs.unlinkSync(path.join(UPLOADS, name)); } catch (e) {} }
}
async function sendStoredFile(res, n) {
  if (r2) {
    try {
      const obj = await r2.send(new r2Cmd.GetObjectCommand({ Bucket: R2_BUCKET, Key: n }));
      const buf = Buffer.from(await obj.Body.transformToByteArray());
      res.type(n.split('.').pop()); return res.send(buf);
    } catch (e) {
      if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) {
        if (!pool) return res.status(404).end();
      } else return res.status(500).end();
    }
  }
  if (pool) {
    try {
      const r = await pool.query('select data from files where name = $1', [n]);
      if (!r.rows[0]) return res.status(404).end();
      res.type(n.split('.').pop()); return res.send(r.rows[0].data);
    } catch (e) { return res.status(500).end(); }
  }
  res.sendFile(path.join(UPLOADS, n));
}
function saveImg(d) {
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/s.exec(d);
  const name = crypto.randomUUID() + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]), buf = Buffer.from(m[2], 'base64');
  putFile(name, buf);
  return name;
}

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const redisOn = !!(REDIS_URL && REDIS_TOKEN);
async function redisCmd(...args) {
  if (!redisOn) return null;
  try {
    const r = await fetch(REDIS_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j.result !== undefined ? j.result : null;
  } catch (e) { return null; }
}

const today = () => new Date().toISOString().slice(0, 10);
let db = { items: [], technicians: [], managers: [], allocations: [], reports: [], estimates: [], attendance: [], audit: [], config: {}, editorData: {} };
const normDb = v => ({ items: [], technicians: [], managers: [], allocations: [], reports: [], estimates: [], attendance: [], audit: [], config: {}, editorData: {}, ...(v || {}) });

// Every change is saved at once. In file mode a copy is also kept every day in data/backups.
// ---- live updates: every save() pushes a tiny "something changed" signal to open screens, so a case moves to Pending on the admin screen at once ----
let REV = 0; const subs = new Set();
function save() {
  REV++; for (const r of subs) { try { r.write('data: ' + REV + '\n\n'); } catch (e) {} }
  saveData();
}
function saveData() {
  if (pool) {
    const json = JSON.stringify(db);
    chain = chain.then(async () => {
      await pool.query("insert into kv (key, value) values ('db', $1::jsonb) on conflict (key) do update set value = excluded.value", [json]);
      if (redisOn) {
        await Promise.all([
          redisCmd('SET', 'kent:db', json, 'EX', 1800),
          redisCmd('INCR', 'kent:rev')
        ]);
      }
    }).then(() => { saveError = ''; })
      .catch(e => { failCount++; saveError = e.message; console.error('Save failed:', e.message); });
    return;
  }
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(db));
  fs.renameSync(FILE + '.tmp', FILE);
  fs.copyFileSync(FILE, path.join(DIR, 'backups', 'db-' + today() + '.json'));
}
async function reloadDb(forcePg = false) {
  try {
    if (redisOn && !forcePg) {
      const cached = await redisCmd('GET', 'kent:db');
      if (typeof cached === 'string' && cached.length > 2) {
        db = normDb(JSON.parse(cached));
        return;
      }
    }
    const r = await pool.query("select value from kv where key = 'db'");
    if (r.rows[0]) {
      db = normDb(r.rows[0].value);
      if (redisOn) redisCmd('SET', 'kent:db', JSON.stringify(db), 'EX', 1800).catch(() => {});
    }
  } catch (e) { console.error('Reload failed:', e.message); }
}
async function bootstrap() {
  if (pool) {
    await pool.query('create table if not exists kv (key text primary key, value jsonb not null)');
    await pool.query('create table if not exists files (name text primary key, data bytea not null)');
    const r = await pool.query("select value from kv where key = 'db'");
    if (r.rows[0]) db = normDb(r.rows[0].value);
  } else if (fs.existsSync(FILE)) db = normDb(JSON.parse(fs.readFileSync(FILE, 'utf8')));
  if (!db.config.adminHash) {
    // No default password: the first start needs ADMIN_PASSWORD set in the environment.
    if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 8) throw new Error('Set ADMIN_PASSWORD (at least 8 characters) before the first start. There is no default password.');
    db.config.adminHash = bcrypt.hashSync(process.env.ADMIN_PASSWORD, 10);
    db.config.adminDefault = true;
    save();
  }
  // Forgot the admin password? Set RESET_ADMIN_PASSWORD=<new password>, restart, log in, then DELETE that variable.
  if (process.env.RESET_ADMIN_PASSWORD) {
    db.config.adminHash = bcrypt.hashSync(process.env.RESET_ADMIN_PASSWORD, 10);
    db.config.adminDefault = true;
    save();
    console.log('Admin password was reset from RESET_ADMIN_PASSWORD. Remove that variable now.');
  }
}

const sid = s => String(s || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
const num = v => parseFloat(v) || 0;
const sign = (id, role, v = 0) => jwt.sign({ id, role, v }, SECRET, { algorithm: 'HS256', expiresIn: '14d' });

function auth(role) {
  const allow = Array.isArray(role) ? role : role ? [role] : null;
  return (req, res, next) => {
    try {
      const t = (req.headers.authorization || '').replace('Bearer ', '') || String(req.query.t || '');
      const u = jwt.verify(t, SECRET, { algorithms: ['HS256'] });
      if (allow && !allow.includes(u.role)) return res.status(403).json({ error: 'Not allowed' });
      if (u.role === 'admin') {
        if ((u.v || 0) !== (db.config.adminPwVer || 0)) return res.status(401).json({ error: 'Session expired. Please login again' });
        if (u.id !== ADMIN_ID) {
          const adm = findAdminEmail(u.id);
          if (!adm) return res.status(401).json({ error: 'Admin access revoked' });
          u.name = adm.name || adm.email;
        } else {
          u.name = (getAdminEmails().find(a => a.primary)?.name) || 'Admin';
        }
      } else if (u.role === 'manager') {
        const mgr = (db.managers || []).find(x => x.id === u.id);
        if (!mgr) return res.status(401).json({ error: 'Account removed' });
        if ((u.v || 0) !== (mgr.pwVer || 0)) return res.status(401).json({ error: 'Session expired. Please login again' });
        u.name = mgr.name;
      } else if (u.role === 'editor') {
        const ed = findEditor(u.id);
        if (!ed) return res.status(401).json({ error: 'Editor access revoked' });
        if ((u.v || 0) !== (ed.ver || 0)) return res.status(401).json({ error: 'Session expired. Please login again' });
        u.name = ed.name || ed.email;
      } else if (u.role === 'tech') {
        const tech = db.technicians.find(x => x.id === u.id);
        if (!tech) return res.status(401).json({ error: 'Account removed' });
        if ((u.v || 0) !== (tech.pwVer || 0)) return res.status(401).json({ error: 'Session expired. Please login again' });
        u.name = tech.name;
      } else {
        return res.status(401).json({ error: 'Please login again' });
      }
      req.user = u; next();
    } catch (e) { res.status(401).json({ error: 'Please login again' }); }
  };
}
function auditMeta(action) {
  const a = String(action || '');
  if (/fail|locked|delete|reset|prune|restore|logout/.test(a)) {
    const sev = /locked|fail|delete|restore|logout/.test(a) ? 'critical' : 'warn';
    const cat = /login|otp|pw|logout/.test(a) ? 'security' : /stock|item/.test(a) ? 'stock' : /report|discount|est/.test(a) ? 'sales' : 'admin';
    return { cat, sev };
  }
  if (/login|otp|pw/.test(a)) return { cat: 'auth', sev: 'info' };
  if (/stock|item|low_stock/.test(a)) return { cat: 'stock', sev: a.includes('low_stock') ? 'warn' : 'info' };
  if (/report|discount|est|sales/.test(a)) return { cat: 'sales', sev: 'info' };
  return { cat: 'admin', sev: 'info' };
}
function shortUa(req) {
  const u = String(req?.headers?.['user-agent'] || '');
  if (!u) return '';
  const dev = /iPhone|iPad/i.test(u) ? 'iOS' : /Android/i.test(u) ? 'Android' : /Windows/i.test(u) ? 'Windows' : /Mac/i.test(u) ? 'macOS' : /Linux/i.test(u) ? 'Linux' : 'API';
  const br = /Edg\//i.test(u) ? 'Edge' : /Chrome\//i.test(u) ? 'Chrome' : /Firefox\//i.test(u) ? 'Firefox' : /Safari\//i.test(u) ? 'Safari' : '';
  return br ? `${dev} · ${br}` : dev;
}
function addAudit(req, action, detail, actorOv, roleOv) {
  if (!Array.isArray(db.audit)) db.audit = [];
  const ip = String(req?.ip || '').replace(/^::ffff:/, '').slice(0, 45);
  const { cat, sev } = auditMeta(action);
  db.audit.unshift({
    id: crypto.randomUUID().slice(0, 12),
    ts: Date.now(),
    actor: actorOv || req?.user?.id || 'system',
    role: roleOv || req?.user?.role || 'system',
    action: String(action || '').slice(0, 60),
    cat,
    sev,
    detail: String(detail || '').slice(0, 240),
    ip,
    ua: shortUa(req)
  });
  if (db.audit.length > 500) db.audit.length = 500;
}

const PUBLIC_DIR = fs.existsSync(path.join(__dirname, 'public')) ? path.join(__dirname, 'public') : path.join(__dirname, 'Public');
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self)');
  if (IS_PROD) res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; worker-src 'self' blob: https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
  next();
});
app.use('/api', (req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.path.startsWith('/robot/')) {
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (origin && host) {
      try {
        if (new URL(origin).host !== host) return res.status(403).json({ error: 'Cross-origin request blocked' });
      } catch (e) { return res.status(403).json({ error: 'Invalid request origin' }); }
    }
  }
  next();
});
app.use(express.json({ limit: '15mb' }));
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(express.static(PUBLIC_DIR, {
  maxAge: '1h',
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html') || /[\\/]sw\.js$/i.test(filePath) || /[\\/]manifest\.json$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.setHeader('CDN-Cache-Control', 'no-store');
      res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    } else if (/[\\/]assets[\\/]/.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (/\.(jpg|jpeg|png|webp|svg|ico)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  }
}));

let bootPromise = null;
function ensureBootstrapped() {
  if (!bootPromise) bootPromise = bootstrap();
  return bootPromise;
}
app.use('/api', async (req, res, next) => {
  try {
    await ensureBootstrapped();
    if (process.env.VERCEL && pool && req.path !== '/health' && req.path !== '/login-mode') await reloadDb();
    next();
  } catch (e) { next(e); }
});

// If the database cannot save (for example it is full), say so clearly instead of replying "saved".
app.use('/api', (req, res, next) => {
  if (!pool || req.method === 'GET' || req.path === '/login') return next();
  const f0 = failCount, send = res.json.bind(res);
  res.json = async body => {
    if (res.statusCode < 400) {
      await chain;
      if (failCount > f0) {
        await reloadDb(true);
        res.status(507);
        return send({ error: 'The online storage is full (or not saving), so this was NOT saved. Please tell the admin.' });
      }
    }
    return send(body);
  };
  next();
});

// ---------- server check (open /api/health in the browser) ----------
app.get('/api/rev', auth(), async (req, res) => {
  if (redisOn) {
    const r = await redisCmd('GET', 'kent:rev');
    if (r !== null) return res.json({ rev: Number(r) || REV });
  }
  res.json({ rev: REV });
});
app.get('/api/stream', auth(), (req, res) => {
  if (process.env.VERCEL) return res.status(204).end();
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders(); res.write('retry: 3000\n\ndata: ' + REV + '\n\n'); subs.add(res);
  const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (e) {} }, 15000);
  req.on('close', () => { clearInterval(hb); subs.delete(res); });
});
app.get('/api/health', async (req, res) => {
  const base = {
    ok: true,
    time: new Date().toISOString(),
    storage: pool ? (r2 ? (/backblazeb2/i.test(process.env.R2_ENDPOINT || '') ? 'supabase + backblaze-b2 (safe)' : 'supabase + cloudflare-r2 (safe)') : 'database (safe)') : process.env.DATA_DIR ? 'disk (safe)' : (process.env.RENDER || process.env.VERCEL ? 'TEMPORARY - erased on every restart' : 'files in the app folder (kept as long as the host keeps the folder)')
  };
  try {
    const t = (req.headers.authorization || '').replace('Bearer ', '');
    const u = t ? jwt.verify(t, SECRET, { algorithms: ['HS256'] }) : null;
    if (u && u.role === 'admin' && (u.v || 0) === (db.config.adminPwVer || 0)) {
      return res.json({
        ...base,
        usage: await dbUsage(),
        saveError: saveError || null,
        letterheadFound: fs.existsSync(path.join(PUBLIC_DIR, 'letterhead.jpg')),
        dataSavedOnDisk: !!process.env.DATA_DIR || !!pool,
        adminPasswordIsDefault: !!db.config.adminDefault,
        adminOtp: otpOn(),
        mailProvider: mailProvider(),
        redis: redisOn,
        counts: { items: db.items.length, technicians: db.technicians.length, reports: db.reports.length, estimates: db.estimates.length }
      });
    }
  } catch (e) {}
  res.json(base);
});

// ---------- login ----------
const DUMMY_HASH = bcrypt.hashSync('dummy-timing-guard', 10);
app.post('/api/login', async (req, res) => {
  const id = sid(req.body.id).slice(0, 40), pw = String(req.body.password || '');
  if (await limited(req.ip, 'login_ip:', 20, 15 * 60e3)) return res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes.' });
  if (!id || !pw || pw.length > 128) return res.status(400).json({ error: 'Wrong ID or password' });
  if (await limited(id, 'login_id:', 8, 15 * 60e3)) { addAudit(req, 'login_locked', `Account locked after repeated failed attempts: ${id}`, id, 'unknown'); save(); return res.status(429).json({ error: 'Account temporarily locked due to failed attempts. Wait 15 minutes.' }); }
  if (id === ADMIN_ID) {
    if (otpOn()) return res.status(400).json({ error: 'Admin login uses email OTP. Tap Admin and enter your email.' });
    if (!bcrypt.compareSync(pw, db.config.adminHash)) { addAudit(req, 'login_fail', 'Failed admin password attempt', id, 'admin'); save(); return res.status(401).json({ error: 'Wrong ID or password' }); }
    await clearLimit('login_id:' + id);
    addAudit(req, 'login', 'Admin logged in (password)', id, 'admin'); save();
    return res.json({ token: sign(id, 'admin', db.config.adminPwVer || 0), role: 'admin', id, name: 'Admin' });
  }
  const m = (db.managers || []).find(x => x.id === id);
  if (m) {
    if (!bcrypt.compareSync(pw, m.hash)) { addAudit(req, 'login_fail', 'Failed manager password: ' + m.id, m.id, 'manager'); save(); return res.status(401).json({ error: 'Wrong ID or password' }); }
    await clearLimit('login_id:' + id);
    addAudit(req, 'login', 'Manager logged in: ' + m.name, m.id, 'manager'); save();
    return res.json({ token: sign(id, 'manager', m.pwVer || 0), role: 'manager', id: m.id, name: m.name });
  }
  const t = db.technicians.find(x => x.id === id);
  const ok = bcrypt.compareSync(pw, t ? t.hash : DUMMY_HASH);
  if (!t || !ok) { addAudit(req, 'login_fail', 'Failed login for ID: ' + id, id, t ? 'tech' : 'unknown'); save(); return res.status(401).json({ error: 'Wrong ID or password' }); }
  await clearLimit('login_id:' + id);
  addAudit(req, 'login', 'Technician logged in: ' + t.name, t.id, 'tech'); save();
  res.json({ token: sign(id, 'tech', t.pwVer || 0), role: 'tech', id: t.id, name: t.name });
});


// ---------- admin login by e-mail + OTP & Brevo daily quota guard (< 300/day) ----------
const MAIL_DAILY_LIMIT = 300;
const MAIL_ALERT_CAP = 220;    // reserve 80 emails/day strictly for Admin Login OTP so alerts NEVER hit Brevo's 300/day cap
const MAIL_HARD_CAP = 295;
async function getMailQuota() {
  const d = today();
  let used = (db.config.mailQuota && db.config.mailQuota.date === d) ? (Number(db.config.mailQuota.count) || 0) : 0;
  if (redisOn) {
    const r = await redisCmd('GET', 'kent:mail:' + d);
    if (r !== null) used = Math.max(used, Number(r) || 0);
  }
  return { date: d, used, limit: MAIL_DAILY_LIMIT, alertCap: MAIL_ALERT_CAP, remaining: Math.max(0, MAIL_DAILY_LIMIT - used) };
}
async function consumeMailQuota(kind) {
  const d = today();
  const cap = kind === 'alert' ? MAIL_ALERT_CAP : MAIL_HARD_CAP;
  if (redisOn) {
    const cur = Number(await redisCmd('GET', 'kent:mail:' + d)) || 0;
    if (cur >= cap) return false;
    const n = Number(await redisCmd('INCR', 'kent:mail:' + d)) || (cur + 1);
    if (n === 1) await redisCmd('EXPIRE', 'kent:mail:' + d, 90000);
    if (n > cap) return false;
    db.config.mailQuota = { date: d, count: n };
    return true;
  }
  if (!db.config.mailQuota || db.config.mailQuota.date !== d) db.config.mailQuota = { date: d, count: 0 };
  if (db.config.mailQuota.count >= cap) return false;
  db.config.mailQuota.count++;
  return true;
}
async function sendMailGuarded(to, subject, html, text, kind = 'otp') {
  if (!mailReady()) return { sent: false, reason: 'no_provider' };
  const ok = await consumeMailQuota(kind);
  if (!ok) {
    console.warn('Mail quota cap reached for kind=' + kind);
    return { sent: false, reason: 'quota_reached' };
  }
  await sendMail(to, subject, html, text);
  return { sent: true };
}
function computeLowStock() {
  const thr = Number.isFinite(Number(db.config.lowStockThreshold)) ? Math.max(0, Math.floor(Number(db.config.lowStockThreshold))) : 2;
  const bal = {};
  for (const a of db.allocations) {
    const k = a.techId + '|' + a.itemId;
    bal[k] = (bal[k] || 0) + (Number(a.qty) || 0);
  }
  for (const r of db.reports) {
    for (const l of (r.lines || [])) {
      const k = r.techId + '|' + l.itemId;
      bal[k] = (bal[k] || 0) - (Number(l.qty) || 0);
    }
  }
  const out = [];
  for (const t of db.technicians) {
    for (const it of db.items) {
      const k = t.id + '|' + it.id;
      if (bal[k] === undefined) continue;
      if (bal[k] <= thr) out.push({ techId: t.id, techName: t.name, itemId: it.id, itemName: it.name, remaining: bal[k], threshold: thr });
    }
  }
  return out.sort((a, b) => a.remaining - b.remaining || a.techName.localeCompare(b.techName));
}
async function notifyLowStockForTech(req, techId, techName, usedItemIds) {
  const targetEmail = getPrimaryAdminEmail();
  if (db.config.lowStockEmail === false || !targetEmail || !mailReady() || !usedItemIds.length) return;
  const lows = computeLowStock().filter(x => x.techId === techId && usedItemIds.includes(x.itemId));
  if (!lows.length) return;
  const now = Date.now(), cool = 24 * 3600e3;
  if (!db.config.lowStockNotified || typeof db.config.lowStockNotified !== 'object') db.config.lowStockNotified = {};
  const fresh = lows.filter(x => !db.config.lowStockNotified[x.techId + '|' + x.itemId] || now - db.config.lowStockNotified[x.techId + '|' + x.itemId] > cool);
  if (!fresh.length) return;
  const rowsHtml = fresh.map(x => `<li><b>${x.itemName}</b> — remaining: <b style="color:#dc2626">${x.remaining}</b> (alert threshold ≤ ${x.threshold})</li>`).join('');
  const rowsTxt = fresh.map(x => `- ${x.itemName}: remaining ${x.remaining} (threshold <= ${x.threshold})`).join('\n');
  try {
    const res = await sendMailGuarded(
      targetEmail,
      `Low Stock Alert: ${techName} (${fresh.length} item${fresh.length > 1 ? 's' : ''})`,
      `<div style="font-family:Arial,sans-serif;max-width:480px"><h2 style="color:#b91c1c">⚠️ Low Stock Alert – Kent Service</h2><p>Technician <b>${techName}</b> (${techId}) is running low on:</p><ul>${rowsHtml}</ul><p style="color:#666;font-size:12px">Automated alert (24h cooldown per item · protected under Brevo 300/day limit).</p></div>`,
      `Low Stock Alert for ${techName} (${techId}):\n${rowsTxt}`,
      'alert'
    );
    if (res.sent) {
      for (const x of fresh) db.config.lowStockNotified[x.techId + '|' + x.itemId] = now;
      addAudit(req, 'low_stock_email', `Sent low-stock email for ${techName}: ${fresh.map(x => x.itemName + '=' + x.remaining).join(', ')}`, 'system', 'system');
      save();
    } else if (res.reason === 'quota_reached') {
      addAudit(req, 'low_stock_skipped', `Daily alert email cap (${MAIL_ALERT_CAP}/300) reached; skipped email for ${techName}`, 'system', 'system');
      save();
    }
  } catch (e) { console.error('Low stock alert email failed:', e.message); }
}
// Needs ADMIN_EMAIL plus ONE mail provider: BREVO_API_KEY, RESEND_API_KEY, or SMTP_HOST (SMTP is blocked on Render's free plan - use Brevo/Resend there).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'paidignane708@gmail.com').trim().toLowerCase();   // default admin mailbox
const MAIL_FROM = process.env.MAIL_FROM || ADMIN_EMAIL;
function getAdminEmails() {
  const arr = Array.isArray(db.config.adminEmails) ? db.config.adminEmails.filter(a => a && EMAIL_RE.test(String(a.email || '').trim().toLowerCase())) : [];
  if (!arr.length) return [{ email: ADMIN_EMAIL, name: 'Primary Admin', primary: true, addedAt: 0 }];
  const norm = arr.map((a, idx) => ({
    email: String(a.email).trim().toLowerCase(),
    name: String(a.name || (idx === 0 ? 'Primary Admin' : 'Admin')).trim().slice(0, 80),
    primary: !!a.primary,
    addedAt: Number(a.addedAt) || 0
  }));
  if (!norm.some(a => a.primary)) norm[0].primary = true;
  return norm;
}
function getPrimaryAdminEmail() {
  const list = getAdminEmails();
  return (list.find(a => a.primary) || list[0])?.email || ADMIN_EMAIL;
}
function findAdminEmail(em) {
  const target = String(em || '').trim().toLowerCase();
  if (!target) return null;
  let found = null;
  for (const a of getAdminEmails()) {
    if (same(hmac(target), hmac(a.email))) found = a;
  }
  return found;
}
// ---------- Editors: separate billing/estimation workspace for a friend. They never see the owner's data. ----------
function getEditors() {
  return (Array.isArray(db.config.editors) ? db.config.editors : []).filter(e => e && EMAIL_RE.test(String(e.email || '')));
}
function findEditor(em) {
  const target = String(em || '').trim().toLowerCase();
  if (!target) return null;
  let found = null;
  for (const e of getEditors()) if (same(hmac(target), hmac(e.email))) found = e;
  return found;
}
function edData(email) {
  if (!db.editorData || typeof db.editorData !== 'object') db.editorData = {};
  if (!db.editorData[email]) db.editorData[email] = { profile: {}, bills: [], estimates: [], seq: { bill: 0, est: 0 } };
  const d = db.editorData[email];
  if (!d.profile) d.profile = {};
  if (!Array.isArray(d.bills)) d.bills = [];
  if (!Array.isArray(d.estimates)) d.estimates = [];
  if (!d.seq) d.seq = { bill: 0, est: 0 };
  return d;
}
const mailReady = () => !!(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY || process.env.SMTP_HOST);
const mailProvider = () => process.env.BREVO_API_KEY ? 'brevo' : process.env.RESEND_API_KEY ? 'resend' : process.env.SMTP_HOST ? 'smtp' : 'none';
const otpOn = () => !!getPrimaryAdminEmail() && process.env.ADMIN_OTP_DISABLE !== '1';   // admin ALWAYS needs email OTP (emergency off: ADMIN_OTP_DISABLE=1)
if (otpOn() && !mailReady()) console.warn('WARNING: Admin OTP is ON but no mail provider is set - admin cannot log in. Set BREVO_API_KEY (+MAIL_FROM) or RESEND_API_KEY, or ADMIN_OTP_DISABLE=1 temporarily.');
async function sendMail(to, subject, html, text) {
  if (process.env.BREVO_API_KEY) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Kent Service', email: MAIL_FROM }, to: [{ email: to }], subject, htmlContent: html, textContent: text }) });
    if (!r.ok) throw new Error('Brevo ' + r.status + ' ' + (await r.text())); return;
  }
  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'Kent Service <onboarding@resend.dev>', to: [to], subject, html, text }) });
    if (!r.ok) throw new Error('Resend ' + r.status + ' ' + (await r.text())); return;
  }
  if (process.env.SMTP_HOST) {
    const port = parseInt(process.env.SMTP_PORT || '465', 10);
    const tr = require('nodemailer').createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
    await tr.sendMail({ from: MAIL_FROM, to, subject, html, text }); return;
  }
  throw new Error('No mail provider configured');
}
const hmac = c => crypto.createHmac('sha256', SECRET).update(String(c)).digest();
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);
const hits = new Map();            // per-IP/per-ID rate limit (backed by Redis when configured)
async function limited(ip, key, max, winMs) {
  const k = key + ip;
  if (redisOn) {
    const n = await redisCmd('INCR', 'kent:rl:' + k);
    if (n !== null) {
      if (Number(n) === 1) await redisCmd('PEXPIRE', 'kent:rl:' + k, winMs);
      return Number(n) > max;
    }
  }
  const now = Date.now(), h = hits.get(k);
  if (hits.size > 5000) { for (const [ek, ev] of hits) if (now > ev.reset) hits.delete(ek); }
  if (!h || now > h.reset) { hits.set(k, { n: 1, reset: now + winMs }); return false; }
  return ++h.n > max;
}
async function clearLimit(k) {
  hits.delete(k);
  if (redisOn) await redisCmd('DEL', 'kent:rl:' + k);
}
app.get('/api/login-mode', (req, res) => res.json({ adminOtp: otpOn() }));
app.post('/api/admin/otp/request', async (req, res) => {
  if (!otpOn()) return res.status(400).json({ error: 'Email OTP is not set up on the server' });
  if (await limited(req.ip, 'rq', 5, 15 * 60e3)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
  const generic = { ok: true, message: 'If this is an authorized admin email, a 6-digit code has been sent.' };
  const em = String(req.body.email || '').trim().toLowerCase();
  const adm = findAdminEmail(em) || findEditor(em);
  if (!adm) { console.log('OTP requested for non-admin email - nothing sent'); return res.json(generic); }          // never reveal whether the email matched
  if (!db.config.otps || typeof db.config.otps !== 'object') db.config.otps = {};
  const cur = db.config.otps[adm.email];
  if (cur && cur.sent && Date.now() - cur.sent < 30e3) return res.status(429).json({ error: 'Wait 30 seconds before asking for a new code.' });
  const code = String(crypto.randomInt(100000, 1000000));
  db.config.otps[adm.email] = { hash: hmac(code).toString('hex'), exp: Date.now() + 10 * 60e3, tries: 0, sent: Date.now() };
  save();
  try {
    const r = await sendMailGuarded(adm.email, 'Kent Service login code: ' + code,
      '<div style="font-family:Arial,sans-serif;max-width:420px"><h2 style="color:#0a4a9a">Sri Rajammathalli Services</h2><p>Your login code is</p><p style="font-size:34px;letter-spacing:8px;font-weight:700;color:#0e7490">' + code + '</p><p>It is valid for 10 minutes. If you did not try to log in, ignore this email.</p></div>',
      'Your Kent Service login code is ' + code + '. Valid for 10 minutes.', 'otp');
    if (!r.sent) throw new Error('Daily mail limit reached');
    console.log('OTP mail accepted by provider:', mailProvider());
  } catch (e) { delete db.config.otps[adm.email]; save(); console.error('OTP mail failed:', e.message); return res.status(500).json({ error: 'Could not send the email. Check the mail settings on the server.' }); }
  res.json(generic);
});
app.post('/api/admin/otp/verify', async (req, res) => {
  if (!otpOn()) return res.status(400).json({ error: 'Email OTP is not set up on the server' });
  if (await limited(req.ip, 'vf', 15, 15 * 60e3)) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const em = String(req.body.email || '').trim().toLowerCase(), code = String(req.body.code || '').trim();
  const bad = () => res.status(400).json({ error: 'Wrong or expired code' });
  const isAdm = findAdminEmail(em);
  const adm = isAdm || findEditor(em);
  const cur = adm && db.config.otps ? db.config.otps[adm.email] : null;
  if (!adm || !cur || Date.now() > cur.exp || cur.tries >= 5 || !/^\d{6}$/.test(code)) return bad();
  cur.tries++;
  if (!same(hmac(code), Buffer.from(cur.hash, 'hex'))) { save(); return bad(); }
  delete db.config.otps[adm.email];
  if (!isAdm) {
    addAudit(req, 'login_otp', `Editor (${adm.name} <${adm.email}>) logged in via Email OTP`, adm.email, 'editor');
    save();
    return res.json({ token: sign(adm.email, 'editor', adm.ver || 0), role: 'editor', id: adm.email, name: adm.name || adm.email, email: adm.email });
  }
  const actorId = adm.primary ? ADMIN_ID : adm.email;
  addAudit(req, 'login_otp', `Admin (${adm.name} <${adm.email}>) logged in via Email OTP`, actorId, 'admin');
  save();
  res.json({ token: sign(actorId, 'admin', db.config.adminPwVer || 0), role: 'admin', id: actorId, name: adm.name || 'Admin', email: adm.email });
});

// ---------- state (everything the screen needs) ----------
app.get('/api/state', auth(), async (req, res) => {
  const u = req.user, isAdmin = u.role === 'admin', isMgr = u.role === 'manager', canViewAll = isAdmin || isMgr;
  if (u.role === 'editor') return res.json({ userRole: 'editor', userName: u.name || u.id, editor: true });
  const [curRevRaw, rSeen] = await Promise.all([
    redisOn ? redisCmd('GET', 'kent:rev') : Promise.resolve(null),
    getRobotSeen()
  ]);
  const curRev = curRevRaw !== null ? (Number(curRevRaw) || REV) : REV;
  robotLastSeen = Math.max(robotLastSeen, rSeen);
  const rbBucket = canViewAll ? `${robotOnline() ? 1 : 0}-${Math.floor(robotLastSeen / 30000)}` : '0';
  const etag = `W/"st-${u.role}-${u.id}-${curRev}-${rbBucket}"`;
  if (req.headers['if-none-match'] === etag && req.query.force !== '1') {
    res.setHeader('ETag', etag);
    return res.status(304).end();
  }
  const techs = db.technicians.map(({ id, name }) => ({ id, name }));
  const mgrs = (db.managers || []).map(({ id, name }) => ({ id, name }));
  const [usage, mQuota] = await Promise.all([canViewAll ? dbUsage() : null, canViewAll ? getMailQuota() : null]);
  res.setHeader('ETag', etag);
  res.json({
    storage: usage, saveError: canViewAll ? saveError : '',
    items: db.items,
    technicians: canViewAll ? techs : techs.filter(t => t.id === u.id),
    managers: canViewAll ? mgrs : [],
    allocations: canViewAll ? db.allocations : db.allocations.filter(a => a.techId === u.id),
    reports: canViewAll ? db.reports : db.reports.filter(r => r.techId === u.id).map(r => ({ ...r, kent: undefined, kentPrio: undefined, ks: techKs(r), serialWait: serialWaitFor(r), serial: undefined })),   // technicians see only a simple status, never the robot's internal notes
    estimates: canViewAll ? db.estimates : [],
    attendance: canViewAll ? db.attendance : [],     // attendance is never sent to technicians
    audit: canViewAll ? (db.audit || []).slice(0, 25) : [],
    auditTotal: canViewAll ? (db.audit || []).length : 0,
    lowStock: canViewAll ? computeLowStock() : [],
    mailQuota: mQuota,
    settings: canViewAll ? {
      lowStockThreshold: Number.isFinite(Number(db.config.lowStockThreshold)) ? Number(db.config.lowStockThreshold) : 2,
      lowStockEmail: db.config.lowStockEmail !== false,
      amcDays: Number.isFinite(Number(db.config.amcDays)) ? Number(db.config.amcDays) : 180
    } : null,
    payroll: canViewAll ? (db.config.payroll || {}) : {},
    robotSince: canViewAll ? (db.config.robotSince || 0) : 0, robotSeen: canViewAll ? robotLastSeen : 0,
    robotConfigured: canViewAll ? ROBOT_KEY.length >= 20 : false,
    adminEmails: isAdmin ? getAdminEmails() : [],
    editors: isAdmin ? getEditors().map(e => ({ email: e.email, name: e.name, addedAt: e.addedAt || 0 })) : [],
    adminId: ADMIN_ID, adminDefault: !!db.config.adminDefault, backupDate: db.config.backupDate || null,
    userRole: u.role, userName: u.name || u.id
  });
});

// ---------- server-side pagination endpoints (less payload & zero extra DB queries via Redis cache) ----------
const paginate = (arr, req, defLim = 20) => {
  const limit = Math.min(100, Math.max(5, Math.floor(num(req.query.limit) || defLim)));
  const total = arr.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, Math.floor(num(req.query.page) || 1)));
  const start = (page - 1) * limit;
  return { items: arr.slice(start, start + limit), total, page, limit, totalPages };
};

app.get('/api/reports/page', auth(['admin', 'manager']), (req, res) => {
  const techId = sid(req.query.techId || '');
  const date = String(req.query.date || '').trim();
  const status = String(req.query.status || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const list = db.reports.filter(r => {
    if (techId && r.techId !== techId) return false;
    if (date && r.date !== date) return false;
    if (status === 'pending' && !(!r.seen || r.dstatus === 'pending')) return false;
    if (status === 'discount' && r.dstatus !== 'pending') return false;
    if (q) {
      const hay = `${r.customer} ${r.phone || ''} ${r.caseId || ''} ${r.techName || ''} ${r.address || ''} ${r.serial?.no || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  res.json(paginate(list, req, 15));
});

app.get('/api/audit/page', auth(['admin', 'manager']), (req, res) => {
  const all = db.audit || [];
  const cat = String(req.query.cat || 'all');
  const sev = String(req.query.sev || 'all');
  const q = String(req.query.q || '').trim().toLowerCase();
  const dayAgo = Date.now() - 24 * 3600e3;
  const stats = {
    total: all.length,
    alerts: all.filter(a => a.sev === 'critical' || a.sev === 'warn' || /fail|locked/.test(a.action)).length,
    logins24h: all.filter(a => a.ts >= dayAgo && /login/.test(a.action) && !/fail|locked/.test(a.action)).length,
    admin24h: all.filter(a => a.ts >= dayAgo && a.role === 'admin').length
  };
  const list = all.filter(a => {
    const c = a.cat || (/fail|locked|logout/.test(a.action) ? 'security' : /login|otp|pw/.test(a.action) ? 'auth' : /stock|item/.test(a.action) ? 'stock' : /report|discount|est/.test(a.action) ? 'sales' : 'admin');
    const s = a.sev || (/fail|locked|delete|logout|restore/.test(a.action) ? 'critical' : /low_stock|reset/.test(a.action) ? 'warn' : 'info');
    if (cat !== 'all' && c !== cat) return false;
    if (sev !== 'all' && s !== sev) return false;
    if (q) {
      const hay = `${a.actor} ${a.role} ${a.action} ${a.detail} ${a.ip || ''} ${a.ua || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  res.json({ ...paginate(list, req, 20), stats });
});

app.get('/api/estimates/page', auth(['admin', 'manager']), (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const list = (db.estimates || []).filter(e => {
    if (!q) return true;
    return `${e.no} ${e.customer} ${e.phone || ''} ${e.address || ''}`.toLowerCase().includes(q);
  }).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  res.json(paginate(list, req, 15));
});


// ---------- Editors (admin manages them in Setup; editors get their own billing / estimation workspace) ----------
app.post('/api/editors', auth('admin'), async (req, res) => {
  if (await limited(req.ip, 'ed_chg:', 20, 60 * 60e3)) return res.status(429).json({ error: 'Too many editor changes. Wait an hour.' });
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 120);
  const name = String(req.body.name || '').trim().slice(0, 80) || 'Editor';
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  if (findAdminEmail(email)) return res.status(400).json({ error: 'This email is already an admin' });
  const list = getEditors();
  if (list.length >= 10) return res.status(400).json({ error: 'Maximum 10 editors allowed' });
  if (list.some(e => e.email === email)) return res.status(400).json({ error: 'This editor is already added' });
  list.push({ email, name, ver: 0, addedAt: Date.now() });
  db.config.editors = list;
  edData(email);
  addAudit(req, 'editor_add', `Added editor: ${name} <${email}>`);
  save();
  res.json({ ok: true, editors: list.map(e => ({ email: e.email, name: e.name, addedAt: e.addedAt || 0 })) });
});
app.post('/api/editors/:email/logout', auth('admin'), (req, res) => {
  const target = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
  const list = getEditors(), ed = list.find(e => e.email === target);
  if (!ed) return res.status(404).json({ error: 'Editor not found' });
  ed.ver = (ed.ver || 0) + 1;
  db.config.editors = list;
  addAudit(req, 'editor_logout', `Forced logout of editor ${target}`);
  save(); res.json({ ok: true });
});
// Removing an editor revokes access at once. Their saved bills stay in the database (never shown to anyone else) and come back if the same email is re-added.
app.delete('/api/editors/:email', auth('admin'), (req, res) => {
  const target = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
  const list = getEditors();
  if (!list.some(e => e.email === target)) return res.status(404).json({ error: 'Editor not found' });
  db.config.editors = list.filter(e => e.email !== target);
  if (db.config.otps && db.config.otps[target]) delete db.config.otps[target];
  addAudit(req, 'editor_delete', `Removed editor: ${target}`);
  save(); res.json({ ok: true });
});

// ---------- Editor workspace API: every route is limited to role "editor" and to that editor's own data ----------
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const edLogoOk = d => typeof d === 'string' && d.length < 700000 && /^data:image\/(jpeg|png|webp);base64,/.test(d);
function cleanProfile(b) {
  b = b || {};
  const p = {
    business: clip(b.business, 80), tagline: clip(b.tagline, 80),
    address: clip(b.address, 200), phone: clip(b.phone, 30), email: clip(b.email, 100),
    gstin: clip(b.gstin, 20).toUpperCase(), pan: clip(b.pan, 12).toUpperCase(),
    bankName: clip(b.bankName, 60), bankAcc: clip(b.bankAcc, 30), bankIfsc: clip(b.bankIfsc, 15).toUpperCase(), upi: clip(b.upi, 60),
    billPrefix: clip(b.billPrefix, 8).toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'INV-',
    estPrefix: clip(b.estPrefix, 8).toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'EST-',
    terms: clip(b.terms, 600), footer: clip(b.footer, 120),
    gstRate: Math.min(40, Math.max(0, num(b.gstRate === undefined || b.gstRate === '' ? 18 : b.gstRate))),
    gstMode: b.gstMode === 'exclusive' ? 'exclusive' : b.gstMode === 'none' ? 'none' : 'inclusive',
    color: /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : '#0a4a9a'
  };
  if (b.logo === '' || b.logo === null) p.logo = '';
  else if (edLogoOk(b.logo)) p.logo = b.logo;
  return p;
}
function cleanDoc(b, kind) {
  b = b || {};
  const lines = [];
  for (const l of (Array.isArray(b.lines) ? b.lines.slice(0, 60) : [])) {
    const name = clip(l.name, 120), qty = num(l.qty), price = num(l.price);
    if (!name || qty <= 0 || price < 0) continue;
    lines.push({ name, hsn: clip(l.hsn, 12), qty: Math.min(qty, 100000), price: Math.min(price, 1e8) });
  }
  const other = Math.max(0, num(b.other));
  return { lines, other, otherLabel: clip(b.otherLabel, 40) || 'Service / Other Charges',
    discount: Math.max(0, num(b.discount)),
    customer: clip(b.customer, 100), phone: clip(b.phone, 30), address: clip(b.address, 200), gstin: clip(b.gstin, 20).toUpperCase(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : today(),
    notes: clip(b.notes, 300), payMode: ['cash', 'upi', 'card', 'bank', 'cheque', 'credit'].includes(b.payMode) ? b.payMode : 'cash',
    paid: Math.max(0, num(b.paid)), validDays: Math.min(365, Math.max(0, Math.floor(num(b.validDays)))) };
}
function totalsOf(profile, d) {
  const gross = d.lines.reduce((t, l) => t + l.qty * l.price, 0) + d.other;
  const discount = Math.min(d.discount, gross);
  const net = gross - discount, rate = profile.gstMode === 'none' ? 0 : (profile.gstRate || 0);
  let taxable, tax, total;
  if (profile.gstMode === 'exclusive') { taxable = net; tax = +(net * rate / 100).toFixed(2); total = +(net + tax).toFixed(2); }
  else if (profile.gstMode === 'none') { taxable = net; tax = 0; total = net; }
  else { taxable = +(net / (1 + rate / 100)).toFixed(2); tax = +(net - taxable).toFixed(2); total = net; }
  return { gross, discount, taxable, tax, total, rate };
}
const edAuth = auth('editor');
app.get('/api/ed/data', edAuth, (req, res) => {
  const d = edData(req.user.id);
  res.json({ profile: d.profile, bills: d.bills.slice().sort((a, b) => b.ts - a.ts).slice(0, 300), estimates: d.estimates.slice().sort((a, b) => b.ts - a.ts).slice(0, 300), name: req.user.name, email: req.user.id });
});
app.post('/api/ed/profile', edAuth, (req, res) => {
  const d = edData(req.user.id), p = cleanProfile(req.body);
  if (p.logo === undefined) p.logo = d.profile.logo || '';
  d.profile = p;
  save(); res.json({ ok: true, profile: p });
});
for (const kind of ['bill', 'estimate']) {
  const key = kind === 'bill' ? 'bills' : 'estimates';
  app.post('/api/ed/' + key, edAuth, (req, res) => {
    const d = edData(req.user.id), doc = cleanDoc(req.body, kind);
    if (!doc.customer) return res.status(400).json({ error: 'Enter customer name' });
    if (!doc.lines.length && !doc.other) return res.status(400).json({ error: 'Add at least one item or charge' });
    const t = totalsOf(d.profile, doc);
    d.seq[kind] = (d.seq[kind] || 0) + 1;
    const prefix = kind === 'bill' ? (d.profile.billPrefix || 'INV-') : (d.profile.estPrefix || 'EST-');
    const rec = { id: crypto.randomUUID(), no: prefix + String(d.seq[kind]).padStart(4, '0'), ...doc, ...t, gstMode: d.profile.gstMode || 'inclusive', ts: Date.now() };
    d[key].push(rec);
    if (d[key].length > 2000) d[key].splice(0, d[key].length - 2000);
    addAudit(req, 'editor_' + kind, `${req.user.id} created ${rec.no}`);
    save(); res.json({ ok: true, record: rec });
  });
  app.delete('/api/ed/' + key + '/:id', edAuth, (req, res) => {
    const d = edData(req.user.id);
    d[key] = d[key].filter(x => x.id !== req.params.id);
    save(); res.json({ ok: true });
  });
}

// ---------- items (admin) ----------
app.post('/api/items', auth('admin'), (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 100), price = num(req.body.price);
  const hsn = String(req.body.hsn || '').trim().slice(0, 30), partCode = String(req.body.partCode || '').trim().slice(0, 40);
  if (!name || price <= 0 || price > 1e7 || !hsn || !partCode) return res.status(400).json({ error: 'Enter name, valid price (with GST), HSN code and Part code' });
  const id = sid(name).slice(0, 40) || crypto.randomUUID().slice(0, 8);
  if (db.items.find(i => i.id === id)) return res.status(400).json({ error: 'Item already exists' });
  db.items.push({ id, name, price, hsn, partCode }); addAudit(req, 'item_add', `${name} (${R_fmt(price)})`); save(); res.json({ ok: true });
});
const R_fmt = n => 'Rs.' + (Math.round(n) || 0);
app.put('/api/items/:id', auth('admin'), (req, res) => {
  const i = db.items.find(x => x.id === req.params.id); if (!i) return res.status(404).json({ error: 'Not found' });
  const price = num(req.body.price), hsn = String(req.body.hsn || '').trim().slice(0, 30), partCode = String(req.body.partCode || '').trim().slice(0, 40);
  if (price <= 0 || price > 1e7 || !hsn || !partCode) return res.status(400).json({ error: 'Enter valid price, HSN code and Part code' });
  i.price = price; i.hsn = hsn; i.partCode = partCode; addAudit(req, 'item_edit', `${i.name} -> ${R_fmt(price)}`); save(); res.json({ ok: true });
});
app.delete('/api/items/:id', auth('admin'), (req, res) => {
  const old = db.items.find(x => x.id === req.params.id);
  db.items = db.items.filter(x => x.id !== req.params.id); addAudit(req, 'item_delete', old ? old.name : req.params.id); save(); res.json({ ok: true });
});

// ---------- technicians, managers & force-logout (admin) ----------
app.post('/api/technicians', auth('admin'), (req, res) => {
  const id = sid(req.body.id).slice(0, 40), name = String(req.body.name || '').trim().slice(0, 80), pw = String(req.body.password || '');
  if (!id || !name || pw.length < 6 || pw.length > 128) return res.status(400).json({ error: 'Enter ID, name and password (6–128 chars)' });
  if (id === ADMIN_ID || db.technicians.find(t => t.id === id) || (db.managers || []).find(m => m.id === id)) return res.status(400).json({ error: 'ID already exists or reserved' });
  db.technicians.push({ id, name, hash: bcrypt.hashSync(pw, 10), pwVer: Date.now() }); addAudit(req, 'tech_add', `${name} (${id})`); save(); res.json({ ok: true });
});
app.post('/api/technicians/:id/password', auth('admin'), (req, res) => {
  const t = db.technicians.find(x => x.id === req.params.id); if (!t) return res.status(404).json({ error: 'Not found' });
  const pw = String(req.body.password || '');
  if (pw.length < 6 || pw.length > 128) return res.status(400).json({ error: 'Password must be 6–128 characters' });
  t.hash = bcrypt.hashSync(pw, 10); t.pwVer = Date.now(); addAudit(req, 'tech_pw', `Reset password for ${t.name} (${t.id})`); save(); res.json({ ok: true });
});
app.post('/api/technicians/:id/logout', auth('admin'), (req, res) => {
  const t = db.technicians.find(x => x.id === req.params.id); if (!t) return res.status(404).json({ error: 'Not found' });
  t.pwVer = Date.now(); addAudit(req, 'force_logout', `Forced logout technician ${t.name} (${t.id})`); save(); res.json({ ok: true });
});
app.delete('/api/technicians/:id', auth('admin'), (req, res) => {
  const old = db.technicians.find(x => x.id === req.params.id);
  db.technicians = db.technicians.filter(x => x.id !== req.params.id); addAudit(req, 'tech_delete', old ? `${old.name} (${old.id})` : req.params.id); save(); res.json({ ok: true });
});
app.post('/api/managers', auth('admin'), (req, res) => {
  if (!Array.isArray(db.managers)) db.managers = [];
  const id = sid(req.body.id).slice(0, 40), name = String(req.body.name || '').trim().slice(0, 80), pw = String(req.body.password || '');
  if (!id || !name || pw.length < 6 || pw.length > 128) return res.status(400).json({ error: 'Enter ID, name and password (6–128 chars)' });
  if (id === ADMIN_ID || db.technicians.find(t => t.id === id) || db.managers.find(m => m.id === id)) return res.status(400).json({ error: 'ID already exists or reserved' });
  db.managers.push({ id, name, hash: bcrypt.hashSync(pw, 10), pwVer: Date.now() }); addAudit(req, 'manager_add', `View-only manager ${name} (${id})`); save(); res.json({ ok: true });
});
app.post('/api/managers/:id/password', auth('admin'), (req, res) => {
  const m = (db.managers || []).find(x => x.id === req.params.id); if (!m) return res.status(404).json({ error: 'Not found' });
  const pw = String(req.body.password || '');
  if (pw.length < 6 || pw.length > 128) return res.status(400).json({ error: 'Password must be 6–128 characters' });
  m.hash = bcrypt.hashSync(pw, 10); m.pwVer = Date.now(); addAudit(req, 'manager_pw', `Reset password for manager ${m.name} (${m.id})`); save(); res.json({ ok: true });
});
app.post('/api/managers/:id/logout', auth('admin'), (req, res) => {
  const m = (db.managers || []).find(x => x.id === req.params.id); if (!m) return res.status(404).json({ error: 'Not found' });
  m.pwVer = Date.now(); addAudit(req, 'force_logout', `Forced logout manager ${m.name} (${m.id})`); save(); res.json({ ok: true });
});
app.delete('/api/managers/:id', auth('admin'), (req, res) => {
  const old = (db.managers || []).find(x => x.id === req.params.id);
  db.managers = (db.managers || []).filter(x => x.id !== req.params.id); addAudit(req, 'manager_delete', old ? `${old.name} (${old.id})` : req.params.id); save(); res.json({ ok: true });
});
app.post('/api/admin/password', auth('admin'), async (req, res) => {
  if (await limited(req.ip, 'admin_pw:', 5, 60 * 60e3)) return res.status(429).json({ error: 'Too many password changes. Please wait an hour.' });
  const p = String(req.body.password || ''); if (p.length < 8 || p.length > 128) return res.status(400).json({ error: 'Admin password must be 8–128 characters' });
  db.config.adminHash = bcrypt.hashSync(p, 10); db.config.adminDefault = false; db.config.adminPwVer = Date.now();
  addAudit(req, 'admin_pw', 'Admin password changed (all old sessions revoked)'); save();
  res.json({ ok: true, token: sign(ADMIN_ID, 'admin', db.config.adminPwVer) });
});
app.post('/api/admin/logout-all', auth('admin'), (req, res) => {
  db.config.adminPwVer = Date.now();
  addAudit(req, 'force_logout', 'Admin logged out all other devices'); save();
  res.json({ ok: true, token: sign(req.user.id, 'admin', db.config.adminPwVer) });
});
app.post('/api/admin/emails', auth('admin'), async (req, res) => {
  if (await limited(req.ip, 'adm_em:', 15, 60 * 60e3)) return res.status(429).json({ error: 'Too many admin email changes. Wait an hour.' });
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 120);
  const name = String(req.body.name || '').trim().slice(0, 80) || 'Admin';
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  const list = getAdminEmails();
  if (list.length >= 10) return res.status(400).json({ error: 'Maximum 10 admin emails allowed' });
  if (list.some(a => a.email === email)) return res.status(400).json({ error: 'This admin email is already added' });
  list.push({ email, name, primary: false, addedAt: Date.now() });
  db.config.adminEmails = list;
  addAudit(req, 'admin_email_add', `Added admin email: ${name} <${email}>`);
  save();
  res.json({ ok: true, adminEmails: list });
});
app.put('/api/admin/emails/primary', auth('admin'), async (req, res) => {
  if (await limited(req.ip, 'adm_em:', 15, 60 * 60e3)) return res.status(429).json({ error: 'Too many admin email changes. Wait an hour.' });
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 120);
  const name = String(req.body.name || '').trim().slice(0, 80);
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  const list = getAdminEmails();
  const prevPrimary = getPrimaryAdminEmail();
  const existing = list.find(a => a.email === email);
  let next;
  if (existing) {
    next = list.map(a => ({ ...a, primary: a.email === email, name: a.email === email && name ? name : a.name }));
  } else {
    next = list.map(a => a.primary ? { ...a, email, name: name || a.name, addedAt: Date.now() } : a);
  }
  db.config.adminEmails = next;
  if (db.config.otps && db.config.otps[prevPrimary]) delete db.config.otps[prevPrimary];
  addAudit(req, 'admin_email_change', `Changed primary admin email: ${prevPrimary} -> ${email}`);
  save();
  res.json({ ok: true, adminEmails: next });
});
app.delete('/api/admin/emails/:email', auth('admin'), async (req, res) => {
  if (await limited(req.ip, 'adm_em:', 15, 60 * 60e3)) return res.status(429).json({ error: 'Too many admin email changes. Wait an hour.' });
  const target = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
  const list = getAdminEmails();
  if (!list.some(a => a.email === target)) return res.status(404).json({ error: 'Admin email not found' });
  if (list.length <= 1) return res.status(400).json({ error: 'Cannot remove the last remaining admin email' });
  const next = list.filter(a => a.email !== target);
  if (!next.some(a => a.primary)) next[0].primary = true;
  db.config.adminEmails = next;
  if (db.config.otps && db.config.otps[target]) delete db.config.otps[target];
  addAudit(req, 'admin_email_delete', `Removed admin email: ${target}`);
  save();
  res.json({ ok: true, adminEmails: next });
});
app.post('/api/settings', auth('admin'), (req, res) => {
  const b = req.body || {};
  if (b.lowStockThreshold !== undefined) db.config.lowStockThreshold = Math.min(50, Math.max(0, Math.floor(num(b.lowStockThreshold))));
  if (b.lowStockEmail !== undefined) db.config.lowStockEmail = !!b.lowStockEmail;
  if (b.amcDays !== undefined) db.config.amcDays = Math.min(730, Math.max(30, Math.floor(num(b.amcDays))));
  addAudit(req, 'settings', `Threshold=${db.config.lowStockThreshold}, LowStockEmail=${db.config.lowStockEmail}, AMCDays=${db.config.amcDays}`);
  save(); res.json({ ok: true });
});
app.post('/api/payroll', auth('admin'), (req, res) => {
  const b = req.body || {}, tid = sid(b.techId);
  const t = db.technicians.find(x => x.id === tid); if (!t) return res.status(404).json({ error: 'Technician not found' });
  if (!db.config.payroll || typeof db.config.payroll !== 'object') db.config.payroll = {};
  db.config.payroll[tid] = {
    base: Math.max(0, num(b.base)),
    perDay: Math.max(0, num(b.perDay)),
    perCase: Math.max(0, num(b.perCase)),
    pct: Math.min(100, Math.max(0, num(b.pct)))
  };
  addAudit(req, 'payroll_set', `Updated salary/commission rates for ${t.name} (${t.id})`);
  save(); res.json({ ok: true });
});

// ---------- stock given (admin) ----------
app.post('/api/allocations', auth('admin'), (req, res) => {
  const t = db.technicians.find(x => x.id === req.body.techId), i = db.items.find(x => x.id === req.body.itemId);
  const qty = Math.floor(num(req.body.qty)), date = String(req.body.date || today());
  if (!t || !i || qty < 1) return res.status(400).json({ error: 'Check technician, item and quantity' });
  db.allocations.push({ id: crypto.randomUUID(), techId: t.id, techName: t.name, itemId: i.id, itemName: i.name, qty, date, ts: Date.now() });
  if (db.config.lowStockNotified) delete db.config.lowStockNotified[t.id + '|' + i.id];
  addAudit(req, 'stock_give', `Gave ${qty} x ${i.name} to ${t.name} (${date})`);
  save(); res.json({ ok: true });
});

// Admin clears ALL stock-given records. Cases, customers and items are NOT touched.
// The request must contain the word CLEAR as confirmation.
app.post('/api/allocations/clear', auth('admin'), (req, res) => {
  if (String(req.body.confirm || '').trim() !== 'CLEAR') return res.status(400).json({ error: 'Type CLEAR to confirm' });
  const n = db.allocations.length;
  db.allocations = [];
  if (db.config.lowStockNotified) db.config.lowStockNotified = {};
  addAudit(req, 'stock_give_clear', `Cleared ${n} stock-give record(s)`);
  save(); res.json({ ok: true, cleared: n });
});

// Admin sets OPENING stock to 0 for a chosen date. Adds ONE correction record per technician and spare,
// dated the day before. Cases, bills, photos and gives are NOT deleted.
app.post('/api/stock/reset-opening', auth('admin'), (req, res) => {
  if (String(req.body.confirm || '').trim() !== 'RESET') return res.status(400).json({ error: 'Type RESET to confirm' });
  const d = String(req.body.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return res.status(400).json({ error: 'Choose a valid stock date' });
  const prevDate = new Date(d + 'T00:00:00Z'); prevDate.setUTCDate(prevDate.getUTCDate() - 1);
  const prev = prevDate.toISOString().slice(0, 10);
  const bal = {};
  for (const a of db.allocations) if (a.date < d) { const k = a.techId + '|' + a.itemId; bal[k] = (bal[k] || 0) + (Number(a.qty) || 0); }
  for (const r of db.reports) if (r.date < d) for (const l of (r.lines || [])) { const k = r.techId + '|' + l.itemId; bal[k] = (bal[k] || 0) - (Number(l.qty) || 0); }
  let n = 0;
  for (const t of db.technicians) for (const i of db.items) {
    const open = bal[t.id + '|' + i.id] || 0;
    if (!open) continue;
    db.allocations.push({ id: crypto.randomUUID(), techId: t.id, techName: t.name, itemId: i.id, itemName: i.name, qty: -open, date: prev, ts: Date.now(), note: 'Opening reset to 0 from ' + d });
    n++;
  }
  addAudit(req, 'stock_opening_reset', `Opening set to 0 from ${d} (${n} correction(s))`);
  save(); res.json({ ok: true, corrected: n });
});

// ---------- sales / cases (technician) ----------
app.post('/api/reports', auth('tech'), async (req, res) => {
  const b = req.body, customer = String(b.customer || '').trim().slice(0, 120), caseId = String(b.caseId || '').trim().slice(0, 60);
  if (!customer || !caseId) return res.status(400).json({ error: 'Customer and Case ID are required' });
  const lines = [];
  for (const l of (b.serviceOnly === true ? [] : Array.isArray(b.lines) ? b.lines : [])) {
    const it = db.items.find(x => x.id === l.itemId), qty = Math.floor(num(l.qty));
    const foc = l.foc === true;                                                                  // FOC = free of cost: customer is not charged, stock is still used
    if (it && qty > 0) lines.push({ itemId: it.id, name: it.name, price: foc ? 0 : it.price, mrp: it.price, foc, qty });   // price always taken from the server
  }
  const other = Math.max(0, num(b.other)), subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0) + other;
  if (!subtotal && !lines.length && b.serviceOnly !== true) return res.status(400).json({ error: 'Add at least one item or charge' });
  const free = subtotal === 0 && (lines.length > 0 || b.serviceOnly === true);                // every spare is FOC and no other charge: nothing to pay, so no bill is needed
  const payMode = !free && b.payMode === 'PhonePe' ? 'PhonePe' : 'Cash';
  if (!free && !okImgStrict(b.billPhoto)) return res.status(400).json({ error: 'Upload a valid bill photo (JPEG/PNG/WebP)' });
  if (payMode === 'PhonePe' && !okImgStrict(b.payPhoto)) return res.status(400).json({ error: 'Upload a valid PhonePe payment photo (JPEG/PNG/WebP)' });
  const billFile = okImgStrict(b.billPhoto) ? saveImg(b.billPhoto) : '', payFile = payMode === 'PhonePe' ? saveImg(b.payPhoto) : '';
  const discount = Math.min(Math.max(0, num(b.discount)), subtotal);
  let geo = null;
  if (b.geo && typeof b.geo === 'object') {
    const lat = Number(b.geo.lat), lng = Number(b.geo.lng), acc = Number(b.geo.acc);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      geo = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), acc: Number.isFinite(acc) ? Math.round(acc) : null, ts: Date.now() };
    }
  }
  const repId = crypto.randomUUID();
  const newRep = {
    id: repId, techId: req.user.id, techName: req.user.name, date: String(b.date || today()).slice(0, 10),
    customer, phone: String(b.phone || '').trim().slice(0, 30), address: String(b.address || '').trim().slice(0, 400), caseId,
    type: b.type === 'Installation' ? 'Installation' : 'Service', serviceOnly: b.serviceOnly === true, payMode, billFile, payFile, lines, other, subtotal, discount,
    dstatus: discount ? 'pending' : 'none', notes: String(b.notes || '').trim().slice(0, 400), geo, seen: false, ts: Date.now()
  };
  db.reports.push(newRep);
  addAudit(req, 'report_add', `${req.user.name} submitted Case ${caseId} (${customer}, ${R_fmt(subtotal)})`);
  save();
  const rSeen = await getRobotSeen();
  robotLastSeen = Math.max(robotLastSeen, rSeen);
  if (lines.length) await notifyLowStockForTech(req, req.user.id, req.user.name, [...new Set(lines.map(l => l.itemId))]);
  res.json({ ok: true, id: repId, ks: techKs(newRep) });
});
app.post('/api/reports/:id/seen', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (r) { r.seen = true; save(); } res.json({ ok: true });
});
// Admin corrects a wrong Case ID (for example one a technician typed wrongly). Must look like Kent's format: 261125-01794
app.post('/api/reports/:id/caseid', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'Case not found' });
  const next = String(req.body.caseId || '').trim().slice(0, 60);
  if (!/^\d{6}-\d{4,6}$/.test(next)) return res.status(400).json({ error: 'Case ID must look like 261125-01794 (6 digits, a dash, then 4 to 6 digits)' });
  const old = r.caseId;
  r.caseId = next;
  addAudit(req, 'case_id_edit', old + ' -> ' + next);
  save();
  res.json({ ok: true });
});
app.post('/api/reports/:id/discount', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  r.dstatus = req.body.approve ? 'approved' : 'rejected'; r.seen = true;
  addAudit(req, 'discount_' + r.dstatus, `${r.dstatus.toUpperCase()} discount ${R_fmt(r.discount)} for Case ${r.caseId} (${r.customer})`);
  save(); res.json({ ok: true });
});

// ---------- reset notifications + photos only (stock and sales figures are NOT touched) ----------
app.post('/api/notifications/reset', auth('admin'), (req, res) => {
  const tid = String(req.body.techId || ''); let count = 0;
  for (const r of db.reports) {
    if ((tid && r.techId !== tid) || r.dstatus === 'pending') continue;   // discounts waiting for approval are kept
    for (const f of [r.billFile, r.payFile]) if (f) delFile(f);
    if (!r.seen || r.billFile || r.payFile) count++;
    r.billFile = ''; r.payFile = ''; r.seen = true;
  }
  addAudit(req, 'photos_reset', `Cleared notifications & photos (${count} reports${tid ? ', tech=' + tid : ', all'})`);
  save(); res.json({ ok: true, count });
});

// ---------- estimates / quotations (admin) ----------
app.post('/api/estimates', auth('admin'), (req, res) => {
  const b = req.body, customer = String(b.customer || '').trim();
  if (!customer) return res.status(400).json({ error: 'Enter customer name' });
  const lines = [];
  for (const l of Array.isArray(b.lines) ? b.lines : []) {
    const it = db.items.find(x => x.id === l.itemId), qty = Math.floor(num(l.qty));
    if (it && qty > 0) {
      if (!it.hsn || !it.partCode) return res.status(400).json({ error: 'Add HSN code and Part code for ' + it.name + ' in Setup' });
      lines.push({ itemId: it.id, name: it.name, hsn: it.hsn, partCode: it.partCode, price: it.price, qty });
    }
  }
  const other = Math.max(0, num(b.other)), subtotal = lines.reduce((t, l) => t + l.price * l.qty, 0) + other;
  if (!subtotal) return res.status(400).json({ error: 'Add at least one item or charge' });
  const discount = Math.min(Math.max(0, num(b.discount)), subtotal);
  const seq = (db.config.estSeq || 0) + 1; db.config.estSeq = seq;
  const eid = crypto.randomUUID();
  db.estimates.push({
    id: eid, no: 'EST-' + String(seq).padStart(4, '0'), date: String(b.date || today()), customer,
    phone: String(b.phone || '').trim(), address: String(b.address || '').trim(), lines, other, subtotal, discount,
    total: subtotal - discount, notes: String(b.notes || '').trim(), ts: Date.now()
  });
  addAudit(req, 'estimate_add', `Created EST-${String(seq).padStart(4, '0')} for ${customer} (${R_fmt(subtotal - discount)})`);
  save(); res.json({ ok: true, id: eid });
});
app.delete('/api/estimates/:id', auth('admin'), (req, res) => {
  const old = db.estimates.find(x => x.id === req.params.id);
  db.estimates = db.estimates.filter(x => x.id !== req.params.id);
  addAudit(req, 'estimate_delete', old ? `${old.no} (${old.customer})` : req.params.id);
  save(); res.json({ ok: true });
});

// ---------- daily attendance: working / leave (admin only) ----------
app.post('/api/attendance', auth('admin'), (req, res) => {
  const t = db.technicians.find(x => x.id === req.body.techId);
  const date = String(req.body.date || ''), st = req.body.status;
  if (!t) return res.status(400).json({ error: 'Technician not found' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Bad date' });
  if (!['working', 'leave', ''].includes(st)) return res.status(400).json({ error: 'Bad status' });
  db.attendance = db.attendance.filter(a => !(a.techId === t.id && a.date === date));
  if (st) db.attendance.push({ techId: t.id, date, status: st, ts: Date.now() });
  addAudit(req, 'attendance', `${t.name} (${date}) -> ${st || 'cleared'}`);
  save(); res.json({ ok: true });
});

// ---------- bill / PhonePe photos (admin, manager, or the technician who uploaded them) ----------
app.get('/api/files/:name', auth(), async (req, res) => {
  const n = req.params.name;
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(n)) return res.status(400).end();
  if (req.user.role !== 'admin' && req.user.role !== 'manager' && !db.reports.some(r => r.techId === req.user.id && (r.billFile === n || r.payFile === n || (r.serial && r.serial.file === n)))) return res.status(403).end();
  res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
  return sendStoredFile(res, n);
});

// ---------- full backup for the PC / migration to another server (records + list of photos) and restore ----------
function cleanObjKeys(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = v;
  }
  return out;
}
function mergeByIdSafe(cur, inc) {
  const map = new Map();
  for (const x of (cur || [])) if (x && x.id) map.set(x.id, x);
  for (const x of (inc || [])) if (x && x.id && !map.has(x.id)) map.set(x.id, x);
  return [...map.values()];
}
app.get('/api/export/full.json', auth('admin'), (req, res) => {
  db.config.backupDate = today();
  addAudit(req, 'export_full', `Downloaded full portable backup (${db.items.length} items, ${db.reports.length} reports)`);
  save();
  const photos = [...new Set(db.reports.flatMap(r => [r.billFile, r.payFile, r.serial && r.serial.file].filter(Boolean)))];
  const { adminHash, adminDefault, otp, otps, adminPwVer, ...cfg } = db.config;          // secrets & auth state are never exported
  res.setHeader('Content-Disposition', `attachment; filename="kent-full-backup-${today()}.json"`);
  res.json({ version: 2, saved: new Date().toISOString(), data: { ...db, config: cfg }, photos });
});
app.post('/api/restore', auth('admin'), async (req, res) => {
  if (await limited(req.ip, 'restore', 5, 60 * 60e3)) return res.status(429).json({ error: 'Too many restore attempts. Wait before trying again.' });
  const b = req.body || {};
  const d = b.data && typeof b.data === 'object' ? b.data : (Array.isArray(b.items) || Array.isArray(b.reports) ? b : null);
  const mode = b.mode === 'merge' ? 'merge' : 'replace';
  const expectedWord = mode === 'merge' ? 'IMPORT' : 'RESTORE';
  if (b.confirm !== expectedWord || !d) return res.status(400).json({ error: `Type ${expectedWord} to confirm` });
  const keys = ['items', 'technicians', 'managers', 'allocations', 'reports', 'estimates', 'attendance'];
  for (const k of keys) if (d[k] !== undefined && !Array.isArray(d[k])) return res.status(400).json({ error: 'Bad backup file format: ' + k });
  const safeCfg = {};
  if (d.config && typeof d.config === 'object') {
    if (Number.isFinite(Number(d.config.estSeq))) safeCfg.estSeq = Math.floor(Number(d.config.estSeq));
    if (Number.isFinite(Number(d.config.robotSince))) safeCfg.robotSince = Number(d.config.robotSince);
    if (Number.isFinite(Number(d.config.lowStockThreshold))) safeCfg.lowStockThreshold = Math.min(50, Math.max(0, Math.floor(Number(d.config.lowStockThreshold))));
    if (typeof d.config.lowStockEmail === 'boolean') safeCfg.lowStockEmail = d.config.lowStockEmail;
    if (Number.isFinite(Number(d.config.amcDays))) safeCfg.amcDays = Math.min(730, Math.max(30, Math.floor(Number(d.config.amcDays))));
    if (d.config.payroll && typeof d.config.payroll === 'object') {
      const pr = cleanObjKeys(d.config.payroll);
      const cleanPr = {};
      for (const [tk, rv] of Object.entries(pr)) {
        if (rv && typeof rv === 'object') cleanPr[sid(tk)] = { base: Math.max(0, num(rv.base)), perDay: Math.max(0, num(rv.perDay)), perCase: Math.max(0, num(rv.perCase)), pct: Math.min(100, Math.max(0, num(rv.pct))) };
      }
      safeCfg.payroll = cleanPr;
    }
  }
  if (mode === 'merge') {
    const attMap = new Map();
    for (const a of (db.attendance || [])) attMap.set(`${a.techId}|${a.date}`, a);
    for (const a of (d.attendance || [])) if (a && a.techId && a.date && !attMap.has(`${a.techId}|${a.date}`)) attMap.set(`${a.techId}|${a.date}`, a);
    db = normDb({
      items: mergeByIdSafe(db.items, d.items),
      technicians: mergeByIdSafe(db.technicians, d.technicians),
      managers: mergeByIdSafe(db.managers, d.managers),
      allocations: mergeByIdSafe(db.allocations, d.allocations),
      reports: mergeByIdSafe(db.reports, d.reports),
      estimates: mergeByIdSafe(db.estimates, d.estimates),
      attendance: [...attMap.values()],
      audit: db.audit || [],
      config: { ...safeCfg, ...db.config, estSeq: Math.max(Number(db.config.estSeq || 0), Number(safeCfg.estSeq || 0)), backupDate: today() }
    });
    addAudit(req, 'import_merge', `Merged backup (${db.items.length} items, ${db.reports.length} reports, ${db.estimates.length} estimates)`);
  } else {
    db = normDb({
      items: d.items || [], technicians: d.technicians || [], managers: Array.isArray(d.managers) ? d.managers : (db.managers || []),
      allocations: d.allocations || [], reports: d.reports || [], estimates: d.estimates || [], attendance: d.attendance || [],
      audit: Array.isArray(d.audit) ? d.audit.slice(0, 500) : (db.audit || []),
      config: { ...safeCfg, adminHash: db.config.adminHash, adminDefault: db.config.adminDefault, adminPwVer: db.config.adminPwVer || 0, adminEmails: db.config.adminEmails, backupDate: today() }
    });
    addAudit(req, 'restore', `Full restore replaced data (${db.reports.length} reports, ${db.items.length} items)`);
  }
  save(); res.json({ ok: true, mode, counts: Object.fromEntries(keys.map(k => [k, db[k].length])) });
});
app.post('/api/restore/photo', auth('admin'), (req, res) => {
  const { name, data } = req.body || {};
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(String(name)) || !okImgStrict(data)) return res.status(400).json({ error: 'Bad photo' });
  putFile(name, Buffer.from(/^data:image\/(?:jpeg|png|webp);base64,(.+)$/s.exec(data)[1], 'base64'));
  res.json({ ok: true });
});

// ---------- PC backup tool: remove OLD photos online, only the ones the PC has confirmed it saved ----------
app.post('/api/photos/prune', auth('admin'), (req, res) => {
  const names = new Set(Array.isArray(req.body.names) ? req.body.names : []);
  const days = Math.max(7, Math.floor(num(req.body.days) || 60));
  const cutoff = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  let n = 0;
  for (const r of db.reports) {
    if (r.date >= cutoff || r.dstatus === 'pending') continue;          // recent cases and pending discounts keep their photos
    for (const k of ['billFile', 'payFile']) {
      const f = r[k];
      if (f && names.has(f)) { delFile(f); r[k] = ''; r.archived = true; n++; }
    }
  }
  if (n) save();
  usageCache.t = 0;
  res.json({ ok: true, deleted: n });
});

// ---------- downloads (admin) ----------
const csvSafe = c => {
  const s = String(c == null ? '' : c);
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return '"' + safe.replace(/"/g, '""') + '"';
};
const csv = rows => '\ufeff' + rows.map(r => r.map(csvSafe).join(',')).join('\r\n');
const pay = r => r.dstatus === 'approved' ? r.subtotal - r.discount : r.subtotal;
app.get('/api/export/sales.csv', auth(['admin', 'manager']), (req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="kent-sales-${today()}.csv"`);
  res.type('text/csv').send(csv([['Date', 'Technician', 'Tech ID', 'Customer', 'Phone', 'Case ID', 'Type', 'Address', 'Items', 'Subtotal', 'Discount', 'Discount status', 'Total payable', 'Payment', 'GPS', 'Notes']]
    .concat(db.reports.map(r => [r.date, r.techName, r.techId, r.customer, r.phone, r.caseId, r.type, r.address,
      r.lines.map(l => `${l.name} x${l.qty} ${l.foc ? 'FOC' : '@' + l.price}`).join('; ') + (r.other ? `; Other ${r.other}` : ''), r.subtotal, r.discount, r.dstatus, pay(r), r.payMode || '', r.geo ? `${r.geo.lat},${r.geo.lng}` : '', r.notes]))));
});
app.get('/api/export/stock.csv', auth(['admin', 'manager']), (req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="kent-stock-${today()}.csv"`);
  res.type('text/csv').send(csv([['Date', 'Technician', 'Tech ID', 'Item', 'Qty given']].concat(db.allocations.map(a => [a.date, a.techName, a.techId, a.itemName, a.qty]))));
});
app.get('/api/export/audit.csv', auth(['admin', 'manager']), (req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="kent-audit-${today()}.csv"`);
  res.type('text/csv').send(csv([['Timestamp', 'Actor', 'Role', 'Category', 'Severity', 'Action', 'Detail', 'IP', 'Device']]
    .concat((db.audit || []).map(a => [new Date(a.ts).toISOString(), a.actor, a.role, a.cat || 'admin', a.sev || 'info', a.action, a.detail, a.ip || '', a.ua || '']))));
});
app.get('/api/export/backup.json', auth('admin'), (req, res) => {
  db.config.backupDate = today(); save();
  res.setHeader('Content-Disposition', `attachment; filename="kent-backup-${today()}.json"`);
  res.json({ saved: today(), items: db.items, technicians: db.technicians.map(({ id, name }) => ({ id, name })), allocations: db.allocations, reports: db.reports, estimates: db.estimates, attendance: db.attendance });
});

// ---------- Kent portal robot (runs on the owner's PC, needs ROBOT_KEY in .env) ----------
const ROBOT_KEY = process.env.ROBOT_KEY || '';
// What the technician sees for the Kent approval: waiting | sending | sent | failed | manual | offline | '' (nothing)
// Technician view: a Draft case waiting for the serial number / warranty card. sent = time the technician last sent it.
const serialWaitFor = r => (r.kent && r.kent.status === 'pending' && (r.kent.kind === 'serial' || r.kent.kind === 'warranty'))
  ? { need: r.kent.kind, note: String(r.kent.note || '').slice(0, 300), ts: r.kent.ts, sent: r.serial ? r.serial.ts : 0 } : undefined;
const techKs = r => {
  const k = r.kent && r.kent.status;
  if (k === 'approval_sent') return 'sent';
  if (k === 'pending' && (r.kent.kind === 'serial' || r.kent.kind === 'warranty')) return 'serial';   // Draft machine: technician must send serial / warranty card
  if (k === 'failed' || k === 'pending') return 'failed';   // 'pending' = Case ID not found in Kent -> technician also sees "transferred to admin"
  if (k === 'working' || k === 'filled') return 'sending';
  if (k === 'manual') return 'manual';
  if (k === 'skipped' || k === 'cancelled' || r.type === 'Installation' || /offline/i.test(r.caseId || '')) return '';
  if (r.ts < (db.config.robotSince || 0)) return '';
  if (r.dstatus === 'pending') return 'discount';
  return robotOnline() ? 'waiting' : 'offline';   // robot PC off -> technician goes straight to the WhatsApp share
};
// Lightweight status for the technician's "sending approval" screen (polled every 2 seconds).
app.get('/api/reports/:id/ks', auth('tech'), async (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id && x.techId === req.user.id);
  if (!r) return res.status(404).json({ error: 'Not found' });
  const rSeen = await getRobotSeen();
  robotLastSeen = Math.max(robotLastSeen, rSeen);
  res.json({ ks: techKs(r) });
});
const robotOnline = () => Date.now() - robotLastSeen < 3 * 60 * 1000;   // robot asks for cases every minute; 3 min of silence = offline
let robotLastSeen = 0;                                   // synced via Redis on serverless hosts
async function markRobotSeen() {
  const wasOffline = !robotOnline();
  robotLastSeen = Date.now();
  if (redisOn) {
    try {
      await redisCmd('SET', 'kent:robotSeen', String(robotLastSeen), 'EX', 300);
      if (wasOffline) await redisCmd('INCR', 'kent:rev');
    } catch (e) {}
  }
}
async function getRobotSeen() {
  if (!redisOn) return robotLastSeen;
  const v = await redisCmd('GET', 'kent:robotSeen');
  return v ? Math.max(robotLastSeen, Number(v) || 0) : robotLastSeen;
}
// A case the robot may take: not touched yet, submitted after the robot first connected, no discount waiting, not install/offline.
// A case the robot was working on but never finished (PC shut down) is offered again after 3 minutes; the robot resumes it.
const staleWorking = r => !!r.kent && r.kent.status === 'working' && !r.kent.cancel && Date.now() - (r.kent.ts || 0) > 3 * 60 * 1000;
const robotOk = r => (!r.kent || staleWorking(r)) && r.ts >= (db.config.robotSince || 0) && r.type !== 'Installation' && !/offline/i.test(r.caseId || '');
// Priority cases first (the one the admin marked last goes first), then oldest first.
// Pending cases are looked at again every 15 minutes (up to 48 times = 12 hours). After that they wait for the admin (Go next / Done by hand).
const RECHECK_MS = 15 * 60 * 1000, MAX_CHECKS = 48;
const robotDue = r => !!r.kent && r.kent.status === 'pending' && (r.kent.next || 0) <= Date.now() && (r.kentChecks || 0) < MAX_CHECKS && r.ts >= (db.config.robotSince || 0);
const byPrio = (a, b) => (b.kentPrio || 0) - (a.kentPrio || 0) || (!!a.kent - !!b.kent) || a.ts - b.ts;   // priority first, then new cases, re-checks last
const robotAuth = async (req, res, next) => {
  if (ROBOT_KEY.length < 20 || !same(hmac(String(req.headers['x-robot-key'] || '')), hmac(ROBOT_KEY))) {
    if (await limited(req.ip, 'rbfail', 20, 15 * 60e3)) return res.status(429).json({ error: 'Too many invalid robot key attempts' });
    return res.status(401).json({ error: 'Bad robot key' });
  }
  next();
};
// New cases only: reports that existed before the robot first connected are never pushed. A discount waiting for approval does NOT hold the case back: the robot sends the customer approval at full price, and the Sales screen shows the discount only after it is approved.
// Draft machines: the serial number / warranty card that the technician sent (robot reads these fields).
const serialFields = r => r.serial ? { serialNo: r.serial.no, serialMode: r.serial.mode, serialInst: r.serial.inst, serialPur: r.serial.pur, serialCode: r.serial.code, serialFile: r.serial.file, serialTs: r.serial.ts } : {};
app.get('/api/robot/cases', robotAuth, async (req, res) => {
  await markRobotSeen();
  if (!db.config.robotSince) { db.config.robotSince = Date.now(); save(); await chain; }
  const list = db.reports.filter(r => robotOk(r) || robotDue(r)).sort(byPrio).map(r => ({
    id: r.id, ...serialFields(r), notes: String(r.notes || '').slice(0, 200), try: r.kentTry || 0, checks: r.kentChecks || 0, recheck: !!r.kent, force: !!r.kentForce, caseId: r.caseId, type: r.type, serviceOnly: !!r.serviceOnly || !r.lines.length, techName: r.techName, total: pay(r), other: r.other || 0,
    lines: r.lines.map(l => { const it = db.items.find(x => x.id === l.itemId); return { name: l.name, partCode: it ? it.partCode : '', qty: l.qty, foc: !!l.foc }; })
  }));
  res.json({ cases: list });
});
app.post('/api/robot/cases/:id/status', robotAuth, async (req, res) => {
  await markRobotSeen();
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  const st = String(req.body.status || ''); if (!['working', 'filled', 'approval_sent', 'failed', 'pending', 'skipped'].includes(st)) return res.status(400).json({ error: 'Bad status' });
  if (st === 'working' && r.kent && r.kent.status === 'cancelled') return res.status(409).json({ error: 'Removed from the queue by the admin' });   // admin removed it a moment before the robot took it
  if (st === 'pending') { r.kentChecks = (r.kentChecks || 0) + 1; r.kent = { status: 'pending', note: String(req.body.note || '').slice(0, 300), ts: Date.now(), kind: ['allocated', 'serial', 'warranty'].includes(req.body.kind) ? req.body.kind : 'notfound', checks: r.kentChecks, next: Date.now() + RECHECK_MS }; }
  else r.kent = { status: st, note: String(req.body.note || '').slice(0, 300), ts: Date.now() };
  if (st !== 'working') { delete r.kentPrio; delete r.kentForce; }
  save(); res.json({ ok: true });
});
// Technician: send the serial number (mode serial) or the warranty card (mode warranty) + photo for a Draft case the robot is waiting for.
app.post('/api/reports/:id/serial', auth('tech'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (r.techId !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not your case' });
  if (!r.kent || r.kent.status !== 'pending' || !['serial', 'warranty'].includes(r.kent.kind)) return res.status(400).json({ error: 'This case is not waiting for a serial number or warranty card' });
  const mode = (r.kent.kind === 'warranty' || req.body.mode === 'warranty') ? 'warranty' : 'serial';   // Kent did not find the serial -> warranty card only
  const no = String(req.body.serialNo || '').trim().toUpperCase().slice(0, 40);
  if (!no) return res.status(400).json({ error: 'Type the serial number' });
  const dOk = s => /^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/.test(s);
  const inst = String(req.body.inst || '').trim(), pur = String(req.body.pur || '').trim(), code = String(req.body.code || '').trim().toUpperCase().slice(0, 40);
  if (mode === 'warranty' && (!dOk(inst) || !dOk(pur) || !code)) return res.status(400).json({ error: 'Warranty card: installation date and purchase date (dd/mm/yyyy) and product code are required' });
  if (!okImgStrict(req.body.photo)) return res.status(400).json({ error: mode === 'warranty' ? 'Add a valid warranty card photo (JPEG/PNG/WebP)' : 'Add a valid serial number photo (JPEG/PNG/WebP)' });
  if (r.serial && r.serial.file) delFile(r.serial.file);
  r.serial = { no, mode, inst: mode === 'warranty' ? inst : '', pur: mode === 'warranty' ? pur : '', code: mode === 'warranty' ? code : '', file: saveImg(req.body.photo), ts: Date.now() };
  r.kentChecks = 0; r.kent.next = 0;                 // the robot looks at it again right away
  save(); res.json({ ok: true });
});
// Robot: download the serial / warranty photo of a case (only photos that belong to a case the robot may read).
app.get('/api/robot/files/:name', robotAuth, async (req, res) => {
  const n = req.params.name;
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(n) || !db.reports.some(r => r.serial && r.serial.file === n)) return res.status(404).end();
  return sendStoredFile(res, n);
});

// Robot asks before each big step whether the admin cancelled the case it is working on.
app.get('/api/robot/cases/:id/cancel', robotAuth, async (req, res) => {
  await markRobotSeen();
  const r = db.reports.find(x => x.id === req.params.id);
  if (r && r.kent && r.kent.status === 'working') r.kent.seen = Date.now();   // proof the robot is on THIS case (it asks every 0.5 s while working)
  res.json({ cancel: !!(r && r.kent && r.kent.status === 'working' && r.kent.cancel) });
});
// Admin: cancel the case the robot is working on. The robot stops at its next checkpoint and the case goes to Failed (finish it by hand).
app.post('/api/reports/:id/cancel', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (!r.kent || r.kent.status !== 'working') return res.status(400).json({ error: 'The robot is not working on this case' });
  const onIt = Date.now() - Math.max(r.kent.seen || 0, r.kent.ts || 0) < 10000;   // robot asked about THIS case in the last 10 s (or just started it)
  if (!onIt) r.kent = { status: 'failed', note: 'Cancelled by admin (robot was not on this case) - check Kent and finish by hand', ts: Date.now() };   // nobody is working on it: cancel at once
  else r.kent = { ...r.kent, cancel: true, note: 'Cancel requested - robot is stopping', ts: r.kent.ts };
  save(); res.json({ ok: true });
});
// Safety net: a cancel request that no robot answers within 10 s (robot closed or restarted mid-case) is completed here.
if (!process.env.VERCEL) {
  setInterval(() => {
    let changed = false;
    for (const r of db.reports) {
      if (r.kent && r.kent.status === 'working' && r.kent.cancel && Date.now() - Math.max(r.kent.seen || 0, r.kent.ts || 0) > 10000) {
        r.kent = { status: 'failed', note: 'Cancelled by admin (robot was not on this case) - check Kent and finish by hand', ts: Date.now() }; changed = true;
      }
    }
    if (changed) save();
  }, 3000);
}
// Admin: remove a WAITING case from the queue. The robot will never take it; finish it in Kent by hand if needed.
app.post('/api/reports/:id/dequeue', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (!robotOk(r)) return res.status(400).json({ error: 'This case is not waiting in the queue' });
  r.kent = { status: 'cancelled', note: 'Removed from queue by admin', ts: Date.now() }; delete r.kentPrio;
  save(); res.json({ ok: true });
});
// Admin: put a waiting case next in line (priority 1). It never interrupts the case the robot is working on now.
app.post('/api/reports/:id/priority', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (!robotOk(r)) return res.status(400).json({ error: 'This case is not waiting in the queue' });
  if (req.body.on === false) delete r.kentPrio; else r.kentPrio = Date.now();
  save(); res.json({ ok: true });
});
// Admin: "Go next" on a Pending case (urgent). It becomes priority 1: the robot works it right after the case it is working on now, even if Kent still shows Allocated.
app.post('/api/reports/:id/gonext', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (!r.kent || r.kent.status !== 'pending') return res.status(400).json({ error: 'Only Pending cases can go next' });
  r.kentTry = (r.kentTry || 0) + 1; delete r.kent; r.kentPrio = Date.now(); r.kentForce = true;
  save(); res.json({ ok: true });
});
// Admin: Retry a Failed case. It goes back to the queue as priority 1 and the robot starts it again from the beginning.
app.post('/api/reports/:id/retry', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (!r.kent || r.kent.status !== 'failed') return res.status(400).json({ error: 'Only Failed cases can be retried' });
  r.kentTry = (r.kentTry || 0) + 1; delete r.kent; r.kentPrio = Date.now(); delete r.kentForce;
  save(); res.json({ ok: true });
});
// Admin: a failed / pending / stuck / filled case was finished by hand - remove it from the Sending list.
app.post('/api/reports/:id/hand', auth('admin'), (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (!r.kent || !['failed', 'pending', 'working', 'filled'].includes(r.kent.status)) return res.status(400).json({ error: 'Nothing to clear for this case' });
  r.kent = { status: 'manual', note: 'Finished by hand', ts: Date.now() }; delete r.kentPrio; save(); res.json({ ok: true });
});

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err && err.message ? err.message : err);
  if (res.headersSent) return next(err);
  res.status(err && err.status && err.status < 500 ? err.status : 500).json({ error: err && err.type === 'entity.too.large' ? 'Upload too large (max 15 MB)' : 'Server error. Please try again.' });
});

if (!process.env.VERCEL) {
  ensureBootstrapped()
    .then(() => app.listen(PORT, () => console.log(`Kent stock app running on port ${PORT} - storage: ${pool ? (r2 ? 'supabase + r2' : 'database') : 'files'}`)))
    .catch(e => { console.error('Could not start:', e); process.exit(1); });
}
module.exports = app;

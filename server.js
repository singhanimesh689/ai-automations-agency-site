require('dotenv').config({ quiet: true });
const path = require('path');
const crypto = require('crypto');
const express = require('express');

const render = require('./lib/render');
const enquiries = require('./lib/enquiries');

const { site } = render;
const PORT = process.env.PORT === undefined ? 3000 : Number(process.env.PORT) || 0;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || ''; // no default: admin stays locked without it
const ADMIN_SECRET = process.env.ADMIN_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_COOKIE = 'admin_token';
const ADMIN_TTL_MS = 8 * 60 * 60 * 1000;
const LOCKED_MSG = 'Admin is locked: ADMIN_PASSWORD is not set on the server.';

const BUSINESS_TYPES = site.form.businessTypes;
const SERVICE_OPTIONS = site.form.services;
const MAX_SERVICE_VALUES = 20; // raw values before dedupe; more than this is not a real form
const LIMITS = { name: 80, businessName: 120, message: 1000 };
const MIN_FILL_MS = 3000;
const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000;

const app = express();
app.disable('x-powered-by');
// Behind Render/Railway's proxy set TRUST_PROXY=1 so req.ip is the real client IP.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// ---------- alternate hosts -> canonical domain ----------
const CANONICAL_HOST = site.siteUrl ? new URL(site.siteUrl).hostname.toLowerCase() : '';
// The canonical host and its apex/www twin are never redirected by the app: Render's edge redirects between
// them (apex -> www), and redirecting back from here would create a loop.
const TWIN_HOST = CANONICAL_HOST.startsWith('www.') ? CANONICAL_HOST.slice(4) : 'www.' + CANONICAL_HOST;
const REDIRECT_HOSTS = new Set((site.redirectHosts || []).map((h) => String(h).toLowerCase()).filter((h) => h !== CANONICAL_HOST && h !== TWIN_HOST));
const envOnrender = process.env.REDIRECT_ONRENDER_HOST;
const REDIRECT_ONRENDER = envOnrender === undefined || envOnrender === '' ? site.redirectOnrenderHost === true : ['true', '1'].includes(envOnrender.toLowerCase());
app.use((req, res, next) => {
  if (!CANONICAL_HOST || req.path === '/health' || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
  const host = String(req.hostname || '').toLowerCase();
  if (host === CANONICAL_HOST || host === TWIN_HOST) return next();
  if (REDIRECT_HOSTS.has(host) || (REDIRECT_ONRENDER && host.endsWith('.onrender.com'))) return res.redirect(301, site.siteUrl + req.originalUrl);
  next();
});

// ---------- security + cache headers ----------
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  });
  if (req.path.startsWith('/api/') || req.path === '/admin') res.set('Cache-Control', 'no-store');
  if (req.path === '/admin' || req.path.startsWith('/api/admin')) res.set('X-Robots-Tag', 'noindex');
  next();
});

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

// ---------- simple sliding-window rate limiter (per IP, in memory) ----------
function rateLimiter({ max, windowMs, onLimit }) {
  const hits = new Map();
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [ip, times] of hits) if (!times.length || times[times.length - 1] < cutoff) hits.delete(ip);
  }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || 'unknown';
    const times = (hits.get(ip) || []).filter((t) => t > now - windowMs);
    if (times.length >= max) {
      res.set('Retry-After', String(Math.ceil((times[0] + windowMs - now) / 1000)));
      return onLimit(req, res);
    }
    times.push(now);
    hits.set(ip, times);
    next();
  };
}
const isFormPost = (req) => !!req.is('application/x-www-form-urlencoded');
const enquiryLimiter = rateLimiter({
  max: 5,
  windowMs: 15 * 60 * 1000,
  onLimit: (req, res) => (isFormPost(req)
    ? res.redirect(303, '/?sent=limit#book')
    : res.status(429).json({ ok: false, error: 'Too many enquiries from your connection. Please wait a few minutes and try again.' })),
});
const loginLimiter = rateLimiter({
  max: 10,
  windowMs: 10 * 60 * 1000,
  onLimit: (req, res) => res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' }),
});

// ---------- pages ----------
const sendHtml = (res, body, status = 200) => res.status(status).set('Cache-Control', 'no-cache').type('html').send(body);

app.get('/health', (req, res) => res.json({ ok: true, storage: enquiries.USE_MONGO ? 'mongo' : 'file' }));
app.get('/', (req, res) => sendHtml(res, render.renderHome({ sent: req.query.sent })));
app.get('/privacy', (req, res) => sendHtml(res, render.renderPrivacy()));
app.get('/robots.txt', (req, res) => res.type('text/plain').set('Cache-Control', 'public, max-age=86400').send(render.robots()));
app.get('/sitemap.xml', (req, res) => res.type('application/xml').set('Cache-Control', 'public, max-age=86400').send(render.sitemap()));

// ---------- enquiries ----------
const clean = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
const oneLine = (v) => clean(v).replace(/[\r\n\t]+/g, ' ');
const ipHash = (ip) => crypto.createHash('sha256').update(`${ip}|${ADMIN_SECRET}`).digest('hex');

function validate(body) {
  const errors = {};
  const name = oneLine(body.name);
  const businessName = oneLine(body.businessName);
  const businessType = oneLine(body.businessType);
  const message = clean(body.message).replace(/\r\n?/g, '\n');
  const phone = enquiries.normalizePhone(body.phone);
  if (!name) errors.name = 'Please enter your name.';
  else if (name.length > LIMITS.name) errors.name = `Please keep your name under ${LIMITS.name} characters.`;
  if (!businessName) errors.businessName = 'Please enter your business name.';
  else if (businessName.length > LIMITS.businessName) errors.businessName = `Please keep the business name under ${LIMITS.businessName} characters.`;
  if (!BUSINESS_TYPES.includes(businessType)) errors.businessType = 'Please choose a type of business.';
  if (!phone) errors.phone = 'Please enter a valid Indian mobile number, e.g. 98765 43210.';
  // services: optional; JSON array or single string, or repeated urlencoded fields. Allow-listed and deduped.
  const rawServices = body.services == null || body.services === '' ? [] : [].concat(body.services);
  const services = [...new Set(rawServices.map((s) => (typeof s === 'string' ? oneLine(s) : null)))];
  if (rawServices.length > MAX_SERVICE_VALUES || services.some((s) => !SERVICE_OPTIONS.includes(s))) errors.services = 'Please choose from the listed options.';
  if (message.length > LIMITS.message) errors.message = `Please keep your message under ${LIMITS.message} characters.`;
  return { errors, data: { name, businessName, businessType, phone, services, message } };
}

app.post('/api/enquiries', enquiryLimiter, async (req, res) => {
  const form = isFormPost(req);
  if (!form && !req.is('application/json')) {
    return res.status(415).json({ ok: false, error: 'Please send the form as JSON.', errors: { form: 'Please send the form as JSON.' } });
  }
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const done = () => (form ? res.redirect(303, '/?sent=1#book') : res.json({ ok: true }));

  // formTs: epoch ms rendered into the form by the server. Missing/garbled/older than 24h -> ask for a reload.
  const ts = Number(body.formTs);
  const age = Date.now() - ts;
  if (!/^\d{12,14}$/.test(String(body.formTs ?? '')) || age > MAX_FORM_AGE_MS) {
    const msg = 'This form has expired. Please reload the page and try again.';
    return form ? res.redirect(303, '/?sent=error#book') : res.status(400).json({ ok: false, errors: { form: msg } });
  }
  // Bots: honeypot filled, or submitted faster than a human could (or "from the future"). Pretend it worked.
  if (clean(body.website) || age < MIN_FILL_MS) return done();

  const { errors, data } = validate(body);
  if (Object.keys(errors).length) {
    return form ? res.redirect(303, '/?sent=error#book') : res.status(400).json({ ok: false, errors });
  }
  await enquiries.add({ ...data, userAgent: req.get('user-agent'), ipHash: ipHash(req.ip || '') });
  console.log(`[enquiries] new enquiry saved (${data.businessType})`); // never log personal details
  done();
});

// ---------- admin ----------
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest();
const sign = (payload) => crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('hex');

function makeToken() {
  const exp = String(Date.now() + ADMIN_TTL_MS);
  return `${exp}.${sign(exp)}`;
}
function validToken(token) {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  const expected = Buffer.from(sign(exp));
  const given = Buffer.from(sig);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}
function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; }
    }
  }
  return null;
}
function requireAdmin(req, res, next) {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: LOCKED_MSG });
  if (validToken(readCookie(req, ADMIN_COOKIE))) return next();
  res.status(401).json({ error: 'Not logged in.' });
}

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/api/admin/status', (req, res) => res.json({ brandName: site.brandName, locked: !ADMIN_PASSWORD }));

app.post('/api/admin/login', loginLimiter, (req, res) => {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: LOCKED_MSG });
  const password = req.body?.password;
  // Compare fixed-length hashes so timingSafeEqual works for any input length.
  if (typeof password !== 'string' || !crypto.timingSafeEqual(sha256(password), sha256(ADMIN_PASSWORD))) {
    return res.status(401).json({ error: 'Wrong password.' });
  }
  res.cookie(ADMIN_COOKIE, makeToken(), { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: ADMIN_TTL_MS, path: '/' });
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie(ADMIN_COOKIE, { httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' });
  res.json({ ok: true });
});

app.get('/api/admin/enquiries', requireAdmin, async (req, res) => {
  res.json({ storage: enquiries.USE_MONGO ? 'mongo' : 'file', enquiries: await enquiries.list() });
});

app.get('/api/admin/enquiries.csv', requireAdmin, async (req, res) => {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="enquiries-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('﻿' + enquiries.toCSV(await enquiries.list())); // BOM so Excel reads UTF-8
});

app.post('/api/admin/enquiries/:id/status', requireAdmin, async (req, res) => {
  const status = req.body?.status;
  if (!enquiries.STATUSES.includes(status)) return res.status(400).json({ error: 'Status must be new, contacted or closed.' });
  const updated = await enquiries.setStatus(String(req.params.id), status);
  if (!updated) return res.status(404).json({ error: 'Enquiry not found.' });
  res.json({ ok: true, enquiry: updated });
});

// ---------- static + errors ----------
const IMMUTABLE = 'public, max-age=31536000, immutable';
const WEEK_ASSET = /^\/(img|brand)\/|^\/(favicon[^/]*|apple-touch-icon\.png|icon-[^/]+\.png|sanyukti-mark\.svg)$/;
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d',
  index: false,
  // Runs before serve-static sets its own Cache-Control, so these win over maxAge.
  setHeaders(res) {
    const { path: p, query } = res.req;
    if (p.startsWith('/fonts/') || (render.assets[p] && query.v)) res.set('Cache-Control', IMMUTABLE);
    else if (WEEK_ASSET.test(p)) res.set('Cache-Control', 'public, max-age=604800');
  },
}));

app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'Not found.' }));
app.use((req, res) => sendHtml(res.set('X-Robots-Tag', 'noindex'), render.render404(), 404));

// Malformed JSON, oversized bodies, and anything unexpected end up here.
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('[server] error:', err.message);
  if (res.headersSent) return res.end();
  const msg = status === 413 ? 'That is too much text. Please shorten your message.' : status < 500 ? 'Bad request.' : 'Something went wrong. Please try again.';
  res.status(status).json({ ok: false, error: msg, errors: { form: msg } });
});

const server = app.listen(PORT, () => {
  console.log(`${site.brandName} site on http://localhost:${server.address().port}  (admin: /admin)`);
  console.log(enquiries.USE_MONGO ? 'Enquiry storage: MongoDB' : `Enquiry storage: file ${enquiries.FILE} (wiped on restart on free hosting - set MONGODB_URI)`);
  if (!ADMIN_PASSWORD) console.warn('WARNING: ADMIN_PASSWORD is not set - the admin page is locked.');
});

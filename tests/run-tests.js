// Plain node + assert integration tests. Spawns the real server twice on random ports.
const assert = require('assert');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'agency-site-test-'));
const PASSWORD = crypto.randomBytes(18).toString('hex');
const children = [];

function startServer(extraEnv) {
  const env = { ...process.env, PORT: '0', TRUST_PROXY: '1', MONGODB_URI: '', SITE_URL: '', ADMIN_PASSWORD: '', SITE_CONFIG_FILE: '', ...extraEnv };
  // cwd = temp dir so a developer's .env is never picked up by dotenv.
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, cwd: TMP, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  let log = '';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start:\n' + log)), 10000);
    child.stderr.on('data', (d) => { log += d; });
    child.stdout.on('data', (d) => {
      log += d;
      const m = log.match(/http:\/\/localhost:(\d+)/);
      if (m) { clearTimeout(timer); resolve({ base: `http://localhost:${m[1]}`, log: () => log }); }
    });
    child.on('exit', (code) => reject(new Error(`server exited (${code}):\n${log}`)));
  });
}

let ipCounter = 1;
const freshIp = () => `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
const oldTs = () => String(Date.now() - 5000);

function postJson(base, url, body, { ip = freshIp(), cookie } = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Forwarded-For': ip };
  if (cookie) headers.Cookie = cookie;
  return fetch(base + url, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}
const enquiry = (o = {}) => ({ name: 'Test Owner', businessName: 'Test Gym', businessType: 'Gym', phone: '9876543210', message: 'Hello', website: '', formTs: oldTs(), ...o });

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const FORBIDDEN = [/testimonial/i, /trusted by/i, /clients served/i, /5-star/i, /★/, /years of experience/i, /case stud/i, /most popular/i, /aggregateRating/i];

async function main() {
  const altConfigFile = path.join(TMP, 'alt-site.json');
  const alt = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'site.json'), 'utf8'));
  alt.brandName = 'Zebra Test Brand';
  alt.contact = { phone: '+91 98765 00000', whatsapp: '+91 98765 00000', email: 'owner@example.test' };
  fs.writeFileSync(altConfigFile, JSON.stringify(alt));

  const a = await startServer({ ADMIN_PASSWORD: PASSWORD, ENQUIRIES_FILE: path.join(TMP, 'a.json'), SITE_URL: 'https://example.test/' });
  const b = await startServer({ ENQUIRIES_FILE: path.join(TMP, 'b.json'), SITE_CONFIG_FILE: altConfigFile });
  const A = a.base;
  const B = b.base;
  const stored = () => (fs.existsSync(path.join(TMP, 'a.json')) ? JSON.parse(fs.readFileSync(path.join(TMP, 'a.json'), 'utf8')) : []);
  let cookie;

  // ---------- pages ----------
  test('GET / renders brand, live demo, prices, no empty contact links, valid JSON-LD', async () => {
    const res = await fetch(A + '/');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
    const html = await res.text();
    assert.ok(html.includes('Animesh Singh – AI Automations'));
    assert.ok(html.includes('lang="en-GB"'));
    assert.ok(html.includes('Live demo'));
    assert.ok(html.includes('Fictional gym'));
    for (const p of ['₹3,000', '₹1,000', '₹5,000', '₹2,000', '₹7,000', '₹3,000', '₹12,000', '₹22,000', '₹30,000']) assert.ok(html.includes(p), p);
    assert.ok(!/href="(tel:|mailto:|https:\/\/wa\.me\/)"/.test(html), 'empty contact link');
    assert.ok(!/tel:|mailto:|wa\.me/.test(html), 'contact links shown although config is empty');
    assert.ok(html.includes('<link rel="canonical" href="https://example.test/">'));
    assert.ok(html.includes('content="https://example.test/img/desktop-landing-top.png"'));
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.strictEqual(blocks.length, 2);
    assert.ok(blocks.some((d) => d['@type'] === 'FAQPage' && d.mainEntity.length >= 10));
    assert.ok(blocks.some((d) => d['@type'] === 'ProfessionalService' && d.founder.name === 'Animesh Singh'));
    assert.ok(!/"(aggregateRating|review)"\s*:/.test(JSON.stringify(blocks)));
    for (const m of html.matchAll(/<img [^>]*>/g)) assert.match(m[0], /alt="[^"]+".*width="\d+".*height="\d+"|width="\d+" height="\d+" alt="[^"]+"/, m[0]);
    assert.match(html, /name="formTs" value="\d{13}"/);
  });

  test('forbidden claims are absent from rendered pages', async () => {
    for (const url of ['/', '/privacy', '/admin']) {
      const html = await (await fetch(A + url)).text();
      for (const re of FORBIDDEN) assert.ok(!re.test(html), `${url} contains ${re}`);
    }
  });

  test('SITE_CONFIG_FILE rebrands the page and filled contact details appear', async () => {
    const html = await (await fetch(B + '/')).text();
    assert.ok(html.includes('Zebra Test Brand'));
    assert.ok(!html.includes('Animesh Singh – AI Automations'));
    assert.ok(html.includes('href="tel:+919876500000"'));
    assert.ok(html.includes('href="https://wa.me/919876500000"'));
    assert.ok(html.includes('href="mailto:owner@example.test"'));
    assert.ok(!html.includes('rel="canonical"'), 'no canonical without siteUrl');
    assert.ok(!html.includes('og:image'), 'no og:image without siteUrl');
    const status = await (await fetch(B + '/api/admin/status')).json();
    assert.strictEqual(status.brandName, 'Zebra Test Brand');
  });

  test('/privacy, /robots.txt, /sitemap.xml, /health, 404', async () => {
    const priv = await fetch(A + '/privacy');
    assert.strictEqual(priv.status, 200);
    assert.match(await priv.text(), /Last updated/);
    const robots = await (await fetch(A + '/robots.txt')).text();
    assert.match(robots, /Disallow: \/admin/);
    assert.match(robots, /Disallow: \/api\//);
    const sm = await fetch(A + '/sitemap.xml');
    assert.strictEqual(sm.status, 200);
    const smText = await sm.text();
    assert.ok(smText.includes('<loc>https://example.test/</loc>') && smText.includes('<loc>https://example.test/privacy</loc>'));
    const smB = await (await fetch(B + '/sitemap.xml')).text();
    assert.ok(smB.includes('<urlset') && !smB.includes('<loc>'));
    assert.deepStrictEqual(await (await fetch(A + '/health')).json(), { ok: true, storage: 'file' });
    const nf = await fetch(A + '/nope');
    assert.strictEqual(nf.status, 404);
    const css = await fetch(A + '/styles.css');
    assert.match(css.headers.get('cache-control'), /max-age=86400/);
  });

  // ---------- enquiries ----------
  test('valid enquiry is saved with normalised phone, hashed ip, no raw ip', async () => {
    const res = await postJson(A, '/api/enquiries', enquiry({ name: 'Priya', phone: '+91 98765 43210' }), { ip: '203.0.113.9' });
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(await res.json(), { ok: true });
    assert.strictEqual(res.headers.get('cache-control'), 'no-store');
    const rec = stored().find((e) => e.name === 'Priya');
    assert.ok(rec);
    assert.strictEqual(rec.phone, '9876543210');
    assert.strictEqual(rec.status, 'new');
    assert.match(rec.id, /^[0-9a-f-]{36}$/);
    assert.match(rec.ipHash, /^[0-9a-f]{64}$/);
    assert.ok(!JSON.stringify(rec).includes('203.0.113.9'));
    assert.ok(!a.log().includes('9876543210'), 'phone number logged');
  });

  test('phone variants normalise; invalid phone rejected', async () => {
    for (const [p, want] of [['098765 43211', '9876543211'], ['91-98765-43212', '9876543212']]) {
      const res = await postJson(A, '/api/enquiries', enquiry({ name: 'Ph ' + want, phone: p }));
      assert.strictEqual(res.status, 200);
      assert.strictEqual(stored().find((e) => e.name === 'Ph ' + want).phone, want);
    }
    for (const p of ['12345', '5876543210', 'abcdefghij']) {
      const res = await postJson(A, '/api/enquiries', enquiry({ phone: p }));
      assert.strictEqual(res.status, 400);
      assert.ok((await res.json()).errors.phone);
    }
  });

  test('missing required fields give 400 with field errors', async () => {
    const res = await postJson(A, '/api/enquiries', { formTs: oldTs() });
    assert.strictEqual(res.status, 400);
    const { ok, errors } = await res.json();
    assert.strictEqual(ok, false);
    for (const f of ['name', 'businessName', 'businessType', 'phone']) assert.ok(errors[f], f);
  });

  test('invalid business type rejected', async () => {
    const res = await postJson(A, '/api/enquiries', enquiry({ businessType: 'Casino' }));
    assert.strictEqual(res.status, 400);
    assert.ok((await res.json()).errors.businessType);
  });

  test('oversize message and body rejected; control chars stripped', async () => {
    let res = await postJson(A, '/api/enquiries', enquiry({ message: 'x'.repeat(1001) }));
    assert.strictEqual(res.status, 400);
    assert.ok((await res.json()).errors.message);
    res = await postJson(A, '/api/enquiries', enquiry({ name: 'n'.repeat(81) }));
    assert.strictEqual(res.status, 400);
    res = await postJson(A, '/api/enquiries', enquiry({ message: 'x'.repeat(20000) }));
    assert.strictEqual(res.status, 413);
    res = await postJson(A, '/api/enquiries', enquiry({ name: 'Ctl\u0007Name\u0000' }));
    assert.strictEqual(res.status, 200);
    assert.ok(stored().some((e) => e.name === 'CtlName'));
  });

  test('non-JSON and malformed bodies rejected gracefully', async () => {
    let res = await fetch(A + '/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'text/plain', 'X-Forwarded-For': freshIp() }, body: 'hi' });
    assert.strictEqual(res.status, 415);
    assert.strictEqual((await res.json()).ok, false);
    res = await postJson(A, '/api/enquiries', '{bad json');
    assert.strictEqual(res.status, 400);
    assert.strictEqual((await res.json()).ok, false);
  });

  test('honeypot filled -> fake success, not stored', async () => {
    const before = stored().length;
    const res = await postJson(A, '/api/enquiries', enquiry({ name: 'Honey Bot', website: 'http://spam.example' }));
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(await res.json(), { ok: true });
    assert.strictEqual(stored().length, before);
  });

  test('too-fast or future timestamp -> fake success, not stored; missing/expired -> 400', async () => {
    const before = stored().length;
    for (const ts of [String(Date.now() - 500), String(Date.now() + 60000)]) {
      const res = await postJson(A, '/api/enquiries', enquiry({ name: 'Fast Bot', formTs: ts }));
      assert.strictEqual(res.status, 200);
    }
    assert.strictEqual(stored().length, before);
    for (const ts of [undefined, 'abc', String(Date.now() - 25 * 3600 * 1000)]) {
      const res = await postJson(A, '/api/enquiries', enquiry({ formTs: ts }));
      assert.strictEqual(res.status, 400);
      assert.ok((await res.json()).errors.form);
    }
  });

  test('urlencoded no-JS fallback redirects with banner', async () => {
    const body = new URLSearchParams(enquiry({ name: 'Form Post' })).toString();
    const res = await fetch(A + '/api/enquiries', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': freshIp() }, body });
    assert.strictEqual(res.status, 303);
    assert.strictEqual(res.headers.get('location'), '/?sent=1#book');
    assert.ok(stored().some((e) => e.name === 'Form Post'));
    assert.match(await (await fetch(A + '/?sent=1')).text(), /I&#39;ll get back to you soon/);
  });

  test('rate limit returns 429 after 5 enquiries', async () => {
    const ip = '198.51.100.77';
    for (let i = 0; i < 5; i++) assert.notStrictEqual((await postJson(A, '/api/enquiries', enquiry({ businessType: 'Nope' }), { ip })).status, 429);
    const res = await postJson(A, '/api/enquiries', enquiry(), { ip });
    assert.strictEqual(res.status, 429);
    assert.ok((await res.json()).error);
  });

  // ---------- admin ----------
  test('admin endpoints 401 without cookie', async () => {
    assert.strictEqual((await fetch(A + '/api/admin/enquiries')).status, 401);
    assert.strictEqual((await fetch(A + '/api/admin/enquiries.csv')).status, 401);
    assert.strictEqual((await postJson(A, '/api/admin/enquiries/x/status', { status: 'closed' })).status, 401);
    assert.strictEqual((await fetch(A + '/api/admin/enquiries', { headers: { Cookie: 'admin_token=9999999999999.deadbeef' } })).status, 401);
    const page = await fetch(A + '/admin');
    assert.strictEqual(page.status, 200);
    assert.strictEqual(page.headers.get('x-robots-tag'), 'noindex');
    assert.strictEqual(page.headers.get('cache-control'), 'no-store');
  });

  test('wrong password 401; right password sets cookie and lists enquiries', async () => {
    assert.strictEqual((await postJson(A, '/api/admin/login', { password: 'wrong' })).status, 401);
    const res = await postJson(A, '/api/admin/login', { password: PASSWORD });
    assert.strictEqual(res.status, 200);
    const setCookie = res.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    cookie = setCookie.split(';')[0];
    const list = await (await fetch(A + '/api/admin/enquiries', { headers: { Cookie: cookie } })).json();
    assert.strictEqual(list.storage, 'file');
    assert.ok(list.enquiries.some((e) => e.name === 'Priya'));
    const times = list.enquiries.map((e) => e.createdAt);
    assert.deepStrictEqual(times, [...times].sort().reverse());
  });

  test('status update works and validates', async () => {
    const id = stored().find((e) => e.name === 'Priya').id;
    let res = await postJson(A, `/api/admin/enquiries/${id}/status`, { status: 'contacted' }, { cookie });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(stored().find((e) => e.id === id).status, 'contacted');
    res = await postJson(A, `/api/admin/enquiries/${id}/status`, { status: 'deleted' }, { cookie });
    assert.strictEqual(res.status, 400);
    res = await postJson(A, '/api/admin/enquiries/no-such-id/status', { status: 'closed' }, { cookie });
    assert.strictEqual(res.status, 404);
  });

  test('CSV escapes formula cells', async () => {
    await postJson(A, '/api/enquiries', enquiry({ name: '=HYPERLINK("x")', businessName: '+cmd', message: '@SUM(A1)' }));
    const res = await fetch(A + '/api/admin/enquiries.csv', { headers: { Cookie: cookie } });
    assert.strictEqual(res.status, 200);
    const csv = await res.text();
    assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
    assert.ok(csv.includes(`"'+cmd"`));
    assert.ok(csv.includes(`"'@SUM(A1)"`));
    assert.ok(!/(^|,)"[=+\-@]/m.test(csv));
  });

  test('logout clears cookie', async () => {
    const res = await postJson(A, '/api/admin/logout', {}, { cookie });
    assert.match(res.headers.get('set-cookie'), /admin_token=;/);
  });

  test('no ADMIN_PASSWORD -> admin locked (503)', async () => {
    const res = await postJson(B, '/api/admin/login', { password: '' });
    assert.strictEqual(res.status, 503);
    assert.strictEqual((await res.json()).error, 'Admin is locked: ADMIN_PASSWORD is not set on the server.');
    assert.strictEqual((await postJson(B, '/api/admin/login', { password: 'demo123' })).status, 503);
    assert.strictEqual((await fetch(B + '/api/admin/enquiries')).status, 503);
    assert.strictEqual((await (await fetch(B + '/api/admin/status')).json()).locked, true);
    assert.match(b.log(), /ADMIN_PASSWORD is not set/);
  });

  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`ok   ${t.name}`);
    } catch (err) {
      failed++;
      console.log(`FAIL ${t.name}\n     ${err.stack.split('\n').slice(0, 3).join('\n     ')}`);
    }
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed`);
  return failed;
}

main()
  .then((failed) => { process.exitCode = failed ? 1 : 0; })
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => {
    for (const c of children) c.kill();
    fs.rmSync(TMP, { recursive: true, force: true });
  });

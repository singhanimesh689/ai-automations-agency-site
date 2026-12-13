// Plain node + assert integration tests. Spawns the real server twice on random ports.
const assert = require('assert');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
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
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'site.json'), 'utf8'));
const ldBlocks = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const ldGraph = (html) => { const b = ldBlocks(html); assert.strictEqual(b.length, 1, 'one JSON-LD block'); return b[0]['@graph']; };
const unesc = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const meta = (html, attr, name) => { const m = html.match(new RegExp(`<meta ${attr}="${name.replace(/[.:]/g, '\\$&')}" content="([^"]*)">`)); return m && unesc(m[1]); };
const FORBIDDEN = [/testimonial/i, /trusted by/i, /clients served/i, /5-star/i, /★/, /years of experience/i, /case stud/i, /most popular/i, /aggregateRating/i, /guarantee/i, /money[- ]back/i, /risk[- ]free/i];

async function main() {
  const altConfigFile = path.join(TMP, 'alt-site.json');
  const alt = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'site.json'), 'utf8'));
  alt.brandName = 'Zebra Test Brand';
  alt.displayName = 'Zebra Test Brand';
  alt.shortName = 'Zebra';
  alt.about = alt.about.map((p) => p.replaceAll('Sanyukti', alt.brandName));
  alt.contact = { phone: '+91 98765 00000', whatsapp: '+91 98765 00000', email: 'owner@example.test' };
  alt.siteUrl = ''; // no site URL at all: no canonical/og tags and no host redirects
  // No seo.pages/lastmod -> fallback titles; one valid and one hostile verification token.
  alt.seo = { googleSiteVerification: 'zebra_Verify-123', bingSiteVerification: 'bad"><script>x</script>' };
  fs.writeFileSync(altConfigFile, JSON.stringify(alt));

  const a = await startServer({ ADMIN_PASSWORD: PASSWORD, ENQUIRIES_FILE: path.join(TMP, 'a.json'), SITE_URL: 'https://example.test/' });
  const b = await startServer({ ENQUIRIES_FILE: path.join(TMP, 'b.json'), SITE_CONFIG_FILE: altConfigFile });
  const c = await startServer({ ENQUIRIES_FILE: path.join(TMP, 'c.json'), REDIRECT_ONRENDER_HOST: 'true' });
  const d = await startServer({ ENQUIRIES_FILE: path.join(TMP, 'd.json'), REDIRECT_ONRENDER_HOST: 'false' });
  const A = a.base;
  const B = b.base;
  const C = c.base;
  const D = d.base;
  // fetch() forbids setting Host, so use node:http for host-based requests.
  const hostReq = (base, url, host, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = http.request(base + url, { method, headers: { ...headers, Host: host } }, (res) => { res.resume(); res.on('end', () => resolve(res)); });
    req.on('error', reject);
    req.end(body);
  });
  const stored = () => (fs.existsSync(path.join(TMP, 'a.json')) ? JSON.parse(fs.readFileSync(path.join(TMP, 'a.json'), 'utf8')) : []);
  let cookie;

  // ---------- pages ----------
  test('desktop hero top-aligned; hero cta-row keeps both CTAs', async () => {
    const css = await (await fetch(A + '/styles.css')).text();
    assert.match(css, /@media\s*\(\s*min-width:\s*1081px\s*\)\s*\{[^@]*?\.hero-grid\s*\{[^}]*align-items:\s*start/);
    const html = await (await fetch(A + '/')).text();
    assert.match(html, /<div class="cta-row">\s*<a[^>]*>Book a free demo[\s\S]*?<\/a>\s*<span class="demo-picker"><a[^>]*>[\s\S]*?Try the live demo<svg[^>]*><path[^>]*\/><\/svg><\/a><div class="demo-panel"[\s\S]*?<\/div><\/span>\s*<\/div>/);
  });

  test('demo picker: 3 triggers fall back to #demo; 3 hidden panels list both demos; footer untouched', async () => {
    const html = await (await fetch(A + '/')).text();
    const r = cfg.restaurantDemo;
    const ids = ['demo-menu-header', 'demo-menu-hero', 'demo-menu-final'];
    const hrefs = { 'demo-menu-header': '/#demo', 'demo-menu-hero': '#demo', 'demo-menu-final': '#demo' };
    for (const id of ids) {
      assert.match(html, new RegExp(`<a class="demo-trigger[^"]*" href="${hrefs[id]}" aria-controls="${id}">`), id);
      const panels = [...html.matchAll(new RegExp(`<div class="demo-panel" id="${id}" hidden>([\\s\\S]*?)</div>`, 'g'))];
      assert.strictEqual(panels.length, 1, `${id} unique`);
      const p = panels[0][1];
      for (const s of [`href="${cfg.demo.webUrl}" rel="noopener"`, `href="${r.customerUrl}" rel="noopener"`, `href="${r.ownerUrl}" rel="noopener"`,
        'Gym demo (IronPulse Fitness)', 'Restaurant demo (Swad Sangam)', 'Customer chat', 'Owner dashboard', 'Fictional gym', 'Fictional restaurant']) assert.ok(p.includes(s), `${id}: ${s}`);
    }
    assert.strictEqual((html.match(/class="demo-picker"/g) || []).length, 3);
    assert.strictEqual(html.match(/<header[\s\S]*?<\/header>/)[0].match(/class="demo-picker"/g).length, 1, 'header has the picker');
    const footer = html.match(/<footer[\s\S]*?<\/footer>/)[0];
    assert.ok(footer.includes(`<a href="${cfg.demo.webUrl}" rel="noopener">Live demo</a>`), 'footer plain Live demo link');
    assert.ok(!/demo-picker|demo-panel|aria-controls/.test(footer), 'no picker in footer');
    // header picker on every page, with the same unique id
    const priv = await (await fetch(A + '/privacy')).text();
    assert.strictEqual((priv.match(/id="demo-menu-header"/g) || []).length, 1);
    const js = html.match(/<script src="(\/app\.js\?v=[^"]+)"/)[1];
    const appJs = await (await fetch(A + js)).text();
    assert.ok(appJs.length > 0);
    for (const s of ['.demo-picker', 'aria-expanded', "'Escape'", "'ArrowDown'", 'focusout', "classList.add('js')", "classList.add('up')", 'innerHeight']) assert.ok(appJs.includes(s), s);
    // panels must not be clipped by the hero, and can open upwards
    const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
    assert.ok(!/\.hero \{[^}]*overflow: hidden/.test(css), '.hero does not clip the demo panel');
    assert.match(css, /\.demo-picker\.up \.demo-panel \{[^}]*bottom:/);
  });

  test('GET / renders brand, live demo, prices, no empty contact links, valid JSON-LD', async () => {
    const res = await fetch(A + '/');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
    const html = await res.text();
    assert.ok(html.includes('Sanyukti'));
    assert.ok(html.includes('<html lang="en-IN">'));
    assert.ok(html.includes('Live demo'));
    assert.ok(html.includes('Fictional gym'));
    for (const p of ['₹3,000', '₹1,000', '₹5,000', '₹2,000', '₹7,000', '₹3,000', '₹12,000', '₹22,000', '₹30,000']) assert.ok(html.includes(p), p);
    assert.ok(!/href="(tel:|mailto:|https:\/\/wa\.me\/)"/.test(html), 'empty contact link');
    assert.ok(!/tel:|mailto:|wa\.me/.test(html), 'contact links shown although config is empty');
    // Server A has SITE_URL=https://example.test/, but config siteUrl wins.
    assert.ok(html.includes('<link rel="canonical" href="https://www.sanyukti.com/">'));
    assert.ok(html.includes('<meta property="og:url" content="https://www.sanyukti.com/">'));
    assert.ok(html.includes('<meta property="og:image" content="https://www.sanyukti.com/img/og-image.png">'));
    assert.ok(!html.includes('example.test'), 'SITE_URL env must not override config siteUrl');
    const blocks = ldGraph(html);
    assert.ok(blocks.some((d) => d['@type'] === 'FAQPage' && d.mainEntity.length >= 10));
    assert.ok(blocks.some((d) => d['@type'] === 'Organization' && d.founder.name === 'Animesh Singh'));
    assert.ok(!/"(aggregateRating|review)"\s*:/.test(JSON.stringify(blocks)));
    for (const m of html.matchAll(/<img [^>]*>/g)) if (!m[0].includes('aria-hidden="true"')) assert.match(m[0], /alt="[^"]+".*width="\d+".*height="\d+"|width="\d+" height="\d+" alt="[^"]+"/, m[0]);
    assert.match(html, /name="formTs" value="\d{13}"/);
  });

  test('v2 sections render: why me, services, industries, service checkboxes, new types', async () => {
    const html = await (await fetch(A + '/')).text();
    for (const t of ['Why work with us', 'id="services"', 'Coming soon', 'Who we work with', 'Free missed-enquiry check', 'Ask for a quote', 'Book a free check', 'href="/#services"', 'Salons and spas', 'Real estate']) assert.ok(html.includes(t), t);
    assert.match(html, /<fieldset[^>]*>\s*<legend>What do you need\?/);
    assert.strictEqual((html.match(/type="checkbox" name="services"/g) || []).length, 10);
    for (const t of ['Salon', 'Restaurant', 'Real estate', 'CA firm', 'PG hostel', 'Gym', 'Other']) assert.ok(html.includes(`<option value="${t}">`), t);
    assert.ok(html.includes(`<meta name="description" content="${cfg.metaDescription}">`));
    assert.match(await (await fetch(A + '/privacy')).text(), /what you need/);
  });

  test('forbidden claims are absent from rendered pages', async () => {
    for (const url of ['/', '/privacy', '/admin']) {
      const html = await (await fetch(A + url)).text();
      for (const re of FORBIDDEN) assert.ok(!re.test(html), `${url} contains ${re}`);
    }
  });

  test('visitor copy uses we/our/us, not first-person singular', async () => {
    // Customer-voice FAQ questions: the visitor is speaking, not the business.
    const ALLOWED = ['Do I need a technical person?', 'Can I cancel?', "Is my customers' data safe?"];
    const SINGULAR = /\b(I|I'm|I'll|I've|I'd|me|my|My|Me|myself)\b/g;
    const visibleText = (html) => html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    // B has an email configured, so the privacy page's other deletion branch is covered too.
    for (const [base, url] of [[A, '/'], [A, '/privacy'], [A, '/no-such-page'], [B, '/'], [B, '/privacy']]) {
      let text = visibleText(await (await fetch(base + url)).text());
      for (const p of ALLOWED) text = text.split(p).join(' ');
      const hits = text.match(SINGULAR);
      assert.ok(!hits, `${url} has first-person singular: ${hits}`);
    }
    const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    assert.ok(!appJs.includes("I'll"), "app.js success message still says I'll");
    assert.ok(appJs.includes("We'll get back to you soon."));
  });

  test('SITE_CONFIG_FILE rebrands the page and filled contact details appear', async () => {
    const html = await (await fetch(B + '/')).text();
    assert.ok(html.includes('Zebra Test Brand'));
    assert.ok(!html.includes('Sanyukti'));
    assert.ok(html.includes('href="tel:+919876500000"'));
    assert.ok(html.includes('href="https://wa.me/919876500000"'));
    assert.ok(html.includes('href="mailto:owner@example.test"'));
    assert.ok(!html.includes('rel="canonical"'), 'no canonical without siteUrl');
    assert.ok(!html.includes('og:image'), 'no og:image without siteUrl');
    const status = await (await fetch(B + '/api/admin/status')).json();
    assert.strictEqual(status.brandName, 'Zebra Test Brand');
  });

  test('legal footer on every page; privacy names the operator; rebrand swaps the brand line', async () => {
    const COPY = '© 2026 GrowCentrik Technologies LLP. All rights reserved.';
    const BRAND = 'Sanyukti is a brand of GrowCentrik Technologies LLP.';
    for (const url of ['/', '/privacy', '/no-such-page']) {
      const html = await (await fetch(A + url)).text();
      assert.ok(html.includes(COPY), `${url} copyright`);
      assert.ok(html.includes(BRAND), `${url} brand line`);
      assert.ok(html.includes('Demo business shown on this site is fictional.'), `${url} fictional note`);
    }
    const priv = await (await fetch(A + '/privacy')).text();
    assert.match(priv, /is a brand of GrowCentrik Technologies LLP, which operates this site and is the party responsible/);
    const bHtml = await (await fetch(B + '/')).text();
    assert.ok(bHtml.includes('Zebra Test Brand is a brand of GrowCentrik Technologies LLP.'));
    assert.ok(bHtml.includes(COPY));
    const ld = ldGraph(await (await fetch(A + '/')).text());
    assert.strictEqual(ld.find((d) => d['@type'] === 'Organization').legalName, 'GrowCentrik Technologies LLP');
  });

  test('header and footer brand show the mark and "Sanyukti AI" with the suffix span', async () => {
    for (const url of ['/', '/privacy', '/no-such-page']) {
      const html = await (await fetch(A + url)).text();
      const header = html.match(/<header[\s\S]*?<\/header>/)[0];
      const footer = html.match(/<footer[\s\S]*?<\/footer>/)[0];
      for (const part of [header, footer]) assert.match(part, /<a class="brand" href="\/"><img class="logo" src="\/sanyukti-mark\.svg" alt="" aria-hidden="true"[^>]*><span>Sanyukti <span class="brand-suffix">AI<\/span><\/span><\/a>/, url);
    }
    const bHtml = await (await fetch(B + '/')).text();
    assert.match(bHtml, /<img class="logo"[^>]*>Zebra Test Brand<\/a>/, 'plain wordmark when displayName has no suffix');
  });

  test('titles and site name use the display name; legal lines keep the brand name', async () => {
    for (const [url, title] of [['/', 'AI Automation &amp; Integration Company, Bangalore'], ['/privacy', 'Privacy Policy'], ['/no-such-page', 'Page not found']]) {
      const html = await (await fetch(A + url)).text();
      assert.ok(html.includes(`<title>${title} | Sanyukti AI</title>`), `${url} title`);
      assert.ok(html.includes(`<meta property="og:title" content="${title} | Sanyukti AI">`), `${url} og:title`);
      assert.ok(html.includes('<meta property="og:site_name" content="Sanyukti AI">'), `${url} og:site_name`);
      assert.ok(html.includes('© 2026 GrowCentrik Technologies LLP. All rights reserved.'), `${url} copyright`);
      assert.ok(html.includes('Sanyukti is a brand of GrowCentrik Technologies LLP.'), `${url} brand line`);
      assert.ok(!html.includes('Sanyukti AI is a brand'), `${url} brand line uses display name`);
    }
    const ld = ldGraph(await (await fetch(A + '/')).text());
    assert.strictEqual(ld.find((d) => d['@type'] === 'ProfessionalService').name, 'Sanyukti AI');
    assert.strictEqual(ld.find((d) => d['@type'] === 'Organization').alternateName, 'Sanyukti');
  });

  test('favicon and manifest links on /, /privacy and 404', async () => {
    const LINKS = ['<link rel="icon" href="/favicon.ico" sizes="48x48">', '<link rel="icon" href="/favicon.svg" type="image/svg+xml">', '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">', '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png">', '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">', '<link rel="manifest" href="/site.webmanifest">'];
    for (const url of ['/', '/privacy', '/no-such-page']) {
      const html = await (await fetch(A + url)).text();
      for (const l of LINKS) assert.ok(html.includes(l), `${url} missing ${l}`);
      assert.ok(!html.includes('data:image/svg+xml'), `${url} still has data-URI favicon`);
    }
  });

  test('brand assets served with sensible content types', async () => {
    const TYPES = { '/favicon.ico': /icon/, '/favicon.svg': /^image\/svg\+xml/, '/sanyukti-mark.svg': /^image\/svg\+xml/, '/apple-touch-icon.png': /^image\/png/, '/site.webmanifest': /^application\/manifest\+json/, '/img/og-image.png': /^image\/png/ };
    for (const [url, re] of Object.entries(TYPES)) {
      const res = await fetch(A + url);
      assert.strictEqual(res.status, 200, url);
      assert.match(res.headers.get('content-type'), re, url);
    }
    const mf = await (await fetch(A + '/site.webmanifest')).json();
    assert.strictEqual(mf.name, 'Sanyukti AI');
    assert.strictEqual(mf.short_name, 'Sanyukti');
    assert.deepStrictEqual(mf.icons.map((i) => i.src), ['/icon-192.png', '/icon-512.png', '/icon-maskable-512.png']);
  });

  test('og:image points to /img/og-image.png with size and alt when SITE_URL is set', async () => {
    const html = await (await fetch(A + '/')).text();
    assert.match(html, /<meta property="og:image" content="[^"]*\/img\/og-image\.png">/);
    for (const t of ['og:image:width" content="1200"', 'og:image:height" content="630"', 'og:image:alt" content="', 'twitter:image:alt" content="']) assert.ok(html.includes(t), t);
  });

  // ---------- SEO ----------
  test('seo: titles <= 62 and descriptions <= 160, unique; exactly one h1 per page', async () => {
    const titles = new Set();
    for (const url of ['/', '/privacy', '/no-such-page']) {
      const html = await (await fetch(A + url)).text();
      const title = unesc(html.match(/<title>([^<]*)<\/title>/)[1]);
      titles.add(title);
      assert.strictEqual((html.match(/<h1[\s>]/g) || []).length, 1, `${url} h1 count`);
      if (url === '/no-such-page') continue;
      assert.ok(title.length <= 62, `${url} title ${title.length}`);
      assert.ok(meta(html, 'name', 'description').length <= 160, `${url} description length`);
    }
    assert.strictEqual(titles.size, 3, 'unique titles');
    const bHome = await (await fetch(B + '/')).text();
    assert.ok(bHome.includes('<title>AI automation and integration for growing businesses | Zebra Test Brand</title>'), 'fallback title without seo.pages');
    assert.ok(bHome.includes(`<meta name="description" content="${alt.metaDescription}">`), 'fallback description');
    assert.ok((await (await fetch(B + '/privacy')).text()).includes('<title>Privacy | Zebra Test Brand</title>'));
  });

  test('seo: canonical, hreflang, robots meta, full OG and Twitter sets, font preloads', async () => {
    for (const [url, canon] of [['/', 'https://www.sanyukti.com/'], ['/privacy', 'https://www.sanyukti.com/privacy']]) {
      const html = await (await fetch(A + url)).text();
      assert.ok(html.includes(`<link rel="canonical" href="${canon}">`), url);
      assert.ok(html.includes(`<link rel="alternate" hreflang="en-IN" href="${canon}">`), url);
      assert.ok(html.includes(`<link rel="alternate" hreflang="x-default" href="${canon}">`), url);
      assert.strictEqual(meta(html, 'name', 'robots'), 'index,follow,max-image-preview:large', url);
      const title = unesc(html.match(/<title>([^<]*)<\/title>/)[1]);
      const OG = { 'og:type': 'website', 'og:site_name': 'Sanyukti AI', 'og:title': title, 'og:description': meta(html, 'name', 'description'), 'og:url': canon, 'og:image': 'https://www.sanyukti.com/img/og-image.png', 'og:image:width': '1200', 'og:image:height': '630', 'og:image:type': 'image/png', 'og:image:alt': 'Sanyukti AI logo', 'og:locale': 'en_IN' };
      for (const [k, v] of Object.entries(OG)) assert.strictEqual(meta(html, 'property', k), v, `${url} ${k}`);
      const TW = { 'twitter:card': 'summary_large_image', 'twitter:title': title, 'twitter:description': OG['og:description'], 'twitter:image': OG['og:image'], 'twitter:image:alt': 'Sanyukti AI logo' };
      for (const [k, v] of Object.entries(TW)) assert.strictEqual(meta(html, 'name', k), v, `${url} ${k}`);
      assert.ok(!/twitter:(site|creator)/.test(html), 'no twitter handles');
      for (const f of ['latin', 'latin-ext']) assert.ok(html.includes(`<link rel="preload" href="/fonts/plus-jakarta-sans-${f}.woff2" as="font" type="font/woff2" crossorigin>`), f);
    }
    const bHtml = await (await fetch(B + '/')).text();
    assert.ok(!bHtml.includes('hreflang'), 'no hreflang without siteUrl');
  });

  test('seo: verification metas absent by default, validated and escaped when set', async () => {
    for (const url of ['/', '/privacy']) {
      const html = await (await fetch(A + url)).text();
      assert.ok(!html.includes('google-site-verification') && !html.includes('msvalidate.01'), url);
    }
    for (const url of ['/', '/privacy', '/no-such-page']) {
      const html = await (await fetch(B + url)).text();
      assert.ok(html.includes('<meta name="google-site-verification" content="zebra_Verify-123">'), url);
      assert.ok(!html.includes('msvalidate.01') && !html.includes('<script>x'), `${url} invalid bing token ignored`);
    }
  });

  test('seo: 404 is noindex without canonical; /admin is noindex', async () => {
    const nf = await fetch(A + '/no-such-page');
    assert.strictEqual(nf.status, 404);
    assert.strictEqual(nf.headers.get('x-robots-tag'), 'noindex');
    const html = await nf.text();
    assert.strictEqual(meta(html, 'name', 'robots'), 'noindex,follow');
    assert.ok(!html.includes('rel="canonical"') && !html.includes('hreflang') && !html.includes('og:url'));
    assert.ok(!html.includes('application/ld+json'));
    const admin = await fetch(A + '/admin');
    assert.strictEqual(admin.headers.get('x-robots-tag'), 'noindex');
    assert.match(await admin.text(), /<meta name="robots" content="noindex[^"]*">/);
  });

  test('seo: home JSON-LD @graph has Organization, ProfessionalService, WebSite, FAQPage', async () => {
    const html = await (await fetch(A + '/'));
    const g = ldGraph(await html.text());
    const by = Object.fromEntries(g.map((n) => [n['@type'], n]));
    assert.deepStrictEqual(Object.keys(by).sort(), ['FAQPage', 'Organization', 'ProfessionalService', 'WebSite']);
    const org = by.Organization;
    assert.strictEqual(org['@id'], 'https://www.sanyukti.com/#organization');
    assert.strictEqual(org.name, 'Sanyukti AI');
    assert.strictEqual(org.legalName, 'GrowCentrik Technologies LLP');
    assert.strictEqual(org.logo.url, 'https://www.sanyukti.com/icon-512.png');
    assert.strictEqual((await fetch(A + '/icon-512.png')).status, 200);
    assert.deepStrictEqual(org.areaServed.map((p) => p.name), ['Bangalore', 'India']);
    const svc = by.ProfessionalService;
    assert.strictEqual(svc['@id'], 'https://www.sanyukti.com/#service');
    assert.strictEqual(svc.parentOrganization['@id'], org['@id']);
    assert.deepStrictEqual(svc.address, { '@type': 'PostalAddress', addressLocality: 'Bangalore', addressRegion: 'Karnataka', addressCountry: 'IN' });
    const offers = svc.hasOfferCatalog.itemListElement;
    assert.deepStrictEqual(offers.map((o) => o.itemOffered.name), cfg.services.items.map((s) => s.title));
    assert.ok(offers.every((o) => o['@type'] === 'Offer' && o.itemOffered['@type'] === 'Service' && o.itemOffered.description && !('price' in o)));
    assert.strictEqual(by.WebSite.inLanguage, 'en-IN');
    assert.strictEqual(by.WebSite.publisher['@id'], org['@id']);
    assert.strictEqual(by.FAQPage.mainEntity.length, cfg.faq.length);
    for (const q of ['Do you offer AI automation services in Bangalore?', 'What is AI integration?']) {
      assert.ok(by.FAQPage.mainEntity.some((m) => m.name === q && !/<[a-z]/i.test(m.acceptedAnswer.text)), q);
    }
    const s = JSON.stringify(g);
    for (const k of ['telephone', 'email', 'aggregateRating', 'review', 'streetAddress']) assert.ok(!s.includes(`"${k}"`), k);
    // B has contact details configured, so they appear there (and no url without siteUrl).
    const bSvc = ldGraph(await (await fetch(B + '/')).text()).find((n) => n['@type'] === 'ProfessionalService');
    assert.strictEqual(bSvc.telephone, '+91 98765 00000');
    assert.strictEqual(bSvc.name, 'Zebra Test Brand');
    assert.ok(!('url' in bSvc));
  });

  test('seo: privacy JSON-LD is WebPage + BreadcrumbList only', async () => {
    const g = ldGraph(await (await fetch(A + '/privacy')).text());
    assert.deepStrictEqual(g.map((n) => n['@type']), ['WebPage', 'BreadcrumbList']);
    assert.strictEqual(g[0].url, 'https://www.sanyukti.com/privacy');
    assert.deepStrictEqual(g[1].itemListElement.map((i) => [i.position, i.item]), [[1, 'https://www.sanyukti.com/'], [2, 'https://www.sanyukti.com/privacy']]);
  });

  test('seo: sitemap lastmod and www locs; robots.txt content', async () => {
    const sm = await (await fetch(A + '/sitemap.xml')).text();
    const urls = [...sm.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)].map((m) => [m[1], m[2]]);
    assert.deepStrictEqual(urls, [['https://www.sanyukti.com/', '2026-12-13'], ['https://www.sanyukti.com/privacy', '2026-12-12']]);
    assert.ok(urls.every(([, d]) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
    const robots = await (await fetch(A + '/robots.txt')).text();
    assert.strictEqual(robots, 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: https://www.sanyukti.com/sitemap.xml\n');
  });

  test('seo: visible FAQ has the new items; H2 tweaks; footer anchors', async () => {
    const html = await (await fetch(A + '/')).text();
    for (const q of ['Do you offer AI automation services in Bangalore?', 'What is AI integration?']) assert.ok(html.includes(`<summary>${q}<span`), q);
    assert.ok(html.includes('<h2 id="services-h">AI automation, integration and software for your business</h2>'));
    const footer = html.match(/<footer[\s\S]*?<\/footer>/)[0];
    for (const id of ['industries', 'how', 'faq']) assert.ok(footer.includes(`href="/#${id}"`), id);
  });

  test('seo: every in-page anchor on the home page resolves to an id', async () => {
    const html = await (await fetch(A + '/')).text();
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const targets = [...html.matchAll(/href="\/?#([^"]*)"/g)].map((m) => m[1]);
    assert.ok(targets.length > 10);
    for (const t of targets) assert.ok(ids.has(t), `#${t} has no target`);
  });

  test('perf: screenshots use <picture> with webp sources that exist', async () => {
    const html = await (await fetch(A + '/')).text();
    const pics = [...html.matchAll(/<picture><source type="image\/webp" srcset="([^"]+)"><img src="([^"]+)" width="\d+" height="\d+" alt="[^"]+" loading="lazy" decoding="async"><\/picture>/g)];
    assert.strictEqual(pics.length, 5); // 4 gym screenshots + restaurant card
    for (const [, webp, png] of pics) {
      assert.strictEqual(webp, png.replace(/\.png$/, '.webp'));
      const res = await fetch(A + webp);
      assert.strictEqual(res.status, 200, webp);
      assert.strictEqual(res.headers.get('content-type'), 'image/webp', webp);
    }
  });

  test('perf: cache headers for fonts, images, icons, versioned css/js; HTML no-cache', async () => {
    const html = await (await fetch(A + '/')).text();
    const css = html.match(/href="(\/styles\.css\?v=[0-9a-f]{10})"/)[1];
    const js = html.match(/src="(\/app\.js\?v=[0-9a-f]{10})"/)[1];
    const sha = (f) => crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'public', f))).digest('hex').slice(0, 10);
    assert.strictEqual(css, `/styles.css?v=${sha('styles.css')}`);
    assert.strictEqual(js, `/app.js?v=${sha('app.js')}`);
    const IMM = 'public, max-age=31536000, immutable';
    const WEEK = 'public, max-age=604800';
    const want = { [css]: IMM, [js]: IMM, '/fonts/plus-jakarta-sans-latin.woff2': IMM, '/fonts/plus-jakarta-sans-latin-ext.woff2': IMM, '/img/desktop-landing-top.webp': WEEK, '/img/og-image.png': WEEK, '/icon-512.png': WEEK, '/favicon.ico': WEEK, '/apple-touch-icon.png': WEEK, '/brand/sanyukti-mark.svg': WEEK, '/sanyukti-mark.svg': WEEK, '/styles.css': 'public, max-age=86400', '/app.js': 'public, max-age=86400' };
    for (const [url, cc] of Object.entries(want)) assert.strictEqual((await fetch(A + url)).headers.get('cache-control'), cc, url);
    for (const url of ['/', '/privacy']) assert.strictEqual((await fetch(A + url)).headers.get('cache-control'), 'no-cache', url);
  });

  test('no external font/CDN requests; self-hosted font served; demo links and fictional label present', async () => {
    const html = await (await fetch(A + '/')).text();
    const css = await (await fetch(A + '/styles.css')).text();
    for (const s of [html, css]) assert.ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(s), 'Google Fonts reference');
    assert.ok(!/url\(\s*["']?https?:/i.test(css), 'external url() in CSS');
    const ALLOWED_HOSTS = new Set(['ironpulse-gym-demo.onrender.com', 'swad-sangam-restaurant-demo.onrender.com', 'www.sanyukti.com']);
    for (const m of html.matchAll(/\b(?:src|href)="(https?:\/\/[^"]+)"/g)) assert.ok(ALLOWED_HOSTS.has(new URL(m[1]).host), m[1]);
    for (const f of ['latin', 'latin-ext']) {
      const res = await fetch(`${A}/fonts/plus-jakarta-sans-${f}.woff2`);
      assert.strictEqual(res.status, 200, f);
    }
    assert.ok(html.includes('href="https://ironpulse-gym-demo.onrender.com/whatsapp-demo"'), 'WhatsApp demo link');
    assert.ok(html.includes('href="https://ironpulse-gym-demo.onrender.com"'), 'web demo link');
    assert.ok((html.match(/Fictional gym - not a real client/g) || []).length >= 2, 'fictional label in hero and demo section');
    assert.strictEqual((html.match(/<details/g) || []).length, alt.faq.length, 'all FAQ items');
    assert.ok(!/<style[\s>]/i.test(html) && !/<script(?![^>]*(src=|application\/ld\+json))/i.test(html), 'no inline style/script blocks');
  });

  test('restaurant demo card: title, label, links, buttons, image files served', async () => {
    const html = await (await fetch(A + '/')).text();
    const card = html.match(/<article class="card demo-card">[\s\S]*?<\/article>/)[0];
    assert.ok(card.includes('<h3>Restaurant on WhatsApp</h3>'));
    assert.ok(card.includes('<span class="tag-fictional">Fictional restaurant - not a real client</span>'));
    const gymH = html.indexOf('<h2 id="demo-h">Try it yourself: IronPulse Fitness</h2>');
    assert.ok(gymH !== -1 && html.indexOf('Fictional restaurant - not a real client') > gymH, 'gym heading present, restaurant label after it');
    assert.ok(/href="https:\/\/swad-sangam-restaurant-demo\.onrender\.com\/whatsapp-demo" rel="noopener">Try customer chat /.test(card), 'customer link');
    assert.ok(/href="https:\/\/swad-sangam-restaurant-demo\.onrender\.com\/owner" rel="noopener">See owner dashboard /.test(card), 'owner link');
    for (const [f, type] of [['/img/restaurant-demo-desktop.png', 'image/png'], ['/img/restaurant-demo-desktop.webp', 'image/webp']]) {
      const res = await fetch(A + f);
      assert.strictEqual(res.status, 200, f);
      assert.strictEqual(res.headers.get('content-type'), type, f);
    }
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
    assert.ok(smText.includes('<loc>https://www.sanyukti.com/</loc>') && smText.includes('<loc>https://www.sanyukti.com/privacy</loc>'));
    assert.match(robots, /^Sitemap: https:\/\/www\.sanyukti\.com\/sitemap\.xml$/m);
    const smB = await (await fetch(B + '/sitemap.xml')).text();
    assert.ok(smB.includes('<urlset') && !smB.includes('<loc>'));
    assert.deepStrictEqual(await (await fetch(A + '/health')).json(), { ok: true, storage: 'file' });
    const nf = await fetch(A + '/nope');
    assert.strictEqual(nf.status, 404);
    const css = await fetch(A + '/styles.css');
    assert.match(css.headers.get('cache-control'), /max-age=86400/);
  });

  // ---------- host redirects ----------
  test('alternate hosts 301 to https://www.sanyukti.com with same path and query (GET and HEAD)', async () => {
    for (const host of ['sanyukti.in', 'www.sanyukti.in', 'WWW.Sanyukti.IN:443']) {
      for (const method of ['GET', 'HEAD']) {
        const res = await hostReq(A, '/privacy?x=1&y=two', host, { method });
        assert.strictEqual(res.statusCode, 301, `${method} ${host}`);
        assert.strictEqual(res.headers.location, 'https://www.sanyukti.com/privacy?x=1&y=two', `${method} ${host}`);
      }
    }
    const admin = await hostReq(A, '/admin', 'sanyukti.in');
    assert.strictEqual(admin.statusCode, 301);
    assert.strictEqual(admin.headers.location, 'https://www.sanyukti.com/admin');
  });

  test('canonical host, localhost, unknown hosts, /health and POST are not redirected', async () => {
    for (const host of ['www.sanyukti.com', 'sanyukti.com', 'localhost', '127.0.0.1', 'other.example']) assert.strictEqual((await hostReq(A, '/', host)).statusCode, 200, host);
    for (const host of ['www.sanyukti.com', 'sanyukti.com', 'sanyukti.in', 'foo.onrender.com']) assert.strictEqual((await hostReq(C, '/health', host)).statusCode, 200, host);
    const body = JSON.stringify(enquiry({ name: 'Alt Host Post' }));
    const res = await hostReq(A, '/api/enquiries', 'sanyukti.in', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Forwarded-For': freshIp() }, body });
    assert.strictEqual(res.statusCode, 200);
    assert.ok(stored().some((e) => e.name === 'Alt Host Post'));
  });

  test('onrender host: 301 to the canonical host (config flag on), /health exempt, env can switch it off', async () => {
    const host = 'sanyukti-site.onrender.com';
    for (const [url, loc] of [['/?sent=1', 'https://www.sanyukti.com/?sent=1'], ['/admin', 'https://www.sanyukti.com/admin'], ['/privacy?x=1', 'https://www.sanyukti.com/privacy?x=1']]) {
      const res = await hostReq(A, url, host);
      assert.strictEqual(res.statusCode, 301, url);
      assert.strictEqual(res.headers.location, loc, url);
    }
    assert.strictEqual((await hostReq(A, '/health', host)).statusCode, 200);
    const res = await hostReq(C, '/?sent=1', host);
    assert.strictEqual(res.statusCode, 301);
    assert.strictEqual(res.headers.location, 'https://www.sanyukti.com/?sent=1');
    assert.strictEqual((await hostReq(C, '/', 'www.sanyukti.com')).statusCode, 200);
    assert.strictEqual((await hostReq(C, '/', 'sanyukti.com')).statusCode, 200, 'apex is left to Render, no loop');
    assert.strictEqual((await hostReq(D, '/admin', host)).statusCode, 200, 'REDIRECT_ONRENDER_HOST=false overrides the config flag');
  });

  test('no site URL: alternate hosts are not redirected', async () => {
    assert.strictEqual((await hostReq(B, '/', 'sanyukti.in')).statusCode, 200);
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
    assert.match(await (await fetch(A + '/?sent=1')).text(), /We&#39;ll get back to you soon/);
  });

  test('rate limit returns 429 after 5 enquiries', async () => {
    const ip = '198.51.100.77';
    for (let i = 0; i < 5; i++) assert.notStrictEqual((await postJson(A, '/api/enquiries', enquiry({ businessType: 'Nope' }), { ip })).status, 429);
    const res = await postJson(A, '/api/enquiries', enquiry(), { ip });
    assert.strictEqual(res.status, 429);
    assert.ok((await res.json()).error);
  });

  test('v3: flagship AI integration card and new why point render', async () => {
    const html = await (await fetch(A + '/')).text();
    for (const t of ['AI integration and workflow automation', 'Flagship', 'from ₹2,000', 'Workflow audit', 'Monthly support', 'Ask about AI integration', 'We learn how you work', 'A DIY tool can&#39;t.']) assert.ok(html.includes(t), t);
    const cards = [...html.matchAll(/<article class="card svc-card" id="svc-([\w-]+)"/g)].map((m) => m[1]);
    assert.strictEqual(cards[0], 'ai-integration', 'flagship card comes first in the services grid');
    assert.match(html, /<a class="btn btn-primary" href="#book">Ask about AI integration<\/a>/);
  });

  test('v5: hero, title and meta reposition the business', async () => {
    const html = await (await fetch(A + '/')).text();
    assert.match(html, /<h1>AI automation and integration for <span class="accent">growing businesses<\/span><\/h1>/);
    assert.ok(html.includes('<title>AI Automation &amp; Integration Company, Bangalore | Sanyukti AI</title>'));
    for (const re of [/<meta name="description" content="([^"]*)"/, /<meta property="og:description" content="([^"]*)"/, /<meta name="twitter:description" content="([^"]*)"/]) {
      const d = html.match(re)[1];
      for (const w of ['AI automation', 'integration', 'chatbots', 'WhatsApp', 'Bangalore', 'India']) assert.ok(d.includes(w), `${re} ${w}`);
    }
    assert.ok(!html.includes('Never miss an'), 'old chatbot-only headline gone');
    for (const t of ['Workflow automation', 'Custom software', 'Google profile &amp; reviews']) assert.ok(html.includes(`<b>${t}</b>`), t);
    for (const t of ['Book a free demo', 'Try the live demo', 'Replies in']) assert.ok(html.includes(t), t);
  });

  test('v5: services grid has 7 equal cards; add-ons stay visible', async () => {
    const html = await (await fetch(A + '/')).text();
    const sec = html.slice(html.indexOf('id="services"'), html.indexOf('id="industries"'));
    const NAMES = ['AI integration and workflow automation', 'AI chatbots for website and WhatsApp', 'AI phone receptionist and missed-call follow-up', 'Websites and landing pages', 'Custom software and owner dashboards', 'Google Business Profile and reviews', 'Ads and lead generation'];
    for (const n of NAMES) assert.ok(sec.includes(`<h3>${n}</h3>`), n);
    assert.strictEqual((sec.match(/<article class="card svc-card"/g) || []).length, 7, 'all cards share one class');
    for (const t of ['Coming soon', '₹1,500 setup + ₹500/month', 'Instagram DM auto-replies', 'Google review requests', 'Add-ons from ₹500/month.']) assert.ok(sec.includes(t), t);
  });

  test('v5: industries grid lists 9 example industries and the tailor line', async () => {
    const html = await (await fetch(A + '/')).text();
    const sec = html.slice(html.indexOf('id="industries"'), html.indexOf('id="problems"'));
    const IND = ['Gyms and fitness', 'Clinics and healthcare', 'Coaching and education', 'Salons and spas', 'Restaurants and cafes', 'Real estate', 'Retail and D2C', 'Professional services (CA, legal, consultants)', 'Manufacturing and local services'];
    for (const n of IND) assert.ok(sec.includes(`<h3>${n}</h3>`), n);
    assert.strictEqual((sec.match(/<li class="ind">/g) || []).length, 9);
    assert.ok(sec.includes('Don&#39;t see your industry? We tailor to your workflow.'));
    assert.ok(sec.includes('It never gives medical advice.'), 'clinic note kept');
    assert.ok(html.includes('href="/#industries"'));
  });

  test('v5: pricing is labelled as chatbot plans with the per-project note', async () => {
    const html = await (await fetch(A + '/')).text();
    const sec = html.slice(html.indexOf('id="pricing"'), html.indexOf('</section>', html.indexOf('id="pricing"')));
    assert.ok(sec.includes('<h2 id="pricing-h">WhatsApp and website chatbot plans</h2>'));
    assert.ok(sec.includes('<span class="pill">Pricing</span>'));
    assert.ok(sec.includes('Automation, integration, websites and software are quoted per project. Ask for a quote.'));
    assert.strictEqual((sec.match(/<article class="tier/g) || []).length, 3);
  });

  test('v3: AI integration form option accepted and saved', async () => {
    const res = await postJson(A, '/api/enquiries', enquiry({ name: 'Svc AI', services: ['AI integration for your business'] }));
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(stored().find((e) => e.name === 'Svc AI').services, ['AI integration for your business']);
  });

  test('services: array, single string, dedupe, missing ok, invalid 400, new types', async () => {
    let res = await postJson(A, '/api/enquiries', enquiry({ name: 'Svc Multi', services: ['Local ads', 'Website or landing page', 'Local ads'] }));
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(stored().find((e) => e.name === 'Svc Multi').services, ['Local ads', 'Website or landing page']);
    res = await postJson(A, '/api/enquiries', enquiry({ name: 'Svc Single', services: 'Free missed-enquiry check' }));
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(stored().find((e) => e.name === 'Svc Single').services, ['Free missed-enquiry check']);
    assert.deepStrictEqual(stored().find((e) => e.name === 'Priya').services, []);
    for (const bad of [['Local ads', 'Hacking'], 'Hacking', [{ x: 1 }], Array(21).fill('Local ads')]) {
      res = await postJson(A, '/api/enquiries', enquiry({ services: bad }));
      assert.strictEqual(res.status, 400, JSON.stringify(bad).slice(0, 40));
      assert.ok((await res.json()).errors.services);
    }
    for (const t of ['Salon', 'Restaurant', 'Real estate', 'CA firm', 'PG hostel']) {
      res = await postJson(A, '/api/enquiries', enquiry({ name: 'Type ' + t, businessType: t }));
      assert.strictEqual(res.status, 200, t);
    }
    assert.strictEqual(stored().find((e) => e.name === 'Type CA firm').businessType, 'CA firm');
  });

  test('urlencoded repeated services fields are saved as an array', async () => {
    const p = new URLSearchParams(enquiry({ name: 'Form Svc' }));
    p.append('services', 'Local ads');
    p.append('services', 'Management software');
    const res = await fetch(A + '/api/enquiries', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': freshIp() }, body: p.toString() });
    assert.strictEqual(res.status, 303);
    assert.deepStrictEqual(stored().find((e) => e.name === 'Form Svc').services, ['Local ads', 'Management software']);
    const bad = new URLSearchParams(enquiry({ name: 'Form Bad Svc', services: 'Nope' }));
    const r2 = await fetch(A + '/api/enquiries', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': freshIp() }, body: bad.toString() });
    assert.strictEqual(r2.headers.get('location'), '/?sent=error#book');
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
    assert.ok(csv.split('\r\n')[0].includes('services'));
    assert.ok(csv.includes('"Local ads; Website or landing page"'));
  });

  test('admin list includes services; old records without the field still listed', async () => {
    const list = (await (await fetch(A + '/api/admin/enquiries', { headers: { Cookie: cookie } })).json()).enquiries;
    assert.deepStrictEqual(list.find((e) => e.name === 'Svc Multi').services, ['Local ads', 'Website or landing page']);
    // A v1 record (no services field) must still list and export.
    const items = stored();
    items.push({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), name: 'Old Record', businessName: 'Old Gym', businessType: 'Gym', phone: '9876500001', message: '', status: 'new' });
    fs.writeFileSync(path.join(TMP, 'a.json'), JSON.stringify(items));
    const list2 = (await (await fetch(A + '/api/admin/enquiries', { headers: { Cookie: cookie } })).json()).enquiries;
    assert.ok(list2.some((e) => e.name === 'Old Record'));
    const csv = await (await fetch(A + '/api/admin/enquiries.csv', { headers: { Cookie: cookie } })).text();
    assert.ok(csv.includes('"Old Record","Old Gym","Gym","9876500001","",""'));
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

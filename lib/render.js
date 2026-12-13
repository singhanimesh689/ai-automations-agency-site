// Server-side rendering from config/site.json with a tiny escaping template tag.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.resolve(process.env.SITE_CONFIG_FILE || path.join(__dirname, '..', 'config', 'site.json'));
const site = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
site.siteUrl = String(site.siteUrl || process.env.SITE_URL || '').replace(/\/+$/, '');

// ---------- template ----------
class Raw { constructor(s) { this.s = s; } }
const raw = (s) => new Raw(String(s));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const value = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(value).join('') : v == null || v === false ? '' : esc(v));
/** Tagged template: every interpolation is HTML-escaped unless it came from html`` or raw(). */
function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => { out += value(v) + strings[i + 1]; });
  return new Raw(out);
}

const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const num = (n) => Number(n).toLocaleString('en-IN');
const abs = (p) => (site.siteUrl && p ? site.siteUrl + p : '');

// ---------- SEO config (every key optional) ----------
const seo = site.seo || {};
const seoPage = (p) => seo.pages?.[p] || {};
const VERIFY_RE = /^[A-Za-z0-9_\-]+$/;
const verifyMeta = (name, v) => (typeof v === 'string' && VERIFY_RE.test(v) ? html`<meta name="${name}" content="${v}">` : '');
const verifyMetas = html`${verifyMeta('google-site-verification', seo.googleSiteVerification)}${verifyMeta('msvalidate.01', seo.bingSiteVerification)}`;

// Cache-busted URLs for long-cached static assets; hash computed once at startup.
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const assets = Object.fromEntries(['/styles.css', '/app.js'].map((p) => [p, `${p}?v=${crypto.createHash('sha1').update(fs.readFileSync(path.join(PUBLIC_DIR, p))).digest('hex').slice(0, 10)}`]));

// ---------- icons (inline SVG, decorative) ----------
const ICON_PATHS = {
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  rupee: '<path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10"/>',
  star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8-3-3 8-8-1.3-1.3a4 4 0 0 1-5-5z"/><path d="M3 21l6-6"/>',
  store: '<path d="M3 9l2-5h14l2 5M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8"/>',
  pin: '<path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  code: '<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 16v-4M13 16V8M18 16v-7"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  play: '<circle cx="12" cy="12" r="10"/><path d="M10 8l6 4-6 4z" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
  mega: '<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1zM17 8a5 5 0 0 1 0 8"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  dumbbell: '<path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  cup: '<path d="M17 8h1a4 4 0 0 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM6 2v3M10 2v3M14 2v3"/>',
  home: '<path d="M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  bag: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  factory: '<path d="M2 20h20M4 20V10l5 3v-3l5 3V6l6 3v11"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
};
const icon = (name, cls = 'icon') => raw(`<svg class="${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ''}</svg>`);
const tick = () => icon('check', 'icon icon-sm');

// Demo picker: without JS the trigger is a plain link to #demo; app.js turns it into a disclosure.
function demoPicker(id, href, cls, label) {
  const r = site.restaurantDemo;
  return html`<span class="demo-picker"><a class="${['demo-trigger', cls].join(' ').trim()}" href="${href}" aria-controls="${id}">${label}${icon('chevron', 'icon icon-sm demo-chev')}</a><div class="demo-panel" id="${id}" hidden>
  <ul>
    <li><a class="demo-opt" href="${site.demo.webUrl}" rel="noopener">Gym demo (${site.demo.name})</a><span class="demo-desc">Chat with a gym's AI assistant on its website.</span><span class="tag-fictional tag-sm">Fictional gym</span></li>
    <li><a class="demo-opt" href="${r.customerUrl}" rel="noopener">Restaurant demo (${r.shortName || r.name})<span class="demo-sub">Customer chat</span></a><span class="demo-desc">Order food on WhatsApp and see the kitchen dashboard.</span><span class="demo-meta"><span class="tag-fictional tag-sm">Fictional restaurant</span><a href="${r.ownerUrl}" rel="noopener">Owner dashboard</a></span></li>
  </ul>
</div></span>`;
}

// ---------- contact links: shown only when filled in ----------
function contactLinks() {
  const c = site.contact || {};
  const out = [];
  const phoneDigits = String(c.phone || '').replace(/[^\d+]/g, '');
  const waDigits = String(c.whatsapp || '').replace(/\D/g, '');
  const email = String(c.email || '').trim();
  if (phoneDigits) out.push(html`<a href="tel:${phoneDigits}">Call ${c.phone}</a>`);
  if (waDigits) out.push(html`<a href="https://wa.me/${waDigits}" rel="noopener">WhatsApp</a>`);
  if (email) out.push(html`<a href="mailto:${email}">${email}</a>`);
  return out;
}

// ---------- layout ----------
const legalEntity = site.legalEntity || '';
const copyrightLine = `© ${site.copyrightYear || new Date().getFullYear()} ${legalEntity || site.brandName}. All rights reserved.`;
const brandOfLine = legalEntity ? `${site.brandName} is a brand of ${legalEntity}.` : '';
const displayName = site.displayName || site.brandName;
const suffix = displayName.startsWith(site.brandName + ' ') ? displayName.slice(site.brandName.length + 1) : '';
// Wrapped in one span so the flex gap on .brand doesn't split name and suffix.
const wordmark = suffix ? html`<span>${site.brandName} <span class="brand-suffix">${suffix}</span></span>` : displayName;
const logo = () =>html`<img class="logo" src="/sanyukti-mark.svg" alt="" aria-hidden="true" width="34" height="40">`;

function layout({ title, description, pathName, body, jsonLd, robots = 'index,follow,max-image-preview:large' }) {
  const canonical = abs(pathName);
  const ogImage = abs('/img/og-image.png');
  const ogAlt = `${displayName} logo`;
  const contacts = contactLinks();
  return '<!doctype html>\n' + html`<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="robots" content="${robots}">
${verifyMetas}
<meta name="theme-color" content="#4f46e5">
${canonical ? html`<link rel="canonical" href="${canonical}">
<link rel="alternate" hreflang="en-IN" href="${canonical}">
<link rel="alternate" hreflang="x-default" href="${canonical}">` : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${displayName}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:locale" content="en_IN">
${canonical ? html`<meta property="og:url" content="${canonical}">` : ''}
${ogImage ? html`<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/png">
<meta property="og:image:alt" content="${ogAlt}">` : ''}
<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
${ogImage ? html`<meta name="twitter:image" content="${ogImage}">
<meta name="twitter:image:alt" content="${ogAlt}">` : ''}
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/fonts/plus-jakarta-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/plus-jakarta-sans-latin-ext.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${assets['/styles.css']}">
${jsonLd ? html`<script type="application/ld+json">${raw(JSON.stringify(jsonLd).replace(/</g, '\\u003c'))}</script>` : ''}
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="container header-inner">
    <a class="brand" href="/">${logo()}${wordmark}</a>
    <nav class="nav" aria-label="Main">
      <a href="/#services">Services</a>
      <a href="/#industries">Industries</a>
      <a href="/#how">How it works</a>
      ${demoPicker('demo-menu-header', '/#demo', '', 'Live demo')}
      <a href="/#pricing">Pricing</a>
      <a href="/#faq">FAQ</a>
    </nav>
    <a class="btn btn-primary btn-sm" href="/#book">Book a free demo</a>
  </div>
</header>
<main id="main" tabindex="-1">
${body}
</main>
<footer class="site-footer">
  <div class="container">
    <div class="foot">
      <div>
        <a class="brand" href="/">${logo()}${wordmark}</a>
        <p>${site.tagline}</p>
        ${contacts.length ? html`<p class="footer-contact">${contacts.map((a, i) => html`${i ? ' · ' : ''}${a}`)}</p>` : ''}
      </div>
      <nav class="foot-links" aria-label="Footer">
        <a href="/#services">Services</a>
        <a href="/#industries">Industries</a>
        <a href="/#how">How it works</a>
        <a href="/#pricing">Pricing</a>
        <a href="/#faq">FAQ</a>
        <a href="/#book">Book a free demo</a>
        <a href="${site.demo.webUrl}" rel="noopener">Live demo</a>
        <a href="/privacy">Privacy</a>
      </nav>
    </div>
    <div class="legal">
      <p>${copyrightLine}</p>
      ${brandOfLine ? html`<p>${brandOfLine}</p>` : ''}
      <p>Demo business shown on this site is fictional.</p>
    </div>
  </div>
</footer>
<script src="${assets['/app.js']}" defer></script>
</body>
</html>`.s;
}

// ---------- JSON-LD ----------
// Drops empty strings, null/undefined and false so unset config (phone, email, url...) never appears.
function prune(v) {
  if (Array.isArray(v)) return v.map(prune).filter((x) => x !== undefined);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) { const p = prune(x); if (p !== undefined) o[k] = p; }
    return o;
  }
  return v === '' || v == null || v === false ? undefined : v;
}
const graph = (nodes) => prune({ '@context': 'https://schema.org', '@graph': nodes });
const ldId = (frag) => `${site.siteUrl}/#${frag}`;
const places = () => [{ '@type': 'City', name: site.city }, { '@type': 'Country', name: 'India' }];

function jsonLdHome() {
  const c = site.contact || {};
  const logo = abs('/icon-512.png');
  const org = { '@id': ldId('organization') };
  return graph([
    {
      '@type': 'Organization', ...org, name: displayName,
      alternateName: site.brandName !== displayName && site.brandName,
      legalName: legalEntity, url: abs('/'),
      logo: logo && { '@type': 'ImageObject', url: logo, width: 512, height: 512 },
      founder: site.founderName && { '@type': 'Person', name: site.founderName },
      areaServed: places(),
    },
    {
      '@type': 'ProfessionalService', '@id': ldId('service'), name: displayName,
      description: site.metaDescription, url: abs('/'), image: abs('/img/og-image.png'),
      parentOrganization: org, areaServed: places(),
      address: { '@type': 'PostalAddress', addressLocality: site.city, addressRegion: site.region, addressCountry: 'IN' },
      knowsLanguage: site.languages,
      telephone: String(c.phone || '').trim(), email: String(c.email || '').trim(),
      hasOfferCatalog: {
        '@type': 'OfferCatalog', name: site.services.title,
        itemListElement: site.services.items.map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.title, description: s.text } })),
      },
    },
    { '@type': 'WebSite', '@id': ldId('website'), name: displayName, url: abs('/'), inLanguage: 'en-IN', publisher: org },
    {
      '@type': 'FAQPage', '@id': ldId('faq'), inLanguage: 'en-IN',
      mainEntity: site.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  ]);
}

function jsonLdPrivacy(name, description) {
  return graph([
    { '@type': 'WebPage', '@id': abs('/privacy') && abs('/privacy') + '#webpage', name, description, url: abs('/privacy'), inLanguage: 'en-IN', isPartOf: { '@id': ldId('website') } },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [['Home', '/'], [name, '/privacy']].map(([n, p], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: abs(p) })),
    },
  ]);
}

// ---------- home page ----------
// Each PNG has a .webp twin next to it in public/img.
const SCREENSHOTS = [
  { src: '/img/desktop-landing-top.png', w: 1440, h: 900, alt: `Demo gym website with an AI chatbot button, built by ${displayName}`, cap: 'Web chat on the fictional gym site' },
  { src: '/img/desktop-chat-midconversation.png', w: 1440, h: 900, alt: 'AI chatbot answering questions about gym plans on the demo website', cap: 'Mid-conversation in the web chat' },
  { src: '/img/mobile-landing-top.png', w: 780, h: 1688, alt: 'Demo gym website with AI chatbot on a phone screen', cap: 'The same demo on a phone' },
  { src: '/img/whatsapp-mobile-booked.png', w: 780, h: 1688, alt: 'WhatsApp chatbot confirming a free trial booking for the demo gym', cap: 'WhatsApp preview: a free trial booked' },
];

const SENT_BANNERS = {
  1: { cls: 'ok', text: "Thank you. We'll get back to you soon." },
  error: { cls: 'err', text: 'Some details were missing or not valid. Please check the form and try again.' },
  limit: { cls: 'err', text: 'Too many attempts from your connection. Please wait a few minutes and try again.' },
};

// Fictional demo conversation shown in the hero phone (always labelled as a demo).
const DEMO_CHAT = [
  ['out', 'Hi, monthly plan kitne ka hai? Free trial milta hai kya?', '10:42 pm'],
  ['in', raw('Hi! Haan, ek free trial session milta hai.<br>Hamare plans:<ul><li>• Monthly: ₹1,800</li><li>• Quarterly: ₹4,800</li></ul>'), '10:42 pm'],
  ['in', 'Trial kab book karein? Shaam ke slots 6 se 9 baje tak hain.', '10:42 pm'],
  ['out', 'Kal shaam 7 baje?', '10:43 pm'],
  ['in', 'Done ✅ Kal 7 pm ka free trial book ho gaya. Apna naam bata dijiye?', '10:43 pm'],
  ['out', 'Rahul', '10:43 pm'],
  ['in', 'Thanks Rahul! Kal shaam reminder WhatsApp pe aa jayega.', '10:43 pm'],
];

const head = (id, pill, title, intro) => html`<div class="head">
      <span class="pill">${pill}</span>
      <h2 id="${id}">${title}</h2>
      ${intro ? html`<p>${intro}</p>` : ''}
    </div>`;

function heroPhone() {
  const name = site.demo.name;
  const initials = (name.match(/[A-Z]/g) || [name[0] || '?']).slice(0, 2).join('');
  return html`<div class="phone-col">
      <div class="phone" role="img" aria-label="Demo WhatsApp chat: a customer asks ${name}, a fictional gym, about plans and a free trial in Hinglish, and the bot books a trial.">
        <div class="screen" aria-hidden="true">
          <div class="wa-top">
            <div class="wa-av">${initials}</div>
            <div><div class="wa-name">${name}</div><div class="wa-sub">Demo bot · online</div></div>
          </div>
          <div class="wa-body">
            <span class="day">Today</span>
            ${DEMO_CHAT.map(([dir, text, time]) => html`<div class="msg ${dir}">${text}<small>${time}${dir === 'out' ? ' ✓✓' : ''}</small></div>`)}
          </div>
          <div class="wa-input"><div class="wa-field">Message</div><div class="wa-send">${icon('arrow')}</div></div>
        </div>
        <div class="float f1" aria-hidden="true"><i class="float-ok">${icon('check')}</i><div>Trial booked<small>Saved to owner page</small></div></div>
        <div class="float f2" aria-hidden="true"><i class="float-time">${icon('moon')}</i><div>10:42 pm<small>Replied in seconds</small></div></div>
      </div>
      <p class="demo-label"><span class="pill amber">Demo</span>${name} · Fictional gym - not a real client</p>
      <p class="hero-svc"><span>We also do</span>${site.heroServices.map((s) => html`<b>${s}</b>`)}</p>
    </div>`;
}

function renderHome({ sent } = {}) {
  const banner = SENT_BANNERS[sent];
  const why = site.whyMe;
  const svc = site.services;
  const ind = site.industries;
  const outright = site.tiers.map((t) => rupees(t.buyOutright)).join(' / ');
  const body = html`
<section class="hero">
  <div class="mesh" aria-hidden="true"></div>
  <div class="container hero-grid">
    <div class="hero-copy">
      <p class="pill">${icon('spark', 'icon icon-xs')}${site.tagline}</p>
      <h1>AI automation and integration for <span class="accent">growing businesses</span></h1>
      <p class="lead">We build AI chatbots and WhatsApp automation, streamline your workflows, plug AI into the systems you already use, and create websites and software, for growing businesses in ${site.city} and beyond.</p>
      <div class="cta-row">
        <a class="btn btn-primary" href="#book">Book a free demo ${icon('arrow')}</a>
        ${demoPicker('demo-menu-hero', '#demo', 'btn btn-ghost', html`${icon('play', 'icon icon-play')}Try the live demo`)}
      </div>
      <p class="langs"><span>Replies in</span>${site.languages.map((l) => html`<b>${l}</b>`)}</p>
      <p class="small muted built-by">Built by ${site.founderName}, a ${site.city} developer.</p>
    </div>
    ${heroPhone()}
  </div>
</section>

<section class="section band" id="services" aria-labelledby="services-h">
  <div class="container">
    ${head('services-h', svc.pill, svc.title, svc.intro)}
    <div class="grid grid-3 svc-grid">
      ${svc.items.map((s) => html`<article class="card svc-card" id="svc-${s.id}">
        <div class="svc-top"><span class="icon-wrap">${icon(s.icon)}</span>${s.label ? html`<span class="pill">${icon('spark', 'icon icon-xs')}${s.label}</span>` : ''}</div>
        <h3>${s.title}</h3>
        <p class="svc-text">${s.text}</p>
        <ul class="ticks">${s.points.map((pt) => html`<li>${tick()}<span>${pt.text}${pt.note ? html` <em class="price-label">${pt.note}</em>` : ''}${pt.soon ? html` <span class="pill slate soon">${svc.comingSoonLabel}</span>` : ''}</span></li>`)}</ul>
        <div class="svc-foot">
          ${s.priceHref ? html`<a class="price-label" href="${s.priceHref}">${s.priceLabel}</a>` : html`<span class="price-label">${s.priceLabel}</span>`}
          ${s.button ? html`<a class="btn btn-primary" href="#book">${s.button}</a>` : ''}
        </div>
      </article>`)}
    </div>
    <div class="card addons">
      <h3>${site.addOns.title}</h3>
      <ul class="ticks cols">${site.addOns.items.map((a) => html`<li>${tick()}<span>${a.name}${a.price ? html` <span class="muted">(${a.price})</span>` : ''}</span></li>`)}</ul>
      <p><strong>${site.addOns.summary}</strong></p>
    </div>
    <p class="quote-note">${svc.quoteNote}</p>
  </div>
</section>

<section class="section" id="industries" aria-labelledby="industries-h">
  <div class="container">
    ${head('industries-h', 'Industries', ind.title, ind.intro)}
    <ul class="grid grid-3 ind-grid">
      ${ind.items.map((it) => html`<li class="ind">
        <span class="icon-wrap">${icon(it.icon)}</span>
        <div><h3>${it.name}</h3><p>${it.text}</p>${it.note ? html`<p class="note">${it.note}</p>` : ''}</div>
      </li>`)}
    </ul>
    <p class="note-c"><a class="pill green" href="#book">${ind.outro}</a></p>
  </div>
</section>

<section class="section band" id="problems" aria-labelledby="problems-h">
  <div class="container">
    ${head('problems-h', 'Problems we solve', 'The everyday leaks, handled for you', 'Small gaps that cost you customers every week. Here is what we automate.')}
    <div class="grid grid-3">
      ${site.problems.map((p) => html`<article class="card">
        <span class="icon-wrap">${icon(p.icon)}</span>
        <h3>${p.title}</h3>
        <p class="pain">${p.pain}</p>
        <p class="fix">${icon('check', 'icon icon-sm')} ${p.fix}</p>
      </article>`)}
    </div>
  </div>
</section>

<section class="section band-indigo" id="how" aria-labelledby="how-h">
  <div class="container">
    ${head('how-h', 'How it works', 'From first chat to live', 'The same simple steps for a chatbot, an automation, a website or custom software.')}
    <ol class="steps">
      ${site.steps.map((s, i) => html`<li class="step"><span class="num" aria-hidden="true">${i + 1}</span><h3>${s.title}</h3><p>${s.text}</p></li>`)}
    </ol>
    <p class="note-c"><span class="pill green">${icon('check', 'icon icon-xs')}${site.stepsNote}</span></p>
  </div>
</section>

<section class="section" id="demo" aria-labelledby="demo-h">
  <div class="container">
    <div class="head">
      <span class="pill">Live demo</span>
      <h2 id="demo-h">Try it yourself: ${site.demo.name}</h2>
      <p><span class="tag-fictional">Fictional gym - not a real client</span></p>
      <p>${site.demo.name} is a made-up gym we built to show how the bot works. Chat with it like a customer would.</p>
    </div>
    <div class="demo-grid">
      <div class="card">
        <div class="cta-row">
          <a class="btn btn-primary" href="${site.demo.webUrl}" rel="noopener">Open the web chat demo ${icon('external', 'icon icon-sm')}</a>
          <a class="btn btn-ghost" href="${site.demo.whatsappUrl}" rel="noopener">Open the WhatsApp preview ${icon('external', 'icon icon-sm')}</a>
        </div>
        <p class="small muted">The first load may take 30–50 seconds because the demo runs on a free server.</p>
      </div>
      <div class="card">
        <h3>Things to try</h3>
        <ul class="ticks">
          <li>${tick()}<span>Ask for plans in Hinglish</span></li>
          <li>${tick()}<span>Book a free trial</span></li>
          <li>${tick()}<span>Ask something off-topic</span></li>
        </ul>
        <p class="muted">Every booking and enquiry is saved to the owner page, where the business owner sees name, phone and what the person wanted.</p>
      </div>
    </div>
    <div class="shots">
      ${SCREENSHOTS.map((s) => html`<figure class="shot${s.w < s.h ? ' tall' : ''}">
        <picture><source type="image/webp" srcset="${s.src.replace(/\.png$/, '.webp')}"><img src="${s.src}" width="${s.w}" height="${s.h}" alt="${s.alt}" loading="lazy" decoding="async"></picture>
        <figcaption>Screenshot of the live demo: ${s.cap}</figcaption>
      </figure>`)}
    </div>
    <article class="card demo-card">
      <div class="demo-card-body">
        <span class="pill">Restaurant demo</span>
        <h3>Restaurant on WhatsApp</h3>
        <p><span class="tag-fictional">Fictional restaurant - not a real client</span></p>
        <p>${site.restaurantDemo.name} is a made-up pure veg restaurant we built to show a whole restaurant run on WhatsApp. Try it as a customer, then see what the owner and kitchen see.</p>
        <h4>Things to try</h4>
        <ul class="ticks">
          <li>${tick()}<span>Order from the menu and pay with simulated UPI</span></li>
          <li>${tick()}<span>Choose delivery, pickup or dine-in and get order status updates</span></li>
          <li>${tick()}<span>Book a table</span></li>
          <li>${tick()}<span>Switch to Hindi</span></li>
          <li>${tick()}<span>See loyalty points and the owner's end-of-day summary on the dashboard</span></li>
        </ul>
        <div class="cta-row">
          <a class="btn btn-primary" href="${site.restaurantDemo.customerUrl}" rel="noopener">Try customer chat ${icon('external', 'icon icon-sm')}</a>
          <a class="btn btn-ghost" href="${site.restaurantDemo.ownerUrl}" rel="noopener">See owner dashboard ${icon('external', 'icon icon-sm')}</a>
        </div>
        <p class="small muted">The first load may take 30–50 seconds because the demo runs on a free server.</p>
      </div>
      <picture><source type="image/webp" srcset="/img/restaurant-demo-desktop.webp"><img src="/img/restaurant-demo-desktop.png" width="1000" height="658" alt="Live demo of ${site.restaurantDemo.name}, a fictional restaurant: WhatsApp order chat in Hindi next to the kitchen dashboard with orders and table bookings" loading="lazy" decoding="async"></picture>
    </article>
  </div>
</section>

<section class="section band" id="pricing" aria-labelledby="pricing-h">
  <div class="container">
    ${head('pricing-h', 'Pricing', 'WhatsApp and website chatbot plans', 'One-time setup, then a flat monthly fee. No surprises.')}
    <p class="note-c pricing-quote"><span class="pill slate">${svc.quoteNote}</span></p>
    <div class="tiers">
      ${site.tiers.map((t) => html`<article class="tier${t.badge ? ' hot' : ''}">
        ${t.badge ? html`<p class="badge">${t.badge}</p>` : ''}
        <h3>${t.name}</h3>
        <p class="price"><b>${rupees(t.monthly)}</b><span>/month</span></p>
        <p class="meta">+ <strong>${rupees(t.setup)}</strong> one-time setup</p>
        <p class="convo">${icon('chat')}Up to ${num(t.conversations)} conversations/month</p>
        <ul class="inc">${t.includes.map((i) => html`<li>${tick()}<span>${i}</span></li>`)}</ul>
        <a class="btn ${t.badge ? 'btn-primary' : 'btn-ghost'} btn-block" href="#book">Book a free demo</a>
        <p class="outright">Or buy outright for ${rupees(t.buyOutright)}</p>
      </article>`)}
    </div>
    <div class="pnotes">
      <div class="box">
        <ul class="pricing-notes">
          ${site.pricingNotes.map((n) => html`<li>${n}</li>`)}
          <li>Prefer to own it? Buy outright: ${outright} (one-time).</li>
        </ul>
        <p class="gst">${site.gstNote}</p>
      </div>
      <aside class="box offer" aria-labelledby="offer-h">
        <p class="pill amber">${site.foundingOffer.label}</p>
        <h3 id="offer-h">${site.foundingOffer.title}</h3>
        <p>${site.foundingOffer.text}</p>
      </aside>
    </div>
  </div>
</section>

<section class="container check-wrap" aria-labelledby="check-h">
  <div class="check">
    <div class="check-l">
      <span class="icon-wrap">${icon('search')}</span>
      <div>
        <span class="pill green">Free</span>
        <h2 id="check-h">${why.check.title}</h2>
        <p>${why.check.text}</p>
      </div>
    </div>
    <a class="btn btn-primary" href="#book">${why.check.button} ${icon('arrow')}</a>
  </div>
</section>

<section class="section" id="why" aria-labelledby="why-h">
  <div class="container">
    ${head('why-h', why.title, 'One team that knows your business', why.intro)}
    <div class="why">
      ${why.points.map((p) => html`<article class="why-item">
        <span class="icon-wrap">${icon(p.icon)}</span>
        <div><h3>${p.title}</h3><p>${p.text}</p></div>
      </article>`)}
    </div>
  </div>
</section>

<section class="section band" id="faq" aria-labelledby="faq-h">
  <div class="container">
    ${head('faq-h', 'FAQ', 'Questions, answered')}
    <div class="faq">
      ${site.faq.map((f, i) => html`<details${i === 0 ? raw(' open') : ''}><summary>${f.q}<span class="pm" aria-hidden="true">${icon('plus')}</span></summary><p>${f.a}</p></details>`)}
    </div>
  </div>
</section>

<section class="section" id="book" aria-labelledby="book-h">
  <div class="container narrow">
    ${head('book-h', 'Free demo', 'Book a free demo', "Tell us a little about your business and what you need. We'll show you what we can automate or build for you, free.")}
    ${banner ? html`<p class="banner ${banner.cls}" role="status">${banner.text}</p>` : ''}
    <form class="card form" id="enquiry-form" method="post" action="/api/enquiries">
      <div class="field">
        <label for="f-name">Your name</label>
        <input id="f-name" name="name" type="text" autocomplete="name" maxlength="80" required aria-describedby="e-name">
        <p class="error" id="e-name"></p>
      </div>
      <div class="field">
        <label for="f-business">Business name</label>
        <input id="f-business" name="businessName" type="text" autocomplete="organization" maxlength="120" required aria-describedby="e-businessName">
        <p class="error" id="e-businessName"></p>
      </div>
      <div class="field">
        <label for="f-type">Type of business</label>
        <select id="f-type" name="businessType" required aria-describedby="e-businessType">
          ${site.form.businessTypes.map((t) => html`<option value="${t}">${t}</option>`)}
        </select>
        <p class="error" id="e-businessType"></p>
      </div>
      <div class="field">
        <label for="f-phone">Mobile number</label>
        <input id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required placeholder="98765 43210" aria-describedby="e-phone">
        <p class="error" id="e-phone"></p>
      </div>
      <fieldset class="field choices" aria-describedby="e-services">
        <legend>${site.form.servicesLegend} <span class="muted">(optional, pick any)</span></legend>
        ${site.form.services.map((o, i) => html`<label class="choice" for="f-svc-${i}"><input id="f-svc-${i}" type="checkbox" name="services" value="${o}"> <span>${o}</span></label>`)}
        <p class="error" id="e-services"></p>
      </fieldset>
      <div class="field">
        <label for="f-message">Anything you'd like us to know? <span class="muted">(optional)</span></label>
        <textarea id="f-message" name="message" rows="4" maxlength="1000" aria-describedby="e-message"></textarea>
        <p class="error" id="e-message"></p>
      </div>
      <div class="hp" aria-hidden="true">
        <label for="f-website">Leave this empty</label>
        <input id="f-website" name="website" type="text" tabindex="-1" autocomplete="off">
      </div>
      <input type="hidden" name="formTs" value="${Date.now()}">
      <p class="small">By sending this form you agree that we can use these details to reply to your enquiry. Read the <a href="/privacy">privacy note</a>.</p>
      <p class="error" id="e-form" role="alert"></p>
      <button class="btn btn-primary btn-block" type="submit">Book a free demo</button>
    </form>
    <p class="banner ok" id="form-success" role="status" tabindex="-1" hidden></p>
  </div>
</section>

<section class="section band" id="about" aria-labelledby="about-h">
  <div class="container narrow prose">
    <h2 id="about-h">About us</h2>
    ${site.about.map((p) => html`<p>${p}</p>`)}
  </div>
</section>

<section class="section" aria-labelledby="final-h">
  <div class="container">
    <div class="final">
      <h2 id="final-h">Spend less time on busywork and more on your business</h2>
      <p>Book a free 20-minute chat. We'll show you what we can automate, or a chatbot working with your own prices and timings.</p>
      <div class="cta-row">
        <a class="btn btn-primary" href="#book">Book a free demo ${icon('arrow')}</a>
        ${demoPicker('demo-menu-final', '#demo', 'btn btn-ghost', 'Try the live demo')}
      </div>
    </div>
  </div>
</section>`;
  return layout({
    title: `${seoPage('/').title || 'AI automation and integration for growing businesses'} | ${displayName}`,
    description: seoPage('/').description || site.metaDescription,
    pathName: '/',
    body,
    jsonLd: jsonLdHome(),
  });
}

// ---------- privacy ----------
function renderPrivacy() {
  const email = String(site.contact?.email || '').trim();
  const body = html`
<section class="section">
  <div class="container narrow prose">
    <h1>Privacy note</h1>
    <p class="muted">Last updated: ${site.privacyLastUpdated}</p>
    <h2>What the form collects</h2>
    <p>When you book a free demo, we collect your name, business name, type of business, mobile number, what you need (if you tick any options) and your message, if you write one.</p>
    <h2>Why</h2>
    <p>Only to reply to your enquiry.</p>
    <h2>Where it is stored</h2>
    <p>On this site's server or its database. It is not sold or shared with anyone.</p>
    <h2>Tracking and cookies</h2>
    <p>This site has no analytics and no advertising trackers. It sets no cookies for visitors. The only cookie is the login cookie for the site owner's admin page.</p>
    <h2>How long it is kept</h2>
    <p>Only as long as it is needed to deal with your enquiry.</p>
    <h2>Deleting your details</h2>
    ${email
      ? html`<p>Email <a href="mailto:${email}">${email}</a> and we will delete your details.</p>`
      : html`<p>Send a message through the <a href="/#book">enquiry form</a> asking us to delete your details, and we will.</p>`}
    <h2>Who is responsible</h2>
    ${legalEntity
      ? html`<p>${site.brandName} is a brand of ${legalEntity}, which operates this site and is the party responsible for the details collected through the form.</p>`
      : html`<p>${site.brandName} is run by ${site.founderName}, ${site.city}.</p>`}
  </div>
</section>`;
  const name = seoPage('/privacy').title || 'Privacy';
  const description = seoPage('/privacy').description || `How ${site.brandName} handles the details you send through the enquiry form.`;
  return layout({
    title: `${name} | ${displayName}`,
    description,
    pathName: '/privacy',
    body,
    jsonLd: jsonLdPrivacy(name, description),
  });
}

function render404() {
  return layout({
    title: `Page not found | ${displayName}`,
    description: 'Page not found.',
    pathName: '',
    robots: 'noindex,follow',
    body: html`<section class="section"><div class="container narrow prose"><h1>Page not found</h1><p>Sorry, that page does not exist. <a href="/">Go to the home page</a>.</p></div></section>`,
  });
}

function robots() {
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n${site.siteUrl ? `Sitemap: ${site.siteUrl}/sitemap.xml\n` : ''}`;
}

function sitemap() {
  const lastmod = (p) => (/^\d{4}-\d{2}-\d{2}$/.test(seo.lastmod?.[p] || '') ? `<lastmod>${seo.lastmod[p]}</lastmod>` : '');
  const urls = site.siteUrl ? ['/', '/privacy'].map((p) => `  <url><loc>${esc(site.siteUrl + p)}</loc>${lastmod(p)}</url>\n`).join('') : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
}

module.exports = { site, assets, renderHome, renderPrivacy, render404, robots, sitemap };

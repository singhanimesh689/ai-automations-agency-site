// Server-side rendering from config/site.json with a tiny escaping template tag.
const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.resolve(process.env.SITE_CONFIG_FILE || path.join(__dirname, '..', 'config', 'site.json'));
const site = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
site.siteUrl = String(process.env.SITE_URL || site.siteUrl || '').replace(/\/+$/, '');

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
const listJoin = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a.join(''));
const abs = (p) => (site.siteUrl && p ? site.siteUrl + p : '');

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
};
const icon = (name, cls = 'icon') => raw(`<svg class="${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ''}</svg>`);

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
const FAVICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0f5c63"/><path d="M8 10h16v10H14l-6 5z" fill="#fff"/></svg>');

function layout({ title, description, pathName, body, jsonLd = [] }) {
  const canonical = abs(pathName);
  const ogImage = abs('/img/desktop-landing-top.png');
  return '<!doctype html>\n' + html`<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="theme-color" content="#0f5c63">
${canonical ? html`<link rel="canonical" href="${canonical}">` : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${site.brandName}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:locale" content="en_GB">
${canonical ? html`<meta property="og:url" content="${canonical}">` : ''}
${ogImage ? html`<meta property="og:image" content="${ogImage}">` : ''}
<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
${ogImage ? html`<meta name="twitter:image" content="${ogImage}">` : ''}
<link rel="icon" href="${FAVICON}">
<link rel="stylesheet" href="/styles.css">
${jsonLd.map((d) => html`<script type="application/ld+json">${raw(JSON.stringify(d).replace(/</g, '\\u003c'))}</script>`)}
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="container header-inner">
    <a class="brand" href="/">${site.brandName}</a>
    <nav class="nav" aria-label="Main">
      <a href="/#how">How it works</a>
      <a href="/#demo">Live demo</a>
      <a href="/#pricing">Pricing</a>
      <a href="/#services">Services</a>
      <a href="/#faq">FAQ</a>
    </nav>
    <a class="btn btn-primary btn-sm" href="/#book">Book a free demo</a>
  </div>
</header>
<main id="main" tabindex="-1">
${body}
</main>
<footer class="site-footer">
  <div class="container footer-inner">
    <div>
      <p class="brand">${site.brandName}</p>
      <p>${site.tagline}</p>
      ${contactLinks().length ? html`<p class="footer-contact">${contactLinks().map((a, i) => html`${i ? ' · ' : ''}${a}`)}</p>` : ''}
    </div>
    <nav aria-label="Footer">
      <a href="/#book">Book a free demo</a>
      <a href="${site.demo.webUrl}" rel="noopener">Live demo</a>
      <a href="/privacy">Privacy</a>
    </nav>
  </div>
  <div class="container">
    <p class="small">Demo business shown on this site is fictional. © ${new Date().getFullYear()} ${site.founderName}, ${site.city}.</p>
  </div>
</footer>
<script src="/app.js" defer></script>
</body>
</html>`.s;
}

// ---------- JSON-LD ----------
function jsonLdBusiness() {
  const d = {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    name: site.brandName,
    description: site.metaDescription,
    founder: { '@type': 'Person', name: site.founderName },
    areaServed: { '@type': 'City', name: site.city },
    address: { '@type': 'PostalAddress', addressLocality: site.city, addressCountry: 'IN' },
    knowsLanguage: site.languages,
  };
  if (site.siteUrl) d.url = site.siteUrl + '/';
  if (site.contact?.phone) d.telephone = site.contact.phone;
  if (site.contact?.email) d.email = site.contact.email;
  return d;
}
const jsonLdFaq = () => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: site.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});

// ---------- home page ----------
const SCREENSHOTS = [
  { src: '/img/desktop-landing-top.png', w: 1440, h: 900, alt: 'Demo gym website with the chat bot button in the corner', cap: 'Web chat on the fictional gym site' },
  { src: '/img/desktop-chat-midconversation.png', w: 1440, h: 900, alt: 'Chat window showing the bot answering questions about gym plans', cap: 'Mid-conversation in the web chat' },
  { src: '/img/mobile-landing-top.png', w: 780, h: 1688, alt: 'Demo gym website on a phone screen', cap: 'The same demo on a phone' },
  { src: '/img/whatsapp-mobile-booked.png', w: 780, h: 1688, alt: 'WhatsApp-style chat where the bot confirms a free trial booking', cap: 'WhatsApp preview: a free trial booked' },
];

const SENT_BANNERS = {
  1: { cls: 'ok', text: "Thank you. We'll get back to you soon." },
  error: { cls: 'err', text: 'Some details were missing or not valid. Please check the form and try again.' },
  limit: { cls: 'err', text: 'Too many attempts from your connection. Please wait a few minutes and try again.' },
};

function renderHome({ sent } = {}) {
  const banner = SENT_BANNERS[sent];
  const why = site.whyMe;
  const more = site.moreServices;
  const outright = site.tiers.map((t) => rupees(t.buyOutright)).join(' / ');
  const body = html`
<section class="hero">
  <div class="container hero-inner">
    <p class="eyebrow">${site.tagline}</p>
    <h1>Never miss an enquiry again</h1>
    <p class="lead">Instant replies on your website and WhatsApp, 24/7, in ${listJoin(site.languages)}.</p>
    <div class="cta-row">
      <a class="btn btn-primary" href="#book">Book a free demo</a>
      <a class="btn btn-ghost" href="${site.demo.webUrl}" rel="noopener">Try the live demo ${icon('external', 'icon icon-sm')}</a>
    </div>
    <p class="small muted">Built by ${site.founderName}, a ${site.city} developer.</p>
  </div>
</section>

<section class="section" id="problems" aria-labelledby="problems-h">
  <div class="container">
    <h2 id="problems-h">Problems we solve</h2>
    <div class="grid grid-3">
      ${site.problems.map((p) => html`<article class="card">
        <span class="icon-wrap">${icon(p.icon)}</span>
        <h3>${p.title}</h3>
        <p>${p.pain}</p>
        <p class="fix">${icon('check', 'icon icon-sm')} ${p.fix}</p>
      </article>`)}
    </div>
  </div>
</section>

<section class="section alt" id="how" aria-labelledby="how-h">
  <div class="container">
    <h2 id="how-h">How it works</h2>
    <ol class="steps">
      ${site.steps.map((s) => html`<li class="card"><h3>${s.title}</h3><p>${s.text}</p></li>`)}
    </ol>
    <p class="note">${site.stepsNote}</p>
  </div>
</section>

<section class="section" id="why" aria-labelledby="why-h">
  <div class="container">
    <h2 id="why-h">${why.title}</h2>
    <p class="lead">${why.intro}</p>
    <div class="grid grid-3">
      ${why.points.map((p) => html`<article class="card point">
        <span class="icon-wrap">${icon(p.icon)}</span>
        <h3>${p.title}</h3>
        <p>${p.text}</p>
      </article>`)}
    </div>
    <aside class="offer check" aria-labelledby="check-h">
      <h3 id="check-h">${why.check.title}</h3>
      <p>${why.check.text}</p>
      <a class="btn btn-primary" href="#book">${why.check.button}</a>
    </aside>
  </div>
</section>

<section class="section alt" id="solutions" aria-labelledby="solutions-h">
  <div class="container">
    <h2 id="solutions-h">What it does for your business</h2>
    <div class="grid grid-3">
      ${site.niches.map((n) => html`<article class="card" id="for-${n.id}">
        <h3>${n.name}</h3>
        <ul class="ticks">${n.solutions.map((s) => html`<li>${icon('check', 'icon icon-sm')}<span>${s}</span></li>`)}</ul>
        ${n.note ? html`<p class="note">${n.note}</p>` : ''}
      </article>`)}
    </div>
    <div class="card addons">
      <h3>${site.addOns.title}</h3>
      <ul class="ticks cols">${site.addOns.items.map((a) => html`<li>${icon('check', 'icon icon-sm')}<span>${a.name}${a.price ? html` <span class="muted">(${a.price})</span>` : ''}</span></li>`)}</ul>
      <p><strong>${site.addOns.summary}</strong></p>
    </div>
  </div>
</section>

<section class="section" id="demo" aria-labelledby="demo-h">
  <div class="container">
    <p class="label">Live demo</p>
    <h2 id="demo-h">Try it yourself: ${site.demo.name}</h2>
    <p class="tag-fictional">Fictional gym - not a real client</p>
    <p>${site.demo.name} is a made-up gym we built to show how the bot works. Chat with it like a customer would.</p>
    <div class="cta-row">
      <a class="btn btn-primary" href="${site.demo.webUrl}" rel="noopener">Open the web chat demo ${icon('external', 'icon icon-sm')}</a>
      <a class="btn btn-ghost" href="${site.demo.whatsappUrl}" rel="noopener">Open the WhatsApp preview ${icon('external', 'icon icon-sm')}</a>
    </div>
    <p class="small muted">The first load may take 30–50 seconds because the demo runs on a free server.</p>
    <h3>Things to try</h3>
    <ul class="ticks">
      <li>${icon('check', 'icon icon-sm')}<span>Ask for plans in Hinglish</span></li>
      <li>${icon('check', 'icon icon-sm')}<span>Book a free trial</span></li>
      <li>${icon('check', 'icon icon-sm')}<span>Ask something off-topic</span></li>
    </ul>
    <p>Every booking and enquiry is saved to the owner page, where the business owner sees name, phone and what the person wanted.</p>
    <div class="shots">
      ${SCREENSHOTS.map((s) => html`<figure class="shot${s.w < s.h ? ' tall' : ''}">
        <img src="${s.src}" width="${s.w}" height="${s.h}" alt="${s.alt}" loading="lazy" decoding="async">
        <figcaption>Screenshot of the live demo: ${s.cap}</figcaption>
      </figure>`)}
    </div>
  </div>
</section>

<section class="section alt" id="pricing" aria-labelledby="pricing-h">
  <div class="container">
    <h2 id="pricing-h">Simple pricing</h2>
    <div class="grid grid-3 tiers">
      ${site.tiers.map((t) => html`<article class="card tier">
        ${t.badge ? html`<p class="badge">${t.badge}</p>` : ''}
        <h3>${t.name}</h3>
        <p class="price"><span class="big">${rupees(t.setup)}</span> setup</p>
        <p class="price">+ <span class="big">${rupees(t.monthly)}</span>/month</p>
        <p class="muted">Up to ${num(t.conversations)} conversations/month</p>
        <ul class="ticks">${t.includes.map((i) => html`<li>${icon('check', 'icon icon-sm')}<span>${i}</span></li>`)}</ul>
        <a class="btn btn-ghost btn-block" href="#book">Book a free demo</a>
      </article>`)}
    </div>
    <ul class="pricing-notes">
      ${site.pricingNotes.map((n) => html`<li>${n}</li>`)}
      <li>Prefer to own it? Buy outright: ${outright} (one-time).</li>
      <li>${site.gstNote}</li>
    </ul>
    <aside class="offer" aria-labelledby="offer-h">
      <p class="badge">${site.foundingOffer.label}</p>
      <h3 id="offer-h">${site.foundingOffer.title}</h3>
      <p>${site.foundingOffer.text}</p>
    </aside>
  </div>
</section>

<section class="section" id="services" aria-labelledby="services-h">
  <div class="container">
    <h2 id="services-h">${more.title}</h2>
    <p class="lead">${more.intro}</p>
    <article class="card featured" aria-labelledby="featured-h">
      ${more.featured.label ? html`<p class="badge">${more.featured.label}</p>` : ''}
      <h3 id="featured-h">${more.featured.title}</h3>
      <p>${more.featured.intro}</p>
      <ol class="featured-steps">
        ${more.featured.steps.map((st) => html`<li>
          <h4>${st.title}</h4>
          <p>${st.text}</p>
          <p class="price-label">${st.priceLabel || more.defaultPriceLabel}</p>
        </li>`)}
      </ol>
      <a class="btn btn-primary" href="#book">${more.featured.button}</a>
    </article>
    ${more.groups.map((g) => html`<div class="service-group">
      <h3 class="group-title">${g.title}</h3>
      <div class="grid grid-3">
        ${g.items.map((it) => html`<article class="card service">
          <h4>${it.title}</h4>
          <p>${it.text}</p>
          ${it.subItems?.length ? html`<ul class="ticks">${it.subItems.map((x) => html`<li>${icon('check', 'icon icon-sm')}<span>${x}</span></li>`)}</ul>` : ''}
          ${it.comingSoon
            ? html`<p class="badge soon">${more.comingSoonLabel}</p>`
            : html`<p class="price-label">${it.priceLabel || more.defaultPriceLabel}</p>`}
        </article>`)}
      </div>
    </div>`)}
    <div class="also" aria-labelledby="also-h">
      <h3 id="also-h">${site.alsoFor.title}</h3>
      <ul class="chips">
        ${site.alsoFor.items.map((a) => html`<li class="chip"><strong>${a.name}</strong> <span>${a.text}</span></li>`)}
      </ul>
    </div>
  </div>
</section>

<section class="section alt" id="faq" aria-labelledby="faq-h">
  <div class="container narrow">
    <h2 id="faq-h">Questions</h2>
    ${site.faq.map((f) => html`<details><summary>${f.q}</summary><p>${f.a}</p></details>`)}
  </div>
</section>

<section class="section" id="book" aria-labelledby="book-h">
  <div class="container narrow">
    <h2 id="book-h">Book a free demo</h2>
    <p>Tell us a little about your business. We'll show you the bot working with your kind of questions, free.</p>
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

<section class="section alt" id="about" aria-labelledby="about-h">
  <div class="container narrow">
    <h2 id="about-h">About us</h2>
    ${site.about.map((p) => html`<p>${p}</p>`)}
  </div>
</section>`;
  return layout({
    title: `AI chatbots for gyms, clinics and coaching centres in ${site.city} | ${site.brandName}`,
    description: site.metaDescription,
    pathName: '/',
    body,
    jsonLd: [jsonLdBusiness(), jsonLdFaq()],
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
    <p>${site.brandName} is run by ${site.founderName}, ${site.city}.</p>
  </div>
</section>`;
  return layout({
    title: `Privacy | ${site.brandName}`,
    description: `How ${site.brandName} handles the details you send through the enquiry form.`,
    pathName: '/privacy',
    body,
  });
}

function render404() {
  return layout({
    title: `Page not found | ${site.brandName}`,
    description: 'Page not found.',
    pathName: '',
    body: html`<section class="section"><div class="container narrow"><h1>Page not found</h1><p>Sorry, that page does not exist. <a href="/">Go to the home page</a>.</p></div></section>`,
  });
}

function robots() {
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n${site.siteUrl ? `Sitemap: ${site.siteUrl}/sitemap.xml\n` : ''}`;
}

function sitemap() {
  const urls = site.siteUrl ? ['/', '/privacy'].map((p) => `  <url><loc>${esc(site.siteUrl + p)}</loc></url>\n`).join('') : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
}

module.exports = { site, renderHome, renderPrivacy, render404, robots, sitemap };

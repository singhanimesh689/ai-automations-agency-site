// Demo picker: the "Live demo" links become a disclosure listing the demos. Without JS they link to #demo.
(() => {
  'use strict';
  document.documentElement.classList.add('js');
  const pickers = [...document.querySelectorAll('.demo-picker')];
  const parts = (p) => [p.querySelector('.demo-trigger'), p.querySelector('.demo-panel')];
  const close = (p, focus) => {
    const [t, panel] = parts(p);
    if (panel.hidden) return;
    panel.hidden = true;
    t.setAttribute('aria-expanded', 'false');
    if (focus) t.focus();
  };
  const open = (p, focusFirst) => {
    pickers.forEach((o) => o !== p && close(o));
    const [t, panel] = parts(p);
    p.classList.remove('up');
    panel.hidden = false;
    // open upwards only if it overflows below and fits above
    const r = panel.getBoundingClientRect();
    if (r.bottom > innerHeight && t.getBoundingClientRect().top - r.height - 10 >= 0) p.classList.add('up');
    t.setAttribute('aria-expanded', 'true');
    if (focusFirst) panel.querySelector('a').focus();
  };
  for (const p of pickers) {
    const [t, panel] = parts(p);
    t.setAttribute('role', 'button');
    t.setAttribute('aria-expanded', 'false');
    t.addEventListener('click', (e) => { e.preventDefault(); panel.hidden ? open(p) : close(p); });
    t.addEventListener('keydown', (e) => {
      if (e.key === ' ') { e.preventDefault(); t.click(); } // role=button: Space activates like Enter
      else if (e.key === 'ArrowDown') { e.preventDefault(); open(p, true); }
    });
    p.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); close(p, true); } });
    p.addEventListener('focusout', (e) => { if (e.relatedTarget && !p.contains(e.relatedTarget)) close(p); });
  }
  document.addEventListener('click', (e) => pickers.forEach((p) => !p.contains(e.target) && close(p)));
})();

// Enquiry form: send via fetch with inline errors. Without JS the form posts normally.
(() => {
  'use strict';
  const form = document.getElementById('enquiry-form');
  if (!form || !window.fetch) return;
  const btn = form.querySelector('button[type="submit"]');
  const success = document.getElementById('form-success');
  const FIELDS = ['name', 'businessName', 'businessType', 'phone', 'services', 'message', 'form'];

  function showErrors(errors) {
    let first = null;
    for (const f of FIELDS) {
      const el = document.getElementById('e-' + f);
      const input = form.elements[f];
      if (el) el.textContent = errors[f] || '';
      if (input && input.setAttribute) {
        if (errors[f]) { input.setAttribute('aria-invalid', 'true'); first = first || input; } else input.removeAttribute('aria-invalid');
      }
    }
    if (first) first.focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showErrors({});
    const fd = new FormData(form);
    const data = { ...Object.fromEntries(fd), services: fd.getAll('services') };
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = 'Sending…';
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok) {
        form.hidden = true;
        success.textContent = `Thank you, ${data.name.trim()}. We'll get back to you soon.`;
        success.hidden = false;
        success.focus();
        return;
      }
      showErrors(out.errors || { form: out.error || 'Something went wrong. Please try again.' });
    } catch {
      showErrors({ form: 'Could not send. Please check your connection and try again.' });
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });
})();

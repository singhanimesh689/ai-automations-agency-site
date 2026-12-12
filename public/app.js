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

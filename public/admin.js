// Admin page: login, list enquiries, change status, CSV, logout. All values go in via textContent.
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const STATUSES = ['new', 'contacted', 'closed'];
  const ist = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST';
  };
  function el(tag, props = {}, children = []) {
    const n = document.createElement(tag);
    Object.assign(n, props);
    for (const c of [].concat(children)) if (c != null) n.append(c);
    return n;
  }

  function show(view) {
    for (const v of ['locked', 'login', 'list']) $(`#${v}-view`).hidden = v !== view;
    if (view === 'login') $('#password').focus();
  }

  function card(e) {
    const phone = String(e.phone || '').replace(/\D/g, '');
    const select = el('select');
    select.setAttribute('aria-label', `Status for ${e.name}`);
    for (const s of STATUSES) select.append(el('option', { value: s, textContent: s, selected: s === e.status }));
    select.addEventListener('change', async () => {
      select.disabled = true;
      try {
        const res = await fetch(`/api/admin/enquiries/${encodeURIComponent(e.id)}/status`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: select.value }),
        });
        if (res.status === 401) return show('login');
        if (!res.ok) throw new Error(res.status);
        e.status = select.value;
        renderCounts(current);
      } catch {
        select.value = e.status;
        alert('Could not update the status. Please try again.');
      } finally { select.disabled = false; }
    });
    return el('article', { className: 'card enq' }, [
      el('div', { className: 'enq-head' }, [
        el('strong', { textContent: `${e.name} – ${e.businessName}` }),
        el('span', { className: 'muted small', textContent: ist(e.createdAt) }),
      ]),
      el('span', { className: 'badge', textContent: e.businessType }),
      e.services?.length ? el('p', { className: 'small', textContent: `Needs: ${e.services.join(', ')}` }) : null,
      e.message ? el('p', { className: 'enq-msg', textContent: e.message }) : null,
      el('div', { className: 'enq-actions' }, [
        phone ? el('a', { href: `tel:+91${phone}`, textContent: `Call +91 ${phone}` }) : null,
        phone ? el('a', { href: `https://wa.me/91${phone}`, rel: 'noopener', target: '_blank', textContent: 'WhatsApp' }) : null,
        select,
      ]),
    ]);
  }

  let current = [];
  function renderCounts(items) {
    const counts = $('#counts');
    counts.replaceChildren(el('div', { className: 'count' }, [el('b', { textContent: items.length }), 'total']));
    for (const s of STATUSES) counts.append(el('div', { className: 'count' }, [el('b', { textContent: items.filter((e) => e.status === s).length }), s]));
  }
  function render({ storage, enquiries }) {
    current = enquiries;
    $('#storage-banner').hidden = storage !== 'file';
    renderCounts(enquiries);
    $('#list').replaceChildren(...(enquiries.length
      ? enquiries.map(card)
      : [el('div', { className: 'card empty' }, [el('p', {}, el('strong', { textContent: 'No enquiries yet.' })), el('p', { textContent: 'When someone sends the "Book a free demo" form, it will show up here.' })])]));
  }

  async function load() {
    try {
      const res = await fetch('/api/admin/enquiries', { cache: 'no-store' });
      if (res.status === 503) return show('locked');
      if (res.status === 401) return show('login');
      if (!res.ok) throw new Error(res.status);
      render(await res.json());
      show('list');
    } catch {
      $('#list').replaceChildren(el('div', { className: 'card empty', textContent: 'Could not load enquiries. Is the server running?' }));
      show('list');
    }
  }

  $('#login-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('#login-error').textContent = '';
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#password').value }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        $('#login-error').textContent = data.error || 'Login failed.';
        return;
      }
      $('#password').value = '';
      load();
    } catch {
      $('#login-error').textContent = 'Could not reach the server.';
    }
  });
  $('#refresh').addEventListener('click', load);
  $('#logout').addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
    show('login');
  });

  fetch('/api/admin/status', { cache: 'no-store' }).then((r) => r.json()).then((s) => {
    $('#brand').textContent = `${s.brandName} – Admin`;
    document.title = `Enquiries - ${s.brandName}`;
    if (s.locked) show('locked'); else load();
  }).catch(load);
})();

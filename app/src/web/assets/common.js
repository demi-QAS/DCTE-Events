// Small things every page uses: copy buttons, confirm prompts, tabs, and a JSON helper that carries the CSRF token.
(function () {
  'use strict';
  var csrf = (document.querySelector('meta[name=csrf]') || {}).content || '';
  window.G = {
    csrf: csrf,
    api: function (url, body, method) {
      return fetch(url, { method: method || 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, 'Accept': 'application/json' }, body: JSON.stringify(body || {}) })
        .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'Something went wrong (' + r.status + ').' }; }); });
    },
    get: function (url) { return fetch(url, { credentials: 'same-origin', headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json(); }); },
    toast: function (text, err) {
      var t = document.createElement('div');
      t.className = 'toast' + (err ? ' err' : '');
      t.setAttribute('role', err ? 'alert' : 'status');
      t.textContent = text;
      document.body.appendChild(t);
      setTimeout(function () { t.classList.add('out'); }, 2600);
      setTimeout(function () { t.remove(); }, 3200);
    },
    data: function (id) { var el = document.getElementById(id); return el ? JSON.parse(el.textContent) : null; },
  };

  function copy(text, btn) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () {
      var was = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = was; }, 1400);
    }).catch(function () { window.prompt('Copy this:', text); });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]');
    if (b) { e.preventDefault(); copy(b.getAttribute('data-copy'), b); return; }
    b = e.target.closest('[data-copy-from]');
    if (b) { e.preventDefault(); var el = document.getElementById(b.getAttribute('data-copy-from')); copy(el.value || el.textContent, b); return; }
    b = e.target.closest('[data-confirm]');
    if (b && !window.confirm(b.getAttribute('data-confirm'))) { e.preventDefault(); }
    var t = e.target.closest('[data-tab]');
    if (t) {
      var name = t.getAttribute('data-tab');
      t.parentElement.querySelectorAll('[data-tab]').forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
      document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== name; });
      document.dispatchEvent(new CustomEvent('guide:tab', { detail: name }));
    }
  });
})();

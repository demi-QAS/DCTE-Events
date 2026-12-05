// The Tide, from Community Reports: one wave at a time, a wash rolling over between them, the bar filling in.
// Used when adding an event. When editing, every wave shows at once and this script steps aside.
(function () {
  'use strict';
  var form = document.querySelector('form.tide');
  if (!form) return;
  var screens = {};
  form.querySelectorAll('.screen').forEach(function (s) { screens[s.id] = s; });
  var ids = Object.keys(screens);
  var wash = document.querySelector('.wash');
  var kicker = document.getElementById('kicker');
  var backBtn = document.getElementById('back');
  var bar = document.getElementById('tidebar');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var current = null, busy = false;

  function fromHash() { var h = (location.hash || '').replace('#', ''); return screens[h] ? h : ids[0]; }

  function show(id) {
    if (current && screens[current]) screens[current].classList.remove('on');
    var s = screens[id];
    s.classList.add('on');
    s.classList.remove('rise'); void s.offsetWidth; s.classList.add('rise');
    current = id;
    var i = ids.indexOf(id);
    if (kicker) kicker.textContent = s.getAttribute('data-kicker') || '';
    if (bar) { bar.style.width = Math.round(((i + 1) / ids.length) * 100) + '%'; bar.parentElement.setAttribute('aria-valuenow', String(Math.round(((i + 1) / ids.length) * 100))); }
    if (backBtn) { backBtn.hidden = i === 0; backBtn.setAttribute('data-to', ids[i - 1] || ''); }
    window.scrollTo(0, 0);
    var h = s.querySelector('h2');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    var first = s.querySelector('input[type=text], input[type=date], input[type=url]');
    if (first && i === 0) first.focus();
  }

  function go(id) {
    if (!screens[id] || id === current || busy) return;
    // The title is required before leaving the first wave.
    if (current === ids[0]) { var t = form.querySelector('[name=title]'); if (!t.value.trim()) { t.reportValidity(); history.replaceState(null, '', '#' + current); return; } }
    if (reduce || !wash || current === null) { show(id); return; }
    busy = true;
    wash.classList.remove('go'); void wash.offsetWidth; wash.classList.add('go');
    setTimeout(function () { show(id); }, 640);
    setTimeout(function () { wash.classList.remove('go'); busy = false; }, 1500);
  }

  window.addEventListener('hashchange', function () { go(fromHash()); });
  if (backBtn) backBtn.addEventListener('click', function () { var to = backBtn.getAttribute('data-to'); if (to) location.hash = to; });
  // Enter moves to the next wave instead of submitting half an event.
  form.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON') return;
    var i = ids.indexOf(current);
    if (i < ids.length - 1) { e.preventDefault(); location.hash = ids[i + 1]; }
  });
  show(fromHash());
})();

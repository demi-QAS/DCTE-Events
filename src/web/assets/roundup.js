// The roundup builder: tick events, add a line for this week, reorder, fix access in place, pick the look,
// and watch the slides and the mix meter update.
(function () {
  'use strict';
  var strip = document.querySelector('.slidestrip');
  if (!strip) return;
  var week = strip.getAttribute('data-week');
  var api = function (path, body) { return G.api('/api/roundup/' + week + '/' + path, body); };
  var stamp = Date.now();

  // ---- slides ----
  function drawStrip(count) {
    strip.innerHTML = '';
    for (var i = 1; i <= count; i++) {
      var fig = document.createElement('figure');
      var a = document.createElement('a');
      a.href = '/roundup/' + week + '/slide/' + i + '.png?v=' + stamp; a.target = '_blank'; a.rel = 'noopener';
      var img = document.createElement('img');
      img.loading = 'lazy'; img.src = a.href; img.alt = 'Slide ' + i;
      a.appendChild(img); fig.appendChild(a);
      var cap = document.createElement('figcaption');
      cap.innerHTML = 'Slide ' + i + ' · <a target="_blank" rel="noopener" href="/roundup/' + week + '/slide/' + i + '.png?story=1&v=' + stamp + '">Story</a>';
      fig.appendChild(cap);
      strip.appendChild(fig);
    }
  }
  drawStrip(+strip.getAttribute('data-count'));

  // ---- refresh the mix meter and the check list from the server's copy of the page ----
  var refreshTimer = null;
  function refresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      fetch(location.pathname, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        ['mix', 'get'].forEach(function (id) { var a = document.getElementById(id), b = doc.getElementById(id); if (a && b) a.innerHTML = b.innerHTML; });
        document.querySelectorAll('li.pick').forEach(function (li) {
          var other = doc.querySelector('li.pick[data-key="' + li.getAttribute('data-key') + '"] .flags');
          var mine = li.querySelector('.flags');
          if (mine) mine.remove();
          if (other) li.appendChild(other.cloneNode(true));
        });
        var s2 = doc.querySelector('.slidestrip');
        stamp = Date.now();
        drawStrip(s2 ? +s2.getAttribute('data-count') : 0);
        counts();
      });
    }, 350);
  }
  function counts() {
    var n = document.querySelectorAll('[data-pick]:checked').length;
    var pc = document.querySelector('[data-pickcount]'); if (pc) pc.textContent = n + ' chosen';
    document.querySelectorAll('.dayblock').forEach(function (d) {
      var c = d.querySelectorAll('[data-pick]:checked').length;
      var el = d.querySelector('[data-daycount]');
      if (el) el.textContent = c ? c + ' chosen · ' + Math.ceil(c / 4) + ' slide' + (Math.ceil(c / 4) === 1 ? '' : 's') : '';
    });
  }
  counts();

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches('[data-pick]')) {
      var li = t.closest('li.pick');
      li.classList.toggle('on', t.checked);
      li.querySelector('.pickmore').hidden = !t.checked;
      api('pick', { key: t.getAttribute('data-pick'), on: t.checked }).then(function (r) { if (!r.ok) { G.toast(r.error || "That didn't save.", true); t.checked = !t.checked; } refresh(); });
      counts();
    }
    if (t.matches('[data-verify]')) {
      G.api('/api/events/' + t.getAttribute('data-verify'), { verified: t.checked ? 1 : 0 }).then(function (r) { if (!r.ok) G.toast(r.error, true); refresh(); });
    }
    if (t.id === 'onlypicked' || t.id === 'hidefound') filterList();
    if (t.id === 'jump' && t.value) location.href = '/roundup/' + t.value;
  });

  var noteTimers = {};
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t.matches('[data-note]')) return;
    var k = t.getAttribute('data-note');
    clearTimeout(noteTimers[k]);
    noteTimers[k] = setTimeout(function () { api('note', { key: k, note: t.value }).then(function () { refresh(); }); }, 600);
  });

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-move]');
    if (b) {
      e.preventDefault();
      var li = b.closest('li.pick'), dir = +b.getAttribute('data-dir');
      api('move', { key: b.getAttribute('data-move'), dir: dir }).then(function (r) {
        if (!r.ok) { G.toast(r.error, true); return; }
        var sib = dir < 0 ? li.previousElementSibling : li.nextElementSibling;
        while (sib && !sib.classList.contains('on')) sib = dir < 0 ? sib.previousElementSibling : sib.nextElementSibling;
        if (sib) { if (dir < 0) li.parentNode.insertBefore(li, sib); else li.parentNode.insertBefore(sib, li); }
        refresh();
      });
    }
    b = e.target.closest('[data-wheel]');
    if (b) { e.preventDefault(); G.api('/api/events/' + b.getAttribute('data-wheel'), { wheelchair: b.getAttribute('data-v') }).then(function (r) { if (r.ok) { b.closest('.access-q').innerHTML = '♿ set to ' + r.row.wheelchair; refresh(); } else G.toast(r.error, true); }); }
    b = e.target.closest('[data-check]');
    if (b) { e.preventDefault(); G.api('/api/events/' + b.getAttribute('data-check'), { check_org: 1 }).then(function (r) { if (r.ok) { b.closest('.access-q').innerHTML = '🧡 Check with organizers added'; refresh(); } else G.toast(r.error, true); }); }
  });

  var stars = document.getElementById('tickstars');
  if (stars) stars.addEventListener('click', function () {
    var boxes = Array.prototype.filter.call(document.querySelectorAll('li.pick:not(.meh) [data-pick]'), function (b) { return !b.checked && b.closest('li').querySelector('b').textContent.indexOf('★') === 0; });
    if (!boxes.length) { G.toast('All ★ events are already chosen.'); return; }
    boxes.forEach(function (b) { b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); });
    G.toast(boxes.length + ' ★ events added.');
  });

  function filterList() {
    var only = document.getElementById('onlypicked').checked, hide = document.getElementById('hidefound').checked;
    document.querySelectorAll('li.pick').forEach(function (li) {
      li.hidden = (only && !li.classList.contains('on')) || (hide && li.classList.contains('meh') && !li.classList.contains('on'));
    });
  }

  // ---- the look ----
  var form = document.querySelector('form.lookform');
  var lookTimer = null;
  function saveLook() {
    clearTimeout(lookTimer);
    lookTimer = setTimeout(function () {
      var fd = new FormData(form), body = {};
      ['theme', 'background', 'overlay', 'lang', 'font', 'handle', 'coverNote'].forEach(function (k) { if (fd.get(k) != null) body[k] = fd.get(k); });
      ['cover', 'key', 'cta', 'hideEmpty', 'stories'].forEach(function (k) { body[k] = !!form.elements[k].checked; });
      api('settings', body).then(function (r) {
        if (!r.ok) { G.toast("That didn't save.", true); return; }
        document.querySelector('.bgpick').hidden = r.settings.theme !== 'photo';
        refresh();
      });
    }, 300);
  }
  form.addEventListener('change', saveLook);
  form.addEventListener('input', function (e) { if (e.target.type === 'text' || e.target.type === 'range') saveLook(); });

  var file = document.getElementById('bgfile');
  if (file) file.addEventListener('change', function () {
    if (!file.files[0]) return;
    if (file.files[0].size > 8 * 1024 * 1024) { G.toast('That photo is over 8 MB.', true); return; }
    var fd = new FormData(); fd.append('file', file.files[0]); fd.append('_csrf', G.csrf);
    fetch('/api/uploads', { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': G.csrf }, body: fd }).then(function (r) { return r.json(); }).then(function (r) {
      if (!r.ok) { G.toast(r.error, true); return; }
      var label = document.createElement('label'); label.className = 'thumb pickable';
      label.innerHTML = '<input type="radio" name="background" value="' + r.id + '" checked><img src="/uploads/' + r.id + '" alt="Background photo">';
      document.querySelector('.bgpick .thumbs').prepend(label);
      saveLook();
    });
  });
})();

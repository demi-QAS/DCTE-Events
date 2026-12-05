// The event form's helpers: venue access info, the cost line built from the choices, the time as it'll read,
// and a live picture of the event on a slide.
(function () {
  'use strict';
  var form = document.getElementById('eventform');
  if (!form) return;
  var venues = G.data('venues-data') || [];
  var byName = {};
  venues.forEach(function (v) { byName[v.name.toLowerCase()] = v; });
  var f = function (n) { return form.elements[n]; };
  var val = function (n) {
    var el = f(n);
    if (!el) return '';
    if (el instanceof RadioNodeList) { var c = Array.prototype.find.call(el, function (x) { return x.checked; }); return c ? c.value : ''; }
    if (el.type === 'checkbox') return el.checked ? '1' : '';
    return el.value;
  };

  // ---- venue info ----
  var WHEEL = { Yes: '♿ Wheelchair accessible', Partial: 'Partly accessible', No: 'Not wheelchair accessible', Unknown: 'Wheelchair access unknown' };
  function venueInfo() {
    var name = val('venue_name').trim();
    var v = byName[name.toLowerCase()];
    var info = form.querySelector('[data-venue-info]');
    var acc = form.querySelector('[data-venue-access]');
    var html = '';
    if (!name) html = '';
    else if (!v) html = '<span class="tag todo">New venue</span> Saving adds "' + esc(name) + '" to Venues with access unknown, and puts it on the Review list.';
    else html = '<b>' + esc(WHEEL[v.wheelchair] || v.wheelchair) + '</b>' + (v.never ? ' · <b>never marked accessible</b>' : '') + (v.notes ? '<br><small>' + esc(v.notes) + '</small>' : '') + (v.address ? '<br><small class="muted">' + esc(v.address) + '</small>' : '');
    if (info) info.innerHTML = html;
    if (acc) {
      acc.innerHTML = v ? '<div class="qlabel">At ' + esc(v.name) + '</div>' + html : '<div class="help">Pick a venue on the Where wave to see what we know about its access.</div>';
      acc.classList.toggle('warnbox', !!v && (v.wheelchair === 'Partial' || v.wheelchair === 'Unknown'));
    }
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---- cost line: built from the choices until someone types their own ----
  var costEl = form.querySelector('[data-cost-line]');
  var costTouched = costEl && costEl.value.trim() !== '';
  var lastBuilt = '';
  if (costEl) costEl.addEventListener('input', function () { costTouched = costEl.value.trim() !== '' && costEl.value !== lastBuilt; });
  function costLine() {
    G.api('/api/costline', { cost_type: val('cost_type'), cost_min: val('cost_min'), cost_max: val('cost_max'), registration: val('registration') }).then(function (r) {
      if (!r.ok) return;
      var p = form.querySelector('[data-preview=cost]');
      if (p) p.textContent = r.en ? 'Built from your choices: ' + r.en + (r.es ? '  ·  Español: ' + r.es : '') : '';
      if (costEl && (!costTouched || costEl.value === lastBuilt)) { costEl.value = r.en; lastBuilt = r.en; costTouched = false; }
    });
  }

  // ---- time as it'll read ----
  function clock(hm) { if (!hm) return ''; var p = hm.split(':'); var h = +p[0], m = p[1]; return (h % 12 === 0 ? 12 : h % 12) + ':' + m + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function timeLine() {
    var s = val('start'), e = val('end'), n = val('time_note').trim();
    var out = s ? clock(s) + (e ? ' - ' + clock(e) : /^(close|late)$/i.test(n) ? ' - ' + n.toLowerCase() : '') + (n && !/^(close|late)$/i.test(n) ? ' (' + n + ')' : '') : n;
    var p = form.querySelector('[data-preview=time]');
    if (p) p.textContent = out ? 'On the slide: @ ' + out : '';
  }

  // ---- live slide preview ----
  var img = form.querySelector('[data-slide-preview]');
  var timer = null, lastUrl = null, seq = 0;
  function preview() {
    if (!img) return;
    clearTimeout(timer);
    timer = setTimeout(function () {
      var body = {};
      ['title', 'subtitle', 'date', 'start', 'end', 'time_note', 'venue_name', 'location_text', 'organizers', 'cost_type', 'cost_min', 'cost_max', 'registration', 'cost_line', 'benefits', 'details', 'wheelchair', 'trans_centered', 'asl', 'masked', 'virtual', 'check_org'].forEach(function (k) { body[k] = val(k); });
      var mine = ++seq;
      fetch('/api/preview.png', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': G.csrf }, body: JSON.stringify(body) })
        .then(function (r) { return r.ok ? r.blob() : null; })
        .then(function (b) {
          if (!b || mine !== seq) return;
          if (lastUrl) URL.revokeObjectURL(lastUrl);
          lastUrl = URL.createObjectURL(b);
          img.src = lastUrl;
        });
    }, 450);
  }

  form.addEventListener('input', function (e) {
    var n = e.target.name;
    if (n === 'venue_name') venueInfo();
    if (n === 'start' || n === 'end' || n === 'time_note') timeLine();
    if (n === 'cost_min' || n === 'cost_max') costLine();
    preview();
  });
  form.addEventListener('change', function (e) {
    var n = e.target.name;
    if (n === 'cost_type' || n === 'registration') costLine();
    if (n === 'venue_name') venueInfo();
    preview();
  });
  venueInfo(); timeLine(); preview();
  if (!costTouched) costLine();
})();

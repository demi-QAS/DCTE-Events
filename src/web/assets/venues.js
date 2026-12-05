// Venues: an edit-in-place list with filters, address suggestions, and a map colored by wheelchair access.
(function () {
  'use strict';
  var data = G.data('venues-data') || [];
  var el = document.getElementById('table');
  var table = null;
  var link = function (url, text) { if (!url) return ''; var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text; a.addEventListener('click', function (e) { e.stopPropagation(); }); return a; };
  if (el && window.Tabulator) {
    table = new Tabulator(el, {
      layout: 'fitColumns', height: '68vh', index: 'id', data: data, placeholder: 'No venues match.',
      columns: [
        { title: 'Name', field: 'name', minWidth: 200, formatter: function (cell) { var a = document.createElement('a'); a.href = '/venues/' + cell.getRow().getData().id; a.textContent = cell.getValue(); a.addEventListener('click', function (e) { e.stopPropagation(); }); return a; } },
        { title: 'Address', field: 'address', minWidth: 200, editor: 'input', formatter: function (cell) { return cell.getValue() || '<span class="tag todo">missing</span>'; } },
        { title: '♿ Wheelchair', field: 'wheelchair', width: 120, editor: 'list', editorParams: { values: ['Yes', 'Partial', 'No', 'Unknown'] }, formatter: function (cell) { var v = cell.getValue(); return '<span class="status w-' + v.toLowerCase() + '">' + v + '</span>'; } },
        { title: 'Never ♿', field: 'never_accessible', width: 90, hozAlign: 'center', formatter: 'tickCross', editor: true },
        { title: 'Access notes', field: 'access_notes', minWidth: 200, editor: 'input' },
        { title: 'Last checked', field: 'access_checked', width: 120, editor: 'date', formatter: function (cell) { var d = cell.getRow().getData(); return (cell.getValue() || '—') + (d.stale ? ' <span class="tag todo">re-check</span>' : ''); } },
        { title: 'Links', field: 'website', width: 130, headerSort: false, formatter: function (cell) {
          var d = cell.getRow().getData(), span = document.createElement('span');
          if (d.website) span.appendChild(link(d.website, 'Website'));
          if (d.website && d.instagram) span.appendChild(document.createTextNode(' · '));
          if (d.instagram) span.appendChild(link(d.instagram, 'IG'));
          return span;
        } },
        { title: 'Events', field: 'uses', width: 80, hozAlign: 'right' },
      ],
    });
    table.on('cellEdited', function (cell) {
      var body = {}; var v = cell.getValue();
      body[cell.getField()] = cell.getField() === 'never_accessible' ? (v ? 1 : 0) : v;
      G.api('/api/venues/' + encodeURIComponent(cell.getRow().getData().id), body).then(function (r) {
        if (!r.ok) { G.toast(r.error || "That didn't save.", true); cell.restoreOldValue(); return; }
        G.toast('Saved');
      });
    });
    var q = document.getElementById('vq'), noaddr = document.getElementById('noaddr'), unk = document.getElementById('unknownacc');
    var filter = function () {
      var s = q.value.trim().toLowerCase();
      table.setFilter(function (d) {
        if (noaddr.checked && d.address) return false;
        if (unk.checked && d.wheelchair !== 'Unknown') return false;
        return !s || [d.name, d.address, d.access_notes, d.notes].join(' ').toLowerCase().indexOf(s) >= 0;
      });
    };
    [q, noaddr, unk].forEach(function (x) { x.addEventListener('input', filter); x.addEventListener('change', filter); });
  }

  // ---- bulk address suggestions ----
  var dlg = document.getElementById('suggestdlg');
  var sugBtn = document.getElementById('suggest');
  if (dlg && sugBtn) {
    var rowsEl = dlg.querySelector('[data-sugrows]'), status = dlg.querySelector('[data-sugstatus]');
    var found = [];
    sugBtn.addEventListener('click', function () {
      rowsEl.innerHTML = ''; found = [];
      status.textContent = 'Asking OpenStreetMap, about a second per venue (up to 30 seconds)…';
      dlg.showModal();
      G.api('/api/venues/suggest', {}).then(function (r) {
        if (!r.ok) { status.textContent = r.error || 'That lookup failed.'; return; }
        found = r.rows;
        status.textContent = r.rows.filter(function (x) { return x.candidate; }).length + ' of ' + r.rows.length + ' have a suggestion.';
        r.rows.forEach(function (x, i) {
          var tr = document.createElement('tr');
          var cb = x.candidate ? '<input type="checkbox" data-i="' + i + '" aria-label="Use this address for ' + x.name.replace(/"/g, '') + '">' : '—';
          tr.innerHTML = '<td>' + cb + '</td><td></td><td></td><td></td>';
          tr.children[1].textContent = x.name + ' (' + x.uses + ')';
          tr.children[2].textContent = x.candidate ? x.candidate.address : 'Nothing found';
          tr.children[3].appendChild(link(x.maps, 'Google Maps ↗'));
          rowsEl.appendChild(tr);
        });
      });
    });
    document.getElementById('sugclose').addEventListener('click', function () { dlg.close(); });
    document.getElementById('sugsave').addEventListener('click', function () {
      var ticks = rowsEl.querySelectorAll('input[type=checkbox]:checked');
      if (!ticks.length) { G.toast('Check the box next to the right addresses first.', true); return; }
      var jobs = Array.prototype.map.call(ticks, function (t) {
        var x = found[+t.getAttribute('data-i')];
        return G.api('/api/venues/' + encodeURIComponent(x.id), { address: x.candidate.address, lat: x.candidate.lat, lng: x.candidate.lng });
      });
      Promise.all(jobs).then(function (rs) {
        var bad = rs.filter(function (r) { return !r.ok; }).length;
        G.toast((rs.length - bad) + ' saved' + (bad ? ', ' + bad + ' failed' : '') + '.', !!bad);
        setTimeout(function () { location.reload(); }, 900);
      });
    });
  }

  // ---- map ----
  var map = null;
  var COLORS = { Yes: '#0b6b3a', Partial: '#b85c00', No: '#a3001b', Unknown: '#4a3f47' };
  document.addEventListener('guide:tab', function (e) {
    if (e.detail !== 'map') return;
    if (map) { map.invalidateSize(); return; }
    if (!window.L) return;
    map = L.map('map', { scrollWheelZoom: false }).setView([38.9072, -77.0369], 12);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    }).addTo(map);
    var pts = [];
    data.forEach(function (v) {
      if (v.lat == null || v.lng == null) return;
      pts.push([v.lat, v.lng]);
      var m = L.circleMarker([v.lat, v.lng], { radius: 9 + Math.min(10, Math.sqrt(v.uses || 0)), color: '#171323', weight: 2, fillColor: COLORS[v.wheelchair] || COLORS.Unknown, fillOpacity: 0.85 }).addTo(map);
      var div = document.createElement('div');
      var a = document.createElement('a'); a.href = '/venues/' + v.id; a.textContent = v.name; a.style.fontWeight = '700';
      div.appendChild(a);
      var p = document.createElement('div'); p.textContent = 'Wheelchair: ' + v.wheelchair + (v.never_accessible ? ' (never marked)' : '') + (v.access_notes ? ' · ' + v.access_notes : ''); div.appendChild(p);
      if (v.address) { var ad = document.createElement('div'); ad.className = 'muted'; ad.textContent = v.address; div.appendChild(ad); }
      var links = document.createElement('div');
      if (v.website) links.appendChild(link(v.website, 'Website ↗'));
      if (v.website && v.instagram) links.appendChild(document.createTextNode(' · '));
      if (v.instagram) links.appendChild(link(v.instagram, 'Instagram ↗'));
      div.appendChild(links);
      var u = document.createElement('div'); u.textContent = (v.upcoming || 0) + ' upcoming · ' + (v.uses || 0) + ' events all-time'; div.appendChild(u);
      m.bindPopup(div);
    });
    if (pts.length) map.fitBounds(pts, { padding: [30, 30] });
  });
})();

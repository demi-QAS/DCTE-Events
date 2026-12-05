// Venues: an edit-in-place list and a map. The map draws circles (no image files) colored by wheelchair access.
(function () {
  'use strict';
  var data = G.data('venues-data') || [];
  var el = document.getElementById('table');
  if (el && window.Tabulator) {
    var table = new Tabulator(el, {
      layout: 'fitColumns', height: '70vh', index: 'id', data: data, placeholder: 'No venues yet.',
      columns: [
        { title: 'Name', field: 'name', minWidth: 200, formatter: function (cell) { var a = document.createElement('a'); a.href = '/venues/' + cell.getRow().getData().id; a.textContent = cell.getValue(); a.addEventListener('click', function (e) { e.stopPropagation(); }); return a; } },
        { title: '♿', field: 'wheelchair', width: 110, editor: 'list', editorParams: { values: ['Yes', 'Partial', 'No', 'Unknown'] }, formatter: function (cell) { var v = cell.getValue(); return '<span class="status w-' + v.toLowerCase() + '">' + v + '</span>'; } },
        { title: 'Never ♿', field: 'never_accessible', width: 90, hozAlign: 'center', formatter: 'tickCross', editor: true },
        { title: 'Access notes', field: 'access_notes', minWidth: 220, editor: 'input' },
        { title: 'Last checked', field: 'access_checked', width: 120, editor: 'date', formatter: function (cell) { var d = cell.getRow().getData(); return (cell.getValue() || '—') + (d.stale ? ' <span class="tag todo">re-check</span>' : ''); } },
        { title: 'Address', field: 'address', minWidth: 180, editor: 'input' },
        { title: 'Events', field: 'uses', width: 80, hozAlign: 'right' },
        { title: 'Map', field: 'lat', width: 70, hozAlign: 'center', formatter: function (cell) { return cell.getValue() ? '✓' : ''; } },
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
  }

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
      var u = document.createElement('div'); u.textContent = (v.upcoming || 0) + ' upcoming · ' + (v.uses || 0) + ' events all-time'; div.appendChild(u);
      m.bindPopup(div);
    });
    if (pts.length) map.fitBounds(pts, { padding: [30, 30] });
  });
})();

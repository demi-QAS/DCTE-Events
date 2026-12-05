// Recurring events: the same edit-in-place list.
(function () {
  'use strict';
  var el = document.getElementById('table');
  if (!el || !window.Tabulator) return;
  var table = new Tabulator(el, {
    layout: 'fitColumns', height: '72vh', index: 'id', placeholder: 'No recurring events yet.', groupBy: 'category',
    columns: [
      { title: 'Title', field: 'title', minWidth: 240, editor: 'input', formatter: function (cell) { var a = document.createElement('a'); a.href = '/recurring/' + cell.getRow().getData().id; a.textContent = cell.getValue(); a.addEventListener('click', function (e) { e.stopPropagation(); }); return a; } },
      { title: 'Repeats', field: 'repeats', width: 110, editor: 'list', editorParams: { values: ['Weekly', 'Biweekly', 'Monthly', 'Varies'] } },
      { title: 'Week(s)', field: 'weeks', width: 100, editor: 'input' },
      { title: 'Day', field: 'day', width: 110, editor: 'list', editorParams: { values: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] } },
      { title: 'Start', field: 'start', width: 80, editor: 'input' },
      { title: 'Where', field: 'where', minWidth: 140 },
      { title: 'Hosted by', field: 'organizers', minWidth: 150, editor: 'input' },
      { title: '💗', field: 'trans_centered', width: 60, hozAlign: 'center', formatter: 'tickCross', formatterParams: { crossElement: false }, editor: true, headerTooltip: 'Trans-centered' },
      { title: '★ Always include', field: 'always_include', width: 130, hozAlign: 'center', formatter: 'tickCross', editor: true },
      { title: 'Status', field: 'active', width: 100, editor: 'list', editorParams: { values: ['Active', 'Hiatus', 'Ended'] } },
    ],
  });
  table.on('cellEdited', function (cell) {
    var body = {}; var v = cell.getValue();
    body[cell.getField()] = cell.getField() === 'always_include' || cell.getField() === 'trans_centered' ? (v ? 1 : 0) : v;
    G.api('/api/recurring/' + encodeURIComponent(cell.getRow().getData().id), body).then(function (r) {
      if (!r.ok) { G.toast(r.error || "That didn't save.", true); cell.restoreOldValue(); return; }
      G.toast('Saved');
    });
  });
  G.get('/api/recurring').then(function (r) { table.setData(r.rows || []); });
})();

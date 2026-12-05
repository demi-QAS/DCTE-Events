// The events page: a spreadsheet-style list (Tabulator) you can edit in place, and a calendar (FullCalendar).
(function () {
  'use strict';
  var el = document.getElementById('table');
  if (!el || !window.Tabulator) return;
  var iso = function (d) { return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  var today = new Date();
  var add = function (n) { var d = new Date(today); d.setDate(d.getDate() + n); return iso(d); };
  var thursday = function () { var d = new Date(today); d.setDate(d.getDate() + ((4 - d.getDay() + 7) % 7)); return d; };
  var from = document.getElementById('from'), to = document.getElementById('to'), q = document.getElementById('q'), withrec = document.getElementById('withrec');
  from.value = add(-7); to.value = add(90);

  var STATUSES = ['Found', 'Approved', 'Posted', 'Skipped'];
  var editable = function (cell) { return cell.getRow().getData().kind !== 'recurring'; };
  var table = new Tabulator(el, {
    layout: 'fitColumns', height: '70vh', placeholder: 'No events in this range.', selectableRows: true,
    index: 'id', movableColumns: true,
    columns: [
      { formatter: 'rowSelection', titleFormatter: 'rowSelection', hozAlign: 'center', headerSort: false, width: 44, frozen: true },
      { title: 'Date', field: 'date', width: 112, editor: 'date', editable: editable, sorter: 'string', frozen: true },
      { title: 'Day', field: 'day', width: 60 },
      { title: 'Time', field: 'time', width: 150 },
      { title: 'Title', field: 'title', minWidth: 240, editor: 'input', editable: editable, formatter: function (cell) {
        var d = cell.getRow().getData();
        var a = document.createElement('a');
        a.href = d.kind === 'recurring' ? '/recurring/' + d.id.split('@')[0] : '/events/' + d.id;
        a.textContent = (d.kind === 'recurring' ? '↻ ' : '') + d.title;
        a.addEventListener('click', function (e) { e.stopPropagation(); });
        return a;
      } },
      { title: '💗', field: 'trans_centered', width: 60, hozAlign: 'center', formatter: 'tickCross', formatterParams: { crossElement: false }, editor: true, editable: editable, headerTooltip: 'Trans-centered' },
      { title: 'Access', field: 'icons', width: 90 },
      { title: 'Where', field: 'where', minWidth: 150 },
      { title: 'Hosted by', field: 'organizers', minWidth: 160, editor: 'input', editable: editable },
      { title: 'Cost line', field: 'cost', minWidth: 170, editor: 'input', editable: editable, cellEdited: function (cell) { save(cell.getRow(), 'cost_line', cell.getValue()); } },
      { title: 'Status', field: 'status', width: 110, editor: 'list', editorParams: { values: STATUSES }, editable: editable, formatter: function (cell) { var v = cell.getValue() || ''; return '<span class="status s-' + v.toLowerCase().replace(/\s+/g, '-') + '">' + v + '</span>'; } },
      { title: 'Verified', field: 'verified', width: 92, hozAlign: 'center', formatter: 'tickCross', editor: true, editable: editable },
      { title: 'Source', field: 'source', width: 130, visible: window.innerWidth > 1300 },
    ],
  });

  function save(row, field, value) {
    var d = row.getData();
    if (d.kind === 'recurring') return;
    var body = {}; body[field] = field === 'verified' || field === 'trans_centered' ? (value ? 1 : 0) : value;
    G.api('/api/events/' + encodeURIComponent(d.id), body).then(function (r) {
      if (!r.ok) { G.toast(r.error || "That didn't save.", true); table.replaceData(); return; }
      row.update(r.row);
      if (r.changed && r.changed.length) G.toast('Saved');
    });
  }
  table.on('cellEdited', function (cell) {
    var f = cell.getField();
    if (f === 'cost') return;
    save(cell.getRow(), f, cell.getValue());
  });

  function load() {
    var url = '/api/events?from=' + encodeURIComponent(from.value || '') + '&to=' + encodeURIComponent(to.value || '') + (withrec.checked ? '&recurring=1' : '');
    G.get(url).then(function (r) { table.setData(r.rows || []); filter(); });
  }
  function filter() {
    var s = q.value.trim().toLowerCase();
    if (!s) { table.clearFilter(); return; }
    table.setFilter(function (d) { return [d.title, d.where, d.organizers, d.cost, d.source].join(' ').toLowerCase().indexOf(s) >= 0; });
  }
  [from, to, withrec].forEach(function (x) { x.addEventListener('change', load); });
  q.addEventListener('input', filter);
  document.querySelectorAll('[data-range]').forEach(function (b) {
    b.addEventListener('click', function () {
      var r = b.getAttribute('data-range');
      if (r === 'week') { var t = thursday(); from.value = iso(t); var e = new Date(t); e.setDate(e.getDate() + 6); to.value = iso(e); }
      if (r === 'next') { from.value = add(0); to.value = add(90); }
      if (r === 'past') { from.value = add(-90); to.value = add(0); }
      if (r === 'all') { from.value = ''; to.value = ''; }
      load();
    });
  });

  // ---- selection, CSV, share ----
  var count = document.getElementById('selcount'), shareBtn = document.getElementById('share');
  table.on('rowSelectionChanged', function (data) { count.textContent = data.length + ' selected'; shareBtn.disabled = !data.length; });
  document.getElementById('dlcsv').addEventListener('click', function () { table.download('csv', 'dc-trans-guide-events.csv', { bom: true }); });
  var dlg = document.getElementById('sharedlg');
  shareBtn.addEventListener('click', function () { document.getElementById('shareout').hidden = true; dlg.showModal(); });
  document.getElementById('makeshare').addEventListener('click', function () {
    var keys = table.getSelectedData().map(function (d) { return d.id; });
    G.api('/api/shares', { title: document.getElementById('sharetitle').value, keys: keys }).then(function (r) {
      if (!r.ok) { G.toast(r.error, true); return; }
      document.getElementById('shareurl').value = r.url;
      document.getElementById('sheetsformula').value = '=IMPORTDATA("' + r.csv + '")';
      document.getElementById('shareout').hidden = false;
    });
  });

  load();

  // ---- calendar ----
  var cal = null;
  document.addEventListener('guide:tab', function (e) {
    if (e.detail !== 'calendar' || cal || !window.FullCalendar) { if (cal) cal.updateSize(); return; }
    cal = new FullCalendar.Calendar(document.getElementById('calendar'), {
      initialView: window.innerWidth < 700 ? 'listWeek' : 'dayGridMonth',
      headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,listWeek' },
      firstDay: 4, height: 'auto', dayMaxEvents: 5, nowIndicator: true, buttonIcons: false, buttonText: { prev: '← Back', next: 'Next →', today: 'Today', month: 'Month', week: 'Week', list: 'List' },
      events: '/api/calendar',
      eventTimeFormat: { hour: 'numeric', minute: '2-digit', meridiem: 'short' },
      dateClick: function (info) { location.href = '/events/new?quick=1&date=' + info.dateStr.slice(0, 10); },
    });
    cal.render();
  });
})();

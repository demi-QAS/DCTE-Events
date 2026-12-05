// Sources: tick a place once it's been checked for this roundup week. Plain checkboxes, so it works by keyboard and screen reader.
(function () {
  'use strict';
  var table = document.getElementById('sourcetable');
  if (!table) return;
  var week = table.getAttribute('data-week');
  var bar = document.querySelector('.meterbar');
  var total = table.querySelectorAll('tr[data-row]').length;
  table.addEventListener('change', function (e) {
    var cb = e.target.closest('[data-source]');
    if (!cb) return;
    var tr = cb.closest('tr');
    G.api('/api/sources/' + encodeURIComponent(cb.getAttribute('data-source')) + '/check', { week: week, on: cb.checked }).then(function (r) {
      if (!r.ok) { G.toast(r.error || "That didn't save.", true); cb.checked = !cb.checked; return; }
      tr.setAttribute('data-checked', cb.checked ? '1' : '');
      tr.querySelector('[data-by]').textContent = cb.checked ? r.by : '';
      bar.setAttribute('aria-valuenow', r.done);
      bar.querySelector('span').textContent = r.done + ' of ' + total + ' checked';
      bar.querySelector('i').style.width = Math.round((r.done / total) * 100) + '%';
    });
  });
  var q = document.getElementById('sq'), un = document.getElementById('unchecked'), due = document.getElementById('due');
  var day = (due.getAttribute('data-today') || '').toLowerCase().slice(0, 3);
  function filter() {
    var s = q.value.trim().toLowerCase();
    table.querySelectorAll('tr[data-row]').forEach(function (tr) {
      tr.hidden = (un.checked && tr.getAttribute('data-checked')) || (due.checked && tr.getAttribute('data-day') !== day) || (s && tr.getAttribute('data-search').indexOf(s) < 0);
    });
  }
  [q, un, due].forEach(function (x) { x.addEventListener('input', filter); x.addEventListener('change', filter); });
})();

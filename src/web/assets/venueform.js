// One venue: look up its address on OpenStreetMap and drop the one you pick into the form.
(function () {
  'use strict';
  var box = document.getElementById('finder');
  if (!box) return;
  var btn = document.getElementById('findaddr'), list = box.querySelector('[data-candidates]');
  btn.addEventListener('click', function () {
    btn.disabled = true; list.innerHTML = '<li>Looking…</li>';
    G.api('/api/venues/' + encodeURIComponent(box.getAttribute('data-venue')) + '/lookup', {}).then(function (r) {
      btn.disabled = false; list.innerHTML = '';
      if (!r.ok) { list.innerHTML = '<li class="alert">' + (r.error || 'That lookup failed.') + '</li>'; return; }
      if (!r.candidates.length) { list.innerHTML = '<li>Nothing found. Try Google Maps, then type the address in.</li>'; return; }
      r.candidates.forEach(function (cnd) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'btn small ghost'; b.textContent = 'Use this';
        b.setAttribute('aria-label', 'Use ' + cnd.address);
        b.addEventListener('click', function () {
          document.getElementById('v-address').value = cnd.address;
          document.getElementById('v-lat').value = cnd.lat.toFixed(6);
          document.getElementById('v-lng').value = cnd.lng.toFixed(6);
          G.toast('Filled in. Press "Save venue" to keep it.');
          document.getElementById('v-address').focus();
        });
        var t = document.createElement('div');
        t.innerHTML = '<b></b><br><small class="muted"></small>';
        t.querySelector('b').textContent = cnd.address;
        t.querySelector('small').textContent = cnd.label;
        li.className = 'cand'; li.appendChild(t); li.appendChild(b);
        list.appendChild(li);
      });
    });
  });
})();

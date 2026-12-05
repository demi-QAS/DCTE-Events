// Review: tick items off as they're fixed.
(function () {
  'use strict';
  document.addEventListener('change', function (e) {
    var b = e.target.closest('[data-review]');
    if (!b) return;
    G.api('/api/review/' + b.getAttribute('data-review'), { resolved: b.checked }).then(function (r) {
      if (!r.ok) { G.toast("That didn't save.", true); b.checked = !b.checked; return; }
      b.closest('li').classList.toggle('done', b.checked);
      var badge = document.querySelector('.anav .count');
      if (badge) badge.textContent = r.open;
    });
  });
})();

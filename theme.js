(function () {
  var KEY = 'nova-ui-theme';
  var THEMES = ['light', 'dark', 'system', 'blue', 'green', 'high-contrast'];
  var CLASSES = ['dark', 'blue', 'green', 'high-contrast'];
  // По умолчанию — тёмная (решение владельца прототипа). ?theme=<тема> в ссылке задаёт тему и запоминает её.
  function stored() {
    try {
      var p = new URLSearchParams(location.search).get('theme');
      if (THEMES.indexOf(p) >= 0) { localStorage.setItem(KEY, p); return p; }
      var t = localStorage.getItem(KEY); return THEMES.indexOf(t) >= 0 ? t : 'dark';
    } catch (e) { return 'dark'; }
  }
  function systemDark() { try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; } }
  function apply(theme) {
    var resolved = theme === 'system' ? (systemDark() ? 'dark' : 'light') : theme;
    var cl = document.documentElement.classList;
    CLASSES.forEach(function (c) { cl.remove(c); });
    if (resolved !== 'light') { cl.add('dark'); if (resolved !== 'dark') cl.add(resolved); }
    document.documentElement.style.colorScheme = resolved === 'light' ? 'light' : 'dark';
  }
  var current = stored();
  apply(current);
  try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (current === 'system') apply('system'); }); } catch (e) {}
  window.NOVA_THEME = {
    // Подписи — как в theme-toggle.tsx Nova
    options: [['light', 'Светлая'], ['dark', 'Тёмная'], ['system', 'Системная'], ['blue', 'Синяя'], ['green', 'Зелёная'], ['high-contrast', 'Контраст']],
    get: function () { return current; },
    set: function (t) { current = t; try { localStorage.setItem(KEY, t); } catch (e) {} apply(t); },
  };
})();

/* Общий код прототипа: роль, состояние обращений, видимость, шапка. */
(function () {
  const D = window.DEMO;
  const KEY = 'rsgdemo.v1';

  // ── Хранилище (localStorage может быть недоступен — работаем в памяти) ──
  let mem = null;
  function load() {
    if (mem) return mem;
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    mem = s || { userId: 'mk1', appeals: JSON.parse(JSON.stringify(D.SEED_APPEALS)), showSrc: false };
    return mem;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* без хранилища */ } }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} mem = null; location.reload(); }

  // ?as=<userId> в ссылке переключает роль (для сценария)
  const qs = new URLSearchParams(location.search);
  if (qs.get('as')) { load().userId = qs.get('as'); save(); }

  const user = () => D.USERS.find((u) => u.id === load().userId) || D.USERS[0];
  const userById = (id) => D.USERS.find((u) => u.id === id);
  const cat = (id) => D.CATEGORIES.find((c) => c.id === id);
  const quote = (id) => D.QUOTES.find((q) => q.id === id);
  const responsibleRsg = (catId) => D.USERS.find((u) => u.role === 'estimator_lead' && u.responsibleFor.includes(catId));

  // ── Обращения ──
  const APPEAL_STATUS = {
    waiting: { label: 'Ждёт РСГ', color: 'amber' },
    taken: { label: 'У РСГ в работе', color: 'blue' },
    proposed: { label: 'РСГ предложил замену', color: 'violet' },
    picked: { label: 'Подобрал РСГ', color: 'green' },
    returned: { label: 'Возвращено МК', color: 'amber' },
    handed: { label: 'Передано сметчику', color: 'gray' },
    refused: { label: 'Не предложим', color: 'red' },
    withdrawn: { label: 'Отозвано МК', color: 'gray' },
    accepted: { label: 'Замена принята', color: 'green' },
  };
  const OPEN_STATUSES = ['waiting', 'taken', 'proposed'];
  const NEED = {
    pick: 'Подобрать товар',
    check: 'Проверить вариант ИИвана',
    analog: 'Найти замену / аналог',
    decide: 'Решить, предлагаем ли вообще',
  };
  const appeal = (itemId) => load().appeals[itemId] || null;
  function setAppeal(itemId, a) { load().appeals[itemId] = a; save(); }
  function addHistory(a, text) { a.history = a.history || []; a.history.push({ at: Date.now(), text }); }

  // Позиция считается подобранной, если её подобрал ИИ/сметчик, РСГ, или МК принял замену
  function lineState(l) {
    const a = appeal(l.id);
    if (l.matched) return { matched: true, by: l.matched.by, product: l.matched };
    if (a && (a.status === 'picked' || a.status === 'accepted')) return { matched: true, by: 'rsg', product: a.answer.product, appeal: a };
    if (a && a.status === 'handed') return { matched: false, handed: true, appeal: a };
    if (a && a.status === 'refused') return { matched: false, refused: true, appeal: a };
    return { matched: false, appeal: a };
  }
  const unmatchedLines = (q) => q.lines.filter((l) => { const s = lineState(l); return !s.matched && !s.refused; });

  // ── Видимость (зона видимости по роли) ──
  // МК — свои счета; РОП — счета МК своего отдела; РСГ — все или «мои категории»; РСО — все.
  function visibleQuotes(u, scope) {
    let qs = D.QUOTES.filter((q) => unmatchedLines(q).length > 0);
    if (u.role === 'communicator') return qs.filter((q) => q.mkId === u.id);
    if (u.role === 'sales_head') return qs.filter((q) => userById(q.mkId).dept === u.dept);
    if (u.role === 'estimator_lead' && scope === 'mine') return qs.filter((q) => unmatchedLines(q).some((l) => u.responsibleFor.includes(l.categoryId)));
    return qs;
  }
  const canAppeal = (u, q) => u.role === 'communicator' && q.mkId === u.id;
  const canAct = (u) => u.role === 'estimator_lead' || u.role === 'estimator_head';

  // ── Форматирование ──
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(n) + ' ₽';
  function age(hours) {
    if (hours == null) return '—';
    if (hours < 1) return 'только что';
    if (hours < 24) return `${Math.round(hours)} ч`;
    const d = Math.floor(hours / 24); const h = Math.round(hours % 24);
    return h ? `${d} дн ${h} ч` : `${d} дн`;
  }
  const ago = (h) => (h < 1 ? 'только что' : `${age(h)} назад`);
  const hoursSince = (a) => (a.at ? (Date.now() - a.at) / 3600000 : a.createdHoursAgo);
  const badge = (text, color, title) => `<span class="badge b-${color || 'gray'}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`;
  const reasonBadge = (code) => { const r = D.REASONS[code]; const g = D.REASON_GROUPS[r.group]; return badge(g.label, g.color, `${g.hint}. Код: ${code} — ${r.label}`); };
  const vipBadge = (q) => (q.vip ? '<span class="badge b-amber" title="VIP-клиент (contractors.is_vip_client)" style="font-weight:700">VIP</span>' : '');
  const appealBadge = (a) => (a ? badge(APPEAL_STATUS[a.status].label, APPEAL_STATUS[a.status].color) : '');
  function quoteAmount(q) { return q.lines.reduce((s, l) => { const st = lineState(l); return s + (st.matched ? st.product.price * l.qty : 0); }, 0); }
  function readiness(q) { const done = q.lines.filter((l) => { const s = lineState(l); return s.matched || s.refused; }).length; return Math.round((done / q.lines.length) * 100); }

  function toast(text) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
  }

  // ── Шапка ──
  function renderTopbar(active) {
    const u = user();
    const opts = Object.keys(D.ROLES).map((r) => `<optgroup label="${esc(D.ROLES[r])}">${D.USERS.filter((x) => x.role === r).map((x) => `<option value="${x.id}" ${x.id === u.id ? 'selected' : ''}>${esc(x.name)}${x.dept ? ' · ' + esc(D.DEPTS[x.dept]) : ''}</option>`).join('')}</optgroup>`).join('');
    const el = document.createElement('header');
    el.className = 'topbar';
    el.innerHTML = `
      <span class="brand">Nova ERP<small>прототип · обращения к РСГ</small></span>
      <nav class="topnav">
        <a href="index.html" class="${active === 'index' ? 'active' : ''}">Сценарий</a>
        <a href="registry.html" class="${active === 'registry' ? 'active' : ''}">Неподобранные позиции</a>
        <a href="rsg.html" class="${active === 'rsg' ? 'active' : ''}">Обращения к РСГ</a>
      </nav>
      <span class="spacer"></span>
      <div class="rolebox">
        <label for="roleSel">Смотрю как</label>
        <select id="roleSel" class="select">${opts}</select>
        <label class="check small"><input type="checkbox" id="srcToggle" ${load().showSrc ? 'checked' : ''}> поля: схема / новое</label>
        <button class="btn sm" id="resetBtn" title="Вернуть демо-данные к началу">Сбросить демо</button>
      </div>`;
    document.body.prepend(el);
    if (load().showSrc) document.body.classList.add('show-src');
    el.querySelector('#roleSel').onchange = (e) => { load().userId = e.target.value; save(); const p = new URLSearchParams(location.search); p.delete('as'); location.search = p.toString(); };
    el.querySelector('#srcToggle').onchange = (e) => { load().showSrc = e.target.checked; save(); document.body.classList.toggle('show-src', e.target.checked); };
    el.querySelector('#resetBtn').onclick = () => { if (confirm('Сбросить все обращения и роль к началу демо?')) reset(); };
  }

  window.APP = { D, load, save, user, userById, cat, quote, responsibleRsg, APPEAL_STATUS, OPEN_STATUSES, NEED, appeal, setAppeal, addHistory, lineState, unmatchedLines, visibleQuotes, canAppeal, canAct, esc, money, age, ago, hoursSince, badge, reasonBadge, vipBadge, appealBadge, quoteAmount, readiness, toast, renderTopbar };
})();

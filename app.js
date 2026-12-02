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
    resent: { label: 'Уточнено, отправлено ИИвану', color: 'blue' },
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

  // ── Уточнить запрос и переотправить ИИвану (может МК своего счёта и любой РСГ/РСО) ──
  const RESEND_MS = 2500; // в демо ИИван «думает» 2,5 секунды
  function rankCatalog(catId, query) {
    const words = String(query).toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    const pool = D.CATALOG.filter((p) => p.categoryId === catId);
    const score = (p) => words.filter((w) => `${p.name} ${p.sku}`.toLowerCase().includes(w)).length;
    return pool.map((p) => ({ p, s: score(p) })).sort((x, y) => y.s - x.s).map((x) => x.p);
  }
  const resend = (itemId) => (load().resends || {})[itemId] || null;
  function settleResends() {
    const s = load(); let changed = false;
    Object.values(s.resends || {}).forEach((r) => {
      if (r.status === 'running' && Date.now() - r.at >= RESEND_MS) {
        const l = D.QUOTES.flatMap((q) => q.lines).find((x) => x.id === r.itemId);
        r.status = 'matched'; r.product = rankCatalog(l.categoryId, r.text)[0]; r.doneAt = Date.now(); changed = true;
      }
    });
    if (changed) save();
    return changed;
  }
  function startResend(l, by, fields) {
    const s = load(); s.resends = s.resends || {};
    s.resends[l.id] = { itemId: l.id, status: 'running', at: Date.now(), by: by.id, byRole: by.role, ...fields };
    // Открытое обращение к РСГ закрывается: позиция снова у ИИвана
    const a = appeal(l.id);
    if (a && ['waiting', 'taken', 'returned'].includes(a.status)) {
      a.status = 'resent'; if (by.role !== 'communicator') a.rsgId = by.id;
      addHistory(a, `${by.name} уточнил запрос и отправил ИИвану`);
    }
    save();
  }

  // Позиция считается подобранной, если её подобрал ИИ/сметчик, РСГ, ИИван после уточнения, или МК принял замену
  function lineState(l) {
    settleResends();
    const a = appeal(l.id);
    if (l.matched && l.supplierOut) {
      // Замена от РСГ поставлена в счёт — позиция решена
      if (a && (a.status === 'picked' || a.status === 'accepted')) return { matched: true, by: 'rsg', product: a.answer.product, appeal: a, replacedFrom: l.matched };
      if (a && a.status === 'refused') return { matched: false, refused: true, appeal: a, supplierOut: true };
      return { matched: true, by: l.matched.by, product: l.matched, supplierOut: true, appeal: a };
    }
    if (l.matched) return { matched: true, by: l.matched.by, product: l.matched };
    const r = resend(l.id);
    if (r && r.status === 'matched') return { matched: true, by: 'ai_resend', product: r.product, resend: r, appeal: a };
    if (r && r.status === 'running') return { matched: false, resending: true, resend: r, appeal: a };
    if (a && (a.status === 'picked' || a.status === 'accepted')) return { matched: true, by: 'rsg', product: a.answer.product, appeal: a };
    if (a && a.status === 'handed') return { matched: false, handed: true, appeal: a };
    if (a && a.status === 'refused') return { matched: false, refused: true, appeal: a };
    return { matched: false, appeal: a };
  }
  const unmatchedLines = (q) => q.lines.filter((l) => { const s = lineState(l); return !s.matched && !s.refused; });
  // Позиции, требующие решения: не подобранные ИИваном + «нет у поставщика» в оплаченных счетах
  const issueLines = (q) => q.lines.filter((l) => { const s = lineState(l); return (!s.matched && !s.refused) || s.supplierOut; });

  // ── Видимость (зона видимости по роли) ──
  // МК — свои счета; РОП — счета МК своего отдела; РСГ — все или «мои категории»; РСО — все.
  function visibleQuotes(u, scope) {
    let qs = D.QUOTES.filter((q) => issueLines(q).length > 0);
    if (u.role === 'communicator') return qs.filter((q) => q.mkId === u.id);
    if (u.role === 'sales_head') return qs.filter((q) => userById(q.mkId).dept === u.dept);
    if (u.role === 'estimator_lead' && scope === 'mine') return qs.filter((q) => issueLines(q).some((l) => u.responsibleFor.includes(l.categoryId)));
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
  // У какого РСГ позиция в работе: taken / proposed (ждёт МК) — РСГ известен; waiting — никто не взял
  const IN_WORK = ['taken', 'proposed'];
  const inWorkRsg = (a) => (a && IN_WORK.includes(a.status) && a.rsgId ? userById(a.rsgId) : null);
  function workBadge(a) {
    const r = inWorkRsg(a);
    if (r) return `<span class="badge b-blue" style="font-weight:600" data-src="новое: rsg_taken_by">В работе у РСГ — ${esc(r.name)}</span>`;
    if (a && a.status === 'waiting') return '<span class="badge b-amber">Ждёт РСГ — никто не взял</span>';
    return '';
  }
  const appealBadge = (a) => (a ? badge(APPEAL_STATUS[a.status].label, APPEAL_STATUS[a.status].color) : '');
  function quoteAmount(q) { return q.lines.reduce((s, l) => { const st = lineState(l); return s + (st.matched ? st.product.price * l.qty : 0); }, 0); }
  function readiness(q) { const done = q.lines.filter((l) => { const s = lineState(l); return s.matched || s.refused; }).length; return Math.round((done / q.lines.length) * 100); }

  // ── Фильтр по датам: выбор даты + диапазон «с — по» + быстрые периоды ──
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = (hours) => new Date(Date.now() - hours * 3600000);
  const fmtDate = (hours) => { if (hours == null) return '—'; const d = dateOf(hours); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtDay = (hours) => { const d = dateOf(hours); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
  const PRESETS = [['today', 'Сегодня', 0], ['7', '7 дней', 6], ['30', '30 дней', 29], ['all', 'Всё', null]];
  function inRange(f, hours) {
    if (!f || (!f.from && !f.to)) return true;
    if (hours == null) return false;
    const t = Date.now() - hours * 3600000;
    if (f.from && t < new Date(f.from + 'T00:00:00').getTime()) return false;
    if (f.to && t > new Date(f.to + 'T23:59:59.999').getTime()) return false;
    return true;
  }
  // fields: [[key, label]]; хранит { field, from, to } в состоянии под ключом key
  function dateFilter(container, key, fields, onChange) {
    const s = load(); s.dates = s.dates || {};
    const f = s.dates[key] = s.dates[key] || { field: fields[0][0], from: '', to: '' };
    if (!fields.some(([k]) => k === f.field)) f.field = fields[0][0];
    container.innerHTML = `
      <div class="datef" data-src="новое: фильтр по датам">
        <span class="small muted">Период по</span>
        <select class="select" data-k="field">${fields.map(([k, t]) => `<option value="${k}" ${k === f.field ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        <span class="small muted">с</span><input type="date" class="input" data-k="from" value="${f.from}">
        <span class="small muted">по</span><input type="date" class="input" data-k="to" value="${f.to}">
        <div class="seg">${PRESETS.map(([k, t]) => `<button type="button" data-p="${k}">${t}</button>`).join('')}</div>
      </div>`;
    const sync = () => {
      container.querySelector('[data-k="from"]').value = f.from; container.querySelector('[data-k="to"]').value = f.to;
      const today = isoDay(new Date());
      container.querySelectorAll('[data-p]').forEach((b) => {
        const p = PRESETS.find((x) => x[0] === b.dataset.p);
        const on = p[2] == null ? !f.from && !f.to : f.to === today && f.from === isoDay(new Date(Date.now() - p[2] * 86400000));
        b.classList.toggle('on', on);
      });
      // «по» не раньше «с»
      container.querySelector('[data-k="to"]').min = f.from || '';
      container.querySelector('[data-k="from"]').max = f.to || '';
    };
    container.querySelector('[data-k="field"]').onchange = (e) => { f.field = e.target.value; save(); onChange(); };
    ['from', 'to'].forEach((k) => container.querySelector(`[data-k="${k}"]`).onchange = (e) => {
      f[k] = e.target.value;
      if (f.from && f.to && f.from > f.to) { if (k === 'from') f.to = f.from; else f.from = f.to; }
      save(); sync(); onChange();
    });
    container.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => {
      const p = PRESETS.find((x) => x[0] === b.dataset.p);
      if (p[2] == null) { f.from = ''; f.to = ''; } else { f.to = isoDay(new Date()); f.from = isoDay(new Date(Date.now() - p[2] * 86400000)); }
      save(); sync(); onChange();
    });
    sync();
    return () => s.dates[key];
  }

  // «Заявка-основание счёта» (в Nova — QuoteSourceRequestPanel + CustomerRequestBody + CustomerRequestAttachmentViewer)
  const CHANNEL = { mail: 'Почта', manual: 'Вручную', call: 'Звонок', chat: 'Чат' };
  function requestBlock(q, l, opts = {}) {
    const r = q.request; if (!r) return '';
    // Подсветить строку позиции и абзацы «По п.N»
    let html = esc(r.body);
    if (l) {
      const marks = [esc(l.raw), `По п.${l.n}:`];
      marks.forEach((m) => { if (m && html.includes(m)) html = html.split(m).join(`<mark>${m}</mark>`); });
    }
    const att = r.attachments.length ? r.attachments.map((a) => `<span class="badge b-gray" title="В Nova открывается в CustomerRequestAttachmentViewer">📎 ${esc(a)}</span>`).join(' ') : '<span class="muted">Вложений нет.</span>';
    return `<div class="req ${opts.compact ? 'compact' : ''}" data-src="схема: sales_customer_requests (QuoteSourceRequestPanel)">
      <div class="req-h"><b>Заявка-основание счёта</b> ${badge(CHANNEL[r.channel], 'gray')}${r.byCommunicator ? ' <span class="small muted">Внёс коммуникатор</span>' : ''}</div>
      <div class="kv small" style="margin:6px 0">
        <div class="k">От</div><div>${esc(r.from)}</div>
        <div class="k">Получено</div><div>${esc(fmtDate(r.receivedHoursAgo))}</div>
        ${r.subject ? `<div class="k">Тема</div><div>${esc(r.subject)}</div>` : ''}
      </div>
      <details ${opts.open ? 'open' : ''}><summary class="small">${opts.open ? 'Текст письма' : 'Показать текст письма'}</summary><div class="req-body">${html}</div></details>
      <div class="small" style="margin-top:6px;display:flex;gap:4px;flex-wrap:wrap;align-items:center">${att}</div>
    </div>`;
  }

  // Позиция уже запрошена у поставщика или стоит в очереди на подбор — МК не может обратиться к РСГ / переотправить
  function lineFlow(l) {
    if (l.flow === 'supplier') return { blocked: true, label: 'Запрошено у поставщика', color: 'blue', src: 'схема: sent_to_supplier_at без supplier_responded_at',
      hint: `Запрос поставщику ушёл ${fmtDate(l.flowHours)}, ждём ответа. Обратиться к РСГ можно после ответа поставщика или когда истечёт срок ожидания.` };
    if (l.flow === 'queue') return { blocked: true, label: 'В очереди на подбор', color: 'gray', src: 'схема: status pending/assigned (очередь сметчиков)',
      hint: `Позиция в очереди сметчиков с ${fmtDate(l.flowHours)} — её подбирают. Обратиться к РСГ можно, если её вернут вам.` };
    return { blocked: false };
  }
  const flowBadge = (l) => { const f = lineFlow(l); return f.blocked ? `<span class="badge b-${f.color}" data-src="${f.src}" title="${esc(f.hint)}">${f.label} · с ${fmtDate(l.flowHours)}</span>` : ''; };
  const flowNote = (l) => { const f = lineFlow(l); return f.blocked ? `<div class="note amber small" style="margin-bottom:8px"><b>${f.label}.</b> ${esc(f.hint)} Если решаете сейчас — запрос поставщику или подбор сметчика будут отменены.</div>` : ''; };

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
        <label for="themeSel">Тема</label>
        <select id="themeSel" class="select" data-src="как в Nova: theme-toggle">${(window.NOVA_THEME ? window.NOVA_THEME.options : []).map(([k, t]) => `<option value="${k}" ${window.NOVA_THEME && window.NOVA_THEME.get() === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <label class="check small"><input type="checkbox" id="srcToggle" ${load().showSrc ? 'checked' : ''}> поля: схема / новое</label>
        <button class="btn sm" id="resetBtn" title="Вернуть демо-данные к началу">Сбросить демо</button>
      </div>`;
    document.body.prepend(el);
    if (load().showSrc) document.body.classList.add('show-src');
    el.querySelector('#roleSel').onchange = (e) => { load().userId = e.target.value; save(); const p = new URLSearchParams(location.search); p.delete('as'); location.search = p.toString(); };
    el.querySelector('#srcToggle').onchange = (e) => { load().showSrc = e.target.checked; save(); document.body.classList.toggle('show-src', e.target.checked); };
    el.querySelector('#themeSel').onchange = (e) => window.NOVA_THEME && window.NOVA_THEME.set(e.target.value);
    el.querySelector('#resetBtn').onclick = () => { if (confirm('Сбросить все обращения и роль к началу демо?')) reset(); };
  }

  window.APP = { D, load, save, user, userById, cat, quote, responsibleRsg, APPEAL_STATUS, OPEN_STATUSES, NEED, appeal, setAppeal, addHistory, lineState, unmatchedLines, issueLines, visibleQuotes, canAppeal, canAct, esc, money, age, ago, hoursSince, badge, reasonBadge, vipBadge, appealBadge, workBadge, inWorkRsg, quoteAmount, readiness, toast, renderTopbar, lineFlow, flowBadge, flowNote, requestBlock, rankCatalog, resend, startResend, settleResends, RESEND_MS, dateFilter, inRange, fmtDate, fmtDay };
})();

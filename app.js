/* Общее ядро прототипа: роли, состояние, правила «кто что может», действия, общие блоки интерфейса.
 * Все экраны рисуют кнопки ТОЛЬКО из allowedActions() — по нему же работает автотест-матрица. */
(function () {
  const D = window.DEMO;
  const KEY = 'rsgdemo.v2';

  // ── Хранилище. Перед каждым действием перечитываем — чтобы поймать изменения из другой вкладки ──
  let mem = null;
  function fresh() {
    return { userId: 'mk1', appeals: JSON.parse(JSON.stringify(D.SEED_APPEALS)), marks: JSON.parse(JSON.stringify(D.SEED_MARKS)), resends: {}, showSrc: false };
  }
  function load() {
    if (mem) return mem;
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    mem = s || fresh();
    mem.appeals = mem.appeals || {}; mem.marks = mem.marks || {}; mem.resends = mem.resends || {};
    return mem;
  }
  function refresh() { mem = null; return load(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* без хранилища */ } }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} mem = null; location.reload(); }

  const qs = new URLSearchParams(location.search);
  if (qs.get('as')) { load().userId = qs.get('as'); save(); }

  const user = () => D.USERS.find((u) => u.id === load().userId) || D.USERS[0];
  const userById = (id) => D.USERS.find((u) => u.id === id);
  const cat = (id) => D.CATEGORIES.find((c) => c.id === id);
  const quote = (id) => D.QUOTES.find((q) => q.id === id);
  const lineById = (id) => { for (const q of D.QUOTES) { const l = q.lines.find((x) => x.id === id); if (l) return { q, l }; } return null; };
  const responsibleRsg = (catId) => D.USERS.find((u) => u.role === 'estimator_lead' && u.responsibleFor.includes(catId));
  const shortName = (n) => { if (!n) return ''; const [f, i] = n.split(' '); return i ? `${f} ${i[0]}.` : f; };
  const ropOf = (q) => D.USERS.find((u) => u.role === 'sales_head' && u.dept === userById(q.mkId).dept);

  // ── Обращения: статусы ──
  // kind: unmatched (ИИван не подобрал) | supply (оплачен, нет у поставщика); source: mk | rsg
  const APPEAL_STATUS = {
    waiting: { label: 'Ждёт РСГ', color: 'amber' },
    taken: { label: 'На контроле РСГ', color: 'blue' },
    proposed: { label: 'РСГ предложил замену', color: 'violet' },
    on_approval: { label: 'На согласовании у РОП', color: 'amber' },
    approved: { label: 'Согласовано РОП', color: 'green' },
    picked: { label: 'Подобрано в счёт', color: 'green' },
    accepted: { label: 'Замена в счёте', color: 'green' },
    returned: { label: 'Вернули коммуникатору', color: 'amber' },
    handed: { label: 'В очереди категории', color: 'gray' },
    refused: { label: 'Не предлагаем', color: 'red' },
    withdrawn: { label: 'Отозвано', color: 'gray' },
    resent: { label: 'Уточнено, отправлено ИИвану', color: 'blue' },
  };
  const OPEN_STATUSES = ['waiting', 'taken', 'proposed', 'on_approval', 'approved'];
  const NEED = { pick: 'Подобрать товар', check: 'Проверить вариант ИИвана', analog: 'Найти замену / аналог', decide: 'Решить, предлагаем ли вообще' };
  const HOW = { call: 'звонок поставщика', mail: 'письмо поставщика', cabinet: 'кабинет поставщика', request: 'ответ на запрос после оплаты', other: 'другое' };
  const CONSENT_HOW = { mail: 'письмом', call: 'по телефону', messenger: 'в мессенджере' };

  const appeal = (id) => load().appeals[id] || null;
  const mark = (id) => load().marks[id] || null;
  const resend = (id) => load().resends[id] || null;
  function hist(a, text) { (a.history = a.history || []).push({ at: Date.now(), text }); }
  function putAppeal(id, a) { a.rev = (a.rev || 0) + 1; load().appeals[id] = a; save(); }

  // ── ИИван: повторный подбор после уточнения (в демо «думает» 2,5 с) ──
  const RESEND_MS = 2500;
  function rankCatalog(catId, query) {
    const words = String(query).toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    const pool = D.CATALOG.filter((p) => p.categoryId === catId);
    const score = (p) => words.filter((w) => `${p.name} ${p.sku}`.toLowerCase().includes(w)).length;
    return pool.map((p) => ({ p, s: score(p) })).sort((x, y) => y.s - x.s).map((x) => x.p);
  }
  function settleResends() {
    let changed = false;
    Object.values(load().resends).forEach((r) => {
      if (r.status === 'running' && Date.now() - r.at >= RESEND_MS) {
        const { l } = lineById(r.itemId);
        r.status = 'matched'; r.product = rankCatalog(l.categoryId, r.text)[0]; r.doneAt = Date.now(); changed = true;
      }
    });
    if (changed) save();
  }

  // ── Состояние строки ──
  function lineState(l) {
    settleResends();
    const a = appeal(l.id), m = mark(l.id);
    if (l.matched && m) {
      if (a && a.status === 'accepted') return { matched: true, by: 'rsg', product: a.answer.product, appeal: a, mark: m, replacedFrom: l.matched };
      if (a && a.status === 'refused') return { matched: false, refused: true, appeal: a, mark: m, supplierOut: true };
      return { matched: true, by: l.matched.by, product: l.matched, supplierOut: true, appeal: a, mark: m };
    }
    if (l.matched) return { matched: true, by: l.matched.by, product: l.matched };
    const r = resend(l.id);
    if (r && r.status === 'matched') return { matched: true, by: 'ai_resend', product: r.product, resend: r, appeal: a };
    if (r && r.status === 'running') return { matched: false, resending: true, resend: r, appeal: a };
    if (a && (a.status === 'picked' || a.status === 'accepted')) return { matched: true, by: 'rsg', product: a.answer.product, appeal: a };
    if (a && a.status === 'refused') return { matched: false, refused: true, appeal: a };
    return { matched: false, appeal: a };
  }
  const reasonOf = (l) => (mark(l.id) ? 'supplier_out' : l.reason);
  const sinceOf = (l) => { const m = mark(l.id); return m ? hoursSince(m) : l.laneHours; };
  const unmatchedLines = (q) => q.lines.filter((l) => { const s = lineState(l); return !s.matched && !s.refused; });
  const issueLines = (q) => q.lines.filter((l) => { const s = lineState(l); return (!s.matched && !s.refused) || s.supplierOut; });

  // Позиция уже запрошена у поставщика / в очереди на подбор
  function lineFlow(l) {
    if (l.flow === 'supplier') return { blocked: true, label: 'Запрошено у поставщика', color: 'blue', src: 'схема: sent_to_supplier_at без supplier_responded_at',
      hint: `Запрос поставщику ушёл ${fmtShort(l.flowHours)}, ждём ответа. Обратиться к РСГ можно после ответа поставщика или когда истечёт срок ожидания.` };
    if (l.flow === 'queue') return { blocked: true, label: 'Ожидает сметчика', color: 'gray', src: 'схема: status pending/assigned (очередь сметчиков)',
      hint: `Позиция в очереди сметчиков с ${fmtShort(l.flowHours)} — её подбирают. Обратиться к РСГ можно, если её вернут вам.` };
    return { blocked: false };
  }

  // ── Видимость ──
  function visibleQuotes(u, scope) {
    if (u.role === 'procurement') return D.QUOTES.filter((q) => q.status === 'paid');
    const qs = D.QUOTES.filter((q) => issueLines(q).length > 0);
    if (u.role === 'communicator') return qs.filter((q) => q.mkId === u.id);
    if (u.role === 'sales_head') return qs.filter((q) => userById(q.mkId).dept === u.dept);
    if (u.role === 'estimator_lead' && scope === 'mine') return qs.filter((q) => issueLines(q).some((l) => u.responsibleFor.includes(l.categoryId)));
    return qs;
  }
  const isRsg = (u) => u.role === 'estimator_lead' || u.role === 'estimator_head';

  // ════════════ ПРАВИЛА: кто что может с позицией ════════════
  // Возвращает { allowed: [ключи], blocked: [{ key, hint }] }. Ключи — см. ACTION_LABEL.
  function allowedActions(u, q, l) {
    const st = lineState(l), a = st.appeal, flow = lineFlow(l), paid = q.status === 'paid';
    const allowed = [], blocked = [];
    const add = (k) => allowed.push(k), block = (k, hint) => blocked.push({ key: k, hint });
    const owner = u.role === 'communicator' && q.mkId === u.id;
    const heldBy = a && ['taken'].includes(a.status) && a.rsgId ? userById(a.rsgId) : null;
    const free = !a || ['withdrawn', 'returned', 'resent'].includes(a.status);
    const supplyOpen = st.supplierOut && !(a && ['accepted', 'refused'].includes(a.status));
    const unmatchedOpen = !st.matched && !st.refused && !st.resending;

    if (owner) {
      if (unmatchedOpen) {
        if (heldBy) {
          block('appeal', `Позиция у РСГ ${shortName(heldBy.name)} — дождитесь решения.`);
          block('resend', `Позиция у РСГ ${shortName(heldBy.name)} — дождитесь решения.`);
        } else if (flow.blocked && (free || !a)) {
          block('appeal', flow.hint); block('resend', flow.hint);
        } else {
          if (free || (a && a.status === 'handed')) add('appeal');
          if (!a || !['taken', 'proposed', 'waiting'].includes(a.status)) add('resend');
        }
        if (a && a.status === 'waiting') add('withdraw');
        if (a && a.status === 'proposed') { add('accept'); add('decline'); }
      }
      if (paid && st.matched && !st.mark) add('mark_out');
      if (supplyOpen) {
        if (heldBy) block('appeal', `Позиция у РСГ ${shortName(heldBy.name)} — дождитесь решения.`);
        else if (free) add('appeal');
        if (a && a.status === 'waiting') add('withdraw');
        if (a && a.status === 'proposed') { add('client_ok'); add('decline'); }
        if (a && a.status === 'approved') add('send_version');
        if (st.mark.by === u.id && !a) add('unmark_out');
      }
    }
    if (u.role === 'procurement' && paid) {
      if (st.matched && !st.mark) add('mark_out');
      if (supplyOpen && st.mark.by === u.id && !a) add('unmark_out');
    }
    if (isRsg(u) && (unmatchedOpen || supplyOpen)) {
      if (!a || ['waiting', 'withdrawn', 'returned', 'resent', 'handed'].includes(a.status)) add('take');
      else if (a.status === 'taken' && a.rsgId === u.id) add('solve');
      else if (a.status === 'taken') {
        if (u.role === 'estimator_head') add('grab');
        else block('take', `Позицию уже взял РСГ ${shortName(heldBy.name)}.`);
      }
    }
    if (u.role === 'sales_head' && userById(q.mkId).dept === u.dept && a && a.status === 'on_approval') { add('approve'); add('reject'); }
    return { allowed, blocked };
  }
  const ACTION_LABEL = {
    appeal: 'Обратиться к РСГ', resend: 'Уточнить и отправить ИИвану', withdraw: 'Отозвать обращение', accept: 'Принять в счёт', decline: 'Не подходит',
    client_ok: 'Клиент согласовал замену', send_version: 'Отправить клиенту новую версию', mark_out: 'Нет у поставщика', unmark_out: 'Снять отметку',
    take: 'Взять и решить', solve: 'Решение РСГ', grab: 'Забрать себе', approve: 'Согласовать изменение', reject: 'Отклонить',
  };

  // ════════════ ДЕЙСТВИЯ (один источник для всех экранов) ════════════
  // Перед действием перечитываем состояние: если другой человек уже изменил позицию — отказ с понятным текстом.
  function act(kind, lineId, args = {}) {
    refresh();
    const u = user(), { q, l } = lineById(lineId), st = lineState(l);
    let a = st.appeal;
    const n = `Поз. ${l.n}`;
    const { allowed } = allowedActions(u, q, l);
    // Действия из панели решения РСГ — только у того РСГ, кто держит позицию
    const rsgAction = kind.startsWith('rsg_') || (kind === 'resend' && isRsg(u));
    if (rsgAction ?!(a && a.status === 'taken' && a.rsgId === u.id) : !allowed.includes(kind)) {
      if (a && a.status === 'taken' && a.rsgId && a.rsgId !== u.id) return { ok: false, title: 'Действие не выполнено', msg: `${n}: позицию уже взял РСГ ${shortName(userById(a.rsgId).name)}.` };
      if (args.rev != null && a && a.rev !== args.rev) return { ok: false, title: 'Действие не выполнено', msg: `${n}: позицию уже изменили — данные обновлены.` };
      return { ok: false, title: 'Действие недоступно', msg: `${n}: это действие сейчас недоступно.` };
    }
    if (args.rev != null && a && a.rev !== args.rev) return { ok: false, title: 'Действие не выполнено', msg: `${n}: позицию уже изменили — данные обновлены.` };
    const kindOf = st.supplierOut ? 'supply' : 'unmatched';
    const now = Date.now();
    switch (kind) {
      case 'appeal':
        a = { itemId: l.id, quoteId: q.id, kind: kindOf, source: 'mk', status: 'waiting', need: args.need, comment: args.comment || '', file: args.file || null, at: now, by: u.id, history: (a && a.history) || [] };
        hist(a, `${u.name} обратился к РСГ`); putAppeal(l.id, a);
        return { ok: true, msg: `${n}: обращение отправлено РСГ` };
      case 'withdraw': a.status = 'withdrawn'; hist(a, `${u.name} отозвал обращение`); putAppeal(l.id, a); return { ok: true, msg: `${n}: обращение отозвано` };
      case 'accept': a.status = 'accepted'; hist(a, `${u.name} принял замену в счёт`); putAppeal(l.id, a); return { ok: true, msg: `${n}: товар поставлен в счёт` };
      case 'decline': a.status = 'taken'; a.answer = null; hist(a, `${u.name}: замена не подходит${args.text ? ` — «${args.text}»` : ''}`); putAppeal(l.id, a); return { ok: true, msg: `${n}: вернули РСГ — замена не подходит` };
      case 'client_ok':
        a.consent = { how: args.how, contact: args.contact || '', at: now, by: u.id };
        a.status = 'on_approval'; a.approver = ropOf(q).id;
        hist(a, `${u.name}: клиент согласовал замену (${CONSENT_HOW[args.how]}${args.contact ? `, ${args.contact}` : ''})`);
        hist(a, `Изменение после оплаты передано на согласование: ${ropOf(q).name}`);
        putAppeal(l.id, a); return { ok: true, msg: `${n}: изменение передано на согласование РОП` };
      case 'approve': a.status = 'approved'; a.approvedBy = u.id; a.approvedAt = now; hist(a, `${u.name} (РОП) согласовал изменение после оплаты`); putAppeal(l.id, a); return { ok: true, msg: `${n}: изменение согласовано` };
      case 'reject': a.status = 'taken'; a.ropComment = args.text; a.consent = null; hist(a, `${u.name} (РОП) отклонил: «${args.text}» — обратно РСГ`); putAppeal(l.id, a); return { ok: true, msg: `${n}: изменение отклонено, позиция вернулась РСГ` };
      case 'send_version': a.status = 'accepted'; a.sentAt = now; hist(a, `${u.name} отправил клиенту новую версию счёта`); putAppeal(l.id, a); return { ok: true, msg: `${n}: новая версия счёта отправлена клиенту` };
      case 'mark_out':
        load().marks[l.id] = { by: u.id, role: u.role, how: args.how, note: args.note || '', at: now }; save();
        if (args.appealNow && u.role === 'communicator') {
          a = { itemId: l.id, quoteId: q.id, kind: 'supply', source: 'mk', status: 'waiting', need: 'analog', comment: args.note || '', at: now, by: u.id, history: [] };
          hist(a, `${u.name}: нет у поставщика — обратился к РСГ`); putAppeal(l.id, a);
        }
        return { ok: true, msg: `${n}: отмечено «нет у поставщика»${args.appealNow && u.role === 'communicator' ? ', обращение отправлено РСГ' : ''}` };
      case 'unmark_out': delete load().marks[l.id]; save(); return { ok: true, msg: `${n}: отметка снята` };
      case 'resend': {
        load().resends[l.id] = { itemId: l.id, status: 'running', at: now, by: u.id, byRole: u.role, text: args.text, qty: args.qty, unit: args.unit, note: args.note };
        if (a && ['waiting', 'taken', 'returned'].includes(a.status)) { a.status = 'resent'; if (isRsg(u)) a.rsgId = u.id; hist(a, `${u.name} уточнил запрос и отправил ИИвану`); putAppeal(l.id, a); } else save();
        return { ok: true, msg: `${n}: отправлено ИИвану с уточнением` };
      }
      case 'take': case 'grab':
        if (!a || ['withdrawn', 'returned', 'resent', 'handed'].includes(a.status)) a = { itemId: l.id, quoteId: q.id, kind: kindOf, source: 'rsg', need: 'pick', comment: '', at: now, by: u.id, history: (a && a.history) || [] };
        hist(a, kind === 'grab' ? `${u.name} забрал себе у ${a.rsgId ? userById(a.rsgId).name : '—'}` : a.source === 'rsg' ? `${u.name} взял позицию сам` : `${u.name} взял в работу`);
        a.status = 'taken'; a.rsgId = u.id; a.takenAt = now; putAppeal(l.id, a);
        return { ok: true, msg: `${n}: позиция у вас` };
      case 'rsg_pick': if (q.status === 'paid') return { ok: false, title: 'Действие недоступно', msg: `${n}: счёт оплачен — замена только через согласование.` };
        a.status = 'picked'; a.answer = { product: args.product, text: args.text }; hist(a, 'РСГ: подобрано в счёт'); putAppeal(l.id, a); return { ok: true, msg: `${n}: товар поставлен в счёт` };
      case 'rsg_propose': a.status = 'proposed'; a.answer = { product: args.product, text: args.text }; hist(a, 'РСГ предложил замену'); putAppeal(l.id, a); return { ok: true, msg: `${n}: замена отправлена коммуникатору` };
      case 'rsg_return': a.status = 'returned'; a.answer = { text: args.text }; hist(a, 'РСГ вернул позицию коммуникатору'); putAppeal(l.id, a); return { ok: true, msg: `${n}: позиция возвращена коммуникатору` };
      case 'rsg_handoff': a.status = 'handed'; a.answer = { text: args.text, categoryId: args.categoryId }; hist(a, `РСГ: в очередь категории «${cat(args.categoryId).name}»`); putAppeal(l.id, a); return { ok: true, msg: `${n}: передано в очередь категории` };
      case 'rsg_refuse': a.status = 'refused'; a.answer = { text: args.text }; hist(a, 'РСГ: «Не предложим»'); putAppeal(l.id, a); return { ok: true, msg: `${n}: позиция закрыта — не предлагаем` };
    }
    return { ok: false, msg: 'Неизвестное действие' };
  }

  // ── Форматирование ──
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(n) + ' ₽';
  function age(hours) {
    if (hours == null) return '—';
    if (hours < 1) return 'только что';
    if (hours < 24) return `${Math.round(hours)} ч`;
    const d = Math.floor(hours / 24), h = Math.round(hours % 24);
    return h ? `${d} дн ${h} ч` : `${d} дн`;
  }
  const hoursSince = (x) => (x.at ? (Date.now() - x.at) / 3600000 : (x.createdHoursAgo != null ? x.createdHoursAgo : x.hoursAgo));
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = (hours) => new Date(Date.now() - hours * 3600000);
  const fmtDate = (hours) => { if (hours == null) return '—'; const d = dateOf(hours); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtShort = (hours) => { if (hours == null) return '—'; const d = dateOf(hours); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtDay = (hours) => { const d = dateOf(hours); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
  const hoursOfTs = (ts) => (Date.now() - ts) / 3600000;

  // ── Бейджи (варианты как Badge в Nova: default / secondary / outline / success / warning / destructive) ──
  const badge = (text, color, title) => `<span class="badge b-${color || 'gray'}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`;
  const ICON = {
    crown: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M5 20h14"/></svg>',
    bot: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><path d="M8 16h.01M16 16h.01"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    columns: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/></svg>',
  };
  // VipBadge Nova: фиолетовый, с короной
  const vipBadge = (q) => (q.vip ? `<span class="badge b-violet vip" title="VIP-клиент">${ICON.crown}VIP</span>` : '');
  const reasonBadge = (code) => { const r = D.REASONS[code]; const g = D.REASON_GROUPS[r.group]; return badge(g.label, g.color, `${g.hint}. Код: ${code} — ${r.label}`); };
  const quoteStatusBadge = (q) => badge(D.QUOTE_STATUS[q.status], D.QUOTE_STATUS_COLOR[q.status]);
  const appealBadge = (a) => (a ? badge(APPEAL_STATUS[a.status].label, APPEAL_STATUS[a.status].color) : '');
  // Держатель позиции — по образцу «Сметчик: X · с дата» в строке счёта Nova
  const holderOf = (a) => (a && ['taken', 'proposed'].includes(a.status) && a.rsgId ? userById(a.rsgId) : null);
  function holderLine(a) {
    const r = holderOf(a);
    if (r) return `<span class="holder" data-src="новое: rsg_taken_by">РСГ: <b>${esc(shortName(r.name))}</b> · с ${fmtShort(a.takenAt ? hoursOfTs(a.takenAt) : hoursSince(a))}</span>`;
    if (a && a.status === 'waiting') return '<span class="holder warn">Ждёт РСГ · никто не взял</span>';
    return '';
  }
  function decisionText(a) {
    if (!a) return '';
    const p = a.answer && a.answer.product;
    return {
      picked: 'Подобрано в счёт', accepted: a.kind === 'supply' ? 'Замена в счёте, новая версия отправлена' : 'Замена принята коммуникатором',
      proposed: `Предложена замена${p ? `: ${p.name}` : ''}`, on_approval: 'Замена согласована с клиентом — на согласовании у РОП', approved: 'РОП согласовал — коммуникатору отправить новую версию',
      returned: 'Вернули коммуникатору', handed: a.answer && a.answer.categoryId ? `В очередь категории «${cat(a.answer.categoryId).name}»` : 'В очередь категории',
      refused: 'Не предлагаем', resent: 'Уточнено и отправлено ИИвану',
    }[a.status] || '';
  }
  const lastDecisionHours = (a) => { const h = [...(a.history || [])].reverse()[0]; return h ? (h.at ? hoursOfTs(h.at) : h.hoursAgo) : hoursSince(a); };
  // Плашка решения РСГ: «Решение РСГ · Фамилия И. · дд.мм чч:мм» + что решено + комментарий
  function rsgDecision(a) {
    if (!a || !a.rsgId || !['picked', 'accepted', 'proposed', 'on_approval', 'approved', 'returned', 'handed', 'refused', 'resent'].includes(a.status)) return '';
    const color = { picked: 'green', accepted: 'green', approved: 'green', proposed: 'blue', on_approval: 'amber', returned: 'amber', handed: '', refused: 'red', resent: 'blue' }[a.status];
    const text = a.answer && a.answer.text;
    return `<div class="rsg-decision note ${color} small" data-src="новое: решение РСГ (rsg_taken_by)">
      <div><b>Решение РСГ · ${esc(shortName(userById(a.rsgId).name))}</b> <span class="muted">· ${fmtShort(lastDecisionHours(a))} · ${a.source === 'rsg' ? 'по своей инициативе' : 'по обращению коммуникатора'}</span></div>
      <div>${esc(decisionText(a))}</div>
      ${text ? `<div>«${esc(text)}»</div>` : ''}
      ${a.consent ? `<div class="muted">Клиент согласовал ${esc(CONSENT_HOW[a.consent.how])}${a.consent.contact ? `, ${esc(a.consent.contact)}` : ''} · отметил ${esc(shortName(userById(a.consent.by).name))} · ${fmtShort(hoursOfTs(a.consent.at))}</div>` : ''}
      ${a.approvedBy ? `<div class="muted">Согласовал РОП ${esc(shortName(userById(a.approvedBy).name))} · ${fmtShort(hoursOfTs(a.approvedAt))}</div>` : ''}
      ${a.ropComment && a.status === 'taken' ? `<div class="muted">РОП отклонил: «${esc(a.ropComment)}»</div>` : ''}
    </div>`;
  }
  function markNote(m) {
    if (!m) return '';
    const who = userById(m.by);
    return `<div class="note red small" data-src="новое: отметка «нет у поставщика»"><b>Нет у поставщика</b> · отметил ${esc(shortName(who.name))} (${m.role === 'procurement' ? 'снабжение' : 'коммуникатор'}) · ${esc(HOW[m.how])} · ${fmtShort(hoursSince(m))}${m.note ? `<div>«${esc(m.note)}»</div>` : ''}</div>`;
  }
  function resendNote(r) {
    const who = userById(r.by);
    const role = r.byRole === 'communicator' ? 'коммуникатор' : r.byRole === 'estimator_head' ? 'РСО' : 'РСГ';
    return `<div class="note blue small" data-src="новое: повторный запуск ИИвана с уточнением"><b>Уточнил ${role} · ${esc(shortName(who.name))}</b> <span class="muted">· ${fmtShort(hoursOfTs(r.at))}</span><div>Запрос: «${esc(r.text)}»${r.qty ? ` · ${r.qty} ${esc(r.unit)}` : ''}</div>${r.note ? `<div>«${esc(r.note)}»</div>` : ''}</div>`;
  }
  function quoteAmount(q) { return q.lines.reduce((s, l) => { const st = lineState(l); return s + (st.matched ? st.product.price * l.qty : 0); }, 0); }
  function readiness(q) { const done = q.lines.filter((l) => { const s = lineState(l); return (s.matched && !s.supplierOut) || s.refused; }).length; return Math.round((done / q.lines.length) * 100); }

  // ── Заявка-основание счёта (в Nova — QuoteSourceRequestPanel) ──
  const CHANNEL = { mail: 'Почта', manual: 'Вручную', call: 'Звонок', chat: 'Чат' };
  function requestBlock(q, l, opts = {}) {
    const r = q.request; if (!r) return '';
    let html = esc(r.body);
    if (l) [esc(l.raw), `По п.${l.n}:`].forEach((m) => { if (m && html.includes(m)) html = html.split(m).join(`<mark>${m}</mark>`); });
    const att = r.attachments.length ? r.attachments.map((a) => `<span class="badge b-gray">📎 ${esc(a)}</span>`).join(' ') : '<span class="muted">Вложений нет.</span>';
    return `<div class="req" data-src="схема: sales_customer_requests (QuoteSourceRequestPanel)">
      <div class="req-h"><b>Заявка-основание счёта</b> ${badge(CHANNEL[r.channel], 'gray')}${r.byCommunicator ? ' <span class="small muted">Внёс коммуникатор</span>' : ''}</div>
      <div class="kv small" style="margin:6px 0"><div class="k">От</div><div>${esc(r.from)}</div><div class="k">Получено</div><div>${esc(fmtDate(r.receivedHoursAgo))}</div>${r.subject ? `<div class="k">Тема</div><div>${esc(r.subject)}</div>` : ''}</div>
      <details ${opts.open ? 'open' : ''}><summary class="small">${opts.open ? 'Текст письма' : 'Показать текст письма'}</summary><div class="req-body">${html}</div></details>
      <div class="small" style="margin-top:6px;display:flex;gap:4px;flex-wrap:wrap">${att}</div>
    </div>`;
  }

  // ── Всплывающие сообщения как useToast в Nova: успех / ошибка с заголовком ──
  function toast(res) {
    const r = typeof res === 'string' ? { ok: true, msg: res } : res;
    const t = document.createElement('div'); t.className = `toast ${r.ok ? '' : 'error'}`; t.setAttribute('role', 'status');
    t.innerHTML = `${r.title ? `<b>${esc(r.title)}</b><br>` : ''}${esc(r.msg)}`;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  }

  // ── Диалог-форма (в Nova — Dialog из shared/ui) ──
  function formDialog({ title, body, ok = 'Сохранить', onOk }) {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><div class="dlg-h">${esc(title)}</div><div class="dlg-b">${body}</div>
      <div class="dlg-f"><button class="btn" value="cancel" formnovalidate>Отмена</button><button class="btn primary" value="ok" data-ok>${esc(ok)}</button></div></form>`;
    document.body.appendChild(d);
    d.addEventListener('close', () => { if (d.returnValue === 'ok') onOk(d.querySelector('form')); d.remove(); });
    d.showModal();
    return d;
  }

  // Диалоги действий — общие для всех экранов. after(res) — перерисовать экран.
  function openAppealDialog(lineId, after) {
    const { q, l } = lineById(lineId), st = lineState(l), resp = responsibleRsg(l.categoryId);
    const def = st.supplierOut ? 'analog' : ({ low_confidence: 'check', unit_mismatch: 'check', supplier_wait_timeout: 'analog', no_term: 'analog' }[l.reason] || 'pick');
    formDialog({
      title: 'Обратиться к РСГ', ok: 'Отправить РСГ',
      body: `<div class="note small"><b>Поз. ${l.n}:</b> ${esc(l.raw)} — ${l.qty} ${esc(l.unit)}<br><span class="muted">${st.supplierOut ? `В счёте: ${esc(l.matched.name)}. Счёт оплачен, у поставщика товара нет.` : `ИИван: ${esc(D.REASONS[l.reason].label)}`}</span></div>
        <div class="small muted">Это просьба помочь с подбором — позиция остаётся вашей. Если позиция не вашей категории, используйте «Не моя категория».</div>
        <div><div class="small muted" style="margin-bottom:6px">Что нужно от РСГ</div><div style="display:grid;gap:6px">${Object.entries(NEED).map(([k, t]) => `<label class="radio-card"><input type="radio" name="need" value="${k}" ${k === def ? 'checked' : ''} ${k === 'check' && !l.aiVariant ? 'disabled' : ''}> ${esc(t)}</label>`).join('')}</div></div>
        <div><div class="small muted" style="margin-bottom:6px">Комментарий для РСГ</div><textarea class="input" name="comment" placeholder="Например: клиент ждёт до пятницы; нужен аналог из наличия"></textarea></div>
        <div><div class="small muted" style="margin-bottom:6px">Файл</div><input type="file" name="file"></div>
        <div class="note blue small">Обращение увидят все РСГ. Ответственный за категорию «${esc(cat(l.categoryId).name)}» — <b>${resp ? esc(resp.name) : 'не назначен'}</b>, ему придёт уведомление.</div>`,
      onOk: (f) => after(act('appeal', lineId, { need: f.need.value, comment: f.comment.value.trim(), file: f.file.files[0] ? f.file.files[0].name : null })),
    });
  }
  function openResendDialog(lineId, after, note) {
    const { l } = lineById(lineId);
    const d = formDialog({
      title: 'Уточнить запрос и отправить ИИвану', ok: 'Отправить ИИвану',
      body: `<div class="note small"><b>Поз. ${l.n}:</b> ${esc(l.raw)} — ${l.qty} ${esc(l.unit)}</div>
        <div><div class="small muted" style="margin-bottom:6px">Уточнённое наименование (как искать)</div><input class="input" name="text" style="width:100%" value="${esc(l.raw)}" required></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><div><div class="small muted" style="margin-bottom:6px">Кол-во</div><input class="input" name="qty" type="number" min="1" value="${l.qty}" style="width:110px"></div>
        <div><div class="small muted" style="margin-bottom:6px">Ед.</div><select class="select" name="unit">${['шт', 'м', 'компл', 'кг'].map((x) => `<option ${x === l.unit ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
        <div><div class="small muted" style="margin-bottom:6px">Что уточнили (увидят ИИван и РСГ)</div><textarea class="input" name="note" placeholder="Например: клиент подтвердил Ру25, исполнение Е">${esc(note || '')}</textarea></div>
        <div class="note blue small">ИИван подберёт позицию заново. Открытое обращение к РСГ закроется.</div>`,
      onOk: (f) => { const r = act('resend', lineId, { text: f.text.value.trim() || l.raw, qty: +f.qty.value || l.qty, unit: f.unit.value, note: f.note.value.trim() }); after(r); setTimeout(() => after(null), RESEND_MS + 150); },
    });
    return d;
  }
  function openMarkDialog(lineId, after) {
    const { l } = lineById(lineId), u = user();
    formDialog({
      title: 'Нет у поставщика', ok: 'Отметить',
      body: `<div class="note small"><b>Поз. ${l.n}:</b> ${esc(l.matched.name)} — ${l.qty} ${esc(l.unit)}<br><span class="muted">Счёт оплачен. Отметка увидят коммуникатор, РСГ и снабжение.</span></div>
        <div><div class="small muted" style="margin-bottom:6px">Как узнали</div><select class="select" name="how">${Object.entries(HOW).map(([k, t]) => `<option value="${k}">${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select></div>
        <div><div class="small muted" style="margin-bottom:6px">Что сказал поставщик</div><textarea class="input" name="note" placeholder="Например: снят с производства, остатков нет, ближайшая партия через 8 недель"></textarea></div>
        ${u.role === 'communicator' ? '<label class="check"><input type="checkbox" name="appealNow" checked> Сразу обратиться к РСГ за заменой</label>' : '<div class="small muted">Коммуникатор получит уведомление; позиция появится у РСГ в «Лежат у коммуникатора».</div>'}`,
      onOk: (f) => after(act('mark_out', lineId, { how: f.how.value, note: f.note.value.trim(), appealNow: f.appealNow ? f.appealNow.checked : false })),
    });
  }
  function openConsentDialog(lineId, after) {
    const { q, l } = lineById(lineId), a = appeal(l.id), p = a.answer.product;
    const diff = (p.price - l.matched.price) * l.qty;
    formDialog({
      title: 'Клиент согласовал замену', ok: 'Передать на согласование РОП',
      body: `<div class="note small">Было: <s>${esc(l.matched.name)}</s> · ${money(l.matched.price)}<br>Стало: <b>${esc(p.name)}</b> · ${money(p.price)} · ${esc(p.term)}<br>Разница по позиции: <b>${diff >= 0 ? '+' : '−'}${money(Math.abs(diff))}</b></div>
        <div><div class="small muted" style="margin-bottom:6px">Как клиент подтвердил</div><select class="select" name="how">${Object.entries(CONSENT_HOW).map(([k, t]) => `<option value="${k}">${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select></div>
        <div><div class="small muted" style="margin-bottom:6px">Кто подтвердил у клиента</div><input class="input" name="contact" style="width:100%" placeholder="ФИО, должность" required></div>
        <div class="note blue small">Счёт оплачен: изменение пойдёт через «Изменить после оплаты». Согласует РОП — <b>${esc(ropOf(q).name)}</b>.</div>`,
      onOk: (f) => after(act('client_ok', lineId, { how: f.how.value, contact: f.contact.value.trim() })),
    });
  }
  function openTextDialog(lineId, kind, title, placeholder, after) {
    formDialog({ title, ok: 'Готово', body: `<textarea class="input" name="t" required placeholder="${esc(placeholder)}"></textarea>`, onOk: (f) => after(act(kind, lineId, { text: f.t.value.trim() })) });
  }

  // ════════════ Панель решения РСГ (одна для счёта и для «Контроля РСГ») ════════════
  function solvePanel(q, l) {
    const st = lineState(l), a = st.appeal, flow = lineFlow(l), paid = q.status === 'paid', v = l.aiVariant;
    return `<div class="solve" data-solve="${l.id}" data-rev="${a ? a.rev : ''}">
      ${flow.blocked ? `<div class="note amber small"><b>${flow.label}.</b> ${esc(flow.hint)} Если решаете сейчас — запрос поставщику или подбор сметчика будут отменены.</div>` : ''}
      <div class="solve-grid">
        <div>
          ${st.supplierOut ? `<div class="note red small" style="margin-bottom:8px"><b>В счёте сейчас:</b> ${esc(l.matched.name)} · ${money(l.matched.price)} — у поставщика нет. Нужна замена.</div>` : ''}
          <div class="small muted" style="margin-bottom:6px"><b>Подбор РСГ</b> · каталог «${esc(cat(l.categoryId).name)}»</div>
          <div class="search">${ICON.search}<input class="input" data-s-search value="${esc(l.raw.replace(/[()]/g, ''))}"></div>
          <div data-s-cands></div>
          <div class="small muted" style="margin:8px 0 4px">Комментарий коммуникатору</div>
          <textarea class="input" data-s-text placeholder="Почему этот товар; что уточнить у клиента; причина отказа"></textarea>
          <div class="actions" style="margin-top:8px">
            ${paid ? '<button class="btn sm primary" data-s="rsg_propose">Предложить замену</button>' : '<button class="btn sm primary" data-s="rsg_pick" title="Есть в Nova: «Отправить подбор в счёт клиента»">Отправить подбор в счёт клиента</button><button class="btn sm" data-s="rsg_propose">Предложить замену коммуникатору</button>'}
            <button class="btn sm" data-s="rsg_return" title="Есть в Nova: «Вернуть позицию»">Вернуть позицию</button>
            <button class="btn sm" data-s="rsg_handoff">В очередь категории</button>
            <button class="btn sm danger" data-s="rsg_refuse" title="Есть в Nova: «Не предложим» с превью дублей">Не предложим</button>
            ${!st.supplierOut ? '<button class="btn sm" data-s="resend" data-src="новое">Уточнить и отправить ИИвану</button>' : ''}
          </div>
          ${paid ? '<div class="small muted" style="margin-top:6px">Счёт оплачен: замена идёт через «Изменить после оплаты» — коммуникатор подтвердит согласие клиента, РОП согласует, коммуникатор отправит новую версию.</div>' : ''}
          <div class="small" style="margin-top:6px;display:none" data-s-cat-box>В очередь категории: <select class="select" data-s-cat>${D.CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === l.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
        </div>
        <div>
          ${a && a.source === 'mk' && a.need ? `<div class="note blue small" style="margin-bottom:8px"><b>Обращение коммуникатора:</b> ${esc(NEED[a.need])}${a.comment ? ` — «${esc(a.comment)}»` : ''}${a.file ? `<div>📎 ${esc(a.file)}</div>` : ''}</div>` : '<div class="note small" style="margin-bottom:8px">Коммуникатор не обращался — решение по вашей инициативе. Коммуникатор получит уведомление.</div>'}
          ${a && a.ropComment ? `<div class="note amber small" style="margin-bottom:8px"><b>РОП отклонил прошлое предложение:</b> «${esc(a.ropComment)}»</div>` : ''}
          ${!st.supplierOut ? `<div class="small" style="margin-bottom:8px">${reasonBadge(l.reason)} ${esc(D.REASONS[l.reason].label)}${v ? `<div class="muted">Вариант ИИвана: ${esc(v.name)} · ${Math.round(v.confidence * 100)}%</div>` : ''}</div>` : ''}
          ${requestBlock(q, l, { open: true })}
        </div>
      </div>
    </div>`;
  }
  function bindSolve(root, lineId, after) {
    const box = root.querySelector(`[data-solve="${lineId}"]`); if (!box) return;
    const { q, l } = lineById(lineId), rev = box.dataset.rev === '' ? null : +box.dataset.rev;
    let chosen = null;
    const draw = () => {
      // Для «нет у поставщика» текущий товар заменой быть не может
      const cands = rankCatalog(l.categoryId, box.querySelector('[data-s-search]').value).filter((p) => !(mark(l.id) && l.matched && p.sku === l.matched.sku));
      box.querySelector('[data-s-cands]').innerHTML = cands.slice(0, 5).map((p) => `
        <div class="product-row ${chosen && chosen.id === p.id ? 'on' : ''}" data-p="${p.id}"><div><div>${esc(p.name)}</div><div class="small muted">${esc(p.sku)} · ${p.stock ? `склад ${p.stock} шт` : 'под заказ'} · ${esc(p.term)}</div></div>
        <div class="nowrap"><b>${money(p.price)}</b><div class="small muted">× ${l.qty} = ${money(p.price * l.qty)}</div></div></div>`).join('');
      box.querySelectorAll('.product-row').forEach((r) => r.onclick = () => { chosen = D.CATALOG.find((p) => p.id === r.dataset.p); draw(); });
    };
    box.querySelector('[data-s-search]').oninput = draw; draw();
    const text = () => box.querySelector('[data-s-text]').value.trim();
    box.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => {
      const k = b.dataset.s;
      if (k === 'resend') return openResendDialog(lineId, after, text());
      if ((k === 'rsg_pick' || k === 'rsg_propose') && !chosen) return toast({ ok: false, title: 'Товар не выбран', msg: `Поз. ${l.n}: выберите товар в списке.` });
      if ((k === 'rsg_return' || k === 'rsg_refuse') && !text()) return toast({ ok: false, title: 'Нужен комментарий', msg: `Поз. ${l.n}: напишите комментарий коммуникатору.` });
      if (k === 'rsg_handoff') { const cb = box.querySelector('[data-s-cat-box]'); if (cb.style.display === 'none') { cb.style.display = ''; b.textContent = 'Передать в очередь'; return; } }
      after(act(k, lineId, { product: chosen, text: text(), categoryId: box.querySelector('[data-s-cat]').value, rev }));
    });
  }

  // Кнопки действий по позиции (без solve) + заблокированные с причиной
  function actionButtons(u, q, l) {
    const { allowed, blocked } = allowedActions(u, q, l);
    const a = appeal(l.id);
    const label = (k) => (k === 'appeal' && a && a.status === 'returned' ? 'Обратиться снова' : ACTION_LABEL[k]);
    const primary = ['appeal', 'take', 'accept', 'client_ok', 'send_version', 'approve', 'mark_out'];
    const btns = allowed.filter((k) => k !== 'solve').map((k) => `<button class="btn sm ${primary.includes(k) ? 'primary' : ''} ${k === 'reject' || k === 'mark_out' ? 'danger-soft' : ''}" data-act="${k}" data-id="${l.id}">${esc(label(k))}</button>`).join('');
    const dis = blocked.map((b) => `<button class="btn sm" disabled data-blocked="${b.key}" title="${esc(b.hint)}">${esc(label(b.key === 'take' ? 'take' : b.key))}</button>`).join('');
    const hints = [...new Set(blocked.map((b) => b.hint))].map((h) => `<div class="small" style="color:hsl(var(--amber))" data-blocked-hint>${esc(h)}</div>`).join('');
    return { html: btns + dis, hints, allowed, blocked };
  }
  function runAction(kind, lineId, after) {
    if (kind === 'appeal') return openAppealDialog(lineId, after);
    if (kind === 'resend') return openResendDialog(lineId, after);
    if (kind === 'mark_out') return openMarkDialog(lineId, after);
    if (kind === 'client_ok') return openConsentDialog(lineId, after);
    if (kind === 'reject') return openTextDialog(lineId, 'reject', 'Отклонить изменение после оплаты', 'Почему отклоняете — увидят РСГ и коммуникатор', after);
    if (kind === 'decline') return openTextDialog(lineId, 'decline', 'Замена не подходит', 'Что не так — увидит РСГ', after);
    after(act(kind, lineId));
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
        <a href="registry.html" class="${active === 'registry' ? 'active' : ''}">Счета с неподобранными</a>
        <a href="rsg.html" class="${active === 'rsg' ? 'active' : ''}">Контроль РСГ</a>
      </nav>
      <span class="spacer"></span>
      <div class="rolebox">
        <label for="roleSel">Смотрю как</label>
        <select id="roleSel" class="select">${opts}</select>
        <button type="button" class="btn sm" id="themeQuick" title="Светлая / тёмная тема" aria-label="Светлая / тёмная тема" style="font-size:15px;min-width:34px">${document.documentElement.classList.contains('dark') ? '☀' : '☾'}</button>
        <label for="themeSel">Тема</label>
        <select id="themeSel" class="select">${(window.NOVA_THEME ? window.NOVA_THEME.options : []).map(([k, t]) => `<option value="${k}" ${window.NOVA_THEME && window.NOVA_THEME.get() === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <label class="check small"><input type="checkbox" id="srcToggle" ${load().showSrc ? 'checked' : ''}> поля: схема / новое</label>
        <button class="btn sm" id="resetBtn" title="Вернуть демо-данные к началу">Сбросить демо</button>
      </div>`;
    document.body.prepend(el);
    if (load().showSrc) document.body.classList.add('show-src');
    el.querySelector('#roleSel').onchange = (e) => { load().userId = e.target.value; save(); const p = new URLSearchParams(location.search); p.delete('as'); location.search = p.toString(); };
    el.querySelector('#srcToggle').onchange = (e) => { load().showSrc = e.target.checked; save(); document.body.classList.toggle('show-src', e.target.checked); };
    const syncTheme = () => { el.querySelector('#themeQuick').textContent = document.documentElement.classList.contains('dark') ? '☀' : '☾'; if (window.NOVA_THEME) el.querySelector('#themeSel').value = window.NOVA_THEME.get(); };
    el.querySelector('#themeSel').onchange = (e) => { window.NOVA_THEME && window.NOVA_THEME.set(e.target.value); syncTheme(); };
    el.querySelector('#themeQuick').onclick = () => { if (!window.NOVA_THEME) return; window.NOVA_THEME.set(document.documentElement.classList.contains('dark') ? 'light' : 'dark'); syncTheme(); };
    el.querySelector('#resetBtn').onclick = () => { if (confirm('Сбросить все обращения и роль к началу демо?')) reset(); };
  }

  // ── Состояние фильтров в адресе страницы (как в Nova: useSearchParams) ──
  const urlGet = (k, d = '') => new URLSearchParams(location.search).get(k) || d;
  function urlSet(obj) {
    const p = new URLSearchParams(location.search);
    Object.entries(obj).forEach(([k, v]) => { if (v === '' || v == null || v === false) p.delete(k); else p.set(k, v === true ? '1' : v); });
    p.delete('as');
    history.replaceState(null, '', `${location.pathname}${p.toString() ? '?' + p : ''}${location.hash}`);
  }
  // Диапазон дат: «Поле» + «Выберите даты» (поповер с пресетами — как DateRangePicker в Nova)
  function inRange(f, hours) {
    if (!f || (!f.from && !f.to)) return true;
    if (hours == null) return false;
    const t = Date.now() - hours * 3600000;
    if (f.from && t < new Date(f.from + 'T00:00:00').getTime()) return false;
    if (f.to && t > new Date(f.to + 'T23:59:59.999').getTime()) return false;
    return true;
  }
  const PRESETS = [['today', 'Сегодня', 0, 0], ['yesterday', 'Вчера', 1, 1], ['7', '7 дней', 6, 0], ['30', '30 дней', 29, 0]];
  const ruDay = (iso) => iso ? iso.split('-').reverse().join('.') : '';
  function dateRangeControl(container, fields, onChange) {
    const f = { field: urlGet('dateField', fields[0][0]), from: urlGet('dateFrom'), to: urlGet('dateTo') };
    const label = () => (f.from || f.to ? `${f.from ? ruDay(f.from) : '…'} — ${f.to ? ruDay(f.to) : '…'}` : 'Выберите даты');
    container.innerHTML = `<div class="daterange" data-src="как в Nova: Select поля + DateRangePicker">
      <select class="select" data-k="field">${fields.map(([k, t]) => `<option value="${k}" ${k === f.field ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <button type="button" class="btn" data-k="open">${ICON.calendar}<span data-k="label">${label()}</span></button>
      <div class="pop" data-k="pop" hidden>
        <div class="pop-presets">${PRESETS.map(([k, t]) => `<button type="button" class="btn sm" data-p="${k}">${t}</button>`).join('')}</div>
        <div class="pop-range"><label class="small muted">с <input type="date" class="input" data-k="from"></label><label class="small muted">по <input type="date" class="input" data-k="to"></label></div>
        <div class="pop-f"><button type="button" class="btn sm" data-k="clear">Сбросить</button><button type="button" class="btn sm primary" data-k="close">Готово</button></div>
      </div></div>`;
    const pop = container.querySelector('[data-k="pop"]');
    const commit = () => {
      if (f.from && f.to && f.from > f.to) [f.from, f.to] = [f.to, f.from];
      urlSet({ dateField: f.field === fields[0][0] ? '' : f.field, dateFrom: f.from, dateTo: f.to });
      container.querySelector('[data-k="label"]').textContent = label();
      container.querySelector('[data-k="from"]').value = f.from; container.querySelector('[data-k="to"]').value = f.to;
      container.querySelector('[data-k="to"]').min = f.from || ''; container.querySelector('[data-k="from"]').max = f.to || '';
      onChange();
    };
    container.querySelector('[data-k="field"]').onchange = (e) => { f.field = e.target.value; commit(); };
    container.querySelector('[data-k="open"]').onclick = () => { pop.hidden = !pop.hidden; };
    container.querySelector('[data-k="close"]').onclick = () => { pop.hidden = true; };
    container.querySelector('[data-k="clear"]').onclick = () => { f.from = ''; f.to = ''; commit(); };
    ['from', 'to'].forEach((k) => container.querySelector(`[data-k="${k}"]`).onchange = (e) => { f[k] = e.target.value; commit(); });
    container.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => { const p = PRESETS.find((x) => x[0] === b.dataset.p); f.from = isoDay(new Date(Date.now() - p[2] * 86400000)); f.to = isoDay(new Date(Date.now() - p[3] * 86400000)); commit(); });
    document.addEventListener('click', (e) => { if (!container.contains(e.target)) pop.hidden = true; });
    container.querySelector('[data-k="from"]').value = f.from; container.querySelector('[data-k="to"]').value = f.to;
    return {
      get: () => f,
      chip: () => (f.from || f.to ? { key: 'date', text: `${fields.find((x) => x[0] === f.field)[1]}: ${f.from ? `с ${ruDay(f.from)}` : ''}${f.to ? ` по ${ruDay(f.to)}` : ''}`, clear: () => { f.from = ''; f.to = ''; commit(); } } : null),
    };
  }
  // Ряд снимаемых фильтров (как в «Контроле РСГ»)
  function chipsRow(el, chips, clearAll) {
    const list = chips.filter(Boolean);
    el.innerHTML = list.length ? `${list.map((c, i) => `<span class="fchip">${esc(c.text)}<button type="button" data-chip="${i}" aria-label="Снять фильтр">×</button></span>`).join('')}<button type="button" class="btn sm ghost" data-chip-all>Сбросить все</button>` : '';
    el.querySelectorAll('[data-chip]').forEach((b) => b.onclick = () => list[+b.dataset.chip].clear());
    const all = el.querySelector('[data-chip-all]'); if (all) all.onclick = clearAll;
  }

  window.APP = {
    D, load, save, refresh, user, userById, cat, quote, lineById, responsibleRsg, shortName, ropOf,
    APPEAL_STATUS, OPEN_STATUSES, NEED, HOW, appeal, mark, resend, lineState, reasonOf, sinceOf, unmatchedLines, issueLines, lineFlow, visibleQuotes, isRsg,
    allowedActions, ACTION_LABEL, act, actionButtons, runAction, solvePanel, bindSolve,
    esc, money, age, hoursSince, hoursOfTs, fmtDate, fmtShort, fmtDay, ICON, badge, vipBadge, reasonBadge, quoteStatusBadge, appealBadge, holderOf, holderLine, decisionText, rsgDecision, markNote, resendNote,
    quoteAmount, readiness, requestBlock, toast, renderTopbar, urlGet, urlSet, inRange, dateRangeControl, chipsRow, rankCatalog, RESEND_MS,
  };
})();

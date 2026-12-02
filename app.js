/* Общее ядро прототипа (версия 3): обращение к РСГ по любой строке счёта, переписка, эскалация к РОП.
 * Все экраны рисуют кнопки ТОЛЬКО из allowedActions() — по нему же работает автотест-матрица. */
(function () {
  const D = window.DEMO;
  const KEY = 'rsgdemo.v3';

  // ── Хранилище. Перед каждым действием перечитываем — чтобы поймать изменения из другой вкладки ──
  let mem = null;
  const fresh = () => ({ userId: 'mk1', appeals: JSON.parse(JSON.stringify(D.SEED_APPEALS)), showSrc: false });
  function load() {
    if (mem) return mem;
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    mem = s || fresh(); mem.appeals = mem.appeals || {};
    return mem;
  }
  function refresh() { mem = null; return load(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* без хранилища */ } }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} mem = null; location.reload(); }

  const qs0 = new URLSearchParams(location.search);
  if (qs0.get('as')) { load().userId = qs0.get('as'); save(); }

  const user = () => D.USERS.find((u) => u.id === load().userId) || D.USERS[0];
  const userById = (id) => D.USERS.find((u) => u.id === id);
  const cat = (id) => D.CATEGORIES.find((c) => c.id === id);
  const quote = (id) => D.QUOTES.find((q) => q.id === id);
  const lineById = (id) => { for (const q of D.QUOTES) { const l = q.lines.find((x) => x.id === id); if (l) return { q, l }; } return null; };
  const responsibleRsg = (catId) => D.USERS.find((u) => u.role === 'estimator_lead' && u.responsibleFor.includes(catId));
  const shortName = (n) => { if (!n) return ''; const [f, i] = n.split(' '); return i ? `${f} ${i[0]}.` : f; };
  const ropOf = (q) => D.USERS.find((u) => u.role === 'sales_head' && u.dept === userById(q.mkId).dept);
  const isRsg = (u) => u.role === 'estimator_lead' || u.role === 'estimator_head';
  const ROLE_SHORT = { communicator: 'коммуникатор', estimator_lead: 'РСГ', estimator_head: 'РСО', sales_head: 'РОП', procurement: 'снабжение' };

  // ── Обращение: статусы ──
  const STATUS = {
    waiting: { label: 'Новое', color: 'amber' },
    taken: { label: 'У РСГ в работе', color: 'blue' },
    answered: { label: 'РСГ ответил', color: 'violet' },
    escalated: { label: 'Эскалировано РОП', color: 'red' },
    closed: { label: 'Закрыто', color: 'green' },
  };
  const OPEN = ['waiting', 'taken', 'answered', 'escalated'];
  const appeal = (id) => load().appeals[id] || null;
  const openAppeal = (id) => { const a = appeal(id); return a && OPEN.includes(a.status) ? a : null; };
  function note(a, u, kind, text, extra) { (a.thread = a.thread || []).push(Object.assign({ by: u.id, role: u.role, kind, text, at: Date.now() }, extra || {})); }
  function put(id, a) { a.rev = (a.rev || 0) + 1; a.updatedAt = Date.now(); load().appeals[id] = a; save(); }

  // ── Состояние строки: подобрана / нет; товар от РСГ, принятый коммуникатором, ставится в строку ──
  function lineState(l) {
    const a = appeal(l.id);
    if (a && a.applied) return { matched: true, by: 'rsg', product: a.applied, appeal: a, was: l.matched };
    if (l.matched) return { matched: true, by: l.matched.by, product: l.matched, appeal: a };
    return { matched: false, appeal: a };
  }
  const unmatchedLines = (q) => q.lines.filter((l) => !lineState(l).matched);

  // ════════════ ПРАВИЛА: кто что может с обращением по строке ════════════
  // { allowed: [ключи], blocked: [{ key, hint }] }
  function allowedActions(u, q, l) {
    const a = appeal(l.id), open = a && OPEN.includes(a.status), allowed = [], blocked = [];
    const add = (k) => allowed.push(k), block = (k, hint) => blocked.push({ key: k, hint });
    const owner = u.role === 'communicator' && q.mkId === u.id;
    const holder = a && a.rsgId ? userById(a.rsgId) : null;
    const lastProduct = a && [...(a.thread || [])].reverse().find((t) => t.product);
    if (owner) {
      if (!open) add('appeal');
      if (open) add('comment');
      if (open && a.status !== 'escalated') add('escalate');
      if (open && ['answered', 'escalated'].includes(a.status)) add('close');
      if (open && lastProduct && !a.applied) { if (q.status === 'paid') block('accept', 'Счёт оплачен: замену проводите через «Изменить после оплаты».'); else add('accept'); }
    }
    if (isRsg(u) && open) {
      if (a.status === 'waiting') add('take');
      else if (a.rsgId === u.id) { add('answer'); add('comment'); }
      else if (u.role === 'estimator_head') { add('grab'); add('comment'); }
      else if (holder) block('take', `Обращение уже взял РСГ ${shortName(holder.name)}.`);
    }
    if (u.role === 'sales_head' && userById(q.mkId).dept === u.dept && open && a.status === 'escalated') { add('comment'); add('rop_return'); add('close'); }
    return { allowed, blocked };
  }
  const ACTION_LABEL = {
    appeal: 'Обратиться к РСГ', comment: 'Написать', escalate: 'Эскалировать РОП', close: 'Вопрос решён', accept: 'Принять в счёт',
    take: 'Взять в работу', answer: 'Ответить', grab: 'Забрать себе', rop_return: 'Вернуть РСГ с указанием',
  };

  // ════════════ ДЕЙСТВИЯ ════════════
  function act(kind, lineId, args = {}) {
    refresh();
    const u = user(), { q, l } = lineById(lineId), n = `Поз. ${l.n}`;
    let a = appeal(l.id);
    const { allowed } = allowedActions(u, q, l);
    if (!allowed.includes(kind)) {
      if (a && a.rsgId && a.rsgId !== u.id && a.status === 'taken' && isRsg(u)) return { ok: false, title: 'Действие не выполнено', msg: `${n}: обращение уже взял РСГ ${shortName(userById(a.rsgId).name)}.` };
      return { ok: false, title: 'Действие недоступно', msg: `${n}: это действие сейчас недоступно — данные обновлены.` };
    }
    if (args.rev != null && a && a.rev !== args.rev) return { ok: false, title: 'Действие не выполнено', msg: `${n}: обращение уже изменили — данные обновлены.` };
    const text = (args.text || '').trim();
    switch (kind) {
      case 'appeal':
        if (!text) return { ok: false, title: 'Нужен комментарий', msg: `${n}: напишите, что нужно от РСГ.` };
        a = { itemId: l.id, quoteId: q.id, status: 'waiting', createdAt: Date.now(), by: u.id, thread: [], file: args.file || null };
        note(a, u, 'comment', text, args.file ? { file: args.file } : null); put(l.id, a);
        return { ok: true, msg: `${n}: обращение отправлено РСГ` };
      case 'comment':
        if (!text) return { ok: false, title: 'Пустой комментарий', msg: `${n}: напишите текст.` };
        note(a, u, 'comment', text); put(l.id, a); return { ok: true, msg: `${n}: комментарий добавлен` };
      case 'take': case 'grab':
        a.status = 'taken'; a.rsgId = u.id; a.takenAt = Date.now(); note(a, u, 'system', kind === 'grab' ? 'забрал обращение себе' : 'взял в работу'); put(l.id, a);
        return { ok: true, msg: `${n}: обращение у вас` };
      case 'answer':
        if (!text) return { ok: false, title: 'Нужен ответ', msg: `${n}: напишите ответ коммуникатору.` };
        a.status = 'answered'; a.answeredAt = Date.now(); note(a, u, 'answer', text, args.product ? { product: args.product } : null); put(l.id, a);
        return { ok: true, msg: `${n}: ответ отправлен коммуникатору` };
      case 'escalate':
        if (!text) return { ok: false, title: 'Нужна причина', msg: `${n}: напишите, почему эскалируете.` };
        a.status = 'escalated'; a.escalatedAt = Date.now(); a.escalatedBy = u.id; a.ropId = ropOf(q).id; note(a, u, 'escalation', text); put(l.id, a);
        return { ok: true, msg: `${n}: эскалировано РОП — ${shortName(ropOf(q).name)}` };
      case 'rop_return':
        if (!text) return { ok: false, title: 'Нужно указание', msg: `${n}: напишите указание для РСГ.` };
        a.status = a.rsgId ? 'taken' : 'waiting'; note(a, u, 'rop', text); put(l.id, a);
        return { ok: true, msg: `${n}: вернули РСГ с указанием` };
      case 'close':
        a.status = 'closed'; a.closedAt = Date.now(); a.closedBy = u.id; note(a, u, 'system', u.role === 'sales_head' ? 'РОП закрыл эскалацию' : 'вопрос решён'); put(l.id, a);
        return { ok: true, msg: `${n}: обращение закрыто` };
      case 'accept': {
        const p = [...a.thread].reverse().find((t) => t.product).product;
        a.applied = p; note(a, u, 'system', `принял в счёт: ${p.name}`); put(l.id, a);
        return { ok: true, msg: `${n}: товар поставлен в счёт` };
      }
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
  const hoursOfTs = (ts) => (Date.now() - ts) / 3600000;
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = (hours) => new Date(Date.now() - hours * 3600000);
  const fmtDate = (hours) => { if (hours == null) return '—'; const d = dateOf(hours); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtShort = (hours) => { if (hours == null) return '—'; const d = dateOf(hours); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtDay = (hours) => { const d = dateOf(hours); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
  const createdH = (a) => hoursOfTs(a.createdAt);
  const lastH = (a) => hoursOfTs(a.updatedAt || a.createdAt);

  const badge = (text, color, title) => `<span class="badge b-${color || 'gray'}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`;
  const ICON = {
    crown: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M5 20h14"/></svg>',
    bot: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><path d="M8 16h.01M16 16h.01"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    columns: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/></svg>',
    chat: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  };
  const vipBadge = (q) => (q.vip ? `<span class="badge b-violet vip" title="VIP-клиент">${ICON.crown}VIP</span>` : '');
  const quoteStatusBadge = (q) => badge(D.QUOTE_STATUS[q.status], D.QUOTE_STATUS_COLOR[q.status]);
  const statusBadge = (a) => (a ? badge(STATUS[a.status].label, STATUS[a.status].color) : '');
  // Держатель — по образцу «Сметчик: X · с дата» в строке счёта Nova
  function holderLine(a) {
    if (!a || !OPEN.includes(a.status)) return '';
    if (a.rsgId) return `<span class="holder" data-src="новое: rsg_taken_by">РСГ: <b>${esc(shortName(userById(a.rsgId).name))}</b> · с ${fmtShort(hoursOfTs(a.takenAt || a.createdAt))}</span>`;
    return '<span class="holder warn">Ждёт РСГ · никто не взял</span>';
  }
  function quoteAmount(q) { return q.lines.reduce((s, l) => { const st = lineState(l); return s + (st.matched ? st.product.price * l.qty : 0); }, 0); }
  function readiness(q) { return Math.round((q.lines.filter((l) => lineState(l).matched).length / q.lines.length) * 100); }

  // ── Переписка по обращению ──
  function threadHtml(a) {
    if (!a || !a.thread || !a.thread.length) return '';
    const items = a.thread.map((t) => {
      const who = userById(t.by), cls = { answer: 'blue', escalation: 'red', rop: 'amber', system: 'sys' }[t.kind] || '';
      if (t.kind === 'system') return `<div class="msg sys small muted">${esc(shortName(who.name))} (${ROLE_SHORT[t.role]}) ${esc(t.text)} · ${fmtShort(hoursOfTs(t.at))}</div>`;
      const tag = { answer: 'Ответ РСГ', escalation: 'Эскалация РОП', rop: 'Указание РОП' }[t.kind];
      return `<div class="msg ${cls}"><div class="small"><b>${esc(shortName(who.name))}</b> <span class="muted">· ${ROLE_SHORT[t.role]} · ${fmtShort(hoursOfTs(t.at))}</span>${tag ? ` ${badge(tag, { answer: 'blue', escalation: 'red', rop: 'amber' }[t.kind])}` : ''}</div>
        <div>${esc(t.text)}</div>${t.product ? `<div class="small" style="margin-top:4px">Предложен товар: <b>${esc(t.product.name)}</b> · ${esc(t.product.sku)} · ${money(t.product.price)} · ${esc(t.product.term)}</div>` : ''}${t.file ? `<div class="small muted">📎 ${esc(t.file)}</div>` : ''}</div>`;
    }).join('');
    return `<div class="thread" data-src="новое: переписка по обращению">${items}</div>`;
  }

  // ── Заявка-основание счёта (в Nova — QuoteSourceRequestPanel) ──
  const CHANNEL = { mail: 'Почта', manual: 'Вручную', call: 'Звонок', chat: 'Чат' };
  function requestBlock(q, l, opts = {}) {
    const r = q.request; if (!r) return '';
    let html = esc(r.body);
    if (l) [esc(l.raw), `По п.${l.n}:`].forEach((m) => { if (m && html.includes(m)) html = html.split(m).join(`<mark>${m}</mark>`); });
    const att = r.attachments.length ? r.attachments.map((x) => `<span class="badge b-gray">📎 ${esc(x)}</span>`).join(' ') : '<span class="muted">Вложений нет.</span>';
    return `<div class="req" data-src="схема: sales_customer_requests (QuoteSourceRequestPanel)">
      <div class="req-h"><b>Заявка-основание счёта</b> ${badge(CHANNEL[r.channel], 'gray')}</div>
      <div class="kv small" style="margin:6px 0"><div class="k">От</div><div>${esc(r.from)}</div><div class="k">Получено</div><div>${esc(fmtDate(r.receivedHoursAgo))}</div>${r.subject ? `<div class="k">Тема</div><div>${esc(r.subject)}</div>` : ''}</div>
      <details ${opts.open ? 'open' : ''}><summary class="small">${opts.open ? 'Текст письма' : 'Показать текст письма'}</summary><div class="req-body">${html}</div></details>
      <div class="small" style="margin-top:6px;display:flex;gap:4px;flex-wrap:wrap">${att}</div>
    </div>`;
  }

  function toast(res) {
    const r = typeof res === 'string' ? { ok: true, msg: res } : res;
    const t = document.createElement('div'); t.className = `toast ${r.ok ? '' : 'error'}`; t.setAttribute('role', 'status');
    t.innerHTML = `${r.title ? `<b>${esc(r.title)}</b><br>` : ''}${esc(r.msg)}`;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  }
  function formDialog({ title, body, ok = 'Отправить', onOk }) {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><div class="dlg-h">${esc(title)}</div><div class="dlg-b">${body}</div>
      <div class="dlg-f"><button class="btn" value="cancel" formnovalidate>Отмена</button><button class="btn primary" value="ok" data-ok>${esc(ok)}</button></div></form>`;
    document.body.appendChild(d);
    d.addEventListener('close', () => { if (d.returnValue === 'ok') onOk(d.querySelector('form')); d.remove(); });
    d.showModal();
  }

  // ── Диалоги действий ──
  function openAppealDialog(lineId, after) {
    const { l } = lineById(lineId), st = lineState(l), resp = responsibleRsg(l.categoryId);
    formDialog({
      title: 'Обратиться к РСГ', ok: 'Отправить РСГ',
      body: `<div class="note small"><b>Поз. ${l.n}:</b> ${esc(st.matched ? st.product.name : l.raw)} — ${l.qty} ${esc(l.unit)}<br><span class="muted">${st.matched ? `Запрос клиента: ${esc(l.raw)}` : `ИИван не подобрал: ${esc(D.REASONS[l.reason].label)}`}</span></div>
        <div><div class="small muted" style="margin-bottom:6px">Комментарий для РСГ</div><textarea class="input" name="text" required placeholder="Что нужно: подобрать, проверить подбор, найти замену, решить, предлагаем ли. Срок, детали от клиента."></textarea></div>
        <div><div class="small muted" style="margin-bottom:6px">Файл</div><input type="file" name="file"></div>
        <div class="note blue small">Обращение увидят все РСГ в реестре. Ответственный за категорию «${esc(cat(l.categoryId).name)}» — <b>${resp ? esc(resp.name) : 'не назначен'}</b>, ему придёт уведомление. Если ответа нет или он не устраивает — «Эскалировать РОП».</div>`,
      onOk: (f) => after(act('appeal', lineId, { text: f.text.value, file: f.file.files[0] ? f.file.files[0].name : null })),
    });
  }
  function openTextDialog(lineId, kind, title, placeholder, after, extraHtml) {
    formDialog({ title, body: `${extraHtml || ''}<textarea class="input" name="t" required placeholder="${esc(placeholder)}"></textarea>`, onOk: (f) => after(act(kind, lineId, { text: f.t.value })) });
  }

  // ════════════ Панель ответа РСГ (одна для счёта и для реестра) ════════════
  function answerPanel(q, l) {
    const a = appeal(l.id), st = lineState(l);
    return `<div class="solve" data-solve="${l.id}" data-rev="${a ? a.rev : ''}">
      <div class="solve-grid">
        <div>
          <div class="small muted" style="margin-bottom:6px"><b>Ответ РСГ</b> · можно предложить товар из каталога «${esc(cat(l.categoryId).name)}»</div>
          <div class="search">${ICON.search}<input class="input" data-s-search value="${esc(l.raw.replace(/[()]/g, ''))}"></div>
          <div data-s-cands></div>
          <textarea class="input" data-s-text placeholder="Ответ коммуникатору: что подобрали и почему, что уточнить у клиента, почему не предлагаем" style="margin-top:8px"></textarea>
          <div class="actions" style="margin-top:8px"><button class="btn sm primary" data-s="answer">Ответить коммуникатору</button><button class="btn sm" data-s="comment">Только комментарий</button><button class="btn sm ghost" data-s="clear">Без товара</button></div>
        </div>
        <div>
          ${!st.matched ? `<div class="small" style="margin-bottom:8px">${badge(D.REASON_GROUPS[D.REASONS[l.reason].group].label, D.REASON_GROUPS[D.REASONS[l.reason].group].color)} ${esc(D.REASONS[l.reason].label)}${l.aiVariant ? `<div class="muted">Вариант ИИвана: ${esc(l.aiVariant.name)} · ${Math.round(l.aiVariant.confidence * 100)}%</div>` : ''}</div>` : `<div class="small" style="margin-bottom:8px">В счёте сейчас: <b>${esc(st.product.name)}</b> · ${money(st.product.price)}</div>`}
          ${requestBlock(q, l, { open: true })}
        </div>
      </div>
    </div>`;
  }
  function bindAnswer(root, lineId, after) {
    const box = root.querySelector(`[data-solve="${lineId}"]`); if (!box) return;
    const { l } = lineById(lineId), rev = box.dataset.rev === '' ? null : +box.dataset.rev;
    let chosen = null;
    const draw = () => {
      box.querySelector('[data-s-cands]').innerHTML = rankCatalog(l.categoryId, box.querySelector('[data-s-search]').value).slice(0, 4).map((p) => `
        <div class="product-row ${chosen && chosen.id === p.id ? 'on' : ''}" data-p="${p.id}"><div><div>${esc(p.name)}</div><div class="small muted">${esc(p.sku)} · ${p.stock ? `склад ${p.stock} шт` : 'под заказ'} · ${esc(p.term)}</div></div>
        <div class="nowrap"><b>${money(p.price)}</b></div></div>`).join('');
      box.querySelectorAll('.product-row').forEach((r) => r.onclick = () => { chosen = chosen && chosen.id === r.dataset.p ? null : D.CATALOG.find((p) => p.id === r.dataset.p); draw(); });
    };
    box.querySelector('[data-s-search]').oninput = draw; draw();
    box.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => {
      if (b.dataset.s === 'clear') { chosen = null; return draw(); }
      after(act(b.dataset.s, lineId, { text: box.querySelector('[data-s-text]').value, product: b.dataset.s === 'answer' ? chosen : null, rev }));
    });
  }
  function rankCatalog(catId, query) {
    const words = String(query).toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    const pool = D.CATALOG.filter((p) => p.categoryId === catId);
    const score = (p) => words.filter((w) => `${p.name} ${p.sku}`.toLowerCase().includes(w)).length;
    return pool.map((p) => ({ p, s: score(p) })).sort((x, y) => y.s - x.s).map((x) => x.p);
  }

  // Кнопки действий (кроме answer — это панель) + заблокированные с причиной
  function actionButtons(u, q, l) {
    const { allowed, blocked } = allowedActions(u, q, l);
    const primary = ['appeal', 'take', 'accept', 'close'];
    const btns = allowed.filter((k) => k !== 'answer').map((k) => `<button class="btn sm ${primary.includes(k) ? 'primary' : ''} ${k === 'escalate' ? 'danger-soft' : ''}" data-act="${k}" data-id="${l.id}">${esc(ACTION_LABEL[k])}</button>`).join('');
    const dis = blocked.map((b) => `<button class="btn sm" disabled data-blocked="${b.key}" title="${esc(b.hint)}">${esc(ACTION_LABEL[b.key])}</button>`).join('');
    const hints = [...new Set(blocked.map((b) => b.hint))].map((h) => `<div class="small" style="color:hsl(var(--amber))" data-blocked-hint>${esc(h)}</div>`).join('');
    return { html: btns + dis, hints, allowed, blocked };
  }
  function runAction(kind, lineId, after) {
    const { q } = lineById(lineId);
    if (kind === 'appeal') return openAppealDialog(lineId, after);
    if (kind === 'comment') return openTextDialog(lineId, 'comment', 'Комментарий', 'Текст комментария — увидят коммуникатор, РСГ и РОП (при эскалации)', after);
    if (kind === 'escalate') return openTextDialog(lineId, 'escalate', 'Эскалировать РОП', 'Почему эскалируете: нет ответа, ответ не устраивает, горит срок клиента', after, `<div class="note small">Эскалация уйдёт РОП отдела — <b>${esc(ropOf(q).name)}</b>. РСГ увидит её в переписке.</div>`);
    if (kind === 'rop_return') return openTextDialog(lineId, 'rop_return', 'Вернуть РСГ с указанием', 'Указание для РСГ', after);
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
        <a href="quote.html?id=q-scn" class="${active === 'quote' ? 'active' : ''}">Счёт</a>
        <a href="rsg.html" class="${active === 'rsg' ? 'active' : ''}">Реестр РСГ</a>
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

  // ── Фильтры в адресе страницы ──
  const urlGet = (k, d = '') => new URLSearchParams(location.search).get(k) || d;
  function urlSet(obj) {
    const p = new URLSearchParams(location.search);
    Object.entries(obj).forEach(([k, v]) => { if (v === '' || v == null || v === false) p.delete(k); else p.set(k, v === true ? '1' : v); });
    p.delete('as');
    history.replaceState(null, '', `${location.pathname}${p.toString() ? '?' + p : ''}${location.hash}`);
  }
  function inRange(f, hours) {
    if (!f || (!f.from && !f.to)) return true;
    if (hours == null) return false;
    const t = Date.now() - hours * 3600000;
    if (f.from && t < new Date(f.from + 'T00:00:00').getTime()) return false;
    if (f.to && t > new Date(f.to + 'T23:59:59.999').getTime()) return false;
    return true;
  }
  const PRESETS = [['today', 'Сегодня', 0, 0], ['yesterday', 'Вчера', 1, 1], ['7', '7 дней', 6, 0], ['30', '30 дней', 29, 0]];
  const ruDay = (iso) => (iso ? iso.split('-').reverse().join('.') : '');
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
      chip: () => (f.from || f.to ? { text: `${fields.find((x) => x[0] === f.field)[1]}: ${f.from ? `с ${ruDay(f.from)}` : ''}${f.to ? ` по ${ruDay(f.to)}` : ''}`, clear: () => { f.from = ''; f.to = ''; commit(); } } : null),
    };
  }
  function chipsRow(el, chips, clearAll) {
    const list = chips.filter(Boolean);
    el.innerHTML = list.length ? `${list.map((c, i) => `<span class="fchip">${esc(c.text)}<button type="button" data-chip="${i}" aria-label="Снять фильтр">×</button></span>`).join('')}<button type="button" class="btn sm ghost" data-chip-all>Сбросить все</button>` : '';
    el.querySelectorAll('[data-chip]').forEach((b) => b.onclick = () => list[+b.dataset.chip].clear());
    const all = el.querySelector('[data-chip-all]'); if (all) all.onclick = clearAll;
  }

  window.APP = {
    D, load, save, refresh, user, userById, cat, quote, lineById, responsibleRsg, shortName, ropOf, isRsg, ROLE_SHORT,
    STATUS, OPEN, appeal, openAppeal, lineState, unmatchedLines, allowedActions, ACTION_LABEL, act, actionButtons, runAction, answerPanel, bindAnswer, threadHtml,
    esc, money, age, hoursOfTs, fmtDate, fmtShort, fmtDay, createdH, lastH, ICON, badge, vipBadge, quoteStatusBadge, statusBadge, holderLine,
    quoteAmount, readiness, requestBlock, toast, renderTopbar, urlGet, urlSet, inRange, dateRangeControl, chipsRow,
  };
})();

/* Демо-данные прототипа. Клиенты, люди, номера и цены выдуманы. */
(function () {
  const ROLES = {
    communicator: 'Инженер по продажам (МК)',
    sales_head: 'Руководитель отдела продаж (РОП)',
    estimator_lead: 'Руководитель сметной группы (РСГ)',
    estimator_head: 'Руководитель сметного отдела (РСО)',
    procurement: 'Снабжение',
  };

  // ── Категории (реальные названия категорий Nova) ──
  const CATEGORIES = [
    { id: 'c1', name: 'Соединительные части и детали трубопровода', pool: ['Отвод 90° 89х3,5 ст.20', 'Переход К 108х4-57х3', 'Тройник 57х3,5 ГОСТ 17376', 'Заглушка эллиптическая 159х6', 'Отвод 45° 219х6 09Г2С'] },
    { id: 'c2', name: 'Фланцы', pool: ['Фланец 1-100-16 ст.20 ГОСТ 33259', 'Фланец плоский Ду50 Ру16', 'Фланец воротник. Ду150 Ру25 09Г2С исп.Е', 'Фланец 11-80-40 ст.20'] },
    { id: 'c3', name: 'Фитинги резьбовые', pool: ['Муфта латунь 1" ВР-ВР', 'Ниппель 3/4" НР-НР', 'Угольник 1/2" оцинк.', 'Сгон Ду25 с контргайкой'] },
    { id: 'c4', name: 'Краны шаровые ручные', pool: ['Кран шаровой 11б27п1 Ду25', 'Кран шар. фланц. Ду80 Ру16 ст.', 'КШ стальной под приварку Ду100', 'Кран шар. 3/4" ВР бабочка'] },
    { id: 'c5', name: 'Клапаны обратные', pool: ['Клапан обратный 16ч10п Ду65', 'Клапан обратный межфл. Ду100 двустворч.', 'Клапан обратный пружинный 1"'] },
    { id: 'c6', name: 'Задвижки клиновые ручные', pool: ['Задвижка 30с41нж Ду150 Ру16', 'Задвижка 30ч6бр Ду80', 'Задвижка 30с15нж Ду100 Ру40'] },
    { id: 'c7', name: 'Электродвигатели', pool: ['Эл.двигатель АИР100L4 4кВт 1500об', 'Двигатель 5АИ132М2 11кВт IM1081', 'Электродвигатель АИР80В2 2,2кВт лапы'] },
    { id: 'c8', name: 'Насосы', pool: ['Насос вертикальный многоступ. 10 м3/ч 60м', 'Насос К 80-50-200 с дв. 15кВт', 'Насос циркуляционный 32-80 180мм'] },
    { id: 'c9', name: 'Датчики', pool: ['Датчик давления 0-16 бар 4-20мА G1/2', 'Термопреобразователь ТСМ-50М L=120', 'Реле протока лопастное 1"'] },
    { id: 'c10', name: 'Манометры', pool: ['Манометр ДМ02-100 0-1,6МПа', 'Мановакуумметр МВП-100 -0,1..0,5', 'Манометр с глицерином 63мм 0-10бар'] },
    { id: 'c11', name: 'Болты', pool: ['Болт М16х70 ГОСТ 7798 кл.пр. 8.8', 'Болт М20х90 оцинк.', 'Шпилька М24х150 ст.35'] },
    { id: 'c12', name: 'Инструмент', pool: ['Ключ трубный рычажный №3', 'Набор головок 1/2" 24 пр.', 'Труборез роликовый 10-60мм'] },
  ];

  // ── Люди (выдуманы) ──
  const USERS = [
    { id: 'mk1', name: 'Соколова Анна', role: 'communicator', dept: 'd1' },
    { id: 'mk2', name: 'Ким Денис', role: 'communicator', dept: 'd1' },
    { id: 'mk3', name: 'Лебедев Илья', role: 'communicator', dept: 'd1' },
    { id: 'mk4', name: 'Орлова Татьяна', role: 'communicator', dept: 'd2' },
    { id: 'mk5', name: 'Нуриев Руслан', role: 'communicator', dept: 'd2' },
    { id: 'mk6', name: 'Фомина Елена', role: 'communicator', dept: 'd2' },
    { id: 'rop1', name: 'Воронцов Сергей', role: 'sales_head', dept: 'd1' },
    { id: 'rop2', name: 'Белова Марина', role: 'sales_head', dept: 'd2' },
    { id: 'rsg1', name: 'Гусев Алексей', role: 'estimator_lead', responsibleFor: ['c1', 'c2', 'c3', 'c11'] },
    { id: 'rsg2', name: 'Захарова Наталья', role: 'estimator_lead', responsibleFor: ['c4', 'c5', 'c6'] },
    { id: 'rsg3', name: 'Медведев Павел', role: 'estimator_lead', responsibleFor: ['c7', 'c8', 'c9', 'c10', 'c12'] },
    { id: 'rso1', name: 'Кравец Ольга', role: 'estimator_head' },
    { id: 'snab1', name: 'Тихонов Андрей', role: 'procurement' },
  ];
  const DEPTS = { d1: 'Отдел продаж 1', d2: 'Отдел продаж 2' };

  const REASONS = {
    to_estimator_synonym: { label: 'нужен синоним (заглушка)', group: 'card', w: 126 },
    to_estimator_supplier_cabinet: { label: 'нужен кабинет поставщика', group: 'supplier', w: 80 },
    supplier_answer_unused: { label: 'поставщик ответил, цену из ответа взять нельзя — позиция сметчику', group: 'supplier', w: 29 },
    supplier_wait_timeout: { label: 'поставщик не ответил в срок — позиция сметчику', group: 'wait', w: 21 },
    no_term: { label: 'нет срока поставки — позиция сметчику', group: 'wait', w: 12 },
    to_estimator_assembly: { label: 'клиенту нужно несколько товаров вместе', group: 'complex', w: 7 },
    stale_hold: { label: 'зависла за ИИ, возвращена', group: 'fail', w: 5 },
    low_confidence: { label: 'уверенность ниже порога', group: 'unsure', w: 5 },
    supplier_out: { label: 'нет у поставщика — счёт оплачен', group: 'supply', w: 0 },
    unit_mismatch: { label: 'единицы запроса и товара не совпадают, пересчёта нет — позиция сметчику', group: 'unsure', w: 1 },
    models_down: { label: 'все модели стоят — отдана сметчикам', group: 'fail', w: 1 },
    price_refused: { label: 'цена не подтверждена при записи', group: 'supplier', w: 1 },
    to_estimator_unread_file: { label: 'вопрос клиенту не отправлен: его файл не прочитан, ответ может быть в нём', group: 'complex', w: 1 },
  };
  const REASON_GROUPS = {
    card: { label: 'Нет карточки / синонима', color: 'violet', hint: 'Товар есть по смыслу, но ИИван не нашёл его в каталоге под этим названием' },
    supplier: { label: 'Нужна цена поставщика', color: 'blue', hint: 'Нужен кабинет поставщика или ручной разбор его ответа' },
    wait: { label: 'Нет ответа / срока', color: 'amber', hint: 'Поставщик не ответил или не назвал срок' },
    unsure: { label: 'ИИван не уверен', color: 'gray', hint: 'Есть кандидат, но уверенность ниже порога' },
    complex: { label: 'Сложная позиция', color: 'gray', hint: 'Комплект, разбивка или непрочитанный файл' },
    fail: { label: 'Сбой ИИ', color: 'red', hint: 'Технический сбой — позицию вернули людям' },
    supply: { label: 'Нет у поставщика', color: 'red', hint: 'Счёт оплачен, подобранного товара у поставщика нет — нужна замена' },
  };

  const QUOTE_STATUS = { draft: 'Черновик', review: 'На проверку', sent: 'Отправлен', opened: 'Открыт', paid: 'Оплачен' };
  const QUOTE_STATUS_COLOR = { draft: 'gray', review: 'amber', sent: 'blue', opened: 'blue', paid: 'green' };

  // ── Детерминированный генератор ──
  let seed = 20261202;
  function rnd() { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  function weighted(obj) { const e = Object.entries(obj); const total = e.reduce((s, [, v]) => s + v.w, 0); let r = rnd() * total; for (const [k, v] of e) { r -= v.w; if (r <= 0) return k; } return e[0][0]; }

  const CLIENTS = ['ООО «ТеплоМонтажСервис»', 'АО «СевЗапЭнергоРемонт»', 'ООО «ГидроТехКомплект»', 'ООО «Промвентиляция»', 'АО «Водоканал-Инжиниринг»', 'ООО «СтройТрубоПровод»', 'ООО «Альфа-Насос»', 'ООО «ТехноКлимат»', 'ООО «ЭнергоСнаб-М»', 'ПАО «Котельный завод»', 'ООО «ИнжТеплоСеть»', 'ООО «НефтеМашСервис»', 'ООО «АкваТрейд»', 'АО «ТЭЦ-Сервис»', 'ООО «МонтажПромСтрой»', 'ООО «ВентСистемы»', 'ООО «Ресурс-Пром»', 'ООО «ГазТехМонтаж»'];
  const VIP_CLIENTS = new Set(['ООО «ТеплоМонтажСервис»', 'ПАО «Котельный завод»', 'АО «ТЭЦ-Сервис»', 'АО «Водоканал-Инжиниринг»']);
  const inn = () => '77' + String(int(10000000, 99999999));
  // Ценовые диапазоны и бренды по категориям — чтобы болт не стоил как насос
  const PRICE = { c1: [180, 6500, ['ГОСТ', 'Nova', 'ДетальПром']], c2: [450, 14000, ['ГОСТ', 'Nova', 'ФланцСтрой']], c3: [60, 900, ['Valtec', 'Nova', 'Termoline']], c4: [900, 38000, ['Nova', 'ПромАрм', 'Broen']], c5: [1400, 26000, ['Zetkama', 'Nova', 'ПромАрм']], c6: [9000, 120000, ['ПромАрм', 'Nova', 'Zetkama']], c7: [14000, 95000, ['ВЭМЗ', 'Nova', 'Элком']], c8: [18000, 240000, ['Grundfos', 'Nova', 'ГМС']], c9: [2400, 21000, ['WIKA', 'Nova', 'Овен']], c10: [600, 4800, ['WIKA', 'Nova', 'Росма']], c11: [12, 140, ['ГОСТ', 'Nova', 'Крепёж-Комплект']], c12: [700, 9500, ['Зубр', 'Nova', 'Kraftool']] };
  const UNITS = ['шт', 'шт', 'шт', 'м', 'компл'];

  // Каталог для поиска РСГ: по 6 товаров на категорию
  const CATALOG = [];
  CATEGORIES.forEach((c) => {
    c.pool.forEach((n, i) => {
      [0, 1].forEach((k) => {
        const [lo, hi, brands] = PRICE[c.id];
        CATALOG.push({ id: `p-${c.id}-${i}-${k}`, categoryId: c.id, name: `${n} ${brands[(i + k) % brands.length]}`, sku: `${c.id.toUpperCase()}-${int(1000, 9999)}`, price: int(lo, hi), stock: rnd() < 0.55 ? int(1, 120) : 0, term: rnd() < 0.5 ? 'склад' : `${int(3, 25)} раб. дн.` });
      });
    });
  });

  const mks = USERS.filter((u) => u.role === 'communicator');
  const QUOTES = [];

  // Сценарный счёт — фиксированный
  const scenario = {
    id: 'q-scn', number: 'С-2612-0457', client: 'ООО «ТеплоМонтажСервис»', inn: '7714123456', vip: true, mkId: 'mk1', status: 'draft',
    createdHoursAgo: 120, lines: [],
  };
  const scnLines = [
    ['c1', 'Отвод 90° 89х3,5 ст.20', 40, 'шт', 'ai'],
    ['c1', 'Переход К 108х4-57х3', 12, 'шт', 'ai'],
    ['c2', 'Фланец 1-100-16 ст.20 ГОСТ 33259', 24, 'шт', 'ai'],
    ['c2', 'Фланец воротн. Ду150 Ру25 09Г2С исп.Е (под линзу)', 8, 'шт', null, 'to_estimator_synonym', 101],
    ['c11', 'Болт М16х70 ГОСТ 7798 кл.пр. 8.8', 192, 'шт', 'ai'],
    ['c5', 'Клапан обратный межфл. Ду100 двустворч. EPDM', 4, 'шт', null, 'low_confidence', 49],
    ['c4', 'Кран шар. фланц. Ду80 Ру16 ст.', 6, 'шт', 'estimator'],
    ['c10', 'Манометр ДМ02-100 0-1,6МПа', 10, 'шт', 'ai'],
    ['c3', 'Сгон Ду25 с контргайкой', 20, 'шт', 'ai'],
    ['c6', 'Задвижка 30с15нж Ду100 Ру40', 2, 'шт', null, 'no_term', 30],
    ['c8', 'Насос циркуляционный 32-80 180мм + комплект присоединения', 1, 'компл', null, 'to_estimator_assembly', 26],
  ];
  scnLines.forEach(([cat, raw, qty, unit, by, reason, hours], i) => {
    scenario.lines.push(mkLine(scenario, i + 1, cat, raw, qty, unit, by, reason, hours));
  });
  // Строка 10 — уже запрошена у поставщика (ждём срок), строка 11 — в очереди сметчиков
  Object.assign(scenario.lines[9], { flow: 'supplier', flowHours: 20 });
  Object.assign(scenario.lines[10], { flow: 'queue', flowHours: 6 });
  QUOTES.push(scenario);

  function mkLine(q, n, cat, raw, qty, unit, by, reason, hours) {
    const id = `${q.id}-l${n}`;
    if (by) {
      const p = CATALOG.find((x) => x.categoryId === cat && raw.startsWith(x.name.split(' ').slice(0, 2).join(' '))) || pick(CATALOG.filter((x) => x.categoryId === cat));
      return { id, n, categoryId: cat, raw, qty, unit, matched: { name: p.name, sku: p.sku, price: p.price, stock: p.stock, term: p.term, by } };
    }
    const line = { id, n, categoryId: cat, raw, qty, unit, matched: null, reason, laneHours: hours };
    if (reason === 'low_confidence' || reason === 'unit_mismatch' || (reason === 'to_estimator_synonym' && rnd() < 0.5)) {
      const cand = pick(CATALOG.filter((x) => x.categoryId === cat));
      line.aiVariant = { name: cand.name, sku: cand.sku, price: cand.price, confidence: reason === 'low_confidence' ? 0.58 : +(0.35 + rnd() * 0.3).toFixed(2) };
    }
    return line;
  }

  // Остальные счета
  for (let i = 0; i < 38; i++) {
    const q = {
      id: `q${i}`, number: `С-26${i % 3 ? '11' : '12'}-${String(101 + i * 23).padStart(4, '0')}`,
      client: CLIENTS[i % CLIENTS.length], inn: inn(), vip: VIP_CLIENTS.has(CLIENTS[i % CLIENTS.length]), mkId: pick(mks).id,
      status: pick(['draft', 'draft', 'opened', 'opened', 'sent', 'review']), createdHoursAgo: int(10, 400), lines: [],
    };
    const total = int(3, 26);
    const unmatchedCount = Math.min(total - 1, rnd() < 0.6 ? int(1, 2) : int(3, 6));
    const unmatchedAt = new Set();
    while (unmatchedAt.size < unmatchedCount) unmatchedAt.add(int(1, total));
    const mainCat = pick(CATEGORIES).id;
    for (let n = 1; n <= total; n++) {
      const cat = rnd() < 0.5 ? mainCat : pick(CATEGORIES).id;
      const c = CATEGORIES.find((x) => x.id === cat);
      const raw = pick(c.pool);
      const qty = int(1, 60);
      const unit = pick(UNITS);
      if (unmatchedAt.has(n)) q.lines.push(mkLine(q, n, cat, raw, qty, unit, null, weighted(REASONS), int(3, 230)));
      else q.lines.push(mkLine(q, n, cat, raw, qty, unit, rnd() < 0.8 ? 'ai' : 'estimator'));
    }
    // Счёт создан раньше, чем первая позиция попала к МК
    q.createdHoursAgo = Math.max(...q.lines.filter((l) => !l.matched).map((l) => l.laneHours)) + int(2, 48);
    QUOTES.push(q);
  }

  // Где позиция сейчас: у МК (lane), запрошена у поставщика (supplier), в очереди на подбор (queue).
  // Детерминированно по номеру строки, чтобы не сдвигать остальные демо-данные.
  QUOTES.filter((q) => q.id !== 'q-scn').forEach((q, qi) => q.lines.forEach((l) => {
    if (l.matched || l.flow) return;
    const g = REASONS[l.reason].group, k = (qi * 7 + l.n) % 5;
    if ((g === 'supplier' || g === 'wait') && k === 0) Object.assign(l, { flow: 'supplier', flowHours: Math.max(1, Math.round(l.laneHours / 3)) });
    else if ((g === 'complex' || g === 'card' || g === 'fail') && k === 1) Object.assign(l, { flow: 'queue', flowHours: Math.max(1, Math.round(l.laneHours / 4)) });
  }));

  // Уже существующие обращения (версия 3: переписка + эскалация к РОП). Время — в часах назад от открытия страницы.
  const SEED_APPEALS = {};
  const T = (h) => Date.now() - h * 3600000;
  const rsgFor = (catId) => USERS.find((u) => u.role === 'estimator_lead' && u.responsibleFor.includes(catId)) || USERS.find((u) => u.id === 'rsg1');
  const ropFor = (mkId) => USERS.find((u) => u.role === 'sales_head' && u.dept === USERS.find((x) => x.id === mkId).dept);
  const pool = QUOTES.filter((q) => q.id !== 'q-scn');
  const unm = pool.flatMap((q) => q.lines.filter((l) => !l.matched && !l.flow).map((l) => ({ q, l })));
  const mat = pool.flatMap((q) => q.lines.filter((l) => l.matched).map((l) => ({ q, l })));
  const ASK = ['Клиент ждёт до пятницы, позиция ключевая. Подберите, пожалуйста.', 'Синонима нет, у поставщика артикул другой — что ставим?', 'Нужен аналог, оригинал снят с производства.', 'Клиент сомневается в подборе — проверьте, подходит ли.'];
  function seedAppeal(x, status, h, ask) {
    const { q, l } = x, rsg = rsgFor(l.categoryId), a = { itemId: l.id, quoteId: q.id, status, createdAt: T(h), updatedAt: T(Math.max(0.5, h - 2)), by: q.mkId, thread: [{ by: q.mkId, role: 'communicator', kind: 'comment', text: ask, at: T(h) }], rev: 1 };
    if (status !== 'waiting') { a.rsgId = rsg.id; a.takenAt = T(h - 1); a.thread.push({ by: rsg.id, role: 'estimator_lead', kind: 'system', text: 'взял в работу', at: T(h - 1) }); }
    if (['answered', 'escalated', 'closed'].includes(status)) {
      const prod = pick(CATALOG.filter((c) => c.categoryId === l.categoryId));
      a.answeredAt = T(h - 2);
      a.thread.push({ by: rsg.id, role: 'estimator_lead', kind: 'answer', text: 'Точного нет, предлагаю этот аналог — по размерам и давлению совпадает.', product: { name: prod.name, sku: prod.sku, price: prod.price, term: prod.term, stock: prod.stock }, at: T(h - 2) });
    }
    if (status === 'escalated') {
      const rop = ropFor(q.mkId);
      a.escalatedAt = T(h - 3); a.escalatedBy = q.mkId; a.ropId = rop.id;
      a.thread.push({ by: q.mkId, role: 'communicator', kind: 'escalation', text: 'Аналог клиенту не подходит, нужен оригинал — РСГ третий день не отвечает на уточнение.', at: T(h - 3) });
    }
    if (status === 'closed') { a.closedAt = T(h - 3); a.closedBy = q.mkId; a.thread.push({ by: q.mkId, role: 'communicator', kind: 'system', text: 'вопрос решён', at: T(h - 3) }); }
    SEED_APPEALS[l.id] = a;
  }
  [['waiting', 30], ['waiting', 52], ['waiting', 8], ['waiting', 75], ['taken', 20], ['taken', 44], ['answered', 26], ['answered', 60], ['escalated', 96], ['escalated', 70], ['closed', 120]]
    .forEach(([st, h], i) => seedAppeal(unm[i * 3 + 1], st, h, ASK[i % ASK.length]));
  // Обращения и по уже подобранным строкам — «проверить подбор»
  seedAppeal(mat[5], 'waiting', 12, 'Клиент спрашивает, точно ли это исполнение подходит под его давление. Проверьте подбор.');
  seedAppeal(mat[17], 'answered', 34, 'ИИван поставил аналог — клиент просит оригинальный бренд. Есть у нас?');

  // Оплаченные счета: всё подобрано, но у поставщика пропал товар (сигнал снабжения)
  const SEED_MARKS = {};
  function paidQuote(id, number, client, mkId, specs, outIdx, outHours, markBy, how, note) {
    const q = { id, number, client, inn: inn(), vip: VIP_CLIENTS.has(client), mkId, status: 'paid', createdHoursAgo: outHours + int(48, 200), lines: [] };
    specs.forEach(([cat, raw, qty, unit], i) => q.lines.push(mkLine(q, i + 1, cat, raw, qty, unit, 'ai')));
    outIdx.forEach((i) => { SEED_MARKS[q.lines[i].id] = { by: markBy, role: USERS.find((u) => u.id === markBy).role, how, note, hoursAgo: outHours }; });
    QUOTES.push(q);
    return q;
  }
  paidQuote('q-paid', 'С-2611-0388', 'АО «ТЭЦ-Сервис»', 'mk1', [
    ['c6', 'Задвижка 30с41нж Ду150 Ру16', 4, 'шт'],
    ['c2', 'Фланец 1-100-16 ст.20 ГОСТ 33259', 8, 'шт'],
    ['c4', 'Кран шар. фланц. Ду80 Ру16 ст.', 6, 'шт'],
    ['c11', 'Болт М16х70 ГОСТ 7798 кл.пр. 8.8', 64, 'шт'],
    ['c10', 'Манометр ДМ02-100 0-1,6МПа', 4, 'шт'],
  ], [2], 20, 'snab1', 'mail', 'Поставщик: модель снята с производства, остатков нет.');
  const p2 = paidQuote('q-paid2', 'С-2611-0412', 'ООО «НефтеМашСервис»', 'mk4', [
    ['c8', 'Насос К 80-50-200 с дв. 15кВт', 2, 'шт'],
    ['c7', 'Эл.двигатель АИР100L4 4кВт 1500об', 2, 'шт'],
    ['c9', 'Датчик давления 0-16 бар 4-20мА G1/2', 6, 'шт'],
  ], [0], 30, 'mk4', 'call', 'Поставщик по телефону: ближайшая партия через 10 недель.');
  paidQuote('q-paid3', 'С-2611-0431', 'ПАО «Котельный завод»', 'mk2', [
    ['c5', 'Клапан обратный 16ч10п Ду65', 10, 'шт'],
    ['c1', 'Отвод 90° 89х3,5 ст.20', 120, 'шт'],
  ], [0], 7, 'snab1', 'cabinet', 'В кабинете поставщика позиция недоступна к заказу.');
  // Оплаченный счёт: поставщик не может отгрузить — коммуникатор обратился к РСГ (та же кнопка, любая строка)
  seedAppeal({ q: p2, l: p2.lines[0] }, 'waiting', 26, 'Счёт оплачен, клиент ждёт отгрузку, а поставщик снял модель с производства. Нужна замена.');

  // Заявка-основание счёта — как в Nova (QuoteSourceRequestPanel): канал, от, получено, тема, текст, вложения
  const NAMES = ['Петренко Игорь', 'Смирнова Ольга', 'Ахметов Марат', 'Кузнецов Дмитрий', 'Волкова Ирина', 'Зайцев Олег'];
  const translit = (s) => s.toLowerCase().replace(/[^а-яa-z]/g, '').split('').map((c) => ({ а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' }[c] || c)).join('');
  QUOTES.forEach((q, i) => {
    const person = NAMES[i % NAMES.length];
    const domain = translit(q.client.replace(/^(ООО|АО|ПАО)\s*/, '')).slice(0, 14) || 'client';
    const channel = q.id === 'q-scn' ? 'mail' : pick(['mail', 'mail', 'mail', 'manual', 'call']);
    const lines = q.lines.map((l, k) => `${k + 1}. ${l.raw} — ${l.qty} ${l.unit}`).join('\n');
    q.request = {
      channel,
      from: channel === 'mail' ? `${person} <${translit(person.split(' ')[0])}@${domain}.ru>` : person,
      subject: channel === 'mail' ? pick(['Запрос КП', 'Заявка на поставку', 'Прошу счёт', 'КП по объекту']) + ` — ${q.client.replace(/«|»/g, '')}` : '',
      receivedHoursAgo: q.createdHoursAgo + int(1, 30),
      body: `Добрый день!\n\nПросим выставить счёт на следующие позиции:\n${lines}\n\nДоставка до склада, Москва. Оплата по факту счёта.\n\nС уважением,\n${person}\n${q.client}`,
      attachments: rnd() < 0.6 ? [pick(['Спецификация.xlsx', 'Заявка.pdf', 'Опросный_лист.pdf', 'Ведомость_материалов.xlsx'])].concat(rnd() < 0.3 ? ['Фото_шильдика.jpg'] : []) : [],
      byCommunicator: channel !== 'mail',
    };
  });
  // Сценарный счёт: в письме есть то, без чего строку 4 не подобрать — это РСГ и должен видеть
  Object.assign(QUOTES.find((q) => q.id === 'q-scn').request, {
    subject: 'Заявка на поставку — котельная, ТеплоМонтажСервис',
    body: 'Добрый день!\n\nДля реконструкции котельной просим выставить счёт:\n1. Отвод 90° 89х3,5 ст.20 — 40 шт\n2. Переход К 108х4-57х3 — 12 шт\n3. Фланец 1-100-16 ст.20 ГОСТ 33259 — 24 шт\n4. Фланец воротн. Ду150 Ру25 09Г2С исп.Е (под линзу) — 8 шт\n5. Болт М16х70 ГОСТ 7798 кл.пр. 8.8 — 192 шт\n6. Клапан обратный межфл. Ду100 двустворч. EPDM — 4 шт\n7. Кран шар. фланц. Ду80 Ру16 ст. — 6 шт\n8. Манометр ДМ02-100 0-1,6МПа — 10 шт\n9. Сгон Ду25 с контргайкой — 20 шт\n\nПо п.4: среда — пар, 250 °C, ответные фланцы у нас уже стоят по ГОСТ 33259 исп. Е, нужна пара под линзовое уплотнение. Аналог по ГОСТ 12821 не подойдёт.\nПо п.6: вода, до 90 °C, монтаж между фланцами Ру16.\n\nСрок — до конца месяца. Спецификация во вложении.\n\nС уважением,\nПетренко Игорь\nООО «ТеплоМонтажСервис»',
    attachments: ['Спецификация_котельная.xlsx', 'Схема_узла_п4.pdf'],
  });

  window.DEMO = { ROLES, CATEGORIES, USERS, DEPTS, REASONS, REASON_GROUPS, QUOTE_STATUS, QUOTE_STATUS_COLOR, CATALOG, QUOTES, SEED_APPEALS, SEED_MARKS };
})();

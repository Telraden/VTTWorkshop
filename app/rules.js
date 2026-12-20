import { G$, reg } from './reg.js';
import { HTM, $, askText, clone, esc, h, icon, sign, toast, uid, askOk } from './util.js';
import { dlgOpen, dlgClose, dlgBack } from './util-base.js';
import { Sys } from './systems.js';

import { Net } from './data-io.js';
import { need } from './lazy.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Rules: () => Rules });
// Движок элементов, пакеты контента, компендиум (Ctrl+Q), выборы и опции персонажа.
// Идея «все — элементы с правилами» взята как принцип; код и формат свои.
// VTT Workshop © Sardor Isakhodjaev
const Rules = (() => {
  // ---------- пакеты ----------
  let packs = [],
    off = [],
    hb = [],
    loaded = false,
    UD = {}; // свои описания записей библиотек: { системаId: { ref: текст } }
  const MINE = 'my-homebrew';
  const TYPES = {
    stunt: 'Трюк',
    feature: 'Особенность',
    spell: 'Заклинание',
    item: 'Предмет',
    skill: 'Навык',
    race: 'Раса',
    racestunt: 'Трюк расы',
    consequence: 'Последствие',
    rule: 'Правило',
    lore: 'Лор',
    trait: 'Черта',
    technique: 'Техника',
  };
  async function load() {
    packs = (await api.kvGet('packs', [])) || [];
    off = (await api.kvGet('packs-off', [])) || [];
    UD = (await api.kvGet('udesc', null)) || {};
    try {
      hb = ((await api.hbList()) || []).map(p =>
        p.error
          ? { id: 'hb:' + p.file, name: p.file, error: p.error, elements: [], folder: true }
          : { ...p, id: p.id || 'hb:' + p.file, folder: true }
      );
    } catch (e) {
      hb = [];
    }
    if (!packs.some(p => p.id === MINE))
      packs.unshift({ format: 'vtt-pack', id: MINE, name: 'Мои правила', system: 'fom2', version: '1', author: '', elements: [] });
    // старое название своего пакета — показывается по-новому (сам пакет и его id не меняются)
    const mine = packs.find(p => p.id === MINE);
    if (mine && mine.name === 'Мой хоумбрю') mine.name = 'Мои правила';
    loaded = true;
  }
  const savePacks = () => api.kvSet('packs', packs);
  const all = () => [...packs, ...hb];
  const enabled = sysId => all().filter(p => !off.includes(p.id) && !p.error && (!p.system || !sysId || p.system === sysId));
  // книга правил системы как встроенный пакет (только чтение)
  function book(S) {
    if (!S) return [];
    {
      const E = Sys.eng(S);
      if (E && E.book) return E.book(S);
    }
    const L = [],
      b = (type, name, text, more = {}) =>
        L.push({
          id: type + ':' + name,
          ref: `book/${type}:${name}`,
          type,
          name,
          text: text || '',
          packId: 'book',
          packName: S.source || 'Книга правил',
          book: true,
          ...more,
        });
    S.skills.forEach(s =>
      b(
        'skill',
        s.name,
        [s.info && s.info.intro, ...((s.info && s.info.acts) || []).map(a => `${a[0]}: ${a[1]}`)].filter(Boolean).join('\n'),
        { school: !!s.school }
      )
    );
    S.races.forEach(r => {
      b(
        'race',
        r.name,
        'Связанные навыки: ' + r.skills.join(', ') + (r.mandatoryOne ? '\nОбязательно одно из: ' + r.mandatoryOne.join(', ') : '')
      );
      r.stunts.forEach(st => b('racestunt', st.name, st.text, { race: r.name }));
    });
    Object.entries(S.stunts.examples || {}).forEach(([k, l]) => l.forEach(st => b('stunt', st.name, st.text, { skill: k })));
    (S.extraStunts || []).forEach(st => b('stunt', st.name, st.text, { skill: '' }));
    (S.consequences || []).forEach(q => b('consequence', q.name, `Емкость ${q.value}.`));
    // знаки рождения: id записи — id знака, чтобы попап описания находил его по кнопке выбора (data-sign)
    (S.signs || []).forEach(g =>
      b('rule', g.name, [g.text, g.invoke && 'Призыв. ' + g.invoke, g.compel && 'Навязывание. ' + g.compel].filter(Boolean).join('\n'), {
        id: g.id,
        ref: 'book/sign:' + g.id,
        sub: 'Знак рождения',
        props: [
          ['Вид', g.kind || ''],
          ['Сезон', g.season || ''],
          ['Подданные', g.charges || ''],
        ],
      })
    );
    return L;
  }
  function elements(S) {
    const out = book(S);
    if (typeof G$.Lore !== 'undefined') out.push(...G$.Lore.entries(S && S.id));
    enabled(S && S.id).forEach(p =>
      (p.elements || []).filter(e => e.name).forEach(e => out.push({ ...e, ref: p.id + '/' + e.id, packId: p.id, packName: p.name }))
    );
    return out;
  }
  const find = (S, ref) => elements(S).find(e => e.ref === ref || e.name === ref);

  // ---------- элементы персонажа ----------
  const list = d => d.elements || [];
  const snapshot = e => {
    const { ref, packId, packName, ...rest } = e;
    return { ...clone(rest), packName };
  };
  function add(S, d, e, from = null, ri = null) {
    d.elements = d.elements || [];
    const inst = { uid: uid(), ref: e.ref, from, ri, el: snapshot(e) };
    d.elements.push(inst);
    (e.rules || []).forEach((r, i) => {
      if (r.grant) {
        const g = find(S, r.grant);
        if (g) add(S, d, g, inst.uid, i);
      }
    });
    return inst;
  }
  function remove(d, id) {
    const kill = new Set([id]);
    let grow = true;
    while (grow) {
      grow = false;
      list(d).forEach(i => {
        if (i.from && kill.has(i.from) && !kill.has(i.uid)) {
          kill.add(i.uid);
          grow = true;
        }
      });
    }
    d.elements = list(d).filter(i => !kill.has(i.uid));
  }
  function rows(d, key) {
    const out = [];
    list(d).forEach(i =>
      (i.el.rules || []).forEach(r => {
        if (r.stat === key && Number(r.add)) out.push([i.el.name, Number(r.add)]);
      })
    );
    return out;
  }
  const sum = (d, key) => rows(d, key).reduce((a, [, n]) => a + n, 0);
  // незакрытые выборы: правило select, у которого выбрано меньше, чем нужно
  function open(d) {
    const out = [];
    list(d).forEach(i =>
      (i.el.rules || []).forEach((r, ri) => {
        if (!r.select) return;
        const have = list(d).filter(x => x.from === i.uid && x.ri === ri).length,
          need = Number(r.select.count) || 1;
        if (have < need) out.push({ inst: i, ri, rule: r, have, need });
      })
    );
    return out;
  }
  function candidates(S, d, sel) {
    const taken = new Set(list(d).map(i => i.ref));
    return elements(S).filter(
      e =>
        (!sel.type || e.type === sel.type) &&
        (!sel.tag || (e.tags || []).includes(sel.tag)) &&
        !taken.has(e.ref) &&
        ['stunt', 'feature', 'rule', 'spell', 'item'].includes(e.type)
    );
  }
  // что можно менять правилом: ключи для FoM2
  function statKeys(S) {
    if (!S.skills || !S.resources) return [['refresh', '—']];
    const out = S.skills.map(s => ['skill:' + s.name, 'Навык: ' + s.name]);
    Object.entries(S.resources).forEach(([k, r]) => out.push(['res:' + k, 'Ресурс: ' + r.name]));
    out.push(['refresh', 'Обновление']);
    [
      ['phys', 'физическая'],
      ['magic', 'магическая'],
      ['fire', 'от огня'],
      ['cold', 'от холода'],
      ['poison', 'от яда'],
    ].forEach(([k, n]) => out.push(['armor:' + k, 'Защита ' + n]));
    return out;
  }
  const statName = (S, k) => (statKeys(S).find(x => x[0] === k) || [k, k])[1];
  function ruleText(S, r) {
    if (r.stat) return `${statName(S, r.stat)} ${sign(Number(r.add) || 0)}`;
    if (r.grant) {
      const g = find(S, r.grant);
      return `Дает: ${g ? g.name : r.grant.replace(/^.*\//, '')}`;
    }
    if (r.select)
      return `Выбор: ${r.select.count || 1} × ${TYPES[r.select.type] || 'любое'}${r.select.tag ? ' с меткой «' + r.select.tag + '»' : ''}`;
    return '';
  }

  // ---------- окно ----------
  // окно: роль dialog и aria-modal, имя по заголовку, Tab внутри окна, фон недоступен, после закрытия фокус — туда,
  // где он был при открытии (dlgOpen в util-base.js). Новое окно вместо открытого возвращает фокус туда же, куда вернуло бы прежнее
  function modal(html, cls = '') {
    const old = $('#mdl'),
      back = old ? dlgBack(old) : undefined;
    close(true);
    const m = h('<div class="mdl" id="mdl"></div>');
    m.innerHTML = `<div class="mdl-b ${cls}"><button type="button" class="x mdl-x" data-mclose="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button>${html}</div>`;
    document.body.appendChild(m);
    const box = m.firstElementChild;
    dlgOpen(m, box, back ? { back } : {});
    // фокус — в окно (читалка объявит его по заголовку); поле или кнопку окна потом фокусирует тот, кто его открыл
    box.tabIndex = -1;
    box.focus({ preventScroll: true });
    m.addEventListener('pointerdown', e => {
      if (e.target === m) close();
    });
    return m.firstElementChild;
  }
  // quiet — окно сменяется другим: фокус никуда не переносится
  function close(quiet) {
    const m = $('#mdl');
    if (!m) return;
    const a = m._anchor;
    m.remove();
    // малое окно возвращает фокус кнопке, которая его открыла: с клавиатуры можно продолжать с того же места
    dlgClose(m, quiet === true ? false : a && a.isConnected ? a : null);
  }
  // ---------- малое окно у кнопки ----------
  // Вместо большого окна посреди экрана: без затемнения, рядом с кнопкой, которая его открыла. Закрывается по Esc и
  // щелчку мимо, не выше экрана (прокрутка внутри), на узком экране — лист снизу. Редкие настройки — в <details class="pop-more">.
  let lastPt = null;
  const PT_SEL = 'button, a, summary, input, select, textarea, [tabindex], [role="button"]';
  document.addEventListener(
    'pointerdown',
    e => {
      if (e.target.closest && !e.target.closest('#mdl'))
        lastPt = { el: e.target.closest(PT_SEL) || e.target, x: e.clientX, y: e.clientY, t: Date.now() };
    },
    true
  );
  document.addEventListener(
    'keydown',
    e => {
      const el = document.activeElement;
      if ((e.key === 'Enter' || e.key === ' ') && el && el !== document.body && !el.closest('#mdl')) {
        const r = el.getBoundingClientRect();
        lastPt = { el, x: r.left, y: r.bottom, t: Date.now() };
      }
    },
    true
  );
  // место кнопки, от которой откроется малое окно; запоминается сразу: после перерисовки самой кнопки уже может не быть
  function popRect(anchor) {
    const fresh = lastPt && Date.now() - lastPt.t < 5000 ? lastPt : null,
      a = anchor || (fresh && fresh.el) || null;
    let R = a && a.isConnected ? a.getBoundingClientRect() : null;
    if (!R || (!R.width && !R.height)) {
      const x = fresh ? fresh.x : innerWidth / 2,
        y = fresh ? fresh.y : innerHeight / 3;
      R = { left: x, right: x, top: y, bottom: y };
    }
    return { left: R.left, right: R.right, top: R.top, bottom: R.bottom, el: a && a.focus ? a : null };
  }
  // ставит окно под кнопкой (или над ней, если снизу не влезает), не выпуская за края экрана; на узком экране место задает CSS
  function popPlace(box, R) {
    if (!box || !box.isConnected) return;
    if (innerWidth <= 600) {
      box.style.left = box.style.top = '';
      return;
    }
    const w = box.offsetWidth,
      hh = box.offsetHeight,
      M = 8,
      x = Math.max(M, Math.min(R.left, innerWidth - w - M));
    let y = R.bottom + 6;
    if (y + hh > innerHeight - M) y = R.top - 6 - hh >= M ? R.top - 6 - hh : Math.max(M, innerHeight - hh - M);
    box.style.left = Math.round(x) + 'px';
    box.style.top = Math.round(y) + 'px';
  }
  function pop(html, cls = '', anchor) {
    const R = popRect(anchor),
      box = modal(html, ('pop ' + cls).trim()),
      m = box.parentNode;
    m.classList.add('mdl-pop');
    m._anchor = R.el;
    const place = () => popPlace(box, R);
    place();
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(place).observe(box);
    box.addEventListener('toggle', place, true);
    // Enter в поле — то же, что главная кнопка окна
    box.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox' || e.target.type === 'search') return;
      const ok = box.querySelector('.pop-act .btn:not(.ghost)');
      if (ok) {
        e.preventDefault();
        e.target.dispatchEvent(new Event('change', { bubbles: true }));
        ok.click();
      }
    });
    const first = box.querySelector('[autofocus]') || box.querySelector('input:not([type=hidden]), select, textarea, button:not(.mdl-x)');
    if (first) {
      first.focus({ preventScroll: true });
      if (first.select && first.type !== 'checkbox') first.select();
    }
    return box;
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#mdl')) {
      close();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'q' || e.key === 'Q' || e.code === 'KeyQ')) {
      e.preventDefault();
      compendium(hdrQ());
    }
  });
  // строка поиска в шапке (вид «А», app-menu.js): Ctrl+Q и лупа открывают компендиум с набранным там текстом
  const hdrQ = () => (G$.MainMenu && G$.MainMenu.hdrQ ? G$.MainMenu.hdrQ() : '');
  document.addEventListener('click', e => {
    if (e.target.closest('[data-mclose]')) close();
    if (e.target.closest('#compBtn')) compendium(hdrQ());
  });

  // ---------- компендиум ----------
  const ctxChar = () => (typeof G$.state !== 'undefined' && G$.state.view === 'char' && G$.state.char ? G$.state : null);
  async function sysNow() {
    if (typeof G$.state !== 'undefined' && G$.state.sys) return G$.state.sys;
    return await api.sysGet('fom2');
  }
  let DRAG = null;
  document.addEventListener('dragover', ev => {
    if (DRAG && ev.target.closest && ev.target.closest('#view')) {
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'copy';
    }
  });
  document.addEventListener('drop', async ev => {
    if (!DRAG || !(ev.target.closest && ev.target.closest('#view'))) return;
    ev.preventDefault();
    const { e, S } = DRAG,
      C = ctxChar();
    DRAG = null;
    const m = $('#mdl');
    if (m) m.classList.remove('dragging');
    if (!e || !C || C.sys.id !== S.id) return;
    if (!['stunt', 'feature', 'rule', 'spell', 'item', 'trait', 'skill', 'technique'].includes(e.type))
      return toast('Эту запись нельзя добавить персонажу', 'bad');
    await take(C.sys, C.char, e);
    await afterChar();
    toast(`Добавлено персонажу: ${e.name}`);
  });
  // opt.side — боковая панель рядом с листом: лист остается под рукой, записи добавляются кнопкой «+» без закрытия
  const CATRU = {
    'Missile Weapon': 'Оружие дальнего боя',
    'Melee Weapon': 'Оружие ближнего боя',
    Powerstone: 'Камни силы',
    Potion: 'Зелья и эликсиры',
    Ointment: 'Мази',
    Powder: 'Порошки',
    Pastille: 'Пастилки',
    'Camping and Survival Gear': 'Походное снаряжение',
    'Body Armor': 'Доспех: корпус',
    'Limb Armor': 'Доспех: руки и ноги',
    'Environment Suits': 'Защитные костюмы',
    Clothing: 'Одежда',
    Headgear: 'Шлемы и головные уборы',
    Tools: 'Инструменты',
    'Communications and Information Gear': 'Связь и информация',
    'Weapon and Combat Accessories': 'Принадлежности к оружию',
    Shield: 'Щиты',
    'Law-Enforcement': 'Снаряжение стражи',
    'Spy Gear': 'Шпионское снаряжение',
    Thief: 'Воровское снаряжение',
    'Optics and Sensors': 'Оптика и датчики',
    Footwear: 'Обувь',
    'Medical Gear': 'Медицина',
    Ammunition: 'Боеприпасы',
    Gloves: 'Перчатки',
    'Equestrian Gear': 'Конское снаряжение',
    'adventuring-gear': 'Снаряжение искателя приключений',
    ammunition: 'Боеприпасы',
    'arcane-foci': 'Магические фокусировки',
    armor: 'Доспехи',
    'artisans-tools': 'Инструменты ремесленников',
    'druidic-foci': 'Фокусировки друидов',
    'equipment-packs': 'Наборы снаряжения',
    'gaming-sets': 'Игровые наборы',
    'heavy-armor': 'Тяжелые доспехи',
    'holy-symbols': 'Священные символы',
    'light-armor': 'Легкие доспехи',
    'medium-armor': 'Средние доспехи',
    'martial-melee-weapons': 'Воинское оружие ближнего боя',
    'martial-ranged-weapons': 'Воинское оружие дальнего боя',
    'martial-weapons': 'Воинское оружие',
    'melee-weapons': 'Оружие ближнего боя',
    'ranged-weapons': 'Оружие дальнего боя',
    'simple-melee-weapons': 'Простое оружие ближнего боя',
    'simple-ranged-weapons': 'Простое оружие дальнего боя',
    'simple-weapons': 'Простое оружие',
    'musical-instruments': 'Музыкальные инструменты',
    'other-tools': 'Прочие инструменты',
    shields: 'Щиты',
    tools: 'Инструменты',
    weapons: 'Оружие',
    'Wondrous Items': 'Чудесные предметы',
    Weapons: 'Магическое оружие',
    Armor: 'Магические доспехи',
    Rings: 'Кольца',
    Potions: 'Зелья и эликсиры',
    Wands: 'Жезлы',
    Staffs: 'Посохи',
    weapon: 'Оружие',
    shield: 'Щиты',
    consumable: 'Расходники',
    equipment: 'Снаряжение',
    ammo: 'Боеприпасы',
    backpack: 'Контейнеры',
    kit: 'Наборы',
    simple: 'Простое оружие',
    martial: 'Воинское оружие',
    advanced: 'Особое оружие',
    unarmed: 'Безоружные атаки',
    light: 'Легкие доспехи',
    medium: 'Средние доспехи',
    heavy: 'Тяжелые доспехи',
    unarmored: 'Без доспеха',
    Оружие: 'Оружие',
    Доспехи: 'Доспехи',
    Water: 'Вода',
    'Body Control': 'Контроль тела',
    Knowledge: 'Знание',
    'Mind Control': 'Контроль разума',
    Air: 'Воздух',
    Enchantment: 'Наложение чар',
    Necromancy: 'Некромантия',
    Movement: 'Движение',
    Technological: 'Технологии',
    Healing: 'Лечение',
    Meta: 'Метамагия',
    'Protection & Warning': 'Защита и предупреждение',
    'Making & Breaking': 'Починка и поломка',
    'Communication & Empathy': 'Общение и понимание',
    Animal: 'Животные',
    Plant: 'Растения',
    'Light & Darkness': 'Свет и тьма',
    Fire: 'Огонь',
    Earth: 'Земля',
    Weather: 'Погода',
    Gate: 'Врата',
    Sound: 'Звук',
    Food: 'Пища',
    'Illusion & Creation': 'Иллюзия и создание',
    'Weapon Enchantment': 'Зачарование оружия',
    Energy: 'Энергия',
    Machine: 'Механизмы',
    Radiation: 'Радиация',
    Plastic: 'Пластик',
    'Armor Enchantment': 'Зачарование доспехов',
    'Limiting Enchantment': 'Ограничивающие зачарования',
    Metal: 'Металл',
    Linking: 'Связующие',
    Mental: 'Ментальные',
    Physical: 'Физические',
    Disadvantage: 'Недостатки',
    Advantage: 'Преимущества',
    Exotic: 'Экзотические',
    Perk: 'Перки',
    Social: 'Социальные',
    Supernatural: 'Сверхъестественные',
    Quirk: 'Причуды',
    Attribute: 'Атрибуты',
    Talent: 'Таланты',
    Language: 'Языки',
    Wealth: 'Богатство',
    Cinematic: 'Кинематографичные',
    'Physical Exotic': 'Физические экзотические',
    'Taboo Trait': 'Запретные черты',
    'Tactical Shooting': 'Тактическая стрельба',
    Combat: 'Боевые',
    Weapon: 'Оружейные',
    'Melee Combat': 'Ближний бой',
    Technique: 'Техники',
    Maintenance: 'Обслуживание',
    Repair: 'Ремонт',
    'Natural Science': 'Естественные науки',
    'Ranged Combat': 'Дальний бой',
    Vehicle: 'Транспорт',
    Arts: 'Искусства',
    Entertainment: 'Развлечения',
    Exploration: 'Исследование',
    Outdoor: 'Природа и выживание',
    'Cinematic Techniques': 'Кинематографичные техники',
    Technical: 'Технические',
    Military: 'Военные',
    Everyman: 'Общедоступные',
    Magical: 'Магические',
    Occult: 'Оккультные',
    Criminal: 'Криминальные',
    Street: 'Уличные',
    Spy: 'Шпионские',
    Humanities: 'Гуманитарные науки',
    'Social Sciences': 'Общественные науки',
    Athletic: 'Атлетика',
    Design: 'Проектирование',
    Invention: 'Изобретательство',
    Scholarly: 'Научные',
    Esoteric: 'Эзотерические',
    Police: 'Полицейские',
    Business: 'Деловые',
    Engineer: 'Инженерные',
    Medical: 'Медицина',
    Craft: 'Ремесла',
    'Silly Techniques': 'Шуточные техники',
    'Martial Arts': 'Боевые искусства',
    Professional: 'Профессиональные',
    'Alchemy: Medical Elixirs': 'Алхимия: лечебные эликсиры',
    'Alchemy: Hostile Elixirs': 'Алхимия: вредоносные эликсиры',
    'Alchemy: Magical Abilities': 'Алхимия: магические способности',
    'Alchemy: Combat Abilities': 'Алхимия: боевые способности',
    'Alchemy: Mental Control': 'Алхимия: контроль разума',
    'Alchemy: Mental Abilities': 'Алхимия: умственные способности',
    'Alchemy: Animal Control': 'Алхимия: управление животными',
    'Alchemy: Skills and Physical Abilities': 'Алхимия: навыки и физические способности',
    'heavy-barding': 'Тяжелая конская броня',
    'light-barding': 'Легкая конская броня',
  };
  const catRu = t => CATRU[t] || t;
  // Компендиум (Ctrl+Q) и боковая панель добавления: поиск, фильтры, карточка записи, «взять персонажу», свои описания и книги — в rules-compendium.js
  const $Compendium = {
    get DRAG() {
      return DRAG;
    },
    set DRAG(v) {
      DRAG = v;
    },
    get MINE() {
      return MINE;
    },
    get TYPES() {
      return TYPES;
    },
    get UD() {
      return UD;
    },
    get add() {
      return add;
    },
    get catRu() {
      return catRu;
    },
    get close() {
      return close;
    },
    get ctxChar() {
      return ctxChar;
    },
    get editElement() {
      return editElement;
    },
    get elements() {
      return elements;
    },
    get enabled() {
      return enabled;
    },
    get list() {
      return list;
    },
    get load() {
      return load;
    },
    get loaded() {
      return loaded;
    },
    get modal() {
      return modal;
    },
    get pop() {
      return pop;
    },
    get packs() {
      return packs;
    },
    get ruleText() {
      return ruleText;
    },
    get savePacks() {
      return savePacks;
    },
    get snapshot() {
      return snapshot;
    },
    get sysNow() {
      return sysNow;
    },
  };
  // компендиум — ленивый модуль (lazy.js, запись compendium): собирается при первом открытии (Ctrl+Q, лупа, «+» листа)
  let CP = null;
  const comp = () => CP || (CP = need('compendium').then(m => m.makeCompendium($Compendium)));
  const compendium = (...a) =>
    comp().then(
      c => c.compendium(...a),
      e => ((CP = null), console.error(e))
    );
  const take = (...a) => comp().then(c => c.take(...a));
  const afterChar = (...a) => comp().then(c => c.afterChar(...a));
  // ---------- редактор элемента хоумбрю ----------
  function editElement(S, packId, elId, back) {
    const p = all().find(x => x.id === packId);
    if (!p) return;
    let e = p.elements.find(x => x.id === elId);
    if (!e) {
      e = { id: uid(), type: 'stunt', name: '', text: '', rules: [] };
      p.elements.push(e);
    }
    e.rules = e.rules || [];
    const names = elements(S).filter(x => x.ref !== packId + '/' + e.id && ['stunt', 'feature', 'rule', 'spell', 'item'].includes(x.type));
    const box = modal(`<h2>Элемент: ${esc(p.name)}</h2><div class="hbf"></div>`, 'wide');
    const ruleRow = (r, i) => {
      const kind = r.stat ? 'stat' : r.grant ? 'grant' : 'select';
      return HTM`<div class="hbr" data-ri="${i}"><select data-rk><option value="stat"${kind === 'stat' ? ' selected' : ''}>Бонус</option>\
        <option value="grant"${kind === 'grant' ? ' selected' : ''}>Дает элемент</option><option value="select"${kind === 'select' ? ' selected' : ''}>Выбор</option>\
        </select>
        ${
          kind === 'stat'
            ? HTM`<select data-rf="stat">${statKeys(S)
                .map(([k, n]) => `<option value="${esc(k)}"${r.stat === k ? ' selected' : ''}>${esc(n)}</option>`)
                .join('')}\
              </select>\
              <input type="number" data-rf="add" value="${Number(r.add) || 0}" style="width:5rem">`
            : ''
        }\
        
        \
        ${
          kind === 'grant'
            ? HTM`<select data-rf="grant"><option value="">— выбрать —</option>${names
                .map(
                  x => `<option value="${esc(x.ref)}"${r.grant === x.ref ? ' selected' : ''}>${esc(x.name)} (${esc(x.packName)})</option>`
                )
                .join('')}\
              </select>`
            : ''
        }\
        
        \
        ${
          kind === 'select'
            ? HTM`<select data-rf="type"><option value="">Любой тип</option>${['stunt', 'feature', 'spell', 'item', 'rule']
                .map(k => `<option value="${k}"${(r.select || {}).type === k ? ' selected' : ''}>${TYPES[k]}</option>`)
                .join('')}\
              </select>\
              <label class="chk">Сколько <input type="number" min="1" data-rf="count" value="${(r.select || {}).count || 1}" style="width:4rem">\
              </label><input data-rf="tag" placeholder="Метка (необязательно)" value="${esc((r.select || {}).tag || '')}">`
            : ''
        }\
        
        \
        <button type="button" class="x" data-rdel="${i}" data-tip="Убрать правило" aria-label="Убрать правило">${icon('delete')}</button>\
        </div>`;
    };
    const draw = () => {
      $('.hbf', box).innerHTML = HTM`<div class="grid2"><label class="f">Тип<select data-ef="type">${[
        'stunt',
        'feature',
        'spell',
        'item',
        'rule',
      ]
        .map(k => `<option value="${k}"${e.type === k ? ' selected' : ''}>${TYPES[k]}</option>`)
        .join('')}\
        </select>\
        </label><label class="f">Название<input data-ef="name" value="${esc(e.name)}"></label></div>
      <div class="grid2">\
        <label class="f">Навык<select data-ef="skill"><option value="">—</option>${S.skills
          .map(s => `<option${e.skill === s.name ? ' selected' : ''}>${esc(s.name)}</option>`)
          .join('')}</select>\
        </label><label class="f">Метки через запятую<input data-ef="tags" value="${esc((e.tags || []).join(', '))}"></label>\
        </div>
      ${
        e.type === 'spell' ? `<label class="f">Мана<input type="number" min="0" data-ef="mana" value="${Number(e.mana) || 1}"></label>` : ''
      }\
        ${
          e.type === 'item'
            ? HTM`<div class="grid2"><label class="f">Категория<input data-ef="cat" value="${esc(e.cat || '')}" placeholder="Оружие, Доспехи, Снаряжение">\
              </label><label class="f">Рейтинг<input data-ef="rating" value="${esc(e.rating || '')}"></label></div>`
            : ''
        }\
        
      \
        <label class="f">Текст<textarea data-ef="text" rows="5">${esc(e.text || '')}</textarea>\
        </label>
      <h4>Правила элемента</h4><p class="muted">Бонус меняет число на листе. «Дает элемент» добавляет еще один элемент. «Выбор» оставляет выбор игроку.</p>
      <div class="hbrs">${e.rules.map(ruleRow).join('') || '<p class="muted">Правил нет — элемент просто текстовый.</p>'}\
        </div>
      \
        <div class="row gap">\
        <button type="button" class="btn ghost sm" data-radd="1">${icon('plus')}Правило</button><span class="sp"></span>\
        <button type="button" class="btn danger sm" data-edel="1">${icon('delete')}Удалить элемент</button><button type="button" class="btn sm" data-eok="1">Сохранить</button>\
        </div>`;
    };
    const persist = async () => {
      if (p.folder) return;
      await savePacks();
    };
    box.oninput = box.onchange = async ev => {
      const t = ev.target;
      if (t.dataset.ef) {
        const k = t.dataset.ef;
        e[k] =
          k === 'tags'
            ? t.value
                .split(',')
                .map(x => x.trim())
                .filter(Boolean)
            : k === 'mana'
              ? Number(t.value) || 0
              : t.value;
        if (k === 'type' && ev.type === 'change') draw();
        return persist();
      }
      const row = t.closest('.hbr');
      if (!row) return;
      const i = Number(row.dataset.ri);
      if (t.hasAttribute('data-rk')) {
        if (ev.type !== 'change') return;
        e.rules[i] =
          t.value === 'stat'
            ? { stat: statKeys(S)[0][0], add: 1 }
            : t.value === 'grant'
              ? { grant: '' }
              : { select: { type: 'stunt', count: 1 } };
        draw();
        return persist();
      }
      const f = t.dataset.rf,
        r = e.rules[i];
      if (f === 'stat') r.stat = t.value;
      if (f === 'add') r.add = Number(t.value) || 0;
      if (f === 'grant') r.grant = t.value;
      if (['type', 'count', 'tag'].includes(f)) {
        r.select = r.select || {};
        r.select[f] = f === 'count' ? Math.max(1, Number(t.value) || 1) : t.value;
      }
      persist();
    };
    box.onclick = async ev => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.radd) {
        e.rules.push({ stat: statKeys(S)[0][0], add: 1 });
        draw();
        return persist();
      }
      if (b.dataset.rdel) {
        e.rules.splice(Number(b.dataset.rdel), 1);
        draw();
        return persist();
      }
      if (b.dataset.edel) {
        if (!(await askOk('Удалить элемент из пакета?'))) return;
        p.elements = p.elements.filter(x => x !== e);
        await persist();
        close();
        return back && back();
      }
      if (b.dataset.eok) {
        if (!e.name.trim()) return toast('Нужно название', 'bad');
        await persist();
        close();
        return back && back();
      }
    };
    draw();
  }

  // ---------- менеджер пакетов (раздел «Системы») ----------
  async function packsUI(el) {
    if (!loaded) await load();
    const S = await api.sysGet('fom2');
    el.innerHTML = HTM`<section class="blk"><h2>Пакеты контента</h2><p class="muted">Пакет — файл .json с трюками, особенностями, заклинаниями и предметами. Его элементы появляются в компендиуме (Ctrl+Q).</p>
      \
      <div class="clist">${all()
        .map(
          p =>
            HTM`<article class="citem"><div class="copen"><b>${esc(p.name || p.id)}</b><small>${
              p.error
                ? 'Ошибка: ' + esc(p.error)
                : HTM`элементов: ${(p.elements || []).filter(e => e.name).length} · ${esc(p.system ? ((G$.SYSLIST || []).find(s => s.id === p.system) || {}).name || p.system : 'любая система')}${p.version ? ' · версия ' + esc(p.version) : ''}${p.author ? ' · ' + esc(p.author) : ''}\
                  ${p.url ? ' · по ссылке' : ''}${p.folder ? ' · папка своих правил' : ''}`
            }\
              </small>\
              </div>
        <label class="chk"><input type="checkbox" data-pon="${esc(p.id)}"${off.includes(p.id) ? '' : ' checked'}>\
              <span>Включен</span></label>
        ${
          p.id === MINE || (!p.url && !p.folder)
            ? `<button type="button" class="btn ghost sm" data-pnew="${esc(p.id)}">${icon('plus')}Элемент</button>`
            : ''
        }\
              
        \
              ${p.url ? `<button type="button" class="btn ghost sm" data-pupd="${esc(p.id)}">Обновить</button>` : ''}
        <button type="button" class="x" data-pexp="${esc(p.id)}" \
              data-tip="Сохранить файлом" aria-label="Сохранить файлом">${icon('export')}</button>${
                p.id !== MINE && !p.folder
                  ? `<button type="button" class="x" data-pdel="${esc(p.id)}" data-tip="Удалить пакет" aria-label="Удалить пакет">${icon('delete')}</button>`
                  : ''
              }\
              </article>`
        )
        .join('')}\
      </div>
      \
      <div class="row gap">\
      <button type="button" class="btn" data-pimp="1">Установить из файла</button><button type="button" class="btn ghost" data-purl="1">Установить по ссылке</button>\
      <button type="button" class="btn ghost" data-phb="1">Папка своих правил</button><button type="button" class="btn ghost" data-pcomp="1">Компендиум (Ctrl+Q)</button>\
      </div>
      <p class="muted">Укажи ссылку на пакет или на список пакетов.${all().some(p => p.url) ? ' «Обновить» скачивает пакет заново.' : ''}</p>\
      </section>`;
    el.onchange = async e => {
      const t = e.target;
      if (t.dataset.pon) {
        off = t.checked ? off.filter(x => x !== t.dataset.pon) : [...new Set([...off, t.dataset.pon])];
        await api.kvSet('packs-off', off);
      }
    };
    el.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      const re = () => packsUI(el);
      if (b.dataset.pcomp) return compendium();
      if (b.dataset.phb) {
        await api.hbOpen();
        return;
      }
      if (b.dataset.pnew) return editElement(S, b.dataset.pnew, null, re);
      if (b.dataset.pexp) {
        const p = all().find(x => x.id === b.dataset.pexp);
        const { folder, file, ...out } = p;
        await api.saveText(
          `${p.name || p.id}.vttpack.json`,
          JSON.stringify({ format: 'vtt-pack', ...out }, null, 1),
          G$.SaveDirs ? G$.SaveDirs.where('lib') : null
        );
        return;
      }
      if (b.dataset.pdel) {
        if (!(await askOk('Удалить пакет? У персонажей взятое останется.'))) return;
        packs = packs.filter(p => p.id !== b.dataset.pdel);
        await savePacks();
        return re();
      }
      if (b.dataset.pimp) {
        const f = await api.openText(['json']);
        if (!f) return;
        try {
          install(JSON.parse(f.text));
          await savePacks();
          toast('Пакет установлен');
        } catch (err) {
          toast('Не получилось: ' + err.message, 'bad');
        }
        return re();
      }
      if (b.dataset.purl) {
        const u = await askText('Ссылка на пакет или индекс (.json)');
        if (!u) return;
        try {
          const n = await fromUrl(u.trim());
          toast('Установлено пакетов: ' + n);
        } catch (err) {
          toast('Не получилось: ' + err.message, 'bad');
        }
        return re();
      }
      if (b.dataset.pupd) {
        const p = packs.find(x => x.id === b.dataset.pupd);
        try {
          await fromUrl(p.url);
          toast('Обновлено: ' + p.name);
        } catch (err) {
          toast('Не получилось: ' + err.message, 'bad');
        }
        return re();
      }
    };
  }
  function install(j, url) {
    if (!j || !Array.isArray(j.elements)) throw new Error('Это не пакет: нет списка elements');
    j.id = String(j.id || uid());
    if (j.id === MINE && url) j.id = 'pack-' + uid();
    (j.elements || []).forEach(e => {
      e.id = String(e.id || uid());
      e.rules = e.rules || [];
    });
    const p = { format: 'vtt-pack', ...j, url: url || j.url || '' };
    const i = packs.findIndex(x => x.id === p.id);
    if (i >= 0) packs[i] = p;
    else packs.push(p);
    return p;
  }
  async function fromUrl(u) {
    const j = JSON.parse(await Net.send('get', u));
    if (Array.isArray(j.packs)) {
      let n = 0;
      for (const x of j.packs) {
        const url = new URL(x.url || x, u).href;
        install(JSON.parse(await Net.send('get', url)), url);
        n++;
      }
      await savePacks();
      return n;
    }
    install(j, u);
    await savePacks();
    return 1;
  }

  // ---------- выборы и опции персонажа ----------
  const OPTIONS = [
    ['noCap', 'Без потолка навыков', 'Навык выше потолка создания.'],
    ['freeRace', 'Очки народа в любые навыки', 'Очки народа не только в связанные навыки.'],
    ['noGear', 'Снаряжение без лимита богатства', 'Рейтинг оружия и доспехов не зависит от богатства.'],
  ];
  // Проверки движков (validate) пишут условие так, как оно звучит выполненным: «У персонажа есть имя», «Выбран класс».
  // В списке «Не по правилам» замечание должно называть проблему, а не выполненное условие: «Нет имени», «Не выбран класс».
  // Тексты-состояния («Заговоров 3 из 2», «Перерасход очков: 5») и тексты, уже говорящие о проблеме, не меняются.
  const PROBLEM = [
    [/^У персонажа есть имя$/, () => 'Не указано имя персонажа'],
    [/^(Выбран|Выбрана|Выбрано|Выбраны) (.+)$/, (_, v, w) => `Не ${v.toLowerCase()} ${w}`],
    [/^(Взят|Взята|Взято|Взяты) (.+)$/, (_, v, w) => `Не ${v.toLowerCase()} ${w}`],
    [/^Класс «(.+)» доступен расе «(.+)»$/, (_, k, r) => `Класс «${k}» недоступен расе «${r}»`],
    [/^(.+) (указаны|уточнены|сделан|выбран|выбрана|выбрано)$/, (_, w, v) => `${w}: не ${v}`],
    [/^Ключевая характеристика класса$/, () => 'Не выбрана ключевая характеристика класса'],
    [/^Навык класса: (.+)$/, (_, w) => `Не выбран навык класса: ${w}`],
    [/^Повышение навыка (\d+) уровня$/, (_, l) => `Не выбрано повышение навыка ${l} уровня`],
    [/^Повышения предыстории: (\d+)$/, (_, n) => `Повышения предыстории: нужно ${n}`],
    [/^Заполнены (.+)$/, (_, w) => `Не заполнены ${w}`],
    [
      /^(Черта народа|Черта класса|Черта навыка|Общая черта|Доп\. черта) (\d+) уровня$/,
      (_, w, l) => `Не выбрана ${w[0].toLowerCase() + w.slice(1)} ${l} уровня`,
    ],
  ];
  function problemText(text) {
    const t = String(text || '');
    // уже говорит о проблеме («…: не выбран», «Навык не может…», «без описания»)
    if (/(^|\s)(не|нет|нельзя|без)(\s|$)/i.test(t)) return t;
    for (const [re, f] of PROBLEM) if (re.test(t)) return t.replace(re, f);
    return t;
  }
  function pending(S, c) {
    const E = G$.ENGINES[S.engine];
    // строгость «выкл» — замечаний нет совсем; правила предупреждают, но ничего не запрещают
    const fails = E.validate(S, c.data, c)
      .filter(x => !x.ok)
      .map(x => ({ ...x, text: problemText(x.text) }));
    return { bad: G$.Soft ? G$.Soft.filter(c, fails) : fails, open: open(c.data) };
  }
  async function choices(c, S, save, opt = {}) {
    if (!loaded) await load();
    const d = c.data;
    d.options = d.options || {};
    // у GURPS и АвПП в заголовке этап: создание (стартовые лимиты) или игра (очки тратятся из заработанных)
    const G4 = S.engine === 'gurps4' && G$.GURPS4 && G$.GURPS4.phaseOf,
      phTxt = G4 ? G$.GURPS4.PHASE_RU[G$.GURPS4.phaseOf(d, c)] : '';
    const box = modal(
      `<h2>Проверка правил${phTxt ? ` <small class="muted">· этап: ${esc(phTxt)}</small>` : ''}</h2><div class="chz"></div>`,
      'wide'
    );
    // строгость правил этого персонажа: мягко / строго / выкл (общая — в «Удобствах»)
    box.addEventListener('change', e => {
      if (!e.target.dataset || !e.target.dataset.rmode) return;
      G$.Soft.set(c, e.target.value);
      save && save();
      draw();
    });
    const draw = () => {
      const P = pending(S, c);
      $('.chz', box).innerHTML = HTM`${G$.Soft ? G$.Soft.select(c) : ''}${
        P.bad.length
          ? HTM`<h3>Не по правилам</h3><ul class="chz-l">${P.bad
              .map(
                x =>
                  HTM`<li><span>${esc(x.text)}</span>${
                    x.act === 'needpts'
                      ? HTM`<button type="button" class="btn sm" data-gpneed="${x.need}">Добавить ${x.need} оч.</button>`
                      : HTM`<button type="button" class="btn ghost sm" data-gostep="${x.step}">Исправить</button>`
                  }\
                    </li>`
              )
              .join('')}\
            </ul>`
          : ''
      }\
        
        \
        <h3>Осталось выбрать</h3>${
          P.open.length
            ? HTM`<ul class="chz-l">${P.open
                .map(o => {
                  const C = candidates(S, d, o.rule.select);
                  return HTM`<li><span><b>${esc(o.inst.el.name)}</b>: ${esc(ruleText(S, o.rule))} (${o.have} из ${o.need})</span><select data-pick="${o.inst.uid}|${o.ri}">\
                    <option value="">— выбрать —</option>${C.map(
                      e => `<option value="${esc(e.ref)}">${esc(e.name)} · ${esc(e.packName)}</option>`
                    ).join('')}</select>\
                    </li>`;
                })
                .join('')}\
              </ul>`
            : '<p class="muted">Все выбрано.</p>'
        }\
        
        \
        ${
          S.engine !== 'fate-fom2'
            ? ''
            : HTM`<h3>Элементы из пакетов</h3>${
                list(d).length
                  ? HTM`<ul class="chz-l">${list(d)
                      .map(
                        i =>
                          HTM`<li${i.from ? ' class="sub"' : ''}><span><b>${esc(i.el.name)}</b> <small class="muted">${TYPES[i.el.type] || ''} · ${esc(i.el.packName || '')}${
                            i.from ? ' · из «' + esc((list(d).find(x => x.uid === i.from) || { el: { name: '?' } }).el.name) + '»' : ''
                          }\
                            </small>${(i.el.rules || [])
                              .filter(r => r.stat)
                              .map(r => `<small class="tag">${esc(ruleText(S, r))}</small>`)
                              .join('')}\
                            </span>${
                              i.from
                                ? ''
                                : `<button type="button" class="x" data-erm="${i.uid}" data-tip="Убрать вместе с тем, что он дал" aria-label="Убрать вместе с тем, что он дал">${icon('delete')}</button>`
                            }\
                            </li>`
                      )
                      .join('')}\
                    </ul>`
                  : '<p class="muted">Здесь появится то, что возьмешь из компендиума (Ctrl+Q) кнопкой «Взять персонажу».</p>'
              }\
              
        \
              <div class="row gap">\
              <button type="button" class="btn ghost sm" data-ccomp="1">${icon('search')}Компендиум</button></div>
        <h3>Послабления правил</h3>\
              <p class="muted">Только для этого персонажа.</p>${OPTIONS.map(
                ([k, n, t]) =>
                  HTM`<label class="chk opt"><input type="checkbox" data-opt="${k}"${d.options[k] ? ' checked' : ''}><span><b>${n}</b>\
                    <small class="muted">${t}</small></span></label>`
              ).join('')}`
        }`;
    };
    box.onchange = async e => {
      const t = e.target;
      if (t.dataset.opt) {
        d.options[t.dataset.opt] = t.checked;
        save();
        return draw();
      }
      if (t.dataset.pick && t.value) {
        const [u, ri] = t.dataset.pick.split('|'),
          el = find(S, t.value);
        if (el) {
          add(S, d, el, u, Number(ri));
          toast(`Выбрано: ${el.name}`);
        }
        save();
        return draw();
      }
    };
    box.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.erm) {
        remove(d, b.dataset.erm);
        save();
        return draw();
      }
      if (b.dataset.ccomp) return compendium();
      if (b.dataset.gpneed) {
        // игра: не хватает очков на повышение — выдать их в «Заработано» (журнал выдач, как кнопка «+ очки» на листе)
        const n = Number(b.dataset.gpneed) || 0;
        if (!n || !(await askOk(`Выдать ${(c && c.name) || 'персонажу'} +${n} оч. в «Заработано»?`, 'Выдать'))) return;
        G$.GURPS4.grantPts(d, n, 'Прокачка: не хватало очков');
        toast(`В «Заработано» добавлено ${n} оч.`);
        save();
        return draw();
      }
      if (b.dataset.gostep) {
        close();
        G$.state.step = b.dataset.gostep;
        G$.state.tab = 'wizard';
        return G$.render();
      }
    };
    draw();
    if (opt.next) {
      const P = pending(S, c);
      if (!P.bad.length && P.open.length)
        setTimeout(() => {
          const s = $('[data-pick]', box);
          if (s) s.focus();
        }, 30);
    }
  }
  // «Следующий выбор»: сначала правило создания, потом незакрытый выбор элемента
  function next(c, S, save) {
    const P = pending(S, c);
    if (P.bad.length) {
      G$.state.step = P.bad[0].step;
      G$.state.tab = 'wizard';
      return G$.render();
    }
    if (P.open.length) return choices(c, S, save, { next: true });
    toast('Все готово');
  }
  return {
    catRu,
    modal,
    pop,
    close,
    popRect,
    popPlace,
    load,
    list,
    sum,
    rows,
    open,
    add,
    remove,
    find,
    elements,
    compendium,
    choices,
    next,
    pending,
    problemText,
    packsUI,
    install,
    statKeys,
    TYPES,
    take,
  };
})();

export { Rules };

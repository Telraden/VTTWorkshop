import { G$, reg } from './reg.js';
import { HTM, $, clone, esc, icon, toast, uid, askOk } from './util.js';
import { gurpsSystems } from './sys-ui.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Gurps: () => Gurps });
// Мастерская GURPS: свои черты, навыки, заклинания и снаряжение в формате GCS 5; расы, классы и шаблоны — наборы этих записей
// с описанием (вводный абзац и разделы, как у рас АвПП) и предпросмотром карточки.
// Выгрузка: шаблон .gct и персонаж .gcs (их принимает gmentor), библиотеки GCS .adq/.skl/.spl/.eqp.
// VTT Workshop © Sardor Isakhodjaev
const Gurps = (() => {
  const KINDS = [
    ['trait', 'Черты'],
    ['skill', 'Навыки'],
    ['spell', 'Заклинания'],
    ['equip', 'Снаряжение'],
    ['race', 'Расы'],
    ['class', 'Классы'],
    ['tpl', 'Шаблоны'],
  ];
  // наборы: раса, класс, шаблон — одно устройство, разный тип
  const PACK = new Set(['race', 'class', 'tpl']);
  const ONE = { trait: 'Черта', skill: 'Навык', spell: 'Заклинание', equip: 'Предмет', race: 'Раса', class: 'Класс', tpl: 'Шаблон' };
  const EMPTY = {
    trait: 'Здесь пока нет черт',
    skill: 'Здесь пока нет навыков',
    spell: 'Здесь пока нет заклинаний',
    equip: 'Здесь пока нет снаряжения',
    race: 'Здесь пока нет рас',
    class: 'Здесь пока нет классов',
    tpl: 'Здесь пока нет шаблонов',
  };
  // виды черты — как категории компендиума (rules.js, CATRU), во множественном числе; плюс виды из библиотеки GCS (аудит 4)
  const TRAIT_TAGS = [
    ['Advantage', 'Преимущества'],
    ['Disadvantage', 'Недостатки'],
    ['Perk', 'Перки'],
    ['Quirk', 'Причуды'],
    ['Mental', 'Ментальные'],
    ['Physical', 'Физические'],
    ['Social', 'Социальные'],
    ['Exotic', 'Экзотические'],
    ['Supernatural', 'Сверхъестественные'],
    ['Attribute', 'Атрибуты'],
    ['Talent', 'Таланты'],
    ['Language', 'Языки'],
    ['Wealth', 'Богатство'],
    ['Cinematic', 'Кинематографичные'],
  ];
  const CR = [
    ['', 'Нет'],
    ['6', '6 (×2)'],
    ['9', '9 (×1,5)'],
    ['12', '12 (×1)'],
    ['15', '15 (×0,5)'],
  ];
  const CRM = { 6: 2, 9: 1.5, 12: 1, 15: 0.5 };
  const ATTR = [
    ['st', 'СЛ'],
    ['dx', 'ЛВ'],
    ['iq', 'ИН'],
    ['ht', 'ЗД'],
    ['will', 'Воля'],
    ['per', 'Восприятие'],
  ];
  const DIFF = [
    ['e', 'Легкий (E)'],
    ['a', 'Средний (A)'],
    ['h', 'Трудный (H)'],
    ['vh', 'Очень трудный (VH)'],
    ['w', 'Чудовищный (W)'],
  ];
  const ABC = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-';
  const gid = p => p + Array.from({ length: 16 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
  let lib = { items: [] },
    kind = 'trait',
    cur = null,
    q = '',
    root;

  // ---------- стоимость ----------
  function traitCost(t) {
    const base = (Number(t.base_points) || 0) + (t.can_level ? (Number(t.levels) || 0) * (Number(t.points_per_level) || 0) : 0);
    let pct = 0,
      flat = 0,
      mult = 1;
    (t.mods || [])
      .filter(m => m.on)
      .forEach(m => {
        const v = String(m.adj || '')
          .trim()
          .replace(',', '.');
        // множитель, в том числе дробью: x2/3, x1/3 (Reputation, B27)
        if (/^x/i.test(v)) {
          const q = v.slice(1).split('/');
          mult *= parseFloat(q[0]) / (q[1] ? parseFloat(q[1]) : 1) || 1;
        } else if (v.endsWith('%')) pct += parseFloat(v) || 0;
        else flat += parseFloat(v) || 0;
      });
    pct = Math.max(pct, -80);
    let c = (base + flat) * (1 + pct / 100) * mult;
    if (t.cr && CRM[t.cr]) c *= CRM[t.cr];
    return c >= 0 ? Math.ceil(c) : -Math.ceil(-c);
  }
  const skillPts = s => Number(s.points) || 0;
  function skillRel(s) {
    // относительный уровень по очкам (Basic Set, таблица стоимости навыков)
    const p = skillPts(s);
    if (!p) return null;
    const start = { e: 0, a: -1, h: -2, vh: -3, w: -4 }[s.diff || 'a'];
    const step = p >= 4 ? 1 + Math.floor(p / 4) : p >= 2 ? 1 : 0;
    return start + step;
  }

  // ---------- GCS 5 ----------
  const tagList = s =>
    String(s || '')
      .split(',')
      .map(x => x.trim())
      .filter(Boolean);
  function toGCS(it) {
    const o = toGCS0(it);
    // «Заменяет» у GCS нет своего поля: пишется строкой в заметки
    if (it.replaces && String(it.replaces).trim()) {
      const t = 'Заменяет: ' + String(it.replaces).trim();
      o.local_notes = o.local_notes ? o.local_notes + '\n' + t : t;
    }
    return o;
  }
  function toGCS0(it) {
    if (it.kind === 'trait') {
      const o = { id: it.gid || (it.gid = gid('t')), name: it.name || 'Без названия' };
      if (it.reference) o.reference = it.reference;
      if (it.notes) o.local_notes = it.notes;
      o.tags = it.tags && it.tags.length ? it.tags : ['Advantage'];
      if ((it.mods || []).length)
        o.modifiers = it.mods.map(m => ({
          id: m.gid || (m.gid = gid('m')),
          name: m.name || 'Модификатор',
          cost_adj: m.adj || '0%',
          affects: 'total',
          ...(m.notes ? { local_notes: m.notes } : {}),
          ...(m.on ? {} : { disabled: true }),
        }));
      o.base_points = Number(it.base_points) || 0;
      if (it.can_level) {
        o.can_level = true;
        o.levels = Number(it.levels) || 1;
        o.points_per_level = Number(it.points_per_level) || 0;
      }
      if (it.cr) {
        o.cr = Number(it.cr);
      }
      o.calc = { points: traitCost(it) };
      return o;
    }
    if (it.kind === 'skill') {
      const o = { id: it.gid || (it.gid = gid('s')), name: it.name || 'Без названия' };
      if (it.reference) o.reference = it.reference;
      if (it.notes) o.local_notes = it.notes;
      const tg = tagList(it.tagsText);
      if (tg.length) o.tags = tg;
      if (it.spec) o.specialization = it.spec;
      if (it.tl) o.tech_level = '';
      o.difficulty = `${it.attr || 'dx'}/${it.diff || 'a'}`;
      const d = [];
      if (it.defAttr) d.push({ type: it.defAttr, modifier: Number(it.defMod) || 0 });
      if (d.length) o.defaults = d;
      o.points = skillPts(it);
      return o;
    }
    if (it.kind === 'spell') {
      const o = { id: it.gid || (it.gid = gid('p')), name: it.name || 'Без названия' };
      if (it.reference) o.reference = it.reference;
      if (it.notes) o.local_notes = it.notes;
      const tg = tagList(it.tagsText);
      if (tg.length) o.tags = tg;
      o.difficulty = `iq/${it.diff === 'vh' ? 'vh' : 'h'}`;
      o.college = tagList(it.college);
      if (it.cls) o.spell_class = it.cls;
      if (it.resist) o.resist = it.resist;
      o.casting_cost = it.cost || '1';
      o.maintenance_cost = it.maint || '';
      o.casting_time = it.time || '1 sec';
      o.duration = it.dur || 'Instant';
      o.points = skillPts(it);
      return o;
    }
    const o = { id: it.gid || (it.gid = gid('e')), description: it.name || 'Без названия' };
    if (it.reference) o.reference = it.reference;
    if (it.notes) o.local_notes = it.notes;
    if (it.tl) o.tech_level = String(it.tl);
    if (it.lc) o.legality_class = String(it.lc);
    const tg = tagList(it.tagsText);
    if (tg.length) o.tags = tg;
    o.base_value = String(Number(it.value) || 0);
    o.base_weight = `${Number(it.weight) || 0} lb`;
    o.quantity = Number(it.qty) || 1;
    o.equipped = true;
    if (it.dmg) {
      const w = { id: gid('W'), damage: parseDmg(it.dmg) };
      if (it.wtype === 'ranged')
        Object.assign(w, {
          accuracy: it.acc || '0',
          range: it.range || '',
          rate_of_fire: it.rof || '1',
          shots: it.shots || '',
          bulk: it.bulk || '',
        });
      else Object.assign(w, { reach: it.reach || '1', parry: it.parry || '0', usage: it.usage || '' });
      w.strength = it.st || '';
      if (it.wskill) w.defaults = [{ type: 'skill', name: it.wskill }];
      o.weapons = [w];
    }
    return o;
  }
  function parseDmg(s) {
    // «sw+2 cut», «thr imp», «2d+1 cr»
    const m = String(s)
      .trim()
      .match(/^(sw|thr)?\s*([+-]\d+)?\s*(\d+d(?:[+-]\d+)?)?\s*([a-z+]+)?$/i);
    if (!m) return { type: 'cr', base: s };
    const o = { type: (m[4] || 'cr').toLowerCase() };
    if (m[1]) o.st = m[1].toLowerCase();
    if (m[3]) o.base = m[3];
    else if (m[2]) o.base = m[2];
    return o;
  }
  function fromGCS(o, k) {
    if (k === 'trait') {
      const mods = (o.modifiers || []).map(m => ({
        gid: m.id,
        name: m.name,
        adj: m.cost_adj || (m.cost !== undefined ? m.cost + (m.cost_type === 'points' ? '' : '%') : '0%'),
        on: !m.disabled,
        notes: m.local_notes || m.notes || '',
      }));
      return {
        kind: 'trait',
        gid: o.id,
        name: o.name,
        reference: o.reference || '',
        notes: o.local_notes || o.notes || '',
        tags: o.tags || [],
        base_points: o.base_points || 0,
        can_level: !!(o.can_level || o.levels),
        levels: o.levels || 1,
        points_per_level: o.points_per_level || 0,
        cr: o.cr ? String(o.cr) : '',
        mods,
      };
    }
    if (k === 'skill') {
      const [a, d] = String(o.difficulty || 'dx/a').split('/');
      const df = (o.defaults || []).find(x => ATTR.some(([id]) => id === x.type));
      return {
        kind: 'skill',
        gid: o.id,
        name: o.name,
        spec: o.specialization || '',
        reference: o.reference || '',
        notes: o.local_notes || '',
        tagsText: (o.tags || []).join(', '),
        attr: a,
        diff: d,
        points: o.points || 0,
        defAttr: df ? df.type : '',
        defMod: df ? df.modifier : 0,
      };
    }
    if (k === 'spell') {
      const [, d] = String(o.difficulty || 'iq/h').split('/');
      return {
        kind: 'spell',
        gid: o.id,
        name: o.name,
        reference: o.reference || '',
        notes: o.local_notes || '',
        tagsText: (o.tags || []).join(', '),
        diff: d,
        college: (o.college || []).join(', '),
        cls: o.spell_class || '',
        resist: o.resist || '',
        cost: o.casting_cost || '',
        maint: o.maintenance_cost || '',
        time: o.casting_time || '',
        dur: o.duration || '',
        points: o.points || 0,
      };
    }
    const w = (o.weapons || [])[0];
    const dm = w && w.damage ? [w.damage.st, w.damage.base, w.damage.type].filter(Boolean).join(' ') : '';
    return {
      kind: 'equip',
      gid: o.id,
      name: o.description || o.name,
      reference: o.reference || '',
      notes: o.local_notes || '',
      tagsText: (o.tags || []).join(', '),
      tl: o.tech_level || '',
      lc: o.legality_class || '',
      value: parseFloat(o.base_value || o.value) || 0,
      weight: parseFloat(o.base_weight || o.weight) || 0,
      qty: o.quantity || 1,
      dmg: dm,
      wtype: w && (w.range || w.accuracy) ? 'ranged' : 'melee',
      reach: (w && w.reach) || '',
      parry: (w && w.parry) || '',
      acc: (w && w.accuracy) || '',
      range: (w && w.range) || '',
      st: (w && w.strength) || '',
    };
  }
  const flat = (arr, out = []) => {
    (arr || []).forEach(x => {
      if (x.children) flat(x.children, out);
      else out.push(x);
    });
    return out;
  };

  // ---------- хранение ----------
  async function load() {
    lib = (await api.kvGet('gurps-lib', null)) || { items: [] };
    lib.items = lib.items || [];
  }
  let saveT;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      saveT = null;
      api.kvSet('gurps-lib', lib);
      cacheLib();
    }, 300);
  }
  // записи мастерской в виде библиотеки GCS для самого приложения (engine-gurps.js, lib()): попадают в «Добавить» и подбор;
  // `replaces` — что заменяет запись у персонажа (см. GURPS4.applyReplace)
  function cacheLib() {
    const as = it => {
      const o = toGCS(it);
      return {
        ...o,
        id: 'w-' + it.id,
        src: 'W',
        reference: o.reference || 'Мастерская',
        ...(o.description ? { name: o.description } : {}),
        replaces: tagList(it.replaces),
      };
    };
    const by = k => lib.items.filter(x => x.kind === k).map(as);
    api.kvSet('gurps-lib-gcs', { traits: by('trait'), skills: by('skill'), spells: by('spell'), equipment: by('equip') });
    // библиотеки систем перечитаются при следующем обращении
    for (const id of gurpsSystems())
      Promise.resolve(G$.Sys && G$.Sys.get ? G$.Sys.get(id) : null)
        .then(S => S && (S.lib = null))
        .catch(() => {});
  }
  function blank(k) {
    const id = uid();
    if (PACK.has(k))
      return {
        id,
        kind: k,
        name: 'Новый ' + ONE[k].toLowerCase(),
        reference: '',
        faction: '',
        classes: '',
        intro: '',
        secs: [],
        parts: [],
        notes: '',
      };
    if (k === 'trait')
      return {
        id,
        kind: k,
        name: 'Новая черта',
        tags: ['Advantage'],
        base_points: 5,
        can_level: false,
        levels: 1,
        points_per_level: 0,
        cr: '',
        mods: [],
        reference: '',
        notes: '',
      };
    if (k === 'skill')
      return {
        id,
        kind: k,
        name: 'Новый навык',
        attr: 'dx',
        diff: 'a',
        points: 1,
        spec: '',
        defAttr: 'dx',
        defMod: -5,
        reference: '',
        notes: '',
        tagsText: '',
      };
    if (k === 'spell')
      return {
        id,
        kind: k,
        name: 'Новое заклинание',
        diff: 'h',
        college: '',
        cls: 'Regular',
        cost: '1',
        maint: '',
        time: '1 sec',
        dur: 'Instant',
        resist: '',
        points: 1,
        reference: '',
        notes: '',
        tagsText: '',
      };
    return {
      id,
      kind: k,
      name: 'Новый предмет',
      qty: 1,
      value: 0,
      weight: 0,
      tl: '',
      lc: '',
      dmg: '',
      wtype: 'melee',
      reference: '',
      notes: '',
      tagsText: '',
    };
  }
  // стоимость набора — сумма очков его частей (очки части можно поправить в самом наборе)
  const packCost = it => (it.parts || []).reduce((n, x) => n + (Number(x.pts) || 0), 0);
  const costLabel = it =>
    PACK.has(it.kind)
      ? `${packCost(it)} оч.`
      : it.kind === 'trait'
        ? `${traitCost(it)} оч.`
        : it.kind === 'equip'
          ? `$${it.value || 0}`
          : `${skillPts(it)} оч.`;
  // очки записи мастерской или библиотеки, если они известны; иначе 0 — впишешь в наборе
  function ptsOf(x, k, fromLib) {
    if (!fromLib) return k === 'trait' ? traitCost(x) : k === 'equip' ? 0 : skillPts(x);
    const c = x.calc && Number(x.calc.points);
    if (Number.isFinite(c)) return c;
    // черта с уровнями: база плюс цена уровня (уровней в библиотеке нет — считается один)
    const lv = x.can_level || x.points_per_level ? Number(x.levels) || 1 : 0;
    return (Number(x.base_points ?? x.points) || 0) + lv * (Number(x.points_per_level) || 0);
  }
  // карточка набора: так же, как раса в компендиуме и у мастера персонажа
  function packCard(it) {
    const by = k => (it.parts || []).filter(x => x.kind === k);
    const meta = [ONE[it.kind], it.faction, `${packCost(it)} оч.`, it.kind === 'race' && it.classes ? 'классы: ' + it.classes : '']
      .filter(Boolean)
      .map(esc)
      .join(' · ');
    const list = (title, R) =>
      R.length
        ? `<h5 class="av-rh">${title}</h5><ul class="cp-ul">${R.map(
            x => `<li>${esc(x.name)}${x.pts ? ` [${x.pts}]` : ''}${x.note ? ' — ' + esc(x.note) : ''}</li>`
          ).join('')}</ul>`
        : '';
    return HTM`<div class="gu-card av-rlore"><h4>${esc(it.name)}</h4><p class="muted small">${meta}</p>${
      it.intro ? `<p>${esc(it.intro)}</p>` : '<p class="muted small">Вводный абзац пока не написан.</p>'
    }${(it.secs || [])
      .filter(x => x[0] || x[1])
      .map(x => `<h5 class="av-rh">${esc(x[0])}</h5><p class="small">${esc(x[1])}</p>`)
      .join('')}${list('Черты', by('trait'))}${list('Навыки', by('skill'))}${list('Заклинания', by('spell'))}${list(
      'Снаряжение',
      by('equip')
    )}</div>`;
  }
  function packEditor(it) {
    const KL = { trait: 'черта', skill: 'навык', spell: 'заклинание', equip: 'предмет' };
    return HTM`<div class="grid2">${fld('Название', 'name', it)}${fld('Ссылка на книгу', 'reference', it, 'text', 'placeholder="B40, MA43"')}      ${fld('Фракция или сторона', 'faction', it, 'text', 'placeholder="например, Альянс"')}${
      it.kind === 'race' ? fld('Разрешенные классы через запятую', 'classes', it) : ''
    }</div>
      <label class="f">Вводный абзац<textarea data-g="intro" rows="4" placeholder="Кто это, откуда, чем известны — двумя-тремя предложениями">${esc(it.intro || '')}</textarea></label>
      <h4>Разделы описания</h4>
      <div class="gu-secs">${(it.secs || [])
        .map(
          (x, i) =>
            `<div class="gu-sec"><input data-gs="${i}" data-k="0" value="${esc(x[0] || '')}" placeholder="Заголовок, например «Облик»"><button type="button" class="x" data-gsdel="${i}" title="Убрать раздел">×</button><textarea data-gs="${i}" data-k="1" rows="3">${esc(x[1] || '')}</textarea></div>`
        )
        .join('')}</div>
      <button type="button" class="btn ghost sm" data-gsadd="1">${icon('plus')}Раздел</button>
      <h4>Состав</h4>
      <ul class="gu-parts">${
        (it.parts || [])
          .map(
            (x, i) =>
              `<li><span><b>${esc(x.name)}</b> <small class="muted">${KL[x.kind] || ''}${x.src === 'b' ? ' · библиотека' : ' · мастерская'}</small></span><label class="f sm">Очков<input type="number" data-gp="${i}" data-k="pts" value="${esc(x.pts ?? '')}"></label><input data-gp="${i}" data-k="note" value="${esc(x.note || '')}" placeholder="Пояснение одной строкой"><button type="button" class="x" data-gwdel="${i}" title="Убрать из состава">×</button></li>`
          )
          .join('') || '<li class="muted">Состав пуст. Добавь черты, навыки, заклинания или снаряжение.</li>'
      }</ul>
      <button type="button" class="btn ghost sm" data-gwadd="1">${icon('plus')}Добавить в состав</button>
      <h4>Предпросмотр</h4>${packCard(it)}`;
  }
  // выбор части набора: записи мастерской и библиотеки GURPS
  function pickPart(it) {
    const R = G$.Rules;
    if (!R || !R.modal) return;
    let pk = 'trait';
    const box = R.modal(
      HTM`<h2>Добавить в состав</h2><div class="row gap"><select class="gu-pk" aria-label="Вид записи">${KINDS.filter(([k]) => !PACK.has(k))
        .map(([k, n]) => `<option value="${k}">${n}</option>`)
        .join(
          ''
        )}</select><input type="search" class="gu-bq" placeholder="Поиск по названию" aria-label="Поиск по названию"></div><ul class="gu-bl"></ul>`,
      'wide'
    );
    const ul = box.querySelector('.gu-bl'),
      qi = box.querySelector('.gu-bq'),
      ks = box.querySelector('.gu-pk');
    const paint = () => {
      const s = qi.value.trim().toLowerCase(),
        mine = lib.items.filter(x => x.kind === pk && (!s || x.name.toLowerCase().includes(s))).slice(0, 60),
        base = (BASE[pk] || []).filter(x => !s || baseName(x).toLowerCase().includes(s)).slice(0, 120);
      ul.innerHTML =
        mine
          .map(
            x =>
              `<li><button type="button" data-gpw="${esc(x.id)}"><b>${esc(x.name)}</b><small class="muted">мастерская · ${costLabel(x)}</small></button></li>`
          )
          .join('') +
          base
            .map(
              x =>
                `<li><button type="button" data-gpb="${esc(x.id)}"><b>${esc(baseName(x))}</b><small class="muted">библиотека${x.reference ? ' · ' + esc(x.reference) : ''}</small></button></li>`
            )
            .join('') || '<li class="muted">Ничего не найдено.</li>';
    };
    paint();
    qi.addEventListener('input', paint);
    ks.addEventListener('change', () => ((pk = ks.value), paint()));
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-gpw],[data-gpb]');
      if (!b) return;
      const w = b.dataset.gpw && lib.items.find(x => x.id === b.dataset.gpw),
        o = b.dataset.gpb && (BASE[pk] || []).find(x => x.id === b.dataset.gpb);
      if (!w && !o) return;
      (it.parts = it.parts || []).push(
        w
          ? { kind: pk, src: 'w', id: w.id, name: w.name, pts: ptsOf(w, pk, false) }
          : { kind: pk, src: 'b', id: o.id, name: baseName(o), pts: ptsOf(o, pk, true) }
      );
      save();
      toast(`Добавлено: ${w ? w.name : baseName(o)}`);
      draw();
    });
  }

  // ---------- интерфейс ----------
  const fld = (l, k, it, type = 'text', extra = '') =>
    HTM`<label class="f">${l}<input ${type === 'number' ? 'type="number"' : ''} data-g="${k}" value="${esc(it[k] ?? '')}" ${extra}>\
      </label>`;
  const sel = (l, k, it, opts) =>
    HTM`<label class="f">${l}<select data-g="${k}">${opts
      .map(([v, n]) => `<option value="${v}"${String(it[k] ?? '') === String(v) ? ' selected' : ''}>${n}</option>`)
      .join('')}\
      </select>\
      </label>`;
  function editor(it) {
    if (!it)
      return `<div class="gu-empty"><p class="muted">Выбери запись в списке слева или создай новую кнопкой «${ONE[kind]}».</p></div>`;
    if (PACK.has(it.kind))
      return HTM`<div class="gu-head"><h3>${esc(it.name)}</h3><span class="gu-cost">${costLabel(it)}</span></div>${packEditor(it)}
      <label class="f">Заметки<textarea data-g="notes" rows="2">${esc(it.notes || '')}</textarea></label>
      <div class="row gap"><button type="button" class="btn ghost sm" data-gdup="1">${icon('copy')}Копировать</button>      <button type="button" class="btn ghost sm danger-t" data-gdel="1">${icon('delete')}Удалить</button></div>`;
    const common = `<div class="grid2">${fld('Название', 'name', it)}${fld(
      'Ссылка на книгу',
      'reference',
      it,
      'text',
      'placeholder="B40, MA43"'
    )}</div>`;
    let body = '';
    if (it.kind === 'trait') {
      body = HTM`${common}<h4>Вид</h4><div class="gu-tags">${TRAIT_TAGS.map(
        ([v, n]) =>
          HTM`<label class="chk"><input type="checkbox" data-gtag="${v}"${(it.tags || []).includes(v) ? ' checked' : ''}><span>${n}</span>\
            </label>`
      ).join('')}\
        </div>
        \
        <div class="grid3">${fld('Базовая цена, очков', 'base_points', it, 'number')}${sel('Самоконтроль', 'cr', it, CR)}<label class="chk">\
        <input type="checkbox" data-g="can_level"${it.can_level ? ' checked' : ''}><span>Имеет уровни</span></label></div>
        ${
          it.can_level
            ? `<div class="grid3">${fld('Уровней', 'levels', it, 'number')}${fld('Цена уровня', 'points_per_level', it, 'number')}</div>`
            : ''
        }\
        
        \
        <h4>Модификаторы</h4>\
        <div class="gu-mods">${(it.mods || [])
          .map(
            (m, i) =>
              HTM`<div class="gu-mod"><label class="chk"><input type="checkbox" data-gm="${i}" data-k="on"${m.on ? ' checked' : ''}>\
                <span></span></label><input data-gm="${i}" data-k="name" value="${esc(m.name)}" placeholder="Название"><input data-gm="${i}" data-k="adj" value="${esc(m.adj)}\
                " \
                placeholder="+50% или −10% или +5" class="adj">\
                <input data-gm="${i}" data-k="notes" value="${esc(m.notes || '')}" placeholder="Пояснение"><button type="button" class="x" data-gmdel="${i}">×</button>\
                </div>`
          )
          .join('')}\
        </div>
        \
        <button type="button" class="btn ghost sm" data-gmadd="1">${icon('plus')}Модификатор</button>`;
    }
    if (it.kind === 'skill')
      body = HTM`${common}<div class="grid3">${fld('Специализация', 'spec', it)}${sel('Атрибут', 'attr', it, ATTR)}${sel('Сложность', 'diff', it, DIFF)}${fld('Очков', 'points', it, 'number')}\
        ${sel('Умолчание от', 'defAttr', it, [['', 'нет'], ...ATTR])}${fld('Штраф умолчания', 'defMod', it, 'number')}</div>
      \
        <p class="muted" id="gulvl">Уровень при ${skillPts(it)} оч.: ${
          skillRel(it) === null ? 'не изучен' : ATTR.find(a => a[0] === it.attr)[1] + (skillRel(it) >= 0 ? '+' : '') + skillRel(it)
        }\
        </p>${fld('Категории через запятую', 'tagsText', it)}`;
    if (it.kind === 'spell')
      body = HTM`${common}<div class="grid3">${fld('Школы через запятую', 'college', it, 'text', 'placeholder="Fire, Air"')}${sel(
        'Сложность',
        'diff',
        it,
        [
          ['h', 'Трудное (H)'],
          ['vh', 'Очень трудное (VH)'],
        ]
      )}\
        ${fld('Очков', 'points', it, 'number')}${fld('Класс', 'cls', it, 'text', 'placeholder="Regular, Missile, Area"')}\
        ${fld('Сопротивление', 'resist', it)}${fld('Цена', 'cost', it)}${fld('Поддержание', 'maint', it)}${fld('Время', 'time', it)}${fld('Длительность', 'dur', it)}\
        </div>${fld('Категории через запятую', 'tagsText', it)}`;
    if (it.kind === 'equip')
      body = HTM`${common}<div class="grid3">${fld('Количество', 'qty', it, 'number')}${fld('Цена, $', 'value', it, 'number')}${fld('Вес, фунтов', 'weight', it, 'number')}\
        ${fld('ТУ', 'tl', it)}${fld('КЛ (легальность)', 'lc', it)}${fld('Категории через запятую', 'tagsText', it)}</div>
      \
        <h4>Оружие (если это оружие)</h4>\
        <div class="grid3">${fld('Урон', 'dmg', it, 'text', 'placeholder="sw+2 cut, thr imp, 2d+1 cr" title="Код как в GCS: sw — замах, thr — укол; cut — реж., imp — прон., cr — дроб., pi — пробив."')}${sel(
          'Тип',
          'wtype',
          it,
          [
            ['melee', 'Ближний бой'],
            ['ranged', 'Дальний бой'],
          ]
        )}\
        ${fld('Навык', 'wskill', it, 'text', 'placeholder="Broadsword"')}${fld('Мин. СЛ', 'st', it)}${
          it.wtype === 'ranged'
            ? fld('Точность', 'acc', it) +
              fld('Дальность', 'range', it) +
              fld('Скорострельность', 'rof', it) +
              fld('Выстрелы', 'shots', it) +
              fld('Громоздкость', 'bulk', it)
            : fld('Досягаемость', 'reach', it) +
              fld('Парирование', 'parry', it) +
              fld('Хват', 'usage', it, 'text', 'placeholder="Взмах, укол"')
        }\
        </div>`;
    return HTM`<div class="gu-head"><h3>${esc(it.name)}</h3><span class="gu-cost">${costLabel(it)}</span></div>${body}
      <label class="f" title="Название записи из библиотеки, которую эта заменяет. Если она есть у персонажа, при добавлении этой прежняя убирается, а очки переходят. Требования, где названа прежняя, засчитывают и эту.">Заменяет<input data-g="replaces" list="gu-rep" value="${esc(it.replaces || '')}" placeholder="например, Natural Attack или Stealth"></label>\
      <datalist id="gu-rep">${(BASE[it.kind] || [])
        .slice(0, 1500)
        .map(x => `<option value="${esc(baseName(x))}">`)
        .join('')}</datalist>
      <label class="f">Заметки<textarea data-g="notes" rows="3">${esc(it.notes || '')}</textarea>\
      </label>
      <div class="row gap"><button type="button" class="btn ghost sm" data-gdup="1">${icon('copy')}Копировать</button>\
      <button type="button" class="btn ghost sm danger-t" data-gdel="1">${icon('delete')}Удалить</button></div>`;
  }
  function draw() {
    const list = lib.items.filter(
      x => x.kind === kind && (!q || (x.name + ' ' + (x.notes || '') + ' ' + (x.reference || '')).toLowerCase().includes(q))
    );
    const it = lib.items.find(x => x.id === cur);
    const nsel = lib.items.filter(x => x.pick).length;
    root.innerHTML = HTM`<div class="gu">
      <aside class="gu-l blk"><nav class="stabs">${KINDS.map(
        ([k, n]) =>
          HTM`<button type="button" class="stab${k === kind ? ' on' : ''}" data-gk="${k}">${n} <small>${lib.items.filter(x => x.kind === k).length}</small>\
            </button>`
      ).join('')}\
      </nav>
        \
      <div class="row gap">\
      <input id="gq" placeholder="Поиск" aria-label="Поиск" value="${esc(q)}"><button type="button" class="btn sm" data-gnew="1">${icon('plus')}${ONE[kind]}\
      </button>${
        PACK.has(kind)
          ? ''
          : `<button type="button" class="btn ghost sm" data-gtpl="1" title="Взять готовую запись из библиотеки как основу">${icon('copy')}Из библиотеки…</button>`
      }\
      </div>
        <ul class="gu-list">${
          list
            .map(
              x =>
                HTM`<li class="${x.id === cur ? 'on' : ''}"><label class="chk" title="Отметить для экспорта"><input type="checkbox" data-gpick="${x.id}"${x.pick ? ' checked' : ''}\
                  >\
                  <span></span></label><button type="button" data-gsel="${x.id}"><b>${esc(x.name)}</b><small>${costLabel(x)}${
                    x.kind === 'trait' && x.tags
                      ? ' · ' +
                        x.tags
                          .map(t => (TRAIT_TAGS.find(z => z[0] === t) || [t, t])[1])
                          .slice(0, 2)
                          .join(', ')
                      : ''
                  }</small>\
                  </button></li>`
            )
            .join('') ||
          `<li class="muted">${EMPTY[kind]}. ${
            PACK.has(kind) ? `Создай первую кнопкой «${ONE[kind]}».` : `Создай первую кнопкой «${ONE[kind]}» или загрузи файл GCS справа.`
          }</li>`
        }\
      </ul>
        \
      <div class="row gap">\
      <button type="button" class="btn ghost sm" data-gall="1">Отметить все</button><button type="button" class="btn ghost sm" data-gnone="1">Снять все</button>\
      </div></aside>
      <section class="gu-c blk">${editor(it)}</section>
      <aside class="gu-r blk"><h3>Экспорт</h3>\
      <p class="muted">Выбрано: <b>${nsel}</b>. Без выбора выгружается весь раздел.</p>${
        PACK.has(kind)
          ? '<p class="muted small">Расы, классы и шаблоны пока не выгружаются в файл: это следующий этап.</p>'
          : HTM`<button type="button" class="btn" data-gex="gct">${icon('export')}Шаблон GCS (.gct)</button>\
            <p class="muted small">В GMentor открой его через «Загрузить файл поверх текущего персонажа», в GCS — как шаблон.</p>
        <button type="button" class="btn ghost" data-gex="merge">${icon('character')}Добавить в персонажа (.gcs)</button>\
            <p class="muted small">Выбери файл персонажа: записи добавятся к нему, результат сохранится новым файлом.</p>
        <button type="button" class="btn ghost" data-gex="lib">${icon('package')}Библиотека GCS</button>\
            <p class="muted small">Только этот раздел: .adq, .skl, .spl или .eqp.</p>`
      }
        <h3>Импорт</h3>\
      <button type="button" class="btn ghost" data-gimp="1">${icon('import')}Из файла GCS</button><p class="muted small">.gcs, .gct, .adq, .skl, .spl, .eqp. \
      Записи появятся в мастерской, их можно править.</p>\
      </aside></div>`;
  }
  function picked(kinds) {
    const p = lib.items.filter(x => x.pick && (!kinds || kinds.includes(x.kind)));
    return p.length ? p : lib.items.filter(x => x.kind === kind);
  }
  const pack = items => ({
    traits: items.filter(x => x.kind === 'trait').map(toGCS),
    skills: items.filter(x => x.kind === 'skill').map(toGCS),
    spells: items.filter(x => x.kind === 'spell').map(toGCS),
    equipment: items.filter(x => x.kind === 'equip').map(toGCS),
  });
  async function exportAs(mode) {
    if (mode === 'gct') {
      const items = picked();
      const p = pack(items);
      const out = { version: 5, id: gid('T'), ...p, notes: [] };
      const f = await api.saveText('Мастерская GURPS.gct', JSON.stringify(out, null, 2), G$.SaveDirs ? G$.SaveDirs.where('lib') : null);
      if (f) toast(`Шаблон сохранен: ${items.length} записей`);
      return;
    }
    if (mode === 'lib') {
      const ext = { trait: 'adq', skill: 'skl', spell: 'spl', equip: 'eqp' }[kind];
      const items = picked([kind]);
      const f = await api.saveText(
        `Мастерская GURPS.${ext}`,
        JSON.stringify({ version: 5, rows: items.map(toGCS) }, null, 2),
        G$.SaveDirs ? G$.SaveDirs.where('lib') : null
      );
      if (f) toast(`Библиотека сохранена: ${items.length} записей`);
      return;
    }
    if (mode === 'merge') {
      const src = await api.openText(['gcs'], 'Персонаж GCS, к которому добавить записи');
      if (!src) return;
      let j;
      try {
        j = JSON.parse(src.text);
      } catch (e) {
        return toast('Не удалось прочитать .gcs', 'bad');
      }
      const items = picked(),
        p = pack(items);
      for (const k of ['traits', 'skills', 'spells', 'equipment']) if (p[k].length) j[k] = [...(j[k] || []), ...p[k]];
      j.modified_date = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
      const name = src.name.replace(/\.gcs$/i, '') + ' + мастерская.gcs';
      const f = await api.saveText(name, JSON.stringify(j, null, 2), G$.SaveDirs ? G$.SaveDirs.where('lib') : null);
      if (f) toast(`Добавлено записей: ${items.length}. Файл: ${f}`);
    }
  }
  async function importFile() {
    const f = await api.openText(['gcs', 'gct', 'adq', 'skl', 'spl', 'eqp', 'json'], 'Файл GCS');
    if (!f) return;
    let j;
    try {
      j = JSON.parse(f.text);
    } catch (e) {
      return toast('Это не JSON-файл GCS 5', 'bad');
    }
    const ext = (f.name.split('.').pop() || '').toLowerCase(),
      add = [];
    const push = (arr, k) =>
      flat(arr).forEach(o => {
        const it = fromGCS(o, k);
        it.id = uid();
        add.push(it);
      });
    if (j.rows) push(j.rows, { adq: 'trait', skl: 'skill', spl: 'spell', eqp: 'equip' }[ext] || 'trait');
    push(j.traits || j.advantages, 'trait');
    push(j.skills, 'skill');
    push(j.spells, 'spell');
    push(j.equipment, 'equip');
    push(j.other_equipment, 'equip');
    if (!add.length) return toast('В файле нет записей', 'bad');
    lib.items.push(...add);
    save();
    toast(`Импортировано: ${add.length}`);
    draw();
  }
  // библиотека GURPS по разделам: основа для шаблона и подсказки поля «Заменяет»
  let BASE = { trait: [], skill: [], spell: [], equip: [] };
  async function loadBase() {
    try {
      const S = await G$.Sys.get('gurps4'),
        L = await G$.GURPS4.lib(S);
      BASE = { trait: L.traits || [], skill: L.skills || [], spell: L.spells || [], equip: L.equipment || [] };
    } catch (e) {
      /* без библиотеки шаблон и подсказки пусты */
    }
  }
  const baseName = x => (x.description || x.name || '') + (x.specialization ? ` (${x.specialization})` : '');
  function pickBase() {
    const R = G$.Rules;
    if (!R || !R.modal) return;
    const kindName = { trait: 'черту', skill: 'навык', spell: 'заклинание', equip: 'предмет' }[kind];
    const box = R.modal(
      HTM`<h2>Взять за основу</h2><p class="small muted">Выбери ${kindName} из библиотеки: в мастерской появится ее копия, которую можно править.</p>\
        <input type="search" class="gu-bq" placeholder="Поиск по названию" aria-label="Поиск по названию"><ul class="gu-bl"></ul>`,
      'wide'
    );
    const ul = box.querySelector('.gu-bl'),
      qi = box.querySelector('.gu-bq'),
      list = BASE[kind] || [];
    const paint = () => {
      const s = qi.value.trim().toLowerCase(),
        P = list.filter(x => !s || baseName(x).toLowerCase().includes(s)).slice(0, 120);
      ul.innerHTML =
        P.map(
          x =>
            `<li><button type="button" data-gbase="${esc(x.id)}"><b>${esc(baseName(x))}</b><small class="muted">${esc(x.reference || '')}</small></button></li>`
        ).join('') || '<li class="muted">Ничего не найдено.</li>';
    };
    paint();
    qi.addEventListener('input', paint);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-gbase]');
      if (!b) return;
      const src = list.find(x => x.id === b.dataset.gbase);
      if (!src) return;
      const n = fromGCS(clone(src), kind);
      n.id = uid();
      delete n.gid;
      n.name = baseName(src).replace(/\s*\(.*\)$/, '') + ' (своя)';
      n.points = n.points || (kind === 'skill' || kind === 'spell' ? 1 : n.points);
      lib.items.unshift(n);
      cur = n.id;
      save();
      const m = box.closest('#mdl');
      if (m) m.remove();
      draw();
    });
  }
  async function open(el) {
    root = el;
    await load();
    await loadBase();
    draw();
    root.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      const it = lib.items.find(x => x.id === cur);
      if (b.dataset.gk) {
        kind = b.dataset.gk;
        cur = null;
        return draw();
      }
      if (b.dataset.gtpl) return pickBase();
      if (b.dataset.gnew) {
        const n = blank(kind);
        lib.items.unshift(n);
        cur = n.id;
        save();
        return draw();
      }
      if (b.dataset.gsel) {
        cur = b.dataset.gsel;
        return draw();
      }
      if (b.dataset.gall) {
        lib.items.filter(x => x.kind === kind).forEach(x => (x.pick = true));
        save();
        return draw();
      }
      if (b.dataset.gnone) {
        lib.items.forEach(x => (x.pick = false));
        save();
        return draw();
      }
      if (b.dataset.gdup && it) {
        const n = clone(it);
        n.id = uid();
        delete n.gid;
        n.name += ' (копия)';
        lib.items.splice(lib.items.indexOf(it) + 1, 0, n);
        cur = n.id;
        save();
        return draw();
      }
      if (b.dataset.gdel && it) {
        if (!(await askOk(`Удалить «${it.name}»?`))) return;
        lib.items = lib.items.filter(x => x !== it);
        cur = null;
        save();
        return draw();
      }
      if (b.dataset.gsadd && it) {
        (it.secs = it.secs || []).push(['', '']);
        save();
        return draw();
      }
      if (b.dataset.gsdel && it) {
        it.secs.splice(Number(b.dataset.gsdel), 1);
        save();
        return draw();
      }
      if (b.dataset.gwadd && it) return pickPart(it);
      if (b.dataset.gwdel && it) {
        it.parts.splice(Number(b.dataset.gwdel), 1);
        save();
        return draw();
      }
      if (b.dataset.gmadd && it) {
        (it.mods = it.mods || []).push({ name: '', adj: '+10%', on: true });
        save();
        return draw();
      }
      if (b.dataset.gmdel && it) {
        it.mods.splice(Number(b.dataset.gmdel), 1);
        save();
        return draw();
      }
      if (b.dataset.gex) return exportAs(b.dataset.gex);
      if (b.dataset.gimp) return importFile();
    };
    // набор: после правки поля обновляются только карточка и сумма, без перерисовки (фокус и щелчок по кнопке не теряются)
    const packFresh = it => {
      const c = $('.gu-card', root);
      if (c) c.outerHTML = packCard(it);
      for (const el of [$('.gu-cost', root), $('.gu-list li.on small', root)]) if (el) el.textContent = costLabel(it);
    };
    const onField = (e, final) => {
      const t = e.target,
        it = lib.items.find(x => x.id === cur);
      if (t.id === 'gq') {
        q = t.value.toLowerCase();
        const pos = t.selectionStart;
        draw();
        const g = $('#gq', root);
        g.focus();
        g.setSelectionRange(pos, pos);
        return;
      }
      if (t.dataset.gpick && final) {
        const x = lib.items.find(y => y.id === t.dataset.gpick);
        x.pick = t.checked;
        save();
        return draw();
      }
      if (!it) return;
      if (t.dataset.gtag && final) {
        it.tags = it.tags || [];
        it.tags = t.checked ? [...new Set([...it.tags, t.dataset.gtag])] : it.tags.filter(x => x !== t.dataset.gtag);
        save();
        return draw();
      }
      // разделы описания и состав набора: текст пишется сразу, карточка и сумма — по выходу из поля
      if (t.dataset.gs !== undefined) {
        it.secs[Number(t.dataset.gs)][Number(t.dataset.k)] = t.value;
        save();
        if (final) packFresh(it);
        return;
      }
      if (t.dataset.gp !== undefined) {
        const x = it.parts[Number(t.dataset.gp)];
        x[t.dataset.k] = t.dataset.k === 'pts' ? (t.value === '' ? '' : Number(t.value)) : t.value;
        save();
        if (final) packFresh(it);
        return;
      }
      if (t.dataset.gm !== undefined) {
        const m = it.mods[Number(t.dataset.gm)];
        m[t.dataset.k] = t.type === 'checkbox' ? t.checked : t.value;
        save();
        if (t.type === 'checkbox') draw();
        else {
          const c = $('.gu-cost', root);
          if (c) c.textContent = costLabel(it);
          const li = $(`.gu-list li.on small`, root);
          if (li) li.textContent = costLabel(it);
        }
        return;
      }
      if (t.dataset.g) {
        const k = t.dataset.g;
        it[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? (t.value === '' ? '' : Number(t.value)) : t.value;
        save();
        if (t.tagName === 'SELECT' || t.type === 'checkbox') return draw();
        if (final && PACK.has(it.kind)) packFresh(it);
        const c = $('.gu-cost', root);
        if (c) c.textContent = costLabel(it);
        const li = $('.gu-list li.on small', root);
        if (li) li.textContent = costLabel(it);
        const lv = $('#gulvl', root);
        if (lv && it.kind === 'skill') {
          const r = skillRel(it);
          lv.textContent = `Уровень при ${skillPts(it)} оч.: ${
            r === null ? 'не изучен' : ATTR.find(a => a[0] === it.attr)[1] + (r >= 0 ? '+' : '') + r
          }`;
        }
        const h = $('.gu-head h3', root);
        if (h && k === 'name') h.textContent = it.name;
      }
    };
    root.oninput = e => onField(e, false);
    root.onchange = e => onField(e, true);
  }
  // записать недописанное сразу (уход из окна)
  const flush = async () => {
    if (!saveT) return;
    clearTimeout(saveT);
    saveT = null;
    await api.kvSet('gurps-lib', lib);
  };
  return { open, toGCS, fromGCS, traitCost, skillRel, flush };
})();

export { Gurps };

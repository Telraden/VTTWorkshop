import { G$, reg } from './reg.js';

import { Parts, cleanHTML, esc, uid } from './util.js';

import { Secrets } from './lore-secrets.js';
import { prettyLore } from './lore-pretty.js';
import { Names } from './lore-names.js';

import { RichEdit } from './rich-edit.js';
import { Chars } from './data-io.js';
import { sysOfLore } from './sys-ui.js';
import { need } from './lazy.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Lore: () => Lore });
// Лор: книги сеттингов и кампаний — страницы с категориями, ссылками [[Название]], картинками,
// заметками только для ведущего, показом игрокам и поиском через компендиум.
// VTT Workshop © Sardor Isakhodjaev
const Lore = (() => {
  let db = { books: [] },
    loaded = false,
    saveT,
    uiLoaded = false,
    uiT;
  // что помнится между запусками (kv lore:ui): прокрутка списка, последняя страница и раздел у каждой книги, свернутые ветки
  const ui = { scroll: {}, last: {}, cat: {}, wy: {} };
  const saveUi = () => {
    clearTimeout(uiT);
    uiT = setTimeout(() => api.kvSet('lore:ui', { ...ui, fold: [...st.fold] }), 400);
  };
  // последняя открытая страница книги и ее раздел (если страница еще есть)
  const lastOf = b => {
    const pg = b && ui.last[b.id] && b.pages.find(x => x.id === ui.last[b.id]),
      cat = (b && ui.cat[b.id]) || '';
    return { page: pg || null, cat: cat && b.cats.includes(cat) && (!pg || pg.cat === cat) ? cat : '' };
  };
  const KINDS = { campaign: 'Кампания', setting: 'Мир' };
  // подписи разделов: прежние названия в данных книг показываются по-русски (данные не меняются)
  const CAT_RU = { Хоумрулы: 'Домашние правила' };
  const catRu = c => CAT_RU[c] || c;
  const CATS = {
    campaign: [
      'Сессии',
      'Лор',
      'Народы',
      'Домашние правила',
      'Персонажи',
      'Места',
      'Фракции',
      'Предметы',
      'Квесты',
      'Раздаточные',
      'Заметки',
    ],
    setting: ['Места', 'Народы', 'Фракции', 'Боги и культы', 'История', 'Предметы', 'Существа', 'Заметки'],
  };
  const st = {
    book: null,
    cat: '',
    q: '',
    page: null,
    edit: false,
    sort: 'az',
    fold: new Set(),
    home: true,
    camps: false,
    // граф ссылок вместо страницы и его фильтр: книга ('' — эта, '*' — все), тип страницы, метка
    graph: false,
    gf: { book: '', type: '', tag: '', near: false },
    // таблица страниц (0.046): тип, метка, столбец сортировки и направление
    tbl: { on: false, type: '', tag: '', sort: 'title', dir: 1 },
  };
  // типы страниц (по мотивам Monk's Enhanced Journal): подпись в списке, фильтр, свои поля у типа
  const PT = {
    '': ['Заметка', []],
    person: ['Персона', ['Роль', 'Где найти', 'Чего хочет']],
    place: ['Место', ['Где находится', 'Кто главный', 'Чем известно']],
    org: ['Организация', ['Цель', 'Глава', 'Штаб']],
    quest: ['Квест', ['Заказчик', 'Награда', 'Статус']],
    enc: ['Встреча', ['Противники', 'Местность', 'Добыча']],
    shop: ['Лавка', ['Хозяин', 'Товары', 'Цены']],
    loot: ['Добыча', ['Где лежит', 'Что внутри', 'Кому досталось']],
    sess: ['Сессия', ['Номер', 'Дата в игре']],
  };
  // шаблоны страниц (0.046): готовый текст-скелет. Ключ — тип страницы, у которого шаблон подставляется сам
  // (страница без текста), [название, html]. Секрет в шаблоне — метка data-secret="new" (получает свой id при вставке)
  const TPL = {
    person: [
      'НИП',
      '<h2>Внешность</h2><p><br></p><h2>Манера речи</h2><p><br></p><h2>Чего хочет</h2><p><br></p><h2>Что знает</h2><p><br></p><h2>Секрет</h2><div class="lr-sec" data-secret="new"><p>Что НИП скрывает от героев</p></div>',
    ],
    place: [
      'Локация',
      '<h2>Первое впечатление</h2><p><br></p><h2>Кто здесь</h2><p><br></p><h2>Что можно найти</h2><p><br></p><h2>Выходы</h2><p><br></p>',
    ],
    sess: [
      'Сессия',
      '<h2>План</h2><p><br></p><h2>Сцены</h2><ul class="rx-chk"><li data-chk="0">Сцена 1</li><li data-chk="0">Сцена 2</li><li data-chk="0">Сцена 3</li></ul><h2>Заготовки</h2><ul><li>Имена, улики, случайные встречи</li></ul><h2>Итоги</h2><p><br></p>',
    ],
  };
  // чистим разметку страниц и итогов сессий: книга могла прийти из чужого файла
  const scrub = b => {
    (b.pages || []).forEach(p => {
      if (p.html) p.html = cleanHTML(p.html);
      Object.values(p.secrets || {}).forEach(x => {
        if (x && x.html) x.html = cleanHTML(x.html);
      });
    });
    ((b.chron || {}).sess || []).forEach(x => {
      if (x.html) x.html = cleanHTML(x.html);
    });
    return b;
  };
  // загрузка идет один раз за вызов: одновременные ensure() ждут одну и ту же загрузку
  let loadP = null;
  const load = () => loadP || (loadP = loadNow().finally(() => (loadP = null)));
  async function loadNow() {
    db = (await Parts.load('lore', 'books')) || { books: [] };
    db.books = db.books || [];
    db.books.forEach(scrub);
    loaded = true;
    try {
      if (await stdSync()) await Parts.save('lore', 'books', db);
      if (stdMark || stdVer) {
        const was = (await api.kvGet('lore:std', null)) || {};
        if (stdMark || was.seeded) await api.kvSet('lore:std', { ...was, seeded: true, ver: stdVer });
        stdMark = false;
        stdVer = '';
      }
    } catch (e) {
      console.error('stdSync', e);
    }
    try {
      await relink();
    } catch (e) {
      console.error('relink', e);
    }
  }
  // Справочники сеттингов из комплекта (app/lore/<k>.json):
  // - при первом запуске ставятся сами (отметка kv lore:std, удаленный потом справочник больше не возвращается);
  // - если в комплекте новее (rev), у поставленного справочника обновляются страницы, которых пользователь не правил
  //   (у страниц комплекта время правки — ровно полночь, правка в приложении ставит настоящее время), и добавляются новые;
  //   свои страницы и свои правки остаются.
  const STD_AUTO = ['tes', 'wow', 'touhou', 'dnd', 'pf'];
  // АвПП ставится по требованию (stdBook), сам не появляется, но у уже поставленного страницы обновляются по rev
  const STD_UPD = ['avpp'];
  const untouched = p => /T00:00:00(\.000)?Z$/.test(String(p.updated || ''));
  let stdMark = false,
    stdVer = '';
  async function stdSync() {
    const mark = (await api.kvGet('lore:std', null)) || {},
      ver = (G$.APP && G$.APP.version) || '';
    // справочники комплекта меняются только с выпуском: при той же версии пять больших файлов (≈1,5 МБ) при запуске не читаются
    // (проверки Playwright и отметка vtt-lore-resync в localStorage всегда читают их, как раньше)
    if (mark.seeded && ver && mark.ver === ver && !navigator.webdriver && !localStorage.getItem('vtt-lore-resync')) return false;
    stdVer = ver;
    let changed = false;
    for (const k of [...STD_AUTO, ...STD_UPD]) {
      let j;
      try {
        j = await api.assetJson('lore/' + k + '.json');
      } catch (e) {
        continue;
      }
      if (!j || !Array.isArray(j.pages)) continue;
      const rev = Number(j.rev) || 1,
        b = db.books.find(x => x.std === k);
      if (!b) {
        if (STD_UPD.includes(k)) continue;
        // автопроверки (Playwright) начинают с пустого лора: ставим справочники только по их просьбе (vtt-test-std)
        if (mark.seeded || (navigator.webdriver && !localStorage.getItem('vtt-test-std'))) continue;
        const nb = { id: uid(), std: k, stdRev: rev, name: j.name, kind: j.kind || 'setting', desc: j.desc, cats: j.cats, pages: j.pages };
        scrub(nb);
        db.books.push(nb);
        changed = true;
        continue;
      }
      if ((b.stdRev == null ? 1 : Number(b.stdRev) || 0) >= rev) continue;
      const mine = new Map((b.pages || []).map(p => [p.id, p]));
      for (const np of j.pages) {
        const p = mine.get(np.id);
        if (!p) (b.pages = b.pages || []).push({ ...np });
        else if (untouched(p)) Object.assign(p, np);
      }
      if (j.name && /краткая справка/.test(b.name || '')) b.name = j.name;
      b.desc = j.desc || b.desc;
      b.cats = [...new Set([...(j.cats || []), ...(b.cats || [])])];
      b.stdRev = rev;
      scrub(b);
      changed = true;
    }
    // отметка ставится после записи книг (в load), чтобы сбой записи не оставил лор пустым навсегда
    if (!mark.seeded && !(navigator.webdriver && !localStorage.getItem('vtt-test-std'))) stdMark = true;
    return changed;
  }
  // связь персонажа с кампанией: по id книги (campId), имя остается подписью. Старые данные (только имя) привязываются здесь.
  const inCamp = (c, b) => !!b && (c.campId ? c.campId === b.id : !!c.campaign && c.campaign === b.name);
  const campOf = c => db.books.find(b => b.kind === 'campaign' && inCamp(c, b)) || null;
  const calKey = c => 'cal:' + (c.campId || c.campaign || '');
  async function relink() {
    const camps = db.books.filter(b => b.kind === 'campaign');
    if (!camps.length) return;
    for (const b of camps) {
      if (await api.kvGet('cal:' + b.id, null)) continue;
      const old = await api.kvGet('cal:' + b.name, null);
      if (old) await api.kvSet('cal:' + b.id, old);
    }
    for (const x of await api.charList()) {
      if (!x.campaign && !x.campId) continue;
      // копия из сетевой игры: кампания у ведущего, своих книг игрока она не касается
      if (x.net) continue;
      const b = x.campId ? camps.find(k => k.id === x.campId) : camps.find(k => k.name === x.campaign);
      if (!x.campId && b) {
        const f = await api.charLoad(x.id);
        f.campId = b.id;
        await Chars.save(f);
      } else if (x.campId && b && b.name !== x.campaign) {
        const f = await api.charLoad(x.id);
        f.campaign = b.name;
        await Chars.save(f);
      } else if (x.campId && !b) {
        const f = await api.charLoad(x.id);
        delete f.campId;
        await Chars.save(f);
      }
    }
  }
  const persist = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      saveT = null;
      Parts.save('lore', 'books', db);
    }, 300);
  };
  // записать отложенное сохранение сразу; перечитать книги с диска (их поменяло другое окно)
  const flush = async () => {
    if (!saveT) return Parts.idle('lore'); // и уже начатую запись (аудит «с пристрастием», п. 11)
    clearTimeout(saveT);
    saveT = null;
    await Parts.save('lore', 'books', db);
  };
  const plain = html => {
    const d = document.createElement('div');
    d.innerHTML = html || '';
    return d.textContent.replace(/\s+/g, ' ').trim();
  };
  // Кеш текста страниц (0.043): связи и упоминания проходят все страницы книги при каждом открытии — простой текст
  // и развернутые секреты считаются один раз, пока у страницы те же html и updated. Кеш вне данных: в файл не пишется.
  const TXT = new WeakMap();
  const txtOf = x => {
    let c = TXT.get(x);
    const sk = x.secrets ? Object.keys(x.secrets).length : 0;
    if (!c || c.h !== x.html || c.u !== x.updated || c.s !== x.secrets || c.k !== sk)
      TXT.set(x, (c = { h: x.html, u: x.updated, s: x.secrets, k: sk }));
    return c;
  };
  const plainOf = x => {
    const c = txtOf(x);
    if (c.p === undefined) c.p = plain(x.html);
    return c.p;
  };
  const book = () => db.books.find(b => b.id === st.book);
  const page = () => {
    const b = book();
    return b && b.pages.find(p => p.id === st.page);
  };
  // по названию, другому имени (p.aliases) или форме слова: [[Кабестана]] → «Кабестан» (lore-names.js)
  const findTitle = (b, t) => Names.find(b, t);
  // кампания внутри сеттинга: ссылки ищутся сначала в кампании, потом в ее сеттинге
  const parentOf = b => (b && b.parent ? db.books.find(x => x.id === b.parent && x.kind === 'setting') : null);
  const findAny = (b, t) => {
    const p = findTitle(b, t);
    if (p) return { b, p };
    const par = parentOf(b),
      q = par && findTitle(par, t);
    return q ? { b: par, p: q } : null;
  };
  const kids = b => db.books.filter(x => x.parent === b.id);
  // к какой системе относится книга лора: своя пометка (sys), справочник комплекта по своей системе, кампания — по своему
  // сеттингу. Книга без системы (свои миры пользователя) видна при любой системе.
  // система стандартной книги — по полю lore в system.json (wow → avpp, tes → fom2…)
  const sysOf = (b, d = 0) => (b ? b.sys || (b.std && sysOfLore(b.std)) || (d < 4 && parentOf(b) ? sysOf(parentOf(b), d + 1) : '') : '');
  const forSys = (b, sid) => !sid || !sysOf(b) || sysOf(b) === sid;
  // для компендиума: только книги этой системы (sid), без sid — все
  function entries(sid) {
    const out = [];
    const BB = db.books.filter(b => forSys(b, sid));
    BB.forEach(b =>
      b.pages.forEach(p =>
        out.push({
          id: p.id,
          ref: `lore/${b.id}/${p.id}`,
          type: 'lore',
          name: p.title,
          text: ((p.aliases || []).length ? 'Другие имена: ' + p.aliases.join(', ') + '. ' : '') + plainOf(p).slice(0, 4000),
          packId: 'lore:' + b.id,
          packName: b.name,
          cat: p.cat,
          lore: { book: b.id, page: p.id },
          tags: p.tags || [],
        })
      )
    );
    BB.forEach(b =>
      ((b.chron || {}).npcs || []).forEach(n =>
        out.push({
          id: n.id,
          ref: `npc/${b.id}/${n.id}`,
          type: 'lore',
          name: n.name + ' (НИП)',
          text: [n.role, n.faction, n.bio].filter(Boolean).join('\n'),
          packId: 'lore:' + b.id,
          packName: b.name + ': хроника',
          npc: { book: b.id, id: n.id },
          tags: n.tags || [],
        })
      )
    );
    return out;
  }
  function newBook(kind, parent) {
    const b = {
      id: uid(),
      name: kind === 'setting' ? 'Новый мир' : 'Новая кампания',
      kind,
      desc: '',
      cats: [...CATS[kind]],
      pages: [],
      ...(parent ? { parent } : {}),
    };
    db.books.push(b);
    persist();
    return b;
  }
  function newPage(b, title = 'Новая страница', cat) {
    const p = {
      id: uid(),
      title,
      cat: cat || st.cat || b.cats[0],
      html: '',
      tags: [],
      img: '',
      gm: false,
      updated: new Date().toISOString(),
    };
    b.pages.push(p);
    persist();
    return p;
  }
  // [[Название]] или [[Название|текст]]; [[/r 2d6]] — бросок в тексте, а не ссылка
  const LINK_RE = /\[\[([^\]|]{1,80})(?:\|([^\]]{1,80}))?\]\]/g,
    isRoll = t => /^\s*\/(r|б)\s/i.test(t);
  // названия страниц, на которые ссылается текст
  const targets = html => [...(html || '').matchAll(LINK_RE)].map(m => m[1]).filter(t => !isRoll(t));
  // [[Название]] → ссылка; несуществующая страница — пунктиром, клик создаст ее
  // показ страницы: сначала оформление (карточки предметов, перечни колонками — lore-pretty.js), потом ссылки
  function linkify(b, html) {
    return prettyLore(html || '').replace(LINK_RE, (m, t, txt) => {
      if (isRoll(t)) return m;
      const f = findAny(b, t),
        p = f && f.p;
      return `<a href="#" class="lk${p ? '' : ' miss'}${f && f.b !== b ? ' up' : ''}" data-lk="${esc(t)}">${esc(txt || t)}</a>`;
    });
  }
  // ссылки [[…]] на странице x — из текста с секретами: ведущий видит все
  const targetsOf = x => {
    const c = txtOf(x);
    if (c.e === undefined) c.e = Secrets.expand(x, 'edit');
    if (c.tg === undefined) c.tg = targets(c.e);
    return c;
  };
  const backlinks = (b, p) => {
    // упоминание «@страница» (rich-edit.js): data-at="p:<книга>/<страница>"
    const at = `data-at="p:${b.id}/${p.id}"`;
    return b.pages.filter(x => {
      if (x === p) return false;
      const c = targetsOf(x);
      return c.e.includes(at) || c.tg.some(t => findTitle(b, t) === p);
    });
  };

  // непривязанные упоминания (как в Obsidian): страницы, где название или другое имя этой страницы встречается
  // простым текстом в любом падеже, без [[ ]]
  const mentions = (b, p) => {
    const re = Names.mentionRe(p);
    if (!re) return [];
    return b.pages.filter(x => {
      if (x === p || x.own) return false;
      re.lastIndex = 0;
      const c = txtOf(x);
      if (c.m === undefined) c.m = Names.norm(plainOf(x).replace(/\[\[[^\]]*\]\]/g, ' '));
      return re.test(c.m);
    });
  };
  // текстовые узлы страницы, где можно ставить ссылки: не внутри ссылок, кода и упоминаний «@»
  const textNodes = d => {
    const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT),
      L = [];
    while (w.nextNode()) if (!w.currentNode.parentElement.closest('a,code,.rx-at')) L.push(w.currentNode);
    return L;
  };
  // замена упоминаний в тексте вне готовых [[…]]: fn(форма) → строка или null (оставить как есть)
  const swapText = (s, re, fn) =>
    s
      .split(/(\[\[[^\]]*\]\])/)
      .map(part => {
        if (part.startsWith('[[')) return part;
        const N = Names.norm(part);
        let out = '',
          at = 0,
          m;
        re.lastIndex = 0;
        while ((m = re.exec(N))) {
          const form = part.slice(m.index, m.index + m[0].length),
            r = fn(form);
          if (r != null) {
            out += part.slice(at, m.index) + r;
            at = m.index + m[0].length;
          }
        }
        return out + part.slice(at);
      })
      .join('');
  // превращает упоминания страницы p на странице x в ссылки [[Название]] или [[Название|форма]];
  // разметку, готовые ссылки и секреты не трогает (текст секретов лежит в x.secrets, в x.html только метки)
  const linkMentions = (x, p) => {
    const re = Names.mentionRe(p);
    if (!re) return 0;
    const d = document.createElement('div');
    d.innerHTML = x.html || '';
    let n = 0;
    for (const t of textNodes(d)) {
      const v = swapText(t.nodeValue, re, form => (n++, Names.linkFor(p, form)));
      if (v !== t.nodeValue) t.nodeValue = v;
    }
    if (n) {
      x.html = d.innerHTML;
      x.updated = new Date().toISOString();
    }
    return n;
  };
  // упоминания других страниц книги на странице p (имена от 4 букв, любой падеж): [{ form, to }]
  const softOf = (b, p) => {
    const re = Names.bigRe(b);
    if (!re) return [];
    const d = document.createElement('div');
    d.innerHTML = p.html || '';
    const out = [];
    for (const t of textNodes(d))
      swapText(t.nodeValue, re, form => {
        const w = Names.which(b, form);
        if (w && w.p !== p && !w.p.own) out.push({ form, to: w.p });
        return null;
      });
    return out;
  };
  // все такие упоминания на странице p — в ссылки
  const linkSoft = (b, p) => {
    const re = Names.bigRe(b);
    if (!re) return 0;
    const d = document.createElement('div');
    d.innerHTML = p.html || '';
    let n = 0;
    for (const t of textNodes(d)) {
      const v = swapText(t.nodeValue, re, form => {
        const w = Names.which(b, form);
        return w && w.p !== p && !w.p.own ? (n++, Names.linkFor(w.p, form)) : null;
      });
      if (v !== t.nodeValue) t.nodeValue = v;
    }
    if (n) {
      p.html = d.innerHTML;
      p.updated = new Date().toISOString();
    }
    return n;
  };
  // показ страницы ведущему: упоминания других страниц без [[ ]] — тихие ссылки (пунктиром), в данных текст не меняется
  const softLinks = (b, p, html) => {
    const re = Names.bigRe(b);
    if (!re || !html) return html;
    const d = document.createElement('div');
    d.innerHTML = html;
    for (const t of textNodes(d)) {
      if (t.parentElement.closest('.lr-sec-h,h1,h2,h3,h4,.lk')) continue;
      let hit = false;
      const v = swapText(t.nodeValue, re, form => {
        const w = Names.which(b, form);
        if (!w || w.p === p || w.p.own) return null;
        hit = true;
        return '\u0001' + w.p.title + '\u0002' + form + '\u0003';
      });
      if (!hit) continue;
      const f = document.createDocumentFragment();
      v.split(/(\u0001[^\u0003]*\u0003)/).forEach(part => {
        if (!part.startsWith('\u0001')) return part && f.append(part);
        const [to, form] = part.slice(1, -1).split('\u0002'),
          a = document.createElement('a');
        a.href = '#';
        a.className = 'lk soft';
        a.dataset.lk = to;
        a.title = `Упоминание страницы «${to}» без ссылки. Щелчок — открыть`;
        a.textContent = form;
        f.append(a);
      });
      t.replaceWith(f);
    }
    return d.innerHTML;
  };

  // внутреннее для экрана «Лор» (lore-screen.js — ленивый модуль, грузится при первом открытии)
  const I = {
    get db() {
      return db;
    },
    get loaded() {
      return loaded;
    },
    get uiLoaded() {
      return uiLoaded;
    },
    set uiLoaded(v) {
      uiLoaded = v;
    },
    CATS,
    KINDS,
    PT,
    TPL,
    backlinks,
    book,
    catRu,
    findAny,
    htmlToMd: (h, base) => htmlToMd(h, base),
    inCamp,
    kids,
    lastOf,
    linkMentions,
    linkSoft,
    linkify,
    load,
    mentions,
    newBook,
    newPage,
    page,
    parentOf,
    persist,
    plain,
    relink,
    saveUi,
    scrub,
    softLinks,
    softOf,
    st,
    targets,
    ui,
  };
  const open = (root, opts) => need('loreScreen').then(m => m.openLore(I, root, opts));
  // Markdown страницы (0.046 — общий rich-edit.js: таблицы, чек-листы, нумерация, блоки); base — уровень заголовка страницы
  const htmlToMd = (html, base = 3) => RichEdit.toMd(html, base);
  return {
    load,
    open,
    persist,
    entries,
    KINDS,
    books: sid => db.books.filter(b => forSys(b, sid)).map(b => ({ id: b.id, name: b.name, kind: b.kind })),
    sysOf,
    book: id => db.books.find(b => b.id === id),
    newCampaign: (name, sys) => {
      const b = newBook('campaign');
      b.name = name;
      if (sys) b.sys = sys;
      persist();
      return b;
    },
    // убрать книгу целиком (пробная кампания)
    dropBook: id => {
      db.books = db.books.filter(b => b.id !== id);
      db.books.forEach(x => {
        if (x.parent === id) delete x.parent;
      });
      persist();
    },
    inCamp,
    campOf,
    calKey,
    relink,
    byName: n => db.books.find(b => b.kind === 'campaign' && b.name === n),
    // все кампании (окно папок файлов, lib-win.js): id и имя
    campaigns: () => db.books.filter(b => b.kind === 'campaign' && !b.net).map(b => ({ id: b.id, name: b.name })),
    // где сейчас открыт лор (для вкладок): книга и страница, или библиотека
    where: () => (st.home ? { book: null, page: null } : { book: st.book, page: st.page }),
    save: () => persist(),
    flush,
    reload: async () => {
      await flush();
      await load();
    },
    // сетевая игра у игрока: копия книги кампании от ведущего (app/net-lore.js). Своя книга с тем же номером не затирается
    putNet: async (b, meta) => {
      if (!loaded) await load();
      const i = db.books.findIndex(x => x.id === b.id);
      if (i >= 0 && !db.books[i].net) return false;
      const nb = { ...b, net: meta };
      if (i >= 0) db.books[i] = nb;
      else db.books.push(nb);
      await Parts.save('lore', 'books', db);
      return true;
    },
    ensure: async () => {
      if (!loaded) await load();
    },
    // страница справочника из комплекта (lore/<std>.json) по названию: справочник ставится, если его еще нет;
    // возвращает { book, page } или null. Нужна мастеру персонажа: «Лор расы»
    stdPage: async (std, title) => {
      const b = await Lore.stdBook(std);
      if (!b) return null;
      const t = String(title || '').toLowerCase(),
        page = (b.pages || []).find(p => String(p.title || '').toLowerCase() === t);
      return page ? { book: b.id, page: page.id } : null;
    },
    // справочник из комплекта целиком (lore/<std>.json): ставится, если его еще нет; нужен справочнику мира на столе
    stdBook: async std => {
      if (!std) return null;
      if (!loaded) await load();
      let b = db.books.find(x => x.std === std);
      if (!b) {
        let j;
        try {
          j = await api.assetJson('lore/' + std + '.json');
        } catch (e) {
          return null;
        }
        if (!j || !Array.isArray(j.pages)) return null;
        b = {
          id: uid(),
          std,
          stdRev: Number(j.rev) || 1,
          name: j.name,
          kind: j.kind || 'setting',
          desc: j.desc,
          cats: j.cats,
          pages: j.pages,
        };
        scrub(b);
        db.books.push(b);
        persist();
      }
      return b;
    },
    // новая запись в книге: init { title, cat, text, gm, tags } (text — простой текст, абзацы по пустой строке); возвращает страницу
    addPage: (id, init = {}) => {
      const b = db.books.find(x => x.id === id);
      if (!b) return null;
      const p = newPage(b, init.title || 'Новая запись', init.cat);
      if (init.gm != null) p.gm = !!init.gm;
      if (init.tags) p.tags = init.tags;
      if (init.text)
        p.html = String(init.text)
          .split(/\n{2,}/)
          .map(t => '<p>' + esc(t).replace(/\n/g, '<br>') + '</p>')
          .join('');
      persist();
      return p;
    },
    // окно записи поверх текущего экрана (lore-win.js): { book, id } или { book, new: { title, cat, text, gm } }
    openWindow: o => (G$.LoreWin ? G$.LoreWin.open(o) : null),
    // страница по названию из ссылки [[…]] (своя книга или книга сеттинга): { book, id } или null; игроку — без страниц только для ведущего
    resolve: (id, title, who = 'gm') => {
      const b = db.books.find(x => x.id === id),
        f = b && findAny(b, title);
      return f && f.p && (who === 'gm' || (!f.p.gm && !f.p.own)) ? { book: f.b.id, id: f.p.id } : null;
    },
    // страница для чтения вне лора (справочник на столе): { title, cat, html }; игрокам — без заметок ведущего
    read: (id, pid, who = 'gm') => {
      const b = db.books.find(x => x.id === id),
        p = b && (b.pages || []).find(x => x.id === pid);
      return p && (who === 'gm' || (!p.gm && !p.own))
        ? // любой читатель, кроме ведущего, получает текст как игроки: без закрытых секретов
          { title: p.title, cat: p.cat || '', html: linkify(b, Secrets.expand(p, who === 'gm' ? 'gm' : 'players')) }
        : null;
    },
  };
})();

export { Lore };

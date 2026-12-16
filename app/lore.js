import { G$, reg } from './reg.js';
import { Morph } from './ui-morph.js';
import { HTM, $, Parts, cleanHTML, esc, icon, uid } from './util.js';

import { icoSrc } from './icons.js';
import { normQ, smartHit } from './util-base.js';
import { makeEvents } from './lore-events.js';
import { makeViews } from './lore-views.js';
import { makeLoreGraph } from './lore-graph.js';
import { Secrets } from './lore-secrets.js';
import { prettyLore } from './lore-pretty.js';
import { Names } from './lore-names.js';
import { LoreHist } from './lore-hist.js';
import { RichEdit } from './rich-edit.js';
import { Chars } from './data-io.js';
import { sysOfLore } from './sys-ui.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Lore: () => Lore });
// Лор: книги сеттингов и кампаний — страницы с категориями, ссылками [[Название]], картинками,
// заметками только для ведущего, показом игрокам и поиском через компендиум.
// VTT Workshop © Sardor Isakhodjaev
// копия книги кампании из сетевой игры: пометка с ведущим и временем; правки в ней заменятся при следующей игре
const netTag = b =>
  b && b.net
    ? `<span class="lr-net" data-tip="Копия от ведущего${b.net.gm ? ' «' + esc(b.net.gm) + '»' : ''}, обновлена ${new Date(b.net.t || Date.now()).toLocaleString('ru-RU')}. Своя правка здесь заменится его версией при следующей игре.">копия от ведущего${b.net.gm ? ' ' + esc(b.net.gm) : ''}</span>`
    : '';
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

  async function open(root, opts = {}) {
    if (!loaded) await load();
    // без указания книги открывается библиотека: крупные плитки сеттингов и кампаний
    st.home = !(opts.book || opts.page);
    if (opts.book) st.book = opts.book;
    if (opts.page) {
      st.page = opts.page;
      st.edit = false;
      st.graph = false;
    }
    if (!book()) st.book = db.books[0] ? db.books[0].id : null;
    const chars = await api.charList();
    if (!uiLoaded) {
      uiLoaded = true;
      const u = (await api.kvGet('lore:ui', null)) || {};
      for (const k of ['scroll', 'last', 'cat', 'wy']) ui[k] = u[k] && typeof u[k] === 'object' ? u[k] : {};
      st.fold = new Set(Array.isArray(u.fold) ? u.fold : []);
    }
    // список страниц перерисовывается целиком: прокрутка списка, открытая страница и раздел помнятся по книге
    let shown = { book: null, page: null, graph: false };
    const narrow = () => matchMedia('(max-width: 900px)').matches;
    const draw = () => {
      const L0 = $('.lr-l', root);
      if (L0 && shown.book && L0.offsetParent && !narrow()) ui.scroll[shown.book] = L0.scrollTop;
      if (L0 && shown.book && narrow() && !shown.page && !shown.graph) ui.wy[shown.book] = Math.round(scrollY);
      const was = shown;
      draw0();
      const b = book(),
        L = $('.lr-l', root);
      shown = { book: L && b ? b.id : null, page: L ? st.page : null, graph: !!(L && st.graph) };
      if (!L) return;
      if (st.page) ui.last[b.id] = st.page;
      ui.cat[b.id] = st.cat;
      ui.fold = [...st.fold];
      L.scrollTop = ui.scroll[b.id] || 0;
      L.onscroll = () => {
        if (narrow() || shown.book !== b.id) return;
        ui.scroll[b.id] = L.scrollTop;
        saveUi();
      };
      const changed = st.page !== was.page || b.id !== was.book || shown.graph !== was.graph;
      if (changed && !narrow()) {
        // открытая страница видна в списке: если она за краем — список прокручивается к ней
        const on = $('.lr-list .on', L);
        if (on) {
          const r = on.getBoundingClientRect(),
            c = L.getBoundingClientRect();
          if (r.top < c.top || r.bottom > c.bottom) L.scrollTop += r.top - c.top - c.height / 3;
        }
      }
      if (changed && narrow()) {
        // узкий экран: открытая страница вместо списка, наверху; назад — к тому же месту списка
        if (st.page || st.graph) {
          const m = $('.lr-m', root),
            top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h')) || 52;
          if (m) scrollTo(0, Math.max(0, m.getBoundingClientRect().top + scrollY - top - 8));
        } else if (was.page || was.graph) scrollTo(0, ui.wy[b.id] || 0);
      }
      saveUi();
    };
    const draw0 = () => {
      const b = book();
      if (!b) {
        Morph.html(
          root,
          HTM`<section class="blk lr-empty"><h2>Лор</h2><p class="lr-intro">Здесь хранится все о мире и кампаниях: места, персонажи ведущего, фракции, сессии и раздаточные материалы. \
            Чтобы сослаться на другую страницу, напиши ее название в двойных квадратных скобках: [[Название]]. Любую страницу можно найти через компендиум (Ctrl+Q), а картинку или текст — показать игрокам на втором экране.</p>
        <div \
            class="row gap frow">\
            <button type="button" class="btn" data-lnb="campaign">${icon('plus')}Кампания</button><button type="button" class="btn ghost" data-lnb="setting">${icon('plus')}\
            Мир</button>\
            <button type="button" class="btn ghost" data-limp="1">${icon('import')}Из файла</button><button type="button" class="btn ghost" data-lmd="1">${icon('import')}Из Obsidian или Notion</button><button type="button" class="btn ghost" data-lstd="1">${icon('journal')}\
            Готовые \
            справочники миров</button>\
            </div></section>`
        );
        return;
      }
      // значки: раздела — по его названию, книги — свой (b.icon из библиотеки значков) или по виду книги
      const CAT_IC = [
        [/мир|обзор|вселен|космо|план/i, 'planet'],
        [/народ|рас[аы]|существ|бестиар|монстр/i, 'dna'],
        [/истори|хрон|летопис|времен/i, 'u-timeline'],
        [/географ|континент|провинц|мест|регион|карт|город/i, 'map'],
        [/бог|религ|культ|пантеон/i, 'light'],
        [/фракц|сил[ыа]|орден|гильд|дом|полит/i, 'u-faction'],
        [/маги|чар|школ/i, 'u-magic'],
        [/персон|нип|герои/i, 'u-characters'],
        [/сесси|журнал|приключ/i, 'quill'],
        [/предмет|артефакт|снаряж/i, 'backpack'],
        [/хоумрул|правил/i, 'scales'],
        [/квест|задани/i, 'u-quest'],
        [/лор|знани/i, 'u-lore'],
      ];
      const catIcon = c => icon((CAT_IC.find(([re]) => re.test(c || '')) || [0, 'texts'])[1]);
      const bIcon = (x, cls = '') =>
        x.icon
          ? `<img class="ico lr-ic ${cls}" src="${icoSrc(x.icon)}" alt="">`
          : icon(x.kind === 'setting' ? 'planet' : 'u-campaign', cls);
      // библиотека в два шага: сначала крупные плитки сеттингов, затем у выбранного сеттинга — «Лор» и «Кампании»
      const tile = (x, big) =>
        HTM`<button type="button" class="lr-tile${big ? ' big' : ''}" data-lgo="${x.id}"${x.kind !== 'setting' ? ` draggable="true" data-bdrag="${x.id}"` : ` data-bdrop="${x.id}"`}>\
          ${bIcon(x)}${bIcon(x, 'lr-bg')}<b>${esc(x.name)}</b><small>${x.pages.length} стр.${
            x.kind === 'setting' && kids(x).length ? ' · кампаний: ' + kids(x).length : ''
          }</small></button>`;
      if (st.home === 'set' && b.kind === 'setting') {
        const K = kids(b);
        Morph.html(
          root,
          HTM`<section class="blk lr-home"><div class="row between"><h2><button type="button" class="btn ghost sm" data-lhome="1" data-tip="Ко всем мирам" aria-label="Ко всем мирам">←</button> ${esc(b.name)}</h2>\
            <button type="button" class="x" data-lbook="1" data-tip="Книга: название, описание, файл" aria-label="Книга: название, описание, файл">${icon('settings')}</button></div>
          <div class="lr-tiles lr-two"><button type="button" class="lr-tile big" data-lopen="camps">${icon('u-campaigns')}${icon('u-campaigns', 'lr-bg')}<b>Кампании</b><small>${
            K.length ? 'всего: ' + K.length : 'пока нет'
          } · сессии, НИП, раздаточные материалы</small></button>\
            <button type="button" class="lr-tile big" data-lopen="lore">${icon('u-lore')}${icon('u-lore', 'lr-bg')}<b>Лор</b><small>${b.pages.length} стр.${
              b.cats && b.cats.length ? ' · ' + esc(b.cats.slice(0, 5).join(', ')) : ''
            }</small></button></div>
          ${
            st.camps
              ? `<h3>Кампании мира</h3><div class="lr-tiles">${K.map(x => tile(x)).join('')}<button type="button" class="lr-tile add" data-lnb="campaign">${icon('plus')}<b>Новая кампания</b><small>появится в библиотеке; вложить в мир — перетащить на его плитку</small></button></div>`
              : ''
          }</section>`
        );
        return;
      }
      if (st.home) {
        const SS = db.books.filter(x => x.kind === 'setting'),
          fr = db.books.filter(x => x.kind !== 'setting' && !parentOf(x));
        Morph.html(
          root,
          HTM`<section class="blk lr-home"><div class="row between"><h2>Библиотека лора</h2><span class="row gap frow">\
            <button type="button" class="btn sm" data-lnb="setting">${icon('plus')}Мир</button><button type="button" class="btn ghost sm" data-lnb="campaign">${icon('plus')}Кампания</button>\
            <button type="button" class="btn ghost sm" data-limp="1">${icon('import')}Из файла</button><button type="button" class="btn ghost sm" data-lmd="1">${icon('import')}Из Obsidian или Notion</button>\
            <button type="button" class="btn ghost sm" data-lzip="all">${icon('export')}Весь лор в .zip</button><button type="button" class="btn ghost sm" data-lstd="1">${icon('journal')}Готовые справки</button></span></div>
          ${SS.length ? `<h3>Миры</h3><div class="lr-tiles">${SS.map(x => tile(x, true)).join('')}</div>` : ''}
          <h3 data-bdrop="">Кампании без мира</h3>${
            fr.length
              ? `<div class="lr-tiles">${fr.map(x => tile(x)).join('')}</div>`
              : '<p class="muted small">Здесь появятся кампании, у которых не выбран мир.</p>'
          }
          <p class="muted small">Выбери мир, чтобы открыть его кампании и лор. Кампанию можно перетащить на плитку мира.</p></section>`
        );
        return;
      }
      const q = normQ(st.q.trim()),
        p = page();
      const match = x =>
        (!st.cat || x.cat === st.cat) &&
        (!q ||
          smartHit(x.title + ' ' + (x.aliases || []).join(' ') + ' ' + (x.tags || []).join(' '), q) ||
          normQ(plain(x.html)).includes(q));
      const sorter =
        st.sort === 'new'
          ? (x, y) => (y.updated || '').localeCompare(x.updated || '')
          : st.sort === 'manual'
            ? (x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.title.localeCompare(y.title, 'ru')
            : (x, y) => x.title.localeCompare(y.title, 'ru');
      // дерево страниц: вложенные страницы под родителем; при поиске — плоский список совпадений
      const flat = !!q,
        M = b.pages.filter(match),
        ids = new Set(M.map(x => x.id));
      const childrenOf = id =>
        M.filter(x => (x.parent || '') === id || (!flat && id === '' && x.parent && !ids.has(x.parent))).sort(sorter);
      const row = (x, lvl) => {
        const ch = flat ? [] : M.filter(y => y.parent === x.id),
          open = !st.fold.has(x.id);
        return HTM`<li style="--lvl:${lvl}" draggable="true" data-pdrag="${x.id}"><button type="button" data-lp="${x.id}" class="${x.id === st.page ? 'on' : ''}">${
          ch.length ? `<span class="lr-tw" data-lfold="${x.id}">${open ? '▾' : '▸'}</span>` : '<span class="lr-tw"></span>'
        }\
          ${x.img ? `<img src="${x.img}" alt="">` : ''}<span>\
          <b>${esc(x.title)}</b><small>${x.ptype && PT[x.ptype] ? esc(PT[x.ptype][0]) + ' · ' : ''}${(b.marks || []).includes(x.id) ? '★ ' : ''}${esc(x.cat)}${x.gm ? ' · ведущему' : ''}\
          ${ch.length ? ' · ' + ch.length + ' влож.' : ''}</small>\
          </span></button><button type="button" class="lr-add" data-lnpin="${x.id}" data-tip="Новая страница внутри «${esc(x.title)}»" aria-label="Новая страница внутри «${esc(x.title)}»">+</button></li>${
            open
              ? ch
                  .sort(sorter)
                  .map(y => row(y, lvl + 1))
                  .join('')
              : ''
          }`;
      };
      const list = flat
        ? M.sort(sorter)
            .map(x => row(x, 0))
            .join('')
        : childrenOf('')
            .map(x => row(x, 0))
            .join('');
      Morph.html(
        root,
        HTM`<div class="lr lr3${p || st.graph || st.tbl.on ? ' lr-open' : ''}">
        <div class="lr-top blk frow"><button type="button" class="btn ghost sm" data-lhome="1">← Библиотека</button>\
          <button type="button" class="lr-icb" data-lico="1" data-tip="Значок книги: свой или из библиотеки значков">${bIcon(b)}</button><b class="lr-bt">${esc(b.name)}</b>${netTag(b)}\
          <button type="button" class="btn ghost sm${st.graph ? ' on' : ''}" data-lgraph="${st.graph ? 0 : 1}">${icon('u-lore-graph')}Связи</button>\
          <button type="button" class="btn ghost sm${st.tbl.on ? ' on' : ''}" data-ltbl="${st.tbl.on ? 0 : 1}">${icon('u-table')}Таблица</button>\
          <nav class="lr-tabs" aria-label="Разделы">\
          <button type="button" data-lcat=""${!st.cat ? ' class="on"' : ''}>Все <small>${b.pages.length}</small></button>${b.cats
            .map(
              c =>
                `<button type="button" data-lcat="${esc(c)}" data-cdrop="${esc(c)}"${st.cat === c ? ' class="on"' : ''}>${catIcon(c)}${esc(catRu(c))} <small>${b.pages.filter(x => x.cat === c).length}</small></button>`
            )
            .join('')}</nav>${
            (b.kind === 'setting' ? kids(b) : []).length
              ? `<span class="lr-camps"><small class="muted">Кампании:</small>${kids(b)
                  .map(k => `<button type="button" data-lgo="${k.id}">${bIcon(k)}${esc(k.name)}</button>`)
                  .join('')}</span>`
              : ''
          }</div>
        <aside class="lr-l blk"><div class="row between"><b class="lr-bt">${esc(b.name)}</b><button type="button" class="x" data-lbook="1" data-tip="Книга: \
          название, мир, описание, файл" aria-label="Книга: \
          название, мир, описание, файл">${icon('settings')}</button>\
          </div>
          ${
            parentOf(b)
              ? HTM`<p class="small muted">в мире <a href="#" class="lk" data-lgo="${parentOf(b).id}">${esc(parentOf(b).name)}</a>\
                </p>`
              : ''
          }\
          
          \
          <input class="lr-q" type="search" placeholder="Поиск по книге" value="${esc(st.q)}">

          \
          <div class="row gap">\
          <button type="button" class="btn sm" data-lnp="1">${icon('plus')}Страница${st.cat ? ': ' + esc(st.cat) : ''}</button>\
          <select class="lr-sort" data-tip="Порядок" aria-label="Порядок"><option value="az"${st.sort === 'az' ? ' selected' : ''}>А–Я</option>\
          <option value="new"${st.sort === 'new' ? ' selected' : ''}>Сначала новые</option>\
          <option value="manual"${st.sort === 'manual' ? ' selected' : ''}>Вручную</option></select></div>
          ${
            st.sort === 'manual'
              ? '<p class="muted small lr-hint">Страницы можно перетаскивать, чтобы поменять порядок, или бросить на раздел, чтобы перенести туда.</p>'
              : '<p class="muted small lr-hint">Страницу можно перетащить на раздел.</p>'
          }\
          
          \
          ${
            (b.marks || []).length
              ? `<div class="lr-bm">${b.marks
                  .map(id => b.pages.find(x => x.id === id))
                  .filter(Boolean)
                  .map(x => `<button type="button" data-lbm="${x.id}">★ ${esc(x.title)}</button>`)
                  .join('')}</div>`
              : ''
          }
          \
          <ul class="lr-list">${list || '<li class="muted">Страниц нет. Создай первую или поменяй поиск.</li>'}</ul>\
          </aside>
        <section class="lr-m blk">${
          p || st.graph || st.tbl.on ? '<button type="button" class="btn ghost sm lr-back" data-lback="1">← Список страниц</button>' : ''
        }${st.graph ? LG.html(b) : st.tbl.on && !(p && st.edit) ? tableHTML(b, M) : p ? pageHTML(b, p, chars) : bookHTML(b, chars)}</section></div>`
      );
      if (st.graph) LG.mount($('.lg-box', root), b);
      else if (p && st.edit) {
        const ed = $('.lr-ed', root);
        ed.oninput = () => {
          LoreHist.before(p);
          Secrets.store(p, ed);
          p.updated = new Date().toISOString();
          persist();
        };
      }
    };
    // таблица страниц (как база данных Notion): строки — страницы раздела (и поиска), столбцы — поля типа, метки, дата
    const tableHTML = (b, M) => {
      const T = st.tbl,
        rows = M.filter(x => (!T.type || (x.ptype || '') === T.type) && (!T.tag || (x.tags || []).includes(T.tag))),
        tags = [...new Set(M.flatMap(x => x.tags || []))].sort((x, y) => x.localeCompare(y, 'ru')),
        F = T.type ? (PT[T.type] || PT[''])[1] : [],
        val = (x, k) =>
          k === 'title'
            ? x.title || ''
            : k === 'type'
              ? (PT[x.ptype || ''] || PT[''])[0]
              : k === 'tags'
                ? (x.tags || []).join(', ')
                : k === 'upd'
                  ? x.updated || ''
                  : ((x.pf || {})[x.ptype || ''] || [])[Number(k.slice(1))] || '';
      rows.sort((x, y) => T.dir * String(val(x, T.sort)).localeCompare(String(val(y, T.sort)), 'ru', { numeric: true }));
      const cols = [
        ['title', 'Название'],
        ...(T.type ? [] : [['type', 'Тип']]),
        ...F.map((f, i) => ['f' + i, f]),
        ['tags', 'Метки'],
        ['upd', 'Изменено'],
      ];
      const th = ([k, n]) =>
        `<th scope="col" aria-sort="${T.sort === k ? (T.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-ltsort="${k}" data-tip="Сортировать">${esc(n)}${T.sort === k ? (T.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
      const td = (x, [k]) =>
        k === 'title'
          ? `<td><a href="#" class="lk" data-lp2="${x.id}">${esc(x.title || 'Без названия')}</a>${x.gm ? ' <small class="muted">ведущему</small>' : ''}</td>`
          : k === 'type'
            ? `<td>${esc(val(x, k))}</td>`
            : k === 'upd'
              ? `<td class="small muted">${x.updated && !isNaN(new Date(x.updated)) ? new Date(x.updated).toLocaleDateString('ru-RU') : '—'}</td>`
              : k === 'tags'
                ? `<td><input data-ltg="${x.id}" value="${esc(val(x, k))}" aria-label="Метки: ${esc(x.title)}"></td>`
                : `<td><input data-ltf="${x.id}|${k.slice(1)}" value="${esc(val(x, k))}" aria-label="${esc(F[Number(k.slice(1))])}: ${esc(x.title)}"></td>`;
      return HTM`<div class="lr-h"><h2>Таблица страниц${st.cat ? ': ' + esc(catRu(st.cat)) : ''}</h2></div>\
        <div class="row gap wrap lr-tf"><label class="f">Тип<select data-ltt="type"><option value="">все типы</option>${Object.entries(PT)
          .map(([k, v]) => `<option value="${k || '-'}"${T.type === k && T.type ? ' selected' : ''}>${esc(v[0])}</option>`)
          .join('')}</select></label><label class="f">Метка<select data-ltt="tag"><option value="">все</option>${tags
          .map(t => `<option${T.tag === t ? ' selected' : ''}>${esc(t)}</option>`)
          .join(
            ''
          )}</select></label><span class="muted small">Строк: ${rows.length}. Поля можно править прямо в ячейке; щелчок по заголовку — сортировка.</span></div>\
        ${
          rows.length
            ? `<div class="lr-tblw"><table class="rx-tbl lr-tbl"><thead><tr>${cols.map(th).join('')}</tr></thead><tbody>${rows
                .map(x => `<tr data-ltr="${x.id}">${cols.map(c => td(x, c)).join('')}</tr>`)
                .join('')}</tbody></table></div>`
            : '<p class="muted">Таких страниц нет. Поменяй тип, метку, раздел или поиск.</p>'
        }`;
    };
    // Лор: вид страницы и вид книги (чтение и правка, поля типов страниц, ссылки, персонажи кампании) — в lore-views.js
    const $Views = {
      get KINDS() {
        return KINDS;
      },
      get PT() {
        return PT;
      },
      get backlinks() {
        return backlinks;
      },
      get mentions() {
        return mentions;
      },
      get linkMentions() {
        return linkMentions;
      },
      get db() {
        return db;
      },
      get inCamp() {
        return inCamp;
      },
      get kids() {
        return kids;
      },
      get linkify() {
        return linkify;
      },
      get st() {
        return st;
      },
      get TPL() {
        return TPL;
      },
      softOf,
      softLinks,
    };
    const { pageHTML, bookHTML } = makeViews($Views);
    // страница другой книги (из графа): переключить книгу и открыть
    const openAt = (bid, pid) => {
      const bk = db.books.find(x => x.id === bid),
        pg = bk && bk.pages.find(x => x.id === pid);
      if (!pg) return;
      st.book = bk.id;
      st.home = false;
      st.cat = '';
      go(pg);
    };
    // Лор: граф ссылок — в lore-graph.js
    const LG = makeLoreGraph({
      get db() {
        return db;
      },
      st,
      PT,
      findAny,
      targets,
      persist,
      openAt,
      plain,
    });
    const go = (pg, edit = false, nohist = false) => {
      if ((pg ? pg.id : null) !== st.page) st.mentOn = false;
      st.page = pg ? pg.id : null;
      st.edit = edit;
      st.graph = false;
      if (pg) st.tbl.on = false;
      if (pg && !nohist) {
        st.hist = (st.hist || []).slice(0, (st.hi ?? -1) + 1);
        if (st.hist[st.hist.length - 1] !== pg.id) st.hist.push(pg.id);
        st.hi = st.hist.length - 1;
      }
      draw();
    };
    // Лор: обработчики — нажатия, перетаскивание страниц и книг, ввод и изменения полей — в lore-events.js
    const $Events = {
      get CATS() {
        return CATS;
      },
      get book() {
        return book;
      },
      get db() {
        return db;
      },
      get draw() {
        return draw;
      },
      get findAny() {
        return findAny;
      },
      get plain() {
        return plain;
      },
      get go() {
        return go;
      },
      get htmlToMd() {
        return htmlToMd;
      },
      get linkify() {
        return linkify;
      },
      get newBook() {
        return newBook;
      },
      get newPage() {
        return newPage;
      },
      get open() {
        return open;
      },
      get page() {
        return page;
      },
      get parentOf() {
        return parentOf;
      },
      get persist() {
        return persist;
      },
      get relink() {
        return relink;
      },
      get root() {
        return root;
      },
      get scrub() {
        return scrub;
      },
      get st() {
        return st;
      },
      get linkMentions() {
        return linkMentions;
      },
      get openAt() {
        return openAt;
      },
      get lastOf() {
        return lastOf;
      },
      get PT() {
        return PT;
      },
      get TPL() {
        return TPL;
      },
      mentions,
      linkSoft,
    };
    const {} = makeEvents($Events);
    draw();
  }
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

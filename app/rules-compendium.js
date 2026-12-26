import { G$ } from './reg.js';
import { Sys } from './systems.js';
import { $, $$, HTM, esc, icoTag, h, icon, toast, uid, escLayer } from './util.js';
import { Shop } from './shop.js';
import { COL_RU, SCL_RU } from './spell-cols.js';
import { normQ, smartHit } from './util-base.js';
import { Books } from './books.js';
import { trAlt, trEntry, trFind, trHtml } from './tr-view.js';
import { BookView } from './book-view.js';
import { gearOf, WCLS, HANDS, MATS, PARTS } from './gurps-gear-kind.js';
import { Chars } from './data-io.js';
import { SysUi, gurpsy, sysCap } from './sys-ui.js';
// Компендиум (Ctrl+Q) и боковая панель добавления: поиск, фильтры, карточка записи, «взять персонажу», свои описания и книги
// VTT Workshop © Sardor Isakhodjaev. Вынесено из rules.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
// текст записи: строка — абзац, «## заголовок» — подзаголовок, подряд идущие «- пункт» — список
const cpText = t => {
  const out = [];
  let ul = [];
  const flush = () => {
    if (ul.length) out.push(`<ul class="cp-ul">${ul.join('')}</ul>`);
    ul = [];
  };
  for (const p of String(t || '').split('\n')) {
    const x = p.trim();
    if (!x) continue;
    if (x.startsWith('- ')) {
      ul.push(`<li>${esc(x.slice(2))}</li>`);
      continue;
    }
    flush();
    out.push(x.startsWith('## ') ? `<h4>${esc(x.slice(3))}</h4>` : `<p>${esc(x)}</p>`);
  }
  flush();
  return out.join('');
};
const COLL = new Intl.Collator('ru', { numeric: true });
// переводы D&D и PF2e (tr-view.js): русское имя — подписью, если у записи нет второго имени; русский текст — для поиска
const cpPrep = L => {
  for (const e of L) {
    const r = e.tr || e.raw;
    if (!r || !(r.ruName || r.ruDesc)) continue;
    e.alt = trAlt(e);
    e._trq = trFind(r);
  }
  return L;
};
function makeCompendium(X) {
  let cpSys = '';
  async function compendium(q = '', type = '', opt = {}) {
    if (!X.loaded) await X.load();
    // система компендиума: у открытого персонажа — его система; иначе та, что выбрана в самом окне (помнится до закрытия приложения)
    const inChar = typeof G$.state !== 'undefined' && G$.state.view === 'char' && G$.state.sys,
      S = opt.sys ? await api.sysGet(opt.sys) : inChar ? G$.state.sys : cpSys ? await api.sysGet(cpSys) : await X.sysNow(),
      sysAll = opt.side ? [] : (await api.sysList()).filter(x => Sys.eng(x)),
      st = { q, type: type || '', pack: '', cur: null };
    if (opt.sys) cpSys = opt.sys;
    {
      const E = Sys.eng(S);
      if (E && E.lib) await E.lib(S);
    }
    const cpHTML = HTM`<h2>Компендиум</h2><div class="cp"><div class="cp-l">${
      sysAll.length > 1
        ? `<label class="cp-lbl cp-sysl">Система<select class="cp-sysel">${sysAll
            .map(x => `<option value="${esc(x.id)}"${x.id === S.id ? ' selected' : ''}>${esc(x.name)}</option>`)
            .join('')}</select></label>`
        : ''
    }<input class="cp-q" type="search" placeholder="Поиск по названию и тексту" value="${esc(q)}">
      \
      <div class="row gap cp-f frow">\
      <select class="cp-t"><option value="">Все типы</option>${Object.entries(X.TYPES)
        .map(([k, n]) => `<option value="${k}">${n}</option>`)
        .join('')}</select>\
      <label class="cp-lbl">Источник<select class="cp-p"><option value="">Все источники</option><option value="book">${esc(S.source || 'Книга правил')}</option>${X.enabled(
        S.id
      )
        .map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join('')}\
      ${
        typeof G$.Lore !== 'undefined'
          ? G$.Lore.books(S.id)
              .map(b => `<option value="lore:${esc(b.id)}">Лор: ${esc(b.name)}</option>`)
              .join('')
          : ''
      }\
      </select></label>\
      </div>
      <details class="cp-more"><summary>Еще фильтры</summary><div class="row gap cp-f cp-f2 frow"></div></details>
      <div class="cp-head"></div><ul class="cp-list"></ul><p class="muted cp-n"></p></div>\
      <div class="cp-r"></div><div class="cart-slot"></div></div>`;
    const old = $('#cpSide');
    if (old) old.remove();
    let box;
    if (opt.side) {
      G$.Modal.close();
      box = h(
        HTM`<aside id="cpSide" class="cp-side" data-sys="${esc(S.id)}"><button type="button" class="x cp-x" data-cpx="1" data-tip="Закрыть панель" aria-label="Закрыть панель">${icon('close')}</button>${cpHTML.replace('<h2>Компендиум</h2>', '<h2>Добавить</h2>')}\
          </aside>`
      );
      document.body.appendChild(box);
      document.body.classList.add('has-cpside');
    } else box = G$.Modal.open(cpHTML, 'wide');
    const E = () => cpPrep(X.elements(S));
    // типы записей у каждой системы свои: в списке и во вкладках остаются только те, что есть в этой системе
    {
      const cnt = {};
      E().forEach(e => (cnt[e.type] = (cnt[e.type] || 0) + 1));
      const sl = $('.cp-t', box);
      [...sl.options].forEach(o => o.value && !cnt[o.value] && o.value !== type && o.remove());
      if (!opt.side) {
        const MANY = {
          stunt: 'Трюки',
          feature: 'Особенности',
          spell: 'Заклинания',
          item: 'Предметы',
          skill: 'Навыки',
          race: 'Расы',
          racestunt: 'Трюки народов',
          consequence: 'Последствия',
          rule: 'Правила',
          lore: 'Лор',
          trait: 'Черты',
          technique: 'Техники',
        };
        // значки разделов (обзор, как «Browse» в D&D Beyond): без поиска и выбранного раздела — крупные плитки
        const TYI = {
          stunt: 'u-stunt',
          feature: 'u-advantage-trait',
          spell: 'u-spellbook',
          item: 'u-inventory',
          skill: 'u-skills',
          race: 'u-characters',
          racestunt: 'u-token-npc',
          consequence: 'u-consequence',
          rule: 'scroll',
          lore: 'u-lore',
          trait: 'u-traits',
          technique: 'u-maneuver',
        };
        const tabs = h(
          `<div class="cp-tabs" role="tablist" aria-label="Тип записи"><button type="button" data-cpty="" class="${type ? '' : 'on'}">${icon('u-compendium')}<span>Все</span></button>${Object.keys(
            X.TYPES
          )
            .filter(k => cnt[k])
            .map(
              k =>
                `<button type="button" data-cpty="${k}" class="${type === k ? 'on' : ''}">${TYI[k] ? icon(TYI[k]) : ''}<span>${MANY[k] || X.TYPES[k]}</span> <small>${cnt[k]}</small></button>`
            )
            .join('')}</div>`
        );
        $('.cp-q', box).after(tabs);
        sl.hidden = true;
        tabs.onclick = ev => {
          const tb = ev.target.closest('[data-cpty]');
          if (!tb) return;
          sl.value = tb.dataset.cpty;
          $$('[data-cpty]', tabs).forEach(x => x.classList.toggle('on', x === tb));
          sl.dispatchEvent(new Event('change', { bubbles: true }));
        };
      }
    }
    // доп. фильтры: уровень, признак, редкость, порядок — по данным записей (есть не у всех систем)
    const RAR = {
      common: 'обычный',
      uncommon: 'необычный',
      rare: 'редкий',
      'very rare': 'очень редкий',
      legendary: 'легендарный',
      artifact: 'артефакт',
      unique: 'уникальный',
      varies: 'разная',
    };
    const meta = e => {
      if (e._m) return e._m;
      const r = e.raw || {},
        tr = [...new Set([...(Array.isArray(r.traits) ? r.traits : []), ...(Array.isArray(e.tags) ? e.tags : [])].map(x => String(x)))];
      const lv = r.lvl ?? r.level ?? r.rank;
      // редкость: rarity (D&D) или rar (PF2e, аудит 4)
      const rr = r.rarity ?? r.rar;
      let rar = typeof rr === 'string' ? rr.toLowerCase().trim() : '';
      // D&D: «Rarity Varies» и составные «Uncommon (+1), Rare (+2)…» — «разная» (аудит 4)
      if (rar && !RAR[rar]) rar = /varies|,|\(/.test(rar) ? 'varies' : rar;
      if (!rar) rar = ['unique', 'rare', 'uncommon'].find(k => tr.includes(k)) || '';
      // категории (вид предмета) — отдельно от признаков; служебные метки GCS вида «UsesAmmoType:…» в фильтр не идут
      const cats = (Array.isArray(e.cats) ? e.cats : []).map(String).filter(x => !/^(Uses)?AmmoType:|^Money|^АвПП$/.test(x)),
        tl = r.tl != null && r.tl !== '' && e.type === 'item' ? String(r.tl) : '';
      // заклинания GURPS: школы, вид, сложность (из записи GCS)
      const isSp = e.type === 'spell' && Array.isArray(r.college),
        scl = isSp ? String(r.spell_class || '').split(/[;/ ]/)[0] : '',
        df = isSp ? (/vh/i.test(r.difficulty || '') ? 'vh' : 'h') : '';
      return (e._m = {
        lvl: Number.isFinite(Number(lv)) && lv !== '' && lv != null ? Number(lv) : null,
        tr: tr.filter(x => !cats.includes(x) && !/^(Uses)?AmmoType:|^Money/.test(x)),
        rar,
        cats,
        tl,
        col: isSp ? r.college.map(String) : [],
        scl,
        df,
      });
    };
    // школы и виды заклинаний GURPS по-русски — spell-cols.js; требования открытого персонажа считаются по правилам создания (gurps-rules.js)
    // выполнены ли требования заклинания у открытого персонажа: true, false или null (персонажа нет или требований нет)
    // доступно ли заклинание открытому персонажу: у класса сеттинга (АвПП) — список класса; без черт магии (Магичность, Дарованная
    // сила, Magery, Power Investiture) заклинания закрыты. null — персонажа нет или система другая
    const MAGIC_TR = /^(magery|power investiture|дарованная сила|магичность)/i;
    const availOk = e => {
      const C = X.ctxChar(),
        G = G$.GURPS4;
      if (!C || C.sys.id !== S.id || !G || e.type !== 'spell' || !e.raw) return null;
      const d = C.char.data || {};
      if (!(d.traits || []).some(t => MAGIC_TR.test(String(t.en || t.name || '')) || MAGIC_TR.test(String(t.name || '')))) return false;
      const cs = G.classSpells ? G.classSpells(C.sys, d) : null;
      return cs ? !!cs.ok(e.raw) : true;
    };
    const preOk = e => {
      if (e._pre !== undefined && e._preC === X.ctxChar()) return e._pre;
      const C = X.ctxChar(),
        G = G$.GURPS4;
      let v = null;
      if (C && C.sys.id === S.id && G && G.spellPre && e.raw) {
        try {
          const r = G.spellPre(C.sys, C.char.data, G.calc(C.char.data), e.raw);
          v = r.txt ? !!r.ok : null;
        } catch (er) {
          v = null;
        }
      }
      e._preC = C;
      return (e._pre = v);
    };
    // русские названия категорий предметов из библиотек GURPS (GCS), D&D (SRD) и PF2e
    const filters = () => {
      const all = E().filter(e => (!st.type || e.type === st.type) && (!st.pack || e.packId === st.pack)),
        ccnt = {},
        tls = new Set(),
        cnt = {},
        rars = new Set();
      let lv = false;
      all.forEach(e => {
        const m = meta(e);
        if (m.lvl !== null) lv = true;
        if (m.rar) rars.add(m.rar);
        m.tr.forEach(t => (cnt[t] = (cnt[t] || 0) + 1));
        m.cats.forEach(t => (ccnt[t] = (ccnt[t] || 0) + 1));
        if (m.tl) tls.add(m.tl);
      });
      // признаки, что встречаются один раз, прячем только в длинном списке (аудит 4)
      const trs = Object.keys(cnt)
        .filter(t => cnt[t] > 1 || Object.keys(cnt).length <= 60)
        .sort((x, y) => x.localeCompare(y, 'ru'));
      // в окне добавления для открытого персонажа сразу показаны только доступные ему заклинания (класс, магические черты)
      {
        const Cx = X.ctxChar();
        st.av = Cx && Cx.sys.id === S.id && Cx.char && gurpsy(Cx.char.system) ? 'mine' : '';
      }
      st.col = '';
      st.scl = '';
      st.df = '';
      st.pre = '';
      st.lmin = '';
      st.lmax = '';
      st.tr = '';
      st.cat = '';
      st.tl = '';
      st.rar = '';
      st.sort = '';
      st.wc = '';
      st.hd = '';
      st.mat = '';
      st.part = '';
      // заклинания GURPS: школа, вид, сложность, требования
      const sc = {},
        sk = {},
        sd = { h: 0, vh: 0 };
      all.forEach(e => {
        const m = meta(e);
        m.col.forEach(c => (sc[c] = (sc[c] || 0) + 1));
        if (m.scl) sk[m.scl] = (sk[m.scl] || 0) + 1;
        if (m.df) sd[m.df]++;
      });
      const hasSp = Object.keys(sc).length > 0,
        C0 = X.ctxChar(),
        spf = hasSp
          ? `<label class="cp-lbl">Школа<select class="cp-col"><option value="">Любая</option>${Object.keys(sc)
              .sort((x, y) => (COL_RU[x] || x).localeCompare(COL_RU[y] || y, 'ru'))
              .map(t => `<option value="${esc(t)}">${esc(COL_RU[t] || t)} (${sc[t]})</option>`)
              .join('')}</select></label>` +
            `<label class="cp-lbl">Вид<select class="cp-scl"><option value="">Любой</option>${Object.keys(sk)
              .sort((x, y) => (SCL_RU[x] || x).localeCompare(SCL_RU[y] || y, 'ru'))
              .map(t => `<option value="${esc(t)}">${esc(SCL_RU[t] || t)} (${sk[t]})</option>`)
              .join('')}</select></label>` +
            `<label class="cp-lbl">Сложность<select class="cp-df"><option value="">Любая</option><option value="h">Трудное (${sd.h})</option><option value="vh">Очень трудное (${sd.vh})</option></select></label>` +
            (C0 && C0.sys.id === S.id
              ? `<label class="cp-lbl">Доступность<select class="cp-av"><option value="mine"${st.av === 'mine' ? ' selected' : ''}>Доступные персонажу</option><option value=""${st.av === 'mine' ? '' : ' selected'}>Все заклинания</option></select></label>`
              : '') +
            `<label class="cp-lbl">Требования<select class="cp-pre"><option value="">Любые</option><option value="none">Без требований</option>${
              C0 && C0.sys.id === S.id
                ? '<option value="ok">Выполнены у персонажа</option><option value="no">Пока не выполнены</option>'
                : ''
            }</select></label>`
          : '';
      $('.cp-f2', box).morphHTML =
        spf +
        (lv
          ? HTM`<label class="cp-lv">Уровень <input type="number" class="cp-lmin" placeholder="от" min="0" max="30"><input type="number" class="cp-lmax" placeholder="до" \
            min="0" max="30">\
            </label>`
          : '') +
        // у заклинаний GURPS категории — те же школы: второй такой же фильтр не нужен (аудит 4)
        (Object.keys(ccnt).length && !(hasSp && Object.keys(ccnt).every(t => sc[t]))
          ? `<label class="cp-lbl">Категория<select class="cp-cat"><option value="">Любая</option>${Object.keys(ccnt)
              .sort((x, y) => X.catRu(x).localeCompare(X.catRu(y), 'ru'))
              .map(
                t =>
                  `<option value="${esc(t)}">${t.includes(' / ') && ccnt[t.slice(0, t.lastIndexOf(' / '))] ? '\u00a0\u00a0' + esc(t.split(' / ').pop()) : esc(X.catRu(t))} (${ccnt[t]})</option>`
              )
              .join('')}</select></label>`
          : '') +
        (tls.size > 1
          ? `<label class="cp-lbl">ТУ<select class="cp-tl"><option value="">Любой</option>${[...tls]
              .sort((x, y) => (parseInt(x, 10) || 0) - (parseInt(y, 10) || 0))
              .map(t => `<option value="${esc(t)}">ТУ ${esc(t)}</option>`)
              .join('')}</select></label>`
          : '') +
        (trs.length
          ? `<label class="cp-lbl">Признак<select class="cp-tr"><option value="">Любой</option>${trs
              .map(t => `<option value="${esc(t)}">${esc(t)} (${cnt[t]})</option>`)
              .join('')}</select></label>`
          : '') +
        (rars.size
          ? `<label class="cp-lbl">Редкость<select class="cp-rar"><option value="">Любая</option>${[...rars]
              .sort((x, y) => (Object.keys(RAR).indexOf(x) + 1 || 99) - (Object.keys(RAR).indexOf(y) + 1 || 99))
              .map(t => `<option value="${esc(t)}">${esc(RAR[t] || t)}</option>`)
              .join('')}</select></label>`
          : '') +
        (lv
          ? HTM`<label class="cp-lbl">Порядок<select class="cp-sort"><option value="">По названию</option><option value="lvl">По уровню</option><option value="lvld">По уровню (с высоких)</option>\
            </select></label>`
          : '');
      st.hasLv = lv;
      const mo = $('.cp-more', box);
      // уровень — основной фильтр (D&D, PF2e): в общей строке, а не под «Еще фильтры»
      const oldLv = $('.cp-f:not(.cp-f2) > .cp-lv', box),
        lvEl = $('.cp-f2 .cp-lv', box);
      if (oldLv) oldLv.remove();
      if (lvEl) $('.cp-f:not(.cp-f2)', box).append(lvEl);
      // предметы: вид предмета (оружие, доспехи, ингредиенты, зелья…) — тоже в общей строке, а не под «Еще фильтры»
      const oldCat = $('.cp-f:not(.cp-f2) > .cp-catw', box),
        catEl = st.type === 'item' && $('.cp-f2 .cp-cat', box);
      if (oldCat) oldCat.remove();
      if (catEl) {
        const w = catEl.parentElement;
        w.classList.add('cp-catw');
        w.firstChild.textContent = 'Вид предмета';
        $('.cp-f:not(.cp-f2)', box).append(w);
      }
      // предметы GURPS и АвПП: оружие по классу и хвату, доспехи по материалу и частям тела (gurps-gear-kind.js) — в общей строке
      {
        const old = $('.cp-gear', box);
        if (old) old.remove();
        const gw = {},
          gh = { one: 0, two: 0 },
          gm = {},
          gp = {};
        if (st.type === 'item' && S.engine === 'gurps4')
          all.forEach(e => {
            const g = e.type === 'item' && gearOf(e.raw, S);
            if (!g) return;
            g.w.forEach(k => (gw[k] = (gw[k] || 0) + 1));
            if (g.hands === 'one' || g.hands === 'both') gh.one++;
            if (g.hands === 'two' || g.hands === 'both') gh.two++;
            if (g.mat) gm[g.mat] = (gm[g.mat] || 0) + 1;
            g.parts.forEach(k => (gp[k] = (gp[k] || 0) + 1));
          });
        const sel = (cls, label, any, L, cnt) =>
          L.some(([k]) => cnt[k])
            ? `<label class="cp-lbl">${label}<select class="${cls}"><option value="">${any}</option>${L.filter(([k]) => cnt[k])
                .map(([k, n]) => `<option value="${k}">${esc(n)} (${cnt[k]})</option>`)
                .join('')}</select></label>`
            : '';
        const html =
          sel('cp-wc', 'Оружие', 'Оружие: любое', WCLS, gw) +
          sel('cp-hd', 'Хват', 'Хват: любой', HANDS, gh) +
          sel('cp-mat', 'Доспех', 'Доспех: любой', MATS, gm) +
          sel('cp-part', 'Часть тела', 'Часть тела: любая', PARTS, gp);
        if (html)
          $('.cp-f:not(.cp-f2)', box).append(
            h(`<div class="cp-gear row gap frow" role="group" aria-label="Оружие и доспехи">${html}</div>`)
          );
      }
      if (mo) mo.hidden = !$('.cp-f2', box).innerHTML.trim();
      // у заклинаний школа, вид и требования — главные фильтры: список сразу раскрыт
      if (mo && hasSp) mo.open = true;
    };
    filters();
    // запись можно добавить сразу, если открыт персонаж этой системы
    const QT = ['stunt', 'feature', 'rule', 'spell', 'item', 'trait', 'skill', 'technique'];
    const canQuick = e => {
      const C = X.ctxChar();
      return !!(C && C.sys.id === S.id && QT.includes(e.type));
    };
    // сколько таких записей уже у открытого персонажа (по названию, у предметов — по количеству)
    const haveMap = () => {
      const C = X.ctxChar(),
        m = new Map();
      if (!C || C.sys.id !== S.id) return m;
      Object.values(C.char.data || {}).forEach(v => {
        if (!Array.isArray(v)) return;
        v.forEach(x => {
          if (typeof x === 'string') m.set('#' + x, 1);
          else if (x && typeof x === 'object' && typeof x.name === 'string')
            m.set(x.name, (m.get(x.name) || 0) + (Number(x.qty ?? x.n ?? 1) || 1));
        });
      });
      return m;
    };
    // заклинания книг GURPS для поиска по полному тексту статьи
    const bookSp = () =>
      E()
        .filter(e => e.book && e.type === 'spell' && e.raw)
        .map(e => ({ ref: e.raw.reference, en: e.alt || e.name, ru: e.alt ? e.name : '', spell: true }));
    const draw = () => {
      const qq = normQ(st.q.trim()),
        // GURPS и АвПП: текст статей заклинаний из книг пользователя (book-view.js) — для поиска; строится в фоне
        BKQ = qq ? BookView.searchIndex(bookSp(), () => draw()) || {} : {},
        ext =
          st.lmin !== '' ||
          st.lmax !== '' ||
          st.tr ||
          st.rar ||
          st.cat ||
          st.tl ||
          st.col ||
          st.scl ||
          st.df ||
          st.pre ||
          st.av ||
          st.wc ||
          st.hd ||
          st.mat ||
          st.part,
        // оружие и доспехи: все выбранные условия вместе (комплект на несколько частей тела — при выборе любой из них)
        gearOk = e => {
          if (!st.wc && !st.hd && !st.mat && !st.part) return true;
          const g = e.type === 'item' && gearOf(e.raw, S);
          if (!g) return false;
          return (
            (!st.wc || g.w.includes(st.wc)) &&
            (!st.hd || g.hands === st.hd || g.hands === 'both') &&
            (!st.mat || g.mat === st.mat) &&
            (!st.part || g.parts.includes(st.part))
          );
        },
        // все условия, кроме типа: по ним же считаются числа на вкладках типов
        pass = e =>
          (!st.pack || e.packId === st.pack) &&
          (!qq ||
            smartHit(e.name + ' ' + (e.alt || ''), qq) ||
            normQ(
              (e.text || '') +
                ' ' +
                (e.skill || '') +
                ' ' +
                (e._trq || '') +
                ' ' +
                (e.book && e.type === 'spell' ? BKQ[BookView.baseName(e.alt || e.name)] || '' : '')
            ).includes(qq)) &&
          (!ext ||
            (m =>
              (st.lmin === '' || (m.lvl !== null && m.lvl >= Number(st.lmin))) &&
              (st.lmax === '' || (m.lvl !== null && m.lvl <= Number(st.lmax))) &&
              (!st.tr || m.tr.includes(st.tr)) &&
              (!st.cat || m.cats.includes(st.cat)) &&
              (!st.tl || m.tl === st.tl) &&
              (!st.col || m.col.includes(st.col)) &&
              (!st.scl || m.scl === st.scl) &&
              (!st.df || m.df === st.df) &&
              (st.av !== 'mine' || e.type !== 'spell' || availOk(e) !== false) &&
              (!st.pre ||
                (st.pre === 'none'
                  ? !(e.raw && e.raw.prereqs && JSON.stringify(e.raw.prereqs).length > 60)
                  : (preOk(e) === true) === (st.pre === 'ok') && preOk(e) !== null)) &&
              (!st.rar || m.rar === st.rar) &&
              gearOk(e))(meta(e))),
        P = E().filter(pass),
        L = st.type ? P.filter(e => e.type === st.type) : P.slice();
      // вкладки типов: сколько найдено каждого типа при нынешнем поиске и фильтрах; без поиска и раздела — плитки обзора
      {
        const tb = $('.cp-tabs', box);
        // 0.043: вместо крупных плиток обзора — строка кнопок-фильтров (класс cp-chips)
        if (tb) tb.classList.add('cp-chips');
        const tc = {};
        P.forEach(e => (tc[e.type] = (tc[e.type] || 0) + 1));
        $$('.cp-tabs [data-cpty]', box).forEach(b => {
          const n = b.dataset.cpty ? tc[b.dataset.cpty] || 0 : P.length;
          let sm = $('small', b);
          if (!sm) b.append(' ', (sm = document.createElement('small')));
          sm.textContent = n;
          b.classList.toggle('cp-none', !n);
        });
      }
      // порядок: ключи считаются один раз на запись, сравнение — одним Intl.Collator
      {
        const dn = st.sort === 'lvld',
          nl = dn ? -1 : 99,
          K = new Map();
        L.forEach(e => {
          if (e._nq === undefined) e._nq = normQ(e.name);
          K.set(e, [st.sort ? (meta(e).lvl ?? nl) * (dn ? -1 : 1) : 0, qq && !e._nq.includes(qq) ? 1 : 0]);
        });
        L.sort((a, b) => {
          const x = K.get(a),
            y = K.get(b);
          return x[0] - y[0] || x[1] - y[1] || COLL.compare(a.name, b.name);
        });
      }
      const HV = haveMap();
      const hv = e => HV.get(e.name) || (e.alt && HV.get(e.alt)) || (e.raw && e.raw.id != null && HV.get('#' + e.raw.id)) || 0;
      // значок записи: свой у системы (GURPS), картинка записи или рисунок предмета по названию (D&D, PF2e)
      const cpIc = e => {
        if (e._ic === undefined) {
          const R = e.raw || {},
            G = G$.GURPS4;
          e._ic =
            e.ic ||
            (R.icon && !/^ico:/.test(R.icon) ? icoTag(R.icon, 'cp-ic') : '') ||
            (e.type === 'item' && G && G.artOf ? G.artOf(R, [e.name, e.alt || ''].join(' | ')) : '') ||
            '';
        }
        return e._ic ? `<span class="cp-icw">${e._ic}</span>` : '';
      };
      // строка: название и английское имя слева, тип и категория справа; источник — в карточке записи
      const row = e =>
        HTM`<li class="cp-li"><button type="button" draggable="true" data-cpe="${esc(e.ref)}" class="${st.cur === e.ref ? 'on' : ''}">\
          ${cpIc(e)}<span class="cp-nm"><b>${esc(e.name)}</b>${e.alt ? `<small class="cp-alt">${esc(e.alt)}</small>` : ''}${
            hv(e) ? ` <i class="cp-have">есть${hv(e) > 1 ? ' ×' + hv(e) : ''}</i>` : ''
          }</span>\
          <small class="cp-mt">${meta(e).lvl !== null ? `<span class="cp-lvn">${meta(e).lvl}</span>` : ''}${esc(
            e.sub ||
              [X.TYPES[e.type] || e.type, ...meta(e).cats.slice(0, 1).map(X.catRu), e.skill || '', e.race || ''].filter(Boolean).join(' · ')
          )}${
            // одноименные техники различаются базовым навыком («Агрессивное парирование» от Boxing, Brawling, Karate)
            ((e.raw || {}).default || {}).name && e.type !== 'spell'
              ? esc(' · от ' + ((S.engine === 'gurps4' && G$.GURPS4 && G$.GURPS4.ruName(S, 's', e.raw.default.name)) || e.raw.default.name))
              : ''
          }</small>\
          </button>${
            canQuick(e)
              ? `<button type="button" class="cp-add" data-cpq="${esc(e.ref)}" data-tip="Добавить персонажу сразу" aria-label="Добавить персонажу сразу">+</button>`
              : ''
          }\
          </li>`;
      const CH = 300,
        ul = $('.cp-list', box);
      // большое окно на широком экране: справа сразу первая запись, а не пустое место
      if (!opt.side && L.length && innerWidth >= 1000 && (!st.cur || !L.some(e => e.ref === st.cur))) st.cur = L[0].ref;
      st.list = L;
      st.n = Math.min(CH, L.length);
      st.shown = L.slice(0, st.n).map(e => e.ref);
      ul.morphHTML =
        L.slice(0, st.n).map(row).join('') ||
        `<li class="muted">${
          st.wc || st.hd || st.mat || st.part
            ? 'Под все выбранные условия ничего не подходит: сними один из фильтров оружия или доспеха'
            : 'Ничего не нашлось'
        }</li>`;
      // подгрузка по прокрутке: следующие записи дописываются, когда до конца списка остается меньше экрана
      ul.onscroll = () => {
        if (st.n >= st.list.length || ul.scrollTop + ul.clientHeight < ul.scrollHeight - ul.clientHeight) return;
        const more = st.list.slice(st.n, st.n + CH);
        st.n += more.length;
        st.shown.push(...more.map(e => e.ref));
        ul.insertAdjacentHTML('beforeend', more.map(row).join(''));
      };
      // заголовок списка: сортировка щелчком по названию столбца
      const hd = $('.cp-head', box);
      if (hd)
        hd.morphHTML = `<button type="button" data-cpsort="" class="${st.sort ? '' : 'on'}">Название${st.sort ? '' : ' ↑'}</button>${
          st.hasLv
            ? `<button type="button" data-cpsort="${st.sort === 'lvl' ? 'lvld' : 'lvl'}" class="${st.sort ? 'on' : ''}">Уровень${st.sort === 'lvl' ? ' ↑' : st.sort === 'lvld' ? ' ↓' : ''}</button>`
            : ''
        }<span class="sp"></span><span class="muted">Найдено: ${L.length}</span>`;
      $('.cp-n', box).textContent =
        `Найдено: ${L.length}` +
        (st.av === 'mine' && (!st.type || st.type === 'spell') && !L.some(e => e.type === 'spell') && E().some(e => e.type === 'spell')
          ? ' · заклинания скрыты: у персонажа нет подходящих магических черт или класса. «Доступность → Все заклинания» покажет всю библиотеку.'
          : '');
      detail();
    };
    // корзина лавки внизу окна: пока не пуста, видна при любой выбранной записи
    const cartSlot = () => {
      const slot = $('.cart-slot', box),
        C = X.ctxChar();
      if (slot)
        slot.morphHTML =
          C && G$.Cart && C.sys.id === S.id && Shop.can(C.sys)
            ? G$.Cart.html(C.sys, C.char, async () => (await afterChar(), detail()))
            : '';
    };
    const detail = () => {
      const e = st.cur && E().find(x => x.ref === st.cur),
        r = $('.cp-r', box);
      if (!e) {
        cartSlot();
        r.morphHTML = opt.side
          ? ''
          : `<p class="muted cp-hint">${innerWidth < 1000 ? 'Выбери запись в списке' : 'Выбери запись слева'}. Ctrl+Q открывает компендиум из любого места.</p>`;
        return;
      }
      const C = X.ctxChar(),
        can = C && C.sys.id === S.id && ['stunt', 'feature', 'rule', 'spell', 'item', 'trait', 'skill', 'technique'].includes(e.type);
      const GE = can && e.type === 'item' && e.raw ? Sys.eng(C.sys) : null,
        GRD = GE && GE.Grade ? GE.Grade : null,
        graded = GRD ? GRD.make(C.sys, e.raw) : e.raw || e;
      // части доспеха (gurps-armor-parts.js): комплект покупается всеми частями сразу, парная вещь — парой или одной стороной
      const PT = GE && GE.Parts,
        setP =
          PT && e.raw && (e.raw.set || []).length
            ? e.raw.set
                .map(id => ((C.sys.lib || {}).equipment || []).find(x => x.id === id))
                .filter(Boolean)
                .map(p => (GRD ? GRD.make(C.sys, p) : p))
            : null,
        num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0,
        buyIt = setP && setP.length ? { ...graded, value: Math.round(setP.reduce((n, p) => n + num(p.value), 0) * 100) / 100 } : graded,
        // одна сторона пары — только в АвПП (решение автора 15.12.2026: «гурпс оставляем, только в авпп разбивка такая»)
        pairOk = !!(PT && e.raw && sysCap(C.sys, 'classes') && !(setP && setP.length) && PT.isPair(e.raw)),
        buyLbl = setP && setP.length ? 'Купить весь комплект' : pairOk ? 'Купить пару' : 'Купить',
        giveAll = (c2, q) => {
          for (const p of setP && setP.length ? setP : [graded]) {
            take(C.sys, c2, GRD || setP ? { ...e, raw: p } : e);
            const L2 = c2.data.equip || [];
            if (L2.length) L2[L2.length - 1].qty = q;
          }
        };
      // у вещи с выбранным качеством или материалом цена, вес, урон, СП и заметки показаны по готовой записи, как в итоге покупки
      const view = GE && GE.itemView && graded !== e.raw && e.raw ? GE.itemView(C.sys, graded) : null,
        vProps = (view || e).props,
        vTables = (view || e).tables;
      // ссылки на страницы книг («B34, P39») и свое описание записи
      const bref = String((e.raw || {}).reference || '')
          .split(',')
          .map(x => x.trim())
          .filter(x => /^[A-Z]+\d+/.test(x) && Books.BY[x.match(/^[A-Z]+/)[0]]),
        ud = (X.UD[S.id] || {})[e.ref] || '';
      const has = C && (X.list(C.char.data).some(i => i.ref === e.ref) || (C.char.data.stunts || []).some(s => s.name === e.name));
      r.morphHTML = HTM`<h3>${e.ic || ((e.raw || {}).icon && !/^ico:/.test(e.raw.icon) ? icoTag(e.raw.icon, 'cp-ic') : '') || e._ic || ''}${esc(e.name)}${e.alt ? `<small class="cp-alt">${esc(e.alt)}</small>` : ''}</h3><p class="muted">${X.TYPES[e.type] || e.type}${e.skill ? ' · навык ' + esc(e.skill) : ''}${e.mana ? ' · мана ' + esc(e.mana) : ''}\
        ${e.rating ? ' · рейтинг ' + esc(e.rating) : ''} \
        · ${esc(e.packName)}</p>
        ${GRD ? GRD.bar(C.sys) : ''}
        ${
          (vProps || []).length
            ? HTM`<table class="cp-props">${vProps
                .filter(x => x[1] !== '' && x[1] != null)
                .map(
                  ([k, v]) =>
                    `<tr><th>${esc(k)}</th><td>${esc(k === 'Категория' ? String(v).split(' | ').map(X.catRu).join(', ') : v)}</td></tr>`
                )
                .join('')}\
              </table>`
            : ''
        }\
        
        \
        ${(vTables || [])
          .filter(t => t.rows.length)
          .map(
            t =>
              HTM`<h4>${esc(t.title)}</h4><div class="cp-tw"><table class="g-sk cp-tb"><tr>${t.head.map(x => `<th>${esc(x)}</th>`).join('')}</tr>${t.rows
                .map(row => `<tr>${row.map(x => `<td>${esc(x ?? '')}</td>`).join('')}</tr>`)
                .join('')}\
                </table>\
                </div>`
          )
          .join('')}\
        
        \
        ${(vProps || []).length && (e.text || '').trim() ? '<h4>Описание</h4>' : ''}
        ${
          e.book && e.raw && e.raw.reference
            ? BookView.block(
                { ref: e.raw.reference, en: e.alt || e.name, ru: e.alt ? e.name : '', spell: e.type === 'spell' },
                trHtml(trEntry(e), e.text, cpText)
              )
            : trHtml(trEntry(e), e.text, cpText)
        }
        \
        ${e.nodesc && !ud ? `<p class="small muted">${esc(e.nodesc)}</p>` : ''}
        ${
          bref.length
            ? HTM`<p class="row gap cp-bk">${bref
                .map(x => `<button type="button" class="btn ghost sm" data-cpbk="${esc(x)}">${icon('journal')}Открыть ${esc(x)}</button>`)
                .join(
                  ''
                )}<button type="button" class="x" data-cpbkset="${esc(bref[0])}" data-tip="Указать другой файл книги или сдвиг страниц" aria-label="Указать другой файл книги или сдвиг страниц">${icon('wizard')}</button></p>`
            : ''
        }
        ${
          e.book
            ? HTM`<details class="cp-ud"${ud ? ' open' : ''}><summary>Свое описание${ud ? '' : ' (пусто)'}</summary>\
              <textarea data-cpud="1" rows="4" placeholder="Свой текст к этой записи: виден в карточке у всех персонажей этой системы">${esc(ud)}</textarea></details>`
            : ''
        }
        ${
          (e.rules || []).length
            ? `<h4>Правила</h4><ul class="cp-rules">${e.rules.map(x => `<li>${esc(X.ruleText(S, x))}</li>`).join('')}</ul>`
            : ''
        }\
        
        \
        ${(e.tags || []).length && !(vProps || []).length ? `<p class="muted">Категории: ${e.tags.map(t => esc(X.catRu(t))).join(', ')}</p>` : ''}
        ${
          can && e.type === 'item' && Shop.can(C.sys)
            ? `<div class="buywrap">${
                setP && setP.length
                  ? `<p class="small buy-set">В комплекте ${setP.length} ${setP.length < 5 ? 'части' : 'частей'}: ${esc(setP.map(p => String(p.name).split(': ').pop()).join(', '))}. Каждую часть можно купить и отдельно: она есть в лавке под своим названием.</p>`
                  : ''
              }${Shop.form(C.sys, C.char, buyIt, buyLbl)}<button type="button" class="btn ghost sm cp-tocart" data-cptocart="1">${icon('u-cart')}${setP && setP.length ? 'Весь комплект в корзину' : 'В корзину'}</button>${
                pairOk
                  ? `<div class="row gap buy-side"><button type="button" class="btn ghost sm" data-buyside="r">Только правую сторону</button><button type="button" class="btn ghost sm" data-buyside="l">Только левую сторону</button><small class="muted">Одна сторона стоит и весит вдвое меньше пары и закрывает только свою руку, кисть, ногу или ступню.</small></div>`
                  : ''
              }</div>`
            : ''
        }\
        
        \
        <div class="row gap cp-acts">${
          can
            ? has
              ? '<span class="badge">Уже у персонажа</span>'
              : `<button type="button" class="btn sm" data-cptake="1">${icon('plus')}Взять персонажу ${esc(C.char.name || '')}</button>`
            : ''
        }\
        
        \
        ${
          e.type === 'lore'
            ? `<button type="button" class="btn sm" data-cplore="1">${icon('journal')}${e.npc ? 'Открыть карточку НИП' : 'Открыть страницу'}</button>`
            : `<button type="button" class="btn ghost sm" data-cpcopy="1">${icon('copy')}Копия в «Мои правила»</button>`
        }\
        ${
          e.packId === X.MINE || X.packs.find(p => p.id === e.packId && !p.url)
            ? `<button type="button" class="btn ghost sm" data-cped="1">${icon('wizard')}Изменить</button>`
            : ''
        }\
        </div>`;
      // качество и материал (GURPS): выбор пересчитывает цену и свойства покупаемого предмета
      if (GRD)
        r.querySelectorAll('.gr-bar').forEach(x => {
          // щелчок — только по кнопкам качества: щелчок по списку материала не перерисовывает карточку, иначе список сразу закрывается
          x.onclick = ev => ev.target.closest('[data-grq]') && GRD.pick(ev.target) && detail();
          x.onchange = ev => GRD.pick(ev.target) && detail();
        });
      // корзина лавки: панель внизу окна, пока она не пуста (предметы с ценой, любая система кроме FoM2)
      cartSlot();
      const bw = $('.buywrap', r);
      if (bw) {
        const C2 = X.ctxChar();
        bw.addEventListener('click', ev => {
          if (!ev.target.closest('[data-cptocart]')) return;
          const P = Math.max(0, Number(($('[data-buyp]', bw) || {}).value) || 0),
            Q = Math.max(1, Math.floor(Number(($('[data-buyq]', bw) || {}).value) || 1)),
            g = (graded && graded.grade) || {};
          G$.Cart.add(C2.sys, C2.char, {
            key: e.ref + '~' + (g.q || '') + '~' + (g.m || ''),
            item: buyIt,
            name: Shop.shown(C2.sys, graded) + (GRD && GRD.tag ? ' ' + String(GRD.tag(C2.sys, graded)).replace(/<[^>]*>/g, '') : ''),
            price: P,
            qty: Q,
            give: giveAll,
          });
        });
        // одна сторона парной вещи: половина цены и веса, СП только на свою сторону
        bw.addEventListener('click', async ev => {
          const b = ev.target.closest('[data-buyside]');
          if (!b || !pairOk) return;
          const it = PT.sideOf(graded, b.dataset.buyside),
            Q = Math.max(1, Math.floor(Number(($('[data-buyq]', bw) || {}).value) || 1)),
            cost = Shop.cost(C2.sys, C2.char, it) * Q,
            r2 = Shop.pay(C2.sys, C2.char.data, cost);
          if (!r2.ok) return toast(r2.text, 'bad');
          take(C2.sys, C2.char, { ...e, raw: it });
          const L = C2.char.data.equip || [];
          if (L.length) L[L.length - 1].qty = Q;
          toast(`Куплено: ${it.name} ×${Q}, списано ${r2.text}. Осталось: ${Shop.wallet(C2.sys, C2.char.data)}`);
          await afterChar();
          detail();
        });
        Shop.bind(
          bw,
          C2.sys,
          C2.char,
          buyIt,
          q => giveAll(C2.char, q),
          async () => {
            await afterChar();
            detail();
          }
        );
      }
    };
    // поиск: список перерисовывается не на каждую букву (около 100 мс на 900 записей), а через 120 мс после последней; Enter — сразу
    let qT = 0;
    box.oninput = e => {
      if (e.target.classList.contains('cp-q')) {
        st.q = e.target.value;
        clearTimeout(qT);
        qT = setTimeout(draw, 120);
      }
    };
    box.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('cp-q') && qT) {
        clearTimeout(qT);
        qT = 0;
        draw();
      }
    });
    box.addEventListener('change', async e => {
      if (!e.target.dataset.cpud) return;
      const t = e.target.value.trim();
      X.UD[S.id] = X.UD[S.id] || {};
      if (t) X.UD[S.id][st.cur] = t;
      else delete X.UD[S.id][st.cur];
      await api.kvSet('udesc', X.UD);
      toast('Описание сохранено');
    });
    box.onchange = e => {
      const cl = e.target.classList;
      if (cl.contains('cp-sysel')) return void compendium(st.q, '', { sys: e.target.value });
      for (const [c, k] of [
        ['cp-col', 'col'],
        ['cp-scl', 'scl'],
        ['cp-df', 'df'],
        ['cp-pre', 'pre'],
        ['cp-av', 'av'],
        ['cp-tr', 'tr'],
        ['cp-cat', 'cat'],
        ['cp-tl', 'tl'],
        ['cp-rar', 'rar'],
        ['cp-sort', 'sort'],
        ['cp-wc', 'wc'],
        ['cp-hd', 'hd'],
        ['cp-mat', 'mat'],
        ['cp-part', 'part'],
        ['cp-lmin', 'lmin'],
        ['cp-lmax', 'lmax'],
      ])
        if (cl.contains(c)) {
          st[k] = e.target.value;
          draw();
        }
      if (e.target.classList.contains('cp-t')) {
        st.type = e.target.value;
        // фильтры строятся под выбранный тип: у предметов — категории и ТУ, у черт — свои признаки
        filters();
        draw();
      }
      if (e.target.classList.contains('cp-p')) {
        st.pack = e.target.value;
        filters();
        draw();
      }
    };
    box.onclick = async ev => {
      {
        const sb = ev.target.closest && ev.target.closest('[data-cpsys]');
        if (sb) return void compendium(st.q, '', { sys: sb.dataset.cpsys });
        const so = ev.target.closest && ev.target.closest('[data-cpsort]');
        if (so) {
          st.sort = so.dataset.cpsort;
          const sel = $('.cp-sort', box);
          if (sel) sel.value = st.sort;
          return void draw();
        }
      }
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.cpx) {
        box.remove();
        document.body.classList.remove('has-cpside');
        return;
      }
      if (b.dataset.cpq) {
        const q = E().find(x => x.ref === b.dataset.cpq),
          C = X.ctxChar();
        if (!q || !C) return;
        take(C.sys, C.char, q);
        await afterChar();
        const top = $('.cp-list', box).scrollTop;
        draw();
        $('.cp-list', box).scrollTop = top;
        // черта GURPS с вариантами (Регенерация, Природная атака…) — сразу окно выбора с ценой; отмена убирает черту
        {
          const T = (C.char.data || {}).traits || [];
          if (SysUi.of(C.sys).afterTake && q.type === 'trait' && T.length)
            SysUi.of(C.sys).afterTake(C.sys, C.char, 't', T[T.length - 1], () => afterChar().then(draw));
        }
        return toast('Добавлено: ' + q.name);
      }
      if (b.dataset.cpe) {
        st.cur = b.dataset.cpe;
        $$('.cp-list button', box).forEach(x => x.classList.toggle('on', x === b));
        return detail();
      }
      const e = E().find(x => x.ref === st.cur);
      if (!e) return;
      if (b.dataset.cplore) {
        G$.Modal.close();
        const onTable = typeof G$.state !== 'undefined' && G$.state.view === 'table';
        if (e.npc) {
          const nav = { view: 'chron', chronBook: e.npc.book, chronSec: 'cast', chronCur: 'n:' + e.npc.id };
          return onTable
            ? G$.Tabs
              ? G$.Tabs.openBg({ ...nav, title: 'Хроника' })
              : api.winOpen({ ...nav, title: 'Хроника' })
            : G$.go('chron', { ...nav, view: undefined, char: null });
        }
        if (onTable && G$.Lore && G$.Lore.openWindow) return G$.Lore.openWindow({ book: e.lore.book, id: e.lore.page });
        return G$.go('lore', { loreBook: e.lore.book, lorePage: e.lore.page, char: null });
      }
      // своя книга: файл, сдвиг и открытие — books.js (общий реестр книг и раздел «Книги GURPS» в настройках)
      if (b.dataset.cpbk || b.dataset.cpbkset) {
        const m = (b.dataset.cpbk || b.dataset.cpbkset).match(/^([A-Z]+)(\d+)/);
        if (!m || !Books.BY[m[1]]) return toast('Эта книга не из списка «Книги GURPS» в настройках', 'bad');
        if (b.dataset.cpbkset) return void Books.setup(m[1], async () => toast('Файл книги запомнен'));
        return void Books.open(m[1], Number(m[2]));
      }
      if (b.dataset.cptake) {
        const C = X.ctxChar(),
          GE = e.type === 'item' && e.raw ? Sys.eng(C.sys) : null;
        take(C.sys, C.char, GE && GE.Grade ? { ...e, raw: GE.Grade.make(C.sys, e.raw) } : e);
        await afterChar();
        toast('Добавлено: ' + e.name);
        // у черты GURPS есть варианты (модификаторы, подстановки @…@) — окно выбора, как в GMentor
        {
          const T = (C.char.data || {}).traits || [];
          if (SysUi.of(C.sys).afterTake && e.type === 'trait' && T.length)
            SysUi.of(C.sys).afterTake(C.sys, C.char, 't', T[T.length - 1], () => afterChar().then(detail));
        }
        return detail();
      }
      if (b.dataset.cpcopy) {
        const p = X.packs.find(x => x.id === X.MINE);
        const n = { ...X.snapshot(e), id: uid() };
        delete n.book;
        delete n.packName;
        p.elements.push(n);
        await X.savePacks();
        toast('Скопировано в «Мои правила»');
        return X.editElement(S, X.MINE, n.id, () => compendium(st.q));
      }
      if (b.dataset.cped) return X.editElement(S, e.packId, e.id, () => compendium(st.q));
    };
    // перетаскивание записи на лист: окно на время становится прозрачным, запись падает на открытого персонажа
    box.addEventListener('dragstart', ev => {
      const b = ev.target.closest('[data-cpe]');
      if (!b) return;
      const C = X.ctxChar();
      if (!C || C.sys.id !== S.id) {
        ev.preventDefault();
        return toast('Открой персонажа этой системы, чтобы перетащить запись на его лист', 'bad');
      }
      ev.dataTransfer.setData('text/vtt-entry', b.dataset.cpe);
      ev.dataTransfer.effectAllowed = 'copy';
      X.DRAG = { e: E().find(x => x.ref === b.dataset.cpe), S };
      setTimeout(() => {
        const m = G$.Modal.cur();
        if (m) m.classList.add('dragging');
      }, 0);
    });
    box.addEventListener('dragend', () => {
      const m = G$.Modal.cur();
      if (m) m.classList.remove('dragging');
      X.DRAG = null;
    });
    if (type) {
      const sl = $('.cp-t', box);
      if (sl) sl.value = type;
    }
    // Esc закрывает боковую панель, где бы ни был фокус (после «+» он уходит со списка)
    if (opt.side) {
      const off = escLayer(
        () => (box.isConnected ? box : null),
        () => {
          box.remove();
          document.body.classList.remove('has-cpside');
          off();
        }
      );
    }
    // клавиши: стрелки ходят по списку, Enter добавляет выбранное, Esc закрывает боковую панель
    box.addEventListener('keydown', ev => {
      if (!['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(ev.key)) return;
      if (ev.key === 'Escape') {
        if (!opt.side) return;
        ev.preventDefault();
        box.remove();
        document.body.classList.remove('has-cpside');
        return;
      }
      if (!ev.target.classList.contains('cp-q') && !ev.target.closest('.cp-list')) return;
      const sh = st.shown || [];
      if (!sh.length) return;
      ev.preventDefault();
      const esc2 = r => (window.CSS && CSS.escape ? CSS.escape(r) : r);
      if (ev.key === 'Enter') {
        const ref = st.cur && sh.includes(st.cur) ? st.cur : sh[0];
        const q = $(`.cp-add[data-cpq="${esc2(ref)}"]`, box);
        if (q) q.click();
        else {
          const r = $(`[data-cpe="${esc2(ref)}"]`, box);
          if (r) r.click();
        }
        return;
      }
      const i = sh.indexOf(st.cur),
        n = Math.max(0, Math.min(sh.length - 1, i < 0 ? 0 : i + (ev.key === 'ArrowDown' ? 1 : -1)));
      st.cur = sh[n];
      $$('.cp-list [data-cpe]', box).forEach(x => x.classList.toggle('on', x.dataset.cpe === st.cur));
      const on = $('.cp-list [data-cpe].on', box);
      if (on) on.scrollIntoView({ block: 'nearest' });
      detail();
    });
    draw();
    // фокус в поиск без прокрутки окна и после кадра отрисовки
    requestAnimationFrame(() => {
      const qi = $('.cp-q', box);
      if (qi && qi.isConnected) qi.focus({ preventScroll: true });
    });
  }
  function take(S, c, e) {
    const d = c.data;
    {
      const E = Sys.eng(S);
      if (E && E.take && E.take(S, c, e)) return;
    }
    if (e.book && e.type === 'stunt') {
      d.stunts = d.stunts || [];
      if (!d.stunts.some(s => s.name === e.name)) d.stunts.push({ name: e.name, text: e.text, source: 'book', skill: e.skill || '' });
      return;
    }
    if (e.type === 'spell')
      (c.attacks = c.attacks || []).push({
        id: uid(),
        name: e.name,
        skill: e.skill || S.magic.schools[0],
        mana: Number(e.mana) || 1,
        eff: e.text || '',
        note: '',
      });
    if (e.type === 'item')
      (c.items = c.items || []).push({
        id: uid(),
        name: e.name,
        // раздел инвентаря FoM2 — из CATS листа; без своего — «Прочее» (раздела «Снаряжение» в листе нет, аудит 4)
        cat: e.cat || 'Прочее',
        rating: e.rating || '',
        qty: 1,
        note: e.text || '',
      });
    if (['stunt', 'feature', 'rule'].includes(e.type) || (e.rules || []).length) X.add(S, d, e);
  }
  async function afterChar() {
    if (typeof G$.state !== 'undefined' && G$.state.view === 'char' && G$.state.char) {
      await Chars.save(G$.state.char);
      G$.state.hist = null;
      if (typeof G$.render === 'function') G$.render();
    }
  }

  return { compendium, take, afterChar };
}
export { makeCompendium };

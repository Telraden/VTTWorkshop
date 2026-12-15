import { G$ } from './reg.js';
import { HTM, esc, toast, uid, clone, askOk, askText, roll3d6, escLayer } from './util.js';
import { dlgOpen, dlgClose } from './util-base.js';
import { GURPS4 } from './engine-gurps.js';
import { bsEnrich } from './gurps-bs.js';
import { Books } from './books.js';
import * as X from './gurps-edit-fields.js';
import * as Y from './gurps-edit-full.js';
import { SysUi } from './sys-ui.js';
// Правка записи персонажа GURPS (черта, навык, техника, заклинание, предмет): окно с вариантами и меню правой кнопкой.
// VTT Workshop © Sardor Isakhodjaev.
//
// Окно — как у gmentor при добавлении и в «Изменить настройки»: базовая цена, уровень, подстановки @…@, модификаторы черты
// (взаимоисключающие варианты одного модификатора — выбором одного), любой модификатор из общей библиотеки, русское имя,
// заметка, свое описание; цена пересчитывается сразу. Общая библиотека модификаторов собрана из модификаторов всех черт
// библиотеки GURPS (данные GCS): делитель брони, ближний бой с дистанциями, «не может парировать», область, скорострельность…
// Меню правой кнопкой: описание, изменить, дублировать, выше, ниже, убрать.
const G = GURPS4;
const KIND = { t: 'traits', s: 'skills', p: 'spells', e: 'equip' };
const LK = { t: 't', s: 's', p: 'p', e: 'e' };

// ---------- общая библиотека модификаторов ----------
let MODLIB = null;
function modLib(S) {
  if (MODLIB && MODLIB.S === S) return MODLIB.L;
  const m = new Map();
  for (const t of (S.lib || {}).traits || [])
    for (const x of t.mods || []) {
      const name = String(x.name || '').trim(),
        k = name + '|' + (x.adj || '') + '|' + (x.note || '');
      if (name && !m.has(k)) m.set(k, { name, adj: x.adj || '', note: x.note || '', n: 0 });
      if (name) m.get(k).n++;
    }
  const L = [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  MODLIB = { S, L };
  return L;
}
// варианты одного модификатора («Melee Attack, Reach C» … «Reach 1-4», «Armor Divisor (2)» … «(10)») — выбор одного
const grpKey = n =>
  String(n || '')
    .replace(/\s*[,(].*$/, '')
    .trim();
// у черты без базовой цены модификаторы с ценой в очках — это ее варианты (Регенерация: медленная 10, обычная 25, быстрая 50…;
// Повышенная потребность в пище: ×2, ×4…) — из них выбирается один, как в группе переключателей gmentor
const flat = a => /^[+-]?\d+(\.\d+)?$/.test(String(a || '').trim());
const VAR = 'Вариант';
// явная группа из поправок по книге (m.grp): '' — отдельный флажок, иначе — один выбор в группе
const keyOf = (t, m) =>
  m.grp !== undefined
    ? m.grp || 'solo|' + m.name + '|' + (m.note || m.notes || '')
    : /^(Spoken|Written)$/.test(m.name)
      ? m.name === 'Spoken'
        ? 'Речь'
        : 'Письмо'
      : /доли кубика/.test(m.name)
        ? 'Доли кубика'
        : t && !(Number(t.base_points) || 0) && flat(m.adj)
          ? VAR
          : grpKey(m.name);
function groups(mods, t) {
  const by = new Map();
  mods.forEach((m, i) => {
    const k = keyOf(t, m);
    (by.get(k) || by.set(k, []).get(k)).push(i);
  });
  const out = [],
    seen = new Set();
  mods.forEach(m => {
    const k = keyOf(t, m);
    if (seen.has(k)) return;
    seen.add(k);
    const idx = by.get(k),
      radio = idx.length > 1 && new Set(idx.map(j => `${mods[j].name}|${mods[j].adj}|${mods[j].note || ''}`)).size > 1;
    if (radio) out.push({ key: k, idx, radio: true });
    else idx.forEach(j => out.push({ key: k, idx: [j], radio: false }));
  });
  return out;
}
const adjTxt = a => {
  const v = String(a || '').trim();
  if (!v) return '';
  if (/^x/i.test(v)) return '×' + v.slice(1);
  if (/%$/.test(v)) return (/^[+-]/.test(v) ? '' : '+') + v;
  return (Number(v) > 0 ? '+' : '') + v + ' оч.';
};
// при сохранении окна: id и uid записи всегда свои (по ним связи контейнеров, магазинов и версий; режим «Текст» мог их стереть);
// у запертой черты шаблона (lock) — прежние цена, модификаторы, самоконтроль, отметка шаблона и метка, уровень не ниже floor
const LOCK_KEYS = ['tpl', 'tplOwn', 'tplId', 'lv0', 'base_points', 'points_per_level', 'mods', 'cr', 'cr_adj'];
function keepCore(rec, w, lock, floor) {
  for (const key of ['id', 'uid']) if (rec[key] !== undefined) w[key] = rec[key];
  if (!lock) return;
  for (const key of LOCK_KEYS)
    if (rec[key] === undefined) delete w[key];
    else w[key] = clone(rec[key]);
  const tags = Array.isArray(w.tags) ? w.tags : [];
  (rec.tags || []).filter(x => /^(Раса|Класс): /.test(String(x)) && !tags.includes(x)).forEach(x => tags.push(x));
  w.tags = tags;
  if ((w.can_level || w.points_per_level) && G.lv(w) < floor) w.levels = floor;
}
const places = s => [...new Set((String(s || '').match(/@[^@]+@/g) || []).map(x => x.slice(1, -1)))];

// ---------- окно ----------
let OV = null;
function closeDlg() {
  if (OV) {
    if (OV._big) dlgClose(OV);
    OV.remove();
  }
  OV = null;
}
// Esc — через общий разбор (escLayer); пока открыт вопрос «Закрыть без сохранения?» (окно .mdl), Esc принадлежит ему
escLayer(
  () => OV,
  () => {
    if (OV._asking) return false;
    if (OV._esc) return void OV._esc();
    OV._cancel && OV._cancel();
  },
  { stop: true }
);
// rec — запись персонажа; isNew — только что взята из библиотеки (отмена ее убирает)
// big — полное окно по центру, как в GMentor (режимы «Простой» и «Текст», все разделы записи); sec — раздел, к которому
// прокрутить (atk — «Атаки»). Без big — малое окно у строки (выбор вариантов при взятии черты из библиотеки)
function recEdit(S, c, k, rec, { isNew = false, onSave = () => {}, onCancel = () => {}, big = false, sec = '' } = {}) {
  closeDlg();
  const d = c.data,
    w = clone(rec);
  if (k === 't') w.mods = (w.mods || []).map(m => ({ ...m }));
  // черта шаблона расы или класса сеттинга (АвПП, решение автора 12.12.2026: только прокачка): цена, модификаторы, самоконтроль,
  // отметка шаблона и метка «Раса: …»/«Класс: …» не меняются ни полями, ни режимом «Текст»; уровень — не ниже выданного (lv0)
  const lock = k === 't' && !!(G.tplLocked && G.tplLocked(S, rec)),
    floor = rec.lv0 !== undefined ? Number(rec.lv0) || 0 : G.lv(rec);
  // у черты, взятой раньше или перенесенной из файла, — группы, количество и недостающие варианты из библиотеки (доли кубика B61,
  // частота появления B36 и др.)
  if (k === 't') bsEnrich((S.lib || {}).traits, w);
  const ph = {};
  places(w.name).forEach(p => (ph[p] = ''));
  if (w.specialization && /@/.test(w.specialization)) places(w.specialization).forEach(p => (ph[p] = ''));
  let q = '';
  // «Где лежит» (вид листа «Инвентарь», sheet-gurps-inv.js): Надето, В инвентаре, В сумке, Не с собой — меняется при сохранении
  const wp = k === 'e' && G$.WvPlace && G$.WvPlace.has(c, rec) ? G$.WvPlace : null;
  let where = null;
  const whereRow = () => {
    if (!wp) return '';
    const o = wp.opts(rec),
      v = where || o.cur,
      opt = (val, n, dis) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(n)}</option>`;
    return HTM`<div class="gx-row gx-where"><label class="f">Где лежит<select data-gxwhere="1">${opt('eq', 'Надето', !o.eq)}${opt(
      'self',
      'В инвентаре',
      !o.inv && o.cur !== 'self'
    )}${o.bags.map(b => opt(b.id, `В сумке: ${b.n}${b.drop ? ' (сброшена)' : ''}`)).join('')}${opt('away', 'Не с собой')}</select></label>${
      o.why ? `<small class="muted">${esc(o.why)}</small>` : ''
    }</div>`;
  };
  // малое окно у строки записи: без затемнения, рядом с местом щелчка; редкие поля — под «Подробнее»
  const R = G$.Rules && G$.Rules.popRect ? G$.Rules.popRect() : null;
  let more = !!(w.ru || w.desc);
  let mode = 'simple',
    txt = null,
    txtErr = '';
  OV = document.createElement('div');
  OV.className = big ? 'gx-ov gx-full' : 'gx-ov gx-pop';
  OV._big = big;
  document.body.appendChild(OV);
  if (big) dlgOpen(OV, OV, { label: 'Редактировать: ' + (Y.KNAME[k] || 'запись').toLowerCase() });
  const place = () => R && OV && G$.Rules.popPlace(OV.firstElementChild, R);
  OV.addEventListener(
    'toggle',
    e => {
      if (e.target.matches && e.target.matches('.gx-adv')) more = e.target.open;
      place();
    },
    true
  );
  const cancel = () => {
    closeDlg();
    if (isNew) onCancel();
  };
  OV._cancel = cancel;
  // Esc в полном окне: если что-то изменено — спросить (иначе правки пропадали молча)
  let snap = '';
  OV._esc = async () => {
    let now = JSON.stringify(w);
    if (mode === 'text' && txt != null)
      try {
        now = JSON.stringify(JSON.parse(txt));
      } catch {
        now = '!';
      }
    if (big && now !== snap) {
      OV._asking = true;
      const ok = await askOk('Закрыть окно без сохранения? Изменения пропадут.', 'Закрыть');
      if (OV) OV._asking = false;
      if (!ok) return;
    }
    cancel();
  };
  // щелчок мимо малого окна — отмена; полное окно закрывается только кнопками и Esc (правки не теряются)
  OV.addEventListener('pointerdown', e => {
    if (e.target === OV && !big) cancel();
  });
  const cost = () => (k === 't' ? G.traitCost(w) : null);
  const lvlTxt = () => {
    if (k !== 's' && k !== 'p') return '';
    const r = G.skillLevel(d, k === 'p' ? { ...w, _spell: true } : w, G.calc(d));
    return r.lvl == null ? '' : `уровень ${r.lvl}`;
  };
  const head = () =>
    HTM`<div class="gx-h"><div>${big ? `<span class="gy-kind">${esc(Y.KNAME[k] || '')}</span>` : ''}<b>${esc(G.ruName(S, LK[k], w) || w.name)}</b>${
      G.ruName(S, LK[k], w) ? `<small class="muted"> ${esc(w.name)}</small>` : ''
    }<small class="muted">${w.reference ? ' · ' + Books.refHtml(w.reference) : ''}</small></div>${
      k === 't'
        ? `<span class="gx-cost${cost() < 0 ? ' bad' : ''}" data-tip="Цена с модификаторами">${cost()} оч.</span>`
        : lvlTxt()
          ? `<span class="gx-cost">${esc(lvlTxt())}</span>`
          : ''
    }</div>`;
  const modRow = (m, j, radio, key) =>
    HTM`<label class="gx-m${m.on ? ' on' : ''}"><input type="${radio ? 'radio' : 'checkbox'}" ${radio ? `name="gxr-${esc(key)}"` : ''} data-gxm="${j}"${m.on ? ' checked' : ''}>\
      <span>${esc(m.name)}${m.notes || m.note ? `<small class="muted"> · ${esc(m.notes || m.note)}</small>` : ''}</span>${
        m.per
          ? `<input type="number" class="gx-n" data-gxn="${j}" min="1" max="${m.max || 99}" value="${Math.max(1, Number(m.n) || 1)}" data-tip="Сколько раз: цена модификатора умножается на это число" aria-label="Сколько раз: цена модификатора умножается на это число">`
          : ''
      }<b>${esc(adjTxt(m.adj))}${m.per ? ' за каждый' : ''}</b>${
        m.custom
          ? `<button type="button" class="x" data-gxmdel="${j}" data-tip="Убрать модификатор" aria-label="Убрать модификатор">×</button>`
          : ''
      }</label>`;
  const modsHtml = () => {
    const M = w.mods || [];
    if (!M.length) return '<p class="muted small">У черты нет своих модификаторов — можно добавить из общей библиотеки ниже.</p>';
    return groups(M, w)
      .map(g =>
        g.radio
          ? HTM`<fieldset class="gx-g"><legend>${esc(g.key)}</legend><label class="gx-m"><input type="radio" name="gxr-${esc(g.key)}" data-gxnone="${esc(g.idx.join(','))}"${
              g.idx.some(j => M[j].on) ? '' : ' checked'
            }><span class="muted">нет</span></label>${g.idx.map(j => modRow(M[j], j, true, g.key)).join('')}</fieldset>`
          : modRow(M[g.idx[0]], g.idx[0], false, g.key)
      )
      .join('');
  };
  const libHtml = () => {
    if (!q.trim()) return '';
    const L = modLib(S)
      .filter(m => (m.name + ' ' + m.note).toLowerCase().includes(q.trim().toLowerCase()))
      .slice(0, 40);
    return L.length
      ? `<ul class="gx-lib">${L.map(
          (m, i) =>
            `<li><button type="button" class="btn ghost sm" data-gxadd="${i}">+</button><span>${esc(m.name)}${m.note ? `<small class="muted"> · ${esc(m.note)}</small>` : ''}</span><b>${esc(adjTxt(m.adj))}</b></li>`
        ).join('')}</ul>`
      : '<p class="muted small">Ничего не найдено.</p>';
  };
  // прочность предмета (Basic Set, с. 483): ЕЖ, ЗД, урон, бросок ЗД, починка
  const durHtml = () => {
    const st = G.objState(w);
    return HTM`<h4>Прочность <small class="muted">Basic Set, с. 483</small></h4><div class="gx-row gx-dur ${st.k}">\
      <span class="gx-hp"><b>${st.cur}</b> / ${st.H} ЕЖ · ЗД ${G.objHT(w)} · ${esc(st.txt)}</span>\
      <label class="f">ЕЖ предмета<input type="number" min="1" data-gxn="hpMax" value="${esc(w.hpMax || '')}" placeholder="${st.H} по весу"></label>\
      <label class="f">ЗД<input type="number" min="1" data-gxn="ht" value="${esc(w.ht || '')}" placeholder="${G.objHT(w)}"></label>\
      <label class="f">Урон<input type="number" min="1" data-gxdmg="1" placeholder="0"></label><button type="button" class="btn ghost sm" data-gxhit="1">Нанести</button>\
      <button type="button" class="btn ghost sm" data-gxht="1" data-tip="3d6 под ЗД предмета: при провале он выведен из строя (0 ЕЖ и ниже) или уничтожен (−ЕЖ и ниже)">Бросок ЗД</button>\
      <button type="button" class="btn ghost sm" data-gxfix="1">Починить</button></div>`;
  };
  // куски окна, общие для малого и полного вида
  const phHtml = () =>
    Object.keys(ph).length
      ? `<div class="gx-row">${Object.keys(ph)
          .map(p => `<label class="f">${esc(p)}<input data-gxph="${esc(p)}" value="${esc(ph[p])}" placeholder="уточни"></label>`)
          .join('')}</div>`
      : '';
  const lvlHtml = () =>
    k === 't' && (w.can_level || w.points_per_level)
      ? HTM`<div class="gx-row"><span>Уровень</span><span class="stepper"><button type="button" data-gxlv="-1" aria-label="Уровень ниже">−</button><b>${G.lv(w)}</b>\
        <button type="button" data-gxlv="1" aria-label="Уровень выше">+</button></span><small class="muted">${esc(String(w.points_per_level || 0))} оч. за уровень</small></div>`
      : '';
  const crHtml = () =>
    k === 't' && w.cr != null
      ? `<div class="gx-row"><label class="f">Самоконтроль<select data-gxcr="1">${[6, 9, 12, 15]
          .map(n => `<option${Number(w.cr) === n ? ' selected' : ''}>${n}</option>`)
          .join('')}</select></label></div>`
      : '';
  // у черты шаблона расы или класса сеттинга отметка не снимается: такая черта не убирается и не отвязывается
  const raceHtml = () =>
    lock
      ? `<div class="gx-row gy-lock muted">Черта расы или класса: цена, модификаторы и метка шаблона не меняются; уровень — только выше выданного (${floor})</div>`
      : k === 't'
        ? `<div class="gx-row"><label class="chk" data-tip="Недостатки и причуды расы не входят в предел недостатков и причуд (Basic Set, с. 11)"><input type="checkbox" data-gxrace="1"${w.tpl === 'race' ? ' checked' : ''}><span>Черта расы (входит в расовый шаблон)</span></label></div>`
        : '';
  const modsBlock = () =>
    HTM`<h4>Модификаторы</h4><div class="gx-mods">${modsHtml()}</div>\
      <details class="gx-more"${q ? ' open' : ''}><summary>Добавить модификатор из библиотеки</summary>\
      <input type="search" class="gx-q" data-gxq="1" placeholder="Например: Armor Divisor, Melee Attack, Cannot Parry, Accurate" value="${esc(q)}">\
      <div class="gx-libw">${libHtml()}</div></details>`;
  const foot = () =>
    `<div class="row gap gx-f"><button type="button" class="btn" data-gxok="1">${isNew ? 'Добавить' : 'Сохранить'}</button><button type="button" class="btn ghost" data-gxno="1">Отмена</button></div>`;
  // полное окно: шапка, переключатель режимов, разделы или текст записи
  const drawBig = () => {
    const sc = OV.querySelector('.gy-b'),
      top = sc ? sc.scrollTop : 0;
    OV.innerHTML = HTM`<div class="gx-dlg gy-dlg">${head()}<div class="gy-tabs" role="tablist" aria-label="Режим правки">\
      <button type="button" role="tab" data-gymode="simple" aria-selected="${mode === 'simple'}">Простой режим</button>\
      <button type="button" role="tab" data-gymode="text" aria-selected="${mode === 'text'}">Текстовый режим</button></div>\
      <div class="gx-b gy-b">${
        mode === 'text'
          ? Y.textHtml(w, txtErr)
          : Y.body(S, k, w, {
              ph: phHtml(),
              lvl: lvlHtml(),
              cr: crHtml(),
              race: raceHtml(),
              mods: k === 't' ? modsBlock() : '',
              dur: k === 'e' ? whereRow() + durHtml() : '',
              dr: k === 'e' ? X.drRows(w) : '',
              lib: G.descOf(S, { ...w, desc: '' }),
              ru: G.ruName(S, LK[k], { ...w, ru: '' }),
              level: lvlTxt(),
            })
      }</div>${foot()}</div>`;
    const sc2 = OV.querySelector('.gy-b');
    if (sc2) sc2.scrollTop = top;
    if (mode === 'text' && txt != null) OV.querySelector('[data-gyjson]').value = txt;
    const qi = OV.querySelector('[data-gxq]');
    if (qi && document.activeElement !== qi && q) {
      qi.focus();
      qi.setSelectionRange(q.length, q.length);
    }
  };
  // текстовый режим: текст разбирается при выходе из него и при сохранении; ошибка — под полем, окно не закрывается
  const textOk = () => {
    if (mode !== 'text' || txt == null) return true;
    txtErr = Y.textApply(w, txt);
    if (txtErr) {
      drawBig();
      const t = OV.querySelector('[data-gyjson]');
      if (t) t.focus();
      return false;
    }
    txt = null;
    return true;
  };
  const draw = () => {
    if (big) return drawBig();
    const lib = G.descOf(S, { ...w, desc: '' });
    OV.innerHTML = HTM`<div class="gx-dlg" role="dialog" aria-label="Запись персонажа">${head()}\
      <div class="gx-b">${phHtml()}${lvlHtml()}${crHtml()}${raceHtml()}${
        (k === 's' && !w.tech) || (k === 'p' && w.specialization !== undefined)
          ? `<div class="gx-row"><label class="f">Специализация<input data-gxf="specialization" value="${esc(String(w.specialization || '').replace(/@[^@]*@/g, ''))}"></label></div>`
          : ''
      }${
        k === 'e'
          ? `<div class="gx-row"><label class="f">Кол-во<input type="number" min="1" data-gxf="qty" value="${esc(w.qty || 1)}"></label><label class="f">Цена<input data-gxf="value" value="${esc(w.value ?? '0')}"></label><label class="f">Вес<input data-gxf="weight" value="${esc(w.weight || '0 lb')}"></label></div>${whereRow()}${durHtml()}`
          : ''
      }${k === 't' ? modsBlock() : ''}\
      ${X.html(k, w)}      <div class="gx-row"><label class="f grow">Заметка<input data-gxf="notes" value="${esc(w.notes || '')}"></label></div>\
      <details class="gx-adv pop-more"${more ? ' open' : ''}><summary>Подробнее: русское имя и свое описание</summary>\
      <div class="gx-row"><label class="f grow">Русское имя<input data-gxf="ru" value="${esc(w.ru || '')}" placeholder="${esc(G.ruName(S, LK[k], { ...w, ru: '' }) || 'как в словаре')}"></label></div>\
      <label class="f grow">Свое описание<textarea data-gxf="desc" rows="4" placeholder="${esc(lib ? 'Сейчас: ' + lib.slice(0, 160) + (lib.length > 160 ? '…' : '') : 'Описания нет')}">${esc(w.desc || '')}</textarea></label></details>\
      </div>\
      <div class="row gap gx-f"><button type="button" class="btn" data-gxok="1">${isNew ? 'Добавить' : 'Сохранить'}</button><button type="button" class="btn ghost" data-gxno="1">Отмена</button></div></div>`;
    place();
    const qi = OV.querySelector('[data-gxq]');
    if (qi && document.activeElement !== qi && q) {
      qi.focus();
      qi.setSelectionRange(q.length, q.length);
    }
  };
  const refreshCost = () => {
    const h = OV.querySelector('.gx-h');
    if (h) h.outerHTML = head();
  };
  OV.addEventListener('change', e => {
    if (e.target.matches && e.target.matches('[data-gxwhere]')) where = e.target.value;
  });
  OV.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.gxno) return cancel();
    if (ds.gymode) {
      if (ds.gymode === mode) return;
      if (mode === 'text' && !textOk()) return;
      mode = ds.gymode;
      txt = null;
      txtErr = '';
      draw();
      const f = OV.querySelector(mode === 'text' ? '[data-gyjson]' : `[data-gymode="${mode}"]`);
      if (f) f.focus();
      return;
    }
    if (ds.gxok) {
      if (!textOk()) return;
      // подстановки @…@ в названии и специализации
      for (const [p, v] of Object.entries(ph))
        if (v.trim()) {
          w.name = String(w.name).split(`@${p}@`).join(v.trim());
          if (w.specialization) w.specialization = String(w.specialization).split(`@${p}@`).join(v.trim());
        }
      // уточнение не вписано («Долг службы (@Duty@)») — черту без него не взять: иначе в списке сырое имя за 0 оч.
      const left = String(w.name).match(/@([^@]+)@/);
      // АвПП 10.3: сопротивления Свету нет — «Сопротивление школе (Свет)» не берется
      if (k === 't' && G$.AvSchools && (G$.AvSchools.noRes(w.name) || G$.AvSchools.noRes(w.ru))) {
        toast('Сопротивления Свету нет (путеводитель АвПП 10.3): выбери другую школу', 'bad');
        return;
      }
      if (left) {
        toast(`Впиши уточнение: ${left[1]}`, 'bad');
        const f = OV.querySelector(`[data-gxph="${left[1]}"]`);
        if (f) f.focus();
        return;
      }
      keepCore(rec, w, lock, floor);
      for (const key of Object.keys(rec)) if (!(key in w)) delete rec[key];
      Object.assign(rec, w);
      if (!rec.ru) delete rec.ru;
      if (!rec.desc) delete rec.desc;
      if (!rec.notes) delete rec.notes;
      if (wp && where && where !== wp.opts(rec).cur) wp.set(rec, where);
      closeDlg();
      return onSave();
    }
    if (ds.gxhit) {
      const n = Number((OV.querySelector('[data-gxdmg]') || {}).value) || 0;
      if (n > 0) w.hpLost = (Number(w.hpLost) || 0) + n;
      const st = G.objState(w);
      if (st.k === 'gone') w.destroyed = true;
      return draw();
    }
    if (ds.gxht) {
      const st = G.objState(w),
        r = roll3d6(),
        ht = G.objHT(w),
        ok = r <= ht;
      if (!ok && st.cur <= -st.H) w.destroyed = true;
      if (!ok && st.cur <= 0) w.disabled = true;
      toast(
        `Бросок ЗД ${r} против ${ht}: ${ok ? 'выдержал' : st.cur <= -st.H ? 'уничтожен' : st.cur <= 0 ? 'выведен из строя' : 'провал без последствий (ЕЖ выше 0)'}`,
        ok ? '' : 'bad'
      );
      return draw();
    }
    if (ds.gxfix) {
      delete w.hpLost;
      delete w.disabled;
      delete w.destroyed;
      return draw();
    }
    if (ds.gxlv) {
      if (lock && G.lv(w) + Number(ds.gxlv) < floor) return toast('Ниже уровня, выданного расой или классом, нельзя');
      w.levels = Math.max(lock && floor === 0 ? 0 : 1, G.lv(w) + Number(ds.gxlv));
      return draw();
    }
    if (ds.gxadd !== undefined) {
      const L = modLib(S).filter(m => (m.name + ' ' + m.note).toLowerCase().includes(q.trim().toLowerCase()));
      const m = L.slice(0, 40)[Number(ds.gxadd)];
      if (!m) return;
      (w.mods = w.mods || []).push({ name: m.name, adj: m.adj, on: true, custom: true, ...(m.note ? { notes: m.note } : {}) });
      // в группе вариантов включенным остается только добавленный
      const M = w.mods,
        j = M.length - 1,
        k2 = keyOf(w, M[j]);
      M.forEach((x, i) => i !== j && keyOf(w, x) === k2 && (x.on = false));
      toast('Модификатор добавлен: ' + m.name);
      return draw();
    }
    if (ds.gxmdel !== undefined) {
      w.mods.splice(Number(ds.gxmdel), 1);
      return draw();
    }
  });
  OV.addEventListener('change', e => {
    const t = e.target,
      ds = t.dataset;
    if (ds.gxm !== undefined) {
      const M = w.mods,
        j = Number(ds.gxm);
      if (t.type === 'radio') {
        const g = keyOf(w, M[j]);
        M.forEach((x, i) => keyOf(w, x) === g && (x.on = i === j));
      } else M[j].on = t.checked;
      t.closest('label').classList.toggle('on', M[j].on);
      return refreshCost();
    }
    if (ds.gxn !== undefined) {
      const m = w.mods[Number(ds.gxn)];
      m.n = Math.min(Number(m.max) || 99, Math.max(1, Math.round(Number(t.value) || 1)));
      t.value = m.n;
      if (!m.on) {
        const g = keyOf(w, m);
        w.mods.forEach(x => keyOf(w, x) === g && (x.on = x === m));
        return draw();
      }
      return refreshCost();
    }
    if (ds.gxnone) {
      ds.gxnone.split(',').forEach(i => (w.mods[Number(i)].on = false));
      return refreshCost();
    }
    if (ds.gxcr) {
      w.cr = Number(t.value);
      return refreshCost();
    }
    if (ds.gxrace) {
      if (t.checked) {
        w.tpl = 'race';
        w.tplOwn = true;
      } else {
        delete w.tpl;
        delete w.tplOwn;
      }
      return;
    }
  });
  OV.addEventListener('input', e => {
    const t = e.target,
      ds = t.dataset;
    if (ds.gyjson) {
      txt = t.value;
      return;
    }
    if (ds.gxq) {
      q = t.value;
      const box = OV.querySelector('.gx-libw');
      if (box) box.innerHTML = libHtml();
      return;
    }
    if (ds.gxph) {
      ph[ds.gxph] = t.value;
      return;
    }
    if (ds.gxn) {
      const v = Number(t.value);
      if (v > 0) w[ds.gxn] = v;
      else delete w[ds.gxn];
      const h = OV.querySelector('.gx-hp');
      if (h) {
        const st = G.objState(w);
        h.innerHTML = `<b>${st.cur}</b> / ${st.H} ЕЖ · ЗД ${G.objHT(w)} · ${esc(st.txt)}`;
      }
      return;
    }
    if (ds.gxf) {
      const f = ds.gxf;
      w[f] = f === 'qty' ? Math.max(1, Number(t.value) || 1) : t.value;
      if (f === 'specialization' || f === 'ru') refreshCost();
    }
  });
  X.attach(OV, w, k, { redraw: draw, cost: refreshCost });
  Y.attach(OV, w, { redraw: draw, cost: refreshCost, big: () => big && mode === 'simple' });
  draw();
  snap = JSON.stringify(w);
  // строка атаки открывает окно сразу на «Атаках»
  if (big && sec) {
    const s0 = OV.querySelector(`[data-gysec="${sec}"]`);
    if (s0) s0.scrollIntoView({ block: 'start' });
  }
  // фокус — в окно: Tab идет по его полям, Esc закрывает
  {
    const f = OV.querySelector('[data-gxph], .gx-dlg input:not([type=checkbox]):not([type=radio]), .gx-dlg button');
    if (f) f.focus({ preventScroll: true });
  }
  setTimeout(() => {
    const f = OV && OV.querySelector('[data-gxph], [data-gxq], [data-gxf="ru"]');
    if (f && f.dataset.gxph) f.focus();
  }, 30);
}
// черта из библиотеки с вариантами (модификаторы, подстановки @…@) — сразу окно выбора, как в gmentor
const hasOptions = (k, r) => k === 't' && ((r.mods || []).length > 0 || /@/.test(r.name || ''));

// ---------- меню правой кнопкой ----------
let MENU = null;
function closeMenu() {
  if (MENU) MENU.remove();
  MENU = null;
}
document.addEventListener('pointerdown', e => MENU && !MENU.contains(e.target) && closeMenu(), true);
document.addEventListener('scroll', () => closeMenu(), true);
// Esc закрывает меню записи (и только его: окно или панель под ним остаются)
document.addEventListener('keydown', e => e.key === 'Escape' && MENU && (closeMenu(), e.stopPropagation()), true);
// копия записи: свой номер для вложений и магазина (uid важнее id) — иначе содержимое, обвесы и магазин делились бы
// с оригиналом; заряженное оружие копируется незаряженным: магазин один, он остается у оригинала
function dupRec(rec) {
  const n = clone(rec);
  n.id = uid();
  if (n.uid) n.uid = uid();
  delete n.gcs;
  delete n.loaded;
  // копия черты шаблона — своя запись игрока: без метки шаблона и нижнего предела, убирается как любая
  for (const k of ['tpl', 'tplOwn', 'tplId', 'lv0']) delete n[k];
  if (Array.isArray(n.tags)) n.tags = n.tags.filter(x => !/^(Раса|Класс): /.test(String(x)));
  return n;
}
// el — строка записи (с data-grec="t|3"); save — сохранить и перерисовать
function recMenu(ev, el, S, c, save) {
  const [k, si] = String(el.dataset.grec || '').split('|'),
    i = Number(si),
    L = c.data[KIND[k]] || [],
    rec = L[i];
  if (!rec) return false;
  ev.preventDefault();
  closeMenu();
  // черта шаблона расы или класса сеттинга: не убирается и не отвязывается (решение автора 12.12.2026: только прокачка)
  const fix = k === 't' && G.tplLocked && G.tplLocked(S, rec);
  MENU = document.createElement('div');
  MENU.className = 'gx-menu';
  MENU.setAttribute('role', 'menu');
  // в строке атаки подсказки — у парирования и навыка, не описание записи
  const tip = el.dataset.gatk != null ? null : el.querySelector('[data-tip]') || (el.matches('[data-tip]') ? el : null);
  // расходник (зелье, еда, яд, масло, свиток) — «Применить» первым пунктом (item-use.js; у яда и масла — «Нанести»)
  const use = k === 'e' && el.dataset.gatk == null && G$.ItemUse && G$.ItemUse.usable(S, rec);
  MENU.innerHTML = [
    use ? ['use', G$.ItemUse.verbOf(S, rec)] : null,
    tip && tip.dataset.tip ? ['desc', 'Описание'] : null,
    ['edit', 'Редактировать'],
    ['ren', 'Переименовать'],
    ['dup', 'Дублировать'],
    rec.tpl && !rec.tplOwn && !fix ? ['unlink', 'Отвязать от шаблона (сделать своей)'] : null,
    k === 't' && !fix
      ? ['race', rec.tpl === 'race' ? '✓ Расовый шаблон (снять отметку)' : 'Расовый шаблон: не в предел недостатков']
      : null,
    // группа с чертами шаблона расы или класса (замок) — нет: пункт делал черты класса расовыми (вне предела) и запирал их
    k === 't' && rec.group && !fix && !L.some(x => x.group === rec.group && G.tplLocked && G.tplLocked(S, x))
      ? ['raceg', `Вся группа «${rec.group}» — расовый шаблон`]
      : null,
    i > 0 ? ['up', 'Выше'] : null,
    i < L.length - 1 ? ['down', 'Ниже'] : null,
    fix ? null : ['del', 'Убрать'],
  ]
    .filter(Boolean)
    .map(([a, n]) => `<button type="button" role="menuitem" data-gxa="${a}"${a === 'del' ? ' class="bad"' : ''}>${esc(n)}</button>`)
    .join('');
  document.body.appendChild(MENU);
  const r = MENU.getBoundingClientRect();
  MENU.style.left = Math.min(ev.clientX, innerWidth - r.width - 8) + 'px';
  MENU.style.top = Math.min(ev.clientY, innerHeight - r.height - 8) + 'px';
  const x0 = ev.clientX,
    y0 = ev.clientY;
  MENU.onclick = async e => {
    const b = e.target.closest('[data-gxa]');
    if (!b) return;
    const a = b.dataset.gxa;
    closeMenu();
    if (a === 'use') return G$.ItemUse.use(G$.state && G$.state.char === c ? '' : c.id, i).catch(err => toast('Применение: ' + err, 'bad'));
    if (a === 'desc') return G$.InfoPop && G$.InfoPop.showFor(tip, x0, y0);
    if (a === 'edit')
      return recEdit(S, c, k, rec, { onSave: save, big: true, sec: el.dataset.gatk != null && (rec.weapons || []).length ? 'atk' : '' });
    // свое русское имя (как двойной щелчок по названию в списке): пусто или имя из словаря — снова имя из словаря
    if (a === 'ren') {
      const cur = G.ruName(S, LK[k], rec) || rec.name,
        dict = G.ruName(S, LK[k], { ...rec, ru: '' }) || '';
      const v = await askText('Название', cur);
      if (v == null || v === cur) return;
      if (v === dict) delete rec.ru;
      else rec.ru = v;
      toast('Название: ' + v);
      return save();
    }
    // расовый шаблон (Basic Set, с. 11): недостатки и причуды расы не входят в предел; отметка своя (tplOwn) —
    // ее не снимает смена расы сеттинга
    // запись из шаблона расы или класса правится, помечается и убирается как любая: «Отвязать от шаблона» делает ее своей
    if (fix && ['unlink', 'race', 'del'].includes(a))
      return toast('Черту расы или класса убрать нельзя: она меняется вместе с расой или классом');
    if (a === 'unlink') {
      rec.tplOwn = true;
      toast('Запись отвязана от шаблона: смена расы и класса ее не заменит');
      return save();
    }
    if (a === 'race') {
      if (rec.tpl === 'race') {
        delete rec.tpl;
        delete rec.tplOwn;
      } else {
        rec.tpl = 'race';
        rec.tplOwn = true;
      }
      return save();
    }
    if (a === 'raceg') {
      const g = rec.group;
      L.filter(x => x.group === g && !(G.tplLocked && G.tplLocked(S, x))).forEach(x => {
        x.tpl = 'race';
        x.tplOwn = true;
      });
      if (!c.data.raceName) c.data.raceName = g;
      toast(`Группа «${g}» — расовый шаблон: ее недостатки не входят в предел`);
      return save();
    }
    if (a === 'dup') {
      L.splice(i + 1, 0, dupRec(rec));
      if (rec.loaded) toast('Копия без магазина: заряди ее своим магазином');
      return save();
    }
    if (a === 'up' || a === 'down') {
      // сосед в той же видимой группе листа: тот же вид черты (преимущество, недостаток…), та же группа и раса;
      // иначе на экране ничего не менялось — соседом в массиве часто была запись из другой колонки
      const same = x =>
        x &&
        (k !== 't' || G.kind(x) === G.kind(rec)) &&
        (x.group || '') === (rec.group || '') &&
        (x.tpl === 'race') === (rec.tpl === 'race') &&
        !!x.tech === !!rec.tech;
      let j = i;
      do j += a === 'up' ? -1 : 1;
      while (j >= 0 && j < L.length && !same(L[j]));
      if (j < 0 || j >= L.length) return toast(a === 'up' ? 'Выше в этой группе ничего нет' : 'Ниже в этой группе ничего нет');
      [L[i], L[j]] = [L[j], L[i]];
      return save();
    }
    if (a === 'del') {
      const nm = G.ruName(S, LK[k], rec) || rec.name;
      if (!(await askOk(`Убрать «${nm}»?`))) return;
      if (k === 'e') {
        const id = rec.id || rec.uid;
        // обвесы уходят с предметом, содержимое контейнера перекладывается туда, где он лежал
        for (let j = L.length - 1; j >= 0; j--) if (L[j].inside === id && L[j].att) L.splice(j, 1);
        L.forEach(x => x.inside === id && (x.inside = rec.inside || ''));
      }
      L.splice(L.indexOf(rec), 1);
      toast('Убрано: ' + nm);
      return save();
    }
  };
  return true;
}
// после взятия записи из библиотеки (лист, компендиум, «Создание»): если у черты есть варианты — окно выбора
function afterTake(S, c, k, rec, save) {
  if (!rec || !hasOptions(k, rec)) return false;
  const L = c.data[KIND[k]] || [];
  recEdit(S, c, k, rec, {
    isNew: true,
    onSave: save,
    onCancel: () => {
      const j = L.indexOf(rec);
      if (j >= 0) L.splice(j, 1);
      save();
    },
  });
  return true;
}
// ---------- переименование прямо в списке (двойной щелчок по названию), как в gmentor ----------
// Меняется только русское имя (ru); английское имя записи, ее id, модификаторы и свойства остаются — расчеты, требования и
// перенос в GCS и gmentor не ломаются. Пустое имя — вернуть имя из словаря.
function recRename(ev, el, S, c, save) {
  const [k, si] = String(el.dataset.grec || '').split('|'),
    rec = (c.data[KIND[k]] || [])[Number(si)];
  if (!rec || el.dataset.gatk != null || ev.target.closest('input, textarea, select, button')) return false;
  const nm = el.querySelector('.nm2 > span') || el.querySelector('[data-tip]');
  if (!nm || !nm.contains(ev.target)) return false;
  ev.preventDefault();
  const cur = G.ruName(S, LK[k], rec) || rec.name,
    dict = G.ruName(S, LK[k], { ...rec, ru: '' }) || '';
  const inp = document.createElement('input');
  inp.className = 'gx-ren';
  inp.value = cur;
  inp.title = 'Enter — сохранить, Esc — отмена; пусто — имя из словаря';
  nm.replaceWith(inp);
  inp.focus();
  inp.select();
  let done = false;
  const fin = ok => {
    if (done) return;
    done = true;
    const v = inp.value.trim();
    if (ok && v !== cur) {
      if (!v || v === dict) delete rec.ru;
      else rec.ru = v;
      toast(v ? 'Название: ' + v : 'Название из словаря');
    }
    save();
  };
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') fin(true);
    if (e.key === 'Escape') {
      e.stopPropagation();
      fin(false);
    }
  });
  inp.addEventListener('blur', () => fin(true));
  return true;
}
SysUi.register('gurps4', { recEdit, recMenu, afterTake, modLib, recRename });
export { recEdit, recMenu, afterTake, modLib, recRename, dupRec };

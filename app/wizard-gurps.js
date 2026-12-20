import { failText, stepCls, seen, sumList } from './wizard-common.js';
import { G$ } from './reg.js';
import { HTM, askForm, askOk, clone, esc, icoTag, icon, smartHit, toast, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { coinsRead } from './gurps-view.js';
import './gurps-rules.js'; // требования, шаблоны расы и класса, проверка персонажа — части движка
// Мастер создания персонажа GURPS 4e и сеттингов на его основе (АвПП): шаги, библиотеки, пределы, требования.
// Правила и расчеты — в engine-gurps.js; здесь только экран создания.
const {
  ANAME,
  ATTR,
  DNAME,
  TLW,
  WEALTH,
  applyOrigin,
  attrOf,
  calc,
  coins,
  diffOf,
  iconOf,
  kind,
  kindName,
  lib,
  lv,
  mrule,
  nice,
  pf,
  setWealth,
  skillLevel,
  sName,
  spellPre,
  startMoney,
  syncMoney,
  traitCost,
  validate,
  nameHtml: nameHtml0,
  ruName,
  descOf,
  moneyHtml,
  classSpells,
} = GURPS4;
import { SysUi } from './sys-ui.js';
import { SysMeta } from './sys-ui.js';
// русское имя, в котором английское уже стоит в скобках («Ментальный перк (Mental Perk)»), — без повтора английского
// второй строкой: русское отдельно, английское мелко под ним
const nameHtml = (S, k, x, en) => {
  const r = ruName(S, k, x),
    e = en || nice(String((typeof x === 'string' ? x : x && x.name) || ''));
  return r && e && r.endsWith(' (' + e + ')')
    ? `<span class="nm2"><span>${esc(r.slice(0, -(e.length + 3)))}</span><small lang="en">${esc(e)}</small></span>`
    : nameHtml0(S, k, x, en);
};
// кнопка «i» в строке библиотеки: описание без правого щелчка (то же окно, что по правому щелчку)
const INFO_BTN = '<button type="button" class="g-info" data-ginfo="1" data-tip="Описание" aria-label="Описание">i</button>';
const withInfo = h => (/^<li class="g-buyrow" data-tip="[^"]+"/.test(h) ? h.replace(/<\/li>\s*$/, INFO_BTN + '</li>') : h);
// заготовки мастера: шаги, фильтры черт, кнопка «i», состояние поиска в библиотеке
const STEPS0 = [
  ['name', 'Концепция'],
  ['attrs', 'Атрибуты'],
  ['tpl', 'Шаблоны'],
  ['traits', 'Черты'],
  ['skills', 'Навыки и техники'],
  ['spells', 'Заклинания'],
  ['equip', 'Снаряжение'],
  ['done', 'Итог'],
];
const TFILT = [
  ['', 'Все'],
  ['adv', 'Преимущества'],
  ['perk', 'Перки'],
  ['dis', 'Недостатки'],
  ['quirk', 'Причуды'],
];
const M0 = S => GURPS4.moneyFor(S);
const wst = { q: '', f: '', src: '', cat: '', otab: 'race' };
// черта шаблона расы или класса сеттинга (АвПП): ставится шаблоном, убрать ее нельзя — меняется вместе с расой или классом
const tplLocked = (S, t) => GURPS4.tplLocked(S, t);
// прокрутка списков библиотеки в мастере: запоминается по событию прокрутки
const WZ_SCR = { step: '', tops: [] };
if (typeof document !== 'undefined')
  document.addEventListener(
    'scroll',
    e => {
      const t = e.target;
      if (t && t.classList && t.classList.contains('g-lib')) WZ_SCR.tops[[...document.querySelectorAll('.g-lib')].indexOf(t)] = t.scrollTop;
    },
    true
  );
// какие списки в мастере раскрыты (ключ data-dk): запоминается по событию, потому что мастер перерисовывается целиком
const WZ_OPEN = new Set();
if (typeof document !== 'undefined')
  document.addEventListener(
    'toggle',
    e => {
      const k = e.target && e.target.dataset && e.target.dataset.dk;
      if (k) WZ_OPEN[e.target.open ? 'add' : 'delete'](k);
    },
    true
  );
// описания рас из лора АвПП (lore/avpp.json, раздел «Расы»): название → { short, more }; null — страницы нет
const RACE_LORE = new Map();
let raceLoreP = null,
  raceLoreDone = false;
function loadRaceLore(ref) {
  if (!raceLoreP && ref)
    raceLoreP = api
      .assetJson(`lore/${ref}.json`)
      .then(j => {
        const txt = h =>
          String(h || '')
            .replace(/<\/(p|li|h\d)>/gi, '\n')
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .split('\n')
            .map(x => x.trim())
            .filter(Boolean);
        for (const p of (j && j.pages) || []) {
          if (p.cat !== 'Расы') continue;
          // раздел «Описание и история расы»: пары «подпись — значение» (рост, родина, языки, внешность, история…)
          const k = String(p.html || '').indexOf('Описание и история'),
            sec = k >= 0 ? String(p.html).slice(k) : '',
            facts = [];
          const re = /<b>(?:<abbr>)?([^<]+?)(?:<\/abbr>)?<\/b><div>([\s\S]*?)<\/div><\/div>/g;
          let m;
          while ((m = re.exec(sec))) facts.push([m[1].trim(), txt(m[2]).join('; ')]);
          if (facts.length) RACE_LORE.set(p.title, { facts });
        }
      })
      .catch(() => {})
      .finally(() => (raceLoreDone = true));
  if (!raceLoreP) raceLoreDone = true;
  return raceLoreP || Promise.resolve();
}
async function wizard(root, S, c, save, rerender) {
  const L = await lib(S),
    d = c.data,
    // сеттинг (АвПП): раса и класс выбираются на шаге «Концепция», в правой колонке; шаг «Шаблоны» (свои шаблоны
    // персонажа) у АвПП виден, только когда шаблоны уже есть — иначе это пустой шаг
    STEPS = L.setting && GURPS4.Tpl && !(await GURPS4.Tpl.list()).length ? STEPS0.filter(s => s[0] !== 'tpl') : STEPS0;
  let step = root.dataset.step || 'name';
  if (!STEPS.some(s => s[0] === step)) step = 'name';
  seen(c, step);
  syncMoney(S, d);
  SysUi.register('gurps4', { unitsData: d });
  const C = calc(d),
    checks = validate(S, d, c),
    stepOk = id => checks.filter(x => x.step === id).every(x => x.ok);
  const nav = HTM`<ol class="wz-steps">${STEPS.map(
    ([id, t], i) =>
      HTM`<li><button type="button" class="wz-s${id === step ? ' on' : ''}${stepCls(c, id, stepOk(id))}" data-step="${id}">\
        <span>${i + 1}</span>${t}</button></li>`
  ).join('')}\
    </ol>`;
  const DL = Number(d.dlimit) || -75,
    QL = Number(d.qlimit) || -5;
  // требование записи библиотеки: красным, если персонаж его не выполняет
  const needTxt = x => (q => (q.txt ? ` · <span class="${q.ok ? '' : 'bad'}">нужно: ${esc(q.txt)}</span>` : ''))(spellPre(S, d, C, x));
  // сводка очков: остаток крупно, разбивка — подписанными числами (а не строкой через точки)
  const pt = (label, v, bad, title) =>
    `<span class="gp-it${bad ? ' bad' : ''}"${title ? ` data-tip="${esc(title)}"` : ''}><small>${label}</small><b>${v}</b></span>`;
  const ptsBar = HTM`<div class="gp-bar"><div class="gp-left${C.pts.left < 0 ? ' bad' : ''}"><b>${C.pts.left}</b><small>осталось из ${d.total}</small></div>\
    <div class="gp-parts">${pt('Атрибуты', C.pts.view.attrs)}${
      C.pts.view.race || (d.traits || []).some(t => t.tpl === 'race')
        ? pt(
            'Раса',
            C.pts.view.race,
            false,
            'Стоимость расового шаблона: его недостатки и причуды снижают ее и в пределы персонажа не входят (Basic Set, с. 11)'
          )
        : ''
    }${pt('Преимущества и перки', C.pts.view.adv)}${pt(
      'Недостатки',
      `${C.pts.disCount} / ${DL}`,
      C.pts.disCount < DL,
      'В предел входят недостатки и сниженные атрибуты; расовые недостатки не входят'
    )}${pt('Причуды', `${C.pts.quirk - (C.pts.quirkRace || 0)} / ${QL}`, C.pts.quirk - (C.pts.quirkRace || 0) < QL)}${pt('Навыки', C.pts.skills + C.pts.tech)}${pt('Заклинания', C.pts.spells)}</div>\
    </div>`;
  // от чего считается техника — коротко: навык, атрибут (СЛ, ЛВ…) или атрибут из пояснения («нет, техника считается от СЛ…»)
  const TECH_ATTR = { st: 'СЛ', dx: 'ЛВ', iq: 'ИН', ht: 'ЗД', will: 'Воля', per: 'Восприятие' };
  const techFrom = d => {
    const n = String(d.name || '').replace(/@[^@]*@/g, 'навыка'),
      a = n.match(/считается от\s+(СЛ|ЛВ|ИН|ЗД|Воли|Восприятия)/);
    if (a) return a[1];
    if (n) return n.length > 24 ? n.slice(0, 22) + '…' : n;
    return TECH_ATTR[String(d.type || '').toLowerCase()] || '—';
  };
  const search = (list, rowFn, ph, tlOk = false) => {
    const q = wst.q.trim().toLowerCase();
    const catOf = x => (x.tags && x.tags.length ? x.tags : x.college || []).filter(t => !/^(Uses)?AmmoType:|^Money|^АвПП$/.test(t));
    const cnt = {};
    list.forEach(x => (!wst.src || x.src === wst.src) && catOf(x).forEach(t => (cnt[t] = (cnt[t] || 0) + 1)));
    const cats = Object.keys(cnt).sort((p, r) => G$.Rules.catRu(p).localeCompare(G$.Rules.catRu(r), 'ru'));
    if (wst.cat && !cnt[wst.cat]) wst.cat = '';
    // «только доступные» (как фильтр по предпосылкам в Demiplane): прячет записи с невыполненным требованием
    // поиск «умный»: другая раскладка, слова в любом порядке, одна опечатка; точные совпадения названия — первыми
    const hitW = new Map();
    const l = list.filter(
      x =>
        (!wst.src || x.src === wst.src) &&
        (!wst.cat || catOf(x).includes(wst.cat)) &&
        // лавка: предметы не выше выбранного ТУ (wst.tl; пусто — все)
        (wst.tl === undefined || wst.tl === '' || !tlOk || (parseInt(x.tl, 10) || 0) <= Number(wst.tl)) &&
        (!q ||
          hitW
            .set(
              x,
              smartHit(
                x.name +
                  ' ' +
                  // поиск идет и по русскому названию
                  ['t', 's', 'p', 'e'].map(k => ruName(S, k, x)).join(' ') +
                  ' ' +
                  (x.specialization || '') +
                  ' ' +
                  (x.tags || []).join(' ') +
                  ' ' +
                  (x.college || []).join(' ') +
                  ' ' +
                  (x.grp || ''),
                q
              )
            )
            .get(x)) &&
        (!wst.ok || spellPre(S, d, C, x).ok !== false)
    );
    if (q) l.sort((a, b) => hitW.get(b) - hitW.get(a));
    return HTM`<div class="row gap"><input class="gq" data-gq="1" placeholder="${ph}" value="${esc(wst.q)}"><select data-gsrc="1">\
      <option value="">Все книги</option><option value="B"${wst.src === 'B' ? ' selected' : ''}>Basic Set</option><option value="MA"${wst.src === 'MA' ? ' selected' : ''}\
      >Martial \
      Arts</option>\
      <option value="M"${wst.src === 'M' ? ' selected' : ''}>Magic</option>${
        L.setting ? `<option value="S"${wst.src === 'S' ? ' selected' : ''}>${esc(L.setting.name || 'Сеттинг')}</option>` : ''
      }\
      </select>\
      ${
        cats.length > 1
          ? HTM`<select data-wcat="1" data-tip="Категория" aria-label="Категория"><option value="">Любая категория</option>${cats
              .map(t => `<option value="${esc(t)}"${wst.cat === t ? ' selected' : ''}>${esc(G$.Rules.catRu(t))} (${cnt[t]})</option>`)
              .join('')}\
            </select>`
          : ''
      }\
      <label class="chk" data-tip="Спрятать то, чьи требования персонаж пока не выполняет"><input type="checkbox" data-gok="1"${wst.ok ? ' checked' : ''}><span>Только доступные</span></label>\n      <span class="muted small">Найдено: ${l.length}. Описание — кнопка «i» в строке или правый щелчок</span></div>${
        tlOk
          ? `<div class="row gap g-tl"><label class="f sm">Технологический уровень: ${wst.tl === undefined || wst.tl === '' ? 'любой' : 'до ' + wst.tl}<input type="range" min="0" max="12" step="1" data-nopct data-gtl="1" value="${wst.tl === undefined || wst.tl === '' ? 12 : wst.tl}" aria-label="Технологический уровень, не выше"></label><button type="button" class="btn ghost sm" data-gtlset="">Любой</button><button type="button" class="btn ghost sm" data-gtlset="${esc(String(d.tl ?? ''))}">Как у персонажа</button></div>`
          : ''
      }<ul class="g-lib">${l.slice(0, 120).map(rowFn).map(withInfo).join('')}</ul>${
        l.length > 120 ? '<p class="muted small">Показаны первые 120, уточни поиск.</p>' : ''
      }`;
  };
  let body = '';
  if (step === 'name') {
    body = HTM`<div class="row gap"><label class="f grow">Имя персонажа<input data-c="name" value="${esc(c.name)}"></label><label class="f">Пол<select data-gsex="1" data-tip="Для куклы брони и поля «Пол»" aria-label="Для куклы брони и поля «Пол»">${[
      ['m', 'Мужчина'],
      ['f', 'Женщина'],
    ]
      .map(([k, n]) => `<option value="${k}"${GURPS4.genderOf(c) === k ? ' selected' : ''}>${n}</option>`)
      .join('')}</select></label></div>
    <div class="grid3">\
      <label class="f">Очки персонажа<input type="number" data-gd="total" value="${d.total}"></label><label class="f">Предел недостатков<input type="number" \
      data-gd="dlimit" value="${d.dlimit}">\
      </label><label class="f">Предел причуд<input type="number" data-gd="qlimit" value="${d.qlimit}"></label><label class="f">Технологический уровень<input \
      type="number" data-gd="tl" value="${d.tl}">\
      </label><label class="f">Модификатор размера<input type="number" data-gd="sm" value="${d.sm || 0}"></label>\
      <label class="f">Единицы веса<select data-gunit="wunit">${GURPS4.WUNITS.map(
        ([k, n]) => `<option value="${k}"${GURPS4.unitsOf(S, d).w === k ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label>\
      <label class="f">Единицы расстояния<select data-gunit="lunit">${GURPS4.LUNITS.map(
        ([k, n]) => `<option value="${k}"${GURPS4.unitsOf(S, d).l === k ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label></div>
      <p class="small muted">Единицы меняют только показ веса и расстояний (Basic Set, с. 9).</p>
    <div class="facts-ed">${(c.facts || [])
      // поле «Пол» не повторяем: его ведет список «Пол» выше (GURPS4.setGender пишет и в это поле, данные не теряются)
      .map((f, i) =>
        /^пол$/i.test(String(f.k || '').trim()) ? '' : `<label class="f">${esc(f.k)}<input data-fact="${i}" value="${esc(f.v)}"></label>`
      )
      .join('')}\
      </div>
    \
      <p class="muted">Обычно герой стоит 100–150 очков, предел недостатков −50…−75, причуд −5.</p>`;
    // сеттинг: слева — кто это (имя, пол, очки, пределы), справа — вкладки «Раса | Класс» со списком и полным описанием
    body = L.setting
      ? HTM`<h2>Концепция</h2>${ptsBar}<div class="wz-cc"><section class="wz-cc-l"><h3>Кто это</h3>${body}${GURPS4.dollFormHtml(c)}</section><section class="wz-cc-r">${originPanel()}</section></div>`
      : '<h2>Концепция</h2>' + body;
  }
  if (step === 'attrs')
    body = HTM`<h2>Атрибуты</h2>${ptsBar}<table class="sk-t g-att"><thead><tr><th>Характеристика</th><th>Изменение</th><th>Итог</th>\
      <th>Цена</th></tr></thead><tbody>${['st', 'dx', 'iq', 'ht', 'hp', 'will', 'per', 'fp', 'bs', 'bm']
        .map(k => {
          const v = d.attrs[k] || 0,
            tot = { st: C.st, dx: C.dx, iq: C.iq, ht: C.ht, hp: C.hp, will: C.will, per: C.per, fp: C.fp, bs: C.bs, bm: C.bm }[k];
          return HTM`<tr${['hp', 'will'].includes(k) ? ' class="sep"' : ''}><td>${ANAME[k]}${k === 'bs' ? ' <small class="muted">шаг 0,25</small>' : ''}</td>\
            <td><span class="stepper"><button type="button" data-ga="${k}|-1">−</button><b>${v > 0 ? '+' : ''}${k === 'bs' ? String(v * 0.25).replace('.', ',') : v}</b>\
            <button type="button" data-ga="${k}|1">+</button></span></td><td><b>${String(tot).replace('.', ',')}</b></td><td>${(k === 'st' || k === 'hp') && Number(d.sm) > 0 ? Math.trunc((v * ATTR[k] * (100 - Math.min(80, Number(d.sm) * 10))) / 100) : v * ATTR[k]}</td></tr>`;
        })
        .join('')}\
      </tbody>\
      </table>
    <p>Базовый груз ${GURPS4.wf(S, d, C.bl)}, урон: укол ${C.thr}, замах ${C.sw}. Уклонение ${C.dodge}, ход ${String(GURPS4.lf(S, d, C.move)).replace(/\.$/, '')}.</p>`;
  if (step === 'tpl') body = GURPS4.Tpl.body(S, c, await GURPS4.Tpl.list(), ptsBar);
  if (step === 'traits') {
    const mine = d.traits || [];
    // расовый шаблон (Basic Set, с. 11): стоит очки как набор черт; его недостатки и причуды снижают цену шаблона,
    // но в пределы недостатков и причуд персонажа не входят. Черты шаблона — отметка «раса» (tpl: 'race').
    // черты шаблонов расы и класса сеттинга: группа на каждый шаблон; описание целиком; уровень — только выше шаблонного
    // сеттинг: классовые приемы — только своего класса, перки «только для …» — только этого класса, расовые перки —
    // только своей расы; общие — всем. Класс или раса не выбраны — их приемы и перки не показываются
    const originOk = t => {
      if (!L.setting || t.src !== 'S') return true;
      const o = d.origin || {},
        K = L.setting.classes.find(k => k.id === o.cls),
        Rc = L.setting.races.find(r => r.id === o.race),
        tags = t.tags || [],
        txt = String(t.local_notes || '').toLowerCase(),
        stem = (n, k) =>
          String(n || '')
            .toLowerCase()
            .slice(0, k);
      if (tags.includes('Классовое умение')) return !!K && tags.includes(K.name);
      const only = txt.match(/только для ([^;.]+)/);
      if (only) return !!K && only[1].includes(stem(K.name, 6));
      if (/расовый перк/.test(txt)) {
        const who = (String(t.name).match(/\(([^)]+)\)\s*$/) || [])[1] || '';
        return !!Rc && who.toLowerCase().includes(stem(Rc.name, 5));
      }
      return true;
    };
    const tplGroups = () =>
      [
        ['race', 'Раса'],
        ['class', 'Класс'],
      ]
        .map(([k, n]) => {
          const G = mine.map((t, i) => [t, i]).filter(([t]) => t.tpl === k && tplLocked(S, t));
          if (!G.length) return '';
          const from = ((G[0][0].tags || []).find(x => /^(Раса|Класс): /.test(x)) || n).replace(/^(Раса|Класс): /, ''),
            sum = G.reduce((a, [t]) => a + traitCost(t), 0);
          return HTM`<details class="g-tgrp" data-dk="tg-${k}"><summary><b>${n}: ${esc(from)}</b><span class="muted small">${G.length} черт · ${sum} оч. · меняется вместе с ${k === 'race' ? 'расой' : 'классом'} на шаге «Концепция»</span></summary><ul class="g-mine g-tlock">${G.map(
            ([t, i]) =>
              HTM`<li data-grec="t|${i}"><div class="row between"><b data-tip="${esc(descOf(S, t))}">${nameHtml(S, 't', t)}</b><span class="row gap">${
                t.can_level || t.points_per_level
                  ? HTM`<span class="stepper"><button type="button" data-tl="${i}|-1"${lv(t) <= (t.lv0 ?? lv(t)) ? ' disabled data-tip="Ниже уровня, выданного расой или классом, нельзя" aria-label="Ниже уровня, выданного расой или классом, нельзя"' : ''}>−</button><small>ур. ${lv(t)}</small><button type="button" data-tl="${i}|1">+</button></span>`
                  : ''
              }<b class="${traitCost(t) < 0 ? 'bad' : ''}">${traitCost(t)}</b></span></div>${t.local_notes ? HTM`<p class="small muted g-tdesc">${esc(t.local_notes)}</p>` : ''}</li>`
          ).join('')}</ul></details>`;
        })
        .join('');
    const raceBox = () => {
      const R = mine.filter(t => t.tpl === 'race'),
        plus = R.filter(t => traitCost(t) > 0).reduce((n, t) => n + traitCost(t), 0),
        minus = R.filter(t => traitCost(t) < 0).reduce((n, t) => n + traitCost(t), 0);
      return HTM`<section class="g-racebox${wst.race ? ' on' : ''}"><div class="row between gap"><h3>Расовый шаблон</h3><label class="chk small"><input type="checkbox" data-wrace="1"${
        wst.race ? ' checked' : ''
      }><span>Брать черты в шаблон</span></label></div>\
        <p class="small"><button type="button" class="btn ghost sm" data-tpa="new">Сохранить как шаблон</button></p>\
        <div class="row gap g-race-h"><label class="f">Раса<input data-graname="1" value="${esc(d.raceName || '')}" placeholder="Название расы"></label>\
        <p class="small"><b>${plus + minus}</b> оч. за шаблон: преимущества ${plus ? '+' + plus : 0}, недостатки и причуды ${minus}. \
        Недостатки шаблона снижают его цену и в предел недостатков персонажа не входят (Basic Set, с. 11).</p></div>${
          R.length
            ? `<div class="g-race-l">${R.map(t => `<span>${esc(ruName(S, 't', t) || t.name)} <b class="${traitCost(t) < 0 ? 'bad' : ''}">${traitCost(t)}</b></span>`).join('')}</div>`
            : '<p class="muted small">Здесь появятся черты шаблона. Включи «Брать черты в шаблон» и выбери черты в библиотеке или нажми «раса» у взятой черты.</p>'
        }</section>`;
    };
    body = HTM`<h2>Черты</h2>${ptsBar}<label class="f g-wealth">Богатство (обязательно): определяет стартовые деньги<select data-gwealth="1">${WEALTH.map(
      w =>
        HTM`<option value="${w[0]}"${(d.wealth || 'avg') === w[0] ? ' selected' : ''}>${w[1]} [${w[2]}] — ${
          mrule(S) ? coins(mrule(S).start * w[3]) : '$' + Math.round(TLW[Math.max(0, Math.min(12, Number(d.tl) || 0))] * w[3])
        }\
          </option>`
    ).join('')}\
      </select>\
      <small class="muted">Стартовые деньги: ${mrule(S) ? coins(startMoney(S, d)) : '$' + startMoney(S, d)} (${
        mrule(S) ? 'по сеттингу' : 'ТУ ' + d.tl + ', Basic Set с. 27'
      }); сейчас на руках ${mrule(S) ? coins(d.money) : '$' + (Number(d.money) || 0)}.</small>\
      </label>${mine.some(t => tplLocked(S, t) && t.tpl === 'race') ? '' : raceBox()}<div class="g-two"><section><h3>У персонажа</h3>${tplGroups()}${
        mine.some(t => !tplLocked(S, t))
          ? HTM`<ul class="g-mine">${mine
              .map((t, i) =>
                tplLocked(S, t)
                  ? ''
                  : HTM`<li data-grec="t|${i}"><div class="row between"><b data-tip="${esc(descOf(S, t))}">${nameHtml(S, 't', t)}</b><span class="row gap">${
                      t.can_level || t.points_per_level
                        ? HTM`<span class="stepper"><button type="button" data-tl="${i}|-1">−</button><small>ур. ${lv(t)}</small><button type="button" data-tl="${i}|1">+</button>\
                          </span>`
                        : ''
                    }\
                    <b \
                    class="${traitCost(t) < 0 ? 'bad' : ''}">${traitCost(t)}</b>\
                    <button type="button" class="ib g-race${t.tpl === 'race' ? ' on' : ''}" data-trace="${i}" aria-pressed="${t.tpl === 'race'}" data-tip="Черта расового шаблона: недостатки и причуды расы не входят в предел (Basic Set, с. 11)">раса</button>\
                    <button type="button" class="x" data-tdel="${i}" data-tip="Убрать" aria-label="Убрать">${icon('delete')}</button></span></div>
      <small class="muted">${esc(kindName(t))} \
                    · ${esc(t.reference || '')}${t.cr ? ` · самоконтроль ${t.cr}` : ''}</small>${
                      t.cr
                        ? `<select data-tcr="${i}">${[6, 9, 12, 15]
                            .map(n => `<option${Number(t.cr) === n ? ' selected' : ''}>${n}</option>`)
                            .join('')}</select>`
                        : ''
                    }
      \
                    ${
                      (t.mods || []).length
                        ? HTM`<details data-dk="tm${i}"><summary class="small">Модификаторы (${t.mods.filter(m => m.on).length})</summary>${t.mods
                            .map(
                              (m, j) =>
                                HTM`<label class="chk small"><input type="checkbox" data-tm="${i}|${j}"${m.on ? ' checked' : ''}><span>${esc(m.name)} ${esc(m.adj || '')}</span>\
                                  </label>`
                            )
                            .join('')}\
                          </details>`
                        : ''
                    }\
                    
      \
                    ${
                      /@/.test(t.name)
                        ? `<input class="small" data-tname="${i}" placeholder="Уточни название" value="${esc(t.name)}" data-tip="Замени текст между @ на свой" aria-label="Замени текст между @ на свой">`
                        : ''
                    }\
                    <input \
                    class="small" data-tn="${i}" placeholder="Заметка" value="${esc(t.notes || '')}">\
                    </li>`
              )
              .join('')}\
            </ul>`
          : '<p class="muted">Пока нет черт. Щелкни по строке в библиотеке справа, чтобы добавить; правый щелчок покажет описание.</p>'
      }\
      
      \
      <div class="row gap"><button type="button" class="btn ghost sm" data-tcustom="1">${icon('plus')}Добавить свою черту</button></div></section>
      <section>\
      <h3>Библиотека</h3><div class="row gap">${TFILT.map(
        ([k, n]) => `<button type="button" class="pal-i${wst.f === k ? ' on' : ''}" data-tf="${k}">${n}</button>`
      ).join('')}\
      </div>
      \
      ${search(
        L.traits.filter(t => (!wst.f || kind(t) === wst.f) && originOk(t)),
        t =>
          HTM`<li class="g-buyrow" data-tip="${esc(descOf(S, t))}"><button type="button" data-tadd="${t.id}"><b>${iconOf(S, 't', t)}${nameHtml(S, 't', t)}</b><span>${traitCost(t)}${t.can_level || t.points_per_level ? '/ур.' : ''}\
            </span>\
            <small>${esc(kindName(t))} · ${esc(t.reference || '')}${t.grp ? ' · ' + esc(t.grp) : ''}${needTxt(t)}</small></button></li>`,
        'Поиск черты: русское или английское название, тег'
      )}\
      </section>\
      </div>`;
  }
  // универсальный навык («Наука!»): какие навыки персонажа он покрывает; покрытый навык — не ниже уровня универсала
  const isW = s => /!\s*$/.test(String(s.name || ''));
  const wildBox = (s, i) => {
    if (s.tech) return '';
    if (!isW(s)) {
      const W = GURPS4.wildOf(d, s);
      return W.length ? `<small class="muted g-wl">в универсале: ${esc(W.map(w => w.ru || w.name).join(', '))}</small>` : '';
    }
    const cov = (s.covers || []).filter(Boolean),
      free = (d.skills || []).filter(x => x !== s && !x.tech && !isW(x) && !cov.includes(sName(x)));
    // привязать можно и навык, которого у персонажа нет (Naturalist для требований Фармакологии): из всей библиотеки навыков
    const libNames = [
      ...new Set(
        ((S.lib || {}).skills || []).filter(x => !x.tech && !/!\s*$/.test(x.name)).map(x => x.name.replace(/@[^@]*@/g, '').trim())
      ),
    ]
      .filter(n => n && !cov.includes(n))
      .sort();
    return HTM`<div class="g-wild-ed"><small class="muted">Покрывает:</small>${cov
      .map(
        n =>
          `<span class="chip" data-tip="${esc(n)}">${esc(ruName(S, 's', n) || n)}<button type="button" class="x" data-wun="${i}|${esc(n)}" data-tip="Отвязать" aria-label="Отвязать">×</button></span>`
      )
      .join('')}${cov.length ? '' : '<small class="muted">пока ничего</small>'}${
      free.length
        ? HTM`<select class="small" data-wlink="${i}"><option value="">Привязать навык персонажа…</option>${free
            .map(x => `<option value="${esc(sName(x))}">${esc(ruName(S, 's', x) || sName(x))}</option>`)
            .join('')}</select>`
        : ''
    }<input class="small" list="gwlib${i}" data-wlink="${i}" placeholder="или любой навык из библиотеки (Naturalist…)" data-tip="Навык засчитывается в требованиях других записей и не ниже уровня универсала" aria-label="Навык засчитывается в требованиях других записей и не ниже уровня универсала">\
      <datalist id="gwlib${i}">${libNames.map(n => `<option value="${esc(n)}">${esc(ruName(S, 's', n) || '')}</option>`).join('')}</datalist></div>`;
  };
  if (step === 'skills') {
    const mine = d.skills || [];
    body = HTM`<h2>Навыки и техники</h2>${ptsBar}<div class="g-two"><section><h3>У персонажа</h3>${
      mine.length
        ? HTM`<ul class="g-mine">${mine
            .map((s, i) => {
              const r = skillLevel(d, s, C);
              return HTM`<li data-grec="s|${i}"><div class="row between"><b data-tip="${esc(descOf(S, s))}">${nameHtml(S, 's', s)}${s.tech ? ' <span class="badge">техника</span>' : ''}</b><span class="row gap">\
                <span class="stepper"><button type="button" data-sp="${i}|-1">−</button><small>${s.points || 0} оч.</small><button type="button" data-sp="${i}|1">+</button>\
                </span><b>${r.lvl ?? '—'}</b><button type="button" class="x" data-sdel="${i}">${icon('delete')}</button></span>\
                </div>
      ${
        s.tech && /@/.test((s.default || {}).name || '')
          ? HTM`<select class="small" data-stdef="${i}"><option value="">Выбери навык для техники…</option>${(d.skills || [])
              .filter(x => !x.tech)
              .map(x => `<option>${esc(x.name)}</option>`)
              .join('')}\
            </select>`
          : ''
      }\
                <small \
                class="muted">${
                  s.tech
                    ? `от ${esc((s.default || {}).name || '')} ${(s.default || {}).modifier || 0}`
                    : `${esc(ANAME[attrOf(s)] || attrOf(s).toUpperCase())}/${DNAME[diffOf(s)] || diffOf(s)}`
                }\
                ${r.rel != null && !s.tech ? ` · ${esc(ANAME[r.attr] || r.attr)}${r.rel >= 0 ? '+' : ''}${r.rel}` : ''} \
                · ${esc(s.reference || '')}</small>
      ${
        s.specialization !== undefined
          ? `<input class="small" data-ss="${i}" placeholder="Специализация" value="${esc(String(s.specialization || '').replace(/@[^@]*@/g, ''))}">`
          : ''
      }${wildBox(s, i)}\
                </li>`;
            })
            .join('')}\
          </ul>`
        : '<p class="muted">Пока нет навыков. Щелкни по строке в библиотеке справа, чтобы добавить; правый щелчок покажет описание.</p>'
    }\
      <div class="row gap"><button type="button" class="btn ghost sm" data-scustom="1">${icon('plus')}Добавить свой навык</button></div>\
      </section>
      \
      <section>\
      <h3>Библиотека</h3>${search(
        L.skills,
        s =>
          HTM`<li class="g-buyrow" data-tip="${esc(descOf(S, s))}"><button type="button" data-sadd="${s.id}"><b>${iconOf(S, 's', s)}${nameHtml(S, 's', s)}${
            s.specialization ? ' (' + esc(nice(s.specialization)) + ')' : ''
          }</b>\
            <span${s.tech && ((s.default || {}).name || '').length > 24 ? ` data-tip="${esc(s.default.name)}"` : ''}>${
              s.tech ? 'тех. от ' + esc(techFrom(s.default || {})) : esc(GURPS4.diffRu(s))
            }</span>\
            <small>${esc(s.reference || '')}${s.grp ? ' · ' + esc(s.grp) : ''}${needTxt(s)}</small></button></li>`,
        'Поиск навыка или техники'
      )}\
      </section>\
      </div>`;
  }
  if (step === 'spells') {
    const mine = d.spells || [],
      CS = classSpells(S, d),
      spLib = CS ? L.spells.filter(CS.ok) : L.spells;
    body = HTM`<h2>Заклинания</h2>${ptsBar}<p class="muted">Магия: ${
      C.magery
        ? 'Магичность или Дарованная сила ' + C.magery + ' прибавляется к уровню заклинаний'
        : 'нет Магичности (Magery) или Дарованной силы — заклинания без прибавки'
    }\
      .</p>\
      <div class="g-two"><section><h3>У персонажа</h3><div class="row gap"><button type="button" class="btn sm" data-spb="1">Подбор заклинаний…</button></div>${
        mine.length
          ? HTM`<ul class="g-mine">${mine
              .map((s, i) => {
                const r = skillLevel(d, { ...s, _spell: true }, C);
                return HTM`<li data-grec="p|${i}"><div class="row between"><b data-tip="${esc(descOf(S, s))}">${nameHtml(S, 'p', s)}</b><span class="row gap"><span class="stepper"><button type="button" data-pp="${i}|-1">−</button>\
                  <small>${s.points || 0} оч.</small><button type="button" data-pp="${i}|1">+</button></span><b>${r.lvl ?? '—'}</b>\
                  <button type="button" class="x" data-pdel="${i}">${icon('delete')}</button></span></div><small class="muted">${esc((s.college || []).join(', '))} · ${esc(s.casting_cost || '')} \
                  · ${esc(s.reference || '')}</small>\
                  ${(q => (q.txt ? `<small class="${q.ok ? 'muted' : 'bad'}">Требуется: ${esc(q.txt)}${q.ok ? '' : ' — не выполнено'}</small>` : ''))(spellPre(S, d, C, s))}\
                  </li>`;
              })
              .join('')}\
            </ul>`
          : '<p class="muted">Пока нет заклинаний. Добавь из библиотеки справа: щелчок по строке.</p>'
      }\
      </section>
      \
      <section>\
      <h3>Библиотека</h3>${
        CS
          ? `<p class="muted small">${
              !CS.cls
                ? 'Сначала выбери класс на шаге «Раса и класс» — от него зависит список заклинаний.'
                : spLib.length
                  ? `Показаны только заклинания класса «${esc(CS.cls.name)}»: ${spLib.length}. Особые заклинания класса дает шаблон класса.${CS.note ? ' ' + esc(CS.note) : ''}${CS.src ? ' Источник: ' + esc(CS.src) + '.' : ''}`
                  : `Класс «${esc(CS.cls.name)}» заклинания из библиотеки не учит.`
            }</p>`
          : ''
      }${search(
        spLib,
        s =>
          HTM`<li class="g-buyrow" data-tip="${esc(descOf(S, s))}"><button type="button" data-padd="${s.id}"><b>${iconOf(S, 'p', s)}${nameHtml(S, 'p', s)}</b><span>${esc(GURPS4.diffRu(s))}</span>\
            <small>${esc((s.college || []).join(', '))} · ${esc(s.reference || '')}${needTxt(s)}</small></button></li>`,
        'Поиск заклинания или школы'
      )}\
      </section>\
      </div>`;
  }
  if (step === 'equip') {
    const mine = d.equip || [];
    // стартовое снаряжение класса (АвПП 7.1): по расе и классу, бесплатно
    const kitHtml = (() => {
      const X = L.setting,
        o = d.origin || {},
        K = X && X.classes.find(k => k.id === o.cls),
        Rc = X && X.races.find(r => r.id === o.race);
      if (!K || !K.kit) return '';
      const kit = K.kit,
        opts = kit.opts.filter(x => (!x.races || x.races.includes(o.race)) && !(x.noRaces || []).includes(o.race)),
        oi = Math.min(Number(wst.kitOpt) || 0, opts.length - 1),
        list = L2 => L2.map(x => `${esc(x.n)}${x.q > 1 ? ' ×' + x.q : ''}`).join(', '),
        hint = Rc && (kit.byRace || []).find(l => l.toLowerCase().includes(Rc.name.toLowerCase().split(' ')[0].slice(0, 5))),
        given = mine.some(e => e.kit);
      return HTM`<section class="wz-kit"><h3>Стартовое снаряжение: ${esc(K.name.toLowerCase())}</h3>        <p class="small">Всегда: ${list(kit.always)}.</p>        ${
        opts.length > 1
          ? `<label class="f sm">Оружие<select data-wkitopt="1">${opts
              .map((x, i) => `<option value="${i}"${i === oi ? ' selected' : ''}>${esc(x.name)}: ${list(x.items)}</option>`)
              .join('')}</select></label>`
          : opts.length
            ? `<p class="small">Оружие: ${list(opts[0].items)}.</p>`
            : ''
      }${
        kit.totem
          ? `<label class="f sm">Тотем<select data-wkittot="1">${kit.totem
              .map(n => `<option${wst.kitTot === n ? ' selected' : ''}>${esc(n)}</option>`)
              .join('')}</select></label>`
          : ''
      }${hint ? `<p class="small muted">Обычно у этой расы: ${esc(hint.replace(/^[^:]*:\s*/, ''))}.</p>` : ''}        <button type="button" class="btn sm" data-wkit="1">${given ? 'Выдать заново' : 'Выдать снаряжение'}</button></section>`;
    })();
    body = HTM`<h2>Снаряжение</h2><p>Вес ${GURPS4.wf(S, d, C.wt)} при базовом грузе ${GURPS4.wf(S, d, C.bl)}: нагрузка ${
      ['нет', 'легкая', 'средняя', 'тяжелая', 'сверхтяжелая'][C.enc]
    }, ход ${GURPS4.lf(S, d, C.move)}, уклонение ${C.dodge}.</p>\
      ${kitHtml}<div class="g-two"><section><h3>У персонажа</h3>${
        mine.length
          ? HTM`<ul class="g-mine">${mine
              .map(
                (e, i) =>
                  HTM`<li data-grec="e|${i}"><div class="row between"><b data-tip="${esc(descOf(S, e))}">${iconOf(S, 'e', e)}${nameHtml(S, 'e', e)}${GURPS4.Grade.tag(S, e)}</b><span class="row gap"><span class="stepper"><button type="button" data-eq="${i}|-1">−</button>\
                    <small>×${e.qty || 1}</small><button type="button" data-eq="${i}|1">+</button></span><label class="chk small">\
                    <input type="checkbox" data-eon="${i}"${e.equipped !== false ? ' checked' : ''}><span>с собой</span></label><button type="button" class="x" data-edel="${i}\
                    ">${icon('delete')}</button>\
                    </span></div><small class="muted">${GURPS4.wf(S, d, e.weight)} · ${pf(S, e)}${(e.weapons || []).length ? ' · оружие' : ''}</small>\
                    </li>`
              )
              .join('')}\
            </ul>`
          : '<p class="muted">Пока ничего нет. «+» в библиотеке покупает предмет, щелчок по строке дает его бесплатно.</p>'
      }\
      
      \
      <div class="row gap"><button type="button" class="btn ghost sm" data-ecustom="1">${icon('plus')}Добавить свой предмет</button></div></section>
      <section><h3>Библиотека</h3>${moneyHtml(S, d, 'Деньги персонажа')}<label class="chk small"><input type="checkbox" data-wfree="1"${wst.free ? ' checked' : ''}><span>Бесплатно: выдал ведущий</span></label>${GURPS4.Grade.bar(S)}${search(
        L.equipment,
        e0 => {
          const e = GURPS4.Grade.make(S, e0);
          return HTM`<li class="g-buyrow"><button type="button" data-eadd="${e.id}" data-tip="${wst.free ? 'Взять бесплатно' : 'Купить: списать деньги'}"><b>${iconOf(S, 'e', e)}${nameHtml(S, 'e', e)}${GURPS4.Grade.tag(S, e)}${GURPS4.Grade.miss(S, e0)}</b><span>${pf(S, e)}</span>\
            <small>${GURPS4.wf(S, d, e.weight)} · ТУ${esc(e.tl || '?')} · ${esc(e.reference || '')}</small></button><button type="button" class="btn ghost sm g-buy" data-ebuy="${e.id}\
            " \
            data-tip="Купить: списать деньги" aria-label="Купить">+</button><button type="button" class="btn ghost sm g-buy" data-ecart="${e.id}" data-tip="Положить в корзину: потом купить несколько предметов сразу" aria-label="В корзину">${icon('u-cart')}</button></li>`;
        },
        'Поиск предмета',
        true
      )}${G$.Cart ? G$.Cart.html(S, c, () => save(true)) : ''}\
      </section>\
      </div>`;
  }
  if (step === 'done')
    body = HTM`<h2>Итог</h2>${ptsBar}${sumList(checks, s => (STEPS.some(x => x[0] === s) && s !== 'done' ? s : s === 'origin' ? 'name' : 'attrs'))}\
      <p>СЛ ${C.st}, ЛВ ${C.dx}, ИН ${C.iq}, ЗД ${C.ht}; ЕЖ ${C.hp}, ЕУ ${C.fp}, Воля ${C.will}, Восприятие ${C.per}; скорость ${String(C.bs).replace('.', ',')}, ход ${C.move}, уклонение \
      ${C.dodge}.</p>`;
  function originPanel() {
    const X = L.setting,
      o = (d.origin = d.origin || {}),
      R = X.races.find(r => r.id === o.race),
      K = X.classes.find(k => k.id === o.cls),
      kOk = k => !R || k.races.includes(R.name),
      alts = K ? (K.spells || []).map((x, i) => [x, i]).filter(([x], i) => x.alt || (i === 0 && (K.spells || []).some(y => y.alt))) : [];
    const tl = L2 =>
      L2.length
        ? HTM`<div class="av-tl2"><div class="row between av-tl2-h"><small class="muted">Черт: ${L2.length}. Щелчок по строке — описание</small>\
          <button type="button" class="btn ghost sm" data-avtlall="1">${wst.tlAll ? 'Свернуть все' : 'Развернуть все'}</button></div>${L2.map(
            t =>
              HTM`<details class="av-tlr"${wst.tlAll ? ' open' : ''}><summary><span>${esc(t.name)}</span><b class="${t.pts < 0 ? 'bad' : ''}">${t.pts}</b></summary>\
                ${t.text ? `<p class="small muted">${esc(t.text)}</p>` : ''}</details>`
          ).join('')}\
          </div>`
        : '<p class="muted">Шаблон пустой.</p>';
    // описание расы — первые абзацы страницы расы из лора АвПП (раздел «Расы»), целиком — по «Лор расы»
    const raceLore = R => {
      if (!R) return '';
      // связный текст расы из данных сеттинга (races[].about): разделы с подзаголовками; вводный абзац — над «Описанием»
      if (R.about && (R.about.sections || []).length)
        return HTM`<div class="av-rlore">${R.about.sections
          .map(([t, x]) => `<h5 class="av-rh">${esc(t)}</h5><p class="small">${esc(x)}</p>`)
          .join('')}\
          </div>`;
      if (!raceLoreDone) {
        loadRaceLore((SysMeta.get(S.id) || {}).loreRef).then(() => rerender());
        return '';
      }
      const P = RACE_LORE.get(R.name);
      if (!P) return '';
      // сразу — внешность и характер, рядом коротко рост, родина, языки; остальное и история — под «Подробнее»
      const MAIN = ['Внешность', 'Характер и культура'],
        SHORT = ['Рост', 'Родина', 'Языки', 'Срок жизни'],
        get = n => (P.facts.find(x => x[0] === n) || [])[1],
        row = n => (get(n) ? `<div><b>${esc(n)}</b><span>${esc(get(n))}</span></div>` : ''),
        rest = P.facts.filter(([n]) => !MAIN.includes(n) && !SHORT.includes(n));
      return HTM`<div class="av-rlore">${MAIN.map(n => (get(n) ? `<p class="small">${esc(get(n))}</p>` : '')).join('')}<div class="av-rfacts small">${[
        ...SHORT.map(row),
        ...rest.map(([n, v]) => `<div><b>${esc(n)}</b><span>${esc(v)}</span></div>`),
      ].join('')}</div></div>`;
    };
    // вкладки «Раса | Класс»: слева список, справа выбранное с полным описанием шаблона
    const raceHtml = HTM`<div class="wz-or">
      \
      <div class="sgrid tiles av-r">${X.races
        .map(
          r =>
            HTM`<button type="button" class="sys${o.race === r.id ? ' on' : ''}" data-avrace="${r.id}">${r.icon ? icoTag(r.icon, 'av-ic') : ''}${
              { Альянс: 1, Орда: 1 }[r.faction]
                ? icoTag(
                    `systems/avpp/art/factions/${r.faction === 'Альянс' ? 'alliance' : 'horde'}.webp`,
                    'av-fc',
                    ` title="${esc(r.faction)}"`
                  )
                : ''
            }<b>${esc(r.name)}</b><small>${esc(r.faction)} · ${r.cost} оч.</small>\
              </button>`
        )
        .join('')}\
      </div>
      \n      ${
        R
          ? HTM`<h4>${esc(R.name)} · ${esc(R.faction)} · ${esc(R.costNote || R.cost + ' оч.')}</h4>\
            ${(R.about && R.about.intro) || R.blurb ? HTM`<p class="small av-blurb">${esc((R.about && R.about.intro) || R.blurb)}</p>` : ''}\
            <details class="av-sec" data-avsec="desc"${(wst.avSec || {}).desc === false ? '' : ' open'}><summary>Описание</summary>${raceLore(R) || '<p class="muted small">Описание загружается…</p>'}</details>\
            <details class="av-sec" data-avsec="lore"${(wst.avSec || {}).lore ? ' open' : ''}><summary>Лор</summary>${(R.notes || [])
              .map(n => `<details class="small"><summary>${esc(n.split(':')[0])}</summary><p>${esc(n)}</p></details>`)
              .join(
                ''
              )}<button type="button" class="btn ghost sm" data-avlore="${esc(R.name)}">${icon('journal')}Лор расы целиком</button></details>\
            <details class="av-sec" data-avsec="traits"${(wst.avSec || {}).traits === false ? '' : ' open'}><summary>Черты шаблона · ${esc(R.costNote || R.cost + ' оч.')}</summary>${
              R.options
                ? HTM`<label class="f">${esc(R.options.title)}<select data-avopt="1">${R.options.items
                    .map(
                      (x, i) =>
                        `<option value="${i}"${String(o.opt || 0) === String(i) ? ' selected' : ''}>${esc(x.name)} [${x.pts}]</option>`
                    )
                    .join('')}\
                  </select>\
                  </label><p class="small muted">${esc((R.options.items[Number(o.opt || 0)] || {}).text || '')}</p>`
                : ''
            }\
            ${
              R.sum !== undefined && R.sum !== R.cost
                ? `<p class="bad small">В путеводителе шаблон стоит ${R.cost} оч., а черт разобрано на ${R.sum}. Недостающее добавь вручную на шаге «Черты».</p>`
                : ''
            }\
            ${tl(R.traits)}</details>`
          : ''
      }\
      
      \
      ${R ? '' : '<p class="muted wz-or-hint">Выбери расу в списке: здесь появится ее шаблон с полным описанием черт.</p>'}</div>`;
    const clsHtml = HTM`<div class="wz-or">${
      R && !R.classes.length
        ? '<p class="muted">Эта раса играет без класса.</p>'
        : HTM`<div class="sgrid tiles av-r">${X.classes
            .map(
              k =>
                HTM`<button type="button" class="sys${o.cls === k.id ? ' on' : ''}" data-avcls="${k.id}"${kOk(k) ? '' : ' data-tip="Обычно эта раса таким классом не играет, но выбрать можно" data-offrace="1"'}>\
                  ${k.icon ? icoTag(k.icon, 'av-ic') : ''}<b>${esc(k.name)}</b><small>${esc(k.epi || '')} · ${k.cost} оч.</small></button>`
            )
            .join('')}\
          </div>`
    }\
      
      \
      ${
        K
          ? HTM`<h4>Шаблон класса: ${esc(K.name)}, ${K.cost} оч.</h4>${[
              ...Object.entries(K.info || {}),
              ...(G$.AvPick ? G$.AvPick.learnInfo(K) : []),
            ]
              .map(([a, b]) => `<p class="small"><b>${esc(a)}:</b> ${esc(b)}</p>`)
              .join('')}${tl(K.traits)}
        <p class="small">\
            <b>Навыки:</b> ${K.skills.map(k => `${esc(k.name)} [${k.pts}]`).join(', ')}</p>
        ${
          alts.length
            ? HTM`<label class="f">Набор заклинаний<select data-avset="1">${alts
                .map(
                  ([x, i]) =>
                    `<option value="${i}"${String(o.set || 0) === String(i) ? ' selected' : ''}>${esc(x.title || x.text.slice(0, 60))} [${x.pts}]</option>`
                )
                .join('')}\
              </select>\
              </label><button type="button" class="btn ghost sm av-pickbtn" data-avsetopen="1">Сравнить наборы…</button>`
            : ''
        }\
            
        \
            ${
              (K.spells || []).length
                ? HTM`<p class="small"><b>Заклинания:</b> ${(K.spells || [])
                    .filter((x, i) => (alts.length ? String(o.set || 0) === String(i) || (!x.alt && i > 0) : true))
                    .map(x => esc(x.text) + ` [${x.pts}]`)
                    .join('; ')}\
                  </p>`
                : ''
            }\
            
        \
            ${(K.spells || [])
              .map((x, i) => [x, i])
              .filter(([x]) => x.choose)
              .map(([x, i]) => {
                const cur = (o.pick || {})[i] || '';
                return HTM`<div class="f"><span>${
                  x.choose === 'totem' ? 'Тотем посвящения (стихия и эффект)' : 'Заклинание на выбор (весь список класса, по школам)'
                }</span><button type="button" class="btn ghost av-pickbtn" data-avpickopen="${i}" data-tip="Открыть окно выбора">${esc(
                  G$.AvPick ? G$.AvPick.label(S, x, cur) : cur || 'Выбрать…'
                )}</button></div>${
                  x.choose === 'totem'
                    ? '<p class="small muted">Начальный тотем — один из четырех, по стихии; остальные эффекты изучаются позже.</p>'
                    : '<p class="small muted">Недоступные сейчас заклинания в окне показаны серыми, причина написана под названием.</p>'
                }`;
              })
              .join('')}\
            
        \
            ${
              (K.notes || []).length
                ? `<p class="small muted">Не разобрано автоматически, добавь вручную: ${K.notes.map(esc).join('; ')}</p>`
                : ''
            }`
          : ''
      }${K ? '' : '<p class="muted wz-or-hint">Выбери класс в списке: здесь появится его шаблон — черты, навыки и заклинания.</p>'}</div>`;
    const tab = wst.otab === 'class' ? 'class' : 'race';
    return HTM`<div class="wz-otabs" role="tablist"><button type="button" role="tab" data-wotab="race" aria-selected="${tab === 'race'}" class="${tab === 'race' ? 'on' : ''}">Раса${R ? ': ' + esc(R.name) : ''}</button><button type="button" role="tab" data-wotab="class" aria-selected="${tab === 'class'}" class="${tab === 'class' ? 'on' : ''}">Класс${K ? ': ' + esc(K.name) : ''}</button></div>${tab === 'race' ? raceHtml : clsHtml}<p class="muted small">Шаблоны из «Азерот: в преддверии Пылающего похода» добавляют черты, навыки и заклинания сами. Расовые недостатки в предел недостатков не входят.</p>`;
  }
  // без Магичности, Дарованной силы, заклинаний класса и своих заклинаний кнопки «Далее» и «Назад» обходят шаг «Заклинания»;
  // в списке шагов он остается: заклинания можно взять и без Магичности
  const noMag = !C.magery && !(d.spells || []).length && !classSpells(S, d),
    SEQ = noMag && step !== 'spells' ? STEPS.filter(s => s[0] !== 'spells') : STEPS,
    i = SEQ.findIndex(s => s[0] === step),
    prev = SEQ[i - 1],
    next = SEQ[i + 1];
  // раскрытые списки (модификаторы черты) остаются раскрытыми после перерисовки: закрывает их сам пользователь
  if (step !== 'traits') WZ_OPEN.clear();
  root.innerHTML = HTM`<div class="wz">${nav}<section class="blk wz-body">${body}<div class="wz-foot">${
    prev ? `<button type="button" class="btn ghost" data-step="${prev[0]}">← ${prev[1]}</button>` : '<span></span>'
  }\
    ${
      next
        ? `<button type="button" class="btn" data-step="${next[0]}">${next[1]} →</button>`
        : '<span class="wz-end"><button type="button" class="btn ghost" data-step="open-sheet" data-tip="Лист откроется, персонаж останется на этапе «Создание»: стартовые лимиты действуют">Открыть лист</button> <button type="button" class="btn" data-wzfinish="1" data-tip="Создание закончено: стартовые лимиты больше не действуют, дальше очки тратятся из заработанных">Начать игру</button></span>'
    }\
    </div>\
    </section></div>`;
  root.querySelectorAll('details[data-dk]').forEach(x => (x.open = WZ_OPEN.has(x.dataset.dk)));
  // список библиотеки остается на том же месте после взятия записи; при смене шага — с начала
  if (WZ_SCR.step === step) root.querySelectorAll('.g-lib').forEach((x, i) => (x.scrollTop = WZ_SCR.tops[i] || 0));
  else Object.assign(WZ_SCR, { step, tops: [] });
  const take = (x, extra = {}) => {
    const o = clone(x);
    delete o.src;
    o.id = uid();
    return { ...o, ...extra };
  };
  // правая кнопка на записи персонажа — меню: описание, изменить (модификаторы, имя, описание), дублировать, порядок, убрать
  root.ondblclick = e => {
    const el = e.target.closest && e.target.closest('[data-grec]');
    if (el && SysUi.get('gurps4').recRename) SysUi.get('gurps4').recRename(e, el, S, c, () => save(true));
  };
  root.oncontextmenu = e => {
    const el = e.target.closest && e.target.closest('[data-grec]');
    if (!el || e.target.closest('input, textarea, select')) return;
    SysUi.get('gurps4').recMenu && SysUi.get('gurps4').recMenu(e, el, S, c, () => save(true));
  };
  root.onclick = async e => {
    const tb = e.target.closest && e.target.closest('[data-gtlset]');
    if (tb) {
      wst.tl = tb.dataset.gtlset;
      return rerender();
    }
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.ginfo) {
      // то же описание, что по правому щелчку по строке (ui-common.js): событие contextmenu на строке у кнопки
      const li = b.closest('li'),
        r = b.getBoundingClientRect();
      if (li) li.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left, clientY: r.bottom }));
      return;
    }
    if (ds.grq !== undefined && GURPS4.Grade.pick(b)) return rerender();
    if (GURPS4.Purse && GURPS4.Purse.click(b, S, c, save)) return;
    // шаблоны: взять, снять, создать из персонажа, файл
    if (ds.tpa && GURPS4.Tpl) return void GURPS4.Tpl.click(b, S, c, save, rerender);
    if (ds.wzfinish) {
      // «Завершить создание»: этап «Игра» — лимиты старта больше не действуют, очки тратятся из заработанных
      const bad = G$.Soft.filter(
        c,
        GURPS4.validate(S, d, c).filter(x => !x.ok)
      );
      // одно окно: замечания (если есть) и сам вопрос вместе. Мягко — замечание еще и сообщением, строго — кнопка «Завершить все равно»
      const fx = bad.length ? failText(bad[0]) : '',
        why = bad.length
          ? `Есть замечания: ${fx.charAt(0).toLowerCase() + fx.slice(1)}${bad.length > 1 ? ` (и еще ${bad.length - 1})` : ''}. `
          : '',
        strict = bad.length && G$.Soft.mode(c) === 'strict';
      if (bad.length && !strict) G$.Soft.note(c, why.trim());
      // два вызова с готовыми строками: подпись кнопки видна проверке окон (tools/tests/ask1.js)
      const yes = strict
        ? await askOk(
            `${why}Начать игру? Стартовые лимиты перестанут проверяться, дальше очки тратятся из заработанных (кнопка «+ очки» на листе).`,
            'Начать игру все равно'
          )
        : await askOk(
            'Начать игру? Стартовые лимиты перестанут проверяться, дальше очки тратятся из заработанных (кнопка «+ очки» на листе).',
            'Начать игру'
          );
      if (!yes) {
        // строго и отказ — к шагу с первым замечанием
        if (strict) {
          wst.q = '';
          root.dataset.step = (bad.find(x => x.step && x.step !== 'done') || bad[0]).step || 'done';
          return rerender();
        }
        return;
      }
      GURPS4.setPhase(d, 'play');
      delete c.wiz;
      save();
      const t = document.querySelector('#topAct [data-tab="sheet"]');
      if (t) t.click();
      return;
    }
    if (ds.step === 'open-sheet') {
      const t = document.querySelector('#topAct [data-tab="sheet"]');
      if (t) t.click();
      return;
    }
    if (ds.step) {
      root.dataset.step = ds.step;
      wst.q = '';
      wst.cat = '';
      window.scrollTo(0, 0);
      return rerender();
    }
    if (ds.wotab) {
      wst.otab = ds.wotab;
      return rerender();
    }
    if (ds.avsetopen !== undefined) {
      const og = (d.origin = d.origin || {}),
        Kc = (L.setting || {}).classes.find(k => k.id === og.cls);
      if (!Kc || !G$.AvPick) return;
      return G$.AvPick.open({
        S,
        K: Kc,
        cur: og.set || '',
        done: v => {
          og.set = v;
          applyOrigin(S, d);
          save(true);
        },
      });
    }
    if (ds.avpickopen !== undefined) {
      const og = (d.origin = d.origin || {}),
        Kc = (L.setting || {}).classes.find(k => k.id === og.cls),
        n = Number(ds.avpickopen),
        set = Kc && (Kc.spells || [])[n];
      if (!set || !G$.AvPick) return;
      return G$.AvPick.open({
        S,
        d,
        set,
        cur: (og.pick || {})[n] || '',
        done: v => {
          (og.pick = og.pick || {})[n] = v;
          applyOrigin(S, d);
          save(true);
        },
      });
    }
    if (ds.spb) {
      if (G$.SpellBrowse) G$.SpellBrowse.open({ S, c, mode: 'add', after: () => save(false), close: () => save(true) });
      return;
    }
    if (ds.avtlall) {
      wst.tlAll = !wst.tlAll;
      return rerender();
    }
    if (ds.avlore) {
      const at = G$.Lore && G$.Lore.stdPage ? await G$.Lore.stdPage((SysMeta.get(S.id) || {}).loreRef || '', ds.avlore) : null;
      if (!at) return toast('Страница расы в лоре не найдена', 'bad');
      return G$.go('lore', { loreBook: at.book, lorePage: at.page, char: null });
    }
    if (ds.avrace) {
      const o = (d.origin = d.origin || {});
      o.race = o.race === ds.avrace ? '' : ds.avrace;
      const R = L.setting.races.find(r => r.id === o.race),
        K = L.setting.classes.find(k => k.id === o.cls);
      if (R && K && !K.races.includes(R.name)) o.cls = '';
      applyOrigin(S, d);
      return save(true);
    }
    if (ds.avcls) {
      const o = (d.origin = d.origin || {});
      o.cls = o.cls === ds.avcls ? '' : ds.avcls;
      o.set = '';
      applyOrigin(S, d);
      return save(true);
    }
    if (ds.ga) {
      const [k, n] = ds.ga.split('|');
      d.attrs[k] = (d.attrs[k] || 0) + Number(n);
      return save(true);
    }
    if (ds.tf !== undefined) {
      wst.f = ds.tf;
      return rerender();
    }
    if (ds.tadd) {
      const t = L.traits.find(x => x.id === ds.tadd);
      if (!t) return;
      // одна и та же черта дважды не берется (и та, что уже дала раса или класс); исключение — черты с уточнением
      if (!/@/.test(t.name) && d.traits.some(x => x.name === t.name || x.en === t.name))
        if (!(await G$.Soft.ok(c, `«${ruName(S, 't', t)}» уже взята.`, 'Взять еще раз'))) return;
      let asRace = !!wst.race;
      if (!asRace) {
        // предел недостатков и причуд: сверх него черта не берется (предел задается на шаге «Замысел»)
        const k = kind(t),
          cost = traitCost({ ...t, levels: t.can_level || t.points_per_level ? 1 : undefined }),
          P = calc(d).pts,
          qNow = P.quirk - (P.quirkRace || 0);
        // сверх предела черту можно взять как расовую: недостатки и причуды расового шаблона в предел не входят (Basic Set, с. 11)
        if (k === 'dis' && P.disCount + cost < (Number(d.dlimit) || -75)) {
          asRace = await askOk(
            `Предел недостатков ${Number(d.dlimit) || -75}: уже ${P.disCount}, «${nice(t.name)}» стоит ${cost}.\n\nВзять как черту расового шаблона? Расовые недостатки в предел не входят. Сам предел меняется на шаге «Концепция».`,
            'Взять как расовую'
          );
          if (!asRace) G$.Soft.note(c, `Предел недостатков ${Number(d.dlimit) || -75}: черта взята сверх него.`);
        }
        if (k === 'quirk' && qNow + cost < (Number(d.qlimit) || -5)) {
          asRace = await askOk(
            `Предел причуд ${Number(d.qlimit) || -5}: уже ${qNow}.\n\nВзять как причуду расового шаблона? Расовые причуды в предел не входят.`,
            'Взять как расовую'
          );
          if (!asRace) G$.Soft.note(c, `Предел причуд ${Number(d.qlimit) || -5}: причуда взята сверх него.`);
        }
      }
      const nt = take(t, { levels: t.can_level || t.points_per_level ? 1 : undefined });
      if (asRace) {
        nt.tpl = 'race';
        nt.tplOwn = true;
      }
      // такая же уровневая черта уже есть (в том числе из шаблона класса: Магичность, Запас сил): уровни складываются в одну запись
      const same = !asRace && GURPS4.mergeLeveled ? GURPS4.mergeLeveled(d, nt) : null;
      if (same) {
        toast(`«${nice(same.ru || same.name)}»: уровень ${lv(same)}`);
        return save(true);
      }
      d.traits.push(nt);
      // у черты есть варианты (модификаторы, подстановки @…@) — окно выбора с ценой, как в gmentor; отмена убирает черту
      if (SysUi.get('gurps4').afterTake && SysUi.get('gurps4').afterTake(S, c, 't', nt, () => save(true))) return save(true);
      toast('Добавлено: ' + t.name);
      return save(true);
    }
    if (ds.tl) {
      const [i, n] = ds.tl.split('|');
      const t = d.traits[i];
      if (!t) return;
      if (tplLocked(S, t) && t.lv0 === undefined) t.lv0 = lv(t);
      // черта расы или класса: ниже уровня из шаблона нельзя (решение автора 12.12.2026: только прокачка)
      if (tplLocked(S, t) && lv(t) + Number(n) < t.lv0) return toast('Ниже уровня, выданного расой или классом, нельзя');
      t.levels = Math.max(tplLocked(S, t) && t.lv0 === 0 ? 0 : 1, lv(t) + Number(n));
      if (Number(n) > 0 && kind(t) === 'dis' && t.tpl !== 'race' && calc(d).pts.disCount < (Number(d.dlimit) || -75))
        G$.Soft.note(c, `Предел недостатков ${Number(d.dlimit) || -75}: уровень повышен сверх него.`);
      return save(true);
    }
    if (ds.trace !== undefined) {
      const t = d.traits[Number(ds.trace)];
      if (!t) return;
      if (tplLocked(S, t)) return toast('Черту расы или класса убрать из шаблона нельзя: она меняется вместе с расой или классом');
      if (t.tpl === 'race') {
        delete t.tpl;
        delete t.tplOwn;
      } else {
        t.tpl = 'race';
        t.tplOwn = true;
      }
      return save(true);
    }
    if (ds.tdel) {
      // черта шаблона расы или класса не убирается: меняется вместе с расой или классом на шаге «Концепция»
      if (tplLocked(S, d.traits[Number(ds.tdel)]))
        return toast('Черту расы или класса убрать нельзя: она меняется вместе с расой или классом');
      d.traits.splice(Number(ds.tdel), 1);
      return save(true);
    }
    // свои черта, навык, предмет: поля — в окне, на странице только кнопки (решение автора 14.12.2026)
    if (ds.tcustom) {
      const v = await askForm('Своя черта', [
        { k: 'name', label: 'Название', ph: 'Например, Чутье на ловушки', req: true, maxlength: 80, reqMsg: 'Впиши название черты.' },
        {
          k: 'pts',
          label: 'Цена, очков',
          type: 'number',
          value: 5,
          int: true,
          req: true,
          reqMsg: 'Впиши цену в очках.',
          hint: 'Минус — недостаток, плюс — преимущество.',
        },
      ]);
      if (!v) return;
      d.traits.push({ id: uid(), name: v.name, base_points: v.pts, tags: [], reference: '' });
      return save(true);
    }
    if (ds.sadd) {
      const s = L.skills.find(x => x.id === ds.sadd);
      (x => (d.skills.push(x), GURPS4.applyReplace(d, 'skills', x)))(take(s, { points: 1 }));
      toast('Добавлено: ' + s.name);
      return save(true);
    }
    if (ds.sp) {
      const [i, n] = ds.sp.split('|');
      const s = d.skills[i],
        p = Number(s.points) || 0,
        up = Number(n) > 0;
      s.points = s.tech ? Math.max(0, p + Number(n)) : GURPS4.skillStep(s, up);
      return save(true);
    }
    if (ds.sdel) {
      d.skills.splice(Number(ds.sdel), 1);
      return save(true);
    }
    if (ds.scustom) {
      const v = await askForm(
        'Свой или универсальный навык',
        [
          { k: 'name', label: 'Название', ph: 'Например, Наука!', req: true, maxlength: 80, reqMsg: 'Впиши название навыка.' },
          {
            k: 'a',
            label: 'Атрибут',
            type: 'select',
            value: 'iq',
            opts: ['iq', 'dx', 'ht', 'st', 'per', 'will'].map(a => [a, ANAME[a] || a]),
          },
          { k: 'df', label: 'Сложность', type: 'select', value: 'a', opts: ['e', 'a', 'h', 'vh', 'w'].map(k => [k, DNAME[k]]) },
        ],
        { intro: 'Универсальный навык пишется с «!» в конце («Наука!»). Привязанные к нему навыки не ниже его уровня.' }
      );
      if (!v) return;
      d.skills.push({ id: uid(), name: v.name, difficulty: `${v.a}/${v.df}`, points: 1, tags: [], reference: '' });
      toast('Добавлено: ' + v.name);
      return save(true);
    }
    if (ds.wun) {
      const [i, n] = ds.wun.split('|'),
        w = d.skills[Number(i)];
      if (w) w.covers = (w.covers || []).filter(x => x !== n);
      return save(true);
    }
    if (ds.padd) {
      const s = L.spells.find(x => x.id === ds.padd);
      const CS = classSpells(S, d);
      if (CS && !CS.ok(s) && !(await G$.Soft.ok(c, 'Это заклинание вне списка класса.', 'Взять все равно'))) return;
      (x => (d.spells.push(x), GURPS4.applyReplace(d, 'spells', x)))(take(s, { points: 1 }));
      toast('Добавлено: ' + s.name);
      return save(true);
    }
    if (ds.pp) {
      const [i, n] = ds.pp.split('|');
      const s = d.spells[i],
        p = Number(s.points) || 0;
      s.points = Number(n) > 0 ? (p < 1 ? 1 : p < 2 ? 2 : p < 4 ? 4 : p + 4) : p > 4 ? p - 4 : p === 4 ? 2 : p === 2 ? 1 : 0;
      return save(true);
    }
    if (ds.pdel) {
      d.spells.splice(Number(ds.pdel), 1);
      return save(true);
    }
    if (ds.ecart) {
      const x = GURPS4.Grade.make(
        S,
        L.equipment.find(y => y.id === ds.ecart)
      );
      const g = x.grade || {};
      return G$.Cart.add(S, c, {
        key: x.id + '~' + (g.q || '') + '~' + (g.m || ''),
        item: x,
        name: (ruName(S, 'e', x) || x.name) + (GURPS4.Grade.tag ? ' ' + String(GURPS4.Grade.tag(S, x)).replace(/<[^>]*>/g, '') : ''),
        price: G$.Shop.cost(S, c, x),
        qty: 1,
        // цена за штуку записывается, чтобы «+», «−» и удаление в создании доплачивали и возвращали деньги
        give: (c2, q, p) => c2.data.equip.push(take(x, { qty: q, equipped: true, ...(Number(p) > 0 ? { paid: Number(p) } : {}) })),
      });
    }
    if (ds.ebuy) {
      const x = GURPS4.Grade.make(
        S,
        L.equipment.find(y => y.id === ds.ebuy)
      );
      return G$.Shop.open(
        S,
        c,
        x,
        (q, p) => {
          // цена за штуку — чтобы «+», «−» и удаление доплачивали и возвращали деньги, пока персонаж в создании
          d.equip.push(take(x, { qty: q, equipped: true, ...(Number(p) > 0 ? { paid: Number(p) } : {}) }));
        },
        () => save(true)
      );
    }
    // выдать стартовое снаряжение класса: прежняя выдача заменяется
    if (ds.wkit) {
      const X = L.setting,
        o = d.origin || {},
        K = X && X.classes.find(k => k.id === o.cls);
      if (!K || !K.kit) return;
      const opts = K.kit.opts.filter(x => (!x.races || x.races.includes(o.race)) && !(x.noRaces || []).includes(o.race)),
        opt = opts[Math.min(Number(wst.kitOpt) || 0, opts.length - 1)],
        want = [...K.kit.always, ...((opt && opt.items) || []), ...(K.kit.totem ? [{ n: wst.kitTot || K.kit.totem[0], q: 1 }] : [])];
      d.equip = (d.equip || []).filter(e => !e.kit);
      const miss = [];
      for (const w of want) {
        const x = L.equipment.find(y => y.name === w.n && y.src === 'S') || L.equipment.find(y => y.name === w.n);
        if (!x) {
          miss.push(w.n);
          continue;
        }
        // АвПП: оружие, доспехи и щиты стартового набора — серое качество, металлические еще и медь
        d.equip.push(take(GURPS4.Grade.start(S, x), { qty: w.q, equipped: true, kit: true }));
      }
      toast(miss.length ? 'Нет в библиотеке: ' + miss.join(', ') : 'Стартовое снаряжение выдано');
      return save(true);
    }
    if (ds.eadd) {
      const x = GURPS4.Grade.make(
        S,
        L.equipment.find(y => y.id === ds.eadd)
      );
      // без отметки «Бесплатно» щелчок по строке — покупка (то же окно, что у «+»)
      if (!wst.free)
        return G$.Shop.open(
          S,
          c,
          x,
          (q, p) => d.equip.push(take(x, { qty: q, equipped: true, ...(Number(p) > 0 ? { paid: Number(p) } : {}) })),
          () => save(true)
        );
      d.equip.push(take(x, { qty: 1, equipped: true }));
      toast('Взято бесплатно: ' + (ruName(S, 'e', x) || x.name));
      return save(true);
    }
    if (ds.eq) {
      const [i, n] = ds.eq.split('|'),
        e = d.equip[i],
        q0 = Number(e.qty) || 1,
        M = GURPS4.moneyFor(S);
      if (Number(n) > 0 && e.paid > 0) {
        const r = M.pay(d, e.paid);
        // денег не хватает — предмет все равно добавляется, без списания: правила только предупреждают
        if (!r.ok) G$.Soft.note(c, r.text);
      }
      if (Number(n) < 0 && q0 > 1 && e.paid > 0) d.money = Math.round(((Number(d.money) || 0) + e.paid) * 100) / 100;
      e.qty = Math.max(1, q0 + Number(n));
      return save(true);
    }
    if (ds.edel) {
      const e = d.equip[Number(ds.edel)];
      // купленное в создании возвращается по цене покупки
      if (e && e.paid > 0) {
        const back = e.paid * (Number(e.qty) || 1);
        d.money = Math.round(((Number(d.money) || 0) + back) * 100) / 100;
        toast('Возвращено: ' + M0(S).wallet({ money: back }));
      }
      d.equip.splice(Number(ds.edel), 1);
      return save(true);
    }
    if (ds.ecustom) {
      const v = await askForm('Свой предмет', [
        { k: 'name', label: 'Название', ph: 'Например, Фляга', req: true, maxlength: 80, reqMsg: 'Впиши название предмета.' },
        { k: 'w', label: `Вес, ${GURPS4.wName(S, d)}`, type: 'number', min: 0, hint: 'Пусто — без веса.' },
        { k: 'cost', label: 'Цена', type: 'number', min: 0, hint: 'Без цены предмет бесплатный, деньги не списываются.' },
      ]);
      if (!v) return;
      d.equip.push({
        id: uid(),
        name: v.name,
        weight: GURPS4.wStore(S, d, v.w == null ? '' : String(v.w)),
        value: v.cost == null ? '0' : String(v.cost),
        qty: 1,
        equipped: true,
        tags: [],
      });
      return save(true);
    }
  };
  let qt;
  // разделы расы (описание, лор, черты): какие открыты — запоминается
  if (!root._avsec) {
    root._avsec = true;
    root.addEventListener(
      'toggle',
      e => {
        const d = e.target;
        if (d.classList && d.classList.contains('av-sec')) wst.avSec = { ...(wst.avSec || {}), [d.dataset.avsec]: d.open };
      },
      true
    );
  }
  root.oninput = e => {
    const t = e.target,
      ds = t.dataset;
    if (ds.gq) {
      wst.q = t.value;
      clearTimeout(qt);
      qt = setTimeout(() => {
        const pos = t.selectionStart,
          atEnd = pos === t.value.length;
        rerender();
        // перерисовка листа асинхронная: ждем новое поле поиска (до секунды) и возвращаем в него курсор
        // (за это время лист может перерисоваться и не один раз): если фокус ушел со страницы — вернуть в поле поиска
        let n = 0;
        const back = () => {
          const g = (root.isConnected ? root : document).querySelector('.gq'),
            a = document.activeElement;
          if (g && g.isConnected && a !== g && (!a || a === document.body || !a.isConnected || a === t)) {
            // пока список строился, могли допечатать: поле берет последний текст, курсор в конце, если был в конце
            if (g.value !== wst.q) g.value = wst.q;
            const p = atEnd ? g.value.length : Math.min(pos, g.value.length);
            g.focus();
            g.setSelectionRange(p, p);
          }
          if (n++ < 90) requestAnimationFrame(back);
        };
        requestAnimationFrame(back);
      }, 250);
      return;
    }
    if (ds.c) {
      c[ds.c] = t.value;
      return save(false);
    }
    if (ds.fact !== undefined) {
      c.facts[ds.fact].v = t.value;
      return save(false);
    }
    if (ds.gd) {
      d[ds.gd] = Number(t.value) || 0;
      return save(false);
    }
    if (ds.tn !== undefined) {
      d.traits[ds.tn].notes = t.value;
      return save(false);
    }
    if (ds.tname !== undefined) {
      d.traits[ds.tname].name = t.value;
      return save(false);
    }
    if (ds.ss !== undefined) {
      d.skills[ds.ss].specialization = t.value;
      return save(true); // проверка наверху обновляется сразу, а не на следующем шаге
    }
  };
  root.onchange = e => {
    const t = e.target,
      ds = t.dataset;
    if (GURPS4.Purse && (ds.gpf !== undefined || ds.gpadd !== undefined)) return void GURPS4.Purse.change(t, S, c, save);
    if (ds.gsex) {
      GURPS4.setGender(c, t.value);
      return save(true);
    }
    if (ds.gform) {
      d.dollForm = t.value;
      return save(true);
    }
    if (ds.wfree) {
      wst.free = t.checked;
      return rerender();
    }
    if (ds.wrace) {
      wst.race = t.checked;
      return rerender();
    }
    if (ds.graname) {
      d.raceName = t.value.trim();
      if (!d.raceName) delete d.raceName;
      return save(true);
    }
    if (ds.gwealth) {
      setWealth(S, d, t.value);
      return save(true);
    }
    if (ds.avopt) {
      (d.origin = d.origin || {}).opt = t.value;
      applyOrigin(S, d);
      return save(true);
    }
    if (ds.avpick) {
      const og = (d.origin = d.origin || {});
      (og.pick = og.pick || {})[ds.avpick] = t.value;
      applyOrigin(S, d);
      return save(true);
    }
    if (ds.avset) {
      (d.origin = d.origin || {}).set = t.value;
      applyOrigin(S, d);
      return save(true);
    }
    if (ds.gcoin !== undefined) {
      d.money = coinsRead(t);
      return rerender();
    }
    if (ds.gmoney !== undefined) {
      d.money = Math.max(0, Number(t.value) || 0);
      return save(false);
    }
    if (ds.gsrc) {
      wst.src = t.value;
      return rerender();
    }
    if (ds.grm && GURPS4.Grade.pick(t)) return rerender();
    if (ds.gunit) {
      d[ds.gunit] = t.value;
      return save(true);
    }
    if (ds.wcat) {
      wst.cat = t.value;
      return rerender();
    }
    if (ds.gok) {
      wst.ok = t.checked;
      return rerender();
    }
    if (ds.wkitopt) {
      wst.kitOpt = t.value;
      return;
    }
    if (ds.wkittot) {
      wst.kitTot = t.value;
      return;
    }
    // лавка: технологический уровень не выше выбранного
    if (ds.gtl) {
      wst.tl = Number(t.value) >= 12 ? '' : t.value;
      return rerender();
    }
    if (ds.tm) {
      const [i, j] = ds.tm.split('|');
      d.traits[i].mods[j].on = t.checked;
      return save(true);
    }
    if (ds.wlink !== undefined && t.value) {
      const w = d.skills[Number(ds.wlink)];
      if (w) w.covers = [...new Set([...(w.covers || []), t.value])];
      return save(true);
    }
    if (ds.stdef !== undefined && t.value) {
      d.skills[ds.stdef].default.name = t.value;
      return save(true);
    }
    if (ds.tcr !== undefined) {
      d.traits[ds.tcr].cr = Number(t.value);
      return save(true);
    }
    if (ds.eon !== undefined) {
      d.equip[ds.eon].equipped = t.checked;
      return save(true);
    }
    if (ds.gd || ds.ss !== undefined || ds.c) save(false);
  };
}
SysUi.register('gurps4', { wizard });

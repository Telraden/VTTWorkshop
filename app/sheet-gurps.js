import { Morph } from './ui-morph.js';
import { G$, reg } from './reg.js';
import { HTM, $$, Ammo, Dice, Inv, esc, icon, setTheme, toast, escLayer, portraitHtml } from './util.js';
import { Tpl } from './sheet-layout.js';
import { BookView } from './book-view.js';
import { Campaign } from './campaign.js';
import { Sheet } from './sheet.js';
import { GURPS4 } from './engine-gurps.js';
import { sheetBg, coinsRead } from './gurps-view.js';

import { SysUi } from './sys-ui.js';
import { makeGEquip } from './sheet-gurps-equip.js';
import { makeGDefense } from './sheet-gurps-defense.js';
import { makeGMagic } from './sheet-gurps-magic.js';
import { makeGSkills } from './sheet-gurps-skills.js';

import { Limbs } from './gurps-limbs.js';
import { makeGInv } from './sheet-gurps-inv.js';
import { makeGClick } from './sheet-gurps-click.js';
import { makeGRolls } from './sheet-gurps-rolls.js';
import { makeGTraits } from './sheet-gurps-traits.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ GSheet: () => GSheet });
// Лист GURPS 4e: виджеты для шаблонов (gurps.*), броски 3d6 под уровень, ЕЖ и ЕУ, защиты, оружие, нагрузка.
// VTT Workshop © Sardor Isakhodjaev
// свернутые группы навыков на листе GURPS (по названию группы)
let SKF = null;
const skFold = () => {
  if (!SKF)
    try {
      SKF = new Set(JSON.parse(localStorage.getItem('vtt:skfold') || '[]'));
    } catch (e) {
      SKF = new Set();
    }
  return SKF;
};
const GSheet = (() => {
  let S,
    C,
    D,
    save = () => {},
    rerender = () => {},
    blank = false,
    curTab = null,
    curFor = null,
    tplNow = null;
  const G = GURPS4,
    calc = () => G.calc(D);
  // боезапас: оружие дальнего боя из снаряжения и магазины к нему
  // оружие с боезапасом: дальнобойное с характеристикой «Выстрелы»; метательное (T…) и рукопашное — без магазинов
  const ammoW = x => (x.weapons || []).some(w => (w.ranged || w.range) && w.shots && !/^T/i.test(String(w.shots).trim()));
  const ammoRow = w => {
    if (blank || !w.ranged || w.eqi == null || w.eqi < 0) return '';
    const it = (D.equip || [])[w.eqi];
    if (!it || !ammoW(it)) return '';
    Ammo.ctx = {
      eq: D.equip,
      save: () => {
        save();
        rerender();
      },
    };
    return `<tr class="g-ammo"><td colspan="6">${Ammo.inline(D.equip, it)}</td></tr>`;
  };
  const ammoBox = () => {
    if (blank) return '';
    const eq = D.equip || [],
      W = eq.filter(x => !x.mag && ammoW(x));
    if (!Ammo.mags(eq).length && !W.length) return '';
    Ammo.ctx = {
      eq,
      save: () => {
        save();
        rerender();
      },
    };
    return Ammo.panel(eq, W, { gurps: true, noWeapons: true });
  };
  // бросок 3d6 под уровень с поправками от состояний (шок, позы, оглушение, захват)
  const R = (title, target, kind = '', attr = '', dmg = '', why = '', extra = null) => {
    if (blank) return '';
    const m = G$.Conds.gurps(D, kind, attr),
      t2 = target + m;
    return `<button type="button" class="roll${m ? ' cnd-dis' : ''}" data-wroll='${esc(
      JSON.stringify({
        kind: 'gurps',
        title,
        target: t2,
        detail: [why, m ? 'Состояния: ' + (m > 0 ? '+' : '−') + Math.abs(m) + ' (' + G$.Conds.gurpsWhy(D, kind, attr) + ')' : '']
          .filter(Boolean)
          .join('; '),
        tags: [kind, attr].filter(Boolean),
        ...(dmg ? { dmg } : {}),
        // атака: цель и атакующий токен подставляются при броске (u-dice, atkNow)
        ...(/atk$/.test(kind) && C && C.id ? { cid: C.id } : {}),
        ...(extra || {}),
      })
    )}'${
      // подсказка — только почему уровень такой (решение автора 14.12.2026: голое «3d6 под 12» не нужно)
      why || m ? ` data-tip="${[why ? esc(why) : '', m ? `было ${target}, состояния ${m}` : ''].filter(Boolean).join('; ')}"` : ''
    } aria-label="Бросок: ${esc(
      { СЛ: 'Сила', ЛВ: 'Ловкость', ИН: 'Интеллект', ЗД: 'Здоровье' }[title] ||
        // название для чтения с экрана — по-русски: «Палаш: Палаш» вместо «Broadsword: Broadsword» (в броске — как в записи)
        String(title)
          .split(': ')
          .map(x => (S && (G.ruName(S, 's', x) || G.ruName(S, 'e', x) || G.ruName(S, 'p', x))) || x)
          .join(': ')
    )} ${t2}">${t2}</button>`;
  };
  // желтые и красные значения (как в gmentor): на пределе Basic Set или снижено ранами, усталостью, нагрузкой — желтое;
  // за пределом или снижено сильно — красное; причина — в подсказке
  const lim = (k, html) => {
    if (blank || !G.limits) return html;
    const x = G.limits(D, calc())[k];
    return x ? `<span class="lim lim-${x.lv}" data-tip="${esc(x.why)}">${html}</span>` : html;
  };
  // последствия раны в чат (и всплывающим сообщением, если чата нет)
  const woundOut = lines => {
    if (!Array.isArray(lines) || !lines.length) return;
    if (G$.Chat) G$.Chat.add({ kind: 'sys', who: (C && C.name) || 'Персонаж', text: lines.join(String.fromCharCode(10)) });
    else toast(lines.join('. '));
  };
  // раны и усталость: пороги в потерянных очках, пройденные отмечены, текущий — выделен (Basic Set, с. 419, 426)
  const woundsHtml = c => {
    if (!G.thresholds) return '';
    const TH = G.thresholds(c),
      lostH = Number(D.hpLost) || 0,
      lostF = Number(D.fpLost) || 0,
      rows = (L, lost) => {
        const cur = L.reduce((i, r, j) => (lost >= r[0] ? j : i), -1);
        return L.map(([n, t], j) => `<tr class="${j === cur ? 'cur' : j < cur ? 'past' : ''}"><td>${n}</td><td>${esc(t)}</td></tr>`).join(
          ''
        );
      };
    return `<details class="g-wnd"${D.wndOpen === false ? '' : ' open'} data-gwnd="1"><summary>Раны и усталость<small class="muted"> · потеряно ЕЖ ${lostH}, ЕУ ${lostF}</small></summary><div class="g-wnd-t"><table class="g-sk"><tr><th>Потеряно ЕЖ</th><th>Что происходит</th></tr>${rows(
      TH.hp,
      lostH
    )}</table><table class="g-sk"><tr><th>Потеряно ЕУ</th><th>Что происходит</th></tr>${rows(TH.fp, lostF)}</table></div></details>`;
  };
  // скорострельность оружия: «3», «3×9» (дробь — по выстрелам), «1(2)»
  const rofOf = w => Number(String(w.rof || 1).match(/\d+/)) || 1;
  // виды передвижения (Basic Set, с. 18, 56): вплавь — Базовый ход / 5 (Амфибия — как по суше), в полете с «Полетом» — Базовая
  // скорость × 2 (без дробей), в воде с «Полетом» без крыльев — вдвое медленнее
  const moveModes = c => {
    const has = n => (D.traits || []).some(t => (t.en || t.name) === n || String(t.en || t.name).startsWith(n + ' ')),
      water = has('Amphibious') ? c.bm : Math.floor(c.bm / 5),
      fly = has('Flight') ? Math.floor(c.bs * 2) : null;
    return `<div><small>Вплавь</small><b>${G.lf(S, D, water)}</b></div>${fly != null ? `<div><small>В полете</small><b>${G.lf(S, D, fly)}</b></div>` : ''}`;
  };
  // свои ресурсы (как resource-tracker GURPS Game Aid): имя, значение, пределы, подписи порогов «0: пусто; 3: мало»,
  // полоса на токене; команда /tr Имя -2
  const resLabel = r => {
    const L = String(r.th || '')
      .split(';')
      .map(s => s.split(':'))
      .filter(x => x.length > 1 && x[0].trim() !== '' && !isNaN(Number(x[0])))
      .map(([n, t]) => [Number(n), t.trim()])
      .sort((a, b) => a[0] - b[0]);
    let lab = '';
    for (const [n, t] of L) if ((Number(r.v) || 0) <= n) return t;
    return lab;
  };
  const resHtml = () =>
    `<details class="g-res"${(D.res || []).length ? ' open' : ''}><summary>Ресурсы<small class="muted"> · свои счетчики: запас энергии, заряды, очки</small></summary>${(
      D.res || []
    )
      .map(
        (r, i) =>
          `<div class="g-res-r"><b>${esc(r.name)}</b><span class="stepper"><button type="button" data-gres="${i}|-1" aria-label="${esc(r.name)}: меньше">−</button><b>${Number(r.v) || 0}</b>${r.max != null && r.max !== '' ? `<small>/ ${esc(String(r.max))}</small>` : ''}<button type="button" data-gres="${i}|1" aria-label="${esc(r.name)}: больше">+</button></span>${resLabel(r) ? `<small class="muted">${esc(resLabel(r))}</small>` : ''}<label class="chk sm" data-tip="Полоса на токене"><input type="checkbox" data-gresbar="${i}"${r.bar ? ' checked' : ''}><span>на токене</span></label>${r.rsv ? '<small class="muted" data-tip="Размер — уровень черты «Запас сил»; чтобы изменить, поправь черту">от черты</small>' : `<button type="button" class="x" data-gresdel="${i}" data-tip="Убрать" aria-label="Убрать">×</button>`}</div>`
      )
      .join(
        ''
      )}<div class="row gap g-res-add"><button type="button" class="btn ghost sm" data-gresadd="1">${icon('plus')}Добавить ресурс</button></div></details>`;
  // направленное заклинание: эффект на столе при успешном броске (spell-fx.js)
  const spFx = s => {
    const AS = G$.AvSchools,
      fx = G$.SpellFx ? G$.SpellFx.spellFx(s, { school: AS ? AS.spellSchool(s, C) : '' }) : null;
    return fx && C && C.id ? { fx, cid: C.id } : null;
  };
  // полный текст для карточки записи: свои заметки (текст сеттинга, пояснения), примечание из библиотеки и краткое описание
  // текст статьи из книг пользователя — по нажатию на «Описание», не в подсказке
  const bkTip = (k, x) => BookView.tipAttr({ ref: x.reference, en: x.name, ru: G.ruName ? G.ruName(S, k, x) : '', spell: k === 'p' });
  const tipOf = x => [...new Set([x.local_notes, x.notes, x.text, G.descOf(S, x)].filter(Boolean).map(s => G.codesRu(s)))].join('\n\n');
  // краткий текст в строке черты (заметки сеттинга и свои): одно число знаков для всех строк, обрезка по границе слова
  // с «…»; полный текст — по кнопке «описание ▾» (замечание автора 14.12.2026). CSS-многоточие — только страховка на узком экране
  const SUM_MAX = 40;
  const cutSum = str => {
    const t = String(str || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (t.length <= SUM_MAX) return { t, cut: false };
    let c = t.slice(0, SUM_MAX);
    const sp = c.lastIndexOf(' ');
    if (sp > SUM_MAX * 0.6) c = c.slice(0, sp);
    return { t: c.replace(/[\s,.;:·—–-]+$/, '') + '…', cut: true };
  };
  const sumNorm = x =>
    String(x || '')
      .replace(/\s+/g, ' ')
      .trim();
  reg({ GurpsSheetCut: () => SUM_MAX });
  const line = (id, cls = '') => `<span class="ffl ${cls}" data-ff="t" data-fn="${id}" data-fv=""></span>`;
  function bind(sys, c, saveFn, rer, isBlank) {
    S = sys;
    C = c;
    D = c.data;
    SysUi.register('gurps4', { unitsData: isBlank ? null : D });
    save = saveFn || (() => {});
    rerender = rer || (() => {});
    blank = !!isBlank;
    Campaign.bind(sys, c, save, blank);
    // окно профессий (prof-win.js) работает с персонажем листа на любой вкладке листа, а не только в «Снаряжении»
    if (G$.Craft && !blank) G$.Craft.bind(sys, c, save, rerender);
  }
  const ED = () => !blank && Sheet.editing();
  // «Свои значения» производных (режим «Редактировать»): вносятся руками, на очки не влияют, помечаются; пусто — по правилам
  const OVR = [
    ['hp', 'ЕЖ'],
    ['fp', 'ЕУ'],
    ['will', 'Воля'],
    ['per', 'Восприятие'],
    ['bs', 'Базовая скорость'],
    ['bm', 'Базовый ход'],
  ];
  const ovNote = c =>
    (c.over || []).length
      ? `<p class="small muted g-ovn" data-tip="Эти значения внесены руками (режим «Редактировать» → «Свои значения производных»), на очки не влияют">✎ Вручную: ${c.over.map(k => (OVR.find(x => x[0] === k) || [k, k])[1]).join(', ')}</p>`
      : '';
  const ovBlock = c =>
    `<details class="g-ovr"${(c.over || []).length ? ' open' : ''}><summary>Свои значения производных${(c.over || []).length ? ` <small class="muted">· изменено вручную: ${c.over.length}</small>` : ''}</summary><div class="row gap wrap">${OVR.map(
      ([k, n]) =>
        `<label class="f${(c.over || []).includes(k) ? ' on' : ''}" data-tip="Свое значение вместо расчета: на очки не влияет. Оставь поле пустым, чтобы считать по правилам.">${n}<input type="number" step="${k === 'bs' ? '0.25' : '1'}" data-gov="${k}" value="${(D.over || {})[k] ?? ''}" placeholder="по правилам: ${String(c[k]).replace('.', ',')}"></label>`
    ).join('')}<button type="button" class="btn ghost sm" data-govreset="1">Сбросить все</button></div></details>`;
  // вид навыка по меткам библиотеки GCS (первое совпадение по порядку); универсальные («Наука!») — отдельно.
  // У навыка из шаблона класса АвПП и из файла gmentor своих меток нет (только «Класс: …») — метки берутся у записи библиотеки
  // с тем же английским названием (Broadsword → Combat, Melee Combat, Weapon)
  const SK_CATS = [
    ['Универсальные', s => /!\s*$/.test(s.name || '')],
    ['Ближний бой', t => /melee combat/i.test(t)],
    ['Стрелковое и метательное', t => /ranged combat/i.test(t)],
    // военное дело — раньше «Боевых» (Tactics, Strategy и др. несут и Combat), иначе группа почти пуста (аудит 4)
    ['Военное дело', t => /military/i.test(t)],
    ['Боевые', t => /combat|weapon|martial/i.test(t)],
    ['Магия и оккультное', t => /magic|occult|esoteric|alchemy/i.test(t)],
    ['Медицина', t => /medical/i.test(t)],
    ['Атлетика', t => /athletic/i.test(t)],
    ['Социальные', t => /social(?! sciences)|business|police/i.test(t)],
    ['Улица и тайное', t => /criminal|street|spy/i.test(t)],
    ['Транспорт', t => /vehicle/i.test(t)],
    ['Ремесло и техника', t => /repair|maint|craft|design|invention|engineer|professional|профессия/i.test(t)],
    ['Искусство', t => /arts|entertainment/i.test(t)],
    ['Природа и выживание', t => /outdoor|exploration|animal|plant/i.test(t)],
    ['Знания', t => /knowledge|science|scholarly|humanities|technical/i.test(t)],
    ['Бытовые', t => /everyman/i.test(t)],
  ];
  // английское название записи без уточнения в скобках: «Theology (Light)» → Theology
  const skKey = v =>
    String(v || '')
      .replace(/\s*\(.*\)\s*$/, '')
      .trim()
      .toLowerCase();
  const skLibTags = new WeakMap();
  const libTagsOf = s => {
    const lib = (S && S.lib && S.lib.skills) || [];
    let M = skLibTags.get(lib);
    if (!M) {
      M = new Map();
      for (const x of lib) for (const k of [x.name, x.en]) if (k && (x.tags || []).length && !M.has(skKey(k))) M.set(skKey(k), x.tags);
      skLibTags.set(lib, M);
    }
    return M.get(skKey(s.en)) || M.get(skKey(s.name)) || M.get(skKey(s.ru)) || [];
  };
  // метание (Throwing, «Метание …») — стрелковое, хотя у навыка оружия сеттинга метки только Combat и Weapon
  const catOf = (s, T) => {
    const t = T.join(' | ');
    if (/throwing|метани/i.test((s.en || '') + ' ' + (s.name || '')) && /combat|weapon/i.test(t)) return 'Стрелковое и метательное';
    for (const [n, f] of SK_CATS) if (n === 'Универсальные' ? f(s) : f(t)) return n;
    return 'Прочее';
  };
  const skCat = s => {
    const own = (s.tags || []).filter(x => !/^(Раса|Класс): /.test(x)),
      c = catOf(s, own);
    // «Боевые» по своим меткам уточняется по библиотеке: ближний бой или стрелковое
    return c === 'Прочее' || c === 'Боевые' ? catOf(s, [...own, ...libTagsOf(s)]) : c;
  };
  // вид инвентаря (хранится у персонажа): вкладка, размер надписей s|m|l, число столбцов 1–3
  // убрать предмет: обвесы уходят с ним, содержимое контейнера перекладывается туда, где лежал контейнер
  const dropItem = x => {
    const L = D.equip;
    Inv.atts(L, x).forEach(a => L.splice(L.indexOf(a), 1));
    Inv.kids(L, x).forEach(k => (k.inside = x.inside || ''));
    L.splice(L.indexOf(x), 1);
  };
  const invView = () => {
    const v = (D.invView = D.invView || {});
    if (!['s', 'm', 'l'].includes(v.fs)) v.fs = 'm';
    v.cols = Math.min(3, Math.max(1, Number(v.cols) || 1));
    if (v.tab && !v.tab.startsWith('auto:') && !(D.invTabs || []).includes(v.tab)) v.tab = '';
    // прежнее имя автовкладки (до 0.047a)
    if (v.tab === 'auto:Зелья') v.tab = 'auto:Зелья и эликсиры';
    v.tab = v.tab || '';
    if (!Array.isArray(v.closed)) v.closed = [];
    return v;
  };
  // категории инвентаря собираются сами по свойствам предмета (вкладки «Оружие», «Броня»…)
  const invCatOf = e => {
    const t = (e.tags || []).join(' ') + ' ' + (e.grp || ''),
      n = (e.name || '') + ' ' + (e.ru || ''),
      W = (e.weapons || []).length,
      out = [];
    if (W) out.push('Оружие');
    if ((e.dr || []).length || /armor|shield|helmet|headgear|gloves|footwear|доспех|щит|брон|шлем|перчат|обувь/i.test(t)) out.push('Броня');
    if (!W && /ammunition|ammo|боеприпас|патрон|стрела|болт/i.test(t + ' ' + n)) out.push('Боеприпасы');
    if (e.att || /модификатор оружия|weapon modifier/i.test(t)) out.push('Обвесы');
    if (/money|деньги|монет|coin/i.test(t + ' ' + n)) out.push('Деньги');
    // «med» только целым словом-началом (medical, medicine): не Medium Shield и не Medieval Coins (аудит 4)
    if (/\bmedic|медицин|мед обор|аптечк|first aid|перевяз|bandage/i.test(t + ' ' + n)) out.push('Медицина');
    if (!W && /\b(potion|elixir|ointment|powder|pastille)\b|зель|эликсир|мазь|порош|снадоб/i.test(t + ' ' + n))
      out.push('Зелья и эликсиры');
    // без вида — «Прочее», чтобы ни одна вещь не пропадала из вкладок
    if (!out.length) out.push('Прочее');
    return out;
  };
  const invCats = L => {
    const m = new Map();
    L.forEach(e => invCatOf(e).forEach(k => m.set(k, (m.get(k) || 0) + 1)));
    return ['Оружие', 'Броня', 'Боеприпасы', 'Обвесы', 'Медицина', 'Зелья и эликсиры', 'Деньги', 'Прочее']
      .filter(k => m.has(k))
      .map(k => [k, m.get(k)]);
  };
  // навык-универсал («Наука!», «Оружие!»): какие навыки он заполняет — по ним засчитываются требования других записей
  const isWild = s => /!\s*$/.test(String(s.name || ''));
  function wildHtml(s) {
    if (!isWild(s)) return '';
    const L = (s.covers || []).filter(Boolean);
    return HTM`<div class="g-wild small muted">заполняет: ${L.length ? esc(L.join(', ')) : 'не указано'}${
      blank
        ? ''
        : ` <button type="button" class="btn ghost sm" data-gcov="${D.skills.indexOf(s)}" data-tip="Какие навыки покрывает: засчитываются в требованиях и не ниже уровня универсала">Указать</button>`
    }</div>`;
  }
  // очки как в GURPS Game Aid: стартовые, заработанные, осталось и на что потрачено (раса — своей строкой);
  // «+ очки» записывает выдачу в журнал (d.ptsLog), он уходит в .gcs как points_record
  // СП по частям тела плитками: итог, отличия по видам урона, в подсказке — что и сколько дает (надетое, черты, череп)
  function drTiles() {
    if (blank) return '';
    const L = D.equip || [],
      worn = L.filter(x => G.eqx(x).dr && !x.disabled && !x.destroyed && Inv.carried(L, x, 'equipped') && Inv.worn(L, x)),
      ruE = x => G.ruName(S, 'e', x) || x.name,
      TY = ['cr', 'cut', 'imp', 'pi', 'burn'].map(k => [k, G.DMG_RU[k][0]]),
      TN = Object.fromEntries(Object.entries(G.DMG_RU).map(([k, v]) => [k, v[2]]));
    // плитки — по частям тела куклы брони (DOLL_ZONES): крупно — главная часть, мелко — входящие в нее, если СП другое
    // пары вместе или по сторонам, ЖВО своей плиткой — общая раскладка (gurps-limbs.js drTiles), как в виде «Инвентарь»
    const SUB = { face: 'лицо', eye: 'глаза' },
      drOf = g => G.drGcs(D, g, '') + (g === 'skull' ? 2 : 0);
    const tiles = Limbs.drTiles(D, DOLL_ZONES, drOf)
      .map(T => {
        const gl = T.k,
          P = T.P,
          n = T.n,
          zs = Limbs.zoneState(D, T.zone, T.side),
          sk = gl === 'skull' ? 2 : 0,
          v = G.drGcs(D, gl, '') + sk,
          grp = {};
        TY.forEach(([t, nm]) => {
          const x = G.drGcs(D, gl, t) + sk;
          if (x !== v) grp[x] = [...(grp[x] || []), nm];
        });
        const alt = Object.entries(grp)
            .map(([x, L2]) => `${L2.join(', ')} ${x}`)
            .join('; '),
          // источники СП этой части тела: предмет или черта, сколько и против каких видов урона (null — против любого)
          typesOf = sp => {
            if (!sp) return null;
            const t = String(sp).toLowerCase();
            if (/burning|corrosion/.test(t)) return ['burn', 'cor'];
            if (/crushing/.test(t)) return ['cr'];
            return t.match(/burn|cor|cr|cut|imp|pi|tox|fat/g) || null;
          },
          src = [
            ...worn.flatMap(x =>
              G.eqx(x)
                .dr.filter(z => G.locAny(z.loc, gl))
                .map(z => ({ name: ruE(x) + G.locSideTxt(z.loc, gl), n: Number(z.n) || 0, ty: typesOf(z.spec) }))
            ),
            ...(D.traits || []).flatMap(t =>
              (t.features || [])
                .filter(f => f.type === 'dr_bonus' && (G.locAny(f.locations, gl) || (f.locations || []).includes('all')))
                .map(f => ({
                  name: G.ruName(S, 't', t) || t.name,
                  n: (Number(f.amount) || 0) * (f.per_level ? G.lv(t) : 1),
                  ty: typesOf(f.specialization),
                }))
            ),
            ...(sk ? [{ name: 'Череп сам (Basic Set, таблица частей тела)', n: 2, ty: null }] : []),
          ],
          srcTxt = x => `${x.name} ${x.n}${x.ty ? ' (только ' + x.ty.map(t => TN[t] || t).join(', ') + ')' : ''}`,
          // по каждому виду урона: итог из движка и слагаемые, что против него действует
          perType = TY.map(([t]) => {
            const tot = G.drGcs(D, gl, t) + sk,
              parts = src.filter(x => !x.ty || x.ty.includes(t));
            return `против ${TN[t] || t}: ${tot}${parts.length ? ' = ' + parts.map(x => x.name + ' ' + x.n).join(' + ') : ''}`;
          }),
          tip = [
            `${n}: СП ${v} против любого урона`,
            ...(src.length ? src.map(x => '• ' + srcTxt(x)) : ['ничего не надето']),
            ...(alt ? ['', ...perType] : []),
          ].join('\n');
        // крупно — итоговое СП (против любого урона), ниже — каждый вид урона отдельно, если где-то отличается
        const byT = TY.map(([t, nm]) => [nm, G.drGcs(D, gl, t) + sk]),
          // лицо и глаза — против брони черепа без его собственных +2 (иначе «лицо 0, глаза 0» у всех без шлема)
          sub = [
            // состояние конечности (выбита, искалечена, нет)
            zs.st ? Limbs.stName(zs.st) : '',
            ...P.slice(1)
              .map(g => [SUB[g] || g, drOf(g)])
              .filter(([, x]) => x !== v - sk)
              .map(([nm, x]) => nm + ' ' + x),
          ]
            .filter(Boolean)
            .join(', ');
        return HTM`<div class="g-drt-i${v || alt || sub ? ' on' : ''}" data-tip="${esc(sub ? tip + '\n' + sub : tip)}" tabindex="0"><small>${n}</small><b>${v}</b>${sub ? `<i>${esc(sub)}</i>` : ''}${
          alt
            ? `<span class="g-drt-ty">${byT.map(([nm, x]) => `<span${x !== v ? ' class="up"' : ''}>${nm} <b>${x}</b></span>`).join('')}</span>`
            : ''
        }</div>`;
      })
      .join('');
    // пояснение ряда — словами для чтеца (подсказка на самом ряду открывала бы описание по щелчку в промежуток между плитками)
    return HTM`<div class="g-drt" role="group" aria-label="СП по частям тела" aria-description="При атаке на столе СП берется по выбранной части тела и виду урона">${tiles}</div>`;
  }
  // этап персонажа: в игре нехватка очков — тихая кнопка «добавить в «Заработано»», не окно
  const phaseNow = () => (blank ? 'play' : G.phaseOf(D, C));
  const needPts = P =>
    !blank && !ED() && phaseNow() === 'play' && P.left < 0
      ? ` <button type="button" class="btn sm g-need" data-gneed="${-P.left}" data-tip="Прокачка тратит заработанные очки: добавить недостающие в журнал выдач">Не хватает ${-P.left}: добавить в «Заработано»</button>`
      : '';
  // строки раскладки очков — одни для блока «Очки» (печать, правка) и для полосы очков в шапке листа.
  // Черты расового шаблона — своей строкой: его недостатки снижают цену шаблона, а не идут в недостатки персонажа (B11)
  const ptsRows = p => {
    const V = p.view;
    return [
      ['Атрибуты', p.attrs],
      ...(V.race || (D.traits || []).some(t => t.tpl === 'race')
        ? [[`Раса${D.raceName ? ': ' + esc(D.raceName) : ''} (шаблон)`, V.race]]
        : []),
      ['Преимущества и перки', V.adv],
      ['Недостатки', V.dis],
      ['Причуды', V.quirk],
      ['Навыки и техники', p.skills + p.tech],
      ['Заклинания', p.spells],
    ];
  };
  // Полоса очков в шапке листа — на всех вкладках (решение автора 12.12.2026: покупать навыки и заклинания,
  // не уходя на «Основу»). Вид: 'bar' — итоги, 'full' — итоги и раскладка, 'min' — один значок. Вид помнится.
  const PTS_KEY = 'vtt:ptsBar';
  const ptsMode = () => {
    try {
      const m = localStorage.getItem(PTS_KEY);
      if (['bar', 'full', 'min'].includes(m)) return m;
      // узкий экран (телефон): пока пользователь сам не выбрал вид — значок «Очки: N свободно», лист виден сразу под шапкой
      return typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches ? 'min' : 'bar';
    } catch (e) {
      return 'bar';
    }
  };
  const ptsSet = m => {
    try {
      localStorage.setItem(PTS_KEY, m);
    } catch (e) {
      /* сбой не мешает работе: вид останется до перерисовки */
    }
  };
  function ptsBar(m) {
    const p = calc().pts,
      bad = p.left < 0 ? ' bad' : '',
      n = (k, v, cls = '') => `<span class="sh-pts-n${cls}"><small>${k}</small> <b>${v}</b></span>`;
    if (m === 'min') return `<button type="button" class="sh-ptsmin${bad}" data-ptsv="bar">Очки: <b>${p.left}</b> свободно</button>`;
    const full = m === 'full';
    return HTM`<div class="sh-pts" role="group" aria-label="Очки персонажа"><button type="button" class="sh-pts-sum" data-ptsv="${full ? 'bar' : 'full'}" aria-expanded="${full}" data-tip="${
      full ? 'Скрыть раскладку по разделам (Esc)' : 'Показать, на что потрачены очки'
    }"><span class="sh-pts-ar" aria-hidden="true">▸</span><span class="sh-pts-t">Очки</span>${n('Потрачено', p.spent)}${n('Не потрачено', p.left, ' sh-pts-left' + bad)}${n(
      'Стартовых',
      p.start
    )}${n('Заработано', p.earned)}</button>${needPts(p).replace('class="btn sm g-need"', 'class="btn sm g-need" data-fw="1"')}<button type="button" class="btn ghost sm" data-fw="1" data-gpts="1">+ очки</button>\
      <button type="button" class="sh-pts-x" data-ptsv="min" data-tip="Свернуть полосу очков в значок" aria-label="Свернуть полосу очков">×</button></div>${
        full
          ? `<div class="sh-pts-d">${ptsRows(p)
              .map(([k, v]) => `<span><small>${k}</small> <b>${v}</b></span>`)
              .join('')}</div>`
          : ''
      }`;
  }
  // полоса очков в шапку листа (app.js после Quick.head); в режиме «Редактировать» шапки нет — там блок «Очки» на месте
  let ptsDraw = null;
  function ptsHead(el) {
    if (blank || ED() || !D) return;
    const w0 = document.createElement('div'),
      // полоса на экране: после сверки шапки (ui-morph.js, Morph.adopt) на экране остается прежняя полоса, а не эта новая
      live = () => (w0.isConnected ? w0 : document.querySelector('.shead .sh-ptsw') || w0),
      draw = (focus, w = live()) => {
        const m = ptsMode();
        w.className = 'sh-ptsw sh-pts-' + m;
        Morph.html(w, ptsBar(m));
        if (focus) {
          const f = w.querySelector('[data-ptsv]');
          // без прокрутки: после Esc лист не прыгает к шапке
          if (f) f.focus({ preventScroll: true });
        }
      };
    // первая отрисовка — в новую полосу (ее содержимое сверка шапки перенесет в прежнюю)
    draw(false, w0);
    ptsDraw = draw;
    w0.addEventListener('click', e => {
      const b = e.target.closest('[data-ptsv]');
      if (!b) return;
      e.stopPropagation();
      ptsSet(b.dataset.ptsv);
      draw(true);
    });
    el.classList.add('sh-haspts');
    el.append(w0);
  }
  // Esc сворачивает раскладку очков — только если ни одно окно Esc не взяло и фокус не в поле листа (там Esc — отмена ввода)
  escLayer(
    () => !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') && document.querySelector('.sh-ptsw.sh-pts-full'),
    () => {
      ptsSet('bar');
      if (ptsDraw) ptsDraw(true);
    },
    { low: true }
  );
  // полоса очков вместо блока «Очки» и строки очков под именем: на экране листа (не в печати и не в правке)
  let onScreen = false;
  const ptsInHead = () => onScreen && !blank && !ED();
  function ptsFacts() {
    if (blank) return '<div class="fact"><b>Очки</b>—</div>';
    const P = calc().pts,
      V = P.view,
      part = (n, v) => `<span>${n}: <b>${v}</b></span>`;
    return HTM`<div class="fact g-pts"><b>Очки</b><span class="g-pts-m">Стартовых: <b>${P.start}</b> · Заработано: <b>${P.earned}</b> ·       Осталось: <b class="${P.left < 0 ? 'bad' : ''}">${P.left}</b>${needPts(P)}${
      ED() ? '' : ` <button type="button" class="btn ghost sm" data-gpts="1">+ очки</button>`
    }</span><small class="g-pts-d">${[
      part('Атрибуты', V.attrs),
      part('Преимущества', V.adv),
      part('Недостатки', V.dis),
      part('Причуды', V.quirk),
      part('Навыки', V.skills),
      part('Заклинания', V.spells),
      ...(V.race || (D.traits || []).some(t => t.tpl === 'race')
        ? [part('Раса' + (D.raceName ? ' (' + esc(D.raceName) + ')' : ''), V.race)]
        : []),
    ].join(' ')}</small></div>`;
  }
  const ctx = () => ({ sys: S, c: C, blank, vals: () => G.values(S, C) });
  // блок есть в макете листа персонажа
  const hasBlk = id => !blank && JSON.stringify(tplNow || (C.tpl || {}).screen || '').includes('gurps.' + id);
  // в макете листа есть и «Атрибуты», и «Вторичные» — они показываются одним блоком
  const joined = () => {
    // на бумаге (холст) у каждого блока свое место: «Атрибуты» печатаются в своем, «Вторичные» — в своем
    if (blank || (tplNow && tplNow.mode === 'canvas')) return false;
    const j = JSON.stringify(tplNow || (C.tpl || {}).screen || '');
    return j.includes('gurps.attrs') && j.includes('gurps.derived');
  };
  // персонаж на этапе «Создание» без мастера: на листе напоминание, что действуют стартовые лимиты
  const phaseBar = () =>
    !blank && !ED() && !C.wiz && phaseNow() === 'create'
      ? `<div class="g-phasebar" role="note"><span><b>Персонаж создается.</b> Действуют стартовые лимиты: прокачка выше предела и новые недостатки проверяются по правилам старта.</span> <button type="button" class="btn sm" data-act="phase">Начать игру</button></div>`
      : '';
  // строк в пустом бланке — свойство блока rows (как у «Атак» и «Предметов»), иначе по умолчанию
  const rowsOf = (it, n) => Math.max(1, Math.min(60, Number(((it && it.p) || {}).rows) || n));
  // Лист GURPS и АвПП, блоки «Навыки» и «Техники»: группы навыков по видам, уровни, техники от навыка — в sheet-gurps-skills.js
  const $GSkills = {
    get C() {
      return C;
    },
    get D() {
      return D;
    },
    get ED() {
      return ED;
    },
    get G() {
      return G;
    },
    get R() {
      return R;
    },
    get S() {
      return S;
    },
    get SK_CATS() {
      return SK_CATS;
    },
    get bkTip() {
      return bkTip;
    },
    get blank() {
      return blank;
    },
    get calc() {
      return calc;
    },
    get line() {
      return line;
    },
    get rowsOf() {
      return rowsOf;
    },
    get skCat() {
      return skCat;
    },
    get skFold() {
      return skFold;
    },
    get spFx() {
      return spFx;
    },
    get tipOf() {
      return tipOf;
    },
    get wildHtml() {
      return wildHtml;
    },
  };
  const { blkSkills, blkTechniques } = makeGSkills($GSkills);
  // Лист GURPS и АвПП, блок «Заклинания»: списки, школы, ресурсы, сотворение — в sheet-gurps-magic.js
  const $GMagic = {
    get C() {
      return C;
    },
    get D() {
      return D;
    },
    get ED() {
      return ED;
    },
    get G() {
      return G;
    },
    get R() {
      return R;
    },
    get S() {
      return S;
    },
    get bkTip() {
      return bkTip;
    },
    get blank() {
      return blank;
    },
    get calc() {
      return calc;
    },
    get line() {
      return line;
    },
    get rowsOf() {
      return rowsOf;
    },
    get tipOf() {
      return tipOf;
    },
  };
  const { blkSpells } = makeGMagic($GMagic);
  // Лист GURPS и АвПП, блок «Защита»: защиты, СП по частям тела, кукла брони — в sheet-gurps-defense.js
  const $GDefense = {
    get C() {
      return C;
    },
    get D() {
      return D;
    },
    get DOLL_ZONES() {
      return DOLL_ZONES;
    },
    get ED() {
      return ED;
    },
    get G() {
      return G;
    },
    get R() {
      return R;
    },
    get S() {
      return S;
    },
    get ammoBox() {
      return ammoBox;
    },
    get ammoRow() {
      return ammoRow;
    },
    get blank() {
      return blank;
    },
    get calc() {
      return calc;
    },
    get drTiles() {
      return drTiles;
    },
    get line() {
      return line;
    },
    get rofOf() {
      return rofOf;
    },
  };
  const { blkDefense } = makeGDefense($GDefense);
  // Лист GURPS и АвПП, блок «Снаряжение»: вкладки и автовкладки, контейнеры, деньги, вес, оружие и патроны — в sheet-gurps-equip.js
  const $GEquip = {
    get C() {
      return C;
    },
    get D() {
      return D;
    },
    get DOLL_KEY() {
      return DOLL_KEY;
    },
    get DOLL_PTS() {
      return DOLL_PTS;
    },
    get DOLL_ZONES() {
      return DOLL_ZONES;
    },
    get ED() {
      return ED;
    },
    get G() {
      return G;
    },
    get S() {
      return S;
    },
    get blank() {
      return blank;
    },
    get calc() {
      return calc;
    },
    get invCatOf() {
      return invCatOf;
    },
    get invCats() {
      return invCats;
    },
    get invView() {
      return invView;
    },
    get line() {
      return line;
    },
    get R() {
      return R;
    },
    get rerender() {
      return rerender;
    },
    get rowsOf() {
      return rowsOf;
    },
    get save() {
      return save;
    },
  };
  const { blkEquip } = makeGEquip($GEquip);
  // вид листа «Инвентарь» (как в «Ведьмаке 3»): сетка вещей, манекен со слотами, подсказка — в sheet-gurps-inv.js
  const WInv = makeGInv($GEquip);
  const B = {
    hero: () =>
      HTM`${phaseBar()}<section class="blk hero"><div class="portrait"${blank ? '' : ' data-act="portrait"'}>${
        blank ? '<span>Портрет</span>' : portraitHtml(C)
      }</div>\
        <div>${
          blank
            ? `<div class="w-name-blank"><small>Имя</small>${line('name', 'big')}</div>`
            : ED()
              ? `<input class="ed-name" data-gen="name" value="${esc(C.name || '')}" placeholder="Имя">`
              : // на экране имя уже в шапке листа над вкладками — здесь оно только для чтения с экрана (в печати и правке видно)
                `<h1 class="w-h1${ptsInHead() ? ' sr-only' : ''}">${G.avClassIco ? G.avClassIco(C, 'ico av-cls av-cls-h') : ''}${esc(C.name || 'Без имени')}</h1>`
        }
      \
        <div class="facts">${
          blank
            ? ['Игрок', 'Рост', 'Вес', 'Возраст', 'ТУ', 'Очки'].map(k => `<div class="fact"><b>${k}</b>${line('f_' + k)}</div>`).join('')
            : [
                ...(ED()
                  ? (C.facts || [])
                      .map(
                        (f, i) =>
                          HTM`<div class="fact"><input data-gfk="${i}" value="${esc(f.k)}" placeholder="Поле"><input data-gfv="${i}" value="${esc(f.v)}" placeholder="Значение">\
                            <button type="button" class="x" data-gfdel="${i}" data-tip="Убрать поле" aria-label="Убрать поле">×</button></div>`
                      )
                      .concat('<button type="button" class="btn ghost sm" data-gfadd="1">+ поле</button>')
                  : (C.facts || [])
                      .filter(f => f.v)
                      .map(f => {
                        // рост и вес — в единицах листа; в записи остается как было (видно в подсказке)
                        const v = G.factF(S, D, f.k, f.v);
                        return `<div class="fact"${v !== String(f.v) ? ` data-tip="${esc('В записи: ' + f.v)}"` : ''}><b>${esc(f.k)}</b>${esc(v)}</div>`;
                      })),
                `<div class="fact" data-tip="Технологический уровень (TL)"><b>ТУ</b>${D.tl ?? '—'}</div>`,
                // очки под именем — только если в макете нет блока «Очки» (там те же числа и кнопка «+ очки»)
                hasBlk('points') || ptsInHead() ? '' : ptsFacts(),
              ].join('')
        }\
        </div>\
        </div></section>`,
    // inner === true — внутри блока «Атрибуты и вторичные»; из макета приходит запись блока (объект), а не «внутри»: раньше
    // она считалась «внутри», и отдельный блок «Атрибуты» печатался рядом с «Атрибутами и вторичными» дважды и без заголовка
    attrs: arg => {
      const inner = arg === true;
      const c = blank ? {} : calc();
      if (!inner && joined()) return '';
      return HTM`${inner ? '' : '<section class="blk"><h3>Атрибуты</h3>'}<div class="g-attrs">${[
        ['st', 'СЛ'],
        ['dx', 'ЛВ'],
        ['iq', 'ИН'],
        ['ht', 'ЗД'],
      ]
        .map(
          ([k, n]) =>
            HTM`<div class="g-at"><small>${n}</small>${
              blank
                ? line('a_' + k, 'num')
                : ED()
                  ? HTM`<span class="stepper"><button type="button" data-gea="${k}|-1">−</button><b>${c[k]}</b><button type="button" data-gea="${k}|1">+</button>\
                    </span>`
                  : lim(k, R(n, k === 'st' ? c.stE : c[k], 'attr', k))
            }\
              </div>`
        )
        .join('')}\
        </div>\
        ${inner ? '' : '</section>'}`;
    },
    derived: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Вторичные</h3><div class="g-der">${[
          'ЕЖ',
          'Воля',
          'Восприятие',
          'ЕУ',
          'Базовая скорость',
          'Базовый ход',
          'Базовый груз',
          'Укол',
          'Замах',
        ]
          .map(k => `<div><small>${k}</small>${line('d_' + k, 'num')}</div>`)
          .join('')}</div>\
          <div class="row gap"><span>ЕЖ сейчас</span>${line('hp_now', 'num')}<span>ЕУ сейчас</span>${line('fp_now', 'num')}</div>\
          </section>`;
      const c = calc();
      const track = (k, n, max) => {
        const lost = Number(D[k]) || 0;
        return HTM`<div class="g-trk"><small>${n}</small><span class="stepper"><button type="button" data-glost="${k}|1" aria-label="${n}: меньше">−</button>\
          ${lim(k === 'hpLost' ? 'hpNow' : 'fpNow', `<b class="${max - lost <= 0 ? 'bad' : ''}" data-ff="t" data-fn="${k}_now" data-fv="${max - lost}">${max - lost}</b>`)}\
          <small>/ ${lim(k === 'hpLost' ? 'hp' : 'fp', String(max))}</small><button type="button" data-glost="${k}|-1" aria-label="${n}: больше">+</button></span></div>`;
      };
      // запасы сил (мана, Ярость…) — отдельные счетчики рядом с ЕЖ и ЕУ, с шагом ± и своим цветом; в ЕУ не входят
      const resTracks = () =>
        (D.res || [])
          .map((r, i) =>
            r.rsv
              ? `<div class="g-trk g-trk-res" style="--rc:${G.resColor ? G.resColor(r.name) : '#7aa7ff'}"><small>${esc(r.name)}</small><span class="stepper"><button type="button" data-gres="${i}|-1" aria-label="${esc(r.name)}: меньше">−</button><b>${Number(r.v) || 0}</b><small>/ ${esc(String(r.max))}</small><button type="button" data-gres="${i}|1" aria-label="${esc(r.name)}: больше">+</button></span></div>`
              : ''
          )
          .join('');
      const J = joined();
      return HTM`<section class="blk${J ? ' g-ad' : ''}"><h3>${J ? 'Атрибуты и вторичные' : 'Вторичные'}</h3>${J ? B.attrs(true) : ''}<div class="g-trks">${track('hpLost', 'ЕЖ', c.hp)}${track('fpLost', 'ЕУ', c.fp)}${resTracks()}</div>
        <div class="row \
        gap">\
        <button type="button" class="btn ghost sm" data-ginj="1" data-tip="Посчитать травму: урон, СП, тип урона, часть тела">Получить урон…</button>\
        <button type="button" class="btn ghost sm" data-gfright="1" data-tip="Проверка страха: Воля с поправками, провал — по таблице (B360)">Проверка страха…</button>\
        </div>${woundsHtml(c)}${resHtml()}
        <h4>Состояния</h4>${G$.Conds.chips('gurps4', D)}${[
          ['stun', 'ЗД', c.ht, 'Оглушение'],
          ['mstun', 'ИН', c.iq, 'Ошеломление'],
        ]
          .filter(x => G$.Conds.has(D, x[0]))
          .map(
            ([id, a, v, n]) =>
              HTM`<button type="button" class="btn ghost sm" data-gend="${id}|${v}|${n}" data-tip="Бросок в конце хода: успех снимает состояние">${n}: бросок ${a} (${v}), \
                чтобы прийти в себя</button>`
          )
          .join('')}\
        
        \
        <div class="g-der">\
        <div><small>Воля</small>${lim('will', R('Воля', c.will))}</div><div><small>Восприятие</small>${lim('per', R('Восприятие', c.per))}</div>\
        <div><small>Базовая скорость</small>${lim('bs', `<b>${String(c.bs).replace('.', ',')}</b>`)}</div><div><small>Базовый ход</small>${lim('bm', `<b>${G.lf(S, D, c.bm)}</b>`)}</div>\
        <div><small>Ход сейчас</small>${lim('move', `<b>${G.lf(S, D, c.move)}</b>`)}</div>${moveModes(c)}<div><small>Уклонение</small>${lim('dodge', `<b>${c.dodge}</b>`)}</div><div>\
        <small>Базовый груз</small><b>${G.wf(S, D, c.bl)}</b></div><div><small>Урон</small><b>укол <button type="button" class="roll" data-gdmg="${esc(c.thr)}" data-gdt="Укол">${c.thr}</button> · замах \
        <button type="button" class="roll" data-gdmg="${esc(c.sw)}" data-gdt="Замах">${c.sw}</button></b></div>\
        </div>${reactLine()}${ED() ? ovBlock(c) : ovNote(c)}</section>`;
    },
    points: () => {
      if (blank)
        return `<section class="blk"><h3>Очки</h3>${[
          'Атрибуты',
          'Преимущества',
          'Недостатки',
          'Причуды',
          'Навыки',
          'Заклинания',
          'Всего',
          'Не потрачено',
        ]
          .map(k => `<div class="row between"><span>${k}</span>${line('p_' + k, 'num')}</div>`)
          .join('')}</section>`;
      // на экране листа очки — в полосе шапки (на всех вкладках); пустой блок сетка не рисует
      if (ptsInHead()) return '';
      const p = calc().pts;
      return HTM`<section class="blk"><h3>Очки</h3><table class="g-pts">${[...ptsRows(p), ['Потрачено', p.spent], ['Не потрачено', p.left]]
        .map(([k, v]) => `<tr><td>${k}</td><td class="${v < 0 && k === 'Не потрачено' ? 'bad' : ''}">${v}</td></tr>`)
        .join('')}\
        </table>\
        <div class="g-pts-x">Стартовых: <b>${p.start}</b> · Заработано: <b>${p.earned}</b>${needPts(p)}${
          ED() ? '' : ` <button type="button" class="btn ghost sm" data-gpts="1">+ очки</button>`
        }</div>\
        </section>`;
    },
    adv: () => traitBlock('Преимущества и перки', t => ['adv', 'perk'].includes(G.kind(t))),
    dis: () => traitBlock('Недостатки и причуды', t => ['dis', 'quirk'].includes(G.kind(t))) + (blank ? '' : cmods()),
    cmods: () =>
      cmods() ||
      '<section class="blk"><h3>Условные модификаторы</h3><p class="muted">У черт персонажа нет условных модификаторов.</p></section>',
    skills: blkSkills,
    techniques: blkTechniques,
    spells: blkSpells,
    defense: blkDefense,
    enc: () => {
      const names = ['Нет', 'Легкая', 'Средняя', 'Тяжелая', 'Сверхтяжелая'];
      if (blank)
        return HTM`<section class="blk"><h3>Нагрузка</h3><table class="g-sk"><tr><th>Уровень</th><th>Вес</th><th>Ход</th><th>Уклон.</th>\
          </tr>${names
            .map(
              (n, i) =>
                HTM`<tr><td>${n}</td><td>${line('encw_' + i, 'num')}</td><td>${line('encm_' + i, 'num')}</td><td>${line('encd_' + i, 'num')}</td>\
                  </tr>`
            )
            .join('')}\
          </table>\
          </section>`;
      const c = calc();
      return HTM`<section class="blk"><h3>Нагрузка</h3><p>Несет ${G.wf(S, D, c.wt)} · базовый груз ${G.wf(S, D, c.bl)}</p>\
        <table class="g-sk"><tr><th>Уровень</th><th>До веса, ${G.wName(S, D)}</th><th>Ход, ${G.lName(S, D)}</th><th>Уклон.</th></tr>${names
          .map(
            (n, i) =>
              HTM`<tr class="${i === c.enc ? 'cur' : ''}"><td>${n}</td><td>${Math.round(G.wVal(S, D, c.bl * [1, 2, 3, 6, 10][i]) * 10) / 10}</td>\
                <td>${Math.max(1, Math.floor(c.bm * [1, 0.8, 0.6, 0.4, 0.2][i])) * (G.unitsOf(S, D).l === 'ft' ? 3 : 1)}</td><td>${Math.floor(c.bs) + 3 + (Number(c.B.attr.dodge) || 0) - i}</td>\
                </tr>`
          )
          .join('')}\
        </table>\
        </section>`;
    },
    equip: blkEquip,
    texts: () =>
      blank
        ? ''
        : (C.texts || [])
            .map(
              t =>
                HTM`<details class="blk story"><summary>${esc(t.title)}</summary><div class="story-body">${
                  t.html || '<p class="muted">Здесь появится текст из вкладки «Backstory».</p>'
                }</div>\
                  </details>`
            )
            .join(''),
  };
  // Внешность (Basic Set, с. 21): включенный уровень задает поправку к реакции. [для всех, наибольшая]: Красивый +4 у тех, кого привлекает ваш пол, +2 у остальных;
  // «Андрогинный», «Внушительный» и «Универсальный» дают одну плоскую поправку (+3, +4, +5)
  const APPEAR = [
    [/^Horrific/, [-6, -6]],
    [/^Monstrous/, [-5, -5]],
    [/^Hideous/, [-4, -4]],
    [/^Ugly/, [-2, -2]],
    [/^Unattractive/, [-1, -1]],
    [/^Attractive/, [1, 1]],
    [/^(Very Handsome|Very Beautiful)/, [2, 6], 4],
    [/^(Handsome|Beautiful)/, [2, 4], 3],
    [/^Transcendent/, [2, 8], 5],
  ];
  // Лист GURPS: реакции, модификаторы броска, блоки черт — в sheet-gurps-traits.js
  const $GTraits = {
    get APPEAR() {
      return APPEAR;
    },
    get B() {
      return B;
    },
    get D() {
      return D;
    },
    get ED() {
      return ED;
    },
    get G() {
      return G;
    },
    get R() {
      return R;
    },
    get S() {
      return S;
    },
    get bkTip() {
      return bkTip;
    },
    get blank() {
      return blank;
    },
    get cutSum() {
      return cutSum;
    },
    get line() {
      return line;
    },
    get sumNorm() {
      return sumNorm;
    },
    get tipOf() {
      return tipOf;
    },
  };
  const { reactLine, cmods, tplFixed, tplFloor, traitBlock, DT, LOC } = makeGTraits($GTraits);
  // расчет травмы — общий с атакой по цели на столе (GURPS4.injury)
  // пол персонажа — для удара в пах (Basic Set, с. 399)
  const injury = (o, hp) => G.injury({ ...o, hp, flex: o.flex === '1', half: o.half === '1', sex: G.sexOf ? G.sexOf(D) : '' });
  // Лист GURPS: окно травмы, бросок защиты, урона и техник, кнопки справа от листа — в sheet-gurps-rolls.js
  const $GRolls = {
    get C() {
      return C;
    },
    get D() {
      return D;
    },
    get DT() {
      return DT;
    },
    get G() {
      return G;
    },
    get LOC() {
      return LOC;
    },
    get R() {
      return R;
    },
    get S() {
      return S;
    },
    get calc() {
      return calc;
    },
    get injury() {
      return injury;
    },
    get save() {
      return save;
    },
    get woundOut() {
      return woundOut;
    },
  };
  const { injuryDialog, techGen, defRoll, rollDmg, railX } = makeGRolls($GRolls);
  function render(root, sys, c, saveFn, rer) {
    bind(sys, c, saveFn, rer, false);
    Dice.fate = null;
    Dice.aspects = null;
    const t = c.tpl.screen;
    if (t.theme) setTheme(t.theme, c.colors);
    if (curFor !== c.id) {
      curTab = c.lastTab || null;
      curFor = c.id;
    }
    onScreen = true;
    try {
      // вид «Инвентарь» (sheetNew, по умолчанию): своя вкладка и листание разделов; в режиме правки — обычный лист
      const rx = railX();
      curTab = WInv.on() && !ED() ? WInv.render(root, t, ctx(), curTab, Tpl, rx) : Tpl.render(root, t, ctx(), { tab: curTab, rail: rx });
    } finally {
      onScreen = false;
    }
    sheetBg(root, c);
    // блок «Магазины» помнит, раскрыт ли он (перерисовка после выстрела или правки ЕЖ его не закрывает)
    if (!root._amOpen) {
      root._amOpen = true;
      root.addEventListener(
        'toggle',
        e => {
          const tg = e.target.dataset && e.target.dataset.tgfold,
            U = G$.UI;
          if (tg && U && U.cid) {
            const k = U.cid + ':tg',
              l = ((U.fold = U.fold || {})[k] = (U.fold[k] || []).filter(x => x !== tg));
            if (!e.target.open) l.push(tg);
            if (!l.length) delete U.fold[k];
            if (G$.uiSave) G$.uiSave();
          }
          if (e.target.matches && e.target.matches('[data-am-box]')) Ammo.open = e.target.open;
        },
        true
      );
    }
    // колесо мыши над счетчиком ЕЖ, ЕУ или запаса сил: вверх — плюс, вниз — минус (Shift — шаг 5)
    root.onwheel = e => {
      const st = e.target.closest && e.target.closest('.g-trk .stepper');
      if (!st) return;
      const bs = st.querySelectorAll('button');
      if (bs.length < 2) return;
      // с Shift колесо на Windows крутит вбок: берется то смещение, что есть
      const dy = e.deltaY || e.deltaX;
      if (!dy) return;
      e.preventDefault();
      const t = dy < 0 ? bs[bs.length - 1] : bs[0];
      t.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: e.shiftKey }));
    };
    // нажатия в листе (ветки по кнопкам — части onRootClick_N)
    const NEXT = {}; // знак «обработчик идет дальше» для частей onRootClick_N
    const onRootClick = async e => {
      const b = e.target.closest('button,[data-act]');
      {
        const r = onRootClick_1(e, b);
        if (r !== NEXT) return r;
      }
      {
        const r = onRootClick_2(e, b);
        if (r !== NEXT) return r;
      }
    };
    // Лист GURPS: ветки обработчика нажатий в листе (части onRootClick_N из render в sheet-gurps.js) — в sheet-gurps-click.js
    const $GClick = {
      get C() {
        return C;
      },
      get D() {
        return D;
      },
      get G() {
        return G;
      },
      get NEXT() {
        return NEXT;
      },
      get S() {
        return S;
      },
      get c() {
        return c;
      },
      get calc() {
        return calc;
      },
      get curTab() {
        return curTab;
      },
      set curTab(v) {
        curTab = v;
      },
      get defRoll() {
        return defRoll;
      },
      get dropItem() {
        return dropItem;
      },
      get injuryDialog() {
        return injuryDialog;
      },
      get invView() {
        return invView;
      },
      get rerender() {
        return rerender;
      },
      get rollDmg() {
        return rollDmg;
      },
      get save() {
        return save;
      },
      get skFold() {
        return skFold;
      },
      get techGen() {
        return techGen;
      },
      get tplFixed() {
        return tplFixed;
      },
      get tplFloor() {
        return tplFloor;
      },
      get woundOut() {
        return woundOut;
      },
    };
    const { onRootClick_1, onRootClick_2 } = makeGClick($GClick);
    root.onclick = onRootClick;
    // снаряжение: перетаскивание предмета на другой предмет (встать перед ним, в тот же контейнер) или на контейнер (лечь внутрь)
    root.ondragstart = e => {
      const tr = e.target.closest && e.target.closest('[data-gedrag]');
      if (!tr) return;
      e.dataTransfer.setData('text/plain', 'ge:' + tr.dataset.gedrag);
      e.dataTransfer.effectAllowed = 'move';
      root._ge = Number(tr.dataset.gedrag);
    };
    root.ondragend = () => {
      root._ge = null;
      $$('.dropto', root).forEach(x => x.classList.remove('dropto'));
    };
    root.ondragover = e => {
      if (root._ge == null) return;
      const t = e.target.closest('[data-getabdrop], [data-gedrag], [data-gebin]');
      if (!t) return;
      e.preventDefault();
      $$('.dropto', root).forEach(x => x !== t && x.classList.remove('dropto'));
      t.classList.add('dropto');
    };
    root.ondrop = e => {
      if (root._ge == null) return;
      const L = D.equip,
        it = L[root._ge],
        row = e.target.closest('[data-gedrag]'),
        bin = e.target.closest('[data-gebin]');
      const tabT = e.target.closest('[data-getabdrop]');
      root._ge = null;
      // на вкладку: предмет (или контейнер со всем содержимым) переходит туда; из чужого контейнера он вынимается
      if (it && tabT) {
        e.preventDefault();
        const n = tabT.dataset.getabdrop || '';
        if (!n || n.startsWith('auto:')) return toast('Эта вкладка собирается сама по свойствам предметов');
        it.tabs = [...new Set([...(it.tabs || (it.tab ? [it.tab] : [])), n])];
        delete it.tab;
        toast(`Добавлено во вкладку «${n}»`);
        return save(true);
      }
      if (!it || (!row && !bin)) return;
      e.preventDefault();
      const wasAtt = !!it.att;
      delete it.att;
      // обвес на оружие: прикрепить (прицел, глушитель, фонарь; или то, что уже было обвесом)
      if (row) {
        const tg = L[Number(row.dataset.gedrag)];
        const tag = (it.tags || []).join(' ') + ' ' + it.name + ' ' + (it.ru || '');
        if (
          tg &&
          tg !== it &&
          (tg.weapons || []).length &&
          !Inv.isAtt(L, tg) &&
          (wasAtt ||
            /модификатор оружия|weapon modifier|оружейн\S* аксессуар|weapon and combat accessor|прицел|scope|sight|глушител|suppress|silencer|сошк|bipod|подствол/i.test(
              tag
            ))
        ) {
          it.att = true;
          it.inside = Inv.id(tg);
          L.splice(L.indexOf(it), 1);
          L.splice(L.indexOf(tg) + 1, 0, it);
          toast('Прикреплено к ' + (G.ruName(S, 'e', tg) || tg.name));
          return save(true);
        }
      }
      const inside = x => {
        for (let y = x, n = 0; y && n < 8; y = Inv.parent(L, y), n++) if (y === it) return true;
        return false;
      };
      if (row) {
        const tg = L[Number(row.dataset.gedrag)];
        if (!tg || tg === it) return;
        const par = Inv.parent(L, tg);
        if (par && inside(par)) return toast('Нельзя положить контейнер в самого себя', 'bad');
        it.inside = tg.inside || '';
        L.splice(L.indexOf(it), 1);
        L.splice(L.indexOf(tg), 0, it);
      } else {
        const id0 = bin.dataset.gebin,
          away = id0 === '!away',
          id = away ? '' : id0,
          bx = id && L.find(x => Inv.id(x) === id);
        if (!id) {
          it.equipped = !away;
          if (away) it.worn = false;
          else delete it.stored;
        }
        if (bx && inside(bx)) return toast('Нельзя положить контейнер в самого себя', 'bad');
        it.inside = id || '';
        if (bx) bx.box = true;
      }
      return save(true);
    };
    // свернутые разделы инвентаря запоминаются у персонажа
    if (!root._gxFold) {
      root._gxFold = true;
      root.addEventListener(
        'toggle',
        e => {
          const t = e.target;
          if (!t.dataset || t.dataset.gefold === undefined) return;
          const v = invView(),
            k = t.dataset.gefold,
            S0 = new Set(v.closed);
          if (t.open) S0.delete(k);
          else S0.add(k);
          v.closed = [...S0];
          save(false);
        },
        true
      );
    }
    // правая кнопка на записи (черта, навык, заклинание, предмет) — меню: описание, изменить, дублировать, порядок, убрать
    // двойной щелчок по названию — переименовать прямо в списке (только русское имя; внутреннее имя и id остаются)
    root.ondblclick = e => {
      const el = e.target.closest && e.target.closest('[data-grec]');
      if (el && !blank && SysUi.get('gurps4').recRename) SysUi.get('gurps4').recRename(e, el, S, C, () => save(true));
    };
    root.oncontextmenu = e => {
      const el = e.target.closest && e.target.closest('[data-grec]');
      if (!el || blank || e.target.closest('input, textarea, select')) return;
      SysUi.get('gurps4').recMenu && SysUi.get('gurps4').recMenu(e, el, S, C, () => save(true));
    };
    // карандаш в строках записей — полное окно правки, как в GMentor (gurps-edit-full.js); строка атаки — сразу на «Атаках»
    if (!blank && G.penBind)
      G.penBind(root, el => {
        const [k, si] = String(el.dataset.grec || '').split('|'),
          L = C.data[{ t: 'traits', s: 'skills', p: 'spells', e: 'equip' }[k]] || [],
          rec = L[Number(si)];
        // строка атаки — окно на «Атаках»; у Врожденной атаки режим собирается на лету (своих режимов у черты нет) — окно с начала
        const atk = el.dataset.gatk != null && (rec || {}).weapons && rec.weapons.length;
        if (rec) SysUi.get('gurps4').recEdit(S, C, k, rec, { onSave: () => save(true), big: true, sec: atk ? 'atk' : '' });
      });
    root.oninput = root.onchange = e => {
      const t = e.target,
        live = e.type === 'change';
      // кошелек: валюты, курсы, количество (правка — по change, чтобы не перерисовывать на каждый символ)
      if (live && G.Purse && t.dataset && (t.dataset.gpf !== undefined || t.dataset.gpadd !== undefined))
        return void G.Purse.change(t, S, C, save);
      if (t.dataset && t.dataset.gov !== undefined) {
        if (live) {
          const o = (D.over = D.over || {}),
            v = t.value.trim();
          if (v === '' || !Number.isFinite(Number(v))) delete o[t.dataset.gov];
          else o[t.dataset.gov] = Number(v);
          if (!Object.keys(o).length) delete D.over;
          save(true);
        }
        return;
      }
      if (t.dataset && t.dataset.gform) {
        if (live) {
          C.data.dollForm = t.value;
          save(true);
        }
        return;
      }
      if (t.dataset && t.dataset.gefind !== undefined) {
        invView().q = t.value;
        clearTimeout(root._gxQ);
        root._gxQ = setTimeout(() => {
          save(true);
          requestAnimationFrame(() => {
            const i = document.querySelector('[data-gefind]');
            if (i) {
              i.focus();
              i.setSelectionRange(i.value.length, i.value.length);
            }
          });
        }, 250);
        return;
      }
      if (Campaign.onInput(t, live)) return;
      if (t.dataset.gen) {
        C.name = t.value;
        return save(false);
      }
      if (t.dataset.gein !== undefined && live) {
        const it = D.equip[t.dataset.gein];
        it.inside = t.value;
        if (t.value) {
          const bx = D.equip.find(x => Inv.id(x) === t.value);
          if (bx) bx.box = true;
        }
        return save(true);
      }
      // СЛ лука или арбалета у предмета (Basic Set, с. 270); пусто — СЛ стрелка
      if (t.dataset.gbst !== undefined && live) {
        const it = D.equip[t.dataset.gbst],
          n = Math.round(Number(t.value));
        if (!it) return;
        if (n > 0) it.bowST = n;
        else delete it.bowST;
        return save(true);
      }
      if (t.dataset.gebox !== undefined && live) {
        D.equip[t.dataset.gebox].box = t.checked;
        return save(true);
      }
      if (t.dataset.gworn !== undefined && live) {
        D.equip[t.dataset.gworn].worn = t.checked;
        return save(true);
      }
      if (t.dataset.gtg !== undefined) {
        D.traits[t.dataset.gtg].group = t.value;
        return save(false);
      }
      if (t.dataset.gfk !== undefined) {
        C.facts[t.dataset.gfk].k = t.value;
        return save(false);
      }
      if (t.dataset.gfv !== undefined) {
        C.facts[t.dataset.gfv].v = t.value;
        return save(false);
      }
      if (t.dataset.gcoin !== undefined && live) {
        D.money = coinsRead(t);
        return save(true);
      }
      if (t.dataset.gmoney !== undefined && live) {
        D.money = Math.max(0, Number(t.value) || 0);
        return save(false);
      }
      if (t.dataset.geon !== undefined && live) {
        D.equip[t.dataset.geon].equipped = t.checked;
        return save(true);
      }
      if (t.dataset.gresbar !== undefined && live) {
        D.res[t.dataset.gresbar].bar = t.checked;
        return save(true);
      }
    };
  }
  // макет, который рисуется сейчас вне экрана листа (печать, файл): «Атрибуты» и «Вторичные» сводятся в один блок по нему,
  // а не по экранному (печать с отдельным блоком «Атрибуты» печатала атрибуты дважды)
  const forTpl = t => (tplNow = t || null);
  // вид листа «Старый» (с вкладками) или «Новый» (по умолчанию). Выбирается только во вкладке «Макет» (app.js → layoutTab,
  // «Вид листа» над «Готовыми макетами») и из меню («Персонаж» → «Инвентарь»); на листе переключателя нет. «Старый» — c.view = 'tabs'
  function setView(c, v) {
    if (!c) return;
    if (v) {
      delete c.view;
      c.lastTab = WInv.INV;
    } else {
      c.view = 'tabs';
      if (c.lastTab === WInv.INV) delete c.lastTab;
    }
    if (curFor === c.id) curTab = c.lastTab || null;
  }
  return { render, bind, ctx, B, ptsHead, forTpl, setView, edit: v => Sheet.edit(v), editing: () => Sheet.editing() };
})();

SysUi.register('gurps4', { sheet: GSheet });
export { GSheet };

// точки отметок СП для картинок кукол (по расе и полу); нет файла — остаются точки нарисованного силуэта
let DOLL_PTS = null;
const DOLL_KEY = { skull: 'head', neck: 'neck', torso: 'torso', arm: 'arm', hand: 'hand', groin: 'groin', leg: 'leg', foot: 'foot' };
// 8 частей тела куклы брони — одни для куклы, плиток СП в блоке «Защита и атаки» и бланка:
// [части тела GCS (первая — главная), подпись, сторона куклы, место бейджа СП на силуэте (x, y в единицах рисунка 200×360)]
const DOLL_ZONES = [
  [['skull', 'face', 'eye'], 'Голова', 'l', [100, 26]],
  [['neck'], 'Шея', 'r', [100, 58]],
  [['torso', 'vitals'], 'Торс', 'r', [100, 110]],
  [['arm'], 'Руки', 'l', [52, 118]],
  [['hand'], 'Кисти', 'l', [30, 192]],
  [['groin'], 'Пах', 'l', [100, 178]],
  [['leg'], 'Ноги', 'r', [80, 250]],
  [['foot'], 'Ступни', 'r', [76, 336]],
];
export { DOLL_ZONES };
if (typeof fetch === 'function')
  fetch('assets/doll/points.json')
    .then(r => (r.ok ? r.json() : null))
    .then(j => (DOLL_PTS = j))
    .catch(() => {});
// картинка куклы: файл есть — нарисованный силуэт прячется; нет файла — картинка убирается, силуэт остается.
// Проверка через Image(): событие load у <image> в SVG приходит не всегда (кэш, перерисовка листа)
const dollCheck = () => {
  for (const el of document.querySelectorAll('.ar-art:not([data-chk])')) {
    el.dataset.chk = '1';
    const im = new Image();
    im.onload = () => {
      const svg = el.closest('svg');
      if (svg) svg.classList.add('has-art');
    };
    im.onerror = () => el.remove();
    im.src = el.getAttribute('href');
  }
};
if (typeof MutationObserver !== 'undefined')
  new MutationObserver(() => {
    if (document.querySelector('.ar-art:not([data-chk])')) dollCheck();
  }).observe(document.documentElement, { childList: true, subtree: true });

import { Morph } from './ui-morph.js';
import { G$, reg } from './reg.js';
import {
  HTM,
  $,
  $$,
  Ammo,
  Dice,
  Inv,
  dmgMin,
  esc,
  gurpsHurt,
  icon,
  rollAny,
  rollLog,
  setTheme,
  sign,
  toast,
  toastUndo,
  askOk,
  askForm,
  ok3,
  escLayer,
  portraitHtml,
} from './util.js';
import { Tpl } from './sheet-layout.js';
import { BookView } from './book-view.js';
import { Campaign } from './campaign.js';
import { Sheet } from './sheet.js';
import { GURPS4 } from './engine-gurps.js';
import { sheetBg, coinsRead } from './gurps-view.js';
import { Books } from './books.js';
import { SysUi, sysCap } from './sys-ui.js';
import { makeGEquip } from './sheet-gurps-equip.js';
import { makeGDefense } from './sheet-gurps-defense.js';
import { makeGMagic } from './sheet-gurps-magic.js';
import { makeGSkills } from './sheet-gurps-skills.js';
import { Wear } from './gurps-wear.js';
import { Limbs } from './gurps-limbs.js';
import { makeGInv } from './sheet-gurps-inv.js';
import { PtsGrant } from './pts-grant.js';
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
  function appearReact(t) {
    const on = (t.mods || []).filter(m => m.on).map(m => String(m.name || '')),
      lv = on.map(nm => APPEAR.find(a => a[0].test(nm))).find(Boolean);
    if (!lv) return [0, 0];
    const flat = on.some(nm => /Androgynous|Impressive|Universal/.test(nm)) && lv[2] ? lv[2] : null;
    return flat != null ? [flat, flat] : lv[1];
  }
  // «Модификатор реакции: +1 от Appearance, −2 от Social Stigma = −1» — как на листе GCS: сумма поправок реакции из черт (reaction_bonus)
  function reactLine() {
    const L = [];
    (D.traits || []).forEach(t => {
      if (t.disabled) return;
      let n = 0,
        hi = 0;
      (t.features || []).forEach(f => {
        if (f.type === 'reaction_bonus') n += (Number(f.amount) || 0) * (f.per_level ? G.lv(t) : 1);
      });
      hi = n;
      if (t.name === 'Appearance') {
        const ap = appearReact(t);
        n = ap[0];
        hi = ap[1];
      }
      if (n || hi) L.push([G.ruName(S, 't', t) || t.name, n, hi]);
    });
    if (!L.length) return '';
    const tot = L.reduce((m, x) => m + x[1], 0),
      top = L.reduce((m, x) => m + x[2], 0);
    return HTM`<p class="g-react small" data-tip="Поправки к броску реакции из черт (Basic Set, с. 560); условные — в блоке «Условные модификаторы и реакции»">Модификатор реакции: ${L.map(([nm, n, hi]) => `${sign(n)}${hi !== n ? ' (до ' + sign(hi) + ')' : ''} от ${esc(nm)}`).join(', ')} <b>= ${sign(tot)}${top !== tot ? ' (до ' + sign(top) + ')' : ''}</b></p>`;
  }
  // условные модификаторы и реакции из черт (данные GCS): клик кладет поправку в корзину к следующему броску
  function cmods() {
    const L = [];
    (D.traits || []).forEach(t =>
      (t.features || []).forEach(f => {
        if (f.type !== 'conditional_modifier' && f.type !== 'reaction_bonus') return;
        const n = (Number(f.amount) || 0) * (f.per_level ? Number(t.levels) || 1 : 1);
        if (n) L.push({ n, text: f.situation || '', from: t.name, re: f.type === 'reaction_bonus' });
      })
    );
    if (!L.length) return '';
    return HTM`<section class="blk"><h3>Условные модификаторы и реакции</h3><ul class="cmods">${L.map(
      x =>
        HTM`<li><button type="button" class="btn ghost sm" data-bskadd="${esc(x.from)}|${x.n}" data-tip="Добавить к следующему броску">${sign(x.n)}</button>\
          <span>${x.re ? '<small class="muted">реакция · </small>' : ''}${esc(x.text)} <small class="muted">(${esc(x.from)})</small>\
          </span></li>`
    ).join('')}\
      </ul>\
      </section>`;
  }
  // черта шаблона расы или класса сеттинга (АвПП): убрать нельзя, только прокачать; нижний предел уровня — выданный шаблоном (lv0)
  const tplFixed = t => !!(G.tplLocked && G.tplLocked(S, t));
  const tplFloor = t => (t.lv0 !== undefined ? Number(t.lv0) || 0 : G.lv(t));
  const LOCK_T = 'Черта расы или класса: убрать нельзя, можно только повысить уровень';
  const LOCK_SVG =
    '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z"/></svg>';
  function traitBlock(title, pred) {
    // свой список групп у каждого блока черт: id на странице не повторяется (два блока — преимущества и недостатки)
    const dl = 'gtgl-' + [...String(title)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36);
    if (blank)
      return HTM`<section class="blk"><h3>${title}</h3>${Array.from(
        { length: 10 },
        (_, i) => `<div class="row between">${line(title[0] + '_' + i)}${line(title[0] + 'c_' + i, 'num')}</div>`
      ).join('')}\
        </section>`;
    const L = (D.traits || []).filter(pred),
      // расовые черты — под заголовком расы (как контейнер расы в gmentor), классовые — под заголовком класса; своя группа черты важнее.
      // Порядок: раса, класс, группы игрока по алфавиту, «Свои черты» и записи без группы
      hasTpl = (D.traits || []).some(t => t.tpl === 'race' || t.tpl === 'class'),
      clsName = t => ((t.tags || []).find(x => /^Класс: /.test(x)) || '').replace(/^Класс: /, ''),
      gk = t =>
        t.group ||
        (t.tpl === 'race'
          ? 'Раса' + (D.raceName ? ': ' + D.raceName : '')
          : t.tpl === 'class'
            ? 'Класс' + (clsName(t) ? ': ' + clsName(t) : '')
            : hasTpl
              ? 'Свои черты'
              : ''),
      rank = g => (/^Раса(:|$)/.test(g) ? 0 : /^Класс(:|$)/.test(g) ? 1 : g === 'Свои черты' ? 3 : g === '' ? 4 : 2),
      groups = [...new Set(L.map(gk))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ru'));
    const li = t => {
      const i = D.traits.indexOf(t),
        lvd = t.can_level || t.points_per_level,
        // черта шаблона расы или класса сеттинга: не убирается, уровень — не ниже выданного шаблоном (решение автора 12.12.2026)
        fix = tplFixed(t),
        low = fix && G.lv(t) <= tplFloor(t),
        // заметки сеттинга и свои — одним кратким текстом; описание библиотеки и статья книги — в «описание ▾»
        full = [t.notes, t.local_notes].filter(Boolean).join(' · '),
        sum = cutSum(full),
        dsc = G.descOf(S, t),
        refs = BookView.refsOf(t.reference).length;
      return HTM`<li data-grec="t|${i}">${
        ED()
          ? HTM`<span class="row"><button type="button" class="x" data-gtmv="${i}|-1" data-tip="Выше" aria-label="Выше">▲</button><button type="button" class="x" data-gtmv="${i}|1" data-tip="Ниже" aria-label="Ниже">▼</button></span>`
          : ''
      }\
        <span data-tip="${esc(tipOf(t))}"${bkTip('t', t)}>${G.iconOf(S, 't', t)}${G.nameHtml(S, 't', t)}${
          lvd
            ? HTM` <span class="stepper sm"><button type="button" data-gtl="${i}|-1" data-tip="${
                low ? 'Ниже уровня, выданного расой или классом, нельзя' : 'Уровень ниже'
              }" aria-label="${
                low ? 'Ниже уровня, выданного расой или классом, нельзя' : 'Уровень ниже'
              }"${low ? ' disabled' : ''}>−</button><b>${G.lv(t)}</b>\
              <button type="button" data-gtl="${i}|1" data-tip="Уровень выше" aria-label="Уровень выше">+</button></span>`
            : ''
        }\
        ${t.cr ? ` ${R('Самоконтроль: ' + G.nice(t.name), Number(t.cr), '', '')}` : ''}${
          (t.mods || []).filter(m => m.on).length
            ? `<small class="muted"> · ${t.mods
                .filter(m => m.on)
                .map(m => esc(m.name))
                .join(', ')}</small>`
            : ''
        }\
        ${sum.t || dsc || refs ? '<i class="g-tbr" aria-hidden="true"></i>' : ''}${
          sum.t ? `<small class="muted g-tsum"${sum.cut ? ' data-cut="1"' : ''}> · ${esc(sum.t)}</small>` : ''
        }\
        ${ED() ? ` <input class="small g-tg" data-gtg="${i}" value="${esc(t.group || '')}" placeholder="группа" list="${dl}">` : ''}${
          sum.cut || dsc || refs
            ? `<details class="g-td"><summary>описание</summary>${sum.cut && sumNorm(full) !== sumNorm(dsc) ? `<p class="g-tfull">${esc(full)}</p>` : ''}${
                dsc || refs
                  ? BookView.block({ ref: t.reference, en: t.name, ru: G.ruName(S, 't', t) }, dsc ? `<p>${esc(dsc)}</p>` : '')
                  : ''
              }</details>`
            : ''
        }</span>\
        <b class="${G.traitCost(t) < 0 ? 'bad' : ''}">${G.traitCost(t)}</b>${
          fix
            ? `<i class="ib g-lock" role="img" aria-label="${LOCK_T}" data-tip="${LOCK_T}">${LOCK_SVG}</i>`
            : `<button type="button" class="ib x g-del" data-gedel="traits|${i}" data-tip="Убрать черту" aria-label="Убрать черту">×</button>`
        }</li>`;
    };
    // группа черт сворачивается щелчком по заголовку; что свернуто — помнится для этого персонажа (kv «ui-view», файл не меняется)
    const UIv = G$.UI || {},
      shut = (UIv.fold || {})[(UIv.cid || '') + ':tg'] || [],
      grp = (g, T) => {
        const ul = `<ul class="g-tr">${T.map(li).join('')}</ul>`;
        if (!g) return ul;
        const key = title + '|' + g,
          sum = T.reduce((n, t) => n + (Number(G.traitCost(t)) || 0), 0);
        return `<details class="g-grpd" data-tgfold="${esc(key)}"${shut.includes(key) ? '' : ' open'}><summary><h4 class="g-grp">${esc(g)}</h4><small class="muted">${T.length} · ${sum} оч.</small></summary>${ul}</details>`;
      };
    return HTM`<section class="blk"><h3>${title}</h3><div class="row gap g-addrow">${G.customBtn ? G.customBtn('t') : ''}<button type="button" class="btn ghost sm" data-gadd="trait">${icon('plus')}Добавить \
      черту</button>\
      </div><datalist id="${dl}">${[...new Set((D.traits || []).map(t => t.group).filter(Boolean))]
        .map(g => `<option value="${esc(g)}">`)
        .join('')}\
      </datalist>${
        L.length
          ? groups
              .map(g =>
                grp(
                  g,
                  L.filter(t => gk(t) === g)
                )
              )
              .join('')
          : '<p class="muted empty">Здесь появятся черты. Нажми «Добавить черту».</p>'
      }\
      </section>`;
  }
  const sys = 'gurps4';
  // свойства блоков в редакторе макета: скрытие пустого списка на листе, строк в пустом бланке
  const HIDE = { k: 'hideEmpty', l: 'Не показывать, пока список пуст', t: 'check', d: false },
    ROWS = d => ({ k: 'rows', l: 'Строк в пустом бланке', t: 'number', d }),
    PROPS = { spells: [HIDE, ROWS(10)], techniques: [HIDE, ROWS(6)], equip: [ROWS(16)] };
  [
    ['hero', 'Шапка с портретом', 12, 6, 190, 40],
    ['attrs', 'Атрибуты', 12, 3, 100, 24],
    ['derived', 'Вторичные, ЕЖ и ЕУ', 12, 5, 190, 40],
    ['points', 'Очки', 6, 6, 86, 44],
    ['adv', 'Преимущества', 6, 5, 94, 40],
    ['dis', 'Недостатки', 6, 5, 94, 40],
    ['cmods', 'Условные модификаторы', 6, 4, 94, 30],
    ['skills', 'Навыки', 12, 8, 124, 100],
    ['techniques', 'Техники', 12, 4, 124, 40],
    ['spells', 'Заклинания', 12, 6, 190, 80],
    ['defense', 'Защита и атаки', 12, 6, 190, 50],
    ['enc', 'Нагрузка', 6, 5, 90, 44],
    ['equip', 'Снаряжение', 12, 7, 190, 90],
    ['texts', 'Все тексты', 12, 6, 190, 120],
  ].forEach(([id, name, w, h, cw, ch]) =>
    Tpl.reg('gurps.' + id, {
      system: sys,
      group: 'Блоки',
      name,
      size: { w, h },
      csize: { w: cw, h: ch },
      frame: false,
      ...(PROPS[id] ? { props: PROPS[id] } : {}),
      render: it => B[id](it),
    })
  );
  // Калькулятор урона (GURPS Basic Set: множители типа урона — с. B379; части тела — B398–399; шок и тяжелая рана — B419–420)
  // множители раны B379; названия — общий словарь GURPS4.DMG_RU
  const DT = Object.fromEntries(
    Object.entries({ cr: 1, cut: 1.5, imp: 2, 'pi-': 0.5, pi: 1, 'pi+': 1.5, 'pi++': 2, burn: 1, cor: 1, tox: 1, fat: 1 }).map(([k, m]) => [
      k,
      [`${GURPS4.DMG_RU[k][1]} (${k})`, m],
    ])
  );
  const LOC = {
    torso: 'Торс',
    vitals: 'Жизненно важные органы',
    skull: 'Череп',
    eye: 'Глаз',
    face: 'Лицо',
    neck: 'Шея',
    limb: 'Рука или нога',
    ext: 'Кисть или стопа',
    groin: 'Пах',
  };
  // расчет травмы — общий с атакой по цели на столе (GURPS4.injury)
  // пол персонажа — для удара в пах (Basic Set, с. 399)
  const injury = (o, hp) => G.injury({ ...o, hp, flex: o.flex === '1', half: o.half === '1', sex: G.sexOf ? G.sexOf(D) : '' });
  function injuryDialog() {
    const c = calc(),
      last = (typeof rollLog !== 'undefined' && rollLog[0] && /^Урон/.test(rollLog[0].title) && Number(rollLog[0].total)) || '';
    // малое окно у кнопки: сверху — то, что нужно каждый раз (урон, тип, место, СП), редкие поправки — под «Подробнее»
    const box = G$.Rules.pop(
      HTM`<h2>Получить урон</h2><div class="pop-g"><label class="f" data-tip="Базовый урон: результат броска урона">Урон<input type="number" min="0" data-ij="dmg" value="${last}">\
        </label><label class="f">Тип урона<select data-ij="type">${Object.entries(DT)
          .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
          .join('')}</select>\
        </label>
      <label class="f">Куда попали<select data-ij="loc">${Object.entries(LOC)
        .map(([k, n]) => `<option value="${k}">${n}</option>`)
        .join('')}</select>\
        </label>
      <label class="f" data-tip="СП цели в этом месте: подставляется с листа, число можно поправить">СП в этом месте<input type="number" min="0" data-ij="dr" value="0"></label></div>
      <div class="ij-r"></div>
      <div class="row gap pop-act"><button type="button" class="btn" data-ijok="1">${icon('check')}\
        Применить</button>\
        <label class="chk"><input type="checkbox" data-ijshock checked><span>добавить шок</span></label></div>
      <details class="pop-more"><summary>Подробнее: делитель брони, уязвимость, взрыв</summary><div class="pop-g">\
        <label class="f">Делитель брони<select data-ij="div">${[1, 2, 3, 5, 10, 100]
          .map(n => `<option value="${n}">${n === 1 ? 'нет' : '(' + n + ')'}</option>`)
          .join('')}</select>\
        </label>
      <label class="f">Усиленное СП, уровень<input type="number" min="0" max="5" data-ij="hardened" value="0">\
        </label>
      <label class="f">Броня в этом месте<select data-ij="flex"><option value="0">жесткая или нет</option>\
        <option value="1">гибкая (тупая травма)</option></select></label>
      <label class="f">Уязвимость к этому урону<select data-ij="vuln">\
        <option value="1">нет</option><option value="2">×2</option><option value="3">×3</option><option value="4">×4</option>\
        </select></label>
      <label class="f">Устойчивость к ранениям<select data-ij="tol"><option value="">нет</option>\
        <option value="unliving">неживой</option><option value="homog">однородный</option><option value="diffuse">рассеянный</option>\
        </select></label>
      <label class="f">Дальше половинной дистанции<select data-ij="half"><option value="0">нет</option>\
        <option value="1">да, урон вдвое меньше</option></select></label>
      <label class="f">Взрыв: ярдов от центра (0 — не взрыв)<input type="number" min="0" \
        data-ij="expl" value="0"></label></div>
      <p class="small muted">По GURPS Basic Set: \
        множители типа урона (с. B379), части тела (B398–399), шок и тяжелая рана (B419–420). Гибкая броня, взрывы и уязвимости не учитываются.</p></details>`
    );
    const get = () => {
      const o = {};
      box.querySelectorAll('[data-ij]').forEach(i => (o[i.dataset.ij] = i.value));
      return o;
    };
    // СП подставляется с листа: надетые доспехи на выбранной части тела против этого типа урона; число можно поправить
    const fillDr = () => {
      const o = get(),
        el = box.querySelector('[data-ij="dr"]');
      if (el && G.DRLOC[o.loc]) el.value = G.drAt(D, o.loc, o.type);
      // гибкая броня и устойчивость к травмам тоже берутся с листа
      const P = G.targetProps(D, o.loc),
        fx = box.querySelector('[data-ij="flex"]'),
        tl = box.querySelector('[data-ij="tol"]');
      if (fx) fx.value = P.flex ? '1' : '0';
      if (tl && !tl.dataset.touched) tl.value = P.tol;
    };
    box.querySelectorAll('[data-ij="loc"], [data-ij="type"]').forEach(x => x.addEventListener('change', fillDr));
    fillDr();
    const draw = () => {
      const o = get(),
        r = injury(o, c.hp);
      $('.ij-r', box).innerHTML =
        HTM`<p>Пробило броню: <b>${r.pen}</b>${r.blunt ? ' · тупая травма' : ` · множитель ×${r.m}`} · травма: <b class="${r.inj ? 'bad' : ''}">${r.inj}</b> ${r.fat ? 'ЕУ' : 'ЕЖ'} \
          (останется ${r.fat ? c.fp - (D.fpLost || 0) - r.inj : c.hp - (D.hpLost || 0) - r.inj})</p>
      ${r.shock ? `<p>Шок: −${r.shock} к ЛВ и ИН на следующий ход.</p>` : ''}\
          ${
            r.kdRoll
              ? `<p class="bad">${r.crip ? 'Конечность искалечена. ' : ''}${r.major ? 'Тяжелая рана' : 'Удар с шоком в голову или жизненно важные органы'}: бросок ЗД${r.kd ? ' ' + r.kd : ''}, при провале — оглушение и падение, при провале на 5 и больше — потеря сознания.</p>`
              : ''
          }\
          ${r.note.map(n => `<p class="small muted">${n}</p>`).join('')}`;
    };
    box.oninput = box.onchange = draw;
    draw();
    box.addEventListener('click', e => {
      if (!e.target.closest('[data-ijok]')) return;
      const o = get(),
        r = injury(o, c.hp);
      if (!r.inj) {
        $('#mdl').remove();
        return toast('Урон не прошел броню');
      }
      const lines = G.hurt(S, D, r.inj, r.fat ? 'fp' : '') || [];
      if (!r.fat && $('[data-ijshock]', box).checked) G.shock(D, r.inj, c.hp, D.traits, false, r.groinX ? 2 : 1);
      // бросок от падения и оглушения сразу (B420): тяжелая рана или удар с шоком в голову и жизненно важные органы; провал —
      // оглушен и падает, провал на 5 и больше или критический — без сознания (под яростью берсерка броска нет)
      if (r.kdRoll && !r.fat && G.majorWound && !G$.Conds.has(D, 'berserk')) {
        const mw = G.majorWound(D, r.kd);
        lines.unshift(`${G.kdWhy(r)}: бросок ЗД 3d6 = ${mw.roll} против ${mw.tg} — ${G.kdWord(mw)}`);
        G.kdApply(D, mw);
      }
      $('#mdl').remove();
      const sh = (G$.Conds.has(D, 'shock') || {}).n;
      toast(`Травма ${r.inj} ${r.fat ? 'ЕУ' : 'ЕЖ'}${sh && !r.fat ? ', шок −' + sh : ''}`);
      woundOut(lines);
      save(true);
    });
  }
  // «+» в строке «Общие приемы» (gurps-tech-auto.js): выбор навыка, от которого вложить очки; только подходящие навыки персонажа,
  // требования техники проверяются (не выполнены — кнопка выключена, видно чего нет)
  function techGen(id) {
    const sg = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0'),
      g = (G$.TechAuto ? G$.TechAuto.general(S, D, calc()) : []).find(x => x.id === id);
    if (!g) return toast('Техника уже недоступна', 'bad');
    const box = G$.Rules.modal(
      HTM`<h2>${esc(g.ru)}: вложить очки</h2><p class="muted small">${esc(g.phRu)} ${sg(g.mod)}${g.limit != null ? `, не выше навыка ${sg(g.limit)}` : ''}. От какого навыка покупать технику?</p><div class="g-defl">${g.items
        .map(
          a =>
            HTM`<div class="g-defr"><span><b>${esc(a.parRu)}</b> <small class="muted">ур. ${a.lvl}${a.miss.length ? ` · нужно: ${esc(a.miss.join(', '))}` : ''}</small></span><button type="button" class="btn ghost sm" data-gtqadd="${esc(a.key)}"${a.miss.length ? ' disabled' : ''}>Вложить очки</button></div>`
        )
        .join('')}</div>`
    );
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-gtqadd]');
      if (!b) return;
      const r = G$.TechAuto.toBought(S, D, b.dataset.gtqadd);
      if (!r) return toast('Вложить очки нельзя', 'bad');
      (D.skills = D.skills || []).push(r);
      G$.Rules.close();
      toast(`Техника «${G.ruName(S, 's', r) || r.name}» от «${G.ruName(S, 's', r.default.name) || r.default.name}»: ${r.points} оч.`);
      save(true);
    });
    const f = box.querySelector('[data-gtqadd]:not([disabled])');
    if (f) f.focus();
  }
  // бросок навыка по умолчанию (по мотивам gurps-instant-defaults): навыки библиотеки, которых нет на листе,
  // уровень — лучший из умолчаний (атрибут или навык на листе с поправкой, B173); нет умолчания — бросить нельзя
  function defRoll() {
    const c = calc(),
      have = new Set((D.skills || []).filter(s => (Number(s.points) || 0) > 0).map(s => s.name)),
      lib = ((S.lib || {}).skills || []).filter(x => !x.tech && !/@/.test(x.name) && !have.has(x.name)),
      rows = lib
        .map(x => {
          const r = G.skillLevel(D, { ...x, points: 0, specialization: x.specialization || '' }, c);
          return { x, r, ru: G.ruName(S, 's', x) || x.name };
        })
        .filter(o => o.r && o.r.lvl != null)
        .sort((a, b) => a.ru.localeCompare(b.ru, 'ru'));
    const box = G$.Rules.modal(
      HTM`<h2>Бросок по умолчанию</h2><p class="muted small">Навыки, которых нет на листе: уровень по умолчанию (Basic Set, с. 173). Поиск по-русски и по-английски.</p><input type="search" class="g-defq" placeholder="Начни печатать: Лазание, Climbing…" aria-label="Поиск навыка"><div class="g-defl"></div>`,
      'wide'
    );
    const L = box.querySelector('.g-defl'),
      q = box.querySelector('.g-defq');
    const draw = () => {
      const k = q.value.trim().toLowerCase(),
        F = rows.filter(o => !k || o.ru.toLowerCase().includes(k) || o.x.name.toLowerCase().includes(k)).slice(0, 60);
      L.innerHTML = F.length
        ? F.map(
            o =>
              HTM`<div class="g-defr"><span><b>${esc(o.ru)}</b>${o.ru !== o.x.name ? ` <small class="muted">${esc(o.x.name)}</small>` : ''}${
                o.x.reference ? ` <small class="muted">${Books.refHtml(o.x.reference)}</small>` : ''
              }</span>${R(o.ru + ' (по умолчанию)', o.r.lvl, 'skill', String(o.r.attr || '').toLowerCase())}<button type="button" class="x" data-gdefinfo="${esc(o.x.name)}" data-tip="Описание в компендиуме" aria-label="Описание в компендиуме">?</button></div>`
          ).join('')
        : '<p class="muted small">Ничего не нашлось или у навыка нет умолчания.</p>';
    };
    q.addEventListener('input', draw);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-gdefinfo]');
      if (b) G$.Rules.compendium(b.dataset.gdefinfo, 'skill', { side: true });
    });
    draw();
    q.focus();
  }
  // урон: "2d+1 cut" → бросок
  function rollDmg(str, title) {
    const m = String(str).match(/(\d+)d([+-]\d+)?(?:x(\d+))?/);
    if (!m) return toast('Не понял урон: ' + str, 'bad');
    rollAny({
      kind: 'expr',
      title: 'Урон: ' + title,
      expr: m[3] ? `(${m[1]}d6${m[2] || ''})*${m[3]}` : `${m[1]}d6${m[2] || ''}`,
      ...dmgMin(str),
      // тип и делитель брони: «Нанести» в чате считает травму по СП цели и части тела
      hurt: gurpsHurt(str, 'torso'),
      ...(C && C.id ? { cid: C.id } : {}),
    });
  }
  // поиск среди заклинаний листа: строки прячутся на месте, без перерисовки (ввод не теряет фокус)
  document.addEventListener('input', e => {
    const f = e.target.closest && e.target.closest('[data-spq]');
    if (!f) return;
    (G.spellFilter = G.spellFilter || { q: '', col: '' }).q = f.value;
    const q = f.value.trim().toLowerCase(),
      blk = f.closest('.blk');
    if (blk) blk.querySelectorAll('tr[data-grec]').forEach(r => (r.hidden = !!q && !r.textContent.toLowerCase().includes(q)));
  });
  // кнопки окон персонажа в боковой колонке листа (Tpl.rail, рядом с «Токен» и «Лавка»; аудит 5, 14.12.2026), в обоих видах:
  // книга профессий — у систем с ремеслом (caps crafts, АвПП; как «Ремесло» в меню), книга заклинаний — когда у персонажа есть
  // заклинания (как кнопка data-sbook во вкладке «Магия»)
  function railX() {
    if (!C || !C.id) return '';
    const cid = esc(C.id);
    return (
      (sysCap(S, 'crafts') && G$.ProfWin
        ? `<button type="button" class="srail-shop" data-qol="profs" data-cid="${cid}">${icon('u-alchemy')}<span>Профессии</span></button>`
        : '') +
      ((D.spells || []).length
        ? `<button type="button" class="srail-shop" data-sbook="${cid}">${icon('u-spellbook')}<span>Книга заклинаний</span></button>`
        : '')
    );
  }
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
      // вид «Инвентарь» (C.view = 'witcher'): своя вкладка и листание разделов; в режиме правки — обычный лист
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
    root.onclick = async e => {
      const b = e.target.closest('button,[data-act]');
      if (!b) return;
      if (Campaign.onClick(b, rerender)) return;
      if (G$.Conds.click(b, 'gurps4', D, () => save(true))) return;
      if (b.dataset.ptab) {
        curTab = b.dataset.ptab;
        C.lastTab = curTab;
        save(false);
        return rerender();
      }
      if (b.dataset.act === 'portrait') {
        api.imgPick().then(img => {
          if (img) {
            C.portrait = img;
            save(true);
          }
        });
        return;
      }
      if (b.dataset.gres) {
        // Shift+щелчок — шаг 5
        const [i, n0] = b.dataset.gres.split('|').map(Number),
          n = n0 * (e.shiftKey ? 5 : 1),
          r = D.res[i];
        r.v = Math.max(r.min ?? -Infinity, Math.min(r.max === '' || r.max == null ? Infinity : Number(r.max), (Number(r.v) || 0) + n));
        return save(true);
      }
      if (b.dataset.gresdel) {
        D.res.splice(Number(b.dataset.gresdel), 1);
        return save(true);
      }
      if (b.dataset.gresadd) {
        // поля — в окне, на листе только кнопка (решение автора 14.12.2026)
        askForm(
          'Новый ресурс',
          [
            { k: 'name', label: 'Название', ph: 'Например, Мана', req: true, maxlength: 30, reqMsg: 'Впиши название ресурса.' },
            {
              k: 'max',
              label: 'Максимум',
              type: 'number',
              ph: '20',
              min: 0,
              int: true,
              hint: 'Ресурс начнется полным. Пусто — без предела, начнется с 0.',
            },
            {
              k: 'th',
              label: 'Пороги',
              ph: '0: нет сил; 3: мало',
              hint: 'Подпись рядом со счетчиком: число и слово через двоеточие, пороги через точку с запятой.',
            },
          ],
          {
            check: v => {
              const bad = {};
              if ((D.res || []).some(r => String(r.name).trim().toLowerCase() === v.name.toLowerCase()))
                bad.name = 'Ресурс с таким названием уже есть.';
              if (v.th && v.th.split(';').some(p => p.trim() && !/^-?\d+(?:\.\d+)?\s*:\s*\S/.test(p.trim())))
                bad.th = 'Каждый порог пиши так: число, двоеточие, подпись. Например: 0: нет сил; 3: мало.';
              return bad;
            },
          }
        ).then(v => {
          if (!v) return;
          (D.res = D.res || []).push({ name: v.name, v: v.max ?? 0, max: v.max, min: 0, th: v.th });
          save(true);
        });
        return;
      }
      if (b.dataset.glost) {
        const [k, n] = b.dataset.glost.split('|');
        // через общий расчет раны: пороги ЕЖ и ЕУ, состояния, ярость берсерка, броски сознания и жизни; Shift+щелчок — шаг 5
        woundOut(G.hurt(S, D, Number(n) * (e.shiftKey ? 5 : 1), k === 'fpLost' ? 'fp' : ''));
        return save(true);
      }
      if (b.dataset.gdmg) return rollDmg(b.dataset.gdmg, b.dataset.gdt);
      if (b.dataset.ginj) return injuryDialog();
      if (b.dataset.spc !== undefined) {
        (G.spellFilter = G.spellFilter || { q: '', col: '' }).col = b.dataset.spc;
        return rerender();
      }
      if (b.dataset.gfright) return G$.Fright && C && G$.Fright.open([C]);
      if (b.dataset.gdrop !== undefined) {
        const it = D.equip[b.dataset.gdrop];
        it.equipped = it.equipped === false;
        toast(it.equipped ? `Поднят: ${it.name}` : `Сброшен: ${it.name} — вес не идет в нагрузку`);
        return save(true);
      }
      if (b.dataset.gtl) {
        const [i, n] = b.dataset.gtl.split('|'),
          t = D.traits[i];
        // шаблонная уровневая черта (Магичность, Запас сил…) повышается, но ниже уровня из шаблона расы или класса (lv0) не опускается
        // (решение автора 12.12.2026: черты расы и класса только прокачиваются)
        if (!t) return;
        let nx = Math.max(1, G.lv(t) + Number(n));
        if (tplFixed(t)) {
          if (t.lv0 === undefined) t.lv0 = G.lv(t);
          if (nx < tplFloor(t)) return toast('Ниже уровня, выданного расой или классом, нельзя');
          nx = Math.max(nx, tplFloor(t));
        }
        t.levels = nx;
        return save(true);
      }
      if (b.dataset.gtmv) {
        const [i, n] = b.dataset.gtmv.split('|').map(Number),
          k = i + n;
        if (k < 0 || k >= D.traits.length) return;
        [D.traits[i], D.traits[k]] = [D.traits[k], D.traits[i]];
        return save(true);
      }
      if (b.dataset.govreset) {
        delete D.over;
        return save(true);
      }
      // «Своя запись»: пустая заготовка нужного вида и окно правки со всеми полями (как в gmentor)
      if (b.dataset.gnew) return G.addCustom(S, C, b.dataset.gnew, () => save(true));
      // заклинания GURPS и АвПП — окно подбора (вкладки школ, фильтры, доступность); остальное — компендиум сбоку
      if (b.dataset.gadd === 'spell' && G$.SpellBrowse)
        return G$.SpellBrowse.open({ S, c, mode: 'add', after: () => save(true), close: () => save(true) });
      if (b.dataset.gadd) return G$.Rules.compendium('', b.dataset.gadd, { side: true });
      if (b.dataset.gdefroll) return defRoll();
      if (b.dataset.gdefinfo) return G$.Rules.compendium(b.dataset.gdefinfo, 'skill', { side: true });
      if (b.dataset.gesort) {
        // порядок предметов: по названию (как показано), категории, цене или весу; повторное нажатие ничего не ломает
        const k = b.dataset.gesort,
          nm = x => G.ruName(S, 'e', x) || x.name || '',
          num = t => Number(String(t ?? '').replace(/[^\d.]/g, '')) || 0,
          key = {
            name: nm,
            // по разделу вещи (АвПП — grp) или первой значимой метке по-русски; «АвПП» и служебные метки не в счет (аудит 4)
            cat: x => {
              const t0 = (x.tags || []).find(t => t !== 'АвПП' && !/^(UsesAmmoType|Money):/.test(t)) || '',
                ru = G$.Rules && G$.Rules.catRu ? G$.Rules.catRu(t0) : t0;
              return (x.grp || ru || '') + ' ' + nm(x);
            },
            price: x => -num(x.value),
            weight: x => -G.lbs(x.weight),
          }[k];
        D.equip.sort((x, y) => (typeof key(x) === 'number' ? key(x) - key(y) : String(key(x)).localeCompare(String(key(y)), 'ru')));
        return save(true);
      }
      if (b.dataset.gend) {
        const [id, v, n] = b.dataset.gend.split('|'),
          r = String(rollAny({ kind: 'gurps', target: Number(v), title: n + ': прийти в себя', noBasket: true })),
          raw = Number(r.split('/')[0]);
        // 3–4 — всегда успех, 17–18 — всегда провал (Basic Set, с. 348)
        if (ok3(raw, Number(v))) {
          G$.Conds.remove(D, id);
          toast(n + ' снято');
          return save(true);
        }
        return toast('Не удалось: состояние остается');
      }
      // правка на месте (режим «Редактировать»)
      if (b.dataset.gea) {
        const [k, n] = b.dataset.gea.split('|');
        D.attrs[k] = (Number(D.attrs[k]) || 0) + Number(n);
        return save(true);
      }
      // общая техника (Финт от любого навыка ближнего боя): выбор навыка для очков
      if (b.dataset.gtqgen) return techGen(b.dataset.gtqgen);
      // доступная техника (gurps-tech-auto.js) → купленная: запись в навыки персонажа с первым шагом очков
      if (b.dataset.gtqbuy) {
        const r = G$.TechAuto && G$.TechAuto.toBought(S, D, b.dataset.gtqbuy);
        if (!r) {
          const a = G$.TechAuto && G$.TechAuto.list(S, D).find(x => x.key === b.dataset.gtqbuy);
          return toast(a && a.miss.length ? `Вложить очки нельзя: нужно ${a.miss.join(', ')}` : 'Техника уже недоступна', 'bad');
        }
        (D.skills = D.skills || []).push(r);
        toast(`Техника «${G.ruName(S, 's', r) || r.name}»: ${r.points} оч.`);
        return save(true);
      }
      if (b.dataset.ges) {
        const [i, n] = b.dataset.ges.split('|'),
          sk = D.skills[i],
          p = Number(sk.points) || 0;
        // техника: вложить очки можно, только если выполнены ее требования из данных (решение автора 14.12.2026)
        const miss = sk.tech && Number(n) > 0 && G$.TechAuto ? G$.TechAuto.prereqMiss(S, D, sk.prereqs) : [];
        if (miss.length) return toast(`Вложить очки нельзя: нужно ${miss.join(', ')}`, 'bad');
        sk.points = sk.tech ? Math.max(0, p + Number(n)) : G.skillStep(sk, Number(n) > 0);
        return save(true);
      }
      if (b.dataset.gps) {
        const [i, n] = b.dataset.gps.split('|'),
          sp = D.spells[i],
          p = Number(sp.points) || 0;
        sp.points = sp.tech ? Math.max(0, p + Number(n)) : G.skillStep(sp, Number(n) > 0);
        return save(true);
      }
      if (b.dataset.geq) {
        const [i, n] = b.dataset.geq.split('|');
        D.equip[i].qty = Math.max(1, (Number(D.equip[i].qty) || 1) + Number(n));
        return save(true);
      }
      if (b.dataset.gedel) {
        const [k, i] = b.dataset.gedel.split('|');
        const x = D[k][i];
        if (!x) return;
        // черта шаблона расы или класса не убирается (решение автора 12.12.2026): меняется только вместе с расой или классом
        if (k === 'traits' && tplFixed(x)) return toast('Черту расы или класса убрать нельзя: она меняется вместе с расой или классом');
        // без вопроса: убирается сразу, вернуть — кнопкой в сообщении или Ctrl+Z (история листа)
        const nm = (k === 'equip' && G.ruName(S, 'e', x)) || x.name;
        if (k === 'equip') dropItem(x);
        else D[k].splice(Number(i), 1);
        save(true);
        toastUndo(`Убрано: «${nm}».`, () => G$.undoChar && G$.undoChar(-1));
        return;
      }
      // продажа за полцены: одна штука; последняя — вместе с обвесами, содержимое контейнера остается у персонажа
      if (b.dataset.gesell !== undefined) {
        const x = D.equip[Number(b.dataset.gesell)];
        if (!x) return;
        const last = (Number(x.qty) || 1) <= 1,
          A = last ? Inv.atts(D.equip, x) : [],
          half = [x, ...A].reduce((n, y) => n + G.priceOf(S, { ...y, qty: 1 }) * (y === x ? 1 : Number(y.qty) || 1), 0) * 0.5,
          // монеты: полцены округляется вниз до медяка (вещь за 1м продается за бесценок, за 3м — за 1м)
          sum = G.mrule(S) ? Math.floor(half * 100 + 1e-6) / 100 : half,
          nm = G.ruName(S, 'e', x) || x.name,
          fmt = v => (G.mrule(S) ? G.coins(v) : '$' + Math.round(v * 100) / 100);
        // предмет без цены продавать не за что — спрашивается, убрать ли его
        if (
          !(await askOk(
            sum > 0
              ? `Продать «${nm}»${A.length ? ' с обвесами' : ''} за ${fmt(sum)}?`
              : half > 0
                ? `Отдать «${nm}»${A.length ? ' с обвесами' : ''} за бесценок? Полцены меньше 1м, денег не прибавится.`
                : `Убрать «${nm}»${A.length ? ' с обвесами' : ''}? Цены у предмета нет, денег не прибавится.`
          ))
        )
          return;
        D.money = Math.round(((Number(D.money) || 0) + sum) * 100) / 100;
        if (last) dropItem(x);
        else x.qty = (Number(x.qty) || 1) - 1;
        toast(`Продано: ${nm}, +${fmt(sum)}`);
        return save(true);
      }
      // вкладки инвентаря, размер надписей, столбцы
      if (b.dataset.getabadd) {
        return (async () => {
          const n = String((await G$.askText('Название вкладки', 'Оружие')) || '').trim();
          if (!n) return;
          D.invTabs = [...new Set([...(D.invTabs || []), n])];
          invView().tab = n;
          save(true);
        })();
      }
      if (b.dataset.getabdel !== undefined || (e.target.dataset && e.target.dataset.getabdel !== undefined)) {
        const n = (e.target.dataset.getabdel ?? b.dataset.getabdel) || '';
        if (!(await askOk(`Убрать вкладку «${n}»? Предметы останутся во вкладке «Все».`))) return;
        D.invTabs = (D.invTabs || []).filter(t => t !== n);
        (D.equip || []).forEach(x => {
          if (x.tab === n) delete x.tab;
          if (x.tabs) x.tabs = x.tabs.filter(t => t !== n);
          if (x.tabs && !x.tabs.length) delete x.tabs;
        });
        invView().tab = '';
        return save(true);
      }
      if (b.dataset.getab !== undefined) {
        invView().tab = b.dataset.getab;
        return save(true);
      }
      if (b.dataset.geuntab !== undefined) {
        const x = D.equip[Number(b.dataset.geuntab)],
          n = invView().tab;
        if (x) {
          x.tabs = (x.tabs || (x.tab ? [x.tab] : [])).filter(t => t !== n);
          delete x.tab;
          if (!x.tabs.length) delete x.tabs;
        }
        return save(true);
      }
      if (b.dataset.gskfold !== undefined) {
        const F = skFold(),
          g = b.dataset.gskfold;
        F.has(g) ? F.delete(g) : F.add(g);
        // группы «Техник» (tq:…, в наборе — раскрытые): строки уже на месте, меняется только класс — без перерисовки листа
        if (g.startsWith('tq:')) {
          const on = F.has(g),
            tb = b.closest('tbody');
          if (tb) tb.classList.toggle('fold', !on);
          b.setAttribute('aria-expanded', String(on));
          try {
            localStorage.setItem('vtt:skfold', JSON.stringify([...F]));
          } catch (e) {
            /* без запоминания */
          }
          return;
        }
        try {
          localStorage.setItem('vtt:skfold', JSON.stringify([...F]));
        } catch (e) {
          /* без запоминания */
        }
        return save(true);
      }
      if (b.dataset.gskv) {
        D.skView = b.dataset.gskv;
        return save(true);
      }
      if (b.dataset.arslot !== undefined) {
        if (e.target.closest('[data-aroff],[data-aron]')) return;
        const V = invView(),
          k = Number(b.dataset.arslot);
        V.slot = V.slot === k ? null : k;
        return save(true);
      }
      if (b.dataset.aroff !== undefined) {
        D.equip[Number(b.dataset.aroff)].worn = false;
        return save(true);
      }
      if (b.dataset.aron) {
        const L = D.equip,
          [i] = b.dataset.aron.split('|').map(Number),
          x = L[i];
        if (!x) return;
        // снимается то, что закрывает только места нового предмета (gurps-wear.js, общее с видом «Инвентарь»)
        Wear.wear(G, L, x);
        invView().slot = null;
        toast('Надето: ' + (G.ruName(S, 'e', x) || x.name));
        return save(true);
      }
      if (b.dataset.gedet !== undefined) {
        const L = D.equip,
          a = L[Number(b.dataset.gedet)],
          p = a && Inv.parent(L, a);
        if (!a) return;
        delete a.att;
        a.inside = p ? p.inside || '' : '';
        if (p) {
          L.splice(L.indexOf(a), 1);
          L.splice(L.indexOf(p) + 1, 0, a);
        }
        toast('Снято: ' + (G.ruName(S, 'e', a) || a.name) + '. Надеть обратно — перетащить на оружие');
        return save(true);
      }
      if (G.Purse && G.Purse.click(b, S, C, save)) return;
      if (b.dataset.gegrp) {
        const V = invView(),
          k = b.dataset.gegrp;
        V.exp = (V.exp || []).includes(k) ? V.exp.filter(x => x !== k) : [...(V.exp || []), k];
        return save(true);
      }
      if (b.dataset.gefs) {
        invView().fs = b.dataset.gefs;
        return save(true);
      }
      if (b.dataset.gecols) {
        invView().cols = Number(b.dataset.gecols);
        return save(true);
      }
      if (b.dataset.gcov !== undefined) {
        const s = D.skills[Number(b.dataset.gcov)];
        if (!s) return;
        return (async () => {
          const v = await G$.askText(
            'Какие навыки заполняет (через запятую, английские названия как в требованиях: Naturalist, Biology…)',
            (s.covers || []).join(', ')
          );
          if (v == null) return;
          s.covers = v
            .split(/[,;]/)
            .map(x => x.trim())
            .filter(Boolean);
          save(true);
        })();
      }
      if (b.dataset.gneed) {
        const n = Number(b.dataset.gneed) || 0;
        if (!n || !(await askOk(`Не хватает ${n} оч. Добавить их в «Заработано»?`, 'Добавить'))) return;
        G.grantPts(D, n, 'Прокачка: не хватало очков');
        toast(`В «Заработано» добавлено ${n} оч.`);
        return save(true);
      }
      if (b.dataset.gpts) {
        // малое окно у кнопки: число и причина в одном месте; журнал выдач — под «Подробнее»
        const log = Array.isArray(D.ptsLog) ? D.ptsLog : [],
          box = G$.Rules.pop(
            HTM`<h2>Выдать очки</h2><div class="pop-g"><label class="f">Сколько<input type="number" step="1" data-gpn value="" placeholder="впиши число"></label>              <label class="f">За что<input data-gpw value="Заработано" maxlength="80"></label></div>
            <div class="row gap pop-act"><button type="button" class="btn" data-gpok="1">${icon('check')}Выдать</button><span class="small muted">сейчас осталось ${calc().pts.left}</span></div>${G$.Improve ? G$.Improve.html(D, (C && C.name) || '') : ''}${
              log.length
                ? `<details class="pop-more"><summary>Подробнее: журнал выдач (${log.length})</summary><ul class="pop-log">${log
                    .slice()
                    .reverse()
                    .map(
                      x =>
                        `<li><b>${x.pts > 0 ? '+' : ''}${esc(String(x.pts))}</b> ${esc(x.why || '')}<small>${esc(String(x.when || '').slice(0, 10))}</small></li>`
                    )
                    .join('')}</ul></details>`
                : ''
            }`
          );
        // число не вписано заранее: пустое поле — ничего не выдается; до записи — подтверждение «кому и сколько»
        box.addEventListener('click', async ev => {
          if (!ev.target.closest('[data-gpok]')) return;
          const n = PtsGrant.num($('[data-gpn]', box).value),
            why = $('[data-gpw]', box).value.trim() || 'Заработано';
          if (!n) return toast('Впиши, сколько очков выдать (не ноль)', 'bad');
          const who = { name: (C && C.name) || 'Персонаж', system: (C && C.system) || 'gurps4', data: D };
          if (!(await askOk(PtsGrant.confirmText([who], n, why), 'Выдать'))) return;
          G$.Rules.close();
          G.grantPts(D, n, why);
          toast(`Очки: ${n > 0 ? '+' : ''}${n} — ${why}`);
          if (G$.CampLog) G$.CampLog.add('xp', `${why}: ${n > 0 ? '+' : ''}${n} — ${who.name}`, { each: n, who: [who.name] });
          save(true);
        });
        return;
      }
      if (b.dataset.gfadd) {
        (C.facts = C.facts || []).push({ k: '', v: '' });
        return save(true);
      }
      if (b.dataset.gfdel !== undefined) {
        C.facts.splice(Number(b.dataset.gfdel), 1);
        return save(true);
      }
    };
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
  // вид листа «Старый» (с вкладками) или «Новый» (C.view = 'witcher'). Выбирается только во вкладке «Макет» (app.js → layoutTab,
  // «Вид листа» над «Готовыми макетами») и из меню («Персонаж» → «Инвентарь»); на листе переключателя нет (решения автора 14.12.2026)
  function setView(c, v) {
    if (!c) return;
    if (v) {
      c.view = v;
      c.lastTab = WInv.INV;
    } else {
      delete c.view;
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

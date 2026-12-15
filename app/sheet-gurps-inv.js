import { HTM, Inv, esc, icon, toast, escLayer } from './util.js';
import { G$ } from './reg.js';
import { icoSrc } from './icons.js';
import { gearOf, MATS, PARTS } from './gurps-gear-kind.js';
import { Wear } from './gurps-wear.js';
import './wv-icons.js';
import { Limbs } from './gurps-limbs.js';
// Лист GURPS и АвПП, вид «Инвентарь» в духе инвентаря «Ведьмака 3» (решение автора 13.12.2026): сверху деньги, нагрузка и очки,
// листание разделов листа «◀ … ▶»; слева сетка вещей с фильтрами и контейнерами, в центре манекен по расе и полу или свой арт
// в полный рост (C.fullArt), вокруг слоты; справа подсказка предмета и главные числа. Вид выбирается у персонажа (C.view = 'witcher')
// во вкладке «Макет» («Вид листа»: «Старый / Новый», GSheet.setView), по умолчанию старый. Новых данных у предметов нет: надеть и снять — прежние поля worn, equipped, stored и inside
// (броня — общим Wear.wear из gurps-wear.js, как кукла брони).
// VTT Workshop © Sardor Isakhodjaev

// вкладка вида «Инвентарь» среди вкладок листа
const INV = '__inv';
// вкладка макета «Снаряжение» (только блок снаряжения, с нагрузкой и героем) — дубль «Инвентаря»: в этом виде ее нет.
// Страница «одним листом» со всеми блоками остается
const GEAR_ONLY = new Set(['gurps.equip', 'gurps.enc', 'gurps.hero']);
const gearPage = p => {
  const T = (p.items || []).map(x => x.type);
  return T.includes('gurps.equip') && T.every(x => GEAR_ONLY.has(x));
};
// слоты: сторона (l — слева от манекена, r — справа, b — под ним), вид предметов, части тела брони (ключи СП GURPS)
const SLOTS = [
  { k: 'rh', n: 'Правая рука', side: 'l', kind: 'melee', ic: 'wv-sword' },
  { k: 'lh', n: 'Левая рука', side: 'l', kind: 'off', ic: 'wv-shield' },
  { k: 'rng', n: 'Дальнобойное', side: 'l', kind: 'rng', ic: 'wv-bow' },
  { k: 'ammo', n: 'Боеприпасы', side: 'l', kind: 'ammo', ic: 'wv-quiver' },
  { k: 'neck', n: 'Шея', side: 'l', kind: 'neck', P: ['neck'], ic: 'wv-neck' },
  { k: 'ring1', n: 'Кольцо 1', side: 'l', kind: 'ring', ic: 'wv-ring' },
  { k: 'ring2', n: 'Кольцо 2', side: 'l', kind: 'ring', ic: 'wv-ring' },
  { k: 'head', n: 'Голова', side: 'r', kind: 'armor', P: ['skull', 'face', 'eye'], ic: 'wv-head' },
  { k: 'body', n: 'Тело', side: 'r', kind: 'armor', P: ['torso', 'vitals', 'groin'], ic: 'wv-body' },
  { k: 'cloak', n: 'Плащ', side: 'r', kind: 'cloak', ic: 'wv-cloak' },
  { k: 'arms', n: 'Руки', side: 'r', kind: 'armor', P: ['arm'], ic: 'wv-arms' },
  { k: 'hands', n: 'Кисти', side: 'r', kind: 'armor', P: ['hand'], ic: 'wv-hands' },
  { k: 'legs', n: 'Ноги', side: 'r', kind: 'armor', P: ['leg'], ic: 'wv-legs' },
  { k: 'feet', n: 'Ступни', side: 'r', kind: 'armor', P: ['foot'], ic: 'wv-feet' },
  { k: 'belt', n: 'Пояс', side: 'b', kind: 'belt', ic: 'wv-belt' },
  { k: 'bags', n: 'Сумки', side: 'b', kind: 'bag', ic: 'wv-bag' },
];
const SLOT = Object.fromEntries(SLOTS.map(s => [s.k, s]));
// фильтры сетки
const FILTERS = [
  ['', 'Все', 'wv-all'],
  ['weap', 'Оружие', 'wv-sword'],
  ['armor', 'Броня', 'wv-body'],
  ['cons', 'Расходники', 'wv-potion'],
  ['mat', 'Материалы', 'wv-mat'],
  ['misc', 'Прочее', 'wv-misc'],
];
const BELT = 4;
// уровни нагрузки — по русскому изданию «GURPS 4е», с. 17 (таблица «Базового груза и Нагрузки»; «Сверхтяжелая» — как в тексте, с. 355)
const ENC_RU = ['нет', 'легкая', 'средняя', 'тяжелая', 'сверхтяжелая'];
// названия частей тела в подсказке — как у фильтров лавки (gurps-gear-kind.js PARTS)
const locRu = l => (PARTS.find(([, , L]) => L.includes(l)) || [])[1] || l;
// свой арт — только файлом или из данных приложения (ссылки из интернета не показываются, как у портрета)
const okArt = v => typeof v === 'string' && /^(vttimg:|data:image\/|assets\/|systems\/)/.test(v);

// деньги и вес с уровнем нагрузки — верхняя строка вида «Инвентарь» и окна профессий (prof-win.js)
const wvMoney = (G, S, D) =>
  G.mrule(S)
    ? G.coins(Number(D.money) || 0)
    : '$' + (Math.round(((Number(D.money) || 0) + (G.Purse ? G.Purse.sum(D) : 0)) * 100) / 100).toLocaleString('ru-RU');
function wvLoad(G, S, D, c) {
  const lim = c.bl * [1, 2, 3, 6, 10][Math.min(4, c.enc)];
  return `<span class="wv-tb${c.enc >= 3 ? ' bad' : ''}" data-tip="Вес с собой и предел текущей нагрузки (Basic Set, с. 17): базовый груз ${esc(
    G.wf(S, D, c.bl)
  )} × 1, 2, 3, 6, 10">${icon('u-weight')}<b>${esc(G.wf(S, D, c.wt ?? 0))}</b><small>/ ${esc(G.wf(S, D, lim))}</small><small>нагрузка: ${ENC_RU[c.enc]} (${c.enc})${
    c.enc ? `, ход ×${String([1, 0.8, 0.6, 0.4, 0.2][c.enc]).replace('.', ',')}` : ''
  }</small></span>`;
}
function makeGInv(X) {
  // выбранный предмет (подсказка закреплена), открытое окно слота, раскрыт ли кошелек
  let sel = -1,
    popK = '',
    // открытое окно состояния частей тела (ключ плитки «СП по частям тела»: arm, hand, leg…)
    limbK = '',
    moneyOpen = false,
    drag = null,
    // чей лист: выбранный предмет и открытый слот не переходят к другому персонажу
    who = null;
  const on = () => !!X.C && X.C.view === 'witcher';
  // признаки предметов: вид для фильтра, подходящие слоты, что сейчас надето
  function kit() {
    const G = X.G,
      S = X.S,
      D = X.D,
      L = (D.equip = D.equip || []);
    const nm = e => G.ruName(S, 'e', e) || e.name || 'предмет',
      txt = e => [...(e.tags || []), e.grp || '', e.name || '', e.ru || '', e.en || ''].join(' '),
      W = e => e.weapons || [],
      hasDR = e => (G.eqx(e).dr || []).length > 0,
      cats = e => X.invCatOf(e),
      rngW = w => !!(w.ranged || (w.range && !w.reach)),
      isShield = e =>
        Number(G.eqx(e).db) > 0 ||
        (e.tags || []).some(t => /^shield$/i.test(t)) ||
        // «щит» с начала слова (не «зелье защиты»); подвеска «…Щита» и чары — не щит
        (/(^|[^а-яё])щит|\bshield\b|баклер|buckler/i.test(`${e.name} ${e.ru || ''}`) &&
          !/подвеск|pendant|амулет|amulet|зель|potion|чары|enchant/i.test(`${e.name} ${e.ru || ''} ${e.en || ''}`)),
      isRanged = e => W(e).length > 0 && W(e).every(rngW),
      isWeap = e => W(e).length > 0,
      isBox = e => Inv.isBox(L, e) && !Inv.isAtt(L, e),
      isAmmo = e => !isWeap(e) && cats(e).includes('Боеприпасы'),
      isQuiver = e => {
        const K = isBox(e) ? Inv.kids(L, e).filter(k => !k.att) : [];
        return K.length > 0 && K.every(isAmmo);
      },
      isRing = e => !hasDR(e) && !isBox(e) && /\bring\b|кольц|перстен/i.test(`${e.name} ${e.ru || ''} ${e.en || ''}`),
      isNeck = e =>
        !isBox(e) &&
        (/amulet|necklace|pendant|talisman|амулет|ожерел|подвеск|медальон|кулон|талисман|оберег/i.test(
          `${e.name} ${e.ru || ''} ${e.en || ''}`
        ) ||
          Wear.locsOf(G, e).has('neck')),
      isCloak = e => !isBox(e) && /cloak|cape|mantle|плащ|накидк|мантия|пелерин/i.test(`${e.name} ${e.ru || ''} ${e.en || ''}`),
      isCons = e =>
        !isWeap(e) &&
        !isBox(e) &&
        // вид — по своей метке или концу группы («Снаряжение и зелья / Снаряжение» — не зелье), иначе по названию
        ((e.tags || []).some(t => /^(Зелья и эликсиры|Еда|Напитки|Перевязка|Medical Gear|Food|Drink)$/i.test(t)) ||
          /\/\s*(Зелья и эликсиры|Еда|Напитки|Перевязка)\s*$/i.test(e.grp || '') ||
          /\b(potion|elixir|ointment|food|ration|drink|oil|poison|grenade|bomb|scroll|bandage)\b|зель|эликсир|мазь|снадоб|(^|[^а-яё])(еда|яд|паек)|напит|пищ|масл|ядов|бомб|гранат|свит|настойк|отвар|бинт/i.test(
            `${e.name || ''} ${e.ru || ''} ${e.en || ''}`
          )),
      isMat = e =>
        !isWeap(e) &&
        !hasDR(e) &&
        /сырье|ингредиент|ресурс|материал|material|ingot|слит|руда|\bore\b|шкур|hide|herb|трав[аы]|ткань|cloth|нит[ки]|thread|кристалл|crystal|эссенц|essence|пыль|dust|reagent|реагент|древесин|lumber/i.test(
          txt(e)
        );
    const catOf = e =>
      isWeap(e) || isAmmo(e)
        ? 'weap'
        : hasDR(e) ||
            isShield(e) ||
            isRing(e) ||
            isNeck(e) ||
            isCloak(e) ||
            /armor|helmet|headgear|gloves|footwear|доспех|брон|шлем|перчат|обувь|сапог|ботин/i.test(txt(e))
          ? 'armor'
          : isCons(e)
            ? 'cons'
            : isMat(e)
              ? 'mat'
              : 'misc';
    const live = e => !e.destroyed && !e.disabled && Inv.carried(L, e, 'equipped') && !e.stored,
      worn = e => live(e) && !Inv.isAtt(L, e) && Inv.worn(L, e),
      atHand = e => live(e) && !Inv.isAtt(L, e) && !Inv.inBox(L, e);
    // что в каком слоте. Руки: отметка вещи hand ('r' — правая, 'l' — левая; ставят слоты рук, решение автора 13.12.2026);
    // без отметки (прежние персонажи, «надето» в обычном листе) — по порядку в инвентаре: щит — в левую, оружие — в свободную
    const fill = () => {
      const all = L.filter(e => !Inv.isAtt(L, e)),
        wornW = all.filter(e => worn(e) && isWeap(e) && !isBox(e)),
        inH = all.filter(e => worn(e) && !isBox(e) && (isShield(e) || (isWeap(e) && !isRanged(e)))),
        rng = wornW.filter(e => isRanged(e) && !isShield(e)),
        rings = all.filter(e => worn(e) && isRing(e)),
        m = {};
      let rh = inH.find(e => e.hand === 'r' && !isShield(e)),
        lh = inH.find(e => e.hand === 'l' && e !== rh);
      const free = () => inH.filter(e => e !== rh && e !== lh && e.hand !== 'r' && e.hand !== 'l');
      if (!lh) lh = free().find(isShield);
      if (!rh) rh = free().find(e => !isShield(e));
      if (!lh) lh = free()[0];
      m.rh = rh ? [rh] : [];
      m.lh = lh ? [lh] : [];
      m.rng = rng.slice(0, 1);
      m.ammo = all.filter(e => atHand(e) && (isAmmo(e) || isQuiver(e)));
      m.neck = all.filter(e => worn(e) && isNeck(e));
      m.cloak = all.filter(e => worn(e) && isCloak(e));
      m.ring1 = rings.slice(0, 1);
      m.ring2 = rings.slice(1, 2);
      const arm = Wear.wornArmor(G, L).filter(e => !e.destroyed && !e.disabled && !e.stored && !isShield(e) && !isCloak(e));
      SLOTS.filter(s => s.kind === 'armor').forEach(s => (m[s.k] = arm.filter(e => Wear.covers(G, e, s.P))));
      m.belt = all.filter(e => atHand(e) && isCons(e));
      m.bags = all.filter(e => isBox(e) && !Inv.inBox(L, e) && !isQuiver(e) && e.equipped !== false);
      // в руках сверх слотов (третий меч): видно подсказкой у рук
      m.more = [...inH.filter(e => e !== rh && e !== lh), ...rng.slice(1)];
      return m;
    };
    const fits = (s, e) => {
      if (!e || Inv.isAtt(L, e) || e.destroyed) return false;
      switch (s.kind) {
        case 'melee':
          return isWeap(e) && !isShield(e) && !isRanged(e);
        case 'off':
          return isShield(e) || (isWeap(e) && !isRanged(e));
        case 'rng':
          return isRanged(e) && !isShield(e);
        case 'ammo':
          return isAmmo(e) || isQuiver(e);
        case 'neck':
          return isNeck(e);
        case 'cloak':
          return isCloak(e);
        case 'ring':
          return isRing(e);
        case 'armor':
          return !isShield(e) && !isCloak(e) && Wear.covers(G, e, s.P);
        case 'belt':
          return isCons(e);
        case 'bag':
          return isBox(e) && !Inv.inBox(L, e) && !isQuiver(e);
      }
      return false;
    };
    return { G, S, D, L, nm, W, hasDR, isShield, isRanged, isBox, isAmmo, isQuiver, isCons, catOf, live, worn, atHand, fill, fits };
  }
  // слот, куда предмет встает по двойному щелчку или «Надеть» в подсказке: сначала свободный подходящий
  const slotFor = (K, F, e) => {
    const ok = SLOTS.filter(s => K.fits(s, e));
    return ok.find(s => !(F[s.k] || []).length) || ok[0] || null;
  };
  const inSlot = (F, e) => SLOTS.find(s => (F[s.k] || []).includes(e)) || null;

  // ---------- действия ----------
  function equip(K, s, e) {
    const { G, L, D, S } = K,
      F = K.fill(),
      cur = (F[s.k] || []).filter(y => y !== e);
    switch (s.kind) {
      case 'melee':
      case 'off':
      case 'rng':
      case 'ring':
        cur.forEach(y => ((y.worn = false), delete y.hand));
        Wear.takeOut(L, e);
        e.worn = true;
        // рука — у вещи: остается там, куда положили (сохраняется, уходит по сети и в GCS — third_party.vtt.hand)
        if (s.kind === 'melee') e.hand = 'r';
        else if (s.kind === 'off') e.hand = 'l';
        break;
      case 'armor':
        Wear.wear(G, L, e);
        break;
      case 'neck':
      case 'cloak':
        if (K.hasDR(e)) Wear.wear(G, L, e);
        else {
          cur.filter(y => !K.hasDR(y)).forEach(y => (y.worn = false));
          Wear.takeOut(L, e);
          e.worn = true;
        }
        break;
      case 'ammo':
      case 'belt':
        Wear.takeOut(L, e);
        e.inside = '';
        break;
      case 'bag':
        e.equipped = true;
        delete e.stored;
        break;
    }
    toast(
      `${s.kind === 'belt' ? 'На поясе' : s.kind === 'bag' ? 'Ношу' : s.kind === 'ammo' ? 'Под рукой' : 'Надето'}: ${K.nm(e)} (${s.n.toLowerCase()})`
    );
    // руки: правила предупреждают, но не мешают (gurps-hands.js)
    const h = G$.Hands && ['melee', 'off', 'rng'].includes(s.kind) ? G$.Hands.handsOf(D, S) : null;
    if (h && h.over) toast(`Рук не хватает: в руках ${h.total} из ${h.arms}`, 'bad');
    return true;
  }
  function unequip(K, s, e) {
    const { L } = K;
    if (s.kind === 'belt' || s.kind === 'ammo') {
      const bags = L.filter(b => b !== e && K.isBox(b) && !Inv.inBox(L, b) && Inv.carried(L, b, 'equipped')),
        bag = (K.isAmmo(e) && bags.find(K.isQuiver)) || bags.find(b => !K.isQuiver(b));
      if (!bag) return (toast('Убрать некуда: нет сумки или рюкзака с собой', 'bad'), false);
      e.inside = Inv.id(bag);
      bag.box = true;
      toast(`Убрано в «${K.nm(bag)}»: ${K.nm(e)}`);
      return true;
    }
    if (s.kind === 'bag') {
      e.equipped = false;
      toast(`Сброшен: ${K.nm(e)} — вес не идет в нагрузку`);
      return true;
    }
    e.worn = false;
    delete e.hand;
    toast('Снято: ' + K.nm(e));
    return true;
  }
  // перенести в раздел сетки: «С собой», контейнер или «Не с собой» (как перетаскивание в обычном виде)
  function moveTo(K, e, zone) {
    const { L } = K;
    if (zone === 'away') {
      e.equipped = false;
      e.worn = false;
      e.inside = '';
      toast('Не с собой: ' + K.nm(e));
      return true;
    }
    if (zone === 'self') {
      e.equipped = true;
      delete e.stored;
      e.inside = '';
      return true;
    }
    const bx = L.find(x => Inv.id(x) === zone);
    if (!bx || bx === e) return false;
    for (let y = bx, n = 0; y && n < 8; y = Inv.parent(L, y), n++)
      if (y === e) return (toast('Нельзя положить контейнер в самого себя', 'bad'), false);
    e.inside = zone;
    bx.box = true;
    // вещь, убранная в сумку, снимается (кольцо в рюкзаке не надето)
    if (e.worn === true) e.worn = false;
    toast(`В «${K.nm(bx)}»: ${K.nm(e)}`);
    return true;
  }
  const commit = () => X.save(true);

  // ---------- разметка ----------
  const pic = (K, e) =>
    e.icon && !/\.svg$/i.test(e.icon) && !/^systems\//.test(e.icon)
      ? `<img class="g-ic g-art" src="${icoSrc(e.icon)}" alt="">`
      : K.G.iconOf(K.S, 'e', e) || icon('u-inventory');
  const drv = (K, gl) => K.G.drGcs(K.D, gl, '') + (gl === 'skull' ? 2 : 0);
  function cell(K, F, e, opt = {}) {
    const i = K.L.indexOf(e),
      q = Inv.qty(e),
      s = inSlot(F, e);
    return HTM`<span class="wv-cell${s ? ' on' : ''}${sel === i ? ' sel' : ''}${K.live(e) ? '' : ' off'}" role="button" tabindex="${opt.tab ? 0 : -1}" data-wvi="${i}" data-grec="e|${i}" draggable="true" aria-label="${esc(
      K.nm(e) + (q !== 1 ? `, ${q} шт.` : '') + (s ? `, ${s.n.toLowerCase()}` : '')
    )}" data-tip="${esc(K.nm(e))}">${pic(K, e)}${q !== 1 ? `<b class="wv-q">${q}</b>` : ''}${s ? '<i class="wv-eq" aria-hidden="true"></i>' : ''}</span>`;
  }
  function gridHtml(K, F) {
    const { L } = K,
      V = X.invView(),
      f = FILTERS.some(([k]) => k === V.wvf) ? V.wvf : '',
      // поиск по названию и заметкам (то же поле V.q, что у прежнего списка «Снаряжение»)
      q = String(V.q || '')
        .trim()
        .toLowerCase(),
      inQ = e => !q || `${K.nm(e)} ${e.name || ''} ${e.notes || ''}`.toLowerCase().includes(q),
      shown = e => !Inv.isAtt(L, e) && (!f || K.catOf(e) === f) && inQ(e),
      topL = L.filter(e => !Inv.inBox(L, e) && !Inv.isAtt(L, e)),
      self = topL.filter(e => !K.isBox(e) && e.equipped !== false && !e.stored),
      away = topL.filter(e => !K.isBox(e) && (e.equipped === false || e.stored)),
      boxes = L.filter(e => K.isBox(e)),
      wOf = e => K.G.lbs(e.weight) * Inv.qty(e),
      wIn = b => Inv.kids(L, b).reduce((n, k) => n + wOf(k) + wIn(k), 0);
    let first = true;
    const blk = (zone, title, info, items, cls = '') => {
      const vis = items.filter(shown);
      if ((f || q) && !vis.length) return '';
      return HTM`<section class="wv-blk${cls}" data-wvzone="${esc(zone)}" aria-label="${esc(title)}"><h4><span>${esc(title)}</span>${info ? `<small>${info}</small>` : ''}</h4>\
        <div class="wv-grid">${
          vis.length
            ? vis
                .map(e => {
                  const t = first && (sel < 0 || L.indexOf(e) === sel);
                  if (t) first = false;
                  return cell(K, F, e, { tab: t || L.indexOf(e) === sel });
                })
                .join('')
            : '<p class="wv-empty">Пусто: перетащи сюда предмет</p>'
        }</div></section>`;
    };
    // у каждой вкладки — вес и число того, что идет в нагрузку (с собой и в несомых контейнерах, с количеством; сами
    // контейнеры — в «Прочем»); у «Все» — общий вес
    const carried = L.filter(e => !Inv.isAtt(L, e) && K.live(e)),
      tw = k => carried.filter(e => !k || K.catOf(e) === k),
      wSum = A => A.reduce((n, e) => n + wOf(e), 0);
    const filt = HTM`<div class="wv-filt" role="toolbar" aria-label="Фильтр вещей">${FILTERS.map(([k, n, ic]) => {
      const A = tw(k),
        w = K.G.wf(K.S, K.D, wSum(A));
      return `<button type="button" class="wv-f${f === k ? ' on' : ''}" data-wvf="${k}" data-wvfw="${k}" aria-pressed="${f === k}" aria-label="${esc(
        `${n}: ${w}, предметов ${A.length}`
      )}">${icon(ic)}<span>${n}</span><small class="wv-fw"><b>${esc(w)}</b><i> · ${A.length}</i></small></button>`;
    }).join('')}</div>`;
    return HTM`<section class="wv-inv" aria-label="Вещи персонажа">${filt}<div class="wv-blks">${[
      blk(
        'self',
        'С собой',
        K.G.wf(
          K.S,
          K.D,
          self.reduce((n, e) => n + wOf(e), 0)
        ),
        self
      ),
      ...boxes.map(b =>
        blk(
          Inv.id(b),
          K.nm(b),
          `${K.G.wf(K.S, K.D, wIn(b))}${Inv.carried(L, b, 'equipped') ? '' : ' · сброшено'}`,
          Inv.kids(L, b).filter(k => !k.att),
          Inv.carried(L, b, 'equipped') ? ' box' : ' box off'
        )
      ),
      away.length ? blk('away', 'Не с собой', 'не идет в нагрузку', away, ' away') : '',
    ].join('')}${
      !L.length
        ? '<p class="wv-empty">Вещей пока нет. Добавь их из компендиума (Ctrl+Q) или в лавке.</p>'
        : q && !L.some(shown)
          ? '<p class="wv-empty">Ничего не найдено.</p>'
          : ''
    }</div></section>`;
  }
  function slotHtml(K, F, s) {
    const it = F[s.k] || [],
      open = popK === s.k;
    if (s.kind === 'belt' || s.kind === 'bag') {
      const n = s.kind === 'belt' ? BELT : Math.max(2, Math.min(4, it.length + 1));
      return HTM`<div class="wv-slot wide${it.length ? ' on' : ''}${open ? ' open' : ''}" data-wvslot="${s.k}"><span class="wv-sl">${s.n}</span><div class="wv-cells">${Array.from(
        { length: n },
        (_, j) =>
          it[j]
            ? `<button type="button" class="wv-cell on" data-wvopen="${s.k}" data-wvi="${K.L.indexOf(it[j])}" data-wvfrom="${s.k}" draggable="true"${s.kind === 'bag' ? ` data-wvzone="${esc(Inv.id(it[j]))}"` : ''} aria-haspopup="menu" aria-label="${esc(`${s.n}: ${K.nm(it[j])}${Inv.qty(it[j]) !== 1 ? ', ' + Inv.qty(it[j]) + ' шт.' : ''}. Выбрать`)}">${pic(K, it[j])}${Inv.qty(it[j]) !== 1 ? `<b class="wv-q">${Inv.qty(it[j])}</b>` : ''}</button>`
            : `<button type="button" class="wv-cell empty" data-wvopen="${s.k}" aria-haspopup="menu" aria-label="${esc(s.n)}: свободно. Выбрать предмет">${icon(s.ic)}</button>`
      ).join('')}${it.length > n ? `<small class="wv-more">+${it.length - n}</small>` : ''}</div>${open ? popHtml(K, F, s) : ''}</div>`;
    }
    const e = it[0],
      dr = s.kind === 'armor' ? drv(K, s.P[0]) : null,
      lz = s.kind === 'armor' ? Limbs.zoneState(K.D, s.P[0]) : null,
      lb =
        lz && lz.st
          ? `<i class="wv-lb st-${lz.st}" aria-hidden="true">${s.P[0] === 'skull' ? 'глаз ' : ''}${Limbs.stShort(lz.st)}</i>`
          : '',
      more = s.k === 'lh' && F.more.length ? F.more : [];
    return HTM`<div class="wv-slot${e ? ' on' : ''}${open ? ' open' : ''}" data-wvslot="${s.k}"><button type="button" class="wv-cell${e ? ' on' : ' empty'}" data-wvopen="${s.k}"${
      e ? ` data-wvi="${K.L.indexOf(e)}" data-wvfrom="${s.k}" draggable="true"` : ''
    } aria-haspopup="menu" aria-expanded="${open}" aria-label="${esc(
      `${s.n}: ${e ? it.map(K.nm).join(', ') : 'пусто'}${dr != null ? ', СП ' + dr : ''}${lz && lz.st ? ', ' + limbSay(K, lz) : ''}. Выбрать`
    )}">${e ? pic(K, e) : icon(s.ic)}${lb}${it.length > 1 ? `<b class="wv-q">${it.length}</b>` : ''}${dr ? `<b class="wv-dr" data-tip="СП">${dr}</b>` : ''}</button><span class="wv-sl">${s.n}${
      more.length ? ` <small class="wv-warn" data-tip="${esc('Еще в руках: ' + more.map(K.nm).join(', '))}">+${more.length}</small>` : ''
    }</span>${open ? popHtml(K, F, s) : ''}</div>`;
  }
  function popHtml(K, F, s) {
    const cur = F[s.k] || [],
      cand = K.L.filter(e => K.fits(s, e) && !cur.includes(e)),
      verb =
        s.kind === 'belt'
          ? 'На пояс'
          : s.kind === 'bag'
            ? 'Поднять'
            : s.kind === 'ammo'
              ? 'Под руку'
              : cur.length
                ? 'Заменить на'
                : 'Надеть',
      off = s.kind === 'belt' || s.kind === 'ammo' ? 'Убрать в сумку' : s.kind === 'bag' ? 'Сбросить' : 'Снять';
    return HTM`<div class="wv-pop" role="menu" aria-label="${esc(s.n)}">${cur
      .map(
        e =>
          `<button type="button" role="menuitem" data-wvoff="${s.k}|${K.L.indexOf(e)}">${pic(K, e)}<span>${off}: ${esc(K.nm(e))}</span></button>`
      )
      .join('')}${cand
      .map(
        e =>
          `<button type="button" role="menuitem" class="add" data-wvon="${s.k}|${K.L.indexOf(e)}">${pic(K, e)}<span>${verb}: ${esc(K.nm(e))}${
            K.live(e) ? '' : ' <small>(не с собой)</small>'
          }</span></button>`
      )
      .join(
        ''
      )}${cur.length || cand.length ? '' : '<p class="wv-empty">В инвентаре нет ничего для этого места</p>'}<button type="button" role="menuitem" class="wv-x" data-wvclose="1">Закрыть</button></div>`;
  }
  // кнопки окон персонажа в самом виде (решение автора 14.12.2026: «это в инвентаре тоже быть должно»): токен, лавка, а
  // профессии и книга заклинаний — там же, где их показывает боковая колонка листа (rail из sheet-gurps.js railX)
  // На широком окне справа видна сама боковая колонка с теми же кнопками — тогда у фигуры их не видно (sheet-witcher.css, 15.12.2026)
  function actsHtml(rail = '') {
    const U = G$.UI || {},
      cid = esc((X.C && X.C.id) || ''),
      b = (attr, ic, n) => `<button type="button" class="wv-act" ${attr}>${icon(ic)}<span>${n}</span></button>`;
    if (!cid) return '';
    return `<nav class="wv-acts" aria-label="Окна персонажа">${b('data-tokgo="1"', 'wv-token', 'Токен')}${
      U.shop ? b('data-shopgo="1"', 'wv-shop', 'Лавка') : ''
    }${/data-qol="profs"/.test(rail) ? b(`data-qol="profs" data-cid="${cid}"`, 'wv-craft', 'Профессии') : ''}${
      /data-sbook=/.test(rail) ? b(`data-sbook="${cid}"`, 'wv-book', 'Книга заклинаний') : ''
    }</nav>`;
  }
  function heroHtml(K, F, rail = '') {
    const C = X.C,
      own = okArt(C.fullArt),
      art = own ? C.fullArt : K.G.dollArt(C),
      g = K.G.genderOf(C),
      side = sd =>
        SLOTS.filter(s => s.side === sd)
          .map(s => slotHtml(K, F, s))
          .join('');
    return HTM`<section class="wv-hero" aria-label="Надетое">\
      <div class="wv-col l">${side('l')}</div>\
      <figure class="wv-doll${own ? ' own' : ''}"><img class="wv-pic" src="${esc(art)}" data-fb="assets/doll/human-${g}.webp" alt="${esc(
        own ? 'Арт персонажа в полный рост' : `Манекен: ${g === 'f' ? 'женщина' : 'мужчина'}`
      )}" draggable="false">\
      <figcaption><b>${esc(C.name || 'Без имени')}</b>${K.D.raceName ? `<small>${esc(K.D.raceName)}</small>` : ''}${limbLine(K)}</figcaption>\
      ${actsHtml(rail)}<div class="wv-art"><button type="button" class="wv-ab" data-wvart="up" data-tip="Картинка персонажа в полный рост вместо манекена">${icon('u-upload')}<span>${
        own ? 'Заменить арт' : 'Загрузить арт'
      }</span></button>${own ? `<button type="button" class="wv-ab" data-wvart="off">${icon('u-close')}<span>Убрать арт</span></button>` : ''}</div></figure>\
      <div class="wv-col r">${side('r')}</div>\
      <div class="wv-bot">${side('b')}</div></section>`;
  }
  // подсказка предмета: название, вид, урон и СП, вес, цена, качество, материал, описание; «Надеть»/«Снять»
  function tipHtml(K, F, e) {
    if (!e) return '<div class="wv-tip empty" id="wv-tip"><p>Наведи на предмет или выбери его: здесь появятся его свойства.</p></div>';
    const { G, S, D, L } = K,
      i = L.indexOf(e),
      s = inSlot(F, e),
      to = s ? null : slotFor(K, F, e),
      WC = G.weapons(D, X.calc()),
      kind = { weap: 'Оружие', armor: 'Броня', cons: 'Расходник', mat: 'Материал', misc: 'Прочее' }[K.catOf(e)],
      gk = gearOf(e, S) || {},
      mat = (MATS.find(([k]) => k === gk.mat) || [])[1],
      q = Inv.qty(e),
      dr = G.eqx(e).dr || [],
      desc = String(G.descOf(S, e) || G.codesRu(e.notes) || ''),
      row = (k, v) => (v === '' || v == null ? '' : `<div class="wv-kv"><small>${k}</small><span>${v}</span></div>`);
    const ws = K.W(e)
      .map(w => {
        const m = WC.find(y => y.item === e.name && (y.usage || '') === (w.usage || ''));
        return `<div class="wv-wm">${w.usage ? `<i>${esc(G.usageRu(w.usage))}</i>` : ''}<b>${esc(G.dmgRu(m ? m.damage : w.damage))}</b>${
          w.reach ? `<small>дос. ${esc(w.reach)}</small>` : ''
        }${w.range ? `<small>дальн. ${esc(w.range)}</small>` : ''}${m && m.parry != null ? `<small>пар. ${m.parry}</small>` : ''}${
          w.strength ? `<small>СЛ ${esc(w.strength)}</small>` : ''
        }</div>`;
      })
      .join('');
    const grade = G.Grade && G.Grade.tag ? G.Grade.tag(S, e) : '',
      IU = G$.ItemUse,
      use = IU && IU.usable(S, e),
      coat = IU && IU.coatLine ? IU.coatLine(e) : '';
    return HTM`<div class="wv-tip" id="wv-tip" data-grec="e|${i}" aria-live="polite"><div class="wv-th">${pic(K, e)}<div><h3>${esc(K.nm(e))}</h3><small>${esc(
      [kind, s ? s.n : ''].filter(Boolean).join(' · ')
    )}</small></div></div>${ws ? `<div class="wv-ws">${ws}</div>` : ''}${
      dr.length
        ? `<div class="wv-kv"><small>СП</small><span>${dr.map(z => `${esc([...new Set((z.loc || []).map(locRu))].join(', '))} ${z.n}`).join('; ')}</span></div>`
        : ''
    }${row('Вес', esc(G.wf(S, D, e.weight)) + (q !== 1 ? ` × ${q}` : ''))}${row('Цена', esc(G.pf(S, e)))}${row('Количество', q !== 1 ? q : '')}${row(
      'Качество',
      grade
    )}${row('Материал', mat ? esc(mat) : '')}${use ? row('Действие', esc(IU.effText(S, e) || 'эффект не распознан: окно спросит, что дает предмет')) : ''}${
      coat ? `<div class="wv-kv wv-coat"><small>Нанесено</small><span>${esc(coat)}</span></div>` : ''
    }${desc ? `<p class="wv-desc">${esc(desc.length > 420 ? desc.slice(0, 420) + '…' : desc)}</p>` : ''}<div class="wv-ta">${
      s
        ? `<button type="button" class="btn sm" data-wvoff="${s.k}|${i}">${s.kind === 'belt' || s.kind === 'ammo' ? 'Убрать в сумку' : s.kind === 'bag' ? 'Сбросить' : 'Снять'}</button>`
        : to
          ? `<button type="button" class="btn sm" data-wvon="${to.k}|${i}">${to.kind === 'belt' ? 'На пояс' : to.kind === 'bag' ? 'Поднять' : 'Надеть'}: ${esc(to.n.toLowerCase())}</button>`
          : ''
    }${use ? IU.btn(S, e, i, '', '', { label: true }) : ''}${
      coat ? `<button type="button" class="btn sm ghost" data-wvwipe="${i}">Стереть</button>` : ''
    }</div><div class="wv-ta wv-ta2">${
      // действия строки прежнего списка «Снаряжение»: количество, применить, передать, продать за полцены, убрать
      K.isBox(e)
        ? ''
        : `<span class="stepper"><button type="button" data-geq="${i}|-1" aria-label="Меньше">−</button><b>${q}</b><button type="button" data-geq="${i}|1" aria-label="Больше">+</button></span>`
    }${G$.ItemGive ? G$.ItemGive.btn(i) : ''}<button type="button" class="ib" data-gesell="${i}" data-tip="Продать одну штуку за полцены" aria-label="Продать одну штуку за полцены">½</button><button type="button" class="ib x" data-gedel="equip|${i}" data-tip="Убрать предмет" aria-label="Убрать предмет">×</button></div></div>`;
  }
  // главные числа: ЕЖ и ЕУ (нажать — ввести), защиты, СП по частям тела, урон надетого оружия
  // части тела: что не в порядке — строкой (подпись под фигурой, подписи для чтеца)
  const limbSay = (K, z) =>
    z.parts
      .map(p => [p, Limbs.stateOf(K.D, p)])
      .filter(([, st]) => st)
      .map(([p, st]) => `${p.n.toLowerCase()} ${Limbs.stName(st)}`)
      .join(', ');
  function limbLine(K) {
    const H = Limbs.hurt(K.D);
    return H.length
      ? `<small class="wv-hurt">${H.map(p => `<span class="st-${p.st}">${esc(p.n)}: ${Limbs.stName(p.st)}</span>`).join('')}</small>`
      : '';
  }
  // последствия по Basic Set (gurps-limbs.js fx): что лист уже учел в Ходе, атаках и руках
  function limbNotes(K) {
    const N = Limbs.fx(K.D).notes;
    return `<p class="wv-lnote">${
      N.length
        ? 'Учтено в листе: ' + esc(N.join('; ')) + '.'
        : 'Выбита — отметка без правил; искалеченная и отсутствующая часть меняют Ход, атаки и руки по Basic Set.'
    }</p>`;
  }
  // окно зоны: каждая часть — четыре состояния; закрепленное чертой — подписью, без кнопок
  function limbPop(K) {
    if (!limbK) return '';
    const z = Limbs.zoneState(K.D, limbK),
      zn = (X.DOLL_ZONES.find(([P]) => P[0] === limbK) || [0, ''])[1];
    if (!z.parts.length) return '';
    return HTM`<div class="wv-lpop" role="group" aria-label="${esc('Состояние: ' + zn)}"><h5>${esc(zn)}</h5>${z.parts
      .map(p => {
        const st = Limbs.stateOf(K.D, p);
        return `<div class="wv-lrow"><span>${esc(p.n)}</span>${
          p.fixed
            ? `<em class="st-${p.fixed}">${Limbs.stName(p.fixed)} (черта «${esc(p.why)}»)</em>`
            : `<span class="wv-lseg" role="radiogroup" aria-label="${esc(p.n)}">${Limbs.ST.map(
                ([k, nm]) =>
                  `<button type="button" role="radio" aria-checked="${st === k}" class="${st === k ? 'on' : ''}${k ? ' st-' + k : ''}" data-wvls="${p.key}|${k}">${nm}</button>`
              ).join('')}</span>`
        }</div>`;
      })
      .join('')}${limbNotes(K)}<button type="button" class="btn sm ghost" data-wvlclose="1">Закрыть</button></div>`;
  }
  function statsHtml(K) {
    const { G, D } = K,
      c = X.calc(),
      WC = G.weapons(D, c),
      best = k => WC.filter(w => w[k] != null).reduce((m, w) => Math.max(m, w[k]), -Infinity),
      num = (k, n, max) => {
        const v = max - (Number(D[k]) || 0);
        return `<div class="wv-st"><small>${n}</small><span><button type="button" class="wv-num${v <= 0 ? ' bad' : ''}" data-wvnum="${k}|${max}" aria-label="${n} сейчас ${v} из ${max}. Изменить">${v}</button><small>/ ${max}</small></span></div>`;
      },
      def = (n, v) => `<div class="wv-st"><small>${n}</small>${isFinite(v) ? X.R(n, v, 'def') : '<b class="muted">—</b>'}</div>`;
    const atk = WC.filter(w => !w.natural)
      .map(
        w =>
          `<div class="wv-atk"><span>${esc(G.ruName(K.S, 'e', { name: w.item }) || w.item)}${w.usage ? ` <small>${esc(G.usageRu(w.usage))}</small>` : ''}</span>${
            w.skill == null
              ? ''
              : X.R(
                  w.item + ': ' + (w.skillName || 'атака'),
                  w.skill,
                  w.ranged ? 'ratk' : 'atk',
                  'dx',
                  w.damage,
                  '',
                  w.ranged ? { ranged: 1, item: w.item } : null
                )
          }<button type="button" class="roll" data-gdmg="${esc(w.damage)}" data-gdt="${esc(w.item)}">${esc(G.dmgRu(w.damage))}</button></div>`
      )
      .join('');
    return HTM`<section class="wv-stats" aria-label="Главные числа"><div class="wv-sts">${num('hpLost', 'ЕЖ', c.hp)}${num('fpLost', 'ЕУ', c.fp)}${def('Уклонение', c.dodge)}${def(
      'Парирование',
      best('parry')
    )}${def('Блок', best('block'))}</div><h4>СП по частям тела</h4><div class="wv-drs">${X.DOLL_ZONES.map(([P, n]) => {
      // плитка с конечностями — кнопка: выбита, искалечена, отсутствует (gurps-limbs.js)
      const z = Limbs.zoneState(K.D, P[0]),
        cls = `${drv(K, P[0]) ? 'on' : ''}${z.st ? ' st-' + z.st : ''}`;
      return z.parts.length
        ? `<button type="button" class="${cls}${limbK === P[0] ? ' open' : ''}" data-wvlimb="${P[0]}" aria-expanded="${limbK === P[0]}" aria-label="${esc(
            `${n}: СП ${drv(K, P[0])}${z.st ? ', ' + limbSay(K, z) : ''}. Состояние`
          )}"><small>${n}</small><b>${drv(K, P[0])}</b>${z.st ? `<i class="wv-lb st-${z.st}">${P[0] === 'skull' ? 'глаз ' : ''}${Limbs.stShort(z.st)}${z.n > 1 ? ' ×' + z.n : ''}</i>` : ''}</button>`
        : `<div class="${cls}"><small>${n}</small><b>${drv(K, P[0])}</b></div>`;
    }).join('')}</div>${limbPop(K)}<h4>Оружие в руках</h4>${atk || '<p class="wv-empty">Ничего: надень оружие в слот руки</p>'}</section>`;
  }
  function topHtml(K) {
    const { G, S, D } = K,
      c = X.calc(),
      P = c.pts;
    return HTM`<div class="wv-top"><button type="button" class="wv-tb" data-wvmoney="1" aria-expanded="${moneyOpen}" data-tip="Деньги: нажми, чтобы изменить">${icon('u-coins')}<b>${esc(
      wvMoney(G, S, D)
    )}</b></button>${wvLoad(G, S, D, c)}<span class="wv-tb" data-tip="Очки персонажа: осталось потратить">${icon('u-points')}<small>очки</small><b class="${P.left < 0 ? 'bad' : ''}">${P.left}</b><small>из ${
      P.start + P.earned
    }</small></span></div>${moneyOpen ? `<div class="wv-money">${G.moneyHtml(S, D, 'Деньги')}</div>` : ''}`;
  }
  // то, что было во вкладке «Снаряжение» (в этом виде ее нет, аудит 5): своя запись, добавить или купить, поиск и порядок
  function toolsHtml(K) {
    const V = X.invView();
    return HTM`<div class="wv-tools" role="toolbar" aria-label="Вещи: добавить, найти, порядок">${
      K.G.customBtn ? K.G.customBtn('e') : ''
    }<button type="button" class="btn ghost sm" data-gadd="item">${icon('plus')}Добавить или купить предмет</button><input type="search" class="wv-find" data-gefind="1" value="${esc(
      V.q || ''
    )}" placeholder="Найти предмет" aria-label="Найти предмет">${
      K.L.length > 1
        ? `<span class="wv-sort"><small>Порядок:</small>${[
            ['name', 'А–Я'],
            ['cat', 'Категория'],
            ['price', 'Цена'],
            ['weight', 'Вес'],
          ]
            .map(([k, n]) => `<button type="button" class="btn ghost sm" data-gesort="${k}">${n}</button>`)
            .join('')}</span>`
        : ''
    }</div>`;
  }
  // ремесло АвПП (профессии, рецепты, «Окно профессий») — тот же блок, что был во вкладке «Снаряжение»
  const craftHtml = () =>
    G$.Craft && X.C
      ? G$.Craft.html(
          X.S,
          X.D,
          X.C,
          () => X.save(),
          () => X.rerender()
        )
      : '';
  // листание разделов: «◀ прежний · текущий · следующий ▶», точки — все разделы
  function navHtml(pages, cur, extra) {
    const n = pages.length,
      k = Math.max(
        0,
        pages.findIndex(p => p.id === cur)
      ),
      prev = pages[(k - 1 + n) % n],
      next = pages[(k + 1) % n];
    // у стрелок нет всплывающей подсказки (решение автора 14.12.2026, аудит 5): только aria-label; «⋯» — в ряду точек (класс has-m)
    return HTM`<nav class="wv-nav${extra ? ' has-m' : ''}" aria-label="Разделы листа"><button type="button" class="wv-arr prev" data-ptab="${prev.id}" aria-label="Предыдущий раздел: ${esc(prev.title)}">◀</button><button type="button" class="wv-nt" data-ptab="${prev.id}" tabindex="-1" aria-hidden="true">${esc(
      prev.title
    )}</button><h2 class="wv-cur">${esc(pages[k].title)}</h2><button type="button" class="wv-nt" data-ptab="${next.id}" tabindex="-1" aria-hidden="true">${esc(
      next.title
    )}</button><button type="button" class="wv-arr next" data-ptab="${next.id}" aria-label="Следующий раздел: ${esc(
      next.title
    )}">▶</button><div class="wv-dots" role="tablist" aria-label="Все разделы">${pages
      .map(
        p =>
          `<button type="button" role="tab" class="wv-dot${p.id === pages[k].id ? ' on' : ''}" aria-selected="${p.id === pages[k].id}" data-ptab="${p.id}" data-tip="${esc(p.title)}"><span class="sr-only">${esc(p.title)}</span></button>`
      )
      .join('')}</div>${extra || ''}</nav>`;
  }

  // ---------- вывод ----------
  // t — экранный макет листа, ctx — контекст виджетов, tab — текущая вкладка; ответ — вкладка, которая показана
  // rail — кнопки окон персонажа для боковой колонки листа (Tpl.rail: «Профессии», «Книга заклинаний»)
  function render(root, t, ctx, tab, Tpl, rail = '') {
    const U = G$.UI || {},
      hid = ((U.sheetTabs || {})[U.cid] || []).filter(id => t.pages.some(p => p.id === id)),
      vis = t.pages.filter(p => !hid.includes(p.id)),
      pages = [...(vis.length ? vis : t.pages)].filter(p => !gearPage(p)),
      at = (vis.length ? vis : t.pages).findIndex(gearPage);
    // «Инвентарь» — на месте вкладки «Снаряжение»: в этом виде ее нет, все ее части — в «Инвентаре» (аудит 5, решение автора
    // 14.12.2026); нет такой вкладки — «Инвентарь» вторым. Сохраненная вкладка «Снаряжение» (C.lastTab) открывает «Инвентарь»
    pages.splice(at >= 0 ? at : Math.min(1, pages.length), 0, { id: INV, title: 'Инвентарь' });
    if (tab == null || !pages.some(p => p.id === tab)) tab = INV;
    if (tab !== INV) {
      const id = Tpl.render(root, t, ctx, { tab, rail }),
        sh = root.querySelector('.sheet');
      if (sh) {
        sh.classList.add('wv');
        const st = sh.querySelector('nav.stabs'),
          menu = st && st.querySelector('.stabs-m');
        // в «⋯» (какие разделы показывать) нет вкладки «Снаряжение»: в этом виде ее нет (аудит 5)
        if (menu)
          t.pages.filter(gearPage).forEach(g => {
            const i = menu.querySelector(`[data-ptabh="${g.id}"]`);
            if (i && i.closest('label')) i.closest('label').remove();
          });
        if (st) st.outerHTML = navHtml(pages, id, menu ? menu.outerHTML : '');
        else sh.insertAdjacentHTML('afterbegin', navHtml(pages, id));
      }
      return id;
    }
    const K = kit(),
      F = K.fill();
    const cid = (X.C && X.C.id) || '';
    if (cid !== who) {
      who = cid;
      sel = -1;
      popK = '';
      limbK = '';
    }
    if (sel >= K.L.length) sel = -1;
    const cr = craftHtml();
    root.innerHTML = HTM`<div class="sheet wv wv-page">${navHtml(pages, INV)}${Tpl.rail ? Tpl.rail(rail) : ''}${topHtml(K)}${toolsHtml(K)}<div class="wv-main">${gridHtml(K, F)}${heroHtml(K, F, rail)}<aside class="wv-side" aria-label="Предмет и главные числа">${tipHtml(K, F, K.L[sel])}${statsHtml(K)}</aside></div>${
      cr ? `<section class="blk wv-craft" aria-label="Ремесло">${cr}</section>` : ''
    }</div>`;
    wire(root.querySelector('.wv-page'));
    return INV;
  }
  // обработчики страницы вида (страница рисуется заново при каждой перерисовке листа)
  function wire(el) {
    if (!el) return;
    const img = el.querySelector('.wv-pic');
    if (img)
      img.addEventListener('error', () => {
        const fb = img.dataset.fb;
        if (fb && !img.src.endsWith(fb)) img.src = fb;
      });
    const hoverOk = () => typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches && innerWidth > 900;
    const showTip = i => {
      const K = kit(),
        tip = el.querySelector('.wv-tip');
      if (tip) tip.outerHTML = tipHtml(K, K.fill(), K.L[i]);
    };
    el.addEventListener('mouseover', e => {
      if (!hoverOk()) return;
      const c = e.target.closest('[data-wvi]');
      if (c && !c.closest('.wv-pop')) showTip(Number(c.dataset.wvi));
    });
    el.addEventListener('mouseleave', () => hoverOk() && showTip(sel));
    el.addEventListener('focusin', e => {
      const c = e.target.closest('[data-wvi]');
      if (c && !c.closest('.wv-pop')) showTip(Number(c.dataset.wvi));
    });
    el.addEventListener('click', e => {
      const t = e.target.closest('button,[data-wvi],[data-wvnum]');
      if (!t || !el.contains(t)) return;
      const K = kit(),
        ds = t.dataset;
      const stop = () => (e.stopPropagation(), e.preventDefault());
      if (ds.wvf !== undefined) {
        stop();
        X.invView().wvf = ds.wvf;
        return X.save(true);
      }
      if (ds.wvmoney) {
        stop();
        moneyOpen = !moneyOpen;
        return X.rerender();
      }
      if (ds.wvart) {
        stop();
        if (ds.wvart === 'off') {
          delete X.C.fullArt;
          toast('Арт убран: снова манекен по расе и полу');
          return X.save(true);
        }
        // ссылкой vttimg:// на файл картинок, а не мегабайтами прямо в персонаже
        return api.imgPick({ ref: true }).then(im => {
          if (!im) return;
          X.C.fullArt = im;
          X.save(true);
        });
      }
      if (ds.wvlimb) {
        stop();
        limbK = limbK === ds.wvlimb ? '' : ds.wvlimb;
        X.rerender();
        return refocus(limbK ? '.wv-lpop button.on, .wv-lpop button' : `[data-wvlimb="${ds.wvlimb}"]`);
      }
      if (ds.wvlclose) {
        stop();
        const k = limbK;
        limbK = '';
        X.rerender();
        return refocus(`[data-wvlimb="${k}"]`);
      }
      if (ds.wvls !== undefined) {
        stop();
        const [key, st] = ds.wvls.split('|'),
          part = Limbs.bodyOf(K.D).find(p => p.key === key);
        if (!part || Limbs.stateOf(K.D, part) === st) return;
        if (!Limbs.setState(K.D, key, st)) return;
        // Basic Set, с. 421: искалеченная нога или ступня — падает; кисть или рука — роняет то, что держала
        const bad = st === 'crip' || st === 'lost',
          fall = bad && (part.zone === 'leg' || part.zone === 'foot') && G$.Conds && !G$.Conds.has(K.D, 'prone'),
          drop = bad && (part.zone === 'hand' || part.zone === 'arm');
        if (fall) G$.Conds.add('gurps4', K.D, 'prone');
        const F = Limbs.fx(K.D);
        if (G$.Chat)
          G$.Chat.add({
            kind: 'sys',
            who: X.C.name || 'Персонаж',
            text: `${X.C.name || 'Персонаж'}: ${part.n.toLowerCase()} — ${st ? Limbs.stName(st) : 'снова цела'}${
              fall ? '; падает (с. 421)' : ''
            }${drop ? '; роняет то, что было в этой руке (с. 421)' : ''}${F.notes.length ? '. ' + F.notes.join('; ') : ''}`,
            vis: 'open',
          });
        commit();
        return refocus(`[data-wvls="${key}|${st}"]`);
      }
      if (ds.wvwipe) {
        stop();
        const x = K.L[Number(ds.wvwipe)];
        if (x && G$.ItemUse) G$.ItemUse.wipe(G$.state && G$.state.char, x);
        return;
      }
      if (ds.wvclose) {
        stop();
        const k = popK;
        popK = '';
        X.rerender();
        return refocus(`[data-wvslot="${k}"] [data-wvopen]`);
      }
      if (ds.wvon || ds.wvoff) {
        stop();
        const [k, i] = (ds.wvon || ds.wvoff).split('|'),
          s = SLOT[k],
          x = K.L[Number(i)];
        if (!s || !x) return;
        const done = ds.wvon ? equip(K, s, x) : unequip(K, s, x);
        popK = '';
        if (done) {
          sel = K.L.indexOf(x);
          commit();
        } else X.rerender();
        return refocus(`[data-wvslot="${k}"] [data-wvopen]`);
      }
      if (ds.wvopen) {
        stop();
        popK = popK === ds.wvopen ? '' : ds.wvopen;
        if (ds.wvi !== undefined) sel = Number(ds.wvi);
        X.rerender();
        return refocus(popK ? `[data-wvslot="${popK}"] .wv-pop button` : `[data-wvslot="${ds.wvopen}"] [data-wvopen]`);
      }
      if (ds.wvnum) {
        stop();
        return numEdit(t);
      }
      if (ds.wvi !== undefined && t.classList.contains('wv-cell')) {
        stop();
        sel = Number(ds.wvi);
        el.querySelectorAll('.wv-inv .wv-cell').forEach(c => {
          c.classList.toggle('sel', c === t);
          c.tabIndex = c === t ? 0 : -1;
        });
        showTip(sel);
        // узкий экран: подсказка под сеткой — показать ее
        if (!hoverOk()) {
          const tip = el.querySelector('.wv-tip');
          if (tip && tip.scrollIntoView) tip.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
    });
    // двойной щелчок по вещи: расходник — применить, остальное — надеть в подходящий слот или снять (переименование в этом виде —
    // через меню правой кнопки); на поясе — тоже применить
    el.addEventListener('dblclick', e => {
      const t = e.target.closest('.wv-inv [data-wvi], [data-wvslot="belt"] [data-wvi]');
      if (!t) return;
      e.stopPropagation();
      e.preventDefault();
      toggle(Number(t.dataset.wvi));
    });
    const toggle = i => {
      const K = kit(),
        F = K.fill(),
        x = K.L[i],
        s = x && inSlot(F, x),
        to = x && !s && slotFor(K, F, x);
      if (!x) return;
      // расходник (зелье, еда, яд, масло, свиток) — применить; надеть на пояс — перетаскиванием или кнопкой «На пояс» в карточке
      if (G$.ItemUse && G$.ItemUse.usable(K.S, x)) {
        sel = i;
        return G$.ItemUse.use('', i).catch(err => toast('Применение: ' + err, 'bad'));
      }
      if (!s && !to) return toast('Этот предмет некуда надеть', 'bad');
      sel = i;
      if (s ? unequip(K, s, x) : equip(K, to, x)) commit();
      refocus(`.wv-inv [data-wvi="${i}"]`);
    };
    // клавиатура: стрелки по сетке, Enter — выбрать, повторный Enter — надеть или снять
    el.addEventListener('keydown', e => {
      const c = e.target.closest && e.target.closest('.wv-inv .wv-cell');
      if (!c) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (c.classList.contains('sel')) return toggle(Number(c.dataset.wvi));
        return c.click();
      }
      const dir = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', Home: 'h', End: 'e' }[e.key];
      if (!dir) return;
      e.preventDefault();
      const all = [...el.querySelectorAll('.wv-inv .wv-cell')],
        k = all.indexOf(c),
        r = c.getBoundingClientRect();
      let to = null;
      if (dir === 'l') to = all[k - 1];
      else if (dir === 'r') to = all[k + 1];
      else if (dir === 'h') to = all[0];
      else if (dir === 'e') to = all[all.length - 1];
      else {
        const rows = all.map(x => [x, x.getBoundingClientRect()]).filter(([, b]) => (dir === 'd' ? b.top > r.top + 4 : b.top < r.top - 4));
        if (rows.length) {
          const ty = dir === 'd' ? Math.min(...rows.map(([, b]) => b.top)) : Math.max(...rows.map(([, b]) => b.top)),
            row = rows.filter(([, b]) => Math.abs(b.top - ty) < 4);
          to = row.reduce((m, x) => (Math.abs(x[1].left - r.left) < Math.abs(m[1].left - r.left) ? x : m), row[0])[0];
        }
      }
      if (!to) return;
      all.forEach(x => (x.tabIndex = x === to ? 0 : -1));
      to.focus();
    });
    // перетаскивание: из сетки в слот — надеть; из слота в сетку — снять; в раздел-контейнер — положить внутрь
    el.addEventListener('dragstart', e => {
      const c = e.target.closest && e.target.closest('[data-wvi]');
      if (!c) return;
      drag = { i: Number(c.dataset.wvi), from: c.dataset.wvfrom || '' };
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', 'wv:' + drag.i);
      }
    });
    const target = e => e.target.closest && e.target.closest('[data-wvslot], [data-wvzone]');
    el.addEventListener('dragover', e => {
      if (!drag) return;
      const t = target(e);
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      el.querySelectorAll('.dropto').forEach(x => x !== t && x.classList.remove('dropto'));
      t.classList.add('dropto');
    });
    el.addEventListener('dragend', () => {
      drag = null;
      el.querySelectorAll('.dropto').forEach(x => x.classList.remove('dropto'));
    });
    el.addEventListener('drop', e => {
      if (!drag) return;
      const t = target(e),
        d = drag;
      drag = null;
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      const K = kit(),
        x = K.L[d.i];
      if (!x) return;
      let done = false;
      // ячейка сумки в слоте «Сумки» — положить в эту сумку
      if (t.dataset.wvzone !== undefined && (!t.dataset.wvslot || t.matches('.wv-cell'))) {
        if (d.from && d.from !== 'bags' && !t.closest('.wv-slot')) {
          // из слота в сетку: снять (в «Не с собой» или в контейнер — туда)
          const z = t.dataset.wvzone;
          done = z === 'self' ? unequip(K, SLOT[d.from], x) : moveTo(K, x, z);
        } else done = moveTo(K, x, t.dataset.wvzone);
      } else {
        const s = SLOT[t.dataset.wvslot];
        if (!s) return;
        if (d.from === s.k) return;
        if (!K.fits(s, x)) return toast(`${K.nm(x)}: не подходит для места «${s.n}»`, 'bad');
        done = equip(K, s, x);
      }
      if (done) {
        sel = d.i;
        commit();
      }
    });
  }
  // число ЕЖ или ЕУ: нажать — поле ввода; Enter или уход из поля — записать, Esc — отменить
  function numEdit(b) {
    const [k, max] = b.dataset.wvnum.split('|'),
      D = X.D,
      inp = document.createElement('input');
    inp.type = 'number';
    inp.className = 'wv-numin';
    inp.value = String(Number(max) - (Number(D[k]) || 0));
    inp.setAttribute('aria-label', b.getAttribute('aria-label'));
    let done = false;
    const end = ok => {
      if (done) return;
      done = true;
      const v = Number(inp.value);
      if (ok && inp.value !== '' && Number.isFinite(v)) {
        D[k] = Number(max) - Math.round(v);
        X.save(true);
      } else X.rerender();
    };
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') (e.preventDefault(), end(true));
      if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), end(false));
    });
    inp.addEventListener('blur', () => end(true));
    b.replaceWith(inp);
    inp.focus();
    inp.select();
  }
  const refocus = sel0 =>
    setTimeout(() => {
      const x = document.querySelector('.wv-page ' + sel0);
      if (x) x.focus({ preventScroll: true });
    }, 30);
  // Esc закрывает окно состояния частей тела
  escLayer(
    () => document.querySelector('.wv-page .wv-lpop'),
    () => {
      const k = limbK;
      limbK = '';
      X.rerender();
      refocus(`[data-wvlimb="${k}"]`);
    }
  );
  // Esc закрывает окно слота; [ и ] листают разделы (раскладка не важна — по коду клавиши)
  escLayer(
    () => document.querySelector('.wv-page .wv-pop'),
    () => {
      const k = popK;
      popK = '';
      X.rerender();
      refocus(`[data-wvslot="${k}"] [data-wvopen]`);
    }
  );
  if (typeof document !== 'undefined')
    document.addEventListener('keydown', e => {
      // [ и ], а также стрелки ← → (решение автора 14.12.2026) — там, где стрелки не нужны самому элементу
      const arrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (e.code !== 'BracketLeft' && e.code !== 'BracketRight' && !arrow) return;
      if (e.ctrlKey || e.altKey || e.metaKey || (arrow && (e.shiftKey || e.defaultPrevented))) return;
      const a = document.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
      if (document.querySelector('.mdl:not([hidden]) , dialog[open]')) return;
      if (
        arrow &&
        ((a &&
          a.closest &&
          a.closest(
            '[role="tablist"], [role="listbox"], [role="menu"], [role="menubar"], [role="grid"], [role="slider"], [role="radiogroup"], .wv-cell, .mnu-bsecs, .mnu-bsubs, .mnu-bmore, .h-menu'
          )) ||
          (G$.MainMenu && G$.MainMenu.isOpen()) ||
          document.querySelector('.mnu-bmenu:not([hidden]), .h-menu:not([hidden]), .pop:not([hidden]), [role="menu"]:not([hidden])'))
      )
        return;
      const left = e.code === 'BracketLeft' || e.key === 'ArrowLeft';
      // в плавающем окне (книга профессий и др.) — у окна свои [ и ]
      if (a && a.closest && a.closest('.qwin')) return;
      const b = document.querySelector(`.sheet.wv .wv-nav .wv-arr.${left ? 'prev' : 'next'}`);
      if (!b) return;
      e.preventDefault();
      b.click();
      setTimeout(() => {
        const n = document.querySelector(`.sheet.wv .wv-nav .wv-arr.${left ? 'prev' : 'next'}`);
        if (n) n.focus({ preventScroll: true });
      }, 30);
    });
  return { on, render, INV, SLOTS, kit };
}
export { makeGInv, INV as WV_INV, wvMoney, wvLoad, locRu };

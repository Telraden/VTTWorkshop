// Книга профессий АвПП (как книга профессий в WoW) на общем каркасе окна-книги (book-frame.js, id 'prof'):
// закладки справа — «Все» (обзор профессий с полоской ступени) и каждая профессия персонажа; внизу — переключатель
// «Заклинания | Профессии». В профессии: поиск, фильтры, рецепты по группам, справа выбранный рецепт с ингредиентами
// «есть/нужно», наценкой на покупные материалы и кнопкой «Создать».
// Расчеты и изготовление — из avpp-craft.js (Craft.make, Craft.costOf и др.): тот же бросок, качество, провал и списание материалов,
// что и в разделе «Ремесло» листа. Открывается кнопкой с data-qol="profs" (раздел «Ремесло», шапка листа).
// Вид в духе «Ведьмака 3» (решение автора 13.12.2026; цвета и общие части — вида листа «Инвентарь»: assets/tokens/sheet-new.css,
// css/sheet-new.css, раскладка — css/prof-new.css): сверху листание закладок «◀ … ▶» (и клавиши [ ]), деньги и нагрузка;
// слева рецепты, в центре круг ингредиентов с вещью посередине, цена и «Создать», справа профессия, ступень и карточка вещи.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { Morph } from './ui-morph.js';
import { askForm, esc, icon, smartHit, toast, toastUndo } from './util.js';
import { Qol } from './qol.js';
import { BookFrame } from './book-frame.js';
import { gearOf, WCLS, PARTS } from './gurps-gear-kind.js';
import { Chars } from './data-io.js';
import { chCap } from './sys-ui.js';
import { wvMoney, wvLoad } from './gurps-wv-sum.js';
import { drItem } from './gurps-dr.js';
import { fitHtml, noteOf } from './gurps-fit.js';

// выбранный рецепт (ключ), поиск, фильтры, свернутые группы; открытая профессия — закладка книги (ctx.st.tab: 'all' или имя)
// fx — раскрытие разделов, заданное игроком (ключ «профессия|раздел[|подраздел]» → true/false); без записи — по умолчанию
const W = { sel: '', q: '', can: false, mats: false, learn: false, tier: '', sec: '', mat: '', fx: new Map(), ly: 0 };
const ALL = 'all';
const C = () => G$.Craft;
// персонаж книги: открыт в листе — данные, сохранение и перерисовка листа (Craft.bind); иначе — сохранение на диск
const cx = bc => {
  const k = C() && C().ctx ? C().ctx() : null;
  if (k && bc.ch && k.D === bc.ch.data) return k;
  if (!bc.ch || !bc.S || !(bc.S.lib || {}).setting) return null;
  return { S: bc.S, D: bc.ch.data, save: () => Chars.save(bc.ch), rerender: null };
};

// ступени по очкам навыка (путеводитель 9.2): доступные ступени и предел полоски — очки последней доступной
const tiersOn = () => C().TIERS.filter((t, i) => !C().tierOff(i));
const barMax = () => tiersOn().slice(-1)[0][1];
function bar(p) {
  const M = barMax(),
    pc = Math.min(100, Math.round((Math.min(p.pts, M) / M) * 100)),
    nx = tiersOn().find(([, n]) => n > p.pts);
  return `<div class="pw-bar" role="meter" aria-valuemin="0" aria-valuemax="${M}" aria-valuenow="${Math.min(p.pts, M)}" aria-label="${esc(p.ru)}: ${p.pts} из ${M} очков"><i style="width:${pc}%"></i>${tiersOn()
    .slice(1)
    .map(([n, v]) => `<s style="left:${Math.round((v / M) * 100)}%" title="${n}: ${v} очк."></s>`)
    .join(
      ''
    )}<span>${esc(C().tierName(p.tier))} · ${Math.min(p.pts, M)}/${M} очк.${nx ? ` · до ступени «${nx[0]}» ${nx[1] - p.pts}` : ''}</span></div>`;
}
const art = (src, cls = '') =>
  src ? `<img class="pw-art ${cls}" src="${esc(src)}" alt="" loading="lazy">` : `<span class="pw-art pw-noart ${cls}"></span>`;
const lib = S => (S.lib || {}).equipment || [];
const byName = (S, n) => lib(S).find(x => String(x.name).toLowerCase() === String(n).toLowerCase());
// группа рецепта — раздел предмета в лавке («Зелья и эликсиры», «Доспехи»); свои рецепты — отдельно
const grpOf = (r, it) =>
  r.own
    ? 'Свои рецепты'
    : String((it && it.grp) || 'Прочее')
        .split(' / ')
        .pop();

// рецепты профессии: изученные (с номером в D.recipes — по нему делает Craft.make) и, по фильтру, неизученные из каталога
function recipes(S, D, prof) {
  const K = C(),
    R = (D.recipes || []).map((r, i) => ({ r: K.fresh(S, r), i })).filter(x => x.r && x.r.prof === prof),
    mine = new Set(R.map(x => K.rkey(x.r))),
    un = K.catalog(S)
      .filter(r => r.prof === prof && !mine.has(K.rkey(r)))
      .map(r => ({ r, i: -1 }));
  return [...R, ...un];
}
// сколько раз хватит своих материалов (как число в квадратных скобках в WoW); без списка ингредиентов — не считается
function canCount(D, r) {
  const L = r.ings && r.ings.length ? r.ings : null;
  if (!L) return null;
  return Math.min(...L.map(([n, q]) => Math.floor(C().have(D, n) / q)));
}
// состояние рецепта: ступень, материалы, изучен ли
function stateOf(S, D, p, x) {
  const K = C(),
    tierOk = !!p && p.tier >= x.r.tier && !K.tierOff(x.r.tier),
    n = canCount(D, x.r),
    mats = n == null ? true : n > 0,
    it = K.libItem(S, x.r),
    // покупные материалы — только если хватает денег (в долг не делаем)
    buy = n == null || K.st.buy,
    cash = !buy || !it || !K.moneyLack(D, K.costOf(S, x.r, it, K.gradable(it) ? K.st.q : ''));
  return { learned: x.i >= 0, tierOk, n, mats, cash, can: x.i >= 0 && tierOk && (mats || K.st.buy) && cash };
}

function overview(S, D, P) {
  if (!P.length)
    return '<p class="muted pw-empty">У персонажа нет профессий. Профессии берутся в листе как навыки (Травничество, Алхимия, Кулинария…).</p>';
  return `<div class="pw-cards">${P.map(p => {
    const L = recipes(S, D, p.ru),
      k = L.filter(x => x.i >= 0).length,
      gather = !L.length && C().GATHER.has(p.ru);
    return `<button type="button" class="pw-card" data-pwprof="${esc(p.ru)}"><span class="pw-ico">${C().profIco(p.ru)}</span><span class="pw-cb"><b>${esc(p.ru)}</b><small class="muted">навык ${p.lvl} · ${
      gather ? 'сбор сырья' : L.length ? `рецептов ${k} из ${L.length}` : 'без рецептов'
    }</small>${bar(p)}</span></button>`;
  }).join('')}</div>`;
}

function listHtml(S, D, p) {
  const K = C(),
    L = recipes(S, D, p.ru)
      .map(x => ({ ...x, it: K.libItem(S, x.r), s: stateOf(S, D, p, x) }))
      .filter(x => (W.learn ? true : x.s.learned))
      .filter(x => !W.can || x.s.can)
      .filter(x => !W.mats || (x.s.n != null && x.s.n > 0))
      .filter(x => W.tier === '' || x.r.tier === Number(W.tier))
      .filter(x => !W.sec || placeOf(S, x)[0] === W.sec)
      .filter(x => !W.mat || ((x.r.key !== undefined || x.r.vname) && K.mlabel(S, x.r) === W.mat))
      .filter(
        x =>
          !W.q ||
          smartHit(
            [x.r.name, x.it && x.it.en, (x.r.ings || []).map(i => i[0]).join(' '), x.r.vname, K.mlabel(S, x.r)].filter(Boolean).join(' '),
            W.q
          )
      );
  if (!L.length)
    return `<p class="muted pw-empty">${
      !W.learn && recipes(S, D, p.ru).length && !recipes(S, D, p.ru).some(x => x.i >= 0)
        ? 'Изученных рецептов пока нет. Нажми «Неизученные», чтобы увидеть рецепты профессии и выучить нужные.'
        : recipes(S, D, p.ru).length
          ? 'Ничего не найдено. Сними фильтры или попробуй другое слово.'
          : K.GATHER.has(p.ru)
            ? 'Эта профессия добывает сырье: рецептов у нее нет.'
            : 'У этой профессии пока нет рецептов.'
    }</p>`;
  if (!L.some(x => key(x) === W.sel)) W.sel = key(L[0]);
  const T = tree(S, L),
    many = L.length > 30 && !W.q,
    sel = L.find(x => key(x) === W.sel),
    selAt = sel ? placeOf(S, sel) : null;
  const row = x =>
    `<li><button type="button" class="pw-r ${x.s.can ? 'can' : !x.s.learned ? 'new' : !x.s.tierOk ? 'hi' : 'lack'}${key(x) === W.sel ? ' on' : ''}" data-pwsel="${esc(key(x))}" aria-current="${
      key(x) === W.sel
    }">${art(x.it && x.it.icon, 'sm')}<span>${esc(x.r.name)}${C().outOf(x.r) > 1 ? ' ×' + C().outOf(x.r) : ''}</span>${
      x.s.learned && x.s.n ? `<em data-tip="Хватит материалов на столько раз">[${x.s.n}]</em>` : ''
    }<small>${x.s.learned ? esc(C().TIERS[x.r.tier][0]) : 'не изучен'}</small></button></li>`;
  const cnt = R => {
    const k = R.filter(x => x.s.learned).length;
    return W.learn ? `${k} из ${R.length}` : String(R.length);
  };
  const head = (fk, name, R, open, sub) =>
    `<button type="button" class="pw-gh${sub ? ' pw-sh' : ''}" data-pwfold="${esc(fk)}" aria-expanded="${open}"><span>${esc(name)}</span><small data-tip="${
      W.learn ? 'Изучено из всех' : 'Рецептов'
    }" aria-label="${W.learn ? 'Изучено из всех' : 'Рецептов'}">${cnt(R)}</small><b aria-hidden="true">${open ? '−' : '+'}</b></button>`;
  return T.map(([sec, subs], si) => {
    const all = subs.flatMap(([, R]) => R),
      fk = sec,
      // по умолчанию раскрыт первый раздел и раздел выбранного рецепта; при поиске и коротком списке — все
      open = foldOpen(p, fk, !many || si === 0 || (selAt && selAt[0] === sec)),
      named = subs.filter(([n]) => n).length;
    const body = !open
      ? ''
      : named
        ? subs
            .map(([sub, R]) => {
              const sk = sec + '|' + (sub || MISC),
                so = foldOpen(p, sk, !many || R.length <= 8 || (selAt && selAt[0] === sec && selAt[1] === sub));
              return `<div class="pw-sub">${head(sk, sub || MISC, R, so, true)}${so ? `<ul>${R.map(row).join('')}</ul>` : ''}</div>`;
            })
            .join('')
        : `<ul>${all.map(row).join('')}</ul>`;
    return `<div class="pw-grp">${head(fk, sec, all, open, false)}${body}</div>`;
  }).join('');
}
// раздел и подраздел рецепта: раздел — раздел вещи в лавке; у оружия подраздел — вид оружия, у доспехов — часть тела
const MISC = 'Разное';
const PART_ORDER = ['torso', 'head', 'arm', 'hand', 'leg', 'foot', 'neck', 'groin'];
function placeOf(S, x) {
  const sec = grpOf(x.r, x.it);
  const g = x.it && !x.r.own ? gearOf(x.it, S) : null;
  let sub = '';
  if (g && /^Оружие (ближнего|дальнего) боя$/.test(sec) && g.w.length) sub = (WCLS.find(w => w[0] === g.w[0]) || [])[1] || '';
  else if (g && sec === 'Доспехи' && g.parts.length)
    sub = g.parts.length >= 3 ? 'Комплекты' : (PARTS.find(q => q[0] === PART_ORDER.find(k => g.parts.includes(k))) || [])[1] || '';
  return [sec, sub];
}
// дерево [раздел, [[подраздел, рецепты]]]: раздел из одного рецепта уходит в «Разное», подраздел из одного — в «Разное» раздела;
// разделы и подразделы по алфавиту, «Разное» и «Свои рецепты» — в конце; внутри — по ступени, затем по названию
function tree(S, L) {
  const M = new Map();
  for (const x of L) {
    const [sec, sub] = placeOf(S, x);
    if (!M.has(sec)) M.set(sec, new Map());
    const m = M.get(sec);
    if (!m.has(sub)) m.set(sub, []);
    m.get(sub).push(x);
  }
  const size = m => [...m.values()].reduce((n, R) => n + R.length, 0);
  const misc = new Map([['', []]]);
  for (const [sec, m] of [...M]) {
    if (M.size > 1 && size(m) === 1 && sec !== 'Свои рецепты') {
      misc.get('').push(...[...m.values()].flat());
      M.delete(sec);
      continue;
    }
    for (const [sub, R] of [...m])
      if (sub && R.length === 1) {
        if (!m.has('')) m.set('', []);
        m.get('').push(...R);
        m.delete(sub);
      }
    // единственный подраздел — без заголовка
    if (m.size === 1 && !m.has('')) {
      const [[, R]] = [...m];
      m.clear();
      m.set('', R);
    }
  }
  if (misc.get('').length) M.set(MISC, misc);
  const last = n => (n === MISC ? 2 : n === 'Свои рецепты' ? 1 : 0);
  const by = (a, b) => last(a) - last(b) || a.localeCompare(b, 'ru');
  const ord = (a, b) => a.r.tier - b.r.tier || a.r.name.localeCompare(b.r.name, 'ru');
  return [...M]
    .sort((a, b) => by(a[0], b[0]))
    .map(([sec, m]) => [
      sec,
      [...m].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : a[0].localeCompare(b[0], 'ru'))).map(([n, R]) => [n, R.sort(ord)]),
    ]);
}
const foldOpen = (p, fk, dflt) => {
  const v = W.fx.get(p.ru + '|' + fk);
  return W.q ? true : v === undefined ? dflt : v;
};
const key = x => (x.i >= 0 ? 'i:' + x.i : 'c:' + C().rkey(x.r));

// описание вещи без служебной части («Профессия: …. Ингредиенты: …», «Выход: …»)
const descOf = it =>
  noteOf(
    it || {},
    String((it && it.notes) || '')
      .split(/\s*Профессия:/)[0]
      .trim()
  );

// круг ингредиентов: вещь посередине, ингредиенты по кругу «есть/нужно» (нехватка — красным), линии — звезда по числу ингредиентов
function ringHtml(S, D, r, it, s) {
  const K = C(),
    L = r.ings || [],
    n = L.length,
    at = i => {
      const a = ((-90 + (360 / n) * i) * Math.PI) / 180;
      return [50 + 40 * Math.cos(a), 50 + 40 * Math.sin(a)];
    },
    P = L.map((_, i) => at(i)),
    step = n >= 5 ? Math.floor((n - 1) / 2) : 1,
    f = v => v.toFixed(2);
  const lines =
    n >= 2
      ? P.map((a, i) => {
          const b = P[(i + step) % n];
          return n === 2 && i ? '' : `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
        }).join('')
      : '';
  const ings = L.map(([nm, need], i) => {
    const h = K.have(D, nm),
      li = byName(S, nm),
      ok = h >= need;
    return `<div class="pw-ing ${ok ? 'ok' : 'bad'}" role="listitem" style="left:${f(P[i][0])}%;top:${f(P[i][1])}%" data-tip="${esc(nm)}: есть ${h}, нужно ${need}" aria-label="${esc(
      nm
    )}: есть ${h} из ${need}${ok ? '' : ', не хватает'}">${art(li && li.icon, 'md')}<b>${h}/${need}</b><span>${esc(nm)}</span></div>`;
  }).join('');
  return `<div class="pw-ring${s.can ? ' can' : ''}"><svg class="pw-geo" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle cx="50" cy="50" r="47"/><circle cx="50" cy="50" r="40"/>${lines}</svg><div class="pw-core">${art(
    it && it.icon,
    'lg'
  )}<b>${esc(r.name)}${K.outOf(r) > 1 ? ' ×' + K.outOf(r) : ''}</b></div>${n ? `<div class="pw-ings" role="list" aria-label="Ингредиенты">${ings}</div>` : ''}</div>`;
}
// карточка вещи справа: вид, урон или СП, вес, цена, требования, описание (классы карточки вида «Инвентарь»)
function cardHtml(S, D, p, x, s, it) {
  const K = C(),
    G = G$.GURPS4,
    r = x.r,
    [sec, sub] = placeOf(S, { ...x, it }),
    row = (k, v, cls = '') =>
      v === '' || v == null ? '' : `<div class="wv-kv${cls ? ' ' + cls : ''}"><small>${k}</small><span>${v}</span></div>`,
    dr = it && G ? G.eqx(it).dr || [] : [],
    tools = K.toolsOf(S, p.en),
    hasT = tools.some(n => K.have(D, n) > 0),
    selfT = tools.includes(it && it.name);
  const ws = ((it && it.weapons) || [])
    .map(
      w =>
        `<div class="wv-wm">${w.usage ? `<i>${esc(G.usageRu(w.usage, S))}</i>` : ''}<b>${esc(G.dmgRu(w.damage))}</b>${w.reach ? `<small>дос. ${esc(w.reach)}</small>` : ''}${
          w.range ? `<small>дальн. ${esc(w.range)}</small>` : ''
        }${w.parry ? `<small>пар. ${esc(w.parry)}</small>` : ''}${w.strength ? `<small>СЛ ${esc(w.strength)}</small>` : ''}</div>`
    )
    .join('');
  return `<div class="wv-tip pw-res" aria-live="polite"><div class="wv-th">${art(it && it.icon, 'lg')}<div><h3>${esc(r.name)}${
    K.outOf(r) > 1 ? ' ×' + K.outOf(r) : ''
  }</h3><small>${esc([sec, sub].filter(Boolean).join(' · '))}</small></div></div>${ws ? `<div class="wv-ws">${ws}</div>` : ''}${it && G ? fitHtml(S, it) : ''}${drItem(dr)}${it && G ? row('Вес', esc(G.wf(S, D, it.weight))) : ''}${it && G ? row('Цена', esc(G.pf(S, it))) : ''}${row(
    'Ступень',
    `<span class="${s.tierOk ? '' : 'bad'}">${esc(K.tierName(r.tier))}</span>`
  )}${r.key !== undefined || r.vname ? row(r.vname ? 'Материал' : 'Металл', esc(K.mlabel(S, r).toLowerCase())) : ''}${
    tools.length
      ? row(
          'Инструменты',
          `<span class="${hasT || selfT ? '' : 'bad'}">${esc(tools.join(' или '))}${hasT ? ' — есть' + gradeTxt(K.toolKey(S, D, p.en, it && it.name)) : selfT ? ' — не нужны' : ' — нет, −5'}</span>`
        )
      : ''
  }${s.learned ? '' : row('Рецепт', '<span class="warn">не изучен</span>')}${descOf(it) ? `<p class="wv-desc pw-desc">${esc(descOf(it))}</p>` : ''}</div>`;
}
// качество своего набора инструментов (выбор «По набору в инвентаре»): хорошие +1, отличные +2 (Basic Set, с. 345) — как было в разделе
// «Ремесло» вкладки «Инвентарь» (убран 15.12.2026)
const gradeTxt = k =>
  C().st.tools === 'auto' && (k === 'good' || k === 'fine') ? (k === 'good' ? ' (хорошие +1)' : ' (отличные +2)') : '';
// профессия справа сверху: значок, навык и полоска ступени
const profTop = p =>
  `<div class="pw-top">${C().profIco(p.ru)}<b>${esc(p.ru)}</b><small class="muted">навык ${p.lvl}</small>${bar(p)}</div>`;

// часть комплекта (решение автора 15.12.2026): рецепт комплекта остается, кнопка рядом с «Создать» делает одну часть;
// выбор части и ее ингредиенты — в окне до изготовления (Craft.partsPlan)
const partBtn = (S, r, x, s) => {
  if (!C().partsPlan(S, r).length) return '';
  const why = !s.learned ? 'Сначала выучи рецепт' : !s.tierOk ? 'Ступень профессии ниже ступени рецепта' : '';
  return `<button type="button" class="btn ghost sm" data-pwpart="${x.i}"${why ? ` data-pwwhy="${esc(why)}"` : ''}>Часть комплекта</button>`;
};
const SIDE_RU = { r: ', только правая', l: ', только левая' };
async function makePart(S, D, i) {
  const K = C(),
    r = K.fresh ? K.fresh(S, D.recipes[i]) : D.recipes[i],
    plan = K.partsPlan(S, r),
    set = K.libItem(S, r),
    short = n =>
      String(n || '')
        .replace(set ? set.name + ': ' : '', '')
        .replace(/ — (правая|левая) сторона$/, ''),
    v = await askForm(
      'Часть комплекта',
      [
        {
          k: 'p',
          label: 'Часть',
          type: 'select',
          req: true,
          value: '0',
          opts: plan.map((x, j) => [
            String(j),
            `${short(x.it.name)}${SIDE_RU[x.side] || ''}: ${x.ings.length ? x.ings.map(([n, q]) => n + ' ' + q).join(', ') : 'материалы покупаются'}`,
          ]),
        },
      ],
      {
        intro: `${set ? set.name + '. ' : ''}Ингредиенты части — доля комплекта по ее весу (с округлением вверх, не меньше одного). Цена и время — по цене части, бросок — как у комплекта.`,
        ok: 'Создать',
      }
    ),
    x = v && plan[Number(v.p)];
  if (!x) return false;
  await K.make(S, D, i, { part: x.id, side: x.side });
  return true;
}
function detailHtml(S, D, p) {
  const K = C(),
    x = recipes(S, D, p.ru).find(y => key(y) === W.sel);
  if (!x) return `<div class="pw-mid"><p class="muted pw-empty">Выбери рецепт слева.</p></div><aside class="pw-side">${profTop(p)}</aside>`;
  const r = x.r,
    it = K.libItem(S, r),
    s = stateOf(S, D, p, x),
    up = K.gradable(it),
    q = up ? K.st.q : '',
    cost = K.costOf(S, r, it, q),
    mats = K.matsOf(S, r, cost),
    tk = K.toolKey(S, D, p.en, it && it.name),
    tm = (K.TOOLS.find(t => t[0] === tk) || [0, 0, 0])[2],
    qm = up ? (K.QUAL.find(t => t[0] === K.st.q) || [0, 0, 0])[2] : 0,
    eff = p.lvl + tm + qm,
    sg = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
  const noIngs =
    r.ings && r.ings.length
      ? ''
      : `<p class="small muted pw-noing">Ингредиенты не заданы: материалы покупаются на ${K.coinTxt(K.buyOf(cost))} (половина цены вещи${K.pctTxt() ? ', ' + K.pctTxt().slice(2, -1) : ''}).</p>`;
  const why = !s.learned
    ? 'Сначала выучи рецепт'
    : !s.tierOk
      ? K.tierOff(r.tier)
        ? 'Ступень Мастер пока недоступна'
        : 'Ступень профессии ниже ступени рецепта'
      : !s.mats && !K.st.buy
        ? 'Не хватает материалов (или отметь «Материалы покупаю»)'
        : (K.st.buy || !(r.ings && r.ings.length)) && K.moneyLack(D, cost)
          ? K.lackTxt(K.moneyLack(D, cost))
          : '';
  return `<div class="pw-mid">${ringHtml(S, D, r, it, s)}${noIngs}
    <dl class="pw-facts"><dt>Выход</dt><dd>${K.outOf(r)} шт.</dd><dt>Время</dt><dd>${K.timeTxt(cost, mats)}</dd><dt>Цена вещи</dt><dd>${K.coinTxt(cost)}</dd><dt>Материалы</dt><dd>${K.coinTxt(
      mats
    )}</dd>${
      K.st.buy || !(r.ings && r.ings.length) ? `<dt>Покупка</dt><dd class="pw-buy">${K.coinTxt(K.buyOf(cost))}${esc(K.pctTxt())}</dd>` : ''
    }<dt>Бросок</dt><dd>${esc(p.ru)} ${p.lvl}${tm ? ' ' + sg(tm) + ' инстр.' : ''}${qm ? ' ' + sg(qm) + ' кач.' : ''} = <b>${eff}</b></dd></dl>
    <div class="row gap pw-opts">${
      up
        ? `<label class="f sm">Качество<select data-pwq="1">${K.QUAL.map(
            ([k, n, m]) => `<option value="${k}"${K.st.q === k ? ' selected' : ''}>${n}${m ? ' (' + m + ')' : ''}</option>`
          ).join('')}</select></label>`
        : ''
    }<label class="f sm">Инструменты<select data-pwt="1">${K.TOOLS.map(
      ([k, n, m]) =>
        `<option value="${k}"${K.st.tools === k ? ' selected' : ''}>${n}${m ? ' (' + (m > 0 ? '+' : '') + m + ')' : ''}</option>`
    ).join(
      ''
    )}</select></label><label class="chk small"><input type="checkbox" data-pwbuy="1"${K.st.buy ? ' checked' : ''}><span>Материалы покупаю</span></label>${K.pctHtml('data-pwpct')}</div>
    <div class="row gap pw-act">${
      s.learned
        ? `<button type="button" class="btn ghost sm" data-pwdel="${x.i}">Забыть</button>`
        : `<button type="button" class="btn ghost sm" data-pwlearn="${esc(K.rkey(r))}">Выучить рецепт</button>`
    }<span class="sp"></span>${partBtn(S, r, x, s)}<button type="button" class="btn" data-pwmake="${x.i}"${
      why ? ` data-pwwhy="${esc(why)}" aria-describedby="pwWhy"` : ''
    }>${icon('dice')}Создать</button></div>
    ${why ? `<p class="small muted pw-why" id="pwWhy">${esc(why)}.</p>` : ''}</div><aside class="pw-side" aria-label="Профессия и вещь">${profTop(p)}${cardHtml(S, D, p, x, s, it)}</aside>`;
}

// фильтры «Раздел» и «Металл» (у профессий, где они есть): по всем рецептам профессии, с учетом «Неизученные»
const allOf = (S, D, p) =>
  recipes(S, D, p.ru)
    .map(x => ({ ...x, it: C().libItem(S, x.r) }))
    .filter(x => W.learn || x.i >= 0);
function secSel(S, D, p) {
  const L = [...new Set(allOf(S, D, p).map(x => placeOf(S, x)[0]))].sort((a, b) => a.localeCompare(b, 'ru'));
  if (L.length < 3) return '';
  if (W.sec && !L.includes(W.sec)) W.sec = '';
  return `<select data-pwsec="1" aria-label="Раздел"><option value="">Все разделы</option>${L.map(
    n => `<option value="${esc(n)}"${W.sec === n ? ' selected' : ''}>${esc(n)}</option>`
  ).join('')}</select>`;
}
function matSel(S, D, p) {
  const K = C(),
    L = [
      ...new Set(
        allOf(S, D, p)
          .filter(x => x.r.key !== undefined || x.r.vname)
          .map(x => K.mlabel(S, x.r))
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b, 'ru'));
  if (L.length < 2) return '';
  if (W.mat && !L.includes(W.mat)) W.mat = '';
  return `<select data-pwmat="1" aria-label="Металл или материал"><option value="">Любой металл</option>${L.map(
    n => `<option value="${esc(n)}"${W.mat === n ? ' selected' : ''}>${esc(n)}</option>`
  ).join('')}</select>`;
}
function profHtml(S, D, p) {
  return `<div class="pw-cols"><div class="pw-left">
      <input type="search" class="pw-q" data-pwsearch="1" placeholder="Рецепт или ингредиент" aria-label="Найти рецепт или ингредиент" value="${esc(W.q)}">
      <div class="pw-flt frow" role="group" aria-label="Фильтры">
        <button type="button" class="cs-chip" data-pwf="can" aria-pressed="${W.can}" data-tip="Изучен, ступень позволяет, материалов хватает">Можно сделать</button>
        <button type="button" class="cs-chip" data-pwf="mats" aria-pressed="${W.mats}">Есть материалы</button>
        <button type="button" class="cs-chip" data-pwf="learn" aria-pressed="${W.learn}">Неизученные</button>
        <select data-pwtier="1" aria-label="Ступень рецепта"><option value="">Все ступени</option>${C()
          .TIERS.map((t, i) => (C().tierOff(i) ? '' : `<option value="${i}"${W.tier === String(i) ? ' selected' : ''}>${t[0]}</option>`))
          .join('')}</select>
        ${secSel(S, D, p)}${matSel(S, D, p)}
      </div>
      <div class="pw-list">${listHtml(S, D, p)}</div>
      ${
        ((S.lib || {}).equipment || []).some(x => x.src === 'S')
          ? `<div class="row gap pw-own"><button type="button" class="btn ghost sm" data-pwown="1">${icon('plus')}Свой рецепт</button></div>`
          : ''
      }
    </div><div class="pw-right">${detailHtml(S, D, p)}</div></div>`;
}

// после изменения персонажа: сохранить и перерисовать лист (он обновит Craft.ctx), затем книгу
function commit(bc) {
  const c = cx(bc);
  if (c) {
    if (c.save) c.save();
    if (c.rerender) c.rerender();
  }
  bc.redraw();
}

function view(bc) {
  const c = cx(bc);
  if (!c) return '<p class="muted pw-empty">Открой лист персонажа АвПП с профессией.</p>';
  // прокрутка списка рецептов переживает перерисовку
  const l0 = bc.view && bc.view.querySelector('.pw-list');
  W.ly = l0 ? l0.scrollTop : 0;
  const P = C().profsOf(c.S, c.D),
    p = P.find(x => x.ru === bc.st.tab);
  return headHtml(bc, c) + (p ? profHtml(c.S, c.D, p) : `<div class="pw-ov">${overview(c.S, c.D, P)}</div>`);
}
// сверху: листание закладок «◀ прежняя · текущая · следующая ▶» (клавиши [ и ]), под ним деньги и вес с нагрузкой (как в виде «Инвентарь»)
function headHtml(bc, c) {
  const T = tabs(bc),
    n = T.length,
    k = Math.max(
      0,
      T.findIndex(t => t.k === bc.st.tab)
    ),
    pv = T[(k - 1 + n) % n],
    nx = T[(k + 1) % n],
    G = G$.GURPS4;
  const nav =
    n > 1
      ? `<nav class="wv-nav pw-nav" aria-label="Разделы окна"><button type="button" class="wv-arr prev" data-pwprof="${esc(pv.k)}" data-tip="Предыдущий раздел: ${esc(
          pv.label
        )} (клавиша [)" aria-label="Предыдущий раздел: ${esc(pv.label)}">◀</button><button type="button" class="wv-nt" data-pwprof="${esc(pv.k)}" tabindex="-1" aria-hidden="true">${esc(
          pv.label
        )}</button><h2 class="wv-cur">${esc(T[k].label)}</h2><button type="button" class="wv-nt" data-pwprof="${esc(nx.k)}" tabindex="-1" aria-hidden="true">${esc(
          nx.label
        )}</button><button type="button" class="wv-arr next" data-pwprof="${esc(nx.k)}" data-tip="Следующий раздел: ${esc(nx.label)} (клавиша ])" aria-label="Следующий раздел: ${esc(
          nx.label
        )}">▶</button></nav>`
      : '';
  let top = '';
  try {
    if (G)
      top = `<div class="wv-top pw-wtop"><span class="wv-tb" data-tip="Деньги персонажа">${icon('u-coins')}<b>${esc(wvMoney(G, c.S, c.D))}</b></span>${wvLoad(G, c.S, c.D, G.calc(c.D))}</div>`;
  } catch (err) {
    console.error(err);
  }
  return nav + top;
}
function tabs(bc) {
  const c = cx(bc);
  if (!c) return [];
  return [
    { k: ALL, label: 'Все профессии', ic: icon('journal') },
    ...C()
      .profsOf(c.S, c.D)
      .map(p => ({ k: p.ru, label: p.ru, ic: C().profIco(p.ru), n: p.lvl })),
  ];
}
function mount(bc) {
  const l = bc.view && bc.view.querySelector('.pw-list');
  if (l) l.scrollTop = W.ly;
}

function click(ev, bc) {
  const t = ev.target,
    K = C();
  const pb = t.closest('[data-pwprof]');
  if (pb) {
    bc.st.tab = pb.dataset.pwprof || ALL;
    W.sel = '';
    bc.redraw();
    // из листания «◀ ▶» фокус остается на той же стрелке, из карточки обзора — в поиск рецептов
    const nv = pb.closest('.pw-nav') && (pb.classList.contains('prev') ? 'prev' : 'next'),
      q = bc.win && bc.win.querySelector(nv ? '.pw-nav .wv-arr.' + nv : '.pw-q');
    if (q) q.focus({ preventScroll: true });
    return true;
  }
  const c = cx(bc);
  if (!c) return false;
  const { S, D } = c;
  const f = t.closest('[data-pwf]');
  if (f) {
    W[f.dataset.pwf] = !W[f.dataset.pwf];
    bc.redraw();
    return true;
  }
  const g = t.closest('[data-pwfold]');
  if (g) {
    const k = bc.st.tab + '|' + g.dataset.pwfold;
    W.fx.set(k, g.getAttribute('aria-expanded') !== 'true');
    bc.redraw();
    return true;
  }
  const sb = t.closest('[data-pwsel]');
  if (sb) {
    W.sel = sb.dataset.pwsel;
    bc.redraw();
    const n = bc.win.querySelector(`[data-pwsel="${CSS.escape(W.sel)}"]`);
    if (n) n.focus();
    return true;
  }
  const lb = t.closest('[data-pwlearn]');
  if (lb) {
    const r = K.catalog(S).find(x => K.rkey(x) === lb.dataset.pwlearn);
    if (!r) return true;
    D.recipes = [...(D.recipes || []), { id: Math.random().toString(36).slice(2, 10), ...JSON.parse(JSON.stringify(r)) }];
    W.sel = 'i:' + (D.recipes.length - 1);
    commit(bc);
    return true;
  }
  // свой рецепт (раньше — в разделе «Ремесло» вкладки «Инвентарь», убран оттуда 15.12.2026): окно с полями, профессия — текущая
  if (t.closest('[data-pwown]')) {
    K.addOwn(S, D, bc.st.tab).then(i => {
      if (i < 0) return;
      // новый рецепт виден сразу: поиск и фильтры списка снимаются
      Object.assign(W, { sel: 'i:' + i, q: '', can: false, mats: false, tier: '', sec: '', mat: '' });
      commit(bc);
    });
    return true;
  }
  const db = t.closest('[data-pwdel]');
  if (db) {
    // «Забыть» — сразу, с «Вернуть» (и Ctrl+Z): рецепт встает на прежнее место
    const at = Number(db.dataset.pwdel),
      [gone] = D.recipes.splice(at, 1);
    W.sel = '';
    commit(bc);
    if (gone)
      toastUndo(`Рецепт забыт: ${gone.name || 'рецепт'}.`, () => {
        D.recipes.splice(Math.min(at, D.recipes.length), 0, gone);
        W.sel = 'i:' + Math.min(at, D.recipes.length - 1);
        commit(bc);
      });
    return true;
  }
  const partB = t.closest('[data-pwpart]');
  if (partB && partB.dataset.pwwhy) {
    toast(partB.dataset.pwwhy + '.', 'bad');
    return true;
  }
  if (partB) {
    makePart(S, D, Number(partB.dataset.pwpart))
      .then(done => done && commit(bc))
      .catch(err => {
        console.error(err);
        toast('Изготовить не получилось: ' + ((err && err.message) || 'ошибка') + '. Попробуй еще раз.', 'err');
      });
    return true;
  }
  const mb = t.closest('[data-pwmake]');
  if (mb && mb.dataset.pwwhy) {
    // кнопка не гаснет заранее: по нажатию — что мешает
    toast(mb.dataset.pwwhy + '.', 'bad');
    return true;
  }
  if (mb && !mb.disabled) {
    mb.disabled = true;
    Promise.resolve(K.make(S, D, Number(mb.dataset.pwmake)))
      .catch(err => {
        console.error(err);
        toast('Изготовить не получилось: ' + ((err && err.message) || 'ошибка') + '. Попробуй еще раз.', 'err');
      })
      .then(() => commit(bc));
    return true;
  }
  return false;
}
function change(ev, bc) {
  const t = ev.target,
    K = C();
  if (t.dataset.pwq !== undefined) K.st.q = t.value;
  else if (t.dataset.pwt !== undefined) K.st.tools = t.value;
  else if (t.dataset.pwbuy !== undefined) K.st.buy = t.checked;
  // наценка или скидка на покупные материалы — общая с разделом «Ремесло» листа (Craft.st.pct)
  else if (t.dataset.pwpct !== undefined) K.st.pct = Math.max(-100, Math.min(1000, Number(t.value) || 0));
  else if (t.dataset.pwtier !== undefined) W.tier = t.value;
  else if (t.dataset.pwsec !== undefined) W.sec = t.value;
  else if (t.dataset.pwmat !== undefined) W.mat = t.value;
  else return;
  // тот же выбор качества, инструментов и наценки — в разделе «Ремесло» листа
  const c = cx(bc);
  if (c && c.rerender) c.rerender();
  bc.redraw();
}
function input(ev, bc) {
  if (!ev.target.matches('.pw-q')) return;
  W.q = ev.target.value.trim();
  const c = cx(bc),
    p =
      c &&
      C()
        .profsOf(c.S, c.D)
        .find(x => x.ru === bc.st.tab);
  if (!p) return;
  // точечно (ui-morph.js): список и карточка не пересоздаются целиком
  Morph.html(bc.view.querySelector('.pw-list'), listHtml(c.S, c.D, p));
  Morph.html(bc.view.querySelector('.pw-right'), detailHtml(c.S, c.D, p));
}
function onKey(ev, bc) {
  // [ и ] — прежняя и следующая закладка (не в полях ввода)
  if (
    (ev.code === 'BracketLeft' || ev.code === 'BracketRight') &&
    !ev.ctrlKey &&
    !ev.altKey &&
    !ev.metaKey &&
    !ev.target.matches('input, textarea, select')
  ) {
    const dir = ev.code === 'BracketLeft' ? 'prev' : 'next',
      b = bc.win.querySelector('.pw-nav .wv-arr.' + dir);
    if (b) {
      ev.preventDefault();
      ev.stopPropagation();
      b.click();
      const n = bc.win.querySelector('.pw-nav .wv-arr.' + dir);
      if (n) n.focus({ preventScroll: true });
    }
    return true;
  }
  // стрелки по списку рецептов
  if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && ev.target.matches('.pw-r, .pw-q')) {
    const L = [...bc.win.querySelectorAll('.pw-r')],
      i = L.indexOf(ev.target),
      n = L[ev.key === 'ArrowDown' ? i + 1 : Math.max(0, i - 1)];
    if (n) {
      ev.preventDefault();
      n.click();
    }
    return true;
  }
  // Esc в поле поиска сначала очищает его, окно закрывается следующим Esc
  if (ev.key === 'Escape' && ev.target.matches('.pw-q') && ev.target.value) {
    ev.stopPropagation();
    ev.target.value = '';
    W.q = '';
    bc.redraw();
    const q = bc.win.querySelector('.pw-q');
    if (q) q.focus();
    return true;
  }
  return false;
}

BookFrame.register({
  id: 'prof',
  label: 'Профессии',
  title: 'Профессии',
  icon: 'u-alchemy',
  can: ch => chCap(ch, 'crafts'),
  tabs,
  view,
  mount,
  click,
  change,
  input,
  key: onKey,
});

// раскладка в три колонки просит окно шире обычного окна-книги (720): при первом открытии за сеанс окно расширяется до 1180
// (не шире экрана) и встает по центру; дальше размер — как оставил игрок
function widen() {
  const w = BookFrame.win();
  if (!w || W.wide || innerWidth <= 560) return;
  W.wide = true;
  const r = w.getBoundingClientRect(),
    want = Math.min(1180, innerWidth - 16);
  if (r.width >= Math.min(980, want)) return;
  w.style.width = want + 'px';
  w.style.left = Math.max(0, Math.round((innerWidth - want) / 2)) + 'px';
}
// b — кнопка (data-prof у нее открывает сразу эту профессию), prof — имя профессии
async function open(b, e, prof) {
  const st = G$.state,
    cid = (b && b.dataset && b.dataset.cid) || (st && st.char && st.char.id);
  // из «Выучить рецепт» листа — сразу с неизученными рецептами
  if (b && b.dataset && b.dataset.pwlearnMode) W.learn = true;
  await BookFrame.open('prof', { cid, opener: b || undefined });
  widen();
  const want = prof || (b && b.dataset && b.dataset.prof);
  if (want) {
    BookFrame.ctx().st.tab = want;
    BookFrame.redraw();
  }
}
const isOpen = () => !!BookFrame.win() && BookFrame.cur().id === 'prof';
// лист перерисовался (новые материалы, другой персонаж) — книга следует за ним
const refresh = () => isOpen() && BookFrame.redraw();
const close = () => isOpen() && BookFrame.close();
Qol.act('profs', open);
const ProfWin = { open, close, refresh };
reg({ ProfWin: () => ProfWin });
export { ProfWin };

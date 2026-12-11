// Окно профессий АвПП (как книга профессий в WoW): обзор профессий персонажа с полоской ступени,
// окно профессии — поиск, фильтры, рецепты по группам, справа выбранный рецепт с ингредиентами «есть/нужно» и кнопкой «Создать».
// Расчеты и изготовление — из avpp-craft.js (Craft.make, Craft.costOf и др.): тот же бросок, качество, провал и списание материалов,
// что и в разделе «Ремесло» листа. Открывается кнопкой с data-qol="profs" (раздел «Ремесло», шапка листа).
// Окно поверх экрана: двигается за шапку, меняет размер, место помнится (kv «prof-win»).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc, icon, smartHit } from './util.js';
import { Qol } from './qol.js';

// состояние окна: открытая профессия ('' — обзор), выбранный рецепт (ключ), поиск, фильтры, свернутые группы
const W = { prof: '', sel: '', q: '', can: false, mats: false, learn: false, tier: '', fold: new Set() };
let geo = null,
  opener = null;
if (window.api && api.kvGet)
  api
    .kvGet('prof-win', null)
    .then(g => g && (geo = g))
    .catch(() => {});
const win = () => document.querySelector('.pw-win');
const C = () => G$.Craft;
// персонаж открытого листа: Craft.bind из листа GURPS; лист закрыт или открыт другой персонаж — окну не с кем работать
const cx = () => {
  const c = C() && C().ctx ? C().ctx() : null,
    A = G$.state;
  return c && A && A.view === 'char' && A.char && A.char.data === c.D ? c : null;
};
const saveGeo = () => {
  const w = win();
  if (!w || innerWidth <= 560) return;
  const r = w.getBoundingClientRect();
  geo = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  if (window.api && api.kvSet) api.kvSet('prof-win', geo);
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
    mats = n == null ? true : n > 0;
  return { learned: x.i >= 0, tierOk, n, mats, can: x.i >= 0 && tierOk && (mats || K.st.buy) };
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
  const G = new Map();
  L.sort((a, b) => a.r.tier - b.r.tier || a.r.name.localeCompare(b.r.name, 'ru')).forEach(x => {
    const g = grpOf(x.r, x.it);
    if (!G.has(g)) G.set(g, []);
    G.get(g).push(x);
  });
  if (!L.some(x => key(x) === W.sel)) W.sel = key(L[0]);
  return [...G.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'ru'))
    .map(([g, R]) => {
      const off = W.fold.has(p.ru + '|' + g) && !W.q;
      return `<div class="pw-grp"><button type="button" class="pw-gh" data-pwfold="${esc(g)}" aria-expanded="${!off}"><span>${esc(g)}</span><small>${R.length}</small><b aria-hidden="true">${
        off ? '+' : '−'
      }</b></button>${
        off
          ? ''
          : `<ul>${R.map(
              x =>
                `<li><button type="button" class="pw-r ${x.s.can ? 'can' : !x.s.learned ? 'new' : !x.s.tierOk ? 'hi' : 'lack'}${key(x) === W.sel ? ' on' : ''}" data-pwsel="${esc(key(x))}" aria-current="${
                  key(x) === W.sel
                }">${art(x.it && x.it.icon, 'sm')}<span>${esc(x.r.name)}${K.outOf(x.r) > 1 ? ' ×' + K.outOf(x.r) : ''}</span>${
                  x.s.learned && x.s.n ? `<em title="Хватит материалов на столько раз">[${x.s.n}]</em>` : ''
                }<small>${x.s.learned ? esc(K.TIERS[x.r.tier][0]) : 'не изучен'}</small></button></li>`
            ).join('')}</ul>`
      }</div>`;
    })
    .join('');
}
const key = x => (x.i >= 0 ? 'i:' + x.i : 'c:' + C().rkey(x.r));

// описание вещи без служебной части («Профессия: …. Ингредиенты: …», «Выход: …»)
const descOf = it =>
  String((it && it.notes) || '')
    .split(/\s*Профессия:/)[0]
    .trim();

function detailHtml(S, D, p) {
  const K = C(),
    x = recipes(S, D, p.ru).find(y => key(y) === W.sel);
  if (!x) return '<p class="muted pw-empty">Выбери рецепт слева.</p>';
  const r = x.r,
    it = K.libItem(S, r),
    s = stateOf(S, D, p, x),
    up = K.gradable(it),
    q = up ? K.st.q : '',
    cost = K.costOf(S, r, it, q),
    mats = K.matsOf(S, r, cost),
    tools = K.toolsOf(S, p.en),
    tk = K.toolKey(S, D, p.en, it && it.name),
    tm = (K.TOOLS.find(t => t[0] === tk) || [0, 0, 0])[2],
    qm = up ? (K.QUAL.find(t => t[0] === K.st.q) || [0, 0, 0])[2] : 0,
    eff = p.lvl + tm + qm,
    sg = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
  const ings =
    r.ings && r.ings.length
      ? `<div class="pw-ings">${r.ings
          .map(([n, need]) => {
            const h = K.have(D, n),
              li = byName(S, n);
            return `<div class="pw-ing ${h >= need ? 'ok' : 'bad'}">${art(li && li.icon, 'sm')}<span><b>${h}/${need}</b> ${esc(n)}</span></div>`;
          })
          .join('')}</div>`
      : `<p class="small muted">Ингредиенты не заданы: материалы покупаются на ${K.coinTxt(K.buyOf(cost))} (половина цены вещи${K.pctTxt() ? ',' + K.pctTxt().slice(2, -1) : ''}).</p>`;
  const why = !s.learned
    ? 'Сначала выучи рецепт'
    : !s.tierOk
      ? K.tierOff(r.tier)
        ? 'Ступень Мастер пока недоступна'
        : 'Ступень профессии ниже ступени рецепта'
      : !s.mats && !K.st.buy
        ? 'Не хватает материалов (или отметь «Материалы покупаю»)'
        : '';
  return `<div class="pw-dh">${art(it && it.icon, 'lg')}<div><h3>${esc(r.name)}${K.outOf(r) > 1 ? ' ×' + K.outOf(r) : ''}</h3>
      <p class="small"><span class="${s.tierOk ? '' : 'bad'}">Ступень: ${esc(K.tierName(r.tier))}</span>${
        r.key !== undefined || r.vname ? ` · ${r.vname ? 'материал' : 'металл'}: ${esc(K.mlabel(S, r).toLowerCase())}` : ''
      }${s.learned ? '' : ' · <span class="warn">не изучен</span>'}</p>
      ${
        tools.length
          ? `<p class="small ${tools.some(n => K.have(D, n) > 0) || tools.includes(it && it.name) ? 'muted' : 'bad'}">Инструменты: ${esc(tools.join(' или '))}${
              tools.some(n => K.have(D, n) > 0) ? ' — есть' : tools.includes(it && it.name) ? ' — не нужны для этой вещи' : ' — нет, −5'
            }</p>`
          : ''
      }</div></div>
    ${descOf(it) ? `<p class="pw-desc">${esc(descOf(it))}</p>` : ''}
    <h4>Ингредиенты</h4>${ings}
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
        ? `<button type="button" class="btn ghost sm" data-pwdel="${x.i}" title="Убрать рецепт из изученных">Забыть</button>`
        : `<button type="button" class="btn ghost sm" data-pwlearn="${esc(K.rkey(r))}">Выучить рецепт</button>`
    }<span class="sp"></span><button type="button" class="btn" data-pwmake="${x.i}"${why ? ` disabled title="${esc(why)}"` : ''}>${icon('dice')}Создать</button></div>
    ${why ? `<p class="small muted pw-why">${esc(why)}.</p>` : ''}`;
}

function profHtml(S, D, p) {
  return `<div class="pw-top">${C().profIco(p.ru)}<b>${esc(p.ru)}</b><small class="muted">навык ${p.lvl}</small>${bar(p)}</div>
    <div class="pw-cols"><div class="pw-left">
      <input type="search" class="pw-q" placeholder="Найти рецепт или ингредиент" aria-label="Найти рецепт" value="${esc(W.q)}">
      <div class="pw-flt" role="group" aria-label="Фильтры">
        <button type="button" class="cs-chip" data-pwf="can" aria-pressed="${W.can}" title="Изучен, ступень позволяет, материалов хватает">Можно сделать</button>
        <button type="button" class="cs-chip" data-pwf="mats" aria-pressed="${W.mats}" title="Своих материалов хватает хотя бы на раз">Есть материалы</button>
        <button type="button" class="cs-chip" data-pwf="learn" aria-pressed="${W.learn}" title="Показать и рецепты, которых персонаж еще не знает">Неизученные</button>
        <select data-pwtier="1" aria-label="Ступень рецепта"><option value="">Все ступени</option>${C()
          .TIERS.map((t, i) => (C().tierOff(i) ? '' : `<option value="${i}"${W.tier === String(i) ? ' selected' : ''}>${t[0]}</option>`))
          .join('')}</select>
      </div>
      <div class="pw-list">${listHtml(S, D, p)}</div>
    </div><div class="pw-right">${detailHtml(S, D, p)}</div></div>`;
}

function draw(focusSel) {
  const w = win(),
    c = cx();
  if (!w) return;
  if (!c || !c.D) {
    w.querySelector('.pw-view').innerHTML = '<p class="muted pw-empty">Открой лист персонажа АвПП с профессией.</p>';
    return;
  }
  const { S, D } = c,
    P = C().profsOf(S, D),
    p = P.find(x => x.ru === W.prof);
  if (W.prof && !p) W.prof = '';
  const list = w.querySelector('.pw-list'),
    y = list ? list.scrollTop : 0,
    // перерисовка во время ввода поиска не сбивает фокус и курсор
    qa = document.activeElement && document.activeElement.matches('.pw-q') ? document.activeElement.selectionStart : null;
  w.querySelector('.pw-tabs').innerHTML =
    `<button type="button" class="pw-tab${p ? '' : ' on'}" data-pwprof="" title="Все профессии" aria-pressed="${!p}">${icon('journal')}</button>` +
    P.map(
      x =>
        `<button type="button" class="pw-tab${p === x ? ' on' : ''}" data-pwprof="${esc(x.ru)}" title="${esc(x.ru)}" aria-label="${esc(x.ru)}" aria-pressed="${p === x}">${C().profIco(x.ru)}</button>`
    ).join('');
  w.querySelector('.qw-nm span').textContent = p ? p.ru : 'Профессии';
  w.querySelector('.pw-view').innerHTML = p ? profHtml(S, D, p) : overview(S, D, P);
  const l2 = w.querySelector('.pw-list');
  if (l2) l2.scrollTop = y;
  const q2 = w.querySelector('.pw-q');
  if (qa != null && q2 && !focusSel) {
    q2.focus();
    q2.setSelectionRange(qa, qa);
  }
  if (focusSel) {
    const f = w.querySelector(focusSel);
    if (f) f.focus();
  }
}

// после изменения персонажа: сохранить и перерисовать лист (он обновит Craft.ctx), затем окно
function commit() {
  const c = cx();
  if (c) {
    c.save && c.save();
    c.rerender && c.rerender();
  }
  draw();
}

async function onClick(ev) {
  const t = ev.target,
    c = cx(),
    K = C();
  if (t.closest('[data-pwx]')) return close();
  const pb = t.closest('[data-pwprof]');
  if (pb) {
    W.prof = pb.dataset.pwprof;
    W.sel = '';
    return draw(W.prof ? '.pw-q' : null);
  }
  if (!c) return;
  const { S, D } = c;
  const f = t.closest('[data-pwf]');
  if (f) {
    W[f.dataset.pwf] = !W[f.dataset.pwf];
    return draw();
  }
  const g = t.closest('[data-pwfold]');
  if (g) {
    const k = W.prof + '|' + g.dataset.pwfold;
    W.fold.has(k) ? W.fold.delete(k) : W.fold.add(k);
    return draw();
  }
  const sb = t.closest('[data-pwsel]');
  if (sb) {
    W.sel = sb.dataset.pwsel;
    return draw(`[data-pwsel="${CSS.escape(W.sel)}"]`);
  }
  const lb = t.closest('[data-pwlearn]');
  if (lb) {
    const r = K.catalog(S).find(x => K.rkey(x) === lb.dataset.pwlearn);
    if (!r) return;
    D.recipes = [...(D.recipes || []), { id: Math.random().toString(36).slice(2, 10), ...JSON.parse(JSON.stringify(r)) }];
    W.sel = 'i:' + (D.recipes.length - 1);
    return commit();
  }
  const db = t.closest('[data-pwdel]');
  if (db) {
    D.recipes.splice(Number(db.dataset.pwdel), 1);
    W.sel = '';
    return commit();
  }
  const mb = t.closest('[data-pwmake]');
  if (mb && !mb.disabled) {
    mb.disabled = true;
    await K.make(S, D, Number(mb.dataset.pwmake));
    return commit();
  }
}
function onChange(ev) {
  const t = ev.target,
    K = C();
  if (t.dataset.pwq !== undefined) K.st.q = t.value;
  else if (t.dataset.pwt !== undefined) K.st.tools = t.value;
  else if (t.dataset.pwbuy !== undefined) K.st.buy = t.checked;
  // наценка или скидка на покупные материалы — общая с разделом «Ремесло» листа (Craft.st.pct)
  else if (t.dataset.pwpct !== undefined) K.st.pct = Math.max(-100, Math.min(1000, Number(t.value) || 0));
  else if (t.dataset.pwtier !== undefined) W.tier = t.value;
  else return;
  // тот же выбор качества и инструментов — в разделе «Ремесло» листа
  const c = cx();
  if (c && c.rerender) c.rerender();
  draw();
}

function mkWin() {
  let w = win();
  if (w) return w;
  w = document.createElement('section');
  w.className = 'qwin pw-win';
  w.dataset.nodock = '1';
  w.setAttribute('role', 'dialog');
  w.setAttribute('aria-label', 'Профессии');
  const g = geo || {},
    Wd = Math.min(g.w || 760, innerWidth - 16),
    H = Math.min(g.h || Math.round(innerHeight * 0.8), innerHeight - 16),
    X = Math.max(0, Math.min(innerWidth - Math.min(Wd, 120), g.x != null ? g.x : Math.round((innerWidth - Wd) / 2))),
    Y = Math.max(0, Math.min(innerHeight - 60, g.y != null ? g.y : 56));
  w.style.cssText = `left:${X}px;top:${Y}px;width:${Wd}px;height:${H}px;z-index:75`;
  w.innerHTML =
    `<header class="qw-h"><b class="qw-nm">${icon('u-alchemy')}<span>Профессии</span></b><span class="sp"></span>` +
    `<button type="button" class="x" data-pwx="1" title="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>` +
    `<div class="pw-main"><nav class="pw-tabs" aria-label="Профессии"></nav><div class="pw-view"></div></div>`;
  document.body.appendChild(w);
  w.addEventListener('pointerdown', () => (w.style.zIndex = '76'));
  w.addEventListener('pointerdown', e => {
    const hd = e.target.closest('.qw-h');
    if (!hd || e.button !== 0 || e.target.closest('button, select, input') || innerWidth <= 560) return;
    const r = w.getBoundingClientRect(),
      ox = e.clientX - r.left,
      oy = e.clientY - r.top;
    const mv = ev => {
      w.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - ox)) + 'px';
      w.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)) + 'px';
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      saveGeo();
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  });
  if (window.ResizeObserver) {
    let first = true,
      tm = 0;
    new ResizeObserver(() => {
      if (first) return (first = false);
      clearTimeout(tm);
      tm = setTimeout(saveGeo, 250);
    }).observe(w);
  }
  w.addEventListener('click', ev => {
    onClick(ev).catch(err => console.error(err));
  });
  w.addEventListener('change', onChange);
  w.addEventListener('input', ev => {
    if (!ev.target.matches('.pw-q')) return;
    W.q = ev.target.value.trim();
    const c = cx(),
      p =
        c &&
        C()
          .profsOf(c.S, c.D)
          .find(x => x.ru === W.prof);
    if (!p) return;
    w.querySelector('.pw-list').innerHTML = listHtml(c.S, c.D, p);
    w.querySelector('.pw-right').innerHTML = detailHtml(c.S, c.D, p);
  });
  w.addEventListener('keydown', ev => {
    // стрелки по списку рецептов
    if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && ev.target.matches('.pw-r, .pw-q')) {
      const L = [...w.querySelectorAll('.pw-r')],
        i = L.indexOf(ev.target),
        n = L[ev.key === 'ArrowDown' ? i + 1 : Math.max(0, i - 1)];
      if (n) {
        ev.preventDefault();
        n.click();
      }
      return;
    }
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      if (ev.target.matches('.pw-q') && ev.target.value) {
        ev.target.value = '';
        W.q = '';
        return draw('.pw-q');
      }
      close();
    }
  });
  return w;
}
function close() {
  const w = win();
  if (!w) return;
  saveGeo();
  const back = w.contains(document.activeElement) || document.activeElement === document.body ? opener : null;
  w.remove();
  opener = null;
  if (back && back.isConnected) back.focus();
}
// b — кнопка (data-prof у нее открывает сразу эту профессию)
function open(b, e, prof) {
  const a0 = document.activeElement;
  if (!win() && a0 && a0 !== document.body) opener = a0;
  const want = prof || (b && b.dataset && b.dataset.prof);
  if (want !== undefined && want !== null) W.prof = want;
  mkWin();
  draw(W.prof ? '.pw-q' : '.pw-card, .pw-tab');
}
// лист перерисовался (новые материалы, другой персонаж) — окно следует за ним
const refresh = () => win() && draw();
// Esc закрывает окно и когда фокус вне его (после перетаскивания или перерисовки), если поверх нет обычного окна
document.addEventListener('keydown', e => {
  const w = win();
  if (e.key !== 'Escape' || !w || document.querySelector('#mdl') || w.contains(e.target)) return;
  if (e.target.closest && e.target.closest('.qwin, input, textarea, select, [contenteditable]')) return;
  close();
});
Qol.act('profs', open);
const ProfWin = { open, close, refresh };
reg({ ProfWin: () => ProfWin });
export { ProfWin };

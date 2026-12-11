// Книга профессий АвПП (как книга профессий в WoW) на общем каркасе окна-книги (book-frame.js, id 'prof'):
// закладки справа — «Все» (обзор профессий с полоской ступени) и каждая профессия персонажа; внизу — переключатель
// «Заклинания | Профессии». В профессии: поиск, фильтры, рецепты по группам, справа выбранный рецепт с ингредиентами
// «есть/нужно», наценкой на покупные материалы и кнопкой «Создать».
// Расчеты и изготовление — из avpp-craft.js (Craft.make, Craft.costOf и др.): тот же бросок, качество, провал и списание материалов,
// что и в разделе «Ремесло» листа. Открывается кнопкой с data-qol="profs" (раздел «Ремесло», шапка листа).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc, icon, smartHit, toast, toastUndo } from './util.js';
import { Qol } from './qol.js';
import { BookFrame } from './book-frame.js';

// выбранный рецепт (ключ), поиск, фильтры, свернутые группы; открытая профессия — закладка книги (ctx.st.tab: 'all' или имя)
const W = { sel: '', q: '', can: false, mats: false, learn: false, tier: '', fold: new Set(), ly: 0 };
const ALL = 'all';
const C = () => G$.Craft;
// персонаж книги: открыт в листе — данные, сохранение и перерисовка листа (Craft.bind); иначе — сохранение на диск
const cx = bc => {
  const k = C() && C().ctx ? C().ctx() : null;
  if (k && bc.ch && k.D === bc.ch.data) return k;
  if (!bc.ch || !bc.S || !(bc.S.lib || {}).setting) return null;
  return { S: bc.S, D: bc.ch.data, save: () => window.api && api.charSave && api.charSave(bc.ch), rerender: null };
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
    }<span class="sp"></span><button type="button" class="btn" data-pwmake="${x.i}"${
      why ? ` data-pwwhy="${esc(why)}" aria-describedby="pwWhy"` : ''
    }>${icon('dice')}Создать</button></div>
    ${why ? `<p class="small muted pw-why" id="pwWhy">${esc(why)}.</p>` : ''}`;
}

function profHtml(S, D, p) {
  return `<div class="pw-top">${C().profIco(p.ru)}<b>${esc(p.ru)}</b><small class="muted">навык ${p.lvl}</small>${bar(p)}</div>
    <div class="pw-cols"><div class="pw-left">
      <input type="search" class="pw-q" data-pwsearch="1" placeholder="Рецепт или ингредиент" aria-label="Найти рецепт или ингредиент" value="${esc(W.q)}">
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
  return p ? profHtml(c.S, c.D, p) : `<div class="pw-ov">${overview(c.S, c.D, P)}</div>`;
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
    const q = bc.win && bc.win.querySelector('.pw-q');
    if (q) q.focus();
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
    W.fold.has(k) ? W.fold.delete(k) : W.fold.add(k);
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
  bc.view.querySelector('.pw-list').innerHTML = listHtml(c.S, c.D, p);
  bc.view.querySelector('.pw-right').innerHTML = detailHtml(c.S, c.D, p);
}
function onKey(ev, bc) {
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
  can: ch => !!ch && ch.system === 'avpp',
  tabs,
  view,
  mount,
  click,
  change,
  input,
  key: onKey,
});

// b — кнопка (data-prof у нее открывает сразу эту профессию), prof — имя профессии
async function open(b, e, prof) {
  const st = G$.state,
    cid = (b && b.dataset && b.dataset.cid) || (st && st.char && st.char.id);
  await BookFrame.open('prof', { cid, opener: b || undefined });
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

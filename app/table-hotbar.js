import { TS } from './table-state.js';
import { G$, reg } from './reg.js';
import { HTM, alignTo, snapPx, $, $$, dmgMin, esc, gurpsHurt, icon, rollAny, rollConfirm, toast } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { Vfx } from './table-vfx.js';
// Стол: панель быстрых действий внизу (как панель макросов Foundry). 10 наборов по 10 ячеек; клавиши 1…0 — ячейки текущего набора,
// Shift+цифра или колесо мыши над панелью — набор. На ячейку перетаскивают кнопку броска с листа (в любом окне) или из окна персонажа,
// атаку из панели токена, запись чата; правый щелчок — макрос (команды чата по строке), свой бросок, переименовать, значок, очистить.
// Ячейка повторяет тот же бросок через rollAny: кто видит — режим чата. Хранится в kv «hotbar».
// VTT Workshop © Sardor Isakhodjaev
const KEY = 'hotbar',
  SETS = 10,
  N = 10,
  KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const ICONS = [
  ['dice', 'Кубы'],
  ['u-attack-melee', 'Ближний бой'],
  ['u-attack-ranged', 'Дальний бой'],
  ['u-damage', 'Урон'],
  ['u-defense', 'Защита'],
  ['u-dodge', 'Уклонение'],
  ['u-skills', 'Навык'],
  ['u-attributes', 'Атрибут'],
  ['u-magic', 'Магия'],
  ['u-heal', 'Лечение'],
  ['u-vision', 'Восприятие'],
  ['u-initiative', 'Инициатива'],
  ['u-chat', 'Сообщение'],
  ['u-whisper', 'Шепот'],
  ['u-music', 'Звук'],
  ['u-potion', 'Зелье'],
];
// кнопки бросков листа и окна персонажа, которые можно перетащить на панель
const SRC =
  'button[data-wroll], button[data-gdmg], button[data-roll], button[data-aroll], button[data-pr], button[data-qg], button[data-qd], button[data-qp], button[data-qr], button[data-tatk]';
let H = null;
async function load() {
  if (!H) H = (await api.kvGet(KEY, null)) || { set: 0, slots: {} };
  H.slots = H.slots || {};
  H.set = Math.max(0, Math.min(SETS - 1, Number(H.set) || 0));
  return H;
}
let saveT = 0;
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => api.kvSet(KEY, H), 150);
}
// ---------- что лежит в ячейке: из кнопки ----------
const charHere = b => {
  const w = b.closest('[data-qcid]');
  if (w) return w.dataset.qcid;
  const st = G$.state;
  return st && st.view === 'char' && st.char ? st.char.id : '';
};
const label = b =>
  String(b.title || b.innerText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
function fromButton(b) {
  const d = b.dataset,
    cid = charHere(b);
  if (d.wroll) {
    let sp = null;
    try {
      sp = JSON.parse(d.wroll);
    } catch (e) {
      return null;
    }
    return { kind: 'roll', spec: sp, name: sp.title || label(b), charId: cid };
  }
  if (d.gdmg) {
    const m = String(d.gdmg).match(/(\d+)d([+-]\d+)?(?:x(\d+))?/);
    if (!m) return null;
    const title = 'Урон: ' + (d.gdt || '');
    return {
      kind: 'roll',
      name: title,
      charId: cid,
      spec: {
        kind: 'expr',
        title,
        expr: m[3] ? `(${m[1]}d6${m[2] || ''})*${m[3]}` : `${m[1]}d6${m[2] || ''}`,
        ...dmgMin(d.gdmg),
        hurt: gurpsHurt(d.gdmg, 'torso'),
      },
    };
  }
  if (d.qg) {
    const [t, n] = d.qg.split('|');
    return { kind: 'quick', attrs: { qg: d.qg }, name: t, charId: cid, target: Number(n) };
  }
  if (d.qd) return { kind: 'quick', attrs: { qd: d.qd }, name: d.qd.split('|')[0], charId: cid };
  if (d.qp) return { kind: 'quick', attrs: { qp: d.qp }, name: label(b) || d.qp, charId: cid };
  // PF2e: проверки листа (восприятие, спасброски, навыки, инициатива) — то же окно модификаторов, что у листа
  if (d.pr && /^(per|init|save:|sk:)/.test(d.pr)) {
    const row = b.closest('tr, label, div'),
      nm = row && row.querySelector('small, td, span') ? row.querySelector('small, td, span').textContent.trim() : '';
    return {
      kind: 'quick',
      attrs: { qp: d.pr === 'init' ? 'per' : d.pr },
      name: (nm || label(b) || d.pr).replace(/\s+[А-Я]$/, '').slice(0, 40),
      charId: cid,
    };
  }
  if (d.pr) return { kind: 'click', sel: `[data-pr="${d.pr}"]`, name: label(b) || d.pr, charId: cid };
  if (d.qr !== undefined) return { kind: 'fom', skill: d.qr, name: d.qr || 'Навык +0', charId: cid };
  if (d.roll) return { kind: 'fom', skill: d.roll, name: d.roll, charId: cid };
  if (d.aroll) return { kind: 'click', sel: `[data-aroll="${d.aroll}"]`, name: label(b) || 'Атака', charId: cid };
  if (d.tatk !== undefined && TS.sel) {
    const tr = b.closest('tr, li, div');
    return {
      kind: 'tatk',
      tid: TS.sel.id,
      i: Number(d.tatk),
      name: `${TS.sel.name || 'Токен'}: ${label(tr && tr.querySelector('b') ? tr.querySelector('b') : b)}`,
    };
  }
  return null;
}
// перетаскивание кнопок бросков: кнопка становится перетаскиваемой при наведении (листы не правятся)
document.addEventListener(
  'mouseover',
  e => {
    const b = e.target.closest && e.target.closest(SRC);
    if (b && !b.draggable) b.draggable = true;
  },
  true
);
document.addEventListener(
  'dragstart',
  e => {
    const b = e.target.closest && e.target.closest(SRC);
    if (!b || !e.dataTransfer) return;
    const o = fromButton(b);
    if (!o) return;
    e.dataTransfer.setData('text/vtt-hot', JSON.stringify(o));
    e.dataTransfer.effectAllowed = 'copy';
  },
  true
);
// ---------- выполнить ----------
async function charName(id) {
  if (!id) return '';
  const c = TS.chars[id] || (G$.state && G$.state.char && G$.state.char.id === id ? G$.state.char : await api.charLoad(id));
  return (c && c.name) || '';
}
// атака из окна персонажа в ячейке старой версии: без урона и персонажа — урон берется из текущего листа
async function atkFill(s) {
  const sp = s.spec;
  if (sp.kind !== 'gurps' || !/: атака$/.test(sp.title || '') || (sp.dmg && sp.cid) || !s.charId) return sp;
  try {
    const c = TS.chars[s.charId] || (await api.charLoad(s.charId)),
      S = await api.sysGet(c.system),
      E = G$.Sys.eng(S);
    if (E && E.lib) await E.lib(S);
    const L = (E && E.strikeList && E.strikeList(S, c.data)) || [],
      a = L.filter(x => String(sp.title).startsWith(x.name)).sort((x, y) => y.name.length - x.name.length)[0],
      raw = a && (a.raw || a.dmg);
    return {
      ...sp,
      cid: s.charId,
      tags: sp.tags || [a && a.ranged ? 'ratk' : 'atk'],
      ...(raw && !sp.dmg ? { dmg: raw, dloc: sp.dloc || 'torso' } : {}),
    };
  } catch (e) {
    return { ...sp, cid: s.charId };
  }
}
// fast — без окна подтверждения броска (Shift при щелчке), как у кнопок листа
async function run(s, fast = false, quick = false) {
  if (!s) return;
  if (s.kind === 'macro') {
    if (!G$.Chat) return toast('Чат недоступен', 'bad');
    return G$.Chat.run(s.text || '', { who: s.who || undefined });
  }
  if (s.kind === 'roll') {
    const who = s.spec.who || (await charName(s.charId));
    const sp = { ...(await atkFill(s)), who };
    return G$.ROLL_CONFIRM && !fast ? rollConfirm(sp) : rollAny(sp);
  }
  // эффект (взрыв, луч, струя…): ячейка включает инструмент «Эффекты» с сохраненными видом, стихией и радиусом — дальше щелчок или протяжка по карте
  if (s.kind === 'vfx') {
    if (!TS.sc || !Hotbar.T) return toast('Открой стол, чтобы поставить эффект', 'bad');
    TS.vfx = { k: s.vfx.k, el: s.vfx.el, r: s.vfx.r || 2 };
    // квиккаст (клавиша ячейки): цель — там, куда наведена мышь, без щелчка; струя, луч и снаряд идут от выбранного токена
    if (quick && s.vfx.quick !== false && TS.mouseW && Date.now() - (TS.mouseWAt || 0) < 8000) {
      const [mx, my] = TS.mouseW,
        V = TS.vfx,
        cs = Hotbar.T.cell ? Hotbar.T.cell() : 50;
      if (Vfx.ranged(V.k)) {
        const t = TS.sel && TS.sc && TS.sc.tokens.includes(TS.sel) ? TS.sel : null;
        if (!t) return toast('Выбери токен-источник: эффект пойдет от него к курсору', 'bad');
        const sx = t.x + (t.size * cs) / 2,
          sy = t.y + (t.size * cs) / 2;
        return Hotbar.T.vfxFire({ k: V.k, el: V.el, x: sx, y: sy, x2: mx, y2: my });
      }
      return Hotbar.T.vfxFire({ k: V.k, el: V.el, r: V.r, x: mx, y: my, x2: mx, y2: my });
    }
    Hotbar.T.setTool('vfx');
    return toast(
      `${s.name}: ${Vfx.ranged(s.vfx.k) ? 'протяни от источника до цели' : Vfx.hold(s.vfx.k) ? 'зажми кнопку и веди мышью' : 'щелкни по карте'}`
    );
  }
  if (s.kind === 'quick') return G$.Quick.replay(s.charId, s.attrs);
  if (s.kind === 'fom') {
    const c = TS.chars[s.charId] || (await api.charLoad(s.charId));
    if (!c) return toast('Персонаж не найден', 'bad');
    const S = await api.sysGet(c.system),
      v = s.skill ? FOM2.skills(S, c.data)[s.skill] || 0 : 0;
    return rollAny({ kind: 'fate', title: `${c.name}: ${s.skill || 'навык +0'}`, mod: v, tags: ['skill'], who: c.name || '' });
  }
  if (s.kind === 'click') {
    const b = $(s.sel);
    if (b) return b.click();
    return toast('Открой лист этого персонажа, чтобы повторить это действие', 'bad');
  }
  if (s.kind === 'tatk') {
    const t = TS.sc && TS.sc.tokens.find(q => q.id === s.tid);
    if (!t) return toast('Токена с этой атакой нет на сцене', 'bad');
    TS.sel = t;
    TS.multi = [];
    if (Hotbar.T) Hotbar.T.panel();
    const b = TS.root && $(`.tb-r [data-tatk="${s.i}"]`, TS.root);
    if (b) return b.click();
    return toast('Атака недоступна: выбери цель в панели токена', 'bad');
  }
}
// ---------- разметка ----------
const slotOf = i => H && H.slots[H.set * N + i];
const ICO = s =>
  s.icon ||
  (s.kind === 'macro'
    ? /^\/w/.test(s.text || '')
      ? 'u-whisper'
      : /^\/(r|gr|br|g)\b/.test(s.text || '')
        ? 'dice'
        : 'u-chat'
    : s.kind === 'vfx'
      ? 'u-magic'
      : s.kind === 'tatk'
        ? 'u-attack'
        : /урон/i.test(s.name || '')
          ? 'u-damage'
          : 'dice');
function html() {
  const cells = KEYS.map((k, i) => {
    const s = slotOf(i);
    return HTM`<button type="button" class="hot-s${s ? ' on' : ''}" data-hslot="${i}" title="${esc(s ? s.name + ' (' + k + '). Правый щелчок — изменить' : 'Пустая ячейка ' + k + ' (клавиша ' + k + '): перетащи сюда бросок с листа или правый щелчок — макрос')}">\
      <kbd>${k}</kbd>${s ? icon(ICO(s)) : ''}<span>${esc(s ? s.name : '')}</span></button>`;
  }).join('');
  return HTM`<button type="button" class="hot-bsk" data-thbsk="1" title="Модификаторы к следующему броску">${esc(($('#bskBtn') || {}).textContent || '±0')}</button>\
    <div class="hot-cells">${cells}</div>\
    <div class="hot-set"><button type="button" class="x" data-hset="-1" title="Предыдущий набор (колесо мыши, Shift+цифра — набор по номеру)" aria-label="Предыдущий набор">${icon('u-chevron-up')}</button><b title="Набор ячеек (Shift+цифра)">${H.set + 1}</b><button type="button" class="x" data-hset="1" title="Следующий набор (колесо мыши, Shift+цифра — набор по номеру)" aria-label="Следующий набор">${icon('u-chevron-down')}</button></div>`;
}
let host = null;
function paint() {
  if (!host || !host.isConnected || !H) return;
  host.innerHTML = html();
}
// ---------- окна правки ----------
function editMacro(i, s) {
  const o = s && s.kind === 'macro' ? s : { kind: 'macro', name: 'Макрос', text: '' },
    CM = (G$.Chat && G$.Chat.CMDS) || [];
  const box = G$.Rules.modal(
    HTM`<h2>${s ? 'Изменить макрос' : 'Новый макрос'}</h2>\
      <label class="f">Название<input data-hm="name" value="${esc(o.name || '')}"></label>\
      <label class="f">Значок<select data-hm="icon"><option value="">по смыслу</option>${ICONS.map(([k, n]) => `<option value="${k}"${o.icon === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>\
      <label class="f">Команды, по одной в строке<textarea rows="5" data-hm="text" placeholder="/r 3d6&#10;/me достает меч">${esc(o.text || '')}</textarea></label>\
      <details class="tb-menu"><summary>Какие команды есть</summary><div><ul class="small">${CM.map(([k, d]) => `<li><b>${esc(k)}</b> — ${esc(d)}</li>`).join('')}</ul><p class="small muted">Строка без «/» уходит в чат обычным сообщением.</p></div></details>\
      <div class="row gap"><button type="button" class="btn" data-hmok="1">Сохранить</button></div>`
  );
  box.addEventListener('click', e => {
    if (!e.target.closest('[data-hmok]')) return;
    const v = k => $(`[data-hm="${k}"]`, box).value;
    const text = v('text').trim();
    if (!text) return toast('Впиши хотя бы одну команду', 'bad');
    put(i, { kind: 'macro', name: v('name').trim() || 'Макрос', icon: v('icon'), text });
    $('#mdl').remove();
  });
}
function editRoll(i, s) {
  const o = s && s.kind === 'roll' && s.spec.kind === 'expr' ? s : null;
  const box = G$.Rules.modal(
    HTM`<h2>Свой бросок</h2><label class="f">Название<input data-hr="name" value="${esc(o ? o.name : 'Бросок')}"></label>\
      <label class="f">Кубы, например 2d6+3 или 1d20+5<input data-hr="expr" value="${esc(o ? o.spec.expr : '1d20')}"></label>\
      <div class="row gap"><button type="button" class="btn" data-hrok="1">Сохранить</button></div>`
  );
  box.addEventListener('click', e => {
    if (!e.target.closest('[data-hrok]')) return;
    const name = $('[data-hr="name"]', box).value.trim() || 'Бросок',
      expr = $('[data-hr="expr"]', box).value.replace(/\s+/g, '');
    if (!/\d*d\d+/i.test(expr) && !/^\d+([+-]\d+)*$/.test(expr)) return toast('Не понял кубы: впиши, например, 2d6+3', 'bad');
    put(i, { kind: 'roll', name, spec: { kind: 'expr', expr, title: name } });
    $('#mdl').remove();
  });
}
function editVfx(i, s) {
  const o = s && s.kind === 'vfx' ? s.vfx : { k: 'burst', el: 'fire', r: 2 },
    st = { quick: true, ...o };
  const nm = () => `${Vfx.ELEM[st.el][0]} · ${(Vfx.KINDS.find(k => k[0] === st.k) || [])[1].split(' · ')[0]}`;
  const draw = box => {
    const radius = !(Vfx.ranged(st.k) || Vfx.hold(st.k));
    box.querySelector('.hv-b').innerHTML =
      HTM`<label class="f">Эффект<select data-hv="k">${Vfx.KINDS.map(([k, n]) => `<option value="${k}"${st.k === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>      <div class="tb-vel" role="group" aria-label="Стихия">${Object.entries(
        Vfx.ELEM
      )
        .map(
          ([k, v]) =>
            `<button type="button" class="tb-ib wide${st.el === k ? ' on' : ''}" data-hvel="${k}" aria-pressed="${st.el === k}"><i class="tb-vdot" style="background:${Vfx.DOT[k] || '#888'}"></i>${v[0]}</button>`
        )
        .join(
          ''
        )}</div>      ${radius ? HTM`<label class="f">Радиус, клеток<input type="number" min="0.5" max="12" step="0.5" data-hv="r" value="${st.r}"></label>` : ''}      <label class="chk small"><input type="checkbox" data-hv="quick"${st.quick === false ? '' : ' checked'}><span>Клавиша ячейки применяет сразу: куда наведена мышь (у луча — от выбранного токена)</span></label>      <label class="f">Название<input data-hv="name" value="${esc(s && s.kind === 'vfx' && s.name !== nm0 ? s.name : '')}" placeholder="${esc(nm())}"></label>`;
  };
  const nm0 = s && s.kind === 'vfx' ? `${Vfx.ELEM[o.el][0]} · ${(Vfx.KINDS.find(k => k[0] === o.k) || ['', ''])[1].split(' · ')[0]}` : '';
  const box = G$.Rules.modal(
    HTM`<h2>Эффект в ячейке ${KEYS[i]}</h2><p class="small muted">Ячейка включает инструмент «Эффекты» с этими настройками. Дальше щелчок по карте, а у струи, луча и снаряда — протяжка.</p><div class="hv-b"></div><div class="row gap"><button type="button" class="btn" data-hvok="1">Сохранить</button></div>`
  );
  draw(box);
  box.addEventListener('change', e => {
    const k = e.target.dataset.hv;
    if (k === 'k') {
      st.k = e.target.value;
      draw(box);
    }
  });
  box.addEventListener('click', e => {
    const el = e.target.closest('[data-hvel]');
    if (el) {
      st.el = el.dataset.hvel;
      return draw(box);
    }
    if (!e.target.closest('[data-hvok]')) return;
    const r = $('[data-hv="r"]', box);
    const v = {
      k: st.k,
      el: st.el,
      r: r ? Math.max(0.5, Math.min(12, Number(r.value) || 2)) : st.r || 2,
      quick: $('[data-hv="quick"]', box).checked,
    };
    put(i, { kind: 'vfx', vfx: v, name: $('[data-hv="name"]', box).value.trim() || nm(), icon: s && s.icon });
    $('#mdl').remove();
  });
}
function rename(i, s) {
  const box = G$.Rules.modal(
    HTM`<h2>Ячейка ${KEYS[i]}</h2><label class="f">Название<input data-hn="name" value="${esc(s.name || '')}"></label>\
      <label class="f">Значок<select data-hn="icon"><option value="">по смыслу</option>${ICONS.map(([k, n]) => `<option value="${k}"${s.icon === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>\
      <div class="row gap"><button type="button" class="btn" data-hnok="1">Сохранить</button></div>`
  );
  box.addEventListener('click', e => {
    if (!e.target.closest('[data-hnok]')) return;
    put(i, { ...s, name: $('[data-hn="name"]', box).value.trim() || s.name, icon: $('[data-hn="icon"]', box).value });
    $('#mdl').remove();
  });
}
function put(i, s) {
  const k = H.set * N + i;
  if (s) H.slots[k] = s;
  else delete H.slots[k];
  persist();
  paint();
}
function menu(i, x, y) {
  closeMenu();
  const s = slotOf(i),
    m = document.createElement('div');
  m.className = 'tkm hot-m';
  m.id = 'hotm';
  m.innerHTML = s
    ? HTM`<b>${esc(s.name)}</b><button type="button" data-hk="run">${icon('u-play')}Выполнить</button><button type="button" data-hk="ren">${icon('u-edit')}Переименовать и значок</button>${
        s.kind === 'macro' ? `<button type="button" data-hk="mac">${icon('u-edit')}Изменить макрос</button>` : ''
      }${s.kind === 'roll' && s.spec.kind === 'expr' ? `<button type="button" data-hk="roll">${icon('dice')}Изменить бросок</button>` : ''}${s.kind === 'vfx' ? `<button type="button" data-hk="vfx">${icon('u-magic')}Изменить эффект</button>` : ''}<button type="button" data-hk="clr" class="bad">${icon('delete')}Очистить</button>`
    : HTM`<b>Ячейка ${KEYS[i]}</b><button type="button" data-hk="mac">${icon('u-chat')}Макрос…</button><button type="button" data-hk="roll">${icon('dice')}Свой бросок…</button><button type="button" data-hk="vfx">${icon('u-magic')}Эффект…</button>`;
  m.style.left = Math.min(x, innerWidth - 220) + 'px';
  m.style.top = Math.max(8, y - 150) + 'px';
  document.body.appendChild(m);
  m.onclick = e => {
    const b = e.target.closest('[data-hk]');
    if (!b) return;
    const k = b.dataset.hk;
    closeMenu();
    if (k === 'run') return run(s);
    if (k === 'ren') return rename(i, s);
    if (k === 'mac') return editMacro(i, s);
    if (k === 'roll') return editRoll(i, s);
    if (k === 'vfx') return editVfx(i, s);
    if (k === 'clr') return put(i, null);
  };
  setTimeout(() => document.addEventListener('pointerdown', offMenu, true), 0);
}
const offMenu = e => {
  const m = $('#hotm');
  if (m && !m.contains(e.target)) closeMenu();
};
function closeMenu() {
  const m = $('#hotm');
  if (m) m.remove();
  document.removeEventListener('pointerdown', offMenu, true);
}
function setSet(d, abs) {
  H.set = abs != null ? abs : (H.set + d + SETS) % SETS;
  persist();
  paint();
}
// ---------- подключение к столу ----------
// масштаб Windows (125%, 150%) и масштаб приложения дают дробные пиксели: ячейки разной ширины и рамки то в один,
// то в два физических пикселя. Ширина ячейки, зазор и левый край полки подгоняются под целые физические пиксели
function snap() {
  const el = host;
  if (!el || !el.isConnected) return;
  const dpr = window.devicePixelRatio || 1,
    px = v => snapPx(v) + 'px';
  el.style.setProperty('--hot-w', px(48));
  el.style.setProperty('--hot-g', px(4));
  el.style.setProperty('--hot-b', 1 / dpr >= 0.75 ? px(1) : '1px');
  el.style.setProperty('--hot-pad', px(36));
  el.style.setProperty('--hot-bsk', px(46));
  el.style.setProperty('--hot-gap', px(4));
  const p = el.offsetParent;
  if (!p || getComputedStyle(el).position !== 'absolute') return;
  el.style.transform = 'none';
  el.style.left = Math.round(((p.clientWidth - el.offsetWidth) / 2) * dpr) / dpr + 'px';
  // рамку браузер округляет по-своему: по факту меряется край первой ячейки, полка сдвигается на остаток
  alignTo(el, el.querySelector('.hot-s'));
}
let snapQ = 0;
const snapSoon = () => {
  if (!snapQ) snapQ = requestAnimationFrame(() => ((snapQ = 0), snap()));
};
async function mount(el) {
  host = el;
  await load();
  paint();
  snapSoon();
  if (el._hot) return;
  el._hot = true;
  addEventListener('resize', snapSoon);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(snapSoon);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
  }
  // смена масштаба экрана (окно перенесли на другой монитор, поменяли масштаб приложения)
  const watchDpr = () => {
    const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq.addEventListener('change', () => (snapSoon(), watchDpr()), { once: true });
  };
  if (typeof matchMedia === 'function') watchDpr();
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.thbsk) return $('#bskBtn') && $('#bskBtn').click();
    if (b.dataset.hset) return setSet(Number(b.dataset.hset));
    if (b.dataset.hslot !== undefined) {
      const s = slotOf(Number(b.dataset.hslot));
      return s ? run(s, e.shiftKey) : menu(Number(b.dataset.hslot), e.clientX, e.clientY);
    }
  });
  el.addEventListener('contextmenu', e => {
    const b = e.target.closest('[data-hslot]');
    e.preventDefault();
    if (b) menu(Number(b.dataset.hslot), e.clientX, e.clientY);
  });
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      setSet(e.deltaY > 0 ? 1 : -1);
    },
    { passive: false }
  );
  el.addEventListener('dragover', e => {
    if (e.target.closest('[data-hslot]') && e.dataTransfer && [...e.dataTransfer.types].includes('text/vtt-hot')) {
      e.preventDefault();
      e.target.closest('[data-hslot]').classList.add('drop');
    }
  });
  el.addEventListener('dragleave', e => {
    const b = e.target.closest('[data-hslot]');
    if (b) b.classList.remove('drop');
  });
  el.addEventListener('drop', e => {
    const b = e.target.closest('[data-hslot]');
    if (!b || !e.dataTransfer) return;
    let o = null;
    try {
      o = JSON.parse(e.dataTransfer.getData('text/vtt-hot') || 'null');
    } catch (er) {
      o = null;
    }
    if (!o) return;
    e.preventDefault();
    put(Number(b.dataset.hslot), o);
    toast(`Ячейка ${KEYS[b.dataset.hslot]}: ${o.name}`);
  });
}
// «±0» на панели повторяет кнопку модификаторов в шапке
if (typeof MutationObserver !== 'undefined')
  setTimeout(() => {
    const b = $('#bskBtn');
    if (b)
      new MutationObserver(() => $$('[data-thbsk]').forEach(x => (x.textContent = b.textContent))).observe(b, {
        childList: true,
        characterData: true,
        subtree: true,
      });
  }, 0);
// клавиши: 1…0 — ячейки текущего набора, Shift+цифра — набор (только на столе ведущего и вне полей ввода)
document.addEventListener('keydown', e => {
  if (!host || !host.isConnected || TS.player || !H || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
  if (!m) return;
  const a = document.activeElement;
  if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  if (document.querySelector('#mdl')) return;
  const i = (Number(m[1]) + 9) % 10;
  e.preventDefault();
  if (e.shiftKey) return setSet(0, i);
  const s = slotOf(i);
  if (s) run(s, false, true);
});
const Hotbar = {
  mount,
  run,
  put: (i, s) => load().then(() => put(i, s)),
  slot: i => slotOf(i),
  get data() {
    return H;
  },
  fromButton,
  // доступ к столу задает table.js
  T: null,
};
export { Hotbar };
reg({ Hotbar: () => Hotbar });

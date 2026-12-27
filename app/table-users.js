import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, esc, toast, askOk } from './util.js';
import { Pop } from './table-pop.js';
import { Net } from './data-io.js';
// Панель игроков на столе (как в Foundry): внизу слева — кто в игре, его цвет, за кого играет и задержка связи.
// Видна только в сетевой игре. Щелчок по строке, левый или правый:
// по себе — имя, цвет и смена персонажа; ведущий по игроку — разрешения, показать его персонажа, отключить.
// VTT Workshop © Sardor Isakhodjaev
let st = null,
  timer = 0;
const ms = v => (Number.isFinite(v) ? `<small class="tu-ms${v > 250 ? ' bad' : v > 120 ? ' mid' : ''}">${v} мс</small>` : '');
function rows() {
  if (!st) return [];
  const H = st.host || {},
    C = st.client || {};
  if (H.on)
    return [
      { me: true, gm: true, name: H.name || 'Ведущий', color: H.color, char: 'ведущий' },
      ...(H.players || []).map(p => ({
        id: p.id,
        name: p.name,
        color: p.color,
        char: p.charName || 'без персонажа',
        charId: p.charId,
        rtt: p.rtt,
        perms: p.perms,
        pkey: p.pkey,
      })),
    ];
  if (C.on)
    return [
      { gm: true, name: C.gm || 'Ведущий', color: C.gmColor, char: 'ведущий' },
      ...(C.players || []).map(p => ({
        me: p.name === C.name,
        name: p.name,
        color: p.color,
        char: p.charName || 'без персонажа',
        charId: p.charId,
        rtt: p.rtt,
      })),
    ];
  return [];
}
function html() {
  const R = rows();
  if (!R.length) return '';
  const fold = !!TS.ui.usersFold;
  return HTM`<div class="tu-h"><b>В игре: ${R.length}</b><button type="button" class="x" data-tufold="1" data-tip="${fold ? 'Развернуть' : 'Свернуть'}">${fold ? '▴' : '▾'}</button></div>${
    fold
      ? ''
      : `<ul class="tu-l">${R.map(
          (r, i) =>
            `<li data-tu="${i}" data-tuk="${esc(r.id || r.name || '')}" data-tip="Имя, персонаж, разрешения"><i class="tu-dot" style="background:${/^#[0-9a-f]{6}$/i.test(r.color || '') ? r.color : '#5a6570'}"></i><span class="tu-n">${esc(r.name)}${r.me ? ' <small class="muted">(ты)</small>' : ''}</span><small class="tu-c">${esc(r.char)}</small>${ms(r.rtt)}</li>`
        ).join('')}</ul>`
  }`;
}
async function refresh() {
  const el = TS.root && TS.root.querySelector('.tb-users');
  if (!el || !el.isConnected) return stop();
  try {
    st = Net.has('status') ? await Net.send('status') : null;
  } catch {
    st = null;
  }
  const h = html();
  el.hidden = !h;
  if (el.innerHTML !== h) el.morphHTML = h;
}
function stop() {
  clearInterval(timer);
  timer = 0;
}
function mount() {
  const host = TS.root && TS.root.querySelector('.tb-c');
  if (!host || !Net.has('status')) return;
  let el = host.querySelector('.tb-users');
  if (!el) {
    el = document.createElement('div');
    el.className = 'tb-users';
    el.hidden = true;
    host.appendChild(el);
    el.addEventListener('click', e => {
      if (e.target.closest('[data-tufold]')) {
        TS.ui.usersFold = !TS.ui.usersFold;
        el.morphHTML = html();
      }
    });
    const open = e => {
      const li = e.target.closest('[data-tu]');
      if (!li) return;
      e.preventDefault();
      e.stopPropagation(); // не общее описание строки (ui-common.js)
      // строка ищется по id игрока: список мог обновиться (кто-то вышел), номер строки уже другой
      const R = rows(),
        k = li.dataset.tuk,
        r = R.find(q => (q.id || q.name || '') === k);
      if (r) menu(r, { x: e.clientX, y: e.clientY });
    };
    el.addEventListener('click', open);
    el.addEventListener('contextmenu', open);
  }
  stop();
  refresh();
  timer = setInterval(refresh, 3000);
}
// меню игрока по правому щелчку
function menu(r, at) {
  if (!r) return;
  const NS = G$.Net, // экран сетевой игры: цвета и разрешения; Net — сам обмен (data-io.js)
    host = st && st.host && st.host.on,
    C = (st && st.client) || {},
    mine = (C.chars || []).filter(x => !x.limited);
  let body = '';
  if (r.me && !host) {
    // игрок о себе: имя, цвет, другой персонаж
    body = HTM`<label class="f">Имя<input data-tuname="1" value="${esc(r.name)}" maxlength="40"></label>
      <div class="f"><span>Цвет</span><div class="tu-cols">${((NS && NS.COLORS) || [])
        .map(
          ([c, n]) =>
            `<button type="button" class="tu-col${c === r.color ? ' on' : ''}" data-tucol="${c}" style="background:${c}" data-tip="${esc(n)}" aria-label="${esc(n)}"></button>`
        )
        .join('')}</div></div>
      ${
        mine.length
          ? HTM`<label class="f">Персонаж<select data-tuchar="1"><option value="">без персонажа</option>${mine.map(
              x =>
                `<option value="${esc(x.id)}"${x.id === C.charId ? ' selected' : ''}${x.taken && x.id !== C.charId ? ' disabled' : ''}>${esc(x.name)}${x.taken && x.id !== C.charId ? ` (взял ${esc(x.taken)})` : ''}</option>`
            )}</select></label>`
          : '<p class="small muted">Ведущий пока не выдал тебе персонажа.</p>'
      }
      <div class="row gap wrap"><button type="button" class="btn sm" data-tusave="1">Сохранить</button></div>`;
  } else if (host && !r.gm) {
    // ведущий об игроке: разрешения, персонаж, отключить
    const P = r.perms || {};
    body = HTM`<p class="small">Играет за: <b>${esc(r.char)}</b></p>
      <div class="tu-perm">${((NS && NS.PERMS) || [])
        .map(
          ([k, n, t]) =>
            `<label class="chk small" data-tip="${esc(t)}"><input type="checkbox" data-tuperm="${k}"${P[k] !== false && (P[k] || k === 'sheet' || k === 'move') ? ' checked' : ''}><span>${esc(n)}</span></label>`
        )
        .join('')}</div>
      <div class="row gap wrap">${r.charId ? '<button type="button" class="btn ghost sm" data-tugo="1">Показать персонажа</button>' : ''}<button type="button" class="btn danger sm" data-tukick="1">Отключить</button></div>`;
  } else if (r.gm && host) body = '<p class="small muted">Имя и цвет ведущего меняются на экране «Сетевая игра».</p>';
  else body = `<p class="small">${esc(r.name)} — ${esc(r.char)}</p>`;
  const box = Pop.open(at, body, { title: r.name, id: 'tu-' + (r.id || r.name), cls: 'tu-pop' });
  if (!box) return;
  let col = r.color;
  box.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tucol) {
      col = b.dataset.tucol;
      box.querySelectorAll('[data-tucol]').forEach(x => x.classList.toggle('on', x === b));
    }
    if (b.dataset.tusave) {
      const n = (box.querySelector('[data-tuname]') || {}).value || r.name;
      const ch = box.querySelector('[data-tuchar]');
      await Net.send('me', { name: n.trim(), color: col });
      if (ch && ch.value !== (C.charId || '') && Net.has('pick')) await Net.send('pick', ch.value);
      Pop.close();
      toast('Сохранено');
      setTimeout(refresh, 400);
    }
    if (b.dataset.tugo) {
      const t = TS.sc && TS.sc.tokens.find(q => q.charId === r.charId);
      Pop.close();
      if (t && G$.Table && G$.Table.kit) G$.Table.kit.centerOn(t);
      else toast('Персонажа нет на этой сцене');
    }
    if (b.dataset.tukick) {
      if (!(await askOk(`Отключить игрока «${r.name}» до конца игры?`))) return;
      await Net.send('kick', r.id);
      Pop.close();
      setTimeout(refresh, 300);
    }
  });
  box.addEventListener('change', async e => {
    const k = e.target.dataset.tuperm;
    if (!k || !r.pkey) return;
    await Net.send('perms', r.pkey, { [k]: e.target.checked });
    toast('Разрешения игрока изменены');
    setTimeout(refresh, 300);
  });
}
const Users = { mount, refresh, stop };
export { Users };

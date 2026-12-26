import { HTM, esc, icon, toast } from './util.js';
import { Net as Wire } from './data-io.js';
import { Net } from './net.js';
import { Sound } from './sound.js';
import { TS } from './table-state.js';
import { WinFloat } from './win-float.js';
// YouTube-проигрыватель (решение автора 26.12.2026: «отдельной там кнопкой, с возможностью закрыть окно оставив только звук»).
// Ленивый модуль `yt`; кнопка — «YouTube…» у звука, палитра — действие `yt`. Окно одно и живет в body: кадр с плеером
// (youtube-nocookie.com) не перерисовывается и не снимается, пока видео не остановлено, поэтому скрытое окно продолжает звучать;
// вместо окна видна плашка: название, пауза, вернуть окно, остановить. Управление — сообщениями postMessage, чужих скриптов нет.
// Адрес отправителя для запроса плеера ставит оболочка (main-guard.js): без него YouTube отвечает ошибкой 153.
// Сеть: ведущий шлет игрокам номер видео, место и паузу (net-main.js «net:yt»), каждый компьютер играет сам. Игрока первый раз
// спрашивают, включать ли: его компьютер пойдет на YouTube. Громкость у каждого своя, канал — «Музыка».
// Данные: kv «yt» — { list: [{ id, n }], vol, after: '' | 'one' | 'list', share }.
// VTT Workshop © Sardor Isakhodjaev
const ORG = 'https://www.youtube-nocookie.com';
const ID = /^[\w-]{11}$/;
const OK = 'vtt:yt:ok';
WinFloat.register({ name: 'yt', sel: '#ytw', head: '.ytw-h', key: 'yt', min: [320, 330] });
WinFloat.register({ name: 'ytchip', sel: '#ytChip', head: '.yt-n', key: 'ytchip', edges: 'w', min: [200, 36] });

const S = { list: [], vol: 0.7, after: '', share: true };
let win = null, // окно с кадром
  chip = null, // плашка при скрытом окне
  cur = null, // { id, n, remote } — что включено
  P = { s: -1, t: 0, d: 0, at: 0 }, // состояние плеера: s — 1 играет, 2 пауза, 0 конец, 3 загрузка
  ask = null, // видео ведущего, ждет согласия игрока
  no = '', // от этого видео ведущего игрок отказался
  sent = null, // что отправлено игрокам
  lastV = -1,
  ready = false,
  bad = '',
  loadP = null;
const load = () =>
  (loadP ||= Promise.resolve(api.kvGet('yt', {})).then(
    d => Object.assign(S, d || {}),
    () => 0
  ));
let saveT = 0;
const save = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => api.kvSet('yt', { ...S }), 400);
};
// ссылка или номер видео → { id, t }
export function parse(q) {
  const s = String(q || '').trim();
  if (ID.test(s)) return { id: s, t: 0 };
  let u;
  try {
    u = new URL(/^https?:/i.test(s) ? s : 'https://' + s);
  } catch {
    return null;
  }
  const h = u.hostname.replace(/^(www|m|music)\./, ''),
    way = u.pathname.split('/').filter(Boolean);
  let id = '';
  if (h === 'youtu.be') id = way[0];
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com')
    id = /^(embed|shorts|live|v)$/.test(way[0] || '') ? way[1] : u.searchParams.get('v');
  if (!ID.test(id || '')) return null;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(u.searchParams.get('t') || u.searchParams.get('start') || '') || [];
  return { id, t: (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0) };
}
const frame = () => win && win.querySelector('iframe');
const post = o => {
  const f = frame();
  if (f && f.contentWindow) f.contentWindow.postMessage(JSON.stringify({ id: 'vtt', channel: 'widget', ...o }), ORG);
};
const cmd = (func, ...args) => post({ event: 'command', func, args });
const playing = () => P.s === 1 || P.s === 3;
const now = () => P.t + (P.s === 1 ? (Date.now() - P.at) / 1000 : 0);
const hidden = () => !win || win.hidden;
// громкость: своя, общая и канал «Музыка»; «Выключить звук» глушит и видео
function vol() {
  const D = Sound.data || {},
    c = v => Math.max(0, Math.min(1, Number(v) || 0)),
    v = Math.round(100 * (D.mute ? 0 : c(D.vol ?? 1) * c((D.ch || {}).music ?? 0.8)) * c(S.vol));
  if (v === lastV || !ready) return;
  lastV = v;
  cmd('setVolume', v);
}
// ---------- окно ----------
function make() {
  if (win) return;
  win = document.createElement('section');
  win.id = 'ytw';
  win.className = 'ytw';
  win.hidden = true; // вид скрытого — в стилях: не display: none, иначе плеер может замолчать
  win.setAttribute('role', 'dialog');
  win.setAttribute('aria-label', 'YouTube');
  win.innerHTML = '<div class="ytw-h"></div><div class="ytw-v"></div><div class="ytw-c"></div>';
  chip = document.createElement('div');
  chip.id = 'ytChip';
  chip.className = 'yt-chip';
  chip.hidden = true;
  document.body.append(win, chip);
}
const x = (k, ic, tip) => `<button type="button" class="x" data-yt="${k}" aria-label="${tip}" data-tip="${tip}">${icon(ic)}</button>`;
function draw() {
  if (!win) return;
  const on = !!cur,
    host = Net.isHost(),
    remote = on && cur.remote,
    pp = on ? x('pp', playing() ? 'u-pause' : 'u-play', playing() ? 'Пауза' : 'Играть') : '';
  win.classList.toggle('idle', !on);
  win.querySelector('.ytw-h').morphHTML = HTM`<b>${esc(on ? cur.n || 'YouTube' : 'YouTube')}</b>${
    on ? x('hide', 'u-hide', 'Скрыть окно, звук останется') : ''
  }${x('close', 'u-close', on ? 'Остановить и закрыть' : 'Закрыть')}`;
  const mine = on && S.list.some(v => v.id === cur.id);
  win.querySelector('.ytw-c').morphHTML =
    HTM`${bad ? `<p class="yt-bad">${esc(bad)} <a href="https://www.youtube.com/watch?v=${cur ? cur.id : ''}" target="_blank" rel="noreferrer">Открыть в браузере</a></p>` : ''}\
      <div class="yt-r">${pp}<label class="snd-vol" data-tip="Громкость видео — только у тебя">${icon('u-volume')}<input type="range" min="0" max="1" step="0.01" value="${S.vol}" data-ytv="vol" aria-label="Громкость видео"></label></div>${
        remote
          ? '<p class="small muted">Видео включает ведущий. Паузу и громкость меняешь только у себя.</p>'
          : HTM`<form class="yt-r" data-ytform><input type="text" name="u" placeholder="Ссылка на видео YouTube" aria-label="Ссылка на видео YouTube" autocomplete="off"><button class="btn sm">Включить</button></form>\
            <div class="yt-r"><label class="f">Когда видео кончится<select data-ytv="after">${[
              ['', 'остановиться'],
              ['one', 'повторить'],
              ['list', 'следующее из списка'],
            ]
              .map(([k, n]) => `<option value="${k}"${S.after === k ? ' selected' : ''}>${n}</option>`)
              .join('')}</select></label>${
              host
                ? `<label class="chk small"><input type="checkbox" data-ytv="share"${S.share ? ' checked' : ''}><span>Слышат игроки</span></label>`
                : ''
            }</div>${on && !mine ? `<button type="button" class="btn ghost sm" data-yt="add">${icon('plus')}Запомнить это видео</button>` : ''}${
              S.list.length
                ? HTM`<ul class="yt-l">${S.list
                    .map(
                      v =>
                        HTM`<li class="${on && v.id === cur.id ? 'on' : ''}"><button type="button" class="yt-go" data-yt="go" data-id="${v.id}">${icon('u-play')}<span>${esc(v.n)}</span></button><button type="button" class="x" data-yt="del" data-id="${v.id}" aria-label="Убрать из списка" data-tip="Убрать из списка">${icon('u-close')}</button></li>`
                    )
                    .join('')}</ul>`
                : ''
            }`
      }`;
  chip.hidden = !(ask || (on && hidden()));
  chip.morphHTML = ask
    ? HTM`${icon('u-music')}<span class="yt-n">Ведущий включил YouTube: ${esc(ask.n || 'видео')}</span><button type="button" class="btn sm" data-yt="yes" data-tip="Видео пойдет с YouTube на твой компьютер. Дальше — без вопроса">Слушать</button>${x('no', 'u-close', 'Не слушать')}`
    : on
      ? HTM`${icon('u-music')}<span class="yt-n">${esc(cur.n || 'YouTube')}</span>${pp}${x('show', 'u-window-detach', 'Показать окно')}${x('stop', 'u-stop', 'Остановить')}`
      : '';
}
function show(v) {
  make();
  win.hidden = !v;
  win.inert = !v;
  draw();
}
// ---------- плеер ----------
function play(v, o = {}) {
  make();
  const t = Math.max(0, Math.floor(v.t || 0));
  cur = { id: v.id, n: v.n || (S.list.find(y => y.id === v.id) || {}).n || '', remote: !!o.remote };
  P = { s: 3, t, d: 0, at: Date.now() };
  bad = '';
  ask = null;
  if (frame() && ready) cmd('loadVideoById', v.id, t);
  else {
    ready = false;
    lastV = -1;
    const f = document.createElement('iframe');
    f.title = 'Видео YouTube';
    f.allow = 'autoplay; fullscreen';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.src = `${ORG}/embed/${v.id}?enablejsapi=1&autoplay=1&rel=0&playsinline=1&hl=ru&start=${t}`;
    win.querySelector('.ytw-v').replaceChildren(f);
  }
  draw();
  push();
}
function stop() {
  cur = null;
  ask = null;
  bad = '';
  ready = false;
  P = { s: -1, t: 0, d: 0, at: 0 };
  if (win) win.querySelector('.ytw-v').replaceChildren();
  draw();
  push();
}
const pause = () => cur && cmd('pauseVideo');
function ended() {
  if (!cur || cur.remote) return;
  if (S.after === 'one') {
    cmd('seekTo', 0, true);
    return cmd('playVideo');
  }
  const i = S.list.findIndex(v => v.id === cur.id);
  if (S.after === 'list' && i >= 0) {
    if (S.list.length > 1) return play(S.list[(i + 1) % S.list.length]);
    cmd('seekTo', 0, true);
    cmd('playVideo');
  }
}
const ERR = {
  2: 'Такого видео нет.',
  5: 'Плеер не смог включить это видео.',
  100: 'Видео удалено или закрыто.',
  101: 'Автор видео запретил показ вне YouTube.',
  150: 'Автор видео запретил показ вне YouTube.',
  153: 'YouTube не принял запрос плеера.',
};
addEventListener('message', e => {
  const f = frame();
  if (!f || e.origin !== ORG || e.source !== f.contentWindow) return;
  let d;
  try {
    d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
  } catch {
    return;
  }
  if (!d || !cur) return;
  if (d.event === 'onError') {
    bad = ERR[Number(d.info)] || 'Видео не включилось.';
    if (hidden()) toast(bad, 'bad');
    return draw();
  }
  if (d.event === 'initialDelivery' || d.event === 'onReady') {
    ready = true;
    vol();
  }
  const i = d.info;
  if (!i || typeof i !== 'object') return;
  const was = P.s,
    exp = now(),
    vd = i.videoData;
  // ответ о прежнем видео, пока грузится новое
  if (vd && vd.video_id && vd.video_id !== cur.id) return;
  if (Number.isFinite(i.duration)) P.d = i.duration;
  if (Number.isFinite(i.currentTime)) {
    P.t = i.currentTime;
    P.at = Date.now();
  }
  if (Number.isFinite(i.playerState)) P.s = i.playerState;
  let name = false;
  if (vd && vd.title && vd.title !== cur.n) {
    name = !cur.n;
    if (name) cur.n = String(vd.title).slice(0, 120);
  }
  if (was !== P.s || name) {
    draw();
    push();
    if (P.s === 0 && was !== 0) ended();
  } else if (P.s === 1 && Math.abs(now() - exp) > 2.5) push(); // перемотка
});
setInterval(() => {
  if (!cur || !frame()) return;
  if (!ready) post({ event: 'listening' });
  vol();
  if (sent && sent.play && Date.now() - sent.at > 15000) push(true);
}, 1000);
// ---------- сеть ----------
// ведущий → игроки; ничего не играет или «Слышат игроки» снято — null один раз
function push(again) {
  if (TS.netp || !Wire.has('yt')) return;
  if (!Net.isHost()) return void (sent = null);
  const v = cur && !cur.remote && S.share && P.s !== 0 ? { id: cur.id, n: cur.n, t: now(), play: playing() } : null;
  if (!v) {
    if (sent) Wire.send('yt', null);
    sent = null;
    return;
  }
  if (
    !again &&
    sent &&
    sent.id === v.id &&
    sent.n === v.n &&
    sent.play === v.play &&
    Math.abs(sent.t + (v.play ? (Date.now() - sent.at) / 1000 : 0) - v.t) < 1.5
  )
    return;
  sent = { ...v, at: Date.now() };
  Wire.send('yt', v);
}
async function netApply(v) {
  await load();
  if (!v || !ID.test(String(v.id || ''))) {
    no = '';
    if (ask) ask = null;
    if (cur && cur.remote) return stop();
    return draw();
  }
  const o = { id: v.id, n: String(v.n || '').slice(0, 120), t: Math.max(0, Number(v.t) || 0), play: !!v.play };
  if (no === o.id) return;
  make();
  if (localStorage.getItem(OK) !== '1') {
    ask = { ...o, at: Date.now() };
    return draw();
  }
  if (!cur || !cur.remote || cur.id !== o.id) {
    if (!o.play) return;
    return play(o, { remote: true });
  }
  if (o.n && !cur.n) cur.n = o.n;
  if (o.play !== playing() && !(o.play && cur.mine)) cmd(o.play ? 'playVideo' : 'pauseVideo');
  if (!cur.mine && Math.abs(now() - o.t) > 3) cmd('seekTo', o.t, true);
}
// игра закончилась или связь оборвалась насовсем — видео ведущего умолкает
if (Wire.has('yt') && api.onNet)
  api.onNet(e => e.type === 'client' && e.status && !e.status.on && (ask || (cur && cur.remote)) && netApply(null));

// ---------- нажатия ----------
const A = {
  pp() {
    if (!cur) return;
    cur.mine = playing(); // игрок сам поставил паузу — ведущий ее не снимет
    cmd(playing() ? 'pauseVideo' : 'playVideo');
  },
  hide: () => show(false),
  show: () => show(true),
  stop() {
    if (cur && cur.remote) no = cur.id;
    stop();
  },
  close() {
    A.stop();
    show(false);
  },
  add() {
    S.list.push({ id: cur.id, n: cur.n || cur.id });
    save();
    draw();
  },
  go: b => play({ id: b.dataset.id }),
  del(b) {
    S.list = S.list.filter(v => v.id !== b.dataset.id);
    save();
    draw();
  },
  yes() {
    localStorage.setItem(OK, '1');
    const v = ask;
    ask = null;
    if (v.play) play({ ...v, t: v.t + (Date.now() - v.at) / 1000 }, { remote: true });
    else draw();
  },
  no() {
    no = ask.id;
    ask = null;
    draw();
  },
};
document.addEventListener('click', e => {
  if (!e.target.closest) return;
  const b = e.target.closest('[data-yt]');
  if (b && A[b.dataset.yt]) return A[b.dataset.yt](b);
  // «Тишина» в звуке ставит видео на паузу
  if (e.target.closest('[data-sk="stop"]')) pause();
});
document.addEventListener('submit', e => {
  if (!e.target.matches('[data-ytform]')) return;
  e.preventDefault();
  const v = parse(e.target.elements.u.value);
  if (!v) return toast('Это не ссылка на видео YouTube', 'bad');
  e.target.reset();
  play(v);
});
document.addEventListener('input', e => {
  const k = e.target.dataset && e.target.dataset.ytv;
  if (!k) return;
  S[k] = k === 'vol' ? Number(e.target.value) : k === 'share' ? e.target.checked : e.target.value;
  save();
  if (k === 'vol') vol();
  if (k === 'share') push();
});
export const Yt = {
  async open() {
    await load();
    show(true);
    const i = win.querySelector('[name="u"]');
    if (i && !cur) i.focus();
  },
  netApply,
  parse,
  state: () => ({ cur, P: { ...P }, ask, hidden: hidden(), S }),
};

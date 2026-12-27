import { TS } from './table-state.js';
import { G$, bus } from './reg.js';
import { HTM, esc, icon, toast } from './util.js';
import { Pop } from './table-pop.js';
import { Act } from './actions.js';
// Стол: таймеры ведущего (решение автора 26.12.2026 по Hurry Up: «кнопку мастеру небольшую на таймер тикающий»).
// Кнопка в верхней строке стола: название, минуты и секунды (27.12.2026), «Видят игроки». Идущие таймеры — плашками сверху карты, у игроков — тоже.
// Пауза игры останавливает и таймеры. Данные — TS.store.timers: { id, name, dur, left, run, gm, held, over } (мс; run — когда
// пошел по часам ведущего). Игрокам уходят вместе со столом (pub → table-push.js), у сетевого игрока поправка часов — TS.skew.
// VTT Workshop © Sardor Isakhodjaev
const MIN = 60000,
  MAX = 12;
const list = () => (TS.player ? TS.timers : TS.store && TS.store.timers) || [];
const now = () => Date.now() + (TS.netp ? Number(TS.skew) || 0 : 0);
const left = t => Math.max(0, t.run ? t.left - (now() - t.run) : t.left);
const mmss = ms => {
  const s = Math.ceil(ms / 1000),
    h = Math.floor(s / 3600),
    p = n => String(n).padStart(2, '0');
  return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
};
function makeTimers(T) {
  let clock = 0,
    box = null;
  const L = () => (TS.store.timers = TS.store.timers || []);
  const stop = t => {
    t.left = left(t);
    t.run = 0;
  };
  function changed() {
    T.save();
    T.push();
    paint();
    fillPop();
  }
  // короткому таймеру прибавляют секунды, длинному — минуту
  const step = t => (t.dur < 2 * MIN ? 10000 : MIN);
  const num = v => Math.max(0, Number(String(v || '').replace(',', '.')) || 0);
  function add(name, min, gm, sec) {
    const ms = Math.min(24 * 60 * MIN, Math.round(num(min) * 60 + num(sec)) * 1000);
    if (!ms) return toast('Сколько отсчитать? Укажи минуты или секунды', 'bad');
    if (L().length >= MAX) return toast(`Таймеров не больше ${MAX}`, 'bad');
    const t = {
      id: Math.random().toString(36).slice(2, 10),
      name: String(name || '')
        .trim()
        .slice(0, 40),
      dur: ms,
      left: ms,
      run: Date.now(),
    };
    if (gm) t.gm = 1;
    if (TS.sc && TS.sc.paused) {
      t.run = 0;
      t.held = 1;
    }
    L().push(t);
    changed();
    return t;
  }
  function act(id, k) {
    const t = L().find(x => x.id === id);
    if (!t) return;
    if (k === 'del') TS.store.timers = L().filter(x => x !== t);
    if (k === 'pause') {
      if (t.run) stop(t);
      else if (t.left) t.run = Date.now();
      delete t.held;
    }
    if (k === 'more') {
      t.left = left(t) + step(t);
      if (t.over || t.run) t.run = Date.now();
      t.dur = Math.max(t.dur, t.left);
      delete t.over;
    }
    if (k === 'again') {
      t.left = t.dur;
      t.run = Date.now();
      delete t.over;
      delete t.held;
    }
    changed();
  }
  // ---------- раз в четверть секунды ----------
  function tick() {
    if (!TS.root || !TS.root.isConnected || !list().length) return paint();
    if (!TS.player) {
      let ch = false;
      for (const t of L()) {
        // пауза игры держит таймеры, продолжение отпускает только их, а не остановленные кнопкой
        if (TS.sc && TS.sc.paused && t.run) ((ch = true), stop(t), (t.held = 1));
        else if (!(TS.sc && TS.sc.paused) && t.held) ((ch = true), delete t.held, (t.run = Date.now()));
        if (t.run && !left(t)) {
          ch = true;
          t.run = t.left = 0;
          t.over = 1;
          toast(`${t.name || 'Таймер'}: время вышло`);
          const fx = G$.Qol && G$.Qol.get('timerSnd');
          if (fx && G$.Sound && G$.Sound.play) G$.Sound.play('fx:' + fx);
          if (G$.Chat) G$.Chat.add({ kind: 'sys', who: 'Таймер', text: `${t.name || 'Таймер'}: время вышло`, vis: t.gm ? 'gm' : 'open' });
        }
      }
      if (ch) changed();
    }
    paint();
    document.querySelectorAll('.tmr-p [data-tmrleft]').forEach(e => {
      const t = list().find(x => x.id === e.dataset.tmrleft),
        s = t ? mmss(left(t)) : '';
      if (e.textContent !== s) e.textContent = s;
    });
  }
  // ---------- плашки сверху карты ----------
  function paint() {
    const host = TS.root && TS.root.isConnected ? TS.root.querySelector('.tb-c') || (TS.player && TS.plEl) : null,
      A = host ? list() : [];
    if (!A.length) {
      if (box) box.remove();
      box = null;
      return;
    }
    if (!box || box.parentElement !== host) {
      if (box) box.remove();
      box = document.createElement('div');
      box.className = 'tb-tmrs';
      box.dataset.mkeep = '1';
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', 'Таймеры');
      box.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (b) open(b);
      });
      host.appendChild(box);
    }
    box.morphHTML = A.map(t => {
      const l = left(t),
        body = HTM`${icon('u-progress-clock')}${t.name ? `<span>${esc(t.name)}</span>` : ''}<b>${t.over ? 'время вышло' : mmss(l)}</b>`,
        cls = `tmr${t.over ? ' over' : l < MIN && l < t.dur * 0.5 ? ' low' : ''}${t.run || t.over ? '' : ' stop'}`;
      return TS.player
        ? `<span class="${cls}" role="timer">${body}</span>`
        : `<button type="button" class="${cls}" data-tmr="${t.id}" data-tip="${t.gm ? 'Видишь только ты. ' : ''}Щелчок — пауза, добавить время, убрать">${body}</button>`;
    }).join('');
  }
  // ---------- окно ведущего ----------
  const F = { name: '', min: '5', sec: '', gm: false };
  const rowHTML = t =>
    HTM`<li><span class="tmr-n">${esc(t.name || 'Таймер')}${t.gm ? ' <small class="muted">только мне</small>' : ''}</span><b data-tmrleft="${t.id}">${mmss(
      left(t)
    )}</b><button type="button" class="x" data-tmra="${t.over ? 'again' : 'pause'}|${t.id}" data-tip="${
      t.over ? 'Заново' : t.run ? 'Пауза' : 'Продолжить'
    }" aria-label="${t.over ? 'Заново' : t.run ? 'Пауза' : 'Продолжить'}">${icon(t.over ? 'u-refresh' : t.run ? 'u-pause' : 'u-play')}</button><button type="button" class="btn ghost sm" data-tmra="more|${
      t.id
    }">${step(t) === MIN ? '+1 мин' : '+10 с'}</button><button type="button" class="x" data-tmra="del|${t.id}" data-tip="Убрать таймер" aria-label="Убрать таймер">${icon('u-delete')}</button></li>`;
  const popHTML = () =>
    HTM`<div class="tmr-p">${L().length ? `<ul>${L().map(rowHTML).join('')}</ul>` : ''}<form class="tmr-f"><label class="f">Название<input name="name" maxlength="40" value="${esc(F.name)}" placeholder="Ритуал, подкрепление"></label><label class="f tmr-m">Мин<input name="min" inputmode="decimal" maxlength="6" placeholder="0" value="${esc(F.min)}"></label><label class="f tmr-m">Сек<input name="sec" inputmode="numeric" maxlength="4" placeholder="0" value="${esc(F.sec)}"></label><span class="row gap tmr-q">${[
      ['', 10],
      ['', 30],
      [1, ''],
      [5, ''],
      [10, ''],
      [30, ''],
    ]
      .map(([m, s]) => `<button type="button" class="btn ghost sm" data-tmrq="${m}:${s}">${m ? m + ' мин' : s + ' с'}</button>`)
      .join(
        ''
      )}</span><label class="chk"><input type="checkbox" name="pl"${F.gm ? '' : ' checked'}><span>Видят игроки</span></label><button class="btn sm">Запустить</button></form></div>`;
  function fillPop() {
    if (Pop.id !== 'timers') return;
    const a = document.activeElement;
    // пока набирают название, список не перерисовывается под руками
    if (a && a.closest && a.closest('.tmr-f') && a.tagName === 'INPUT' && a.type !== 'checkbox' && !fillPop.now) return;
    Pop.fill(popHTML());
  }
  function open(at) {
    if (TS.player) return;
    const el = Pop.open(at, popHTML(), { title: 'Таймеры', id: 'timers', cls: 'tmr-pop' });
    if (!el) return;
    const read = () => {
      const f = el.querySelector('form').elements;
      Object.assign(F, { name: f.name.value, min: f.min.value, sec: f.sec.value, gm: !f.pl.checked });
    };
    el.addEventListener('input', read);
    el.addEventListener('submit', e => {
      e.preventDefault();
      read();
      fillPop.now = true;
      if (add(F.name, F.min, F.gm, F.sec)) {
        F.name = '';
        fillPop();
        el.querySelector('[name=name]').value = '';
      }
      fillPop.now = false;
    });
    el.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tmrq) {
        const [m, s] = b.dataset.tmrq.split(':');
        F.min = el.querySelector('[name=min]').value = m;
        F.sec = el.querySelector('[name=sec]').value = s;
        return;
      }
      if (b.dataset.tmra) {
        const [k, id] = b.dataset.tmra.split('|');
        act(id, k);
      }
    });
  }
  clock = setInterval(tick, 250);
  bus.on('sceneEnter', () => void paint());
  Act.add('timers', {
    name: 'Таймеры',
    kind: 'Стол',
    when: () => !!(TS.root && TS.root.isConnected && !TS.player),
    run: () => open((TS.root && TS.root.querySelector('[data-ttimers]')) || null),
  });
  return { open, add, act, tick, left, stopClock: () => clearInterval(clock), pub: () => list().filter(t => !t.gm) };
}
export { makeTimers, mmss };

import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { Pop } from './table-pop.js';
import { esc, icon, toast } from './util.js';
// 3D-стол: пролет камеры с подписями (находка по 3D Canvas, решение автора 26.12.2026, код свой). Ведущий запоминает виды
// сцены (sc.fly), подписывает их и показывает всем: камера у каждого проходит по точкам, внизу экрана — подпись.
// Игрокам уходит только сам показ (sc._fly), когда ведущий его начал: заготовленные виды и подписи вырезает net-view.js.
// Туман при показе прежний. У кого обычный вид стола — там та же дорога сдвигом и масштабом. Esc — прервать у себя.
// Точка: { x, y — середина, w — сколько точек карты по ширине экрана, yaw, pitch, cap, sec }. VTT Workshop © Sardor Isakhodjaev
const GO = 2200, // перелет, мс
  sec = p => Math.max(1, Math.min(60, Number(p.sec) || 4)) * 1000,
  mix = (a, b, k) => a + (b - a) * k,
  TAU = Math.PI * 2;
// o: { S() — сцена 3D или null, T() — стол, cam() — перерисовать камеру, eye() — смотрим ли глазами токена }
function makeFly(o) {
  let run = null, // { pts, i, t0, from, back, sc }
    raf = 0,
    seen = {}; // сцена → метка последнего показа
  const still = () => !!(G$.Qol && G$.Qol.still());
  const here = () => {
    const V = TS.view,
      S = o.S(),
      w = TS.cv.clientWidth;
    return {
      x: Math.round((w / 2 - V.x) / V.s),
      y: Math.round((TS.cv.clientHeight / 2 - V.y) / V.s),
      w: Math.round(w / V.s),
      ...(S ? { yaw: Math.round(S.v.yaw * 1000) / 1000, pitch: Math.round(S.v.pitch * 1000) / 1000 } : {}),
    };
  };
  function put(p) {
    const V = TS.view,
      S = o.S();
    V.s = TS.cv.clientWidth / Math.max(20, p.w);
    V.x = TS.cv.clientWidth / 2 - p.x * V.s;
    V.y = TS.cv.clientHeight / 2 - p.y * V.s;
    if (S && p.yaw != null) Object.assign(S.v, { yaw: p.yaw, pitch: p.pitch });
    if (S) o.cam();
    else o.T().draw();
  }
  function caption(txt) {
    const box = TS.cv && TS.cv.parentElement;
    if (!box) return;
    let el = box.querySelector('.m3d-cap');
    if (!txt) return el && el.remove();
    if (!el) {
      el = document.createElement('div');
      el.className = 'm3d-cap';
      el.dataset.mkeep = '1';
      el.setAttribute('role', 'status');
      box.appendChild(el);
    }
    el.textContent = txt;
  }
  function step() {
    raf = 0;
    if (!run) return;
    if (!TS.cv || !TS.cv.isConnected || TS.sc.id !== run.sc) return stop(true);
    const t = performance.now() - run.t0,
      go = still() ? 0 : GO,
      p = run.pts[run.i];
    if (!run.said && t >= go * 0.6) {
      run.said = true;
      caption(p.cap);
    }
    if (t < go) {
      const k = t / go,
        e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2,
        a = run.from,
        turn = p.yaw == null || a.yaw == null ? 0 : ((((p.yaw - a.yaw) % TAU) + TAU * 1.5) % TAU) - Math.PI;
      put({
        x: mix(a.x, p.x, e),
        y: mix(a.y, p.y, e),
        w: Math.exp(mix(Math.log(a.w), Math.log(p.w), e)),
        ...(p.yaw != null && a.yaw != null ? { yaw: a.yaw + turn * e, pitch: mix(a.pitch, p.pitch, e) } : {}),
      });
    } else {
      if (!run.at) {
        run.at = true;
        put(p);
      }
      if (t >= go + sec(p)) {
        if (run.i + 1 >= run.pts.length) return stop();
        Object.assign(run, { i: run.i + 1, t0: performance.now(), from: here(), said: false, at: false });
        caption('');
      }
    }
    raf = requestAnimationFrame(step);
  }
  function play(pts) {
    if (!pts.length || !TS.cv) return;
    const back = run ? run.back : here();
    run = { pts, i: 0, t0: performance.now(), from: here(), back, sc: TS.sc.id, said: false, at: false };
    caption('');
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(step);
  }
  // конец показа: камера возвращается туда, где была; quiet — стол или сцена уже другие
  function stop(quiet) {
    if (!run) return false;
    const r = run;
    run = null;
    cancelAnimationFrame(raf);
    caption('');
    if (!quiet) {
      if (!TS.player && TS.sc._fly && TS.sc._fly.pts.length) delete TS.sc._fly;
      put(r.back);
      o.T().draw();
    }
    return true;
  }
  // показ пришел от ведущего; тот, что шел до нашего входа, не повторяется
  function recv() {
    const sc = TS.sc,
      f = sc && sc._fly;
    if (!sc || !TS.player) return;
    const first = !(sc.id in seen),
      t = f ? f.t : 0;
    if (seen[sc.id] === t) return;
    seen[sc.id] = t;
    if (!f || (first && Math.abs(Date.now() - t) > 20000)) return;
    if (f.pts.length) play(f.pts);
    else stop();
  }
  function send(pts) {
    const sc = TS.sc;
    sc._fly = { t: Date.now(), pts };
    o.T().push();
  }

  // ---------- список видов у ведущего ----------
  const list = () => (TS.sc.fly = TS.sc.fly || []);
  const html = () =>
    `${
      list().length
        ? `<ol>${list()
            .map(
              (p, i) =>
                `<li><button type="button" class="x" data-fly="go" data-i="${i}" data-tip="Встать в этот вид" aria-label="Встать в вид ${i + 1}">${i + 1}</button><input type="text" data-fly="cap" data-i="${i}" maxlength="200" value="${esc(p.cap || '')}" placeholder="Подпись" aria-label="Подпись вида ${i + 1}"><input type="number" data-fly="sec" data-i="${i}" min="1" max="60" value="${Number(p.sec) || 4}" aria-label="Секунд на виде ${i + 1}" data-tip="Сколько секунд стоять"><button type="button" class="x" data-fly="up" data-i="${i}" data-tip="Выше" aria-label="Поднять вид ${i + 1}"${i ? '' : ' disabled'}>▲</button><button type="button" class="x" data-fly="del" data-i="${i}" data-tip="Убрать" aria-label="Убрать вид ${i + 1}">${icon('delete')}</button></li>`
            )
            .join('')}</ol>`
        : '<p class="small muted">Поставь камеру и нажми «Добавить вид». Потом поставь ее в другое место и добавь еще.</p>'
    }<div class="row gap wrap"><button type="button" class="btn ghost sm" data-fly="add">${icon('plus')}Добавить вид</button>${
      list().length
        ? `<button type="button" class="btn ghost sm" data-fly="try" data-tip="Пройдет только на твоем экране">Проверить</button><button type="button" class="btn sm" data-fly="all" data-tip="Камера пройдет по видам у всех игроков этой сцены">${icon('u-play')}Показать всем</button>`
        : ''
    }</div>`;
  function open(b) {
    const box = Pop.open(b, `<div class="m3d-fly">${html()}</div>`, { title: 'Пролет камеры', id: 'fly', cls: 'tb-pop-fly' });
    if (!box) return;
    const paint = () => (box.querySelector('.m3d-fly').morphHTML = html());
    box.addEventListener('change', e => {
      const t = e.target,
        p = t.dataset.fly && list()[Number(t.dataset.i)];
      if (!p) return;
      p[t.dataset.fly] = t.dataset.fly === 'sec' ? Math.max(1, Math.min(60, Number(t.value) || 4)) : t.value.trim();
      o.T().save();
    });
    box.addEventListener('click', e => {
      const q = e.target.closest('button[data-fly]');
      if (!q) return;
      const i = Number(q.dataset.i),
        L = list(),
        k = q.dataset.fly;
      if (k === 'go') return put(L[i]);
      if (k === 'try' || k === 'all') {
        const pts = L.map(p => ({ ...p }));
        Pop.close();
        if (k === 'all') send(pts);
        return play(pts);
      }
      if (k === 'add') {
        if (o.eye()) return toast('Сначала выйди из вида глазами токена', 'bad');
        if (L.length >= 30) return toast('Больше 30 видов в пролет не добавить', 'bad');
        L.push({ ...here(), cap: '', sec: 4 });
      }
      if (k === 'up' && i) L.splice(i - 1, 0, ...L.splice(i, 1));
      if (k === 'del') L.splice(i, 1);
      if (!L.length) delete TS.sc.fly;
      o.T().save();
      paint();
    });
  }
  return {
    open,
    recv,
    play,
    on: () => !!run,
    // Esc: ведущий останавливает показ у всех, игрок — у себя
    stop() {
      const was = !!run;
      if (was && !TS.player && TS.sc._fly && TS.sc._fly.pts.length) send([]);
      stop();
      return was;
    },
    btn: () =>
      TS.player
        ? ''
        : `<button type="button" class="tb-ib" data-m3="fly" data-tip="Пролет камеры: виды с подписями, показать всем" aria-label="Пролет камеры">${icon('u-play')}</button>`,
  };
}
export { makeFly };

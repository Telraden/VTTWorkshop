import { HTM, esc, icon, rollAny, rollLog, toast, trayLog, uid, askOk } from './util.js';
import { later } from './lazy.js';
// стол — ленивый модуль: вызов метода загружает его (lazy.js)
const Table = later('table', 'Table');
// Хроника: оракул «да или нет» и часы прогресса.
// Оракул: вопрос, вероятность, бросок d100 кубами приложения; ответ по своей таблице, запись в журнал хроники и в журнал бросков.
// Часы: круг из 4, 6, 8 или 12 долей с названием; доля закрашивается щелчком. Часы кампании отдает Chron.clocks(id кампании).
// Данные: chron.oracle = [{ id, q, lk, roll, res, t }], chron.clocks = [{ id, name, seg, fill }].
// VTT Workshop © Sardor Isakhodjaev

// вероятность: подпись и шанс «да» на d100
const LIKELY = { low: ['Маловероятно', 30], even: ['Равные шансы', 50], high: ['Вероятно', 70] };
const ANSWERS = ['да, и…', 'да', 'да, но…', 'нет, но…', 'нет', 'нет, и…'];
// своя таблица: чем меньше бросок, тем увереннее «да». Пятая часть «да» с самого низа — «да, и…»,
// пятая часть сверху — «да, но…»; у «нет» так же: сразу за «да» — «нет, но…», в самом конце — «нет, и…»
function bands(yes) {
  const no = 100 - yes,
    cuts = [Math.round(yes * 0.2), Math.round(yes * 0.8), yes, yes + Math.round(no * 0.2), yes + Math.round(no * 0.8), 100];
  return ANSWERS.map((a, i) => [a, (cuts[i - 1] || 0) + 1, cuts[i]]);
}
const answer = (yes, roll) => bands(yes).find(([, lo, hi]) => roll >= lo && roll <= hi)[0];
const SEGS = [4, 6, 8, 12];

// часы прогресса в SVG: доля за долей по часовой стрелке от верха; live — доли можно нажимать (data-clk="id|номер")
function clockSVG(c, size = 96, live = false) {
  const n = SEGS.includes(Number(c.seg)) ? Number(c.seg) : 4,
    r = size / 2 - 3,
    o = size / 2,
    at = k => {
      const a = -Math.PI / 2 + (k * 2 * Math.PI) / n;
      return `${(o + r * Math.cos(a)).toFixed(2)} ${(o + r * Math.sin(a)).toFixed(2)}`;
    };
  const parts = Array.from(
    { length: n },
    (v, i) =>
      `<path class="ck-w${i < (c.fill || 0) ? ' on' : ''}" d="M${o} ${o}L${at(i)}A${r} ${r} 0 0 1 ${at(i + 1)}Z"${live ? ` data-clk="${esc(c.id)}|${i}"` : ''}/>`
  ).join('');
  return `<svg class="ck" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(c.name)}: ${c.fill || 0} из ${n}">${parts}</svg>`;
}
// щелчок по доле: закрасить до нее; по последней закрашенной — снять ее
const fillTo = (c, i) => (c.fill = c.fill === i + 1 ? i : i + 1);

// X: D, st, save, draw
function makePlay(X) {
  const lk = () => (LIKELY[X.st.olk] ? X.st.olk : 'even');
  // раздел «Оракул и часы»
  function view() {
    const d = X.D(),
      yes = LIKELY[lk()][1];
    return HTM`<h2>Оракул и часы</h2>
      <section class="ch-org"><h3>Оракул «да или нет»</h3><p class="muted small">Задай вопрос, на который сам не хочешь отвечать, выбери, насколько это вероятно, и брось d100.</p>
      <div class="row gap"><input class="or-q" data-orq value="${esc(X.st.oq || '')}" placeholder="Вопрос, например: стража уже здесь?">\
      <select data-orl>${Object.entries(LIKELY)
        .map(([k, [n]]) => `<option value="${k}"${k === lk() ? ' selected' : ''}>${n}</option>`)
        .join('')}</select>\
      <button type="button" class="btn" data-pl="ask">${icon('dice')}Спросить</button></div>
      <p class="small or-bands">${bands(yes)
        .map(([a, lo, hi]) => `<span><b>${lo}–${hi}</b> ${a}</span>`)
        .join('')}</p>
      <ol class="or-log">${
        d.oracle
          .map(
            o =>
              HTM`<li><b class="or-r">${esc(o.res)}</b><span>${esc(o.q || 'без вопроса')}</span><small class="muted">${o.roll} · ${esc(
                (LIKELY[o.lk] || LIKELY.even)[0].toLowerCase()
              )} · ${new Date(o.t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</small></li>`
          )
          .join('') || '<li class="muted">Вопросов еще не было.</li>'
      }</ol>${d.oracle.length ? '<button type="button" class="btn ghost sm ico-lead" data-pl="oclear">' + icon('u-eraser') + 'Очистить журнал</button>' : ''}</section>
      <section class="ch-org"><div class="row between"><h3>Часы прогресса</h3><button type="button" class="btn sm" data-pl="cnew">${icon('plus')}Часы</button></div>\
      <p class="muted small">Чем ближе беда или цель: погоня, ритуал, терпение ярла. Щелкни по доле, чтобы закрасить ее.</p>
      <div class="ck-list">${d.clocks.map(clockCard).join('') || '<p class="muted">Часов пока нет.</p>'}</div></section>`;
  }
  const clockCard = c =>
    HTM`<div class="ck-card${c.fill >= c.seg ? ' full' : ''}" data-ckid="${esc(c.id)}">${clockSVG(c, 96, true)}<input data-ckf="${esc(c.id)}|name" value="${esc(c.name)}">\
      <span class="row gap"><select data-ckf="${esc(c.id)}|seg">${SEGS.map(n => `<option${n === c.seg ? ' selected' : ''}>${n}</option>`).join('')}</select>\
      <small class="muted">${c.fill || 0} из ${c.seg}</small></span><span class="row gap">\
      <button type="button" class="btn ghost sm" data-pl="cminus|${esc(c.id)}" data-tip="Снять долю" aria-label="Снять долю">−</button>\
      <button type="button" class="btn ghost sm" data-pl="cplus|${esc(c.id)}" data-tip="Закрасить долю" aria-label="Закрасить долю">+</button>\
      <button type="button" class="btn ghost sm" data-pl="cshow|${esc(c.id)}" data-tip="Показать в окне игроков" aria-label="Показать в окне игроков">${icon('vision')}</button>\
      <button type="button" class="x" data-pl="cdel|${esc(c.id)}" data-tip="Удалить часы" aria-label="Удалить часы">${icon('delete')}</button></span></div>`;
  // бросок оракула: кубы приложения (окно броска и журнал), ответ — в журнал хроники
  function ask(d) {
    const k = lk(),
      [ln, yes] = LIKELY[k],
      q = (X.st.oq || '').trim();
    const roll = Number(
        rollAny({ kind: 'expr', expr: '1d100', title: 'Оракул' + (q ? ': ' + q : ''), detail: `${ln}: «да» до ${yes}`, vis: 'gm' })
      ),
      res = answer(yes, roll);
    if (rollLog[0]) {
      rollLog[0].v = 'Оракул: ' + res;
      trayLog();
    }
    d.oracle.unshift({ id: uid(), q, lk: k, roll, res, t: new Date().toISOString() });
    d.oracle.length = Math.min(d.oracle.length, 50);
    X.st.oq = '';
    toast('Оракул: ' + res);
  }
  // нажатия: data-pl="действие|id" и доли часов data-clk="id|номер"; вернет true, если нажатие свое
  function click(e, d) {
    const w = e.target.closest('[data-clk]');
    if (w) {
      const [id, i] = w.dataset.clk.split('|'),
        c = d.clocks.find(x => x.id === id);
      if (c) fillTo(c, Number(i));
    } else {
      const el = e.target.closest('[data-pl]');
      if (!el) return false;
      const [a, id] = el.dataset.pl.split('|'),
        c = d.clocks.find(x => x.id === id);
      // часы уже удалены, а кнопка осталась в старой разметке — ничего не делать
      if (!c && ['cplus', 'cminus', 'cdel', 'cshow'].includes(a)) return true;
      if (a === 'ask') ask(d);
      if (a === 'oclear') d.oracle.length = 0;
      if (a === 'cnew') d.clocks.push({ id: uid(), name: 'Новые часы', seg: 4, fill: 0 });
      if (a === 'cplus') c.fill = Math.min(c.seg, (c.fill || 0) + 1);
      if (a === 'cminus') c.fill = Math.max(0, (c.fill || 0) - 1);
      if (a === 'cdel') {
        askOk(`Удалить часы «${c.name}»?`).then(ok => {
          if (!ok || !d.clocks.includes(c)) return;
          d.clocks.splice(d.clocks.indexOf(c), 1);
          X.save();
          X.draw();
        });
        return true;
      }
      if (a === 'cshow') {
        Table.handout({ title: c.name, img: '', html: `<p class="ck-ho">${clockSVG(c, 160)}</p><p>${c.fill || 0} из ${c.seg}</p>` });
        toast('Часы показаны игрокам');
        return true;
      }
    }
    X.save();
    X.draw();
    return true;
  }
  // ввод: вопрос оракула и вероятность (только в памяти), название и число долей часов
  function input(t, d) {
    if (t.dataset.orq !== undefined) {
      X.st.oq = t.value;
      return true;
    }
    if (t.dataset.orl !== undefined) {
      X.st.olk = t.value;
      X.draw();
      return true;
    }
    if (!t.dataset.ckf) return false;
    const [id, k] = t.dataset.ckf.split('|'),
      c = d.clocks.find(x => x.id === id);
    if (k === 'seg') {
      c.seg = Number(t.value);
      c.fill = Math.min(c.fill || 0, c.seg);
      X.draw();
    } else c.name = t.value;
    X.save();
    return true;
  }
  return { view, click, input };
}
const Clocks = { svg: clockSVG, SEGS };
export { makePlay, Clocks, bands, answer };

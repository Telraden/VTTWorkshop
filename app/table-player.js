import { G$ } from './reg.js';
import { TS, combatOrder } from './table-state.js';
import { HTM, esc } from './util.js';
// Стол: то, что видят только игроки, — оценка здоровья противников словами, лента очереди хода, занавес.
// Окно ведущего не меняется. T — доступ к состоянию и функциям стола.
// Оценка здоровья: доля хитов → слово. Пороги — деление полоски на четверти, а не правило системы.
const HP_WORDS = [
  [1, 'цел'],
  [0.5, 'ранен'],
  [0.25, 'тяжело ранен'],
  [0, 'при смерти'],
];
// что игроки видят о здоровье: настройки сцены (окно «Сцена» и «Окно игроков»); opt — список вариантов <option>
const healthHTML = (
  sc,
  opt
) => HTM`<label class="f" data-tip="Что игроки видят о здоровье противников: по умолчанию ничего, только арт. Словами — цел, ранен, тяжело ранен, при смерти, повержен">Здоровье противников<select data-ts="hpWords">${opt(
  [
    ['', 'не показывать, только арт'],
    ['bars', 'полосками без чисел'],
    ['on', 'словами'],
    ['combat', 'словами, только в бою'],
    ['seg', 'полосой из 4 делений'],
    ['segc', 'полосой из 4 делений, только в бою'],
  ],
  sc.hpWords
)}</select></label>\
  <label class="f" data-tip="Полоски ЕЖ, ЕУ, маны и хитов на токенах персонажей. Свои игрок видит всегда">Полоски персонажей<select data-ts="allyBars">${opt(
    [
      ['', 'каждый видит только свои'],
      ['bars', 'видят все, без чисел'],
      ['num', 'видят все, с числами'],
    ],
    sc.allyBars
  )}</select></label>`;
const isPC = t => !!(t.charId || t.pc || t.party);
function makePlayer(T) {
  // слово вместо полосок у токена противника; null — показывать как обычно
  function hpWord(t, sc = TS.sc) {
    const m = sc.hpWords;
    if (!TS.player || !m || m === 'bars' || /^seg/.test(m) || isPC(t) || (m === 'combat' && !sc.combat.on)) return null;
    const max = t.hp && Number(t.hp.max);
    if (!max) return null;
    const k = (Number(t.hp.v) || 0) / max;
    if (k <= 0) return 'повержен';
    return (HP_WORDS.find(([f]) => (f === 1 ? k >= 1 : k > f)) || HP_WORDS[3])[1];
  }
  // приблизительное здоровье противника: сколько из четырех делений полосы заполнено (по мотивам barbrawl); null — как обычно
  function hpSeg(t, sc = TS.sc) {
    const m = sc.hpWords;
    if (!TS.player || !/^seg/.test(m || '') || isPC(t) || (m === 'segc' && !sc.combat.on)) return null;
    const max = t.hp && Number(t.hp.max);
    if (!max) return null;
    const k = Math.max(0, (Number(t.hp.v) || 0) / max);
    return k <= 0 ? 0 : Math.max(1, Math.min(4, Math.ceil(k * 4)));
  }
  // слово под токеном, на месте полосок
  function drawWord(t, w, cx, s) {
    const c = TS.ctx,
      fs = Math.max(11, s * 0.17);
    c.font = `600 ${fs}px Roboto, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const tw = c.measureText(w).width + 10,
      y = t.y + s - fs / 2 - 4;
    c.fillStyle = 'rgba(6,16,26,.85)';
    c.fillRect(cx - tw / 2, y - fs / 2 - 2, tw, fs + 4);
    c.fillStyle = w === 'повержен' ? '#8aa0ad' : '#cfe8ff';
    c.fillText(w, cx, y);
  }
  // портрет или инициалы участника
  function face(t) {
    const ch = t.charId && TS.chars[t.charId],
      src = t.img || (ch && ((ch.token && ch.token.img) || ch.portrait)),
      ini = (t.name || '?')
        .split(/\s+/)
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();
    return src ? `<img src="${esc(src)}" alt="">` : `<b>${esc(ini)}</b>`;
  }
  // последний видимый игрокам ходящий: { sid, tid }
  let lastAct = null;
  // лента очереди: текущий ход, следующий, раунд; скрытые токены не показываются
  function ribbonHTML(sc = TS.sc) {
    const C = sc && sc.combat;
    if (!C || !C.on || sc.ribbon === false) return '';
    // как на полотне игроков: чужие — только те, кого видно сквозь туман (иначе лента выдала бы засаду)
    // «Скрыть врагов до первого хода»: кто еще не ходил, в ленте не показан
    const wait = x => sc.hideFoe && x.r.side !== 'Игроки' && !x.r.had && x.r.tid !== C.active && !isPC(x.t),
      vis = x => x.t && !x.t.hidden && !wait(x) && (isPC(x.t) || !T.fogOn() || T.seesToken(x.t)),
      all = combatOrder(sc).map(r => ({ r, t: sc.tokens.find(q => q.id === r.tid) })),
      rows = all.filter(vis),
      i = all.findIndex(x => x.r.tid === C.active),
      // следующий — по полной очереди (скрытые тоже занимают место), из них берется первый видимый
      nxt =
        C.mode === 'init'
          ? all.slice(i + 1).find(x => !x.r.acted && vis(x)) || all.find(x => !x.r.acted && x.r.tid !== C.active && vis(x))
          : null;
    // Ходит скрытый: метка «ходит» остается на прежнем видимом. Пустая лента без «ходит» выдала бы,
    // что действует кто-то невидимый; задержка на прежнем выглядит как обычный затянувшийся ход.
    const actVis = rows.some(x => x.r.tid === C.active);
    if (actVis) lastAct = { sid: sc.id, tid: C.active };
    const on = actVis ? C.active : lastAct && lastAct.sid === sc.id && rows.some(x => x.r.tid === lastAct.tid) ? lastAct.tid : null;
    return HTM`<div class="pl-rib-r">Раунд ${C.round}</div>${rows
      .map(
        ({ r, t }) =>
          HTM`<div class="pl-rib-i${r.tid === on ? ' on' : ''}${r.acted ? ' done' : ''}${nxt && nxt.r.tid === r.tid ? ' nx' : ''}${isPC(t) ? ' pc' : ''}" data-plrib="${r.tid}">\
            <span class="pl-rib-f">${t.side === 'secret' ? '?' : face(t)}</span><small>${esc(t.side === 'secret' ? '?' : t.name || 'Токен')}</small>${
              r.tid === on ? '<em>ходит</em>' : nxt && nxt.r.tid === r.tid ? '<em>следующий</em>' : ''
            }</div>`
      )
      .join('')}`;
  }
  // перерисовать ленту в окне игроков, если она поменялась
  function ribbon(el) {
    let box = el.querySelector('#plRib');
    const html = ribbonHTML();
    if (!html) return box && box.remove();
    if (!box) {
      box = document.createElement('div');
      box.id = 'plRib';
      box.className = 'pl-rib';
      el.appendChild(box);
    }
    if (box._h !== html) {
      box.morphHTML = box._h = html;
      // на узком экране лента шире окна: тот, кто ходит, всегда виден (сама лента мышью не листается)
      const on = box.querySelector('.pl-rib-i.on');
      if (on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
    }
  }
  // занавес: картинка или ровный экран с названием сцены поверх всего окна игроков
  function curtain(el, cu) {
    let box = el.querySelector('#plCurtain');
    if (!cu || !cu.on) return box && box.remove();
    if (!box) {
      box = document.createElement('div');
      box.id = 'plCurtain';
      box.className = 'pl-curtain';
      el.appendChild(box);
    }
    const html = cu.img
      ? `<img src="${esc(cu.img)}" alt="">`
      : HTM`<div class="pl-curtain-t"><h1>${esc(cu.text || (TS.sc && TS.sc.name) || '')}</h1></div>`;
    if (box._h !== html) box.morphHTML = box._h = html;
  }
  // Последний открытый бросок крупной плашкой в окне игроков на несколько секунд. Бросок приходит событием «vtt-roll»
  // (кубы, журнал, атаки со стола); показываются только броски с видимостью «Открыто» — «Только мастеру» и «Вслепую» нет.
  if (!makePlayer._on) {
    makePlayer._on = true;
    document.addEventListener('vtt-roll', e => {
      const d = (e && e.detail) || {};
      if (TS.player || !TS.sc || !TS.root || !TS.root.isConnected || d.vis !== 'open') return;
      TS.rollShow = {
        title: String(d.title || 'Бросок').slice(0, 120),
        total: d.total,
        text: String(d.text || '').slice(0, 200),
        t: Date.now(),
        // грани для 3D-кубов в окне игроков (roll-fx.js, dice3d)
        ...(Array.isArray(d.parts) ? { parts: d.parts.slice(0, 12), dl: d.dl } : {}),
      };
      T.push();
    });
  }
  let rollSeen = 0;
  function rollPlaque(el, r) {
    if (!r || !r.t || r.t === rollSeen || Date.now() - r.t > 8000) return;
    rollSeen = r.t;
    let box = el.querySelector('#plRoll');
    if (!box) {
      box = document.createElement('div');
      box.id = 'plRoll';
      box.className = 'pl-roll';
      box.setAttribute('aria-live', 'polite');
      el.appendChild(box);
    }
    box.morphHTML = HTM`<small>${esc(r.title)}</small><b>${esc(r.total == null ? '' : String(r.total))}</b>${r.text ? `<span>${esc(r.text)}</span>` : ''}`;
    box.hidden = false;
    if (r.parts && G$.RollFx && G$.RollFx.dice3d) G$.RollFx.dice3d({ parts: r.parts, who: r.title, total: r.total, dl: r.dl });
    clearTimeout(box._t);
    box._t = setTimeout(() => (box.hidden = true), 5000);
  }
  return { hpWord, hpSeg, drawWord, ribbonHTML, ribbon, curtain, rollPlaque };
}
export { makePlayer, HP_WORDS, healthHTML };

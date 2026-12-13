import { TS } from './table-state.js';
import { G$, bus, reg } from './reg.js';
import { HTM, esc, toast, ok3, roll3d6 } from './util.js';
import { Chars } from './data-io.js';
import { gurpsy, sysEngine, chCap } from './sys-ui.js';
// Отдых и восстановление по времени. Одно правило на любой путь: когда проходит время (привал, календарь, «+N мин» на столе, «После боя»),
// приложение спрашивает «Отдых: что восстановить?» — по каждому персонажу галочки с итогом до применения; «Отменить» ничего не меняет.
// Правила (числа только из книг и данных проекта):
//   GURPS (Basic Set, с. 427, «Recovering from Fatigue»): потерянные ЕУ возвращаются по 1 ЕУ за 10 минут тихого отдыха.
//   GURPS (Basic Set, с. 424, «Natural Recovery»): в конце каждого дня отдыха и нормальной еды — бросок ЗД; успех: 1 ЕЖ. При ЕЖ 20 и выше
//     восстановление умножается: ×2 при 20–29, ×3 при 30–39 и так далее (каждые полные 10 ЕЖ прибавляют 1 к множителю; с. 424, «High HP and Healing»).
//   АвПП (путеводитель 1.22b, текст «Запас сил» классов в avpp.json): мана и Водоворот приходят из мира, даже без отдыха: обычно 1 за 10 минут,
//     в местах силы 2, где магии мало — 1 в час, где ее нет — 0; отдых с питьем дает еще +1 за те же 10 минут, кроме мест без магии; не
//     восстанавливается, если персонаж не выспался или ЕУ ниже 1/3. Сила Света паладина — как ЕУ, 1 за 10 минут отдыха. Ярость, Концентрация и
//     Кураж сгорают после боя и сами не растут; Осколки души и Украденная мана сами не восстанавливаются.
//   D&D 5.5e: долгий отдых (8 часов и больше) — engine-dnd longRest; PF2e: ночной отдых (8 часов и больше) — engine-pf2 rest.
// Настройка «Предлагать отдых при пропуске времени» (qol.js, restAsk).
// VTT Workshop © Sardor Isakhodjaev

const PLACES = [
  ['normal', 'Обычное место', 1, 10],
  ['power', 'Место силы (силовые линии, Даларан, Луносвет, Лунная поляна)', 2, 10],
  ['low', 'Магии мало', 1, 60],
  ['none', 'Магии нет', 0, 10],
];
const MANA = new Set(['Мана', 'Водоворот']);
const LIGHT = 'Сила Света';
const hm = min => (min >= 60 ? `${Math.floor(min / 60)} ч${min % 60 ? ' ' + (min % 60) + ' мин' : ''}` : `${min} мин`);

// кто сейчас на столе или открыт на листе (только GURPS, АвПП, D&D, PF2e)
function party(skip = []) {
  const out = [],
    seen = new Set();
  const add = ch => {
    if (!ch || !ch.data || seen.has(ch.id) || skip.includes(ch.name)) return;
    if (!['gurps4', 'dnd2024', 'pf2e'].includes(sysEngine(ch.system))) return;
    seen.add(ch.id);
    out.push(ch);
  };
  if (TS.sc && TS.root && TS.root.isConnected) for (const t of TS.sc.tokens) add(t.charId && TS.chars && TS.chars[t.charId]);
  const st = G$.state;
  if (!out.length && st && st.char) add(st.char);
  return out;
}
// число ЕЖ, которые вернет один успешный бросок (Basic Set, с. 424)
const hpMult = hp => (hp >= 20 ? Math.floor(hp / 10) : 1);

// что можно восстановить у персонажа за min минут при условиях ctx { place, drink, slept }
function plan(ch, min, ctx) {
  const items = [],
    D = ch.data,
    S = G$.Sys && G$.Sys.now(ch.system),
    E = S && G$.Sys.eng(S);
  if (gurpsy(ch.system)) {
    const G = G$.GURPS4,
      K = G.calc(D),
      fpLost = Number(D.fpLost) || 0,
      hpLost = Number(D.hpLost) || 0;
    const fpN = Math.min(fpLost, Math.floor(min / 10));
    if (fpN > 0)
      items.push({
        k: 'fp',
        label: 'ЕУ',
        detail: `+${fpN} (1 за 10 минут, B427): ${K.fp - fpLost} → ${K.fp - fpLost + fpN} из ${K.fp}`,
        n: fpN,
        on: true,
      });
    const days = Math.floor(min / 1440);
    if (days > 0 && hpLost > 0)
      items.push({
        k: 'hp',
        label: 'ЕЖ',
        detail: `${days} ${days === 1 ? 'бросок' : 'бросков'} ЗД ${K.ht}, успех — +${hpMult(K.hp)} ЕЖ (B424). Сейчас ${K.hp - hpLost} из ${K.hp}`,
        n: days,
        on: true,
      });
    if (chCap(ch, 'res')) {
      const pl = PLACES.find(p => p[0] === ctx.place) || PLACES[0];
      for (const r of D.res || []) {
        if (!r.rsv) continue;
        const cur = Number(r.v) || 0,
          max = r.max != null && r.max !== '' ? Number(r.max) : Infinity,
          room = max - cur;
        if (room <= 0) continue;
        let n = 0,
          why = '';
        if (MANA.has(r.name)) {
          if (!ctx.slept) why = 'не выспался: не восстанавливается';
          else if (K.fp - (Number(D.fpLost) || 0) < K.fp / 3) why = 'ЕУ ниже 1/3: не восстанавливается';
          else {
            // основа по месту: обычное 1 за 10 минут, сила 2 за 10 минут, магии мало 1 в час, нет — 0; питье: еще +1 за 10 минут (кроме мест без магии)
            const base = pl[0] === 'low' ? Math.floor(min / 60) : Math.floor(min / 10) * pl[2],
              drink = ctx.drink && pl[0] !== 'none' ? Math.floor(min / 10) : 0;
            n = base + drink;
            why = `${pl[1].split(' (')[0].toLowerCase()}${drink ? ', с питьем +1 за 10 минут' : ''}`;
          }
        } else if (r.name === LIGHT) {
          n = Math.floor(min / 10);
          why = '1 за 10 минут отдыха, молитва считается отдыхом';
        } else if (['Ярость', 'Концентрация', 'Кураж'].includes(r.name)) {
          if (cur > 0) {
            items.push({
              k: 'burn',
              res: r.name,
              label: r.name,
              detail: `сгорает вне боя: ${cur} → 0`,
              n: -cur,
              on: true,
            });
          }
          continue;
        } else continue;
        n = Math.min(room, n);
        if (n > 0)
          items.push({
            k: 'res',
            res: r.name,
            label: r.name,
            detail: `+${n} (${why}): ${cur} → ${cur + n} из ${max === Infinity ? '∞' : max}`,
            n,
            on: true,
          });
        else if (why && cur < max) items.push({ k: 'none', label: r.name, detail: why, n: 0, on: false, off: true });
      }
    } else
      // GURPS: запас сил восполняется 1 за 10 минут, отдых не нужен (B326)
      for (const r of D.res || []) {
        if (!r.rsv) continue;
        const cur = Number(r.v) || 0,
          max = r.max != null && r.max !== '' ? Number(r.max) : Infinity,
          n = Math.min(max - cur, Math.floor(min / 10));
        if (n > 0)
          items.push({
            k: 'res',
            res: r.name,
            label: r.name,
            detail: `+${n} (1 за 10 минут, B326): ${cur} → ${cur + n} из ${max === Infinity ? '∞' : max}`,
            n,
            on: true,
          });
      }
  } else if (ch.system === 'dnd2024' && min >= 480 && E && E.longRest)
    items.push({ k: 'dnd', label: 'Долгий отдых', detail: 'хиты, ячейки, кости хитов, −1 истощение', n: 1, on: true });
  else if (ch.system === 'pf2e' && min >= 480 && E && E.rest)
    items.push({ k: 'pf2', label: 'Ночной отдых', detail: 'ОЗ, ячейки, суточные способности', n: 1, on: true });
  return items;
}

// применить выбранное; возвращает строки для чата
function apply(ch, chosen, ctx) {
  const D = ch.data,
    S = G$.Sys && G$.Sys.now(ch.system),
    E = S && G$.Sys.eng(S),
    out = [];
  for (const it of chosen) {
    if (it.k === 'fp') {
      D.fpLost = Math.max(0, (Number(D.fpLost) || 0) - it.n);
      out.push(`ЕУ +${it.n}`);
    } else if (it.k === 'hp') {
      const K = G$.GURPS4.calc(D),
        m = hpMult(K.hp);
      let got = 0,
        rolls = [];
      for (let i = 0; i < it.n && (Number(D.hpLost) || 0) > 0; i++) {
        const r = roll3d6(),
          ok = ok3(r, K.ht);
        rolls.push(`${r}${ok ? '✔' : '✖'}`);
        if (ok) {
          const h = Math.min(m, Number(D.hpLost) || 0);
          D.hpLost = (Number(D.hpLost) || 0) - h;
          got += h;
        }
      }
      out.push(`ЕЖ +${got} (ЗД ${K.ht}: ${rolls.join(' ')})`);
    } else if (it.k === 'res' || it.k === 'burn') {
      const r = (D.res || []).find(q => q.rsv && q.name === it.res);
      if (r) {
        r.v = Math.max(0, (Number(r.v) || 0) + it.n);
        out.push(`${it.res} ${it.n > 0 ? '+' : ''}${it.n}`);
      }
    } else if (it.k === 'dnd' && E && E.longRest) {
      E.longRest(D);
      out.push('долгий отдых');
    } else if (it.k === 'pf2' && E && E.rest) {
      out.push(...[].concat(E.rest(S, D) || []).slice(0, 4));
    }
  }
  return out;
}

let pend = 0,
  pendT = 0,
  skipNames = [];
async function ask(min, skip) {
  const L = party(skip);
  if (!L.length) return;
  if (!L.some(ch => plan(ch, min, { place: 'normal', drink: true, slept: true }).length)) return;
  const ctx = { place: 'normal', drink: true, slept: true };
  const box = G$.Rules && G$.Rules.modal && G$.Rules.modal('', 'wide rest-box');
  if (!box) return;
  const draw = () => {
    const rows = L.map(ch => ({ ch, items: plan(ch, min, ctx) })).filter(r => r.items.length);
    box.innerHTML = HTM`<h2>Отдых: что восстановить?</h2><p class="small muted">Прошло ${hm(min)}.${min < 480 ? '' : ' Долгий отдых.'} Отметьте, что вернуть.</p>\
      ${
        L.some(c => chCap(c, 'res'))
          ? HTM`<div class="row gap wrap rest-ctx"><label class="f sm">Место<select data-rctx="place">${PLACES.map(p => `<option value="${p[0]}"${ctx.place === p[0] ? ' selected' : ''}>${esc(p[1])}</option>`).join('')}</select></label>\
            <label class="chk small"><input type="checkbox" data-rctx="drink"${ctx.drink ? ' checked' : ''}><span>С питьем: +1 маны за 10 минут</span></label>\
            <label class="chk small"><input type="checkbox" data-rctx="slept"${ctx.slept ? ' checked' : ''}><span>Выспался</span></label></div>`
          : ''
      }\
      ${rows.length ? rows.map((r, i) => HTM`<div class="rest-ch"><b>${esc(r.ch.name || 'Персонаж')}</b>${r.items.map((it, j) => `<label class="chk small${it.off ? ' muted' : ''}"><input type="checkbox" data-ri="${i}|${j}"${it.on ? ' checked' : ''}${it.off ? ' disabled' : ''}><span><b>${esc(it.label)}</b> — ${esc(it.detail)}</span></label>`).join('')}</div>`).join('') : '<p class="muted">Все полное, восстанавливать нечего.</p>'}\
      <div class="row gap"><button type="button" class="btn" data-rok="1"${rows.length ? '' : ' disabled'}>Применить</button><button type="button" class="btn ghost" data-rcancel="1">Отменить</button></div>`;
    box._rows = rows;
  };
  draw();
  box.addEventListener('change', e => {
    const c = e.target.dataset && e.target.dataset.rctx;
    if (!c) return;
    ctx[c] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    // выбранные галочки в других блоках при смене условий возвращаются к умолчанию
    draw();
  });
  box.addEventListener('click', async e => {
    if (e.target.closest('[data-rcancel]')) {
      const m = box.closest('#mdl');
      if (m) m.remove();
      return;
    }
    if (!e.target.closest('[data-rok]')) return;
    const lines = [];
    for (const [i, r] of box._rows.entries()) {
      const chosen = r.items.filter((it, j) => {
        const c = box.querySelector(`[data-ri="${i}|${j}"]`);
        return c && c.checked && !it.off;
      });
      if (!chosen.length) continue;
      const out = apply(r.ch, chosen, ctx);
      // тот же персонаж, открытый на листе отдельно
      const st = G$.state;
      if (st && st.char && st.char.id === r.ch.id && st.char !== r.ch) st.char.data = JSON.parse(JSON.stringify(r.ch.data));
      await Chars.save(r.ch);
      lines.push(`${r.ch.name}: ${out.join('; ')}`);
    }
    const m = box.closest('#mdl');
    if (m) m.remove();
    if (!lines.length) return;
    if (G$.Chat) G$.Chat.add({ kind: 'sys', who: 'Отдых', text: `Прошло ${hm(min)}. ${lines.join(' · ')}`, vis: 'open' });
    toast('Отдых: ' + lines.length + ' перс.');
    if (G$.Table && G$.Table.panel) G$.Table.panel();
    if (G$.Table && G$.Table.draw) G$.Table.draw();
    if (G$.render) G$.render();
    bus.emit('rested', { min, who: lines.length });
  });
}

// время идет: события «+N мин» со стола, привал, календарь; уводим в один запрос после короткой паузы (несколько щелчков подряд складываются)
bus.on('timePass', e => {
  if (!e || !Number(e.min)) return;
  if (G$.Qol && G$.Qol.get && G$.Qol.get('restAsk') === false) return;
  if (e.src === 'travel' || e.src === 'combat') return;
  pend += Number(e.min);
  skipNames = [...new Set([...skipNames, ...(e.rested || [])])];
  clearTimeout(pendT);
  pendT = setTimeout(() => {
    const min = Math.round(pend),
      sk = skipNames;
    pend = 0;
    skipNames = [];
    if (min >= 10) ask(min, sk);
  }, 700);
});

const Rest = { plan, apply, ask, party, PLACES, hpMult };
reg({ Rest: () => Rest });
export { Rest };

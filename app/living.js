import { TS } from './table-state.js';
import { G$, bus, reg } from './reg.js';
import { HTM, esc, toast } from './util.js';
// GURPS и АвПП: стоимость жизни (Basic Set, с. 265, «Cost of Living»). Когда в календаре кампании начинается новый месяц, приложение предлагает
// списать расходы по Статусу каждого персонажа. Таблица — из книги: в месяц, в долларах (в АвПП — по курсу кампании rules.money.perDollar).
//   Статус  8: $600 000 000   7: $60 000 000   6: $6 000 000   5: $600 000   4: $60 000   3: $12 000   2: $3 000   1: $1 200   0: $600   −1: $300   −2: $100.
// Правила с. 265: платится в начале каждого месяца (ГМ вправе менять схему); можно платить за уровень Статуса выше или ниже своего (не выше 8 и не ниже −2),
// но это влияет на реакцию NPC; Статус от Ранга не оплачивается (платится за Статус без бонуса от Ранга); вне дома — 20% ежемесячной суммы в день.
// Сумму можно поправить вручную; отказ ничего не списывает.
// VTT Workshop © Sardor Isakhodjaev

const TABLE = { 8: 600000000, 7: 60000000, 6: 6000000, 5: 600000, 4: 60000, 3: 12000, 2: 3000, 1: 1200, 0: 600, '-1': 300, '-2': 100 };
const cost = st => TABLE[String(Math.max(-2, Math.min(8, Math.round(Number(st) || 0))))];
// Статус персонажа: уровни черты Status (без Ранга: Rank в Basic Set даёт Статус бесплатно)
const statusOf = D => {
  let n = 0,
    any = false;
  for (const t of D.traits || []) {
    if (t.disabled) continue;
    const s = `${t.en || ''} ${t.name || ''}`;
    if (/^\s*status\b|(^|\s)статус\b/i.test(s) && !/rank|ранг/i.test(s)) {
      n += Number(t.levels) || 0;
      any = true;
    }
  }
  return any ? n : 0;
};
const fmt = n => new Intl.NumberFormat('ru-RU').format(Math.round(n * 100) / 100);
const unit = S => (S && S.id === 'avpp' ? 'с' : '$');
const rate = S => (S && S.id === 'avpp' ? ((((S.lib || {}).setting || {}).rules || {}).money || {}).perDollar || 0.25 : 1);

function chars() {
  const out = [],
    seen = new Set();
  const add = ch => {
    if (!ch || !ch.data || seen.has(ch.id) || !['gurps4', 'avpp'].includes(ch.system)) return;
    seen.add(ch.id);
    out.push(ch);
  };
  if (TS.sc && TS.root && TS.root.isConnected) for (const t of TS.sc.tokens) add(t.charId && TS.chars && TS.chars[t.charId]);
  const st = G$.state;
  if (!out.length && st && st.char) add(st.char);
  return out;
}

async function ask(n) {
  const L = chars();
  if (!L.length || !G$.Shop) return;
  const box = G$.Rules && G$.Rules.modal && G$.Rules.modal('', 'wide living-box');
  if (!box) return;
  const state = L.map(ch => {
    const S = G$.Sys.now(ch.system),
      st = statusOf(ch.data);
    return { ch, S, st, lvl: st, on: true };
  });
  const draw = () => {
    box.innerHTML = HTM`<h2>Стоимость жизни за ${n} ${n === 1 ? 'месяц' : 'мес.'}</h2><p class="small muted">Начался новый месяц. Basic Set, с. 265: расходы платятся в начале месяца по Статусу; можно платить за уровень выше или ниже своего (от −2 до 8), но это влияет на реакцию NPC: жизнь ниже Статуса грозит слугами, уходящими без жалованья, угрозами хозяина жилья, недоеданием.</p>\
      ${state
        .map((r, i) => {
          const per = cost(r.lvl) * rate(r.S),
            total = per * n;
          return HTM`<div class="rest-ch"><label class="chk"><input type="checkbox" data-lv-on="${i}"${r.on ? ' checked' : ''}><span><b>${esc(r.ch.name || 'Персонаж')}</b> — Статус ${r.st}</span></label>\
            <label class="f sm">Платить за уровень<select data-lv-lvl="${i}">${[-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map(v => `<option value="${v}"${r.lvl === v ? ' selected' : ''}>${v}${v === r.st ? ' (свой)' : ''}</option>`).join('')}</select></label>\
            <small class="muted">${fmt(per)} ${unit(r.S)} в месяц × ${n} = <b>${fmt(total)} ${unit(r.S)}</b>; в кошельке: ${esc(G$.Shop.wallet(r.S, r.ch.data))}</small></div>`;
        })
        .join('')}\
      <div class="row gap"><button type="button" class="btn" data-lv-ok="1">Списать</button><button type="button" class="btn ghost" data-lv-cancel="1">Не сейчас</button></div>`;
  };
  draw();
  box.addEventListener('change', e => {
    const d = e.target.dataset;
    if (d.lvOn !== undefined) state[Number(d.lvOn)].on = e.target.checked;
    else if (d.lvLvl !== undefined) state[Number(d.lvLvl)].lvl = Number(e.target.value);
    else return;
    draw();
  });
  box.addEventListener('click', async e => {
    const m = box.closest('#mdl');
    if (e.target.closest('[data-lv-cancel]')) return m && m.remove();
    if (!e.target.closest('[data-lv-ok]')) return;
    const lines = [];
    for (const r of state) {
      if (!r.on) continue;
      const sum = Math.round(cost(r.lvl) * rate(r.S) * n * 100) / 100,
        res = G$.Shop.pay(r.S, r.ch.data, sum);
      lines.push(`${r.ch.name}: ${res.ok ? 'списано ' + res.text : 'не хватает денег — ' + (res.text || fmt(sum) + ' ' + unit(r.S))}`);
      if (res.ok) {
        const st = G$.state;
        if (st && st.char && st.char.id === r.ch.id && st.char !== r.ch) st.char.data = JSON.parse(JSON.stringify(r.ch.data));
        await api.charSave(r.ch);
      }
    }
    if (m) m.remove();
    if (G$.Chat && lines.length)
      G$.Chat.add({ kind: 'sys', who: 'Стоимость жизни', text: `Месяцев: ${n}. ${lines.join(' · ')}`, vis: 'open' });
    toast('Стоимость жизни: ' + lines.length + ' перс.');
    if (G$.render) G$.render();
  });
}

bus.on('monthPass', e => {
  if (!e || !(e.n > 0)) return;
  if (G$.Qol && G$.Qol.get && G$.Qol.get('restAsk') === false) return;
  ask(e.n);
});

const Living = { TABLE, cost, statusOf, ask };
reg({ Living: () => Living });
export { Living };

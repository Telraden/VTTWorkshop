import { G$, reg } from './reg.js';
import { HTM, esc, toast, uid } from './util.js';
import { M, bArmy, basics, money } from './mass-calc.js';
import { lootLine } from './mass-battle.js';
import { Party } from './party.js';
import { TS } from './table-state.js';
// Итог массового боя уходит в кампанию: «В хронику» (событие на таймлайне хроники выбранной кампании + запись в журнал кампании
// для итогов сессии) и «Трофеи в казну» (добыча победителя, долларами GURPS, идет в казну партии выбранной кампании).
// Добыча — по Mass Combat, с. 59: 1/5 цены создания проигравшего × его итоговый процент потерь (как в журнале боя).
// VTT Workshop © Sardor Isakhodjaev
const camps = () => (G$.Lore ? G$.Lore.books().filter(b => b.kind === 'campaign') : []);
function summary() {
  const B = M.db.battle,
    A = bArmy(B, 'a'),
    E = bArmy(B, 'b');
  if (!A || !E || !B.over) return null;
  const bs = basics(B),
    nm = { a: A.name, b: E.name },
    win = /Победа: (.+?) —/.exec(B.over),
    wk = win ? (win[1] === nm.a ? 'a' : 'b') : '',
    lk = wk === 'a' ? 'b' : 'a',
    part = k => (bs['s' + k].raise * (B.cas[k] || 0)) / 100 / 5,
    loot = wk ? Math.round(part(lk) * 100) / 100 : 0;
  return {
    title: `Битва: ${A.name} против ${E.name}`,
    text: `${B.over} Раундов: ${B.round || 0}. Потери: ${A.name} ${B.cas.a}%, ${E.name} ${B.cas.b}%. ${lootLine(B, bs, wk, nm)}`,
    loot,
    winner: wk ? nm[wk] : '',
  };
}
// выбор кампании, если их больше одной (по умолчанию — кампания стола)
async function pickCamp(what) {
  const L = camps();
  if (!L.length) return toast('Нет кампаний: создай книгу кампании в «Лоре»', 'bad') && '';
  const cur = (TS.store && TS.store.camp) || '';
  if (L.length === 1) return L[0].id;
  return new Promise(res => {
    const box = G$.Rules.modal(
      HTM`<h2>${esc(what)}</h2><label class="f">Кампания<select data-mcsel="1">${L.map(b => `<option value="${esc(b.id)}"${b.id === cur ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label><div class="row gap"><button type="button" class="btn" data-mcok="1">Готово</button></div>`
    );
    box.addEventListener('click', e => {
      if (!e.target.closest('[data-mcok]')) return;
      const v = box.querySelector('[data-mcsel]').value;
      box.closest('#mdl') && box.closest('#mdl').remove();
      res(v);
    });
  });
}
async function toChron() {
  const S = summary();
  if (!S) return toast('Бой еще не закончен', 'bad');
  if (G$.Lore) await G$.Lore.ensure();
  const id = await pickCamp('Событие в хронику');
  if (!id) return;
  const B = G$.Lore.book(id);
  B.chron = B.chron || {};
  B.chron.events = B.chron.events || [];
  B.chron.events.push({ id: uid(), date: '', title: S.title, text: S.text, refs: [], gm: false, order: (B.chron.events.length + 1) * 10 });
  G$.Lore.save();
  await G$.Lore.flush();
  if (G$.CampLog) G$.CampLog.add('mass', `${S.title}. ${S.text}`, { loot: S.loot });
  toast(`Событие записано в хронику «${B.name}»`);
}
async function lootToCash() {
  const S = summary();
  if (!S) return toast('Бой еще не закончен', 'bad');
  if (!S.loot) return toast('Добычи нет: победитель не определен или потерь у проигравшего нет', 'bad');
  const id = await pickCamp('Трофеи в казну');
  if (!id) return;
  await Party.load();
  const P = Party.of(id),
    c = (P.cash = P.cash && typeof P.cash === 'object' ? P.cash : { amount: 0, unit: '' });
  if (c.unit && c.unit !== '$')
    return toast(`Казна ведется в ${c.unit}, добыча в долларах GURPS: переведи вручную ($${money(S.loot)})`, 'bad');
  c.unit = '$';
  c.amount = Math.round(((Number(c.amount) || 0) + S.loot) * 100) / 100;
  await Party.save();
  if (G$.CampLog)
    G$.CampLog.add('money', `Трофеи боя «${S.title}»: $${S.loot} в казну (всего $${c.amount})`, { amount: S.loot, unit: '$' });
  toast(`В казну: $${money(S.loot)}`);
}
export const MassCamp = { summary, toChron, lootToCash };
reg({ MassCamp: () => MassCamp });

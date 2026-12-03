import { G$, bus, reg } from './reg.js';
import { TS } from './table-state.js';
import { HTM, esc, toast } from './util.js';
import { Party } from './party.js';
import { bagOf, qtyOf } from './inv-move.js';
// Путешествие партии: припасы и случайные встречи. Настройки лежат в записи партии (`supply`, `enc`), включает и меняет ведущий.
// Припасы: на привале («Привал до утра», событие timePass с src 'camp') и при пропуске целых суток каждый персонаж партии на сцене
// съедает рационы: сначала из своей сумки, потом из общего инвентаря. Не хватило — последствия по системе.
// GURPS и АвПП: Basic Set, с. 426 («Starvation and Dehydration»): человеку нужно три приема пищи в день; за каждый пропущенный
// прием потеря 1 ЕУ; «Дорожный паек» (Traveler's Rations, с. 288) — один прием пищи. Вода: 2 кварты в день (3 в жару, 5 в пустыне),
// меньше нужного — потеря 1 ЕУ каждые 8 часов; воду приложение не списывает, только напоминает.
// D&D 5.5e и PF2e: сколько рационов в день — задает ведущий (в данных проекта только предметы «Rations»; правило недоедания SRD
// читается по Rules Glossary), при нехватке приложение пишет предупреждение и не меняет лист.
// Встречи: раз в N часов пути (N — ведущий) бросок по выбранной таблице («Встречи» из заготовок «Таблиц»); результат идет в чат,
// если выпало что-то кроме «ничего» — токен партии останавливается. Шанс встречи задается самой таблицей (строки «Ничего не происходит»).
// VTT Workshop © Sardor Isakhodjaev
const RATION = /ration|рацион|паек|пайк|провиант|провизи|сухпа|^еда$|^food/i,
  NOT_RATION = /tonic|тоник/i;
const isRation = it => RATION.test(String(it.name || '')) && !NOT_RATION.test(String(it.name || ''));
const camp = () => TS.store.camp || '';
const cfg = P => {
  const s = (P.supply = P.supply && typeof P.supply === 'object' ? P.supply : {}),
    e = (P.enc = P.enc && typeof P.enc === 'object' ? P.enc : {});
  s.on = !!s.on;
  e.on = !!e.on;
  e.every = Math.max(0.5, Number(e.every) || 4);
  e.table = e.table || 'Встречи';
  return { s, e };
};
const gurpsLike = ch => ['gurps4', 'avpp'].includes(ch.system);
const perDayOf = (s, ch) => (s.perDay != null && s.perDay !== '' ? Math.max(0, Number(s.perDay) || 0) : gurpsLike(ch) ? 3 : 1);
// съесть need рационов: из сумки, потом из общего инвентаря; возвращает сколько не хватило
function eat(ch, need, P) {
  let left = need;
  const take = (L, get) => {
    for (let i = L.length - 1; i >= 0 && left > 0; i--) {
      const it = get(L[i]);
      if (!it || !isRation(it)) continue;
      const n = Math.min(left, qtyOf(it));
      left -= n;
      if (n >= qtyOf(it)) L.splice(i, 1);
      else it.qty = qtyOf(it) - n;
    }
  };
  take(bagOf(ch), x => x);
  take(P.stash, e => e.it);
  return left;
}
async function eatDays(days) {
  const P = Party.of(camp()),
    { s } = cfg(P);
  if (!s.on || days < 1) return;
  const M = P.members.length ? P.members : [...new Set(TS.sc.tokens.filter(t => t.party !== true && t.charId).map(t => t.charId))],
    chars = M.map(id => TS.chars[id]).filter(Boolean);
  if (!chars.length) return;
  const lines = [];
  for (const ch of chars) {
    const need = perDayOf(s, ch) * days,
      miss = eat(ch, need, P);
    if (!need) continue;
    if (!miss) lines.push(`${ch.name}: рационов ${need}`);
    else if (gurpsLike(ch)) {
      ch.data.fpLost = (Number(ch.data.fpLost) || 0) + miss;
      lines.push(`${ch.name}: не хватило ${miss} из ${need} приемов пищи — потеря ${miss} ЕУ (Basic Set, с. 426)`);
    } else lines.push(`${ch.name}: не хватило ${miss} из ${need} рационов — проверь недоедание по правилам системы (Rules Glossary)`);
    await api.charSave(ch);
  }
  await Party.save();
  const water = chars.some(gurpsLike)
    ? ' Вода: 2 кварты в день на человека (3 в жару, 5 в пустыне), меньше — потеря 1 ЕУ каждые 8 часов (с. 426).'
    : '';
  const text = `Припасы за ${days} ${days === 1 ? 'день' : 'дн.'}: ` + lines.join('; ') + '.' + water;
  if (G$.Chat) G$.Chat.add({ kind: 'sys', who: 'Припасы', text, vis: 'open' });
  toast(lines.some(l => /не хватило/.test(l)) ? 'Припасов не хватило: подробности в чате' : 'Рационы списаны');
  if (G$.Table && G$.Table.kit && G$.Table.kit.panel) G$.Table.kit.panel();
}
// сутки прошли: привал до утра — одни сутки; пропуск времени ≥ 24 ч — целые сутки
bus.on('timePass', e => {
  if (!e || !TS.sc || TS.player) return;
  const min = Number(e.min) || 0,
    days = e.src === 'camp' ? 1 : Math.floor(min / 1440);
  if (days >= 1) eatDays(days).catch(err => console.error(err));
});
// шаг пути: накопить часы, на границе проверки — бросок по таблице встреч; вернуть причину остановки или ''
async function rollEnc(t) {
  const P = Party.of(camp()),
    { e } = cfg(P),
    out = G$.RTables ? await G$.RTables.roll(e.table) : null;
  if (!out) {
    toast(`Таблицы «${e.table}» нет: создай ее в «Таблицах» (заготовка «Встречи») или смени таблицу в настройках партии`, 'bad');
    return '';
  }
  const text = out.join('; ');
  return /^\s*(ничего|ничего не происходит|тихо|nothing)/i.test(text) ? '' : `Встреча: ${text}`;
}
let busy = false;
function step(t, hrs, stopFn) {
  const P = Party.of(camp()),
    { e } = cfg(P);
  if (!e.on) return '';
  const v = t.tv;
  v.encH = (Number(v.encH) || 0) + hrs;
  if (v.encH + 1e-9 < e.every || busy) return '';
  v.encH -= e.every;
  busy = true;
  rollEnc(t)
    .then(why => {
      if (why) {
        if (stopFn) stopFn(why);
        else toast(why);
      }
    })
    .finally(() => (busy = false));
  return '';
}
// настройки в панели партии
function html() {
  const P = Party.of(camp()),
    { s, e } = cfg(P),
    tbs = (G$.RTables && G$.RTables.data && G$.RTables.data.tables) || [];
  return HTM`<h4>Припасы и встречи в пути</h4>
    <label class="chk small" title="На привале и при пропуске суток каждый персонаж партии съедает рационы из сумки, потом из общего инвентаря"><input type="checkbox" data-tsup="on"${s.on ? ' checked' : ''}><span>Списывать рационы на привале</span></label>
    <label class="f small" title="Пусто — по системе: GURPS и АвПП три приема пищи (с. 426), D&D и PF2e один рацион">Рационов на персонажа в сутки<input type="number" min="0" step="1" data-tsup="perDay" value="${s.perDay ?? ''}" placeholder="по системе"></label>
    <label class="chk small" title="Раз в N часов пути бросок по таблице; шанс задает сама таблица"><input type="checkbox" data-tsup="encOn"${e.on ? ' checked' : ''}><span>Случайные встречи в пути</span></label>
    <div class="grid2 small"><label class="f">Проверка раз в, часов<input type="number" min="0.5" step="0.5" data-tsup="every" value="${e.every}"></label>
    <label class="f">Таблица<select data-tsup="table">${(tbs.some(x => x.name === e.table) ? [] : [{ name: e.table }])
      .concat(tbs)
      .map(x => `<option${x.name === e.table ? ' selected' : ''}>${esc(x.name)}</option>`)
      .join('')}</select></label></div>`;
}
function setting(t) {
  const P = Party.of(camp()),
    { s, e } = cfg(P),
    k = t.dataset.tsup;
  if (k === 'on') s.on = t.checked;
  else if (k === 'perDay') s.perDay = t.value === '' ? '' : Math.max(0, Number(t.value) || 0);
  else if (k === 'encOn') e.on = t.checked;
  else if (k === 'every') e.every = Math.max(0.5, Number(t.value) || 4);
  else if (k === 'table') e.table = t.value;
  Party.save();
}
const TravelSupply = { step, html, setting, eatDays, isRation };
reg({ TravelSupply: () => TravelSupply });
export { TravelSupply };

import { G$, reg } from './reg.js';
// Командир и герои армии из персонажей кампании (GURPS и АвПП): уровни навыков Стратегия и Лидерство берутся из листа через
// движок GURPS (навык в листе, иначе значение по умолчанию из библиотеки навыков), Тактика — для командиров малых войск (с. 54).
// Армия хранит: cmd — id командира, heroes — id героев (они бросают «превратности войны», с. 56–57), cmdInfo — строка для показа.
// VTT Workshop © Sardor Isakhodjaev
const RE = { strategy: /^(strategy|стратегия)/i, leadership: /^(leadership|лидерство)/i, tactics: /^(tactics|тактика)/i };
let CHARS = [];
// список персонажей кампании, годных в командиры (GURPS4 и АвПП)
async function loadChars() {
  try {
    CHARS = (await api.charList())
      .filter(c => c.system === 'gurps4' || c.system === 'avpp')
      .map(c => ({ id: c.id, name: c.name || 'Без имени', system: c.system }));
  } catch (e) {
    CHARS = [];
  }
  return CHARS;
}
// уровень навыка по названию: лучший из навыков листа (разные специализации), иначе по умолчанию из библиотеки
async function skillOf(ch, key) {
  const G = G$.GURPS4,
    S = await G$.Sys.get(ch.system),
    d = ch.data,
    K = G.calc(d),
    re = RE[key];
  let best = null;
  for (const s of d.skills || []) {
    if (!re.test(String(s.en || s.name || '')) && !re.test(String(s.name || ''))) continue;
    const r = G.skillLevel(d, s, K);
    if (r && r.lvl != null && (best == null || r.lvl > best.lvl)) best = { lvl: r.lvl, own: true, name: s.name };
  }
  if (best) return best;
  const lib = ((S.lib || {}).skills || []).find(s => !s.tech && re.test(String(s.name || '')));
  if (lib) {
    const r = G.skillLevel(d, { ...lib, points: 0 }, K);
    if (r && r.lvl != null) return { lvl: r.lvl, own: false, name: lib.name };
  }
  return null;
}
// сводка командира
async function stats(id) {
  const ch = await api.charLoad(id);
  if (!ch || (ch.system !== 'gurps4' && ch.system !== 'avpp')) return null;
  const [st, ld, tc] = await Promise.all([skillOf(ch, 'strategy'), skillOf(ch, 'leadership'), skillOf(ch, 'tactics')]);
  return { name: ch.name || 'Без имени', st, ld, tc };
}
const fmt = x => (x ? `${x.lvl}${x.own ? '' : ' (по умолчанию)'}` : 'нет');
const info = s => `${s.name}: Стратегия ${fmt(s.st)}, Лидерство ${fmt(s.ld)}${s.tc ? ', Тактика ' + fmt(s.tc) : ''}`;
// назначить командира: уровни навыков идут в поля армии (Стратегия, Лидерство), остальное — строкой
async function setCmd(A, id) {
  if (!id) {
    delete A.cmd;
    delete A.cmdInfo;
    delete A.cmdName;
    return;
  }
  const s = await stats(id);
  if (!s) return;
  A.cmd = id;
  A.cmdName = s.name;
  A.cmdInfo = info(s);
  if (s.st) A.skill = s.st.lvl;
  if (s.ld) A.lead = s.ld.lvl;
}
async function nameOf(id) {
  const c = CHARS.find(x => x.id === id);
  if (c) return c.name;
  const ch = await api.charLoad(id).catch(() => null);
  return (ch && ch.name) || 'Персонаж';
}
// разметка выбора для строки армии
function html(A, esc) {
  const opt = (sel, skip = []) =>
    CHARS.filter(c => !skip.includes(c.id))
      .map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.name)}</option>`)
      .join('');
  const heroes = A.heroes || [];
  return `<div class="row gap wrap ms-cmd"><label class="f" title="Уровни Стратегии и Лидерства берутся из листа (GURPS и АвПП); навыков в листе нет — значение по умолчанию">Командир из кампании<select data-macmd="${esc(A.id)}"><option value="">— вписать числами —</option>${opt(A.cmd)}</select></label>${
    A.cmdInfo ? `<small class="muted">${esc(A.cmdInfo)}</small>` : ''
  }<label class="f" title="Герои бросают «превратности войны» вместе с командиром (с. 56–57)">Герои<select data-mahero="${esc(A.id)}"><option value="">+ герой…</option>${opt('', heroes.concat(A.cmd ? [A.cmd] : []))}</select></label>${heroes
    .map(
      h =>
        `<span class="chip">${esc((CHARS.find(c => c.id === h) || {}).name || 'Герой')}<button type="button" class="x" data-maherodel="${esc(A.id)}|${esc(h)}" title="Убрать героя">×</button></span>`
    )
    .join('')}</div>`;
}
// герой: добавить или убрать (имена хранятся в армии, чтобы журнал боя не ждал загрузки персонажей)
async function addHero(A, id) {
  if (!id) return;
  A.heroes = A.heroes || [];
  if (A.heroes.includes(id)) return;
  A.heroes.push(id);
  (A.heroNames = A.heroNames || {})[id] = await nameOf(id);
}
function delHero(A, id) {
  A.heroes = (A.heroes || []).filter(x => x !== id);
  if (A.heroNames) delete A.heroNames[id];
}
// для строки «превратности войны»: «командира (Имя) и героев (Имя, Имя)»
const who = A =>
  `командира${A.cmdName ? ' (' + A.cmdName + ')' : ''}${(A.heroes || []).length ? ' и героев (' + A.heroes.map(h => (A.heroNames || {})[h] || 'герой').join(', ') + ')' : ' и каждого героя'}`;
const MassCmd = { loadChars, setCmd, html, addHero, delHero, who, stats };
export { MassCmd };
reg({ MassCmd: () => MassCmd });

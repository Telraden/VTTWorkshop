import { G$, bus, reg } from './reg.js';
import { CharKind } from './data-io.js';
// Что ведущий бросает у себя, до игроков само не доходит (замечание автора 27.12.2026: «игроки видели каких тварей
// и тд я роллил»). Бросок или запись о том, кого игроки не видят, идет в чат «Только ведущему» с кнопкой «Открыть всем»;
// игрокам не уходит ничего, даже «??? скрыто». Кого не видят: токен скрыт или на слое ведущего, а без токена на сцене —
// НИП без доступа игроков (только пока идет сетевая игра: без нее скрывать не от кого).
// VTT Workshop © Sardor Isakhodjaev
let npc = new Set(), // имена и номера НИП без доступа игроков
  pcs = new Set(),
  host = false;
const now = () => (G$.Table && G$.Table.now ? G$.Table.now() : null);
const has = () => typeof window !== 'undefined' && window.api && window.api.onNet;
async function refresh() {
  if (!host) return;
  const L = (await api.charList().catch(() => null)) || [],
    a = new Set(),
    b = new Set();
  for (const c of L) {
    const S = CharKind.of(c) === 'pc' ? b : a;
    S.add(c.id);
    if (c.name) S.add(c.name);
  }
  ((npc = a), (pcs = b));
}
// имена, под которыми в записи может стоять бросающий: «Орк», «Ход: Орк», «Орк: инициатива», «Орк → Герой: меч»
const namesOf = (who, title) => {
  const w = String(who || ''),
    t = String(title || '');
  return [w, w.replace(/^[^:]+:\s*/, ''), ...(w ? [] : [t.split(':')[0], t.split(' →')[0]])].map(x => x.trim()).filter(Boolean);
};
// скрыт ли от игроков тот, о ком запись: o — { who, title, cid, atk }
function is(o) {
  const N = now();
  if (!o || /[?&]player=/.test(location.search) || (N && N.ts && (N.ts.netp || N.ts.player))) return false;
  const names = namesOf(o.who, o.title),
    T = ((N && N.sc && N.sc.tokens) || []).filter(
      t => t && ((o.atk && t.id === o.atk) || (o.cid && t.charId === o.cid) || names.includes(t.name))
    );
  if (T.length) return T.every(t => t.hidden || t.gm || t.layer === 'gm');
  if (!host) return false;
  const K = [o.cid, ...names].filter(Boolean);
  return K.some(k => npc.has(k)) && !K.some(k => pcs.has(k));
}
// бросок: видимость до броска — от нее зависят и звук, и кубы у игроков
const spec = s => (is(s) && (s.vis || (G$.Dice && G$.Dice.vis) || 'open') === 'open' ? { ...s, vis: 'gm' } : s);
// запись чата (своя, не из сети): q — игрокам не посылать и заглушку
function mark(m) {
  if (!m || m.net || m.reveal || !['roll', 'sys'].includes(m.kind) || !is(m)) return m;
  return { ...m, vis: !m.vis || m.vis === 'open' ? 'gm' : m.vis, q: 1 };
}
// скрытые имена НИП (отметка «Имя скрыто» на столе): в записи, уходящей игрокам, настоящее имя заменяется подставным
function anonize(x) {
  const N = now(),
    L = ((N && N.sc && N.sc.tokens) || []).filter(t => t.anon && t.name && t.name.length > 1);
  if (!L.length) return x;
  const y = { ...x };
  for (const k of ['who', 'title', 'text', 'detail', 'verdict'])
    if (typeof y[k] === 'string') for (const t of L) y[k] = y[k].split(t.name).join(t.anonName || 'Неизвестный');
  return y;
}
if (has()) {
  // идет ли игра, видно по состоянию связи: спрашивается заново, когда кто-то вошел, взял или принес персонажа
  const ask = async () => {
    const s = window.api.netStatus ? await Promise.resolve(window.api.netStatus()).catch(() => null) : null;
    host = !!(s && s.host && s.host.on);
    await refresh();
  };
  window.api.onNet(e => e && ['host', 'players', 'join', 'pick', 'roster', 'char'].includes(e.type) && void ask());
  void ask();
}
bus.on('char', () => void refresh());
bus.on('rollVis', p => void (p.spec && (p.spec = spec(p.spec))));
const RollSecret = { is, mark, anonize };
reg({ RollSecret: () => RollSecret });
export { RollSecret };

// Вид кубов (решение автора 26.12.2026 по Polyhedron): цвет, материал, цвет цифр и шрифт — общие у пользователя (Qol d3color,
// d3mat, d3ink, d3font) или свои у персонажа (c.dice, те же ключи без d3). Бросок урона стихией красит кубы сам (Qol d3dmg).
// Вид уходит с броском строкой dl «цвет|материал|цифры|шрифт»: другие видят кубы бросавшего (Qol d3their — выключить у себя).
// Окно «Вид кубов» — dice-win.js (ленивый), рисунок — dice3d*.js. VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';

const MATS = {
  plastic: ['Пластик', 'Гладкий блеск'],
  metal: ['Металл', 'Яркие блики, переливы цвета'],
  glass: ['Стекло', 'Полупрозрачные'],
  gem: ['Самоцвет', 'Граненые, с огнем внутри'],
  stone: ['Камень', 'Матовые, с крапинами'],
  marble: ['Мрамор', 'Прожилки по камню'],
  wood: ['Дерево', 'Волокна и годовые кольца'],
  glow: ['Светящиеся', 'Горят изнутри'],
  stars: ['Звездное небо', 'Туманность и звезды'],
};
const FONTS = { sans: 'Простой', serif: 'Книжный' };
const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) => (HEX.test(v || '') ? v : d);
const norm = l => ({
  color: hex(l && l.color, '#1f6fb2'),
  mat: l && Object.hasOwn(MATS, l.mat) ? l.mat : 'plastic',
  ink: hex(l && l.ink, ''),
  font: l && Object.hasOwn(FONTS, l.font) ? l.font : 'sans',
});
const Q = k => (G$.Qol && G$.Qol.get ? G$.Qol.get(k) : undefined);
const base = () => norm({ color: Q('d3color'), mat: Q('d3mat'), ink: Q('d3ink'), font: Q('d3font') });
const pack = l => [l.color, l.mat, l.ink, l.font].join('|');
// строка из чата или от другого игрока: чужому виду верить только после проверки
const unpack = s => {
  const [color, mat, ink, font] = String(s || '').slice(0, 60).split('|'); // prettier-ignore
  return HEX.test(color) ? norm({ color, mat, ink, font }) : null;
};
// стихия урона → цвет и материал; обычный урон оружия кубов не меняет
const EL = [
  [/\bburn\b|\bfire\b|огонь|огнем|огнен/i, '#c8421a', 'glow'],
  [/\bcor\b|\bacid\b|кислот/i, '#6f9a1f', 'glass'],
  [/\btox\b|\bpoison\b|(^|[^а-я])яд/i, '#3f7a3a', 'marble'],
  [/\bcold\b|\bfrost\b|холод/i, '#9fd4ee', 'glass'],
  [/\blightning\b|\belectric|электрич|молни/i, '#3f6df0', 'glow'],
  [/\bthunder\b|\bsonic\b|звук/i, '#5a6f8c', 'metal'],
  [/\bnecrotic\b|\bvoid\b|\bnegative\b|некрот/i, '#3a2a4a', 'marble'],
  [/\bradiant\b|\bvitality\b|\bpositive\b|излуч/i, '#f0d98a', 'glow'],
  [/\bforce\b|силов/i, '#6a5be0', 'stars'],
  [/\bpsychic\b|\bmental\b|психич/i, '#c05aa8', 'gem'],
];
function byDamage(spec, d) {
  if (!spec || (spec.kind || 'expr') !== 'expr') return null;
  const text = [spec.title, spec.detail, d && d.detail].join(' '),
    h = (spec.hurt && spec.hurt.type) || '';
  if (!h && !/урон|damage/i.test(text) && !(spec.tags || []).includes('dmg')) return null;
  const e = EL.find(([re]) => re.test(h + ' ' + text));
  return e ? { ...base(), color: e[1], mat: e[2], ink: '' } : null;
}
// чей бросок: по номеру персонажа, по имени, иначе — открытый лист
function charOf(spec, who) {
  const st = G$.state || {},
    D = G$.Table && G$.Table.now ? G$.Table.now() : null,
    L = D && D.chars ? D.chars : {},
    o = st.char;
  if (spec && spec.cid) return o && o.id === spec.cid ? o : L[spec.cid] || null;
  if (who) return o && o.name === who ? o : Object.values(L).find(c => c && c.name === who) || null;
  return st.view === 'char' ? o : null;
}
const own = c => (c && c.dice && c.dice.on ? norm(c.dice) : null);
function lookFor(spec, d = {}) {
  return (Q('d3dmg') !== false && byDamage(spec, d)) || own(charOf(spec, d.who)) || base();
}
// до остальных слушателей броска (чат, окно игроков, кубы): вид уходит вместе с броском
document.addEventListener(
  'vtt-roll',
  e => {
    const d = e.detail;
    if (!d || d.dl) return;
    // бросок из окна броска; у остальных (атака со стола) заявки нет — вид по имени бросавшего
    const cur = G$.Dice && G$.Dice.cur,
      spec = cur && cur.res && cur.res.parts === d.parts ? cur.spec : null;
    d.dl = pack(lookFor(spec, d));
  },
  true
);
const DiceLook = { MATS, FONTS, norm, base, pack, unpack, lookFor, own };
reg({ DiceLook: () => DiceLook });
export { DiceLook, MATS, FONTS, norm, base, pack, unpack };

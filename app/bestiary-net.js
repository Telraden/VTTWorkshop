import { Secrets } from './lore-secrets.js';
// Бестиарий: общие правила записей и копия для игроков (без окна — его подключают и net-lore.js, и bestiary.js).
// Запись бестиария — обычная страница лора (книга кампании или ее мира) с полем bst:
//   { kind: 'beast' | 'npc', grp: 'Нежить', vuln: [{ t: 'Серебро', item: { name, sys } }],
//     src: { k: 'mook', id } | { k: 'char', id } | { k: 'tok', tok }, pub: true, show: { name, img, desc, vuln } }
// Без поля bst в бестиарий попадают страницы разделов «Существа» и «Персонажи» и страницы типа «Персона».
// Группы кампании (переименование, «показывать игрокам») — в книге кампании: B.bstG = { [группа]: { pub } }.
// Игрокам уходит только запись с pub, из группы, открытой игрокам, и только отмеченные части (белый список полей);
// закрытые секреты описания не уходят никогда (Secrets.expand 'players').
// VTT Workshop © Sardor Isakhodjaev

const BEAST_CAT = 'Существа',
  NPC_CAT = 'Персонажи',
  PLAYER_GRP = 'Записи игроков',
  OTHER = 'Прочие',
  NPC_GRP = 'НПС';
// группы по умолчанию: типы существ D&D и PF2e, для GURPS и АвПП — по тегам и названию
const AUTO = [
  ['Нежить', /нежит|undead|скелет|зомби|вампир|призрак|(^|[^а-я])лич([^а-я]|$)|мертвец|упыр|(^|[^а-я])гул([^а-я]|$)/i],
  ['Драконы', /дракон|dragon|виверн|wyvern/i],
  ['Демоны и исчадия', /демон|исчади|fiend|demon|devil|дьявол|(^|[^а-я])бес([^а-я]|$)/i],
  ['Элементали', /элементал|elemental/i],
  ['Конструкты', /конструкт|construct|голем|golem/i],
  ['Феи', /(^|[^а-я])фе[яи]([^а-я]|$)|\bfey\b|фейри/i],
  ['Великаны', /великан|giant|(^|[^а-я])огр|ogre|тролл|troll/i],
  ['Аберрации', /аберрац|aberration/i],
  ['Слизи', /слиз|\booze\b/i],
  ['Растения', /растени|\bplant\b|леший/i],
  ['Небожители', /небожител|celestial|ангел/i],
  ['Звери', /зверь|звери|beast|animal|животн|волк|медвед|кабан|паук|крыс|змея|змей/i],
  ['Чудовища', /чудовищ|monstros|monster|химер|мантикор/i],
  ['Гуманоиды', /гуманоид|humanoid|разбойник|бандит|культист|гоблин|goblin|орк|\borc\b|кобольд/i],
];
const isNote = p => !!(p.own && typeof p.own === 'object');
// страница — запись бестиария? Записки партии — только записи игроков (nk 'bst')
const isEntry = p => !!p && (isNote(p) ? p.nk === 'bst' : !!p.bst || p.cat === BEAST_CAT || p.cat === NPC_CAT || p.ptype === 'person');
const kindOf = p => (p.bst && p.bst.kind) || (p.cat === NPC_CAT || p.ptype === 'person' ? 'npc' : 'beast');
const plain = html =>
  String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
// группа по умолчанию: по меткам, тегам заготовки, названию и началу текста
function autoGrp(p) {
  if (isNote(p)) return PLAYER_GRP;
  if (kindOf(p) === 'npc') return NPC_GRP;
  const src = p.bst && p.bst.src,
    tt = src && src.tok && Array.isArray(src.tok.tags) ? src.tok.tags : [];
  const s = [...(p.tags || []), ...tt, p.title || '', plain(p.html).slice(0, 240)].join(' ');
  for (const [n, re] of AUTO) if (re.test(s)) return n;
  return OTHER;
}
const grpOf = p => (p.bst && p.bst.grp) || autoGrp(p);
const SHOW = ['name', 'img', 'desc', 'vuln'];
const showOf = p => {
  const s = (p.bst && p.bst.show) || {};
  return Object.fromEntries(SHOW.map(k => [k, s[k] !== false]));
};
const grpPub = (B, g) => !(B && B.bstG && B.bstG[g] && B.bstG[g].pub === false);
const vulnList = v =>
  (Array.isArray(v) ? v : [])
    .filter(x => x && typeof x.t === 'string' && x.t.trim())
    .slice(0, 40)
    .map(x => {
      const o = { t: x.t.trim().slice(0, 80) };
      if (x.item && typeof x.item.name === 'string')
        o.item = { name: x.item.name.slice(0, 120), sys: String(x.item.sys || '').slice(0, 20) };
      return o;
    });
// ссылки [[…]] в копии игрока — простым текстом: иначе выдали бы названия скрытых страниц
const noLinks = html => String(html || '').replace(/\[\[([^\]|]{1,80})(?:\|([^\]]{1,80}))?\]\]/g, (m, t, x) => x || t);
// записи бестиария для игроков: B — книга кампании, S — ее мир (может не быть)
function bstPlayers(B, S) {
  const out = [];
  for (const bk of [B, S].filter(Boolean))
    for (const p of bk.pages || []) {
      if (isNote(p) || !isEntry(p) || !p.bst || !p.bst.pub) continue;
      const g = grpOf(p);
      if (!grpPub(B, g)) continue;
      const sh = showOf(p),
        k = kindOf(p);
      const e = { id: p.id, kind: k, grp: g, title: sh.name ? String(p.title || '') : k === 'npc' ? 'Незнакомец' : 'Неизвестное существо' };
      if (sh.img && p.img) e.img = p.img;
      if (sh.desc) e.html = noLinks(Secrets.expand(p, 'players'));
      if (sh.vuln) e.vuln = vulnList(p.bst.vuln);
      if (p.updated) e.updated = p.updated;
      out.push(e);
    }
  return out;
}

const Bst = {
  BEAST_CAT,
  NPC_CAT,
  PLAYER_GRP,
  OTHER,
  NPC_GRP,
  AUTO,
  SHOW,
  isNote,
  isEntry,
  kindOf,
  autoGrp,
  grpOf,
  showOf,
  grpPub,
  vulnList,
  noLinks,
  plain,
};
export { Bst, bstPlayers };

import { G$ } from './reg.js';
import { Parts, normQ, smartHit, rollAny, toast } from './util.js';
import { Net } from './data-io.js';
import { Sys } from './systems.js';
import { Rules } from './rules.js';
import { Conds } from './conds.js';
import { ChatFind } from './chat-find.js';
// Поиск палитры Ctrl+K (решение автора 26.12.2026): откуда берутся находки и что видит игрок.
// Источники: персонажи, вещи и навыки выбранного персонажа, сцены, лор, хроника, справочник системы, музыка;
// строка с кубами — бросок, строка со счетом — ответ.
// Правило автора: «надо права игроков учитывать и что они найти не смогут». Игрок, подключенный к ведущему, находит лор
// и хронику только из копии, которую отдал ведущий (net-lore.js), навыки и вещи — только своего персонажа; сцен, музыки и
// экрана ведущего в его поиске нет: одно название сцены или дорожки уже подсказка. Проверка игрока — здесь, до сбора.
// VTT Workshop © Sardor Isakhodjaev
const GROUPS = [
  ['act', 'Действия'],
  ['char', 'Персонажи'],
  ['mine', 'Навыки и вещи'],
  ['scene', 'Сцены'],
  ['lore', 'Лор'],
  ['chron', 'Хроника'],
  ['ref', 'Справочник'],
  ['mus', 'Музыка'],
  ['chat', 'Чат'],
];
// общие действия, которых у игрока нет
const GM_ACTS = ['gmscreen'];
const table = () => (G$.Table && G$.Table.now ? G$.Table.now().ts : null);
async function isPlayer() {
  const t = table();
  if (t && (t.netp || t.player)) return true;
  const st = Net.has('status') ? await Net.send('status').catch(() => null) : null;
  return !!(st && st.client && st.client.on && !(st.host && st.host.on));
}

// ---------- персонажи, лор, хроника ----------
async function chars() {
  return ((await api.charList().catch(() => [])) || []).map(c => ({
    g: 'char',
    name: c.name || 'Без имени',
    kind: 'Персонаж',
    sub: c.campaign || '',
    sys: c.system,
    go: () => G$.go('char', { charId: c.id, tab: 'sheet', char: null }),
    // персонажа можно перетащить из палитры прямо на стол (по мотивам quick-insert)
    drag: ['text/vtt-char', c.id],
  }));
}
async function lore(pl) {
  const L = G$.Lore,
    out = [];
  if (!L) return out;
  await L.ensure();
  for (const bb of L.books()) {
    const b = L.book(bb.id) || bb;
    if (pl && !b.net) continue;
    for (const p of b.pages || []) {
      if (pl && p.gm) continue;
      out.push({
        g: 'lore',
        name: p.title,
        kind: 'Лор',
        sub: b.name,
        words: pl ? '' : (p.aliases || []).join(' '),
        go: () =>
          G$.state && G$.state.view === 'table' && L.openWindow
            ? L.openWindow({ book: b.id, id: p.id })
            : G$.go('lore', { loreBook: b.id, lorePage: p.id }),
      });
    }
    const C = b.chron || {},
      add = (name, sec, cur, sub = '') =>
        name &&
        out.push({
          g: 'chron',
          name,
          kind: 'Хроника',
          sub: [sub, b.name].filter(Boolean).join(' · '),
          go: () => G$.go('chron', { chronBook: b.id, chronSec: sec, chronCur: cur }),
        });
    for (const s of C.sess || []) add(s.title || (s.n ? `Сессия ${s.n}` : ''), 'sess', s.id, s.n ? `сессия ${s.n}` : 'сессия');
    for (const e of C.events || []) if (!(pl && e.gm)) add(e.title, 'time', e.id, 'событие');
    for (const n of C.npcs || []) if (!(pl && n.gm)) add(n.name, 'cast', 'n:' + n.id, 'НИП');
    for (const c of C.crews || []) add(c.name, 'crews', 'g:' + c.id, 'команда');
  }
  return out;
}

// ---------- чат: своя лента; скрытый бросок другого находится только как «Скрытый бросок» (chat-find.js) ----------
async function chat() {
  if (!G$.Chat) return [];
  const L = (await G$.Chat.load()) || [];
  return L.slice(-300)
    .reverse()
    .filter(m => m && m.kind !== 'img')
    .map(m => {
      const t = ChatFind.textOf({ ...m, who: '' })
        .replace(/\s+/g, ' ')
        .trim();
      return {
        g: 'chat',
        name: t.length > 90 ? t.slice(0, 90) + '…' : t,
        kind: 'Чат',
        sub: m.who || '',
        words: t.slice(90),
        go: () => ChatFind.open(t.split(' ').slice(0, 4).join(' ')),
      };
    })
    .filter(x => x.name);
}

// ---------- сцены и музыка (только ведущему) ----------
async function scenes() {
  const t = table(),
    open = t && t.store && t.root && t.root.isConnected,
    st = open ? t.store : await Parts.load('table', 'scenes').catch(() => null),
    N = G$.Net && G$.Net.status && G$.Net.status(),
    host = !!(N && N.host && N.host.on),
    L = G$.Lore,
    camp = id => (id && L && (L.book(id) || {}).name) || '';
  return (
    ((st && st.scenes) || [])
      // пока идет сетевая игра, сцены другой кампании не предлагаются: переход увел бы стол игроков
      .filter(s => !host || (s.camp || '') === (N.host.campId || ''))
      .map(s => ({
        g: 'scene',
        name: s.name || 'Сцена',
        kind: 'Сцена',
        sub: camp(s.camp),
        go: async () => {
          const q = table();
          if (!q || !q.root || !q.root.isConnected || !q.store || (q.store.camp || '') !== (s.camp || ''))
            await G$.go('table', { tableCamp: s.camp || '' });
          for (let i = 0; i < 40 && !(table() && table().sc); i++) await new Promise(r => setTimeout(r, 100));
          const T = table(),
            x = T && T.store && T.store.scenes.find(k => k.id === s.id);
          if (!x) return toast('Сцена не найдена', 'bad');
          if (x !== T.sc) G$.Table.kit.snav.go(x);
        },
      }))
  );
}
async function music() {
  const S = G$.Sound;
  if (!S) return [];
  const d = await api.kvGet('sound', null).catch(() => null),
    nm = t => t.name || ((((d && d.files) || []).find(f => f.id === t.fid) || {}).name || '').replace(/\.[a-z0-9]+$/i, '');
  // звук ни разу не открывали — настройки еще не прочитаны
  const play = async (...a) => (S.files.length || (await S.load()), S.playList(...a));
  return ((d && d.lists) || []).flatMap(l => [
    { g: 'mus', name: l.name, kind: 'Плейлист', go: () => play(l.id) },
    ...(l.tracks || []).filter(nm).map(t => ({ g: 'mus', name: nm(t), kind: 'Музыка', sub: l.name, go: () => play(l.id, t.id) })),
  ]);
}

// ---------- навыки, заклинания и вещи выбранного персонажа ----------
// чей лист открыт, иначе чей токен выбран на столе; игроку — только свой
async function hero(pl) {
  const s = G$.state || {};
  if (s.view === 'char' && s.char) return s.char;
  const t = table();
  if (!t || !t.root || !t.root.isConnected) return null;
  let id = t.sel && t.sel.charId;
  if (pl && id !== t.netChar) id = t.netChar;
  return id ? (t.chars && t.chars[id]) || (await api.charLoad(id).catch(() => null)) : null;
}
const LISTS = [
  ['spells', 'spell', 'Заклинание'],
  ['equip', 'item', 'Вещь'],
  ['traits', 'trait', 'Черта'],
  ['techniques', 'technique', 'Техника'],
  ['feats', 'feature', 'Черта'],
  ['stunts', 'stunt', 'Трюк'],
];
function rollOf(S, c, x) {
  const base = { title: `${c.name}: ${x.name}`, who: c.name || '', cid: c.id };
  if (x.kind === 'gurps') return rollAny({ ...base, kind: 'gurps', target: x.v + Conds.gurps(c.data, 'skill', x.attr || '') });
  if (x.kind === 'd20') {
    const f = Sys.engineOf(c.system) === 'dnd2024' ? Conds.dnd(c.data, 'chk', '') : { mod: 0 };
    if (f.fail) return toast('Автоматический провал: ' + f.why.join(', '), 'bad');
    return rollAny({ ...base, kind: 'd20', mod: x.v + (f.mod || 0), ...(f.adv ? { adv: f.adv } : {}) });
  }
  return rollAny({ ...base, kind: x.kind, mod: x.v });
}
async function mine(pl) {
  const c = await hero(pl);
  if (!c || !c.data) return [];
  const S = await api.sysGet(c.system),
    E = Sys.eng(S),
    D = c.data;
  if (E && E.lib) await E.lib(S);
  const roll = [...Sys.checks(c)],
    G = Sys.engineOf(c.system) === 'gurps4' ? E : null;
  if (G) {
    const K = G.calc(D);
    for (const s of D.skills || []) {
      const r = G.skillLevel(D, s, K),
        en = G.sName(s);
      if (r.lvl != null)
        roll.push({ name: s.ru || G.ruName(S, 's', en) || en, en, kind: 'gurps', v: r.lvl, attr: String(r.attr || '').toLowerCase() });
    }
  }
  const out = roll.map(x => ({
    g: 'mine',
    name: x.name,
    kind: 'Бросок',
    sub: [c.name, x.kind === 'gurps' ? x.v : (x.v < 0 ? '−' : '+') + Math.abs(x.v)].join(' · '),
    words: x.en || '',
    go: () => rollOf(S, c, x),
  }));
  // у D&D и PF2e в листе бывают только номера записей: название — из книги
  const book = new Map();
  if (LISTS.some(([k]) => (D[k] || []).some && (D[k] || []).some(x => typeof x === 'string')))
    for (const e of Rules.elements(S)) if (e.raw && e.raw.id != null) book.set(String(e.raw.id), e.name);
  for (const [k, type, kind] of LISTS)
    for (const x of Array.isArray(D[k]) ? D[k] : []) {
      const en = typeof x === 'string' ? '' : String((x && x.name) || ''),
        name = typeof x === 'string' ? book.get(x) : (G && x && G.ruName(S, { spell: 's', item: 'e', trait: 't' }[type] || 's', x)) || en;
      if (name)
        out.push({
          g: 'mine',
          name,
          kind,
          sub: c.name,
          words: en !== name ? en : '',
          go: () => Rules.compendium(name, type, { sys: c.system }),
        });
    }
  return out;
}

// ---------- справочник системы: грузится при первом запросе от двух букв ----------
const REF = {};
async function ref(sys) {
  if (!sys) return [];
  return (REF[sys] =
    REF[sys] ||
    (async () => {
      const S = await api.sysGet(sys),
        E = Sys.eng(S);
      await Rules.load();
      if (E && E.lib) await E.lib(S);
      // страницы лора и НИП в справочнике тоже есть, но у них свой источник — с правами игрока
      return Rules.elements(S)
        .filter(e => e.type !== 'lore')
        .map(e => refItem({ name: e.name, alt: e.alt || '', type: e.type, sys }));
    })().catch(e => {
      delete REF[sys];
      throw e;
    }));
}
const refItem = o => ({
  g: 'ref',
  name: o.name,
  kind: Rules.TYPES[o.type] || 'Справочник',
  sub: o.alt && o.alt !== o.name ? o.alt : '',
  back: o,
  go: () => Rules.compendium(o.name, o.type, { sys: o.sys }),
});
// чья система ищется: открытый персонаж или выбранный токен, иначе та, у которой больше персонажей
async function refSys(pl, C) {
  const c = await hero(pl),
    s = (c && c.system) || (G$.state && G$.state.sys && G$.state.sys.id);
  if (s) return s;
  const n = {};
  for (const x of C) if (x.sys) n[x.sys] = (n[x.sys] || 0) + 1;
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || 'fom2';
}
async function collect() {
  const pl = await isPlayer(),
    no = () => [],
    get = f => Promise.resolve(f()).catch(e => (console.warn('поиск:', e), [])),
    C = await get(chars),
    L = await Promise.all([get(() => mine(pl)), get(pl ? no : scenes), get(() => lore(pl)), get(pl ? no : music), get(chat)]);
  return { pl, sys: await refSys(pl, C), items: [...C, ...L.flat()] };
}

// ---------- бросок и счет в строке ----------
// счет: + − * / и скобки, дробь через точку или запятую; не выражение — null
function calc(src) {
  const s = src.replace(/\s+/g, '').replace(/,/g, '.').replace(/[−–]/g, '-').replace(/[×х]/g, '*').replace(/[÷:]/g, '/');
  if (!/^[\d.+\-*/()]+$/.test(s) || !/\d[+\-*/)]+[(\d.-]/.test(s)) return null;
  let i = 0;
  const num = () => {
      if (s[i] === '-') return (i++, -num());
      if (s[i] === '(') {
        i++;
        const v = sum();
        if (s[i++] !== ')') throw 0;
        return v;
      }
      const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) throw 0;
      i += m[0].length;
      return Number(m[0]);
    },
    mul = () => {
      let v = num();
      while (s[i] === '*' || s[i] === '/') v = s[i++] === '*' ? v * num() : v / num();
      return v;
    },
    sum = () => {
      let v = mul();
      while (s[i] === '+' || s[i] === '-') v = s[i++] === '+' ? v + mul() : v - mul();
      return v;
    };
  try {
    const v = sum();
    return i === s.length && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null;
  } catch (e) {
    return null;
  }
}
const DICE = /^[+-]?(\d{0,3}[dдк](\d{1,4}|%|f)((kh|kl)\d+)?|\d+)([+\-*]\(?(\d{0,3}[dдк](\d{1,4}|%|f)((kh|kl)\d+)?|\d+)\)?)*$/i;
function line(q) {
  const s = q.trim().replace(/^\/(r|р|б)\s+/i, ''),
    f = s.replace(/\s+/g, '').replace(/[−–]/g, '-');
  if (/[dдк][\d%f]/i.test(f) && DICE.test(f))
    return { g: 'act', name: 'Бросить ' + s, kind: 'Бросок', go: () => rollAny({ kind: 'expr', expr: f, title: s }) };
  const v = calc(s);
  if (v === null) return null;
  const t = String(v).replace('.', ',');
  return {
    g: 'act',
    name: `${s} = ${t.replace('-', '−')}`,
    kind: 'Счет',
    sub: 'Enter — скопировать ответ',
    go: () =>
      navigator.clipboard.writeText(t).then(
        () => toast('Скопировано: ' + t),
        () => toast(`${s} = ${t}`)
      ),
  };
}

// ---------- порядок находок ----------
// точное название, начало, начало слова, середина, пояснение и другие имена, затем опечатка и другая раскладка
function rank(x, s) {
  const n = (x._n = x._n ?? normQ(x.name)),
    i = n.indexOf(s);
  if (n === s) return 0;
  if (i === 0) return 1;
  if (i > 0) return n.includes(' ' + s) || n.includes('«' + s) || n.includes('(' + s) ? 2 : 3;
  if ((x._w = x._w ?? normQ(`${x.sub || ''} ${x.words || ''}`)).includes(s)) return 4;
  return smartHit(x.name, s) ? 5 : -1;
}
function search(items, q, group) {
  const s = normQ(q.trim()),
    L = group ? items.filter(x => x.g === group) : s ? items : items.filter(x => x.g !== 'chat');
  if (!s) return L.slice(0, 40);
  const COL = search.col || (search.col = new Intl.Collator('ru', { numeric: true }));
  return L.map(x => [rank(x, s), x.g === 'ref' ? 1 : x.g === 'chat' ? 2 : 0, x])
    .filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || COL.compare(a[2].name, b[2].name))
    .slice(0, 40)
    .map(x => x[2]);
}

// ---------- недавнее ----------
const RK = 'vtt:jump';
const keyOf = x => [x.g, x.kind, x.name, x.g === 'ref' ? '' : x.sub || ''].join('|');
const saved = () => {
  try {
    const L = JSON.parse(localStorage.getItem(RK) || '[]');
    return Array.isArray(L) ? L : [];
  } catch (e) {
    return [];
  }
};
function remember(x) {
  if (x.kind === 'Счет' || (x.g === 'act' && x.kind === 'Бросок')) return;
  const k = keyOf(x);
  try {
    localStorage.setItem(RK, JSON.stringify([{ k, ...(x.back ? { ref: x.back } : {}) }, ...saved().filter(r => r.k !== k)].slice(0, 8)));
  } catch (e) {
    /* без недавнего */
  }
}
// только из того, что собрано сейчас: закрытое ведущим из недавнего у игрока пропадает само
function recent(items) {
  const M = new Map(items.map(x => [keyOf(x), x]));
  return saved()
    .map(r => M.get(r.k) || (r.ref && r.ref.name ? refItem(r.ref) : null))
    .filter(Boolean);
}
export const JumpFind = { GROUPS, GM_ACTS, collect, ref, line, search, remember, recent, isPlayer, calc };

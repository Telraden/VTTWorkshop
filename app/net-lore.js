import { Secrets } from './lore-secrets.js';
import { Names } from './lore-names.js';
import { bstPlayers, Bst } from './bestiary-net.js';
// Сетевая игра: лор и хроника кампании для игроков. Ведущий отмечает, какие разделы уходят (SHARE); записи и страницы
// «только ведущему», закрытые секреты, заметки ведущего, доска ведущего, генераторы и оракул не уходят никогда.
// Состав каждой записи — белый список полей: новое поле в данных само к игрокам не попадет.
// У игрока копия хранится как книга кампании с пометкой net (кто ведущий, когда обновлена) и открывается и без связи.
// VTT Workshop © Sardor Isakhodjaev

// разделы, которые ведущий может отдать игрокам: ключ, подпись
const SHARE = [
  ['lore', 'Страницы лора'],
  ['sess', 'Сессии и итоги'],
  ['time', 'Хронология'],
  ['cast', 'НИП'],
  ['rels', 'Связи'],
  ['hier', 'Иерархия'],
  ['crews', 'Команды'],
  ['favs', 'Услуги и долги'],
  ['lines', 'Границы (линии и завесы)'],
];
const shareDef = () => Object.fromEntries(SHARE.map(([k]) => [k, true]));
// что ведущий отдает сейчас (галочки «Лор и хроника для игроков» на экране сетевой игры, net.js — ключ vtt:net)
const shareNow = () => {
  let o = {};
  try {
    o = JSON.parse(localStorage.getItem('vtt:net') || '{}').share || {};
  } catch (e) {
    /* по умолчанию — все разделы */
  }
  return { ...shareDef(), ...o };
};
const pick = (o, keys) => {
  const r = {};
  for (const k of keys) if (o && o[k] !== undefined) r[k] = o[k];
  return r;
};

// копия книги кампании для игроков. B — книга ведущего, sh — что отдавать, pcs — персонажи игроков кампании [{ id, name }]
const filesOut = L =>
  L.filter(f => f && /^vttfile:\/\/f\/[a-f0-9]{20}\.[a-z0-9]{1,8}$/.test(String(f.ref || ''))).map(f => ({
    n: String(f.n || ''),
    ref: f.ref,
    size: Number(f.size) || 0,
  }));
// ссылки по другим именам и падежам ([[Кабестана]]) у игрока пишутся названием видимой страницы ([[Кабестан|Кабестана]]):
// так ссылки работают в его копии, а сами другие имена (там может быть тайное имя) игрокам не уходят
const LINK = /\[\[([^\]|]{1,80})(?:\|([^\]]{1,80}))?\]\]/g;
function realLinks(B, ok, html) {
  return String(html || '').replace(LINK, (m, t, txt) => {
    if (/^\s*\/(r|б)\s/i.test(t)) return m;
    const p = Names.find(B, t);
    if (!p || !ok.has(p.id) || p.title === t.trim()) return m;
    return `[[${p.title}|${txt || t}]]`;
  });
}
// S — книга мира кампании: из нее игрокам уходят только записи бестиария, открытые ведущим (bestiary-net.js)
function playersBook(B, sh, pcs = [], S = null) {
  sh = { ...shareDef(), ...(sh || {}) };
  const out = { id: B.id, name: B.name, kind: 'campaign', desc: B.desc || '', cats: [...(B.cats || [])], pages: [] };
  if (B.sys) out.sys = B.sys;
  if (sh.lore) {
    // записки партии (поле own) идут игрокам своим путем, каждому — видимые ему (party-notes.js, net-main.js)
    // запись бестиария (поле bst) в «Лоре» — по правилам бестиария (аудит 5, п. 3): не открыта игрокам или ее группа
    // скрыта — страницы нет; открыта — без того, что ведущий не показал (название, картинка, описание)
    const bstOff = p => !!p.bst && (!p.bst.pub || !Bst.grpPub(B, Bst.grpOf(p)));
    const ok = new Set((B.pages || []).filter(p => !p.gm && !p.own && !bstOff(p)).map(p => p.id));
    const bstCut = (p, o) => {
      if (!p.bst) return o;
      const sh = Bst.showOf(p);
      if (!sh.name) o.title = Bst.kindOf(p) === 'npc' ? 'Незнакомец' : 'Неизвестное существо';
      if (!sh.img) delete o.img;
      if (!sh.desc) ((o.html = ''), delete o.files);
      return o;
    };
    out.pages = (B.pages || [])
      .filter(p => ok.has(p.id))
      .map(p =>
        bstCut(p, {
          ...pick(p, ['id', 'title', 'cat', 'ptype', 'tags', 'img', 'updated']),
          // страница внутри скрытой — без родителя (иначе выдала бы, что скрытая есть)
          ...(p.parent && ok.has(p.parent) ? { parent: p.parent } : {}),
          html: realLinks(B, ok, Secrets.expand(p, 'players')),
          // вложения видимой страницы (0.046): только имя, ссылка и размер; файл игрок берет у ведущего по праву
          ...(Array.isArray(p.files) && p.files.length ? { files: filesOut(p.files) } : {}),
        })
      );
  }
  const d = B.chron || {},
    npcs = sh.cast ? (d.npcs || []).filter(n => !n.gm) : [],
    crews = sh.crews ? d.crews || [] : [],
    // страницы лора в связях (доска связей экрана ведущего) — только те, что уходят игрокам в копии книги
    okRef = new Set([
      ...pcs.map(c => 'c:' + c.id),
      ...npcs.map(n => 'n:' + n.id),
      ...crews.map(g => 'g:' + g.id),
      ...out.pages.map(p => 'p:' + p.id),
    ]),
    vis = ref => okRef.has(ref),
    c = { pcs: pcs.map(x => pick(x, ['id', 'name'])) };
  if (sh.sess) c.sess = (d.sess || []).map(x => pick(x, ['id', 'n', 'title', 'date', 'world', 'status', 'min', 'html']));
  if (sh.time)
    c.events = (d.events || [])
      .filter(e => !e.gm)
      .map(e => ({ ...pick(e, ['id', 'date', 'title', 'text', 'order']), refs: (e.refs || []).filter(vis) }));
  if (sh.cast)
    c.npcs = npcs.map(n => {
      // как у кнопки «Показать игрокам»: только отмеченные поля; облик — текущий, остальные облики не уходят
      const rv = n.reveal || {},
        on = k => rv[k] !== false,
        L = n.looks || [],
        lk = L.find(l => l.id === n.look) || L[0];
      return {
        id: n.id,
        name: on('name') ? n.name : 'Незнакомец',
        role: on('role') ? n.role || '' : '',
        faction: on('faction') ? n.faction || '' : '',
        status: on('status') ? n.status || 'alive' : 'unknown',
        bio: on('bio') ? n.bio || '' : '',
        looks: on('img') && lk && lk.img ? [{ id: lk.id || 'l', img: lk.img, name: lk.name || '' }] : [],
      };
    });
  if (sh.rels) c.rels = (d.rels || []).filter(r => !r.gm && vis(r.a) && vis(r.b)).map(r => pick(r, ['id', 'a', 'b', 'type', 'label']));
  if (sh.hier)
    c.orgs = (d.orgs || []).map(o => ({
      id: o.id,
      name: o.name,
      nodes: (o.nodes || []).map(n => ({
        ...pick(n, ['id', 'title', 'parent']),
        hidden: !!n.hidden,
        holder: !n.hidden && n.holder && vis(n.holder) ? n.holder : '',
      })),
    }));
  if (sh.crews) c.crews = crews.map(g => ({ ...pick(g, ['id', 'name', 'desc', 'img']), members: (g.members || []).filter(vis) }));
  if (sh.favs)
    c.favs = (d.favs || [])
      .filter(f => !f.gm && vis(f.debtor) && vis(f.creditor))
      .map(f => pick(f, ['id', 'debtor', 'creditor', 'level', 'status', 'what', 'date']));
  if (sh.lines) c.lines = (d.lines || []).map(x => pick(x, ['id', 'topic', 'kind']));
  c.pos = Object.fromEntries(Object.entries(d.pos || {}).filter(([k]) => vis(k)));
  out.chron = c;
  // бестиарий: только открытые записи и отмеченные части (не зависит от галочки «Страницы лора»)
  out.bst = bstPlayers(B, S && S.id === B.parent ? S : null);
  return out;
}

// картинки копии (vttimg://имя): чтобы игрок мог смотреть и без связи, они скачиваются сразу
const IMG = /vttimg:\/\/(?:i\/)?([a-f0-9]{20}\.(?:png|jpeg|webp|gif))/g;
const imagesOf = book => [...new Set([...JSON.stringify(book).matchAll(IMG)].map(m => m[1]))];

export { SHARE, shareDef, shareNow, playersBook, imagesOf };

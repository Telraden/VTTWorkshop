import { G$, reg } from './reg.js';
import { HTM, esc, icon, toast, uid, cleanHTML, askOk, escLayer, h } from './util.js';
import { dlgOpen, dlgClose } from './util-base.js';
import { RichEdit } from './rich-edit.js';
import { Net } from './data-io.js';
import { LoreHist } from './lore-hist.js';
import { Bst } from './bestiary-net.js';
// Записки партии (0.046, по образцу журналов Foundry): записки и журналы, которые пишут ведущий и игроки прямо со стола.
// У каждой записи права own = { by, see, edit }: by — владелец ('' — ведущий, иначе ник игрока); see — кто видит
// ('all' — все, 'own' — только ведущий и владелец, [ники] — выбранные); edit — кто правит ('own' — только владелец,
// 'all' — все, кто видит, [ники] — выбранные). Ведущий видит и правит все.
// Главная копия — у ведущего: страницы книги кампании в разделе «Записки партии» (поле own, номер версии rev, nk —
// 'note' записка или 'journal' журнал, внутри журнала записки через parent). Игрокам главный процесс ведущего
// (net-main.js) отдает только видимые им записки (белый список полей). Правка игрока идет запросом req op 'note':
// главный процесс проверяет право и rev, окно ведущего (net.js → apply) проверяет еще раз и записывает.
// Не совпал rev — игроку свежая версия, его текст сохраняется ниже. Без связи игрок записки читает, но не правит.
// VTT Workshop © Sardor Isakhodjaev

const CAT = 'Записки партии';
const KV = 'net:notes';
// права: who — ник игрока, '' — ведущий
const isOwn = (o, who) => !!o && (o.by || '') === (who || '');
const inL = (v, who) => Array.isArray(v) && v.includes(who);
const canSee = (n, who) => !who || isOwn(n.own, who) || n.own.see === 'all' || inL(n.own.see, who);
const canEdit = (n, who) => !who || (canSee(n, who) && (isOwn(n.own, who) || n.own.edit === 'all' || inL(n.own.edit, who)));
const canOwn = (n, who) => !who || isOwn(n.own, who);
const okList = v =>
  v === 'all' || v === 'own'
    ? v
    : Array.isArray(v)
      ? v
          .filter(x => typeof x === 'string')
          .slice(0, 40)
          .map(x => x.slice(0, 40))
      : 'own';
// byKey — ключ приложения владельца (как netByKey у персонажа): ник можно сменить в игре, ключ — нет. Игрокам не уходит
const okOwn = (o, by, key) => {
  const r = { by: String(by || ''), see: okList(o && o.see), edit: o && o.edit === 'all' ? 'all' : okList(o && o.edit) };
  if (key) r.byKey = String(key).slice(0, 40);
  return r;
};
// разметка записки игрока: без стилей, полей ввода и кнопок; классы — только редактора и секретов, data-* — только
// галочки, упоминания и секрета (иначе игрок мог бы поменять вид окна ведущего или подсунуть кнопки data-pn…)
const KEEP_DATA = ['data-chk', 'data-at', 'data-secret'];
function noteClean(html) {
  const t = document.createElement('template');
  t.innerHTML = cleanHTML(String(html || ''));
  t.content.querySelectorAll('style,link,input,button,select,textarea,form,label,iframe,object,embed').forEach(x => x.remove());
  t.content.querySelectorAll('*').forEach(x => {
    for (const a of [...x.attributes]) {
      if (a.name === 'class') {
        const k = a.value.split(/\s+/).filter(c => /^(rx-|lr-sec$)/.test(c));
        if (k.length) x.setAttribute('class', k.join(' '));
        else x.removeAttribute('class');
      } else if (a.name.startsWith('data-') && !KEEP_DATA.includes(a.name)) x.removeAttribute(a.name);
      else if (a.name === 'style' && x.tagName !== 'COL') x.removeAttribute('style');
    }
  });
  return t.innerHTML;
}
const seeWord = o =>
  o.see === 'all'
    ? 'видят все'
    : o.see === 'own'
      ? 'видят ведущий и владелец'
      : 'видят: ' + (o.see.length ? o.see.join(', ') : 'никто, кроме владельца');
const editWord = o =>
  o.edit === 'all'
    ? 'правят все'
    : o.edit === 'own'
      ? 'правит владелец'
      : 'правят: ' + (o.edit.length ? o.edit.join(', ') : 'только владелец');
const byWord = o => (o.by ? o.by : 'ведущий');
// запись бестиария от игрока (nk 'bst', bestiary.js): только группа, вид и уязвимости — открыть ее другим решают права own
const NK = v => (v === 'journal' || v === 'bst' ? v : 'note');
const bstClean = o => ({
  kind: o && o.kind === 'npc' ? 'npc' : 'beast',
  grp: String((o && o.grp) || '').slice(0, 60),
  vuln: Bst.vulnList(o && o.vuln),
});
// отпечаток содержания: правка ведущего в «Лоре» тоже повышает номер версии (иначе правка игрока легла бы поверх)
const hashOf = p => {
  const s =
    (p.title || '') +
    '\u0001' +
    (p.html || '') +
    '\u0001' +
    (p.parent || '') +
    '\u0001' +
    JSON.stringify(p.own || {}) +
    (p.nk === 'bst' ? JSON.stringify(p.bst || {}) : '');
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 0x01000193) >>> 0;
  }
  return x.toString(36) + '.' + s.length.toString(36);
};

// ---------- ведущий: записки в книге кампании ----------
const book = id => (id && G$.Lore ? G$.Lore.book(id) : null);
const notesOf = B => ((B && B.pages) || []).filter(p => p.own && typeof p.own === 'object');
const bump = p => {
  const hs = hashOf(p);
  if (p.rh !== hs) {
    p.rev = (Number(p.rev) || 0) + 1;
    p.rh = hs;
    return true;
  }
  return false;
};
// что уходит главному процессу: все записки кампании с правами (он сам отбирает каждому игроку видимое)
function forNet(B) {
  let ch = false;
  const L = notesOf(B).map(p => {
    if (bump(p)) ch = true;
    return {
      id: p.id,
      title: String(p.title || ''),
      nk: NK(p.nk),
      ...(p.nk === 'bst' ? { bst: bstClean(p.bst) } : {}),
      parent: p.parent && notesOf(B).some(x => x.id === p.parent) ? p.parent : '',
      html: cleanHTML(p.html || ''),
      // вложения (прикрепляет ведущий в «Лоре»): игроку — только имя, ссылка и размер, файл — по праву (net-main.js)
      files: (Array.isArray(p.files) ? p.files : []).map(f => ({
        n: String(f.n || ''),
        ref: String(f.ref || ''),
        size: Number(f.size) || 0,
      })),
      own: okOwn(p.own, p.own.by, p.own.byKey),
      rev: p.rev,
      updated: p.updated || '',
    };
  });
  if (ch) G$.Lore.persist();
  return L;
}
function addNote(B, o, by, key) {
  if (!B.cats.includes(CAT)) B.cats.push(CAT);
  const p = G$.Lore.addPage(B.id, { title: o.title || (o.nk === 'journal' ? 'Новый журнал' : 'Новая записка'), cat: CAT, gm: false });
  p.html = by ? noteClean(o.html) : cleanHTML(o.html || '');
  p.nk = NK(o.nk);
  if (p.nk === 'bst') p.bst = bstClean(o.bst);
  p.own = okOwn(o.own || { see: 'all', edit: 'own' }, by, key);
  const par = o.parent && notesOf(B).find(x => x.id === o.parent);
  if (par && canSee(par, by)) p.parent = par.id;
  // автор текста — для истории версий (lore-hist.js); ведущему не пишется
  if (by) p.eby = String(by);
  p.rev = 1;
  p.rh = hashOf(p);
  G$.Lore.persist();
  return p;
}
// корзина ведущего: удаленные записки (игроком или ведущим) — в книге кампании, поле notesTrash; игрокам не уходит
// (рассылка берет только B.pages). Вернуть — со всеми правами и текстом; удалить насовсем — только ведущий
const TRASH_MAX = 200;
const trashOf = B => (Array.isArray(B.notesTrash) ? B.notesTrash : (B.notesTrash = []));
function toTrash(B, p, by) {
  B.pages = B.pages.filter(x => x !== p);
  // записки внутри журнала остаются на верхнем уровне
  B.pages.forEach(x => x.parent === p.id && delete x.parent);
  const T = trashOf(B);
  T.unshift({ ...p, del: { at: new Date().toISOString(), by: String(by || '') } });
  if (T.length > TRASH_MAX) T.length = TRASH_MAX;
  G$.Lore.persist();
}
function fromTrash(B, id) {
  const T = trashOf(B),
    i = T.findIndex(x => x.id === id);
  if (i < 0) return null;
  const [p] = T.splice(i, 1);
  delete p.del;
  if (p.parent && !notesOf(B).some(x => x.id === p.parent)) delete p.parent;
  p.cat = CAT;
  if (!B.cats.includes(CAT)) B.cats.push(CAT);
  // номер версии растет: правка по старому номеру — «запись успела измениться»
  p.rev = (Number(p.rev) || 0) + 1;
  p.rh = hashOf(p);
  B.pages.push(p);
  G$.Lore.persist();
  return p;
}
// запрос игрока (net.js doReq, op 'note'): act new | put | own | del. reply(ok, text, more)
async function apply(e, campId, reply) {
  await G$.Lore.ensure();
  const B = book(campId);
  if (!B) return reply(false, 'У ведущего не выбрана кампания игры');
  const nick = String(e.who || ''),
    key = String(e.key || '');
  if (!nick) return reply(false, 'Нет ника игрока');
  const act = String(e.act || ''),
    p = e.nid && notesOf(B).find(x => x.id === e.nid);
  // владелец с ключом — по ключу: сменил ник — остается владельцем; чужой с тем же ником — нет
  const who = p && p.own.byKey ? (key && key === p.own.byKey ? p.own.by || nick : nick === p.own.by ? '\u0001' + nick : nick) : nick;
  if (act === 'new') {
    const n = addNote(
      B,
      { title: String(e.title || '').slice(0, 200), html: String(e.html || ''), nk: e.nk, parent: e.parent, own: e.own, bst: e.bst },
      nick,
      key
    );
    await done();
    return reply(true, 'Записка создана', { nid: n.id, rev: n.rev });
  }
  if (!p) return reply(false, 'Этой записки уже нет');
  bump(p);
  if (act === 'put') {
    if (!canEdit(p, who)) return reply(false, 'Нет права править эту записку');
    if (Number(e.base) !== Number(p.rev)) return reply(false, 'Запись успела измениться', { code: 'conflict', rev: p.rev });
    // история версий: состояние до правки игрока, автор правки — его ник
    LoreHist.before(p, nick);
    if (e.title != null) p.title = String(e.title).slice(0, 200);
    if (e.html != null) p.html = noteClean(e.html);
    if (e.bst != null && p.nk === 'bst') p.bst = bstClean(e.bst);
  } else if (act === 'own') {
    if (!canOwn(p, who)) return reply(false, 'Права меняет только владелец или ведущий');
    p.own = okOwn(e.own, p.own.by, p.own.byKey);
  } else if (act === 'del') {
    if (!canOwn(p, who)) return reply(false, 'Удалить может только владелец или ведущий');
    toTrash(B, p, nick);
    const w = win();
    if (w && w.dataset.mode === 'gm' && w.dataset.nid === p.id) {
      dirty = false;
      close();
      toast(`${nick} удалил записку «${p.title || 'без названия'}»: она в корзине`);
    }
    await done();
    return reply(true, 'Записка удалена');
  } else return reply(false, 'Неизвестный запрос');
  p.updated = new Date().toISOString();
  p.rev = (Number(p.rev) || 0) + 1;
  p.rh = hashOf(p);
  G$.Lore.persist();
  // у ведущего открыта эта записка: без своей правки — новая версия; со своей — новая версия и его текст ниже
  const w = win();
  if (w && w.dataset.mode === 'gm' && w.dataset.nid === p.id) {
    const mine = dirty ? w.querySelector('.pn-ed').innerHTML : null;
    clearTimeout(saveT);
    fill(w, p);
    if (mine != null && mergeMine(p.html, mine) !== p.html) {
      w.querySelector('.pn-ed').innerHTML = mergeMine(p.html, mine);
      toast(`${nick} изменил записку; твой текст сохранен ниже`, 'bad');
      queue();
    }
  }
  await done();
  return reply(true, 'Сохранено', { rev: p.rev, nid: p.id });
}
// при расхождении версий: к свежему тексту дописываются только свои блоки, которых в нем нет (документ не удваивается)
function mergeMine(fresh, mine) {
  const blocks = h => {
    const t = document.createElement('template');
    t.innerHTML = h || '';
    return [...t.content.childNodes].map(n => (n.nodeType === 1 ? n.outerHTML : n.textContent)).filter(x => x.trim());
  };
  const have = new Set(blocks(fresh)),
    add = blocks(mine).filter(x => !have.has(x) && !/^<p><b>Твой текст:<\/b><\/p>$/.test(x) && x !== '<hr>');
  return add.length ? (fresh || '') + '<hr><p><b>Твой текст:</b></p>' + add.join('') : fresh || '';
}
// после перемены: записать книгу и сразу разослать игрокам (net.js loreTick шлет и записки)
let tick = null;
const done = async () => {
  await G$.Lore.flush();
  if (tick) await tick();
  redraw();
};

// ---------- игрок: копия записок от ведущего ----------
let net = { list: [], gm: '', t: 0 };
let netLoaded = false;
const loadNet = async () => {
  if (netLoaded) return net;
  netLoaded = true;
  const v = window.api && api.kvGet ? await api.kvGet(KV, null) : null;
  if (v && Array.isArray(v.list)) net = v;
  return net;
};
async function netSet(list, gm) {
  await loadNet();
  net = { list: Array.isArray(list) ? list : [], gm: String(gm || ''), t: Date.now() };
  if (window.api && api.kvSet) await api.kvSet(KV, net);
  // открытое окно записки: свежая версия, если своего несохраненного текста нет
  const w = win();
  if (w && w.dataset.mode !== 'gm') {
    const n = net.list.find(x => x.id === w.dataset.nid);
    if (!n) {
      close();
      toast('Записку удалили или скрыли от тебя');
    } else if (!dirty && Number(w.dataset.rev) !== n.rev) fill(w, n);
  }
  redraw();
}

// ---------- кто я ----------
// роль: gm — ведущий (свой стол), net — игрок за столом ведущего, copy — копия без связи
let me = { role: 'gm', name: '', live: false, players: [] };
async function whoAmI(netp) {
  const s = window.api && Net.has('status') ? await Net.send('status').catch(() => null) : null;
  const C = s && s.client,
    H = s && s.host;
  if (netp || (C && C.on && !(H && H.on)))
    me = {
      role: 'net',
      name: (C && C.name) || '',
      live: !!(C && C.live),
      players: ((C && C.players) || []).map(x => x.name).filter(Boolean),
    };
  else me = { role: 'gm', name: '', live: true, players: ((H && H.players) || []).map(x => x.name).filter(Boolean) };
  return me;
}

// ---------- вкладка «Журналы» на столе ----------
let redrawFn = null;
const redraw = () => redrawFn && redrawFn();
// список записей: дерево (журналы, внутри записки), значок — вид и право
function listHTML(L, who, canNew) {
  const kids = id =>
    L.filter(n => (n.parent || '') === id).sort((a, b) =>
      a.nk === b.nk ? (a.title || '').localeCompare(b.title || '', 'ru') : a.nk === 'journal' ? -1 : 1
    );
  const row = (n, lvl) => {
    const ed = canEdit(n, who),
      ch = kids(n.id);
    return HTM`<li style="--lvl:${lvl}"><button type="button" class="pn-row" data-pnopen="${esc(n.id)}" title="${esc(`${byWord(n.own)} · ${seeWord(n.own)} · ${editWord(n.own)}`)}">${icon(n.nk === 'journal' ? 'journal' : 'u-file')}<span>${esc(n.title || 'Без названия')}</span><small class="muted">${esc(byWord(n.own))}${ed ? '' : ' · только чтение'}</small></button>${
      canNew && n.nk === 'journal' && ed
        ? `<button type="button" class="x" data-pnnew="note" data-pnpar="${esc(n.id)}" title="Записка в этот журнал" aria-label="Записка в журнал «${esc(n.title || '')}»">${icon('plus')}</button>`
        : ''
    }</li>${ch.map(x => row(x, lvl + 1)).join('')}`;
  };
  // записка внутри журнала, которого игрок не видит, — на верхнем уровне
  const ids = new Set(L.map(n => n.id));
  const top = L.filter(n => !n.parent || !ids.has(n.parent)).map(n => ({ ...n, parent: '' }));
  const all = [...top, ...L.filter(n => n.parent && ids.has(n.parent))];
  return all.length
    ? `<ul class="pn-list">${all
        .filter(n => !n.parent)
        .sort((a, b) => (a.nk === b.nk ? (a.title || '').localeCompare(b.title || '', 'ru') : a.nk === 'journal' ? -1 : 1))
        .map(n => row(n, 0))
        .join('')}</ul>`
    : `<p class="muted small">${canNew ? 'Записок пока нет. Создай записку или журнал: их увидят те, кого ты выберешь.' : 'Записок партии пока нет.'}</p>`;
}
// раздел вкладки «Журналы»: ведущему — записки книги кампании, игроку — видимые ему
function panel(campId, netp) {
  const gm = !netp;
  let L, who, canNew, note;
  if (gm) {
    const B = book(campId);
    if (!B) return '';
    // записи бестиария игроков (nk 'bst') — в окне бестиария, не в списке записок
    L = notesOf(B)
      .filter(p => p.nk !== 'bst')
      .map(p => ({ id: p.id, title: p.title, nk: p.nk, parent: p.parent || '', own: p.own }));
    who = '';
    canNew = true;
  } else {
    L = net.list.filter(n => n.nk !== 'bst');
    who = me.name;
    canNew = me.live;
    note = me.live ? '' : 'Нет связи с ведущим: записки можно читать, править — после подключения.';
  }
  return HTM`<section class="pn-box" aria-label="Записки партии"><h4>${icon('u-party')}Записки партии</h4>${note ? `<p class="small muted">${esc(note)}</p>` : ''}${
    canNew
      ? `<div class="row gap"><button type="button" class="btn sm" data-pnnew="note" title="Записка: кто видит и кто правит — на выбор">${icon('plus')}Записка</button><button type="button" class="btn ghost sm" data-pnnew="journal" title="Журнал: папка для записок">${icon('plus')}Журнал</button>${
          gm && trashOf(book(campId)).length
            ? `<span class="sp"></span><button type="button" class="btn ghost sm" data-pntrash="1" title="Удаленные записки: вернуть или удалить насовсем">${icon('delete')}Корзина (${trashOf(book(campId)).length})</button>`
            : ''
        }</div>`
      : ''
  }${listHTML(L, who, canNew)}</section>`;
}
// игрок без связи (свой стол): копия записок от ведущего только для чтения
const copyPanel = () =>
  net.list.length
    ? HTM`<section class="pn-box" aria-label="Записки партии"><h4>${icon('u-party')}Записки партии <small class="muted">копия от ведущего${net.gm ? ' ' + esc(net.gm) : ''}</small></h4><p class="small muted">Без связи с ведущим записки только для чтения.</p>${listHTML(
        net.list.filter(n => n.nk !== 'bst'),
        '\u0000',
        false
      )}</section>`
    : '';

// ---------- окно записки ----------
const win = () => document.querySelector('.pn-win');
let dirty = false,
  saveT = 0,
  inflight = false,
  ctx = { camp: '', mode: 'gm' };
function close() {
  const w = win();
  if (!w) return;
  if (dirty) flushNow();
  w.remove();
}
// вложения записки (прикрепляет ведущий в «Лоре»): игрок открывает — файл скачивается у ведущего по праву
const kb = b => (b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(b / 1024)) + ' КБ');
const filesLine = n =>
  Array.isArray(n.files) && n.files.length
    ? `<div class="row gap wrap pn-files"><span class="small muted">Вложения:</span>${n.files
        .map(
          f =>
            `<button type="button" class="btn ghost sm" data-pnfile="${esc(f.ref)}" title="Открыть программой Windows">${icon('u-file')}${esc(f.n)} <small class="muted">${kb(Number(f.size) || 0)}</small></button>`
        )
        .join('')}</div>`
    : '';
function fill(w, n) {
  // copy — копия записок без связи с ведущим (свой стол игрока): только чтение
  const who = ctx.mode === 'gm' ? '' : me.name,
    live = ctx.mode === 'net' && me.live,
    ed = ctx.mode === 'gm' || (live && canEdit(n, who)),
    own = ctx.mode === 'gm' || (live && canOwn(n, who));
  w.dataset.nid = n.id;
  w.dataset.rev = String(n.rev || 0);
  w.dataset.mode = ctx.mode;
  w.querySelector('.qw-nm').textContent = n.title || 'Записка';
  w.querySelector('.pn-b').innerHTML =
    HTM`<div class="row gap pn-top"><label class="f grow">Название<input data-pnt value="${esc(n.title || '')}"${ed ? '' : ' readonly'}></label></div>\
      <p class="small muted pn-meta">${icon(n.nk === 'journal' ? 'journal' : 'u-file')}${esc(n.nk === 'journal' ? 'Журнал' : 'Записка')} · владелец: ${esc(byWord(n.own))} · ${esc(seeWord(n.own))} · ${esc(editWord(n.own))}</p>\
      <div class="row gap wrap pn-act">${own ? `<button type="button" class="btn ghost sm" data-pnown="1">${icon('u-lock')}Кто видит и правит</button>` : ''}${
        own ? `<button type="button" class="btn ghost sm danger" data-pndel="1">${icon('delete')}Удалить</button>` : ''
      }${ctx.mode === 'gm' ? `<button type="button" class="btn ghost sm" data-pnhist="1" title="Прежние версии записки: кто и когда правил, вернуть">${icon('u-history')}История</button>` : ''}${ctx.mode === 'gm' ? `<button type="button" class="btn ghost sm" data-pnlore="1" title="Сделать обычной страницей лора кампании (игроки ее больше не видят как записку)">${icon('u-lore')}В лор кампании</button>` : ''}</div>\
      ${ed ? RichEdit.bar({ keys: ['ol', 'chk', 'table', 'tog'] }) : ''}<div class="rx pn-ed tx-ed${ed ? '' : ' rx-view'}" data-rx="at" contenteditable="${ed ? 'true' : 'false'}" spellcheck="true" lang="ru" role="textbox" aria-multiline="true" aria-label="Текст записки"${ed ? '' : ' aria-readonly="true"'}>${cleanHTML(n.html || '') || (ed ? '<p></p>' : '')}</div>\
      ${filesLine(n)}<p class="muted small">${ed ? RichEdit.HINT + ' Сохраняется само.' : live ? 'Править эту записку можно только с правом от владельца.' : 'Нет связи с ведущим: только чтение.'}</p>`;
  dirty = false;
  const s = w.querySelector('.lw-st');
  if (s) s.textContent = '';
}
function openNote(id) {
  const n = ctx.mode === 'gm' ? gmNote(id) : net.list.find(x => x.id === id);
  if (!n) return (toast('Записка не найдена', 'bad'), null);
  let w = win();
  if (!w) {
    w = document.createElement('section');
    w.className = 'qwin lw-win pn-win';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', 'Записка партии');
    const W = Math.min(600, innerWidth - 16),
      H = Math.min(560, innerHeight - 16);
    w.style.cssText = `left:${Math.max(0, Math.round((innerWidth - W) / 2))}px;top:${Math.min(80, Math.max(0, innerHeight - H))}px;width:${W}px;height:${H}px;z-index:75`;
    w.innerHTML = `<header class="qw-h"><b class="qw-nm"></b><small class="muted lw-st"></small><span class="sp"></span><button type="button" class="x" data-pnx="1" title="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header><div class="qw-b q-body pn-b"></div>`;
    document.body.appendChild(w);
    w.querySelector('.qw-h').addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = w.getBoundingClientRect(),
        ox = e.clientX - r.left,
        oy = e.clientY - r.top;
      const mv = ev => {
        w.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - ox)) + 'px';
        w.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)) + 'px';
      };
      const up = () => (removeEventListener('pointermove', mv), removeEventListener('pointerup', up));
      addEventListener('pointermove', mv);
      addEventListener('pointerup', up);
    });
  } else if (dirty) flushNow();
  fill(w, n);
  if (ctx.mode === 'net') takeDraft(w, id);
  return w;
}
const gmNote = id => {
  const B = book(ctx.camp),
    p = B && notesOf(B).find(x => x.id === id);
  if (!p) return null;
  bump(p);
  return p;
};
const status = t => {
  const s = win() && win().querySelector('.lw-st');
  if (s) s.textContent = t;
};
// сохранение: ведущий — сразу в книгу; игрок — запросом ведущему с номером версии, по одной правке за раз
function queue() {
  dirty = true;
  status('…');
  clearTimeout(saveT);
  saveT = setTimeout(flushNow, ctx.mode === 'gm' ? 300 : 700);
}
async function flushNow() {
  clearTimeout(saveT);
  const w = win();
  if (!w || !dirty) return;
  const id = w.dataset.nid,
    title = w.querySelector('[data-pnt]').value,
    html = w.querySelector('.pn-ed').innerHTML;
  if (ctx.mode === 'gm') {
    const p = gmNote(id);
    if (!p) return;
    LoreHist.before(p);
    p.title = title;
    p.html = html;
    p.updated = new Date().toISOString();
    bump(p);
    dirty = false;
    G$.Lore.persist();
    status('Сохранено');
    if (tick) tick();
    return redraw();
  }
  if (inflight) return (saveT = setTimeout(flushNow, 400));
  inflight = true;
  dirty = false;
  const base = Number(w.dataset.rev) || 0;
  const r = await Net.send('req', { op: 'note', act: 'put', nid: id, base, title, html }).catch(err => ({ ok: false, text: err.message }));
  inflight = false;
  const res = typeof r === 'object' && r ? r : { ok: true };
  if (res.ok) {
    if (win() && win().dataset.nid === id) win().dataset.rev = String(res.rev || base + 1);
    status('Сохранено');
    return;
  }
  if (res.code === 'conflict') {
    // запись успела измениться: свежая версия сверху, свой текст ниже — ничего не теряется
    const n = net.list.find(x => x.id === id);
    const w2 = win();
    if (n && w2 && w2.dataset.nid === id) {
      fill(w2, n);
      const ed = w2.querySelector('.pn-ed');
      const m = mergeMine(n.html, html);
      w2.dataset.rev = String(n.rev);
      if (m !== (n.html || '')) {
        ed.innerHTML = m;
        queue();
      }
    } else keepDraft(id, title, mergeMine(n ? n.html : '', html));
    return toast('Запись успела измениться, твой текст сохранен ниже', 'bad');
  }
  // окно уже закрыто или в нем другая записка — черновик остается до следующего открытия
  if (win() && win().dataset.nid === id) {
    dirty = true;
    status('Не сохранено');
  } else keepDraft(id, title, html);
  toast((res.text || 'Не сохранено') + (win() && win().dataset.nid === id ? '' : '. Текст вернется, когда откроешь записку снова'), 'bad');
}
// несохраненный текст игрока (обрыв связи, окно закрыто): хранится у игрока, возвращается при открытии записки
const DKV = 'net:notes:drafts';
let drafts = null;
const loadDrafts = async () => {
  if (drafts) return drafts;
  const v = window.api && api.kvGet ? await api.kvGet(DKV, null).catch(() => null) : null;
  drafts = v && typeof v === 'object' ? v : {};
  return drafts;
};
async function keepDraft(id, title, html) {
  await loadDrafts();
  drafts[id] = { title, html, t: Date.now() };
  if (window.api && api.kvSet) await api.kvSet(DKV, drafts);
}
async function takeDraft(w, id) {
  await loadDrafts();
  const d = drafts[id];
  if (!d || !w.isConnected || w.dataset.nid !== id || w.dataset.mode !== 'net') return;
  delete drafts[id];
  if (window.api && api.kvSet) api.kvSet(DKV, drafts);
  const ed = w.querySelector('.pn-ed');
  if (!ed || !ed.isContentEditable) return;
  w.querySelector('[data-pnt]').value = d.title || '';
  ed.innerHTML = mergeMine(ed.innerHTML, d.html);
  toast('Возвращен несохраненный текст записки');
  queue();
}
// окно прав: видят и правят
function ownDialog(n) {
  return new Promise(res => {
    const P = [
      ...new Set([...me.players, ...(Array.isArray(n.own.see) ? n.own.see : []), ...(Array.isArray(n.own.edit) ? n.own.edit : [])]),
    ].filter(x => x && x !== n.own.by);
    const sel = (k, v, opts) =>
      `<label class="f">${k === 'see' ? 'Видят' : 'Правят'}<select data-pnk="${k}">${opts.map(([o, l]) => `<option value="${o}"${(Array.isArray(v) ? 'pick' : v) === o ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
    const box = (k, v) =>
      `<div class="pn-who" data-pnw="${k}">${
        P.length
          ? P.map(
              x =>
                `<label class="chk"><input type="checkbox" value="${esc(x)}"${inL(v, x) ? ' checked' : ''}><span>${esc(x)}</span></label>`
            ).join('')
          : '<p class="small muted">Игроков в игре сейчас нет: выбрать можно, когда они подключатся.</p>'
      }</div>`;
    const o = h(
      HTM`<div class="mdl ask pn-own"><div class="mdl-b"><h3>Кто видит и правит</h3><p class="small muted">Владелец: ${esc(byWord(n.own))}. Ведущий видит и правит все записки.</p>${sel(
        'see',
        n.own.see,
        [
          ['all', 'все'],
          ['own', 'только ведущий и владелец'],
          ['pick', 'выбранные игроки'],
        ]
      )}${box('see', n.own.see)}${sel('edit', n.own.edit, [
        ['own', 'только владелец'],
        ['all', 'все, кто видит'],
        ['pick', 'выбранные игроки'],
      ])}${box('edit', n.own.edit)}<div class="row gap ask-act"><span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button><button type="button" class="btn sm" data-ask="1">Сохранить права</button></div></div></div>`
    );
    document.body.appendChild(o);
    dlgOpen(o, o.firstElementChild);
    // фокус в окно: Esc, Tab и Enter работают сразу
    o.querySelector('select').focus();
    const sync = () =>
      o.querySelectorAll('[data-pnk]').forEach(s => {
        const b = o.querySelector(`[data-pnw="${s.dataset.pnk}"]`);
        if (b) b.hidden = s.value !== 'pick';
      });
    sync();
    o.addEventListener('change', sync);
    const fin = v => {
      o.remove();
      dlgClose(o);
      res(v);
    };
    o.addEventListener('keydown', e => e.key === 'Escape' && (e.stopPropagation(), fin(null)));
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-ask]');
      if (!b) return;
      if (b.dataset.ask !== '1') return fin(null);
      const val = k => {
        const s = o.querySelector(`[data-pnk="${k}"]`).value;
        return s === 'pick' ? [...o.querySelectorAll(`[data-pnw="${k}"] input:checked`)].map(i => i.value) : s;
      };
      fin({ see: val('see'), edit: val('edit') });
    });
  });
}

// окно корзины (ведущий): вернуть или удалить насовсем
const when = s => {
  const d = new Date(s);
  return isNaN(d) ? '' : d.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
};
function trashDialog(campId) {
  const B = book(campId);
  if (!B) return;
  const rows = () =>
    trashOf(B).length
      ? `<ul class="pn-list pn-trash">${trashOf(B)
          .map(
            x =>
              `<li class="row gap"><span class="grow">${icon(x.nk === 'journal' ? 'journal' : 'u-file')}<b>${esc(x.title || 'Без названия')}</b> <small class="muted">удалил ${esc(x.del && x.del.by ? x.del.by : 'ведущий')}${x.del && x.del.at ? ', ' + esc(when(x.del.at)) : ''}</small></span><button type="button" class="btn ghost sm" data-pnres="${esc(x.id)}">Вернуть</button><button type="button" class="btn ghost sm danger" data-pnkill="${esc(x.id)}">Удалить насовсем</button></li>`
          )
          .join('')}</ul>`
      : '<p class="muted small">Корзина пуста: удаленных записок нет.</p>';
  const o = h(
    HTM`<div class="mdl ask pn-tr"><div class="mdl-b"><h3>Корзина записок</h3><p class="small muted">Удаленные записки видит только ведущий. Возвращенная записка получает прежние права и текст.</p><div class="pn-trl">${rows()}</div><div class="row gap ask-act"><span class="sp"></span><button type="button" class="btn sm" data-ask="0">Закрыть</button></div></div></div>`
  );
  document.body.appendChild(o);
  dlgOpen(o, o.firstElementChild);
  o.querySelector('[data-ask]').focus();
  const fin = () => {
    o.remove();
    dlgClose(o);
    redraw();
  };
  o.addEventListener('keydown', e => e.key === 'Escape' && (e.stopPropagation(), fin()));
  o.addEventListener('click', async e => {
    if (e.target.closest('[data-ask]') || e.target === o) return fin();
    const r = e.target.closest('[data-pnres]'),
      k = e.target.closest('[data-pnkill]');
    if (r) {
      const p = fromTrash(B, r.dataset.pnres);
      if (p) toast(`Записка «${p.title || 'без названия'}» возвращена`);
      await done();
    } else if (k) {
      const x = trashOf(B).find(y => y.id === k.dataset.pnkill);
      if (!x || !(await askOk(`Удалить «${x.title || 'записку'}» насовсем? Вернуть ее будет нельзя.`, 'Удалить'))) return;
      B.notesTrash = trashOf(B).filter(y => y !== x);
      G$.Lore.persist();
      await done();
    } else return;
    o.querySelector('.pn-trl').innerHTML = rows();
    (o.querySelector('[data-pnres]') || o.querySelector('[data-ask]')).focus();
  });
}

// ---------- нажатия ----------
// вкладка стола (table-side.js): true — нажатие свое
async function click(e, campId, netp) {
  const t = e.target.closest('[data-pnnew], [data-pnopen], [data-pntrash]');
  if (!t) return false;
  ctx = { camp: campId, mode: netp ? 'net' : 'gm' };
  if (t.dataset.pntrash) {
    if (!netp) trashDialog(campId);
    return true;
  }
  if (netp) await whoAmI(true);
  if (t.dataset.pnopen) {
    // своя кампания без такой записки — копия от ведущего (без связи)
    if (!netp && !gmNote(t.dataset.pnopen) && net.list.some(x => x.id === t.dataset.pnopen)) ctx.mode = 'copy';
    openNote(t.dataset.pnopen);
    return true;
  }
  const nk = t.dataset.pnnew === 'journal' ? 'journal' : 'note',
    parent = t.dataset.pnpar || '';
  if (!netp) {
    const B = book(campId);
    if (!B) return true;
    const p = addNote(B, { nk, parent, own: { see: 'all', edit: 'own' } }, '');
    await done();
    openNote(p.id);
    return true;
  }
  if (!me.live) return (toast('Нет связи с ведущим', 'bad'), true);
  const r = await Net.send('req', {
    op: 'note',
    act: 'new',
    nk,
    parent,
    title: nk === 'journal' ? 'Новый журнал' : 'Новая записка',
    html: '',
    own: { see: 'all', edit: 'own' },
  }).catch(err => ({ ok: false, text: err.message }));
  if (!r || !r.ok) return (toast((r && r.text) || 'Ведущий не ответил', 'bad'), true);
  // свежий список приходит раньше ответа
  setTimeout(() => r.nid && openNote(r.nid), 50);
  return true;
}
document.addEventListener('click', async e => {
  const w = e.target.closest && e.target.closest('.pn-win');
  if (!w) return;
  if (e.target.closest('[data-pnx]')) return close();
  const fb = e.target.closest('[data-pnfile]');
  if (fb) {
    if (!window.api || !api.fileOpen) return toast('Вложения открываются в приложении для Windows', 'bad');
    const r = await api.fileOpen(fb.dataset.pnfile);
    if (r) toast('Не открылось: ' + r, 'bad');
    return;
  }
  const id = w.dataset.nid;
  if (e.target.closest('[data-pnown]')) {
    const n = ctx.mode === 'gm' ? gmNote(id) : net.list.find(x => x.id === id);
    if (!n) return;
    const v = await ownDialog(n);
    if (!v) return;
    if (ctx.mode === 'gm') {
      n.own = okOwn(v, n.own.by, n.own.byKey);
      bump(n);
      G$.Lore.persist();
      await done();
      return fill(w, n);
    }
    const r = await Net.send('req', { op: 'note', act: 'own', nid: id, own: v }).catch(err => ({ ok: false, text: err.message }));
    toast(r && r.ok ? 'Права сохранены' : (r && r.text) || 'Не сохранено', r && r.ok ? 'ok' : 'bad');
    return;
  }
  if (e.target.closest('[data-pndel]')) {
    if (
      !(await askOk(
        ctx.mode === 'gm' ? 'Удалить эту записку? Она уйдет в корзину, вернуть можно со всеми правами.' : 'Удалить эту записку?',
        'Удалить'
      ))
    )
      return;
    if (ctx.mode === 'gm') {
      const B = book(ctx.camp),
        p = gmNote(id);
      if (p) toTrash(B, p, '');
      dirty = false;
      close();
      return done();
    }
    const r = await Net.send('req', { op: 'note', act: 'del', nid: id }).catch(err => ({ ok: false, text: err.message }));
    if (r && r.ok) {
      dirty = false;
      close();
    } else toast((r && r.text) || 'Не удалено', 'bad');
    return;
  }
  if (e.target.closest('[data-pnhist]') && ctx.mode === 'gm') {
    const p = gmNote(id);
    if (!p) return;
    await flushNow();
    return LoreHist.open(book(ctx.camp), p, () => {
      const w2 = win();
      if (w2 && w2.dataset.nid === p.id) fill(w2, p);
      done();
    });
  }
  if (e.target.closest('[data-pnlore]') && ctx.mode === 'gm') {
    const B = book(ctx.camp),
      p = gmNote(id);
    if (!p) return;
    if (!(await askOk(`Перенести «${p.title || 'записку'}» в лор кампании? Игроки больше не увидят ее среди записок партии.`, 'Перенести')))
      return;
    await flushNow();
    delete p.own;
    delete p.rev;
    delete p.rh;
    delete p.nk;
    p.cat = B.cats.find(c => c === 'Заметки') || B.cats.find(c => c !== CAT) || 'Заметки';
    if (!B.cats.includes(p.cat)) B.cats.push(p.cat);
    // вложенные записки остаются записками: связь с перенесенной страницей снимается
    B.pages.forEach(x => x.parent === p.id && x.own && delete x.parent);
    delete p.parent;
    p.updated = new Date().toISOString();
    G$.Lore.persist();
    dirty = false;
    close();
    toast(`Перенесено в лор: раздел «${p.cat}»`);
    return done();
  }
});
document.addEventListener('input', e => {
  const w = e.target.closest && e.target.closest('.pn-win');
  if (!w || !(e.target.matches('[data-pnt]') || e.target.matches('.pn-ed'))) return;
  if (e.target.matches('[data-pnt]')) w.querySelector('.qw-nm').textContent = e.target.value || 'Записка';
  queue();
});
escLayer(win, () => close());

const PNotes = {
  CAT,
  canSee,
  canEdit,
  canOwn,
  notesOf,
  trashOf,
  // удаление записки из «Лора» ведущим: в корзину и сразу разослать игрокам
  trash: (B, p) => (toTrash(B, p, ''), done()),
  restore: (B, id) => fromTrash(B, id),
  forNet,
  apply,
  netSet,
  loadNet,
  whoAmI,
  panel,
  copyPanel,
  click,
  open: (id, campId, netp) => ((ctx = { camp: campId, mode: netp ? 'net' : 'gm' }), openNote(id)),
  close,
  flush: flushNow,
  // net.js: рассылка записок игрокам (loreTick); table-side.js: перерисовать вкладку «Журналы»
  onTick: fn => (tick = fn),
  onRedraw: fn => (redrawFn = fn),
  me: () => me,
  // для проверок и стола: разослать игрокам сейчас; копия записок у игрока
  push: () => (tick ? tick() : null),
  netList: () => net.list,
  uidOf: uid,
};
reg({ PNotes: () => PNotes });
export { PNotes };

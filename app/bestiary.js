import { G$, reg } from './reg.js';
import { esc, icon, toast, uid, clone, cleanHTML, askOk, escLayer } from './util.js';
import { Morph } from './ui-morph.js';
import { Secrets } from './lore-secrets.js';
import { PNotes } from './party-notes.js';
import { Chars, Net } from './data-io.js';
import { TS } from './table-state.js';
import { Bst } from './bestiary-net.js';
// Бестиарий и НПС на столе (вкладка «Журналы», по мотивам бестиария «Ведьмака 3»): слева группы с миниатюрами,
// в центре крупная картинка и «Уязвим к», справа название и описание.
// Записи — страницы лора (книга кампании и ее мир, поле bst; правила — bestiary-net.js), новой базы нет.
// Ведущий: создать, править (текст — окном записи лора), группы, что открыть игрокам по частям, источник для стола,
// «На стол» и перетаскивание на карту, экспорт и импорт файла. Тварь ставится новой копией (заготовка статиста,
// токен-образец или копия листа), НПС — токеном своего листа, один на игру. С токена — «В бестиарий».
// Игрок: открытое ведущим (копия книги кампании от ведущего, поле bst) и записи игроков — записки партии с nk 'bst'
// (права own, правка запросом с номером версии, как у записок: party-notes.js).
// VTT Workshop © Sardor Isakhodjaev

const W = () => document.querySelector('.bst-win');
const st = { sel: '', q: '', camp: '', mode: 'gm', fold: {}, box: { ed: false, pub: false }, grpEdit: false, draft: null };
const lore = () => G$.Lore;
const KIND = { beast: 'Существо', npc: 'НПС' };
const PART = { name: 'Название', img: 'Картинка', desc: 'Описание', vuln: 'Уязвимости' };

// ---------- данные ----------
function gmBooks() {
  const B = st.camp ? lore().book(st.camp) : null,
    S = B && B.parent ? lore().book(B.parent) : null;
  return { B, S };
}
// копия книги кампании у игрока (последняя полученная от ведущего)
function netBook() {
  const L = lore();
  if (!L || !L.books) return null;
  return (
    L.books()
      .map(b => L.book(b.id))
      .filter(b => b && b.net && b.kind === 'campaign')
      .sort((a, b) => (Number(b.net.t) || 0) - (Number(a.net.t) || 0))[0] || null
  );
}
const bo = p => (p.bst = p.bst || { kind: Bst.kindOf(p) });
// записи для окна: у ведущего — страницы, у игрока — открытое и записки-записи игроков
function entries() {
  if (st.mode === 'gm') {
    const { B, S } = gmBooks(),
      out = [];
    for (const bk of [B, S].filter(Boolean))
      for (const p of bk.pages || []) {
        if (!Bst.isEntry(p)) continue;
        const note = Bst.isNote(p),
          b = p.bst || {};
        out.push({
          id: p.id,
          p,
          bk,
          world: bk !== B,
          title: p.title || 'Без названия',
          kind: Bst.kindOf(p),
          grp: Bst.grpOf(p),
          img: p.img || '',
          vuln: Bst.vulnList(b.vuln),
          by: note ? p.own.by || '' : null,
          pub: note ? p.own.see !== 'own' : !!b.pub,
          ed: true,
        });
      }
    return out;
  }
  const nb = netBook(),
    me = PNotes.me(),
    out = (nb && Array.isArray(nb.bst) ? nb.bst : []).map(e => ({
      ...e,
      title: e.title || '',
      vuln: Bst.vulnList(e.vuln),
      by: null,
      ed: false,
    }));
  for (const n of PNotes.netList().filter(x => x.nk === 'bst')) {
    const b = n.bst || {};
    out.push({
      id: n.id,
      n,
      title: n.title || 'Без названия',
      kind: b.kind === 'npc' ? 'npc' : 'beast',
      grp: b.grp || Bst.PLAYER_GRP,
      img: '',
      html: n.html || '',
      vuln: Bst.vulnList(b.vuln),
      by: n.own ? n.own.by || '' : '',
      ed: st.mode === 'net' && me.live && PNotes.canEdit(n, me.name),
    });
  }
  return out;
}
const find = id => entries().find(e => e.id === id) || null;
// порядок групп: типы существ по алфавиту, затем НПС, записи игроков и «Прочие»
const LAST = [Bst.NPC_GRP, Bst.PLAYER_GRP, Bst.OTHER];
function groups(E) {
  const { B } = st.mode === 'gm' ? gmBooks() : { B: null },
    set = new Set(E.map(e => e.grp));
  if (B && B.bstG) Object.keys(B.bstG).forEach(g => set.add(g));
  return [...set].sort((a, b) => {
    const x = LAST.indexOf(a),
      y = LAST.indexOf(b);
    return x !== y ? x - y : a.localeCompare(b, 'ru');
  });
}
const persist = () => {
  lore().persist();
  // у ведущего в игре: игрокам — сразу (иначе через 5 секунд)
  if (PNotes.push) PNotes.push();
};

// уязвимости из черт GURPS и АвПП: Vulnerability (Свет ×2, Нечастая) → «Свет ×2»
const VULN = /^(?:School Vulnerability|Vulnerability|Уязвимость(?: к школе)?)\s*\(([^)]*)\)/i;
function traitsVuln(c) {
  const out = [];
  for (const t of (c && c.data && c.data.traits) || []) {
    // выключенная черта (GCS disabled) уязвимостью не считается
    if (!t || t.disabled || (t.gcs && t.gcs.disabled)) continue;
    const m = VULN.exec(String(t.name || '')) || VULN.exec(String(t.en || ''));
    if (!m && !/^(Vulnerability|Уязвимость)(?![\wа-я])/i.test(String(t.name || ''))) continue;
    // без скобок — только короткая первая часть заметки (не весь текст описания)
    const note = String(t.notes || t.local_notes || t.userdesc || '')
        .replace(/<[^>]+>/g, '')
        .split(/[,.;\n]/)[0]
        .trim(),
      raw = m ? m[1].split(',')[0] : note.length <= 40 ? note : '';
    let v = raw.replace(/(^|\s)[xх](\d)/i, '$1×$2').trim();
    // множитель из модификатора GCS (x2, x3, x4), если в названии его нет
    const mx = (t.mods || []).find(x => x && x.on !== false && /^[xх×]\s*\d$/i.test(String(x.name || '').trim()));
    if (v && mx && !/×\d/.test(v)) v += ' ×' + String(mx.name).trim().slice(-1);
    if (v && !out.some(x => x.t === v)) out.push({ t: v });
  }
  return out;
}
// предметы системы кампании для связи уязвимости с вещью (масла, яды и т. п.): название → значок и карточка
let itemsCache = { sys: '', L: [] };
async function itemsOf(sys) {
  if (!sys || !G$.Rules || !G$.Rules.elements) return [];
  if (itemsCache.sys === sys) return itemsCache.L;
  try {
    if (G$.Rules.load) await G$.Rules.load();
    const S = await api.sysGet(sys);
    const L = (G$.Rules.elements(S) || []).filter(e => e && e.type === 'item' && e.name);
    itemsCache = { sys, L: L.map(e => ({ name: e.name, img: e.img || e.icon || '' })) };
  } catch (e) {
    itemsCache = { sys, L: [] };
  }
  return itemsCache.L;
}
const campSys = () => {
  const { B } = st.mode === 'gm' ? gmBooks() : { B: netBook() };
  return (B && B.sys) || '';
};

// ---------- окно ----------
function close() {
  const w = W();
  if (w) w.remove();
}
function open(o = {}) {
  // o.mode — только для проверок (вид игрока без сети)
  st.mode = o.mode || (TS.netp ? (PNotes.me().live ? 'net' : 'copy') : 'gm');
  if (st.mode === 'gm') st.camp = o.camp || (TS.store && TS.store.camp) || st.camp || '';
  if (o.sel) st.sel = o.sel;
  let w = W();
  if (!w) {
    w = document.createElement('section');
    w.className = 'qwin bst-win';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', 'Бестиарий');
    const ww = Math.min(1120, innerWidth - 16),
      hh = Math.min(720, innerHeight - 16);
    w.style.cssText = `left:${Math.max(0, Math.round((innerWidth - ww) / 2))}px;top:${Math.max(0, Math.min(60, innerHeight - hh))}px;width:${ww}px;height:${hh}px;z-index:74`;
    w.innerHTML = `<header class="qw-h"><b class="qw-nm">${icon('u-builder-npc')}Бестиарий</b><small class="muted bst-sub"></small><span class="sp"></span><button type="button" class="x" data-bstx="1" title="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header><div class="qw-b bst-b"></div>`;
    document.body.appendChild(w);
    w.querySelector('.qw-h').addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button') || innerWidth < 700) return;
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
    w.addEventListener('click', onClick);
    w.addEventListener('change', onChange);
    w.addEventListener('input', onInput);
    w.addEventListener('dragstart', onDrag);
  }
  draw();
  return w;
}
const thumb = (img, cls = 'bst-th') =>
  img ? `<img class="${cls}" src="${esc(img)}" alt="" loading="lazy">` : `<span class="${cls} bst-noimg">${icon('u-token-npc')}</span>`;
function draw() {
  const w = W();
  if (!w) return;
  const { B } = st.mode === 'gm' ? gmBooks() : { B: null },
    gm = st.mode === 'gm';
  w.querySelector('.bst-sub').textContent = gm
    ? B
      ? B.name
      : ''
    : st.mode === 'net'
      ? 'открытое ведущим и записи игроков'
      : 'копия от ведущего, только чтение';
  const body = w.querySelector('.bst-b');
  if (gm && !B) {
    body.innerHTML = `<p class="muted bst-empty">Выбери кампанию стола (в списке сцен или настройках сцены): бестиарий — это существа и НПС ее лора и ее мира.</p>`;
    return;
  }
  const E = entries(),
    q = st.q.trim().toLowerCase(),
    vis = q ? E.filter(e => (e.title + ' ' + e.grp).toLowerCase().includes(q)) : E;
  if (!E.some(e => e.id === st.sel)) st.sel = (vis[0] || E[0] || {}).id || '';
  const G = groups(E).filter(g => !q || vis.some(e => e.grp === g));
  const tools = gm
    ? `<button type="button" class="btn sm" data-bstnew="beast">${icon('plus')}Существо</button><button type="button" class="btn ghost sm" data-bstnew="npc">${icon('plus')}НПС</button><button type="button" class="btn ghost sm${st.grpEdit ? ' on' : ''}" data-bstgrp="1" aria-pressed="${st.grpEdit}">${icon('u-folder')}Группы</button><button type="button" class="btn ghost sm" data-bstexp="1" title="Файл JSON: все записи, группы, картинки и что открыто игрокам. Его удобно читать и заполнять, импорт вернет без потерь">${icon('u-export')}Экспорт</button><button type="button" class="btn ghost sm" data-bstimp="1" title="Загрузить файл бестиария: новые записи добавятся, записи с тем же номером обновятся">${icon('u-import')}Импорт</button>`
    : st.mode === 'net'
      ? `<button type="button" class="btn sm" data-bstnew="beast" title="Своя запись: ее видят все игроки, править можешь ты">${icon('plus')}Запись</button>`
      : '';
  Morph.html(
    body,
    `<div class="row gap wrap bst-tool"><input type="search" data-bstq="1" value="${esc(st.q)}" placeholder="Найти существо или НПС" aria-label="Найти в бестиарии">${tools}</div>
    <div class="bst-main"><nav class="bst-l" aria-label="Группы бестиария">${st.grpEdit && gm ? grpEditor(B, E) : ''}${
      G.map(g => {
        const L = vis.filter(e => e.grp === g).sort((a, b) => a.title.localeCompare(b.title, 'ru')),
          shut = st.fold[g] === true;
        return `<details class="bst-g" data-bstgf="${esc(g)}"${shut ? '' : ' open'}><summary>${esc(g)} <small class="muted">${L.length}</small>${
          gm && !Bst.grpPub(B, g) ? `<span class="bst-hid" title="Группа скрыта от игроков">${icon('u-hide')}</span>` : ''
        }</summary><ul>${
          L.map(
            e =>
              `<li><button type="button" class="bst-row${e.id === st.sel ? ' on' : ''}" data-bstsel="${esc(e.id)}"${gm ? ' draggable="true"' : ''} aria-current="${e.id === st.sel}">${thumb(e.img)}<span>${esc(e.title)}</span>${
                gm && !e.pub ? `<i class="bst-hid" title="Игроки не видят">${icon('u-hide')}</i>` : ''
              }${e.by != null ? `<small class="muted">${esc(e.by || 'ведущий')}</small>` : ''}</button></li>`
          ).join('') || '<li class="muted small">В группе нет записей</li>'
        }</ul></details>`;
      }).join('') || `<p class="muted small">${q ? `Ничего не найдено по «${esc(st.q.trim())}».` : 'Записей нет.'}</p>`
    }</nav>${card(
      E.find(e => e.id === st.sel),
      B
    )}</div>`
  );
  // черновик новой записи игрока переживает любую перерисовку (новые данные от ведущего, поиск)
  const r = st.draft && !st.draft.id && body.querySelector('.bst-r');
  if (r) r.innerHTML = `<h3>Новая запись</h3>${draftForm()}`;
}
function grpEditor(B, E) {
  const G = groups(E);
  return `<section class="bst-ge" aria-label="Группы"><p class="small muted">Переименование меняет группу у всех ее записей. Скрытая группа не уходит игрокам целиком.</p>${G.map(
    g =>
      `<div class="row gap bst-ger"><input value="${esc(g)}" data-bstgren="${esc(g)}" aria-label="Название группы ${esc(g)}"><label class="chk small" title="Открыть группу игрокам"><input type="checkbox" data-bstgpub="${esc(g)}"${Bst.grpPub(B, g) ? ' checked' : ''}><span>игрокам</span></label></div>`
  ).join(
    ''
  )}<div class="row gap"><input data-bstgnew="1" placeholder="Новая группа" aria-label="Новая группа"><button type="button" class="btn ghost sm" data-bstgadd="1">${icon('plus')}Добавить</button></div></section>`;
}
// уязвимость: метка; связанная с предметом — значок и щелчок открывает карточку предмета в справочнике
const vulnChip = (v, i, gm) =>
  `<span class="bst-v">${
    v.item
      ? `<button type="button" class="bst-vi" data-bstitem="${i}" title="Карточка предмета «${esc(v.item.name)}»">${icon('u-potion')}${esc(v.t)}</button>`
      : `<span class="bst-vi">${icon('u-damage')}${esc(v.t)}</span>`
  }${gm ? `<button type="button" class="x" data-bstvx="${i}" title="Убрать" aria-label="Убрать уязвимость ${esc(v.t)}">×</button>` : ''}</span>`;
function card(e, B) {
  if (!e)
    return `<div class="bst-c"></div><article class="bst-r"><p class="muted">Выбери запись слева${st.mode === 'gm' ? ' или создай новую' : ''}.</p></article>`;
  const gm = st.mode === 'gm',
    vl = e.vuln || [];
  const center = `<div class="bst-c"><div class="bst-art"${gm ? ' draggable="true" data-bstdrag="1" title="Перетащи на карту стола"' : ''}>${thumb(e.img, 'bst-big')}</div>${
    vl.length || gm
      ? `<div class="bst-vl"><h4>Уязвим к</h4><div class="row gap wrap">${vl.map((v, i) => vulnChip(v, i, gm)).join('') || '<span class="muted small">не указано</span>'}</div></div>`
      : ''
  }${gm ? `<div class="row gap wrap bst-spawn"><button type="button" class="btn sm" data-bstspawn="1" title="${e.kind === 'npc' ? 'Токен листа НПС: один на игру' : 'Новая копия на сцене'} (или перетащи картинку на карту)">${icon('u-table')}На стол</button><small class="muted">${esc(srcWord(e))}</small></div>` : ''}</div>`;
  let html;
  if (gm) html = e.p ? Secrets.expand(e.p, 'gm') : '';
  else html = cleanHTML(e.html || '');
  const meta = `${esc(KIND[e.kind] || '')} · ${esc(e.grp)}${e.world ? ' · из мира' : ''}${e.by != null ? ' · автор: ' + esc(e.by || 'ведущий') : ''}`;
  return `${center}<article class="bst-r"><h3>${esc(e.title)}</h3><p class="small muted">${meta}</p>${gm ? gmTools(e, B) : e.ed ? `<p><button type="button" class="btn ghost sm" data-bstmine="1">${icon('u-edit')}Править</button></p>` : ''}${st.draft && st.draft.id === e.id ? draftForm() : ''}<div class="bst-txt rx rx-view lr-view">${html || '<p class="muted">Описания нет.</p>'}</div></article>`;
}
function srcWord(e) {
  const s = e.p && e.p.bst && e.p.bst.src;
  if (!s) return e.kind === 'npc' ? 'без листа: простой токен' : 'без заготовки: простой токен';
  if (s.k === 'mook') {
    const m = (TS.mooks || []).find(x => x.id === s.id);
    return m ? 'заготовка «' + m.name + '»' : 'заготовка удалена';
  }
  if (s.k === 'tok') return 'образец токена';
  if (s.k === 'char') return (e.kind === 'npc' ? 'лист НПС «' : 'копия листа «') + (charName(s.id) || 'персонаж') + '»';
  return '';
}
let roster = [];
const charName = id => (roster.find(c => c.id === id) || {}).name || '';
const loadRoster = () =>
  window.api && api.charList
    ? api
        .charList()
        .then(L => ((roster = (L || []).filter(c => !c.net)), draw()))
        .catch(() => {})
    : null;
function gmTools(e, B) {
  if (e.by != null) {
    // запись игрока: ведущий правит и решает, кто видит, — как у записки
    return `<div class="row gap wrap bst-gt"><button type="button" class="btn ghost sm" data-bstnote="1">${icon('u-edit')}Открыть записку</button></div>`;
  }
  const p = e.p,
    b = p.bst || {},
    sh = Bst.showOf(p),
    S = Secrets.count(p),
    src = b.src ? (b.src.k === 'tok' ? 'tok' : b.src.k + ':' + b.src.id) : '';
  const srcOpts = [
    ['', 'нет (простой токен)'],
    ...(b.src && b.src.k === 'tok' ? [['tok', 'образец токена']] : []),
    ...(TS.mooks || []).map(m => ['mook:' + m.id, 'заготовка: ' + m.name]),
    ...roster.map(c => ['char:' + c.id, 'лист: ' + (c.name || 'Без имени')]),
  ];
  const sec = S.all
    ? `<div class="bst-secs"><span class="small muted">Блоки описания (секреты страницы):</span>${Object.entries(p.secrets)
        .map(
          ([id, s], i) =>
            `<label class="chk small"><input type="checkbox" data-bstsec="${esc(id)}"${s.open ? ' checked' : ''}><span>${esc(
              (Bst.plain(s.html).slice(0, 60) || 'блок ' + (i + 1)) + (Bst.plain(s.html).length > 60 ? '…' : '')
            )}</span></label>`
        )
        .join('')}</div>`
    : '';
  return `<details class="bst-gt" data-bstbox="ed"${st.box.ed ? ' open' : ''}><summary>Настройки записи</summary><div class="grid2">
      <label class="f">Название<input data-bstf="title" value="${esc(p.title || '')}"></label>
      <label class="f">Вид<select data-bstf="kind"><option value="beast"${e.kind === 'beast' ? ' selected' : ''}>Существо</option><option value="npc"${e.kind === 'npc' ? ' selected' : ''}>НПС</option></select></label>
      <label class="f">Группа<input data-bstf="grp" list="bst-gl" value="${esc(b.grp || '')}" placeholder="${esc(Bst.autoGrp(p))} (сама)"></label>
      <label class="f">На стол ставится<select data-bstf="src">${srcOpts.map(([v, n]) => `<option value="${esc(v)}"${v === src ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    </div><datalist id="bst-gl">${groups(entries())
      .map(g => `<option value="${esc(g)}">`)
      .join('')}</datalist>
    <div class="row gap wrap"><button type="button" class="btn ghost sm" data-bstimg="1">${icon('u-image')}Картинка…</button>${p.img ? `<button type="button" class="btn ghost sm" data-bstimgx="1">Убрать картинку</button>` : ''}<button type="button" class="btn ghost sm" data-bstedit="1" title="Текст с секретами — окном записи лора">${icon('u-edit')}Править описание</button>${
      b.src && b.src.k === 'char'
        ? `<button type="button" class="btn ghost sm" data-bstvtr="1" title="Уязвимости из черт Vulnerability листа GURPS и АвПП">Уязвимости из листа</button>`
        : ''
    }</div>
    <div class="row gap bst-vadd"><input data-bstvin="1" list="bst-items" placeholder="Уязвим к: серебро, масло против призраков…" aria-label="Новая уязвимость"><button type="button" class="btn ghost sm" data-bstvadd="1">${icon('plus')}Добавить</button></div><datalist id="bst-items"></datalist>
    </details>
    <details class="bst-gt bst-pubbox" data-bstbox="pub"${st.box.pub ? ' open' : ''}><summary>Что видят игроки${b.pub ? '' : ' — запись скрыта'}</summary>
      <label class="chk"><input type="checkbox" data-bstpub="1"${b.pub ? ' checked' : ''}><span>Открыть запись игрокам${Bst.grpPub(B, e.grp) ? '' : ' (группа скрыта)'}</span></label>
      <div class="row gap wrap bst-parts">${Bst.SHOW.map(
        k =>
          `<label class="chk small"><input type="checkbox" data-bstsh="${k}"${sh[k] ? ' checked' : ''}${b.pub ? '' : ' disabled'}><span>${PART[k]}</span></label>`
      ).join('')}</div>${sec}${
        // запись бестиария (bst) уходит в «Лор» игроков по его правилам (net-lore.js, аудит 5, п. 3); страница без него — целиком
        e.world || p.gm
          ? ''
          : p.bst
            ? '<p class="small muted">В «Лоре» игроки видят эту страницу так же, как в бестиарии.</p>'
            : `<p class="small muted bst-warn">${icon('u-warning')}Эта страница кампании открыта игрокам в «Лоре» целиком. <button type="button" class="btn ghost sm" data-bstgmonly="1">Только ведущему в «Лоре»</button></p>`
      }</details>`;
}
const draftForm = () => {
  const d = st.draft;
  return `<div class="bst-draft"><label class="f">Название<input data-bstd="title" value="${esc(d.title)}"></label><label class="f">Группа<input data-bstd="grp" value="${esc(d.grp)}" placeholder="${esc(Bst.PLAYER_GRP)}"></label><label class="f">Уязвим к (через запятую)<input data-bstd="vuln" value="${esc(d.vuln)}"></label><label class="f">Описание<textarea data-bstd="text" rows="6">${esc(d.text)}</textarea></label><div class="row gap"><button type="button" class="btn sm" data-bstdsave="1">Сохранить</button><button type="button" class="btn ghost sm" data-bstdx="1">Отмена</button></div></div>`;
};

// ---------- действия ведущего ----------
function newEntry(kind, title, init = {}) {
  const { B } = gmBooks();
  if (!B) return null;
  const cat = kind === 'npc' ? Bst.NPC_CAT : Bst.BEAST_CAT;
  if (!(B.cats || []).includes(cat)) (B.cats = B.cats || []).push(cat);
  const p = lore().addPage(B.id, { title, cat, gm: true });
  p.bst = { kind, vuln: [], ...init };
  if (init.img) {
    p.img = init.img;
    delete p.bst.img;
  }
  persist();
  return p;
}
const pageOf = id => {
  const e = find(id);
  return e && e.p ? e : null;
};
async function spawn(id, at) {
  const T = G$.Table && G$.Table.kit,
    e = pageOf(id);
  if (!e) return;
  if (!T || !TS.sc || !TS.root || !TS.root.isConnected || TS.netp)
    return toast('Открой стол ведущего: запись ставится на его текущую сцену', 'bad');
  const p = e.p,
    s = (p.bst || {}).src;
  at = at || T.viewCenter();
  if (s && s.k === 'mook') {
    const m = (TS.mooks || []).find(x => x.id === s.id);
    if (!m) return toast('Заготовки этой записи больше нет: выбери другую в «На стол ставится»', 'bad');
    const tok = clone(m.tok);
    if (!tok.img && p.img) tok.img = p.img;
    return T.multi.addMooks(1, at, { ...m, tok });
  }
  if (s && s.k === 'tok') {
    const tok = clone(s.tok || {});
    if (!tok.img && p.img) tok.img = p.img;
    return T.multi.addMooks(1, at, { id: 'bst:' + p.id, name: p.title || 'Существо', tok });
  }
  if (s && s.k === 'char') {
    const on = [];
    for (const sc of TS.store.scenes || []) for (const t of sc.tokens || []) if (t.charId === s.id) on.push([sc, t]);
    if (e.kind === 'npc') {
      // НПС один на игру: уже на этой сцене — выбрать; на другой — перенести сюда с согласия ведущего
      const here = on.find(([sc]) => sc === TS.sc);
      if (here) {
        TS.sel = here[1];
        if (T.centerOn) T.centerOn(here[1]);
        T.panel();
        T.draw();
        return toast(`«${here[1].name}» уже на этой сцене`);
      }
      if (on.length && !(await askOk(`«${p.title}» стоит на сцене «${on[0][0].name}». Перенести токен на эту сцену?`, 'Перенести'))) return;
      // со старых сцен убираем только после того, как новый токен встал (иначе НПС пропал бы совсем)
      const r = await T.multi.dropAdd(s.id, '', at[0], at[1]),
        placed = (TS.sc.tokens || []).some(t => t.charId === s.id && !on.some(([, o]) => o === t));
      if (placed) for (const [sc, t] of on) sc.tokens = sc.tokens.filter(x => x !== t);
      if (placed && on.length) {
        if (T.save) T.save();
        T.draw();
      }
      return r;
    }
    // тварь с листа: первый раз — сам лист, дальше — копия листа с номером
    if (!on.length) return T.multi.dropAdd(s.id, '', at[0], at[1]);
    const c = await api.charLoad(s.id);
    if (!c) return toast('Лист не найден', 'bad');
    const cp = clone(c),
      used = new Set(roster.map(x => x.name));
    cp.id = uid();
    cp.npc = true;
    let n = 2;
    while (used.has(`${c.name} ${n}`)) n++;
    cp.name = `${c.name} ${n}`;
    cp.tags = [...new Set([...(c.tags || []), 'Копия из бестиария'])];
    await Chars.save(cp, 'bestiary');
    roster.push({ id: cp.id, name: cp.name });
    if (TS.roster) TS.roster.push({ id: cp.id, name: cp.name, campId: cp.campId, campaign: cp.campaign });
    return T.multi.dropAdd(cp.id, '', at[0], at[1]);
  }
  return T.addToken({ name: p.title || 'Существо', img: p.img || '', size: 1 }, at);
}
// токен со стола → запись бестиария (кнопка «В бестиарий» в панели токена)
async function fromToken(t) {
  if (!t) return;
  st.mode = 'gm';
  st.camp = (TS.store && TS.store.camp) || st.camp;
  const { B } = gmBooks();
  if (!B) return toast('Выбери кампанию стола: бестиарий хранится в ее лоре', 'bad');
  const E = entries(),
    T = G$.Table && G$.Table.kit;
  if (t.charId) {
    const have = E.find(e => e.p && e.p.bst && e.p.bst.src && e.p.bst.src.k === 'char' && e.p.bst.src.id === t.charId);
    if (have) return open({ sel: have.id });
    const c = (await api.charLoad(t.charId)) || { name: t.name };
    const kind = c.npc && (c.tags || []).includes('Враг') ? 'beast' : 'npc';
    const p = newEntry(kind, c.name || t.name || 'Без имени', {
      src: { k: 'char', id: t.charId },
      vuln: traitsVuln(c),
      img: t.img || c.portrait || '',
    });
    if (!roster.some(x => x.id === t.charId)) roster.push({ id: t.charId, name: c.name });
    toast(`«${p.title}» в бестиарии`);
    return open({ sel: p.id });
  }
  let m = t.from && (TS.mooks || []).find(x => x.id === t.from);
  if (!m && T && T.multi) {
    T.multi.saveMook(t);
    m = T.multi.findMook(String(t.name || '').replace(/\s*\d+$/, ''));
  }
  const have = m && E.find(e => e.p && e.p.bst && e.p.bst.src && e.p.bst.src.k === 'mook' && e.p.bst.src.id === m.id);
  if (have) return open({ sel: have.id });
  const p = newEntry('beast', (m && m.name) || t.name || 'Существо', {
    src: m ? { k: 'mook', id: m.id } : { k: 'tok', tok: { size: t.size || 1, img: t.img || '' } },
    img: t.img || '',
  });
  if (Array.isArray(t.tags) && t.tags.length) p.tags = [...new Set([...(p.tags || []), ...t.tags])];
  persist();
  toast(`«${p.title}» в бестиарии`);
  return open({ sel: p.id });
}

// ---------- экспорт и импорт ----------
const FORMAT = 'vtt-bestiary';
const ABOUT =
  'Бестиарий VTT Workshop. entries — записи: title (название), kind (beast — существо, npc — НПС), group (группа; пусто — сама по типу), ' +
  'html (описание; блоки-секреты — <div data-secret="id"></div>, их текст в secrets[id].html, open — открыт игрокам), text (простой текст вместо html для новых записей), ' +
  'vuln (уязвимости: t — метка, item.name — предмет справочника), img (картинка: data:image/…, vttimg:// или путь внутри приложения), src (что ставить на стол: mook — заготовка, char — лист, tok — образец токена), ' +
  'pub (открыта игрокам), show (части для игроков: name, img, desc, vuln), gm (страница лора только ведущему), book (camp — кампания, world — мир), id (совпал — запись обновится, нет — добавится). ' +
  'groups — группы кампании и открыты ли они игрокам (pub).';
function exportData() {
  const { B, S } = gmBooks();
  const E = entries().filter(e => e.p);
  return {
    format: FORMAT,
    v: 1,
    about: ABOUT,
    camp: { id: B.id, name: B.name, sys: B.sys || '' },
    groups: groups(E).map(g => ({ name: g, pub: Bst.grpPub(B, g) })),
    entries: E.map(e => {
      const p = e.p,
        b = p.bst || {};
      const o = {
        id: p.id,
        book: e.bk === S ? 'world' : 'camp',
        kind: e.kind,
        title: p.title || '',
        group: b.grp || '',
        cat: p.cat || '',
        tags: p.tags || [],
        html: p.html || '',
        vuln: Bst.vulnList(b.vuln),
        img: p.img || '',
        pub: !!b.pub,
        show: Bst.showOf(p),
        gm: !!p.gm,
      };
      if (p.secrets) o.secrets = clone(p.secrets);
      if (b.src) o.src = clone(b.src);
      if (e.by != null) o.by = e.by;
      return o;
    }),
  };
}
async function exportFile() {
  const d = exportData(),
    name = `Бестиарий ${d.camp.name || ''}`.trim().replace(/[\\/:*?"<>|]+/g, ' ') + '.json';
  const f = await api.saveText(name, JSON.stringify(d, null, 1), G$.SaveDirs ? G$.SaveDirs.where('lore') : null);
  if (f) toast(`Бестиарий сохранен: записей ${d.entries.length}`);
  return f;
}
// предел файла бестиария для импорта (символов текста)
const IMP_MAX = 20 * 1048576;
// картинка записи: из данных, из файла картинок приложения (vttimg://) или из папки приложения (комплектные книги)
const IMG_OK = /^(data:image\/|vttimg:\/\/|[\w\-/]+\.(png|jpe?g|webp|gif|svg)$)/i;
// проверка файла: ошибки по записям, сами записи без лишних полей
function checkData(d) {
  const err = [];
  if (!d || typeof d !== 'object' || d.format !== FORMAT)
    return { err: ['это не файл бестиария (нет format: "vtt-bestiary")'], warn: [], L: [], G: [] };
  const L = [],
    warn = [],
    seen = new Set();
  (Array.isArray(d.entries) ? d.entries : []).forEach((x, i) => {
    const n = `запись ${i + 1}`;
    if (!x || typeof x !== 'object') return err.push(n + ': не объект');
    if (typeof x.title !== 'string' || !x.title.trim()) return err.push(n + ': нет названия');
    if (x.html != null && typeof x.html !== 'string') return err.push(`«${x.title}»: html не строка`);
    if (x.img && !(typeof x.img === 'string' && IMG_OK.test(x.img) && !x.img.includes('..')))
      return err.push(`«${x.title}»: картинка не data:image, не vttimg:// и не файл приложения`);
    const src =
      x.src && typeof x.src === 'object' && ['mook', 'char', 'tok'].includes(x.src.k)
        ? x.src.k === 'tok'
          ? { k: 'tok', tok: tokOf(x.src.tok) }
          : { k: x.src.k, id: String(x.src.id || '') }
        : null;
    const secrets = {};
    if (x.secrets && typeof x.secrets === 'object')
      for (const [k, s] of Object.entries(x.secrets))
        if (s && typeof s.html === 'string') secrets[k] = { html: cleanHTML(s.html), open: !!s.open, ...(s.t ? { t: String(s.t) } : {}) };
    // повтор id внутри файла: вторая запись не затирает первую, а добавится новой
    let id = typeof x.id === 'string' ? x.id : '';
    if (id && seen.has(id)) {
      warn.push(`«${x.title.trim()}»: тот же id, что у записи выше, — добавится новой записью`);
      id = '';
    }
    if (id) seen.add(id);
    L.push({
      id,
      world: x.book === 'world',
      kind: x.kind === 'npc' ? 'npc' : 'beast',
      title: x.title.trim().slice(0, 200),
      grp: typeof x.group === 'string' ? x.group.trim().slice(0, 60) : '',
      cat: typeof x.cat === 'string' ? x.cat : '',
      tags: Array.isArray(x.tags) ? x.tags.filter(t => typeof t === 'string').slice(0, 30) : [],
      html:
        typeof x.html === 'string'
          ? cleanHTML(x.html)
          : typeof x.text === 'string'
            ? x.text
                .split(/\n{2,}/)
                .map(t => '<p>' + esc(t).replace(/\n/g, '<br>') + '</p>')
                .join('')
            : null,
      secrets: Object.keys(secrets).length ? secrets : null,
      vuln: Bst.vulnList(x.vuln),
      img: typeof x.img === 'string' ? x.img : '',
      src,
      pub: !!x.pub,
      show: Object.fromEntries(Bst.SHOW.map(k => [k, !(x.show && x.show[k] === false)])),
      gm: x.gm !== false,
    });
  });
  const G = (Array.isArray(d.groups) ? d.groups : [])
    .filter(g => g && typeof g.name === 'string' && g.name.trim())
    .map(g => ({ name: g.name.trim().slice(0, 60), pub: g.pub !== false }));
  return { err, warn, L, G };
}
// токен заготовки из файла: только размер, картинка и метки (не номер листа, не хиты и не прочее)
function tokOf(t) {
  const o = {};
  if (!t || typeof t !== 'object') return o;
  const n = Number(t.size);
  if (Number.isFinite(n) && n > 0) o.size = Math.min(20, n);
  if (typeof t.img === 'string' && IMG_OK.test(t.img) && !t.img.includes('..')) o.img = t.img;
  if (Array.isArray(t.tags)) o.tags = t.tags.filter(x => typeof x === 'string').slice(0, 30);
  return o;
}
// все id страниц лора во всех книгах: новая запись не должна взять чужой id (история версий хранится по id страницы)
function allIds() {
  const Lo = lore(),
    out = new Set();
  for (const b of (Lo.books && Lo.books()) || []) for (const q of ((Lo.book && Lo.book(b.id)) || {}).pages || []) out.add(q.id);
  return out;
}
// применить проверенный файл: { add, upd } — сколько добавлено и обновлено
function applyData(chk) {
  const { B, S } = gmBooks(),
    all = [B, S].filter(Boolean);
  let add = 0,
    upd = 0;
  const taken = allIds();
  for (const x of chk.L) {
    let p = null,
      bk = null;
    if (x.id)
      for (const b of all) {
        const f = (b.pages || []).find(q => q.id === x.id);
        if (f) ((p = f), (bk = b));
      }
    if (p && Bst.isNote(p)) {
      // запись игрока: текст и поля, права остаются
      p.title = x.title;
      if (x.html != null) p.html = x.html;
      p.bst = { kind: x.kind, grp: x.grp, vuln: x.vuln };
      upd++;
      continue;
    }
    if (!p) {
      bk = x.world && S ? S : B;
      const cat = x.cat || (x.kind === 'npc' ? Bst.NPC_CAT : Bst.BEAST_CAT);
      if (!(bk.cats || []).includes(cat)) (bk.cats = bk.cats || []).push(cat);
      p = lore().addPage(bk.id, { title: x.title, cat });
      // id из файла — только если он не занят ни в одной книге; иначе остается новый id страницы
      if (x.id && !taken.has(x.id)) p.id = x.id;
      taken.add(p.id);
      add++;
    } else upd++;
    p.title = x.title;
    if (x.cat) p.cat = x.cat;
    if (x.tags.length) p.tags = x.tags;
    if (x.html != null) p.html = x.html;
    if (x.secrets) p.secrets = x.secrets;
    else if (x.html != null) delete p.secrets;
    if (x.img) p.img = x.img;
    p.gm = x.gm;
    // в файле нет «На стол ставится» — прежняя связь записи остается
    const src0 = p.bst && p.bst.src;
    p.bst = { kind: x.kind, vuln: x.vuln, pub: x.pub, show: x.show };
    if (x.grp) p.bst.grp = x.grp;
    if (x.src || src0) p.bst.src = x.src || src0;
    p.updated = new Date().toISOString();
  }
  B.bstG = B.bstG || {};
  for (const g of chk.G) B.bstG[g.name] = { pub: g.pub };
  persist();
  return { add, upd };
}
async function importFile() {
  const f = await api.openText(['json'], 'Файл бестиария');
  if (!f || !f.text) return;
  // большой файл не разбираем: JSON.parse на сотнях мегабайт подвешивает окно
  if (f.text.length > IMP_MAX)
    return toast(
      `Файл бестиария слишком большой: ${Math.round(f.text.length / 1048576)} МБ, можно не больше ${IMP_MAX / 1048576} МБ`,
      'bad'
    );
  let d;
  try {
    d = JSON.parse(f.text);
  } catch (e) {
    return toast('Файл не читается как JSON: ' + e.message, 'bad');
  }
  const chk = checkData(d);
  if (!chk.L.length) return toast('В файле нет записей' + (chk.err.length ? ': ' + chk.err.slice(0, 3).join('; ') : ''), 'bad');
  const { B, S } = gmBooks(),
    ids = new Set([B, S].filter(Boolean).flatMap(b => (b.pages || []).map(p => p.id))),
    upd = chk.L.filter(x => x.id && ids.has(x.id)).length;
  const msg = `Загрузить бестиарий «${f.name}»? Новых записей: ${chk.L.length - upd}, обновятся: ${upd}${chk.err.length ? `, пропущено с ошибками: ${chk.err.length} (${chk.err.slice(0, 3).join('; ')})` : ''}${chk.warn.length ? `. Внимание: ${chk.warn.slice(0, 3).join('; ')}` : ''}.`;
  if (!(await askOk(msg, 'Загрузить'))) return;
  const r = applyData(chk);
  toast(`Бестиарий загружен: добавлено ${r.add}, обновлено ${r.upd}`);
  draw();
}

// ---------- события ----------
async function onClick(ev) {
  const b = ev.target.closest('button, summary');
  if (!b) return;
  const d = b.dataset;
  if (b.tagName === 'SUMMARY') {
    const g = b.parentElement.dataset.bstgf;
    if (g != null) st.fold[g] = b.parentElement.open;
    const k = b.parentElement.dataset.bstbox;
    if (k) st.box[k] = !b.parentElement.open;
    return;
  }
  if (d.bstx) return close();
  if (d.bstsel) {
    st.sel = d.bstsel;
    st.draft = null;
    return draw();
  }
  if (d.bstgrp) {
    st.grpEdit = !st.grpEdit;
    return draw();
  }
  if (d.bstexp) return exportFile();
  if (d.bstimp) return importFile();
  const e = find(st.sel);
  if (d.bstnew) {
    if (st.mode === 'gm') {
      const p = newEntry(d.bstnew, d.bstnew === 'npc' ? 'Новый НПС' : 'Новое существо');
      if (p) st.sel = p.id;
      st.box.ed = true;
      return draw();
    }
    // повторная «Запись» не стирает начатый черновик
    if (!st.draft || st.draft.id) st.draft = { id: '', title: '', grp: '', vuln: '', text: '' };
    st.sel = '';
    return draw();
  }
  if (d.bstitem && e) {
    const v = e.vuln[Number(d.bstitem)];
    if (v && v.item && G$.Rules) G$.Rules.compendium(v.item.name, '', v.item.sys ? { sys: v.item.sys } : {});
    return;
  }
  if (d.bstmine && e) {
    st.draft = {
      id: e.id,
      title: e.title,
      grp: e.grp === Bst.PLAYER_GRP ? '' : e.grp,
      vuln: e.vuln.map(v => v.t).join(', '),
      text: Bst.plain(e.html),
    };
    return draw();
  }
  if (d.bstdx) {
    st.draft = null;
    return draw();
  }
  if (d.bstdsave) return saveDraft();
  if (st.mode !== 'gm' || !e) return;
  if (d.bstnote) return PNotes.open(e.id, st.camp, false);
  const p = e.p;
  if (!p) return;
  if (d.bstspawn) return spawn(e.id);
  if (d.bstedit) return lore().openWindow({ book: e.bk.id, id: p.id });
  if (d.bstimg) {
    const img = await api.imgPick({ ref: true });
    if (!img) return;
    p.img = img;
    persist();
    return draw();
  }
  if (d.bstimgx) {
    delete p.img;
    persist();
    return draw();
  }
  if (d.bstvx != null) {
    const b0 = bo(p);
    b0.vuln = Bst.vulnList(b0.vuln).filter((_, i) => i !== Number(d.bstvx));
    persist();
    return draw();
  }
  if (d.bstvadd) return addVuln(p);
  if (d.bstvtr) {
    const c = await api.charLoad(p.bst.src.id);
    const L = traitsVuln(c),
      b0 = bo(p),
      have = Bst.vulnList(b0.vuln);
    const add = L.filter(v => !have.some(x => x.t === v.t));
    b0.vuln = [...have, ...add];
    persist();
    draw();
    return toast(
      L.length ? `Из листа: ${add.length ? add.map(v => v.t).join(', ') : 'все уже есть'}` : 'В листе нет черт Vulnerability',
      L.length ? '' : 'bad'
    );
  }
  if (d.bstgmonly) {
    p.gm = true;
    persist();
    return draw();
  }
  if (d.bstgadd) {
    const inp = W().querySelector('[data-bstgnew]'),
      n = inp && inp.value.trim();
    if (!n) return;
    const { B } = gmBooks();
    B.bstG = B.bstG || {};
    B.bstG[n] = B.bstG[n] || { pub: true };
    persist();
    return draw();
  }
}
async function addVuln(p) {
  const inp = W().querySelector('[data-bstvin]'),
    t = inp && inp.value.trim();
  if (!t) return;
  const b0 = bo(p),
    L = Bst.vulnList(b0.vuln),
    items = await itemsOf(campSys()),
    it = items.find(x => x.name.toLowerCase() === t.toLowerCase());
  if (!L.some(v => v.t.toLowerCase() === t.toLowerCase())) L.push(it ? { t, item: { name: it.name, sys: campSys() } } : { t });
  b0.vuln = L;
  persist();
  draw();
  const n = W().querySelector('[data-bstvin]');
  if (n) n.focus();
}
function onChange(ev) {
  const t = ev.target,
    d = t.dataset;
  if (d.bstgren != null) {
    const old = d.bstgren,
      nw = t.value.trim();
    if (!nw || nw === old) return;
    const { B } = gmBooks();
    for (const e of entries()) {
      if (e.grp !== old || !e.p) continue;
      if (Bst.isNote(e.p)) e.p.bst = { ...(e.p.bst || {}), grp: nw };
      else bo(e.p).grp = nw;
    }
    if (B.bstG && B.bstG[old]) {
      B.bstG[nw] = B.bstG[old];
      delete B.bstG[old];
    }
    if (st.fold[old] != null) st.fold[nw] = st.fold[old];
    persist();
    return draw();
  }
  if (d.bstgpub != null) {
    const { B } = gmBooks();
    B.bstG = B.bstG || {};
    B.bstG[d.bstgpub] = { ...(B.bstG[d.bstgpub] || {}), pub: t.checked };
    persist();
    return draw();
  }
  const e = find(st.sel),
    p = e && e.p;
  if (st.mode !== 'gm' || !p) return;
  if (d.bstf) {
    const b0 = bo(p);
    if (d.bstf === 'title') p.title = t.value.trim() || p.title;
    if (d.bstf === 'kind') b0.kind = t.value === 'npc' ? 'npc' : 'beast';
    if (d.bstf === 'grp') {
      if (t.value.trim()) b0.grp = t.value.trim().slice(0, 60);
      else delete b0.grp;
    }
    if (d.bstf === 'src') {
      const [k, id] = t.value.split(':');
      if (!t.value) delete b0.src;
      else if (k !== 'tok') b0.src = { k, id };
    }
    p.updated = new Date().toISOString();
    persist();
    return draw();
  }
  if (d.bstpub) {
    bo(p).pub = t.checked;
    persist();
    return draw();
  }
  if (d.bstsh) {
    const b0 = bo(p);
    b0.show = { ...Bst.showOf(p), [d.bstsh]: t.checked };
    persist();
    return draw();
  }
  if (d.bstsec) {
    Secrets.setOpen(p, d.bstsec, t.checked);
    persist();
    return draw();
  }
}
let itemsT = 0;
function onInput(ev) {
  const t = ev.target;
  if (t.dataset.bstq) {
    st.q = t.value;
    const pos = t.selectionStart;
    draw();
    const n = W().querySelector('[data-bstq]');
    if (n) (n.focus(), n.setSelectionRange(pos, pos));
    return;
  }
  if (t.dataset.bstd && st.draft) st.draft[t.dataset.bstd] = t.value;
  if (t.dataset.bstvin) {
    clearTimeout(itemsT);
    itemsT = setTimeout(async () => {
      const q = t.value.trim().toLowerCase(),
        dl = W() && W().querySelector('#bst-items');
      if (!dl || q.length < 2) return;
      const L = (await itemsOf(campSys())).filter(x => x.name.toLowerCase().includes(q)).slice(0, 30);
      dl.innerHTML = L.map(x => `<option value="${esc(x.name)}">`).join('');
    }, 200);
  }
}
function onDrag(ev) {
  if (st.mode !== 'gm' || !ev.dataTransfer) return;
  const r = ev.target.closest && ev.target.closest('[data-bstsel], [data-bstdrag]');
  if (!r) return;
  const id = r.dataset.bstsel || st.sel;
  ev.dataTransfer.setData('text/vtt-bst', id);
  ev.dataTransfer.effectAllowed = 'copy';
}
// игрок: своя запись — новая или правка, запросом ведущему (party-notes.js apply); форму новой рисует draw()
async function saveDraft() {
  const d = st.draft;
  if (!d || !d.title.trim()) return toast('Нужно название', 'bad');
  const bst = {
      kind: 'beast',
      grp: d.grp.trim(),
      vuln: d.vuln
        .split(',')
        .map(t => ({ t: t.trim() }))
        .filter(v => v.t),
    },
    html = d.text
      .split(/\n{2,}/)
      .map(t => '<p>' + esc(t).replace(/\n/g, '<br>') + '</p>')
      .join('');
  const n = d.id && PNotes.netList().find(x => x.id === d.id);
  const q = n
    ? { op: 'note', act: 'put', nid: n.id, base: n.rev, title: d.title.trim(), html, bst }
    : { op: 'note', act: 'new', nk: 'bst', title: d.title.trim(), html, bst, own: { see: 'all', edit: 'own' } };
  const r = await Promise.resolve(Net.send('req', q)).catch(err => ({ ok: false, text: err.message }));
  const res = r && typeof r === 'object' ? r : { ok: false, text: 'Нет связи с ведущим' };
  if (!res.ok) return toast(res.text || 'Не сохранено', 'bad');
  st.draft = null;
  if (res.nid) st.sel = res.nid;
  toast('Запись сохранена: ведущий разошлет ее игрокам');
  draw();
}

// ---------- стол: перетаскивание на карту, кнопки в панелях ----------
if (typeof document !== 'undefined') {
  document.addEventListener(
    'dragover',
    e => {
      if (e.dataTransfer && [...e.dataTransfer.types].includes('text/vtt-bst') && e.target.closest && e.target.closest('.tb-cv'))
        e.preventDefault();
    },
    true
  );
  document.addEventListener(
    'drop',
    e => {
      const id = e.dataTransfer && e.dataTransfer.getData('text/vtt-bst');
      if (!id || !e.target.closest || !e.target.closest('.tb-cv') || !TS.cv) return;
      e.preventDefault();
      e.stopPropagation();
      const r = TS.cv.getBoundingClientRect();
      spawn(id, [(e.clientX - r.left - TS.view.x) / TS.view.s, (e.clientY - r.top - TS.view.y) / TS.view.s]);
    },
    true
  );
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-bstopen], [data-bstfrom]');
    if (!b) return;
    if (b.dataset.bstfrom) return fromToken(TS.sel);
    loadRoster();
    open();
  });
  escLayer(W, close);
}
// перерисовать открытое окно: игроку пришла новая копия лора или записки, ведущий поправил лор
const redraw = () => W() && draw();
let lastK = '';
setInterval(() => {
  const w = W();
  if (!w || w.contains(document.activeElement)) return;
  const k = JSON.stringify(
    entries().map(e => [e.id, e.title, e.grp, e.img ? e.img.length : 0, e.pub, (e.vuln || []).length, e.p ? e.p.updated : e.updated])
  );
  if (k !== lastK) {
    lastK = k;
    draw();
  }
}, 1500);

const Bestiary = {
  open: o => (loadRoster(), open(o)),
  close,
  redraw,
  spawn,
  fromToken,
  traitsVuln,
  exportData,
  checkData,
  applyData,
  entries,
  st,
};
reg({ Bestiary: () => Bestiary });
export { Bestiary };

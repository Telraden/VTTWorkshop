import { G$, reg } from './reg.js';
import { HTM, $, askText, esc, icon, toast, uid } from './util.js';
import { Morph } from './ui-morph.js';
import { Lore } from './lore.js';
import { makeGraph } from './chron-graph.js';
import { makeViews } from './chron-views.js';
import { makeEvents } from './chron-events.js';
import { makeClues } from './chron-clues.js';
import { Clocks, makePlay } from './chron-play.js';
import { Chars } from './data-io.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Chron: () => Chron });
// Хроника кампании (по мотивам GhoulApp): сессии и итоги, таймлайн, персонажи игроков и НИП (облики, скрытые от игроков),
// связи с типами и картой связей, иерархия организаций, команды, услуги и долги. Данные лежат в книге кампании (лор).
// У персонажа — вкладка «Хроника»: облики, связи, вехи жизни, свой таймлайн, услуги.
// VTT Workshop © Sardor Isakhodjaev
const Chron = (() => {
  const SECS = [
    ['over', 'Обзор', 'journal'],
    ['sess', 'Сессии и итоги', 'texts'],
    ['time', 'Хронология', 'initiative'],
    ['cast', 'Персонажи и НИП', 'character'],
    ['rels', 'Связи', 'vision'],
    ['hier', 'Иерархия', 'template'],
    ['crews', 'Команды', 'package'],
    ['favs', 'Услуги и долги', 'shield'],
    ['plan', 'Доска ведущего', 'template'],
    ['lines', 'Границы (линии и завесы)', 'close'],
    ['gen', 'Генераторы', 'dice'],
    ['play', 'Оракул и часы', 'u-oracle'],
  ];
  // типы связей: категория, цвет, направленная ли (a → b)
  const RT = {
    parent: ['Кровь и род', 'Родитель → ребенок', '#c9a0ff', 1],
    sibling: ['Кровь и род', 'Брат или сестра', '#c9a0ff', 0],
    spouse: ['Кровь и род', 'Супруги', '#c9a0ff', 0],
    kin: ['Кровь и род', 'Родня', '#c9a0ff', 0],
    mentor: ['Кровь и род', 'Наставник → ученик', '#9b8cff', 1],
    lord: ['Верность и власть', 'Господин → слуга', '#7c8cff', 1],
    patron: ['Верность и власть', 'Покровитель → подопечный', '#7c8cff', 1],
    ally: ['Верность и власть', 'Союзник', '#4cc98a', 0],
    member: ['Верность и власть', 'Соратник', '#34d6c8', 0],
    employer: ['Верность и власть', 'Наниматель → работник', '#7c8cff', 1],
    friend: ['Чувства', 'Друг', '#4cc98a', 0],
    love: ['Чувства', 'Любовь', '#ff7ab6', 0],
    rival: ['Чувства', 'Соперник', '#8fb8ff', 0],
    distrust: ['Чувства', 'Недоверие', '#8fb8ff', 0],
    fear: ['Чувства', 'Страх', '#8fb8ff', 1],
    enemy: ['Чувства', 'Враг', '#ef4a5f', 0],
    knows: ['Прочее', 'Знакомы', '#9fb3bf', 0],
    related: ['Прочее', 'Связаны', '#9fb3bf', 0],
  };
  // роль другого в направленной связи: «Господин → слуга» — для слуги другой это «Господин»
  const role = (T, meA) => (T[3] ? T[1].split(' → ')[meA ? 1 : 0] : T[1]);
  const LV = { trivial: 'Мелкая', minor: 'Малая', major: 'Крупная', life: 'Жизнь' },
    FS = { open: 'Открыта', called: 'Востребована', settled: 'Закрыта', disputed: 'Спорная', void: 'Недействительна' };
  const SS = { planned: 'Запланирована', playing: 'Идет', played: 'Сыграна' };
  const NS = { alive: 'Жив', dead: 'Мертв', missing: 'Пропал', unknown: 'Неизвестно' };
  const LIFE = [
    'Рождение',
    'Детство',
    'Посвящение',
    'Вступление в организацию',
    'Обучение',
    'Встреча',
    'Клятва',
    'Ранение',
    'Потеря',
    'Проклятие',
    'Превращение',
    'Смерть',
    'Возвращение',
    'Свое',
  ];
  let B = null,
    C = [],
    sec = 'over',
    st = { cur: null, q: '', rf: '', tf: '', edit: null };
  const D = () => {
    const d = (B.chron = B.chron || {});
    ['npcs', 'rels', 'orgs', 'crews', 'favs', 'sess', 'events', 'threads', 'notes', 'lines', 'gens', 'oracle', 'clocks'].forEach(
      k => (d[k] = d[k] || [])
    );
    d.pos = d.pos || {};
    return d;
  };
  const save = () => Lore.save();
  const now = () => new Date().toISOString();
  // сущности: персонажи игроков (c:), НИП (n:), команды (g:)
  function ents() {
    const d = D();
    return [
      ...C.map(c => ({
        ref: 'c:' + c.id,
        name: c.name || 'Без имени',
        img: look(c).img || c.portrait || '',
        kind: 'pc',
        sub: 'Персонаж игрока',
        x: c,
      })),
      // копия от ведущего: персонажи других игроков (их файлов у этого игрока нет) — по именам из копии
      ...(d.pcs || [])
        .filter(p => !C.some(c => c.id === p.id))
        .map(p => ({ ref: 'c:' + p.id, name: p.name || 'Без имени', img: '', kind: 'pc', sub: 'Персонаж игрока', x: p })),
      ...d.npcs.map(n => ({
        ref: 'n:' + n.id,
        name: n.name || 'Без имени',
        img: look(n).img || '',
        kind: 'npc',
        sub: [n.role, n.faction].filter(Boolean).join(' · ') || NK[n.nk] || 'НИП',
        gm: n.gm,
        x: n,
      })),
      ...d.crews.map(g => ({ ref: 'g:' + g.id, name: g.name, img: g.img || '', kind: 'crew', sub: 'Команда', x: g })),
      ...pageEnts(d),
    ];
  }
  // вид НИП, заведенного на доске связей экрана ведущего (gm-rels.js, поле nk)
  const NK = { foe: 'Враг', faction: 'Фракция', place: 'Место', other: 'Запись' };
  // страницы лора кампании и ее мира (p:) — только те, что стоят в связях (их заводит доска связей экрана ведущего)
  function pageEnts(d) {
    const want = new Set(d.rels.flatMap(r => [r.a, r.b]).filter(r => typeof r === 'string' && r.startsWith('p:')));
    if (!want.size) return [];
    const par = B.parent ? Lore.book(B.parent) : null;
    return [B, par]
      .filter(Boolean)
      .flatMap(b => (b.pages || []).filter(p => want.has('p:' + p.id)))
      .map(p => ({
        ref: 'p:' + p.id,
        name: p.title || 'Без названия',
        img: p.img || '',
        kind: 'npc',
        sub: p.cat || 'Страница лора',
        gm: p.gm,
        x: p,
      }));
  }
  const ent = ref => ents().find(e => e.ref === ref);
  const nm = ref => (ent(ref) || { name: '?' }).name;
  function look(x) {
    const L = x.looks || [];
    return L.find(l => l.id === x.look) || L[0] || { img: x.img || x.portrait || '' };
  }
  const av = (e, cls = '') =>
    `<span class="ch-av ${cls}">${e && e.img ? `<img src="${e.img}" alt="">` : `<b>${esc(((e && e.name) || '?').slice(0, 1))}</b>`}</span>`;
  const entSel = (k, cur, opt = {}) =>
    `<select data-${k}>${opt.empty ? `<option value="">${opt.empty}</option>` : ''}${ents()
      .filter(e => !opt.kind || opt.kind.includes(e.kind))
      .map(
        e =>
          `<option value="${e.ref}"${e.ref === cur ? ' selected' : ''}>${esc(e.name)}${
            e.kind === 'crew' ? ' (команда)' : e.kind === 'pc' ? ' (игрок)' : ''
          }</option>`
      )
      .join('')}</select>`;
  const mentions = (html, e) => !!(e && e.name && (html || '').toLowerCase().includes(e.name.toLowerCase().split(/\s+/)[0]));
  const dur = m => {
    m = Math.round(m || 0);
    return m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60 ? (m % 60) + ' мин' : ''}` : `${m} мин`;
  };

  async function open(root, bookId, s, cur) {
    await Lore.ensure();
    B = Lore.book(bookId);
    if (s) sec = s;
    st.cur = cur || null;
    st.edit = null;
    if (!B) {
      // кампания не указана: единственная открывается сама, из нескольких — выбор плитками (не надо идти через «Лор»)
      const camps = Lore.books().filter(b => b.kind === 'campaign');
      if (camps.length === 1) return G$.go('chron', { chronBook: camps[0].id, chronSec: s || null });
      root.innerHTML = camps.length
        ? `<section class="blk"><h2>Хроника: выбери кампанию</h2><div class="sgrid tiles">${camps
            .map(b => `<button type="button" class="sys" data-chpick="${esc(b.id)}">${icon('u-campaign')}<b>${esc(b.name)}</b></button>`)
            .join('')}</div></section>`
        : '<section class="blk"><p class="muted">Кампаний пока нет. Создай первую в «Лор и кампании».</p><button type="button" class="btn" data-go2="lore">Лор и кампании</button></section>';
      root.onclick = e => {
        const b = e.target.closest('[data-chpick], [data-go2]');
        if (!b) return;
        if (b.dataset.chpick) G$.go('chron', { chronBook: b.dataset.chpick });
        else G$.go('lore');
      };
      return;
    }
    const list = (await api.charList()).filter(c => Lore.inCamp(c, B));
    C = (await Promise.all(list.map(c => api.charLoad(c.id)))).filter(Boolean);
    G$.crumbs(['Лор', B.name, 'Хроника']);
    const draw = () => {
      Morph.html(
        root,
        HTM`<div class="ch"><nav class="ch-nav blk"><b class="lr-bt">${esc(B.name)}</b><small class="muted">${B.net ? 'хроника кампании · копия от ведущего' + (B.net.gm ? ' ' + esc(B.net.gm) : '') : 'хроника кампании'}</small>${SECS.map(
          ([k, n, ic]) => `<button type="button" data-cs="${k}" class="${sec === k ? 'on' : ''}">${icon(ic)}${n}</button>`
        ).join('')}\
          </nav>\
          <section class="ch-m blk">${{ over, sess, time, cast, rels, hier, crews, favs, plan, lines, gen, play: Play.view }[sec]()}</section>\
          </div>`
      );
      if (sec === 'rels' && st.view !== 'list') graph($('.ch-g', root));
      const ed = $('.ch-ed', root);
      if (ed)
        ed.oninput = () => {
          const x = D().sess.find(y => y.id === st.cur);
          if (x) {
            x.html = ed.innerHTML;
            save();
          }
        };
    };
    // выводы и улики у нитей — chron-clues.js; оракул и часы — chron-play.js
    const $Tools = {
      get B() {
        return B;
      },
      get D() {
        return D;
      },
      get ents() {
        return ents;
      },
      get nm() {
        return nm;
      },
      get st() {
        return st;
      },
      get save() {
        return save;
      },
      get draw() {
        return draw;
      },
    };
    const Clues = makeClues($Tools),
      Play = makePlay($Tools);
    // Хроника: обработчики — перетаскивание нитей, нажатия, ввод и изменения полей во всех разделах — в chron-events.js
    const $Events = {
      // свои нажатия и поля разделов из отдельных модулей: первыми получают событие
      tools: [Clues, Play],
      get B() {
        return B;
      },
      get C() {
        return C;
      },
      get D() {
        return D;
      },
      get NS() {
        return NS;
      },
      get draw() {
        return draw;
      },
      get dur() {
        return dur;
      },
      get ents() {
        return ents;
      },
      get now() {
        return now;
      },
      get pickRow() {
        return pickRow;
      },
      get root() {
        return root;
      },
      get save() {
        return save;
      },
      get saveOwner() {
        return saveOwner;
      },
      get sec() {
        return sec;
      },
      set sec(v) {
        sec = v;
      },
      get st() {
        return st;
      },
    };
    const { ownerOf } = makeEvents($Events);
    async function saveOwner(ref) {
      if (ref.startsWith('c:')) await Chars.save(ownerOf(ref));
      else save();
    }
    // Хроника: разделы — обзор, сессии, таймлайн, персонажи и НИП, связи, иерархия, команды, долги, доска ведущего, границы, генераторы — в chron-views.js
    const $Views = {
      get B() {
        return B;
      },
      get C() {
        return C;
      },
      get D() {
        return D;
      },
      get FS() {
        return FS;
      },
      get LV() {
        return LV;
      },
      get NS() {
        return NS;
      },
      get RT() {
        return RT;
      },
      get SS() {
        return SS;
      },
      get av() {
        return av;
      },
      get dur() {
        return dur;
      },
      get ent() {
        return ent;
      },
      get entSel() {
        return entSel;
      },
      get ents() {
        return ents;
      },
      get mentions() {
        return mentions;
      },
      get nm() {
        return nm;
      },
      get role() {
        return role;
      },
      get st() {
        return st;
      },
      clues: Clues,
    };
    const { over, sess, time, cast, rels, hier, crews, favs, plan, lines, gen, pickRow } = makeViews($Views);
    // Хроника: карта связей (перетаскивание узлов, масштаб, фильтр, выгрузка PNG) — в chron-graph.js
    const $Graph = {
      get D() {
        return D;
      },
      get RT() {
        return RT;
      },
      get draw() {
        return draw;
      },
      get ent() {
        return ent;
      },
      get save() {
        return save;
      },
      get sec() {
        return sec;
      },
      set sec(v) {
        sec = v;
      },
      get st() {
        return st;
      },
    };
    const { graph, share } = makeGraph($Graph);
    // «Показать игрокам» на карте связей (chron-events.js)
    st._share = share;
    draw();
  }

  // ---------- вкладка «Хроника» у персонажа ----------
  async function charTab(root, c, saveC) {
    await Lore.ensure();
    const camp = Lore.campOf(c);
    B = camp || null;
    C = [c];
    if (camp) {
      const list = (await api.charList()).filter(x => Lore.inCamp(x, camp) && x.id !== c.id);
      C = [c, ...(await Promise.all(list.map(x => api.charLoad(x.id)))).filter(Boolean)];
    }
    const ref = 'c:' + c.id,
      life = () => (c.life = c.life || []);
    const draw = () => {
      const d = camp ? D() : null,
        e = camp ? ent(ref) : { name: c.name };
      const S = d ? d.sess.filter(x => x.status === 'played' && mentions(x.html, e)).sort((a, b) => a.n - b.n) : [],
        EV = d ? d.events.filter(x => x.refs.includes(ref)).sort((a, b) => (a.order || 0) - (b.order || 0)) : [];
      const L = life();
      root.innerHTML = HTM`<div class="ch-char"><section class="blk">${looks()}</section>
        <section class="blk"><div class="row between">\
        <h3>Вехи жизни</h3><button type="button" class="btn ghost sm" data-lfnew="1">${icon('plus')}Веха</button></div>\
        <p class="muted small">Важные события биографии: рождение, посвящение, превращение, клятвы, потери.</p>
          <ol class="ch-tl">${
            L.map((x, i) =>
              st.edit === x.id
                ? HTM`<li class="ed"><div class="grid3"><label class="f">Вид<select data-lf="${i}|cat">${LIFE.map(
                    k => `<option${x.cat === k ? ' selected' : ''}>${k}</option>`
                  ).join('')}</select>\
                  </label><label class="f">Когда<input data-lf="${i}|date" value="${esc(x.date || '')}"></label><label class="f">Кратко<input data-lf="${i}|title" value="${esc(x.title || '')}\
                  ">\
                  </label></div><label class="f">Подробно<textarea rows="3" data-lf="${i}|text">${esc(x.text || '')}</textarea>\
                  </label>\
                  <div class="row gap"><button type="button" class="btn sm" data-lfdone="1">Готово</button><button type="button" class="btn danger sm" data-lfdel="${i}\
                  ">Удалить</button>\
                  </div></li>`
                : HTM`<li><span class="ch-tl-d">${esc(x.date || '—')}</span><div><small class="muted">${esc(x.cat)}</small><b>${esc(x.title || '')}</b>\
                  <p>${esc(x.text || '')}</p></div><button type="button" class="x" data-lfedit="${x.id}">${icon('wizard')}</button>\
                  </li>`
            ).join('') || '<li class="muted">Вех пока нет.</li>'
          }\
        </ol>\
        </section>
        ${
          camp
            ? HTM`<section class="blk">${relListC(ref)}</section>
        <section class="blk"><h3>Хронология кампании «${esc(camp.name)}»</h3>\
              <ol class="ch-tl">${EV.map(
                x => `<li><span class="ch-tl-d">${esc(x.date || '—')}</span><div><b>${esc(x.title)}</b><p>${esc(x.text)}</p></div></li>`
              ).join('')}\
              ${
                S.map(
                  x =>
                    HTM`<li><span class="ch-tl-d">Сессия ${x.n}</span><div><b>${esc(x.title)}</b><p>${esc(plainT(x.html).slice(0, 240))}</p>\
                      </div></li>`
                ).join('') ||
                (EV.length ? '' : '<li class="muted">Здесь появятся сессии, в итогах которых упомянут персонаж, и события с ним.</li>')
              }\
              </ol>\
              </section>
        ${(() => {
          const F = d.favs.filter(f => f.debtor === ref || f.creditor === ref);
          return HTM`<section class="blk"><h3>Услуги и долги</h3>${
            F.map(
              f =>
                HTM`<div class="ch-fav s-${f.status}"><span>${esc(nm(f.debtor))} должен ${esc(nm(f.creditor))}</span><b>${LV[f.level]}</b>\
                  <small>${FS[f.status]}</small><span class="muted">${esc(f.what || '')}</span></div>`
            ).join('') || '<p class="muted">Услуг и долгов пока нет.</p>'
          }\
            </section>`;
        })()}\
              
        \
              <p>\
              <button type="button" class="btn ghost" data-chopen="${camp.id}">${icon('journal')}Открыть хронику кампании</button>\
              </p>`
            : HTM`<section class="blk"><p class="muted">Связи, летопись и долги ведутся в хронике кампании. Персонаж пока не в кампании.</p><p class="row gap"><button type="button" class="btn" data-chbind="1">${icon('u-campaign')}Привязать к кампании</button></p>\
              </section>`
        }\
        </div>`;
    };
    const plainT = h => {
      const x = document.createElement('div');
      x.innerHTML = h || '';
      return x.textContent.replace(/\s+/g, ' ').trim();
    };
    const looks = () => {
      const L = c.looks || [];
      return HTM`<h3>Облики</h3><p class="muted small">Разные образы персонажа. Выбранный становится портретом и токеном.</p>\
        <div class="ch-looks">${L.map(
          l =>
            HTM`<figure class="${(c.look || (L[0] || {}).id) === l.id ? 'on' : ''}"><button type="button" data-lkset="${l.id}" data-tip="Сделать текущим" aria-label="Сделать текущим">\
              <img src="${l.img}" alt=""></button><figcaption>${esc(l.name)}</figcaption><button type="button" class="x" data-lkdel="${l.id}">×</button>\
              </figure>`
        ).join('')}\
        ${!L.length && c.portrait ? `<figure class="on"><img src="${c.portrait}" alt=""><figcaption>Портрет</figcaption></figure>` : ''}\
        <button \
        type="button" class="ch-lk-add" data-lkadd="1">${icon('plus')}Облик</button>\
        </div>`;
    };
    const relListC = r => {
      const d = D(),
        R = d.rels.filter(x => x.a === r || x.b === r);
      return HTM`<div class="row between"><h3>Связи <small class="muted">${R.length}</small></h3></div>${
        R.map(x => {
          const o = x.a === r ? x.b : x.a,
            T = RT[x.type] || RT.knows;
          return HTM`<div class="ch-fav"><span>${esc(nm(o))}</span><b style="color:${T[2]}">${esc(role(T, x.a === r))}${x.label ? ': ' + esc(x.label) : ''}</b>\
            <span class="muted">${esc(x.note || '')}</span></div>`;
        }).join('') || '<p class="muted">Связей нет. Добавляются в хронике кампании → «Связи».</p>'
      }`;
    };
    root.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      const ds = b.dataset;
      if (ds.chopen) return G$.go('chron', { chronBook: ds.chopen, chronSec: 'rels' });
      // персонаж без кампании: выбрать кампанию его системы или завести новую
      if (ds.chbind) {
        const L = Lore.books().filter(x => x.kind === 'campaign' && (!x.sys || x.sys === c.system));
        const box = G$.Rules.modal(
          HTM`<h2>Привязать к кампании</h2><p class="muted">Персонаж «${esc(c.name || 'Без имени')}» попадет в хронику кампании: связи, летопись, долги.</p>${
            L.length
              ? `<div class="col gap ch-bindl">${L.map(x => `<button type="button" class="btn ghost" data-chb="${esc(x.id)}">${icon('u-campaign')}${esc(x.name)}</button>`).join('')}</div>`
              : '<p class="muted small">Кампаний этой системы пока нет.</p>'
          }<p class="row gap"><button type="button" class="btn" data-chb="new">${icon('plus')}Новая кампания</button></p>`
        );
        box.onclick = async ev => {
          const t = ev.target.closest('[data-chb]');
          if (!t) return;
          let K = null;
          if (t.dataset.chb === 'new') {
            const n = await askText('Название кампании', 'Новая кампания');
            if (!n || !n.trim()) return;
            K = Lore.newCampaign(n.trim(), c.system);
            await Lore.flush();
          } else K = Lore.book(t.dataset.chb);
          if (!K) return;
          c.campaign = K.name;
          c.campId = K.id;
          G$.Rules.close();
          await saveC();
          toast(`«${c.name || 'Персонаж'}» в кампании «${K.name}»`);
          return charTab(root, c, saveC);
        };
        return;
      }
      if (ds.lkadd) {
        const img = await api.imgPick();
        if (!img) return;
        const L = (c.looks = c.looks || []);
        if (!L.length && c.portrait && c.portrait !== img) L.push({ id: uid(), name: 'Портрет', img: c.portrait });
        const name = await askText('Название облика', 'Облик ' + (L.length + 1));
        const l = { id: uid(), name: name || 'Облик', img };
        L.push(l);
        c.look = l.id;
        c.portrait = img;
        saveC();
        return draw();
      }
      if (ds.lkset) {
        c.look = ds.lkset;
        c.portrait = (c.looks.find(l => l.id === ds.lkset) || {}).img || c.portrait;
        saveC();
        toast('Облик выбран');
        return draw();
      }
      if (ds.lkdel) {
        c.looks = c.looks.filter(l => l.id !== ds.lkdel);
        if (c.look === ds.lkdel) {
          c.look = (c.looks[0] || {}).id;
          if (c.looks[0]) c.portrait = c.looks[0].img;
        }
        saveC();
        return draw();
      }
      if (ds.lfnew) {
        const x = { id: uid(), cat: 'Рождение', date: '', title: '', text: '' };
        life().push(x);
        st.edit = x.id;
        saveC();
        return draw();
      }
      if (ds.lfedit) {
        st.edit = ds.lfedit;
        return draw();
      }
      if (ds.lfdone) {
        st.edit = null;
        return draw();
      }
      if (ds.lfdel) {
        life().splice(Number(ds.lfdel), 1);
        st.edit = null;
        saveC();
        return draw();
      }
    };
    root.oninput = root.onchange = e => {
      const t = e.target;
      if (t.dataset.lf) {
        const [i, k] = t.dataset.lf.split('|');
        life()[i][k] = t.value;
        saveC();
      }
    };
    draw();
  }
  // где сейчас открыта хроника (для вкладок)
  const where = () => ({ book: B ? B.id : null, sec, cur: st.cur || null });
  // часы прогресса кампании для стола и других модулей (после Lore.ensure()):
  // clocks(id) — список { id, name, seg, fill }; clockSet(id, часы, fill) — закрасить и сохранить; clockSVG(часы, размер) — картинка
  const clockList = campId => ((Lore.book(campId) || {}).chron || {}).clocks || [];
  const clocks = campId => clockList(campId).map(c => ({ ...c }));
  function clockSet(campId, id, fill) {
    const c = clockList(campId).find(x => x.id === id);
    if (!c) return null;
    c.fill = Math.max(0, Math.min(c.seg, Math.round(fill)));
    save();
    return { ...c };
  }
  return { open, charTab, RT, where, clocks, clockSet, clockSVG: Clocks.svg };
})();

export { Chron };

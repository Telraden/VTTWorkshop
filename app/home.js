import { G$ } from './reg.js';
import { $, $$, HTM, askOk, askText, cleanChar, clone, esc, icon, setTheme, smartHit, toast, toastUndo, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { Campaign } from './campaign.js';
import { Lore } from './lore.js';
import { Rules } from './rules.js';
import { normQ } from './u-base.js';
import { PF2PB } from './pf2-pathbuilder.js';
// Главная: список персонажей, кампании, импорт и резервные копии, плитки инструментов
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js.
// что поддерживает импорт — одной строкой для подсказок и ошибок
const FORMATS = 'Поддерживаются .json VTT Workshop и Pathbuilder 2e, .gcs (GCS 5) и .xml gmentor';
// корзина: удаленные персонажи целиком (kv home:trash), не больше TRASH_MAX и не дольше TRASH_DAYS
const TRASH_MAX = 40,
  TRASH_DAYS = 30;
const trashGet = async () => {
  const l = (await api.kvGet('home:trash', null)) || [];
  const min = Date.now() - TRASH_DAYS * 864e5;
  return (Array.isArray(l) ? l : []).filter(x => x && x.c && (x.at || 0) >= min);
};
const trashPut = async l => api.kvSet('home:trash', l.length ? l.slice(0, TRASH_MAX) : null);
// поиск, порядок и вкладка кампании помнятся между запусками (kv home:ui)
let uiLoaded = false;
const saveHomeUi = hs => api.kvSet('home:ui', { q: hs.q || '', sort: hs.sort || 'date', camp: hs.camp || '' });
// имя копии: «Имя (копия)», дальше «Имя (копия 2)», «Имя (копия 3)»; хвосты «(копия) (копия)» снимаются
function copyName(name, names) {
  const base = String(name || '')
    .replace(/(\s*\(копия(?: \d+)?\))+\s*$/, '')
    .trim();
  const have = new Set(names.map(n => String(n || '').trim()));
  if (!have.has(base + ' (копия)')) return base + ' (копия)';
  let k = 2;
  while (have.has(`${base} (копия ${k})`)) k++;
  return `${base} (копия ${k})`;
}
// окно выбора из нескольких кнопок: возвращает ключ нажатой или null (Esc, щелчок мимо)
// Импортированный GURPS-персонаж похож на АвПП (черты, навыки, заклинания шаблона класса или контейнер расы): предложить стать АвПП
// и привязать заклинания к ресурсу. Отказ или несколько равных кандидатов класса — окна выбора, ничего не теряется.
async function avppImport(c, nm, ensureTpl) {
  const d = c.data;
  const SA = await api.sysGet('avpp');
  await GURPS4.lib(SA);
  const det = GURPS4.avppDetect && GURPS4.avppDetect(SA, d, c.name);
  if (!det) return;
  const what = [det.raceName && `раса «${det.raceName}»`, det.clsName && `класс «${det.clsName}»`].filter(Boolean).join(', ');
  const how = await choose(
    `${nm}«${c.name || 'Без имени'}» похож на персонажа Warcraft АвПП`,
    `Нашел: ${what || 'признаки шаблона'}. Как АвПП запас сил (мана, Ярость…) станет отдельным счетчиком, заклинания привяжутся к ресурсу, а раса и класс откроют свои списки. Как обычный GURPS файл останется как есть.`,
    [
      ['avpp', 'Импортировать как АвПП', true],
      ['gurps', 'Как обычный GURPS'],
    ]
  );
  if (how !== 'avpp') return;
  let pick = '';
  if (!det.cls && det.cands.length > 1) {
    pick =
      (await choose('Какой класс?', 'Черты и навыки подходят нескольким классам одинаково.', [
        ...det.cands.map(k => [k.id, k.name, false]),
        ['', 'Не выбирать'],
      ])) || '';
  }
  c.system = 'avpp';
  GURPS4.avppApply(SA, d, det, pick);
  ensureTpl(c, SA);
  // ресурс заклинаний: один запас — он; несколько — выбор
  const R = GURPS4.spellResources(d);
  if (R.length === 1) GURPS4.bindSpells(d, R[0]);
  else if (R.length > 1 && (d.spells || []).length) {
    const r = await choose(
      'К какому ресурсу привязать заклинания?',
      'Заклинания общего списка будут платиться этим запасом. Позже можно сменить в списке на вкладке «Магия».',
      [...R.map((n, i) => [n, n, i === 0]), ['', 'Позже']]
    );
    if (r) GURPS4.bindSpells(d, r);
  }
}
function choose(title, text, buttons) {
  return new Promise(res => {
    const o = document.createElement('div');
    o.className = 'mdl ask hchoose';
    o.innerHTML = HTM`<div class="mdl-b" role="dialog"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}<div class="row gap">\
      <span class="sp"></span>${buttons
        .map(([k, n, main]) => `<button type="button" class="btn sm${main ? '' : ' ghost'}" data-ch="${esc(k)}">${esc(n)}</button>`)
        .join('')}</div></div>`;
    document.body.appendChild(o);
    const key = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        done(null);
      }
    };
    const done = v => {
      o.remove();
      document.removeEventListener('keydown', key, true);
      res(v);
    };
    document.addEventListener('keydown', key, true);
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-ch]');
      if (b) done(b.dataset.ch);
      else if (e.target === o) done(null);
    });
    const f = o.querySelector('.btn:not(.ghost)') || o.querySelector('.btn');
    if (f) f.focus();
  });
}
async function home(v) {
  // имена приложения приходят через реестр: модуль подключен раньше app.js
  const { DEFAULT_TEXTS, ENGINES, blankToken, crumbs, ensureTpl, go, homeState, newChar, openBuilder, render, state, topAct } = G$;
  if (!uiLoaded) {
    uiLoaded = true;
    const u = await api.kvGet('home:ui', null);
    if (u && typeof u === 'object') {
      if (typeof u.q === 'string') homeState.q = u.q;
      if (['date', 'name', 'sys'].includes(u.sort)) homeState.sort = u.sort;
      if (typeof u.camp === 'string') homeState.camp = u.camp;
    }
  }
  setTheme(null);
  crumbs(['Персонажи']);
  // сообщение, отложенное до перезагрузки (восстановление из копии)
  try {
    const m = sessionStorage.getItem('vtt:afterReload');
    if (m) {
      sessionStorage.removeItem('vtt:afterReload');
      setTimeout(() => toast(m), 300);
    }
  } catch (e) {
    /* хранилище сессии недоступно: сообщение не покажется, данные уже восстановлены */
  }
  topAct(
    HTM`<button type="button" class="btn ghost" data-go="systems">${icon('package')}Системы и пакеты</button><button type="button" class="btn ghost" data-go="about">${icon('settings')}\
      Настройки</button>`
  );
  const [list, sys, trash] = await Promise.all([api.charList(), api.sysList(), trashGet()]);
  // выбранные карточки для действий сразу над несколькими персонажами
  const sel = new Set();
  G$.SYSLIST = sys;
  await Lore.ensure();
  const cbooks = Lore.books().filter(b => b.kind === 'campaign'),
    camps = [...new Set([...cbooks.map(b => b.name), ...list.map(c => c.campaign)].filter(Boolean))].sort();
  // дата в игре у кампаний: общий календарь (kv cal:<id кампании>) и календарь системы кампании
  const CAMP_CAL = {},
    SYS_CAL = {};
  await Promise.all(
    cbooks.map(async b => {
      CAMP_CAL[b.id] = await api.kvGet('cal:' + b.id, null);
      if (b.sys && !SYS_CAL[b.sys]) SYS_CAL[b.sys] = Campaign.calendarOf(await api.sysGet(b.sys));
    })
  );
  // свой календарь кампании главнее календаря системы
  const calK = B =>
    Campaign.calendarOf(null, B.id) !== Campaign.GREG
      ? Campaign.calendarOf(null, B.id)
      : (B.sys && SYS_CAL[B.sys]) || Campaign.calendarOf(null);
  // задать дату кампании: она ложится в общий календарь и в календарь каждого персонажа кампании
  const setCampDate = async (B, t) => {
    for (const key of new Set(['cal:' + B.id, 'cal:' + B.name])) await api.kvSet(key, t);
    CAMP_CAL[B.id] = t;
    for (const x of list.filter(c => c.campId === B.id || c.campaign === B.name)) {
      const c = await api.charLoad(x.id);
      if (!c) continue;
      const old = c.calendar || {};
      c.calShared = true;
      c.calendar = { ...old, y: t.y, m: t.m, d: t.d, h: t.h, stamp: t.stamp, log: old.log || [] };
      delete c.calendar.wshift;
      await api.charSave(c);
    }
  };
  const dateDlg = async B => {
    const S = B.sys ? await api.sysGet(B.sys) : null,
      K = Campaign.calendarOf(S, B.id),
      t0 = CAMP_CAL[B.id] || { ...K.start, h: K.start.h ?? 8 };
    const box = Rules.modal(
      HTM`<h2>Дата в игре</h2><p><b>${esc(B.name)}</b></p><p class="muted">Общая дата для всех персонажей кампании. Время, прошедшее у одного, идет у всех.</p>
        <div class="row gap"><label class="f">День<input type="number" min="1" data-cd="d" value="${t0.d}" style="width:5rem"></label>\
        <label class="f">Месяц<select data-cd="m" style="min-width:9rem">${K.months
          .map((m, i) => `<option value="${i}"${i === t0.m ? ' selected' : ''}>${esc(m[0])}</option>`)
          .join('')}</select></label>\
        <label class="f">Год${K.era ? ' (' + esc(K.era) + ')' : ''}<input type="number" data-cd="y" value="${t0.y}" style="width:7rem"></label>\
        <label class="f">Час<input type="number" min="0" max="23" data-cd="h" value="${t0.h}" style="width:5rem"></label></div>
        ${B.sys ? '' : '<p class="muted small">У кампании не задана система, поэтому календарь обычный.</p>'}
        <div class="row gap"><button type="button" class="btn" data-cdok="1">Сохранить дату</button></div>`
    );
    box.onclick = async ev => {
      if (!ev.target.closest('[data-cdok]')) return;
      const g = k => Number($(`[data-cd="${k}"]`, box).value),
        m = Math.max(0, Math.min(K.months.length - 1, g('m') || 0)),
        t = {
          y: g('y') || 1,
          m,
          d: Math.max(1, Math.min(K.months[m][1], g('d') || 1)),
          h: Math.max(0, Math.min(23, g('h') || 0)),
          log: (CAMP_CAL[B.id] || {}).log || [],
          stamp: Date.now(),
        };
      await setCampDate(B, t);
      $('#mdl').remove();
      toast(`Дата кампании «${B.name}»: ${Campaign.dateText(K, t)}`);
      render();
    };
  };
  // сетевая игра по этой кампании идет: сколько игроков подключено
  const netLine = B => {
    const N = B && G$.Net && G$.Net.status(),
      H = N && N.host;
    if (!H || !H.on || (H.campId || '') !== B.id) return '';
    const n = (H.players || []).length;
    return HTM`<p class="small net-live">Сетевая игра идет · игроков: ${n}${n ? ' (' + esc(H.players.map(p => p.name).join(', ')) + ')' : ''}</p>`;
  };
  // вкладка кампании: система, персонажи, свой стол, хроника и лор
  const hub = () => {
    const k = homeState.camp;
    if (!k || k === '-') return '';
    const b = Lore.byName(k),
      B = b && Lore.book(b.id),
      n = list.filter(c => c.campaign === k).length;
    return HTM`<div class="camp-hub"><div class="row gap between"><span><b>${esc(k)}</b> <span class="muted">· персонажей: ${n}${B && B.sys ? ' · система: ' + esc(sysName(B.sys)) : ''}\
      </span>\
      </span>
      ${
        B
          ? HTM`<label class="row gap small">Система<select data-hsys="${B.id}"><option value="">не задана</option>${sys
              .map(x => `<option value="${x.id}"${B.sys === x.id ? ' selected' : ''}>${esc(x.name)}</option>`)
              .join('')}\
            </select>\
            </label>`
          : ''
      }\
      </div>
      ${
        B
          ? HTM`<div class="row gap small"><span>Дата в игре: <b>${
              CAMP_CAL[B.id] ? esc(Campaign.dateText(calK(B), CAMP_CAL[B.id])) : 'не задана'
            }</b></span><button type="button" class="btn ghost sm" data-hdate="${B.id}">Задать дату</button></div>`
          : ''
      }\
      ${netLine(B)}\
      <div class="row gap">${
        B
          ? HTM`<button type="button" class="btn sm" data-hnew="${B.id}">${icon('plus')}Новый персонаж</button><button type="button" class="btn ghost sm" data-htable="${B.id}\
            ">${icon('map')}Стол \
            кампании</button>\
            <button type="button" class="btn ghost sm" data-hnet="${B.id}" title="Провести кампанию по сети: игроки подключаются из своего приложения">${icon('u-party')}По сети</button>\
            <button type="button" class="btn ghost sm" data-hchron="${B.id}">${icon('journal')}Хроника</button><button type="button" class="btn ghost sm" data-hlore="${B.id}\
            ">${icon('spellbook')}Лор</button><span class="sp"></span>\
            <button type="button" class="btn ghost sm" data-hren="${B.id}" title="Переименовать кампанию: персонажи останутся в ней">${icon('wizard')}Переименовать</button>\
            <button type="button" class="btn ghost sm danger-t" data-hdel="${B.id}" title="Удалить кампанию: книгу лора и хронику; персонажи останутся без кампании">${icon('delete')}Удалить кампанию</button>`
          : HTM`<button type="button" class="btn sm" data-hmk="${esc(k)}">${icon('plus')}Завести книгу кампании</button><span class="muted small">Книга дает кампании \
            систему, свой стол, хронику и лор.</span>`
      }\
      </div>\
      </div>`;
  };
  const sysName = id => (sys.find(s => s.id === id) || {}).name || id;
  const ini = n =>
    esc(
      (n || '?')
        .split(/\s+/)
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    );
  const draw = () => {
    const q = normQ(homeState.q.trim());
    let l = list.filter(
      c =>
        (!homeState.camp || (homeState.camp === '-' ? !c.campaign : c.campaign === homeState.camp)) &&
        (!q || smartHit([c.name, c.concept, c.campaign, sysName(c.system)].join(' '), q))
    );
    for (const id of [...sel]) if (!list.some(c => c.id === id)) sel.delete(id);
    l.sort(
      homeState.sort === 'name'
        ? (a, b) => (a.name || '').localeCompare(b.name || '')
        : homeState.sort === 'sys'
          ? (a, b) => sysName(a.system).localeCompare(sysName(b.system))
          : (a, b) => (b.updated || '').localeCompare(a.updated || '')
    );
    // уровень и классы (D&D, PF2e), очки (GURPS), народ — коротко под именем
    const brief = c => {
      const p = c.peek || {},
        S = sys.find(x => x.id === c.system) || {},
        E = ENGINES[S.engine] || {},
        ru = id => (E.ru ? E.ru(id, id) : id);
      const parts = [];
      if (p.lvl && p.cls && p.cls.length) parts.push('ур. ' + p.lvl + ' · ' + p.cls.map(ru).join(' / '));
      else if (p.pts) parts.push(p.pts + ' оч.');
      // народ: переведенный движком (D&D, PF2e) или уже русский; внутренний id (dunmer) не показывается
      const rc = p.race ? ru(p.race) : '';
      if (rc && (E.ru || /[а-яё]/i.test(rc))) parts.push(rc);
      return parts.join(' · ');
    };
    const card = c =>
      HTM`<article class="citem${sel.has(c.id) ? ' sel' : ''}" draggable="true" data-cdrag="${c.id}" title="Перетащи на вкладку кампании, чтобы привязать">\
        <label class="csel" title="Выбрать для действий над несколькими"><input type="checkbox" data-csel="${c.id}"${sel.has(c.id) ? ' checked' : ''} \
        aria-label="Выбрать ${esc(c.name || 'Без имени')}"></label><span class="ava">${c.name ? ini(c.name) : icon('character')}</span><button type="button" class="copen" data-open="${c.id}"><b>${esc(c.name || 'Без имени')}</b>\
        <small>${c.wiz ? '<i class="cdraft">создание не закончено</i> · ' : ''}${c.net ? '<i class="cdraft" title="Персонаж хранится у ведущего. Твои правки уйдут ему при следующем подключении.">копия из сетевой игры</i> · ' : ''}${esc(sysName(c.system))}${brief(c) ? ' · ' + esc(brief(c)) : ''}${c.concept ? ' · ' + esc(c.concept) : ''}${
          c.updated ? ' · изменен ' + new Date(c.updated).toLocaleDateString('ru-RU') : ''
        }</small>\
        </button>
      <details class="camp-m${c.campaign ? '' : ' empty'}"><summary${c.campaign && c.campaign.length > 18 ? ` title="${esc(c.campaign)}"` : ''}>${icon('u-campaign')}<span>${esc(c.campaign || 'Кампания')}</span></summary>\
        <select class="camp" data-camp="${c.id}" title="Кампания персонажа">${campOpts(c)}</select></details>\
        <span class="row"><button type="button" class="x" data-dup="${c.id}" title="Сделать копию персонажа">${icon('copy')}</button><button type="button" class="x" data-del="${c.id}\
        " \
        title="Удалить (можно вернуть из корзины)">${icon('delete')}</button>\
        </span></article>`;
    // создание не закончено — отдельной группой сверху, чтобы черновики не терялись среди готовых персонажей
    const drafts = l.filter(c => c.wiz),
      done = l.filter(c => !c.wiz);
    const groups = [
      ...(drafts.length ? [['Не доделаны', drafts]] : []),
      ...(homeState.camp || !camps.length
        ? [[drafts.length ? 'Персонажи' : null, done]]
        : [...camps.map(k => [k, done.filter(c => c.campaign === k)]), ['Без кампании', done.filter(c => !c.campaign)]]),
    ].filter(([, x]) => x.length);
    $('#ctabs').innerHTML =
      [['', 'Все'], ...camps.map(k => [k, k]), ['-', 'Без кампании']]
        .map(
          ([k, n]) =>
            `<button type="button" class="ctab${homeState.camp === k ? ' on' : ''}" data-ctab="${esc(k)}">${esc(n)}${
              k && k !== '-' ? ` <small>${list.filter(c => c.campaign === k).length}</small>` : ''
            }</button>`
        )
        .join('') + `<button type="button" class="ctab add" data-cnew="1" title="Новая кампания">${icon('plus')}</button>`;
    $('#chub').innerHTML = hub();
    $('#cbatch').innerHTML = sel.size
      ? HTM`<div class="hbatch row gap"><b>Выбрано: ${sel.size}</b><select data-bcamp="1" title="Привязать выбранных к кампании">\
        <option value="">В кампанию…</option>${camps
          .map(k => `<option value="${esc(k)}">${esc(k)}</option>`)
          .join('')}<option value="-">Убрать из кампании</option><option value="__new">+ Новая кампания…</option></select>\
        <button type="button" class="btn ghost sm" data-bexp="1">${icon('export')}Сохранить в файлы</button>\
        <button type="button" class="btn ghost sm" data-bdel="1">${icon('delete')}Удалить</button>\
        <button type="button" class="btn ghost sm" data-ball="1">Выбрать всех в списке</button>\
        <button type="button" class="btn ghost sm" data-bclr="1">Снять выбор</button></div>`
      : '';
    shown = l.map(c => c.id);
    $('#clist').innerHTML =
      groups
        .map(([k, x]) => (k ? `<h3 class="lvl">${esc(k)} <span class="badge">${x.length}</span></h3>` : '') + x.map(card).join(''))
        .join('') ||
      `<p class="muted">${
        list.length
          ? homeState.camp && homeState.camp !== '-' && !homeState.q.trim()
            ? 'В этой кампании пока никого. Создай персонажа или перетащи готового на вкладку кампании.'
            : 'Никого не нашлось.'
          : 'Пока никого. Создай персонажа или перетащи сюда файл .json, .gcs или .xml.'
      }</p>`;
  };
  let shown = [];
  // список кампаний у карточки: только существующие; кампания другой системы недоступна; в конце — новая
  const campSys = k => {
    const cb = Lore.byName(k),
      B = cb && Lore.book(cb.id);
    return (B && B.sys) || '';
  };
  const campOpts = c =>
    [
      `<option value=""${c.campaign ? '' : ' selected'}>Без кампании</option>`,
      ...camps.map(k => {
        const s2 = campSys(k),
          bad = s2 && s2 !== c.system;
        return `<option value="${esc(k)}"${c.campaign === k ? ' selected' : ''}${bad ? ' disabled' : ''}>${esc(k)}${
          bad ? ' (другая система: ' + esc(sysName(s2)) + ')' : ''
        }</option>`;
      }),
      '<option value="__new">+ Новая кампания…</option>',
    ].join('');
  // новая кампания по имени: если такая уже есть (без учета регистра и «ё») — берется она; система — от персонажа
  const newCamp = async sysId => {
    const n = (await askText('Название новой кампании')) || '';
    if (!n.trim()) return null;
    const ex = camps.find(k => normQ(k) === normQ(n.trim()));
    if (ex) return ex;
    Lore.newCampaign(n.trim(), sysId || undefined);
    await Lore.flush();
    return n.trim();
  };
  v.innerHTML = HTM`<div class="home">
    <section class="blk"><div class="row between gap"><h2>Персонажи <span class="badge">${list.length}</span>\
    </h2><span class="row gap"><button type="button" class="btn ghost" id="imp" title="Открыть файл персонажа. ${FORMATS}. Файл можно и перетащить на \
    этот экран">${icon('import')}Импорт</button><button type="button" class="btn ghost" id="bkMake" \
    title="Сохранить все данные одним файлом: персонажей, лор, хронику, столы и звуки">${icon('export')}Резервная копия</button>\
    <button type="button" class="btn ghost" id="bkLoad" title="Вернуть данные из файла резервной копии">${icon('update')}Восстановить из копии</button>${
      trash.length
        ? `<button type="button" class="btn ghost" id="hTrash" title="Удаленные персонажи: вернуть или удалить навсегда">${icon('delete')}Корзина <span class="badge">${trash.length}</span></button>`
        : ''
    }</span></div>
    <div class="hfilter">\
    <input id="hq" placeholder="Поиск по имени, концепции, кампании" value="${esc(homeState.q)}"><select id="hsort">\
    <option value="date">Сначала недавние</option><option value="name">По имени</option><option value="sys">По системе</option>\
    </select></div><div class="ctabs" id="ctabs"></div><div id="chub"></div><div id="cbatch"></div>
    <div class="clist" id="clist">\
    </div></section>
    <section class="blk"><h2>Создать</h2><div class="sgrid tiles"><button type="button" class="sys" data-pick="new">${icon('wizard')}\
    <b>Новый \
    персонаж</b>\
    <small>Выбери систему. Пошаговое создание с проверкой правил.</small></button>
      <button type="button" class="sys" data-pick="builder">${icon('template')}<b>Пустой бланк</b>\
    <small>Выбери систему. Собери лист под себя, распечатай или сохрани PDF с полями.</small>\
    </button>\
    </div></section>
    <section class="blk"><h2>Инструменты</h2><div class="sgrid tiles">
      <button type="button" class="sys" data-go2="table">${icon('map')}<b>Стол</b>\
    <small>Карта, токены, стены, свет, туман войны и бой. Для игроков — отдельное окно на второй экран.</small></button>
      <button type="button" class="sys" data-sndopen="1">${icon('u-music')}<b>Музыка</b><small>Плейлисты, обстановка и эффекты: загрузи свои файлы и собери плейлисты.</small></button>
      <button type="button" class="sys" \
    data-go2="lore">${icon('journal')}<b>Лор и кампании</b>\
    <small>Миры и кампании: места, НИП, фракции, сессии, раздаточные материалы. Можно показывать игрокам на втором экране.</small>\
    </button>
      <button type="button" class="sys" data-go2="maps">${icon('u-builder-map')}<b>Картограф</b>\
    <small>Карты мира и регионов, боевые карты и подземелья. Сохраняются картинкой или переносятся на стол.</small></button>
      <button type="button" class="sys" data-go2="tokens">${icon('character')}<b>Мастерская токенов</b>\
    <small>Токен из любой картинки: форма, рамка, фон, оттенок и подпись. Сохраняется картинкой, персонажу или в библиотеку.</small>\
    </button>
      <button type="button" class="sys" id="hComp">${icon('search')}<b>Компендиум</b><small>Поиск по правилам, пакетам и своим правилам. Открывается \
    из любого места: Ctrl+Q.</small>\
    </button>
      <button type="button" class="sys" data-qol="tables">${icon('dice')}<b>Таблицы</b><small>Случайные таблицы ведущего: встречи, добыча, погода, слухи. Итог броска уходит в чат.</small></button>
      <button type="button" class="sys" data-go2="net">${icon('u-party')}<b>Сетевая игра</b><small>Провести игру для игроков по сети или подключиться к ведущему</small></button>
      <button type="button" class="sys" data-go2="mass">${icon('shield')}<b>Массовый бой</b><small>Армии, сила отрядов, стратегии и раунды \
    боя по GURPS Mass Combat.</small>\
    </button>
      <button type="button" class="sys" data-foe="1">${icon('shield')}<b>Конструктор врагов</b><small>Враг GURPS или АвПП из расы и шаблона: звери, нежить, бойцы.</small></button>
      <button type="button" class="sys" data-go2="gurps">${icon('spellbook')}<b>Мастерская GURPS</b>\
    <small>Свои черты, навыки, заклинания и снаряжение для gmentor и GCS.</small></button>
      <button type="button" class="sys" data-go2="systems">${icon('package')}<b>Системы и пакеты</b>\
    <small>Установленные системы, пакеты контента, папка своих правил.</small></button></div></section></div>`;
  $('#hsort').value = homeState.sort;
  if (homeState.camp && homeState.camp !== '-' && !camps.includes(homeState.camp)) homeState.camp = '';
  draw();
  $('#hq').oninput = e => {
    homeState.q = e.target.value;
    saveHomeUi(homeState);
    draw();
  };
  $('#hsort').onchange = e => {
    homeState.sort = e.target.value;
    saveHomeUi(homeState);
    draw();
  };
  // привязка персонажа к кампании: системы должны совпадать (кампания без системы получает систему персонажа)
  const bind = async (cid, name, quiet) => {
    const c = await api.charLoad(cid);
    if (!c) return false;
    name = (name || '').trim();
    const cb = name && Lore.byName(name),
      B = cb && Lore.book(cb.id);
    if (B && B.sys && B.sys !== c.system) {
      toast(
        `${c.name || 'Персонаж'}: нельзя — кампания «${name}» идет по системе «${sysName(B.sys)}», а персонаж — «${sysName(c.system)}»`,
        'bad'
      );
      return false;
    }
    if (B && !B.sys) {
      B.sys = c.system;
      Lore.save();
    }
    c.campaign = name;
    if (B) c.campId = B.id;
    else delete c.campId;
    await api.charSave(c);
    if (!quiet) toast(name ? `${c.name || 'Персонаж'} → кампания «${name}»` : 'Убран из кампании');
    return true;
  };
  // импорт одного файла: персонаж VTT Workshop (.json), GCS 5 (.gcs) или gmentor (.xml). Тот же персонаж (имя и система)
  // уже есть — спрашивается, обновить его или добавить копию. Возвращает true, если что-то записано.
  const importFile = async (f, have) => {
    const nm = f.name ? `«${f.name}»: ` : '';
    const text = String(f.text || '');
    if (!text.trim()) {
      toast(nm + `файл пустой, это не персонаж. ${FORMATS}`, 'bad');
      return false;
    }
    let j;
    // «Файл ментора» (.xml gmentor) — свой разбор; остальное — JSON
    const gmx = GURPS4.isGmx && GURPS4.isGmx(text);
    try {
      j = gmx ? { gmx: true } : JSON.parse(text);
    } catch (err) {
      console.warn('импорт', f.name, err);
      toast(
        nm +
          (/^\s*</.test(text)
            ? `это не персонаж (XML, но не из gmentor). ${FORMATS}`
            : `это не персонаж или файл поврежден (не читается как JSON). ${FORMATS}`),
        'bad'
      );
      return false;
    }
    if (j && j.kind === 'backup') {
      toast(nm + 'это резервная копия, а не персонаж. Ее открывает кнопка «Восстановить из копии»', 'bad');
      return false;
    }
    let c = j,
      ext = false,
      pb = false;
    // экспорт Pathbuilder 2e ({ build: { class, ancestry, … } }) — персонаж PF2e (pf2-pathbuilder.js)
    if (!gmx && PF2PB.detect(j)) {
      ext = pb = true;
      const S = await api.sysGet('pf2e');
      await PF2PB.load(S);
      try {
        c = PF2PB.toChar(j, S);
      } catch (err) {
        console.warn('импорт', f.name, err);
        toast(nm + 'файл Pathbuilder не удалось разобрать: в нем нет нужных данных персонажа', 'bad');
        return false;
      }
    } else if (gmx || (j && j.version && j.attributes && (j.traits || j.skills))) {
      ext = true;
      const S = await api.sysGet('gurps4');
      await GURPS4.lib(S);
      let g;
      try {
        g = gmx ? GURPS4.fromGMX(S, text) : GURPS4.fromGCS(S, j);
      } catch (err) {
        console.warn('импорт', f.name, err);
        toast(
          nm +
            (gmx
              ? 'файл gmentor не удалось разобрать: в нем нет нужных данных персонажа или он поврежден'
              : 'файл GCS не удалось разобрать: в нем нет нужных данных персонажа или он от другой версии GCS (поддерживается GCS 5)'),
          'bad'
        );
        return false;
      }
      c = {
        system: 'gurps4',
        portrait: '',
        theme: 'sea-night',
        items: [],
        attacks: [],
        journal: [],
        fields: {},
        token: blankToken(),
        ...g,
        // заметки из GCS — после обычных разделов «Биография», «История», «Близкие»
        texts: [...DEFAULT_TEXTS(), ...(g.texts || [])],
      };
      ensureTpl(c, S);
      // файл персонажа Warcraft АвПП (gmentor, GCS): раса и класс сеттинга, запас сил отдельным счетчиком, ресурс для заклинаний
      try {
        await avppImport(c, nm, ensureTpl);
      } catch (err) {
        console.warn('импорт АвПП', f.name, err);
      }
    }
    if (!c || typeof c !== 'object' || !c.system || !c.data) {
      toast(nm + `это не персонаж. ${FORMATS}`, 'bad');
      return false;
    }
    cleanChar(c);
    // свойства записей, которые приложение не считает (weapon_bonus, spell_bonus…): предупреждение, данные остаются
    const warn = ext && c.data && G$.ImportWarn ? G$.ImportWarn.text(c.data) : '';
    if (warn) toast(nm + warn);
    // тот же персонаж уже есть: обновить его (кампания, портрет и журнал остаются) или добавить копию
    const same = (have || []).find(x => x.system === c.system && normQ((x.name || '').trim()) === normQ((c.name || '').trim()));
    let how = 'new';
    if (same) {
      how = await choose(
        `«${c.name || 'Без имени'}» уже есть`,
        `Персонаж с таким именем и системой «${sysName(c.system)}» уже есть в списке. Обновить его данными из файла или добавить отдельной копией?`,
        [
          ['upd', 'Обновить существующего', true],
          ['copy', 'Добавить копию'],
          ['no', 'Отмена'],
        ]
      );
      if (!how || how === 'no') return false;
    }
    if (how === 'upd') {
      const old = (await api.charLoad(same.id)) || {};
      let n;
      if (ext) {
        // из GCS/gmentor приходят только данные листа: свое (портрет, токен, оформление, тексты) остается
        n = { ...old, ...c, id: old.id || same.id };
        for (const k of ['portrait', 'token', 'theme', 'tpl', 'fields', 'items', 'attacks']) if (old[k] !== undefined) n[k] = old[k];
        const T = [...(old.texts || [])];
        for (const t of c.texts || []) {
          const i = T.findIndex(x => x && t && x.title === t.title);
          if (i < 0) T.push(t);
          else if (t.html || t.text) T[i] = { ...T[i], ...t };
        }
        n.texts = T;
        // GURPS: свое из приложения остается (состояния, ресурсы, эффекты корзины, рецепты); раны и усталость — по выбору
        if (c.system === 'gurps4' && old.data && n.data) {
          for (const k of ['conds', 'res', 'bfx', 'recipes', 'origin', 'craftOpen', 'wndOpen'])
            if (old.data[k] !== undefined && n.data[k] === undefined) n.data[k] = old.data[k];
          if (
            (old.data.hpLost || old.data.fpLost) &&
            (await askOk('Оставить текущие раны и усталость (потерянные ЕЖ и ЕУ)?', 'Оставить'))
          ) {
            n.data.hpLost = old.data.hpLost || 0;
            n.data.fpLost = old.data.fpLost || 0;
          }
          // свои заметки к записям (по имени) остаются, если в файле их нет
          for (const k of ['traits', 'skills', 'spells', 'equip'])
            for (const x of n.data[k] || []) {
              const o = (old.data[k] || []).find(y => y.name === x.name && (y.specialization || '') === (x.specialization || ''));
              if (o && o.unotes && !x.unotes) x.unotes = o.unotes;
            }
        }
      } else n = { ...c, id: old.id || same.id };
      // кампания, календарь и журнал остаются свои, если в файле их нет
      for (const k of ['campaign', 'campId', 'calendar', 'calShared', 'journal'])
        if (old[k] !== undefined && (n[k] === undefined || n[k] === '' || (Array.isArray(n[k]) && !n[k].length))) n[k] = old[k];
      // история версий: состояние до обновления из файла остается снимком
      if (G$.Versions && old.id) await G$.Versions.snap(old, 'import', 'Перед обновлением из файла');
      await api.charSave(n);
      toast('Персонаж обновлен из файла: ' + (n.name || 'без имени') + pbMiss(c));
      return true;
    }
    c.id = uid();
    if (how === 'copy')
      c.name = copyName(
        c.name,
        (have || []).map(x => x.name)
      );
    await api.charSave(c);
    (have || []).push({ id: c.id, name: c.name, system: c.system });
    toast(
      (pb
        ? 'Персонаж PF2e из Pathbuilder добавлен: '
        : ext
          ? gmx
            ? 'Персонаж GURPS из gmentor добавлен: '
            : 'Персонаж GURPS из GCS добавлен: '
          : 'Персонаж добавлен: ') +
        (c.name || 'без имени') +
        pbMiss(c)
    );
    return true;
  };
  // что из файла Pathbuilder не нашлось в данных приложения (полный список — в тексте «Импорт из Pathbuilder»)
  const pbMiss = c => {
    const m = c.pbMiss || [];
    return m.length ? `. Не найдено в данных приложения: ${m.slice(0, 6).join(', ')}${m.length > 6 ? ` и еще ${m.length - 6}` : ''}` : '';
  };
  // удаление — в корзину: персонаж целиком ложится в kv home:trash, потом стирается
  const toTrash = async id => {
    const c = await api.charLoad(id);
    if (!c) return;
    const l = await trashGet();
    l.unshift({ at: Date.now(), c });
    await trashPut(l);
    await api.charDelete(id);
  };
  // возврат из корзины по id (кнопка «Вернуть» в сообщении об удалении)
  const fromTrash = async ids => {
    const l = await trashGet();
    let n = 0;
    for (const id of ids) {
      const i = l.findIndex(x => x.c && x.c.id === id);
      if (i < 0) continue;
      await api.charSave(l[i].c);
      l.splice(i, 1);
      n++;
    }
    await trashPut(l);
    if (n) toast(n > 1 ? `Возвращено: ${n}` : 'Персонаж возвращен');
    if (state.view === 'home') render();
  };
  const trashDlg = async () => {
    const l = await trashGet();
    const box = Rules.modal(
      HTM`<h2>Корзина</h2><p class="muted">Удаленные персонажи хранятся ${TRASH_DAYS} дней (не больше ${TRASH_MAX}).</p>${
        l.length
          ? HTM`<ul class="htrash">${l
              .map(
                (x, i) =>
                  HTM`<li class="row gap between"><span><b>${esc(x.c.name || 'Без имени')}</b> <small class="muted">${esc(sysName(x.c.system))}${
                    x.c.campaign ? ' · ' + esc(x.c.campaign) : ''
                  } · удален ${new Date(x.at).toLocaleDateString('ru-RU')}</small></span><span class="row gap">\
                    <button type="button" class="btn sm" data-trback="${i}">Вернуть</button><button type="button" class="btn ghost sm" data-trkill="${i}">Удалить навсегда</button></span></li>`
              )
              .join('')}</ul><div class="row gap"><button type="button" class="btn ghost sm" data-trall="1">Очистить корзину</button></div>`
          : '<p class="muted">Корзина пуста.</p>'
      }`,
      'wide'
    );
    box.onclick = async ev => {
      const t = ev.target.closest('button');
      if (!t) return;
      if (t.dataset.trback !== undefined) {
        const x = l[Number(t.dataset.trback)];
        if (!x) return;
        const c = x.c;
        if (await api.charLoad(c.id)) c.id = uid();
        await api.charSave(c);
        l.splice(Number(t.dataset.trback), 1);
        await trashPut(l);
        $('#mdl').remove();
        toast('Персонаж возвращен: ' + (c.name || 'без имени'));
        return render();
      }
      if (t.dataset.trkill !== undefined) {
        const x = l[Number(t.dataset.trkill)];
        if (!x || !(await askOk(`Удалить «${x.c.name || 'Без имени'}» навсегда? Вернуть его будет нельзя.`, 'Удалить навсегда'))) return;
        l.splice(Number(t.dataset.trkill), 1);
        await trashPut(l);
        $('#mdl').remove();
        return l.length ? trashDlg() : render();
      }
      if (t.dataset.trall) {
        if (!(await askOk(`Удалить навсегда всех из корзины (${l.length})? Вернуть их будет нельзя.`, 'Удалить навсегда'))) return;
        await trashPut([]);
        $('#mdl').remove();
        return render();
      }
    };
  };
  const isFiles = e => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  v.ondragleave = e => {
    if (isFiles(e) && !v.contains(e.relatedTarget)) $$('.home.fdrop', v).forEach(x => x.classList.remove('fdrop'));
  };
  v.ondragstart = e => {
    const a = e.target.closest('[data-cdrag]');
    if (a && e.target.tagName !== 'INPUT') e.dataTransfer.setData('text/char', a.dataset.cdrag);
  };
  v.ondragover = e => {
    if (!$('.home', v)) return;
    // файлы с диска: импорт по отпусканию
    if (isFiles(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      $('.home', v).classList.add('fdrop');
      return;
    }
    const t = e.target.closest('[data-ctab]');
    $$('.ctab.drop', v).forEach(x => x.classList.remove('drop'));
    if (t && t.dataset.ctab !== '') {
      e.preventDefault();
      t.classList.add('drop');
    }
  };
  v.ondrop = async e => {
    if (!$('.home', v)) return;
    if (isFiles(e)) {
      e.preventDefault();
      $$('.home.fdrop', v).forEach(x => x.classList.remove('fdrop'));
      let n = 0;
      for (const f of [...e.dataTransfer.files]) {
        if (!/\.(json|gcs|xml)$/i.test(f.name)) {
          toast(`«${f.name}»: это не персонаж. ${FORMATS}`, 'bad');
          continue;
        }
        if (await importFile({ name: f.name, text: (await f.text()).replace(/^\ufeff/, '') }, list)) n++;
      }
      if (n) render();
      return;
    }
    const t = e.target.closest('[data-ctab]'),
      id = e.dataTransfer.getData('text/char');
    $$('.ctab.drop', v).forEach(x => x.classList.remove('drop'));
    if (!t || !id || t.dataset.ctab === '') return;
    e.preventDefault();
    if (await bind(id, t.dataset.ctab === '-' ? '' : t.dataset.ctab)) render();
  };
  v.onchange = async e => {
    const t = e.target;
    if (t.dataset.hsys) {
      Lore.book(t.dataset.hsys).sys = t.value;
      Lore.save();
      return draw();
    }
    if (t.dataset.csel) {
      t.checked ? sel.add(t.dataset.csel) : sel.delete(t.dataset.csel);
      return draw();
    }
    if (t.dataset.bcamp) {
      let k = t.value;
      if (!k) return;
      const ids = [...sel],
        S0 = new Set(ids.map(id => (list.find(c => c.id === id) || {}).system));
      if (k === '__new') k = await newCamp(S0.size === 1 ? [...S0][0] : '');
      if (!k) return draw();
      let ok = 0;
      for (const id of ids) if (await bind(id, k === '-' ? '' : k, true)) ok++;
      toast(k === '-' ? `Убраны из кампании: ${ok}` : `В кампанию «${k}»: ${ok} из ${ids.length}`);
      sel.clear();
      return render();
    }
    if (!t.dataset.camp) return;
    let k = t.value;
    if (k === '__new') {
      const c = list.find(x => x.id === t.dataset.camp);
      k = await newCamp(c && c.system);
      if (k === null) return draw();
    }
    await bind(t.dataset.camp, k);
    return render();
  };
  v.onclick = async e => {
    let b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ctab !== undefined) {
      homeState.camp = b.dataset.ctab;
      saveHomeUi(homeState);
      return draw();
    }
    if (b.dataset.bclr) {
      sel.clear();
      return draw();
    }
    if (b.dataset.ball) {
      shown.forEach(id => sel.add(id));
      return draw();
    }
    if (b.dataset.bexp) {
      let n = 0;
      for (const id of [...sel]) {
        const c = await api.charLoad(id);
        if (c && (await api.charExport(c, G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null))) n++;
      }
      return toast(`Сохранено в файлы: ${n} из ${sel.size}`);
    }
    if (b.dataset.bdel) {
      const L = list.filter(c => sel.has(c.id));
      // удаление обратимо (корзина) — без вопроса: сообщение с кнопкой «Вернуть», Ctrl+Z тоже возвращает.
      // Корзина не резиновая: если в нее не влезет, самые старые записи пропадут насовсем — тогда спросить
      if (!L.length) return;
      const over = (await trashGet()).length + L.length - TRASH_MAX;
      if (
        over > 0 &&
        !(await askOk(
          L.length > TRASH_MAX
            ? `В корзину помещается ${TRASH_MAX} персонажей. Удалить ${L.length}? Вернуть получится только последние ${TRASH_MAX}, остальные удалятся насовсем.`
            : `Корзина почти полна: самые старые записи в ней (${over}) удалятся насовсем. Продолжить?`
        ))
      )
        return;
      for (const c of L) await toTrash(c.id);
      sel.clear();
      toastUndo(`Удалено: ${L.length}.`, () => fromTrash(L.map(c => c.id)));
      return render();
    }
    if (b.id === 'hTrash') return trashDlg();
    if (b.dataset.cnew) {
      const n = await askText('Название кампании');
      if (!n) return;
      const nb = Lore.byName(n.trim()) ? null : Lore.newCampaign(n.trim());
      homeState.camp = n.trim();
      saveHomeUi(homeState);
      await render();
      // новая кампания: сразу предложить дату в игре (окно можно закрыть — дата задается позже кнопкой «Задать дату»)
      if (nb) await dateDlg(nb);
      return;
    }
    if (b.dataset.hdate) {
      const B = Lore.book(b.dataset.hdate);
      return B ? dateDlg(B) : undefined;
    }
    if (b.dataset.hmk) {
      Lore.newCampaign(b.dataset.hmk);
      await Lore.relink();
      return render();
    }
    if (b.dataset.htable) return go('table', { tableCamp: b.dataset.htable });
    if (b.dataset.hnet) {
      if (G$.Net) G$.Net.prefer(b.dataset.hnet);
      return go('net');
    }
    if (b.dataset.hchron) return go('chron', { chronBook: b.dataset.hchron });
    if (b.dataset.hlore) return go('lore', { loreBook: b.dataset.hlore, lorePage: null });
    // переименовать кампанию: имя книги, у персонажей — по номеру книги (Lore.relink)
    if (b.dataset.hren) {
      const B = Lore.book(b.dataset.hren);
      if (!B) return;
      const n = ((await askText('Новое название кампании', B.name)) || '').trim();
      if (!n || n === B.name) return;
      if (Lore.byName(n)) return toast('Кампания с таким названием уже есть', 'bad');
      B.name = n;
      await Lore.flush();
      Lore.save();
      await Lore.flush();
      await Lore.relink();
      homeState.camp = n;
      saveHomeUi(homeState);
      toast('Кампания переименована');
      return render();
    }
    // удалить кампанию: книга лора с хроникой — после автокопии; персонажи остаются, без кампании
    if (b.dataset.hdel) {
      const B = Lore.book(b.dataset.hdel);
      if (!B) return;
      const mine = list.filter(c => c.campId === B.id || (!c.campId && c.campaign === B.name));
      if (
        !(await askOk(
          `Удалить кампанию «${B.name}»? Удалятся ее книга лора и хроника${(B.pages || []).length ? ` (страниц: ${B.pages.length})` : ''}. ` +
            (mine.length ? `Персонажи (${mine.length}) останутся — без кампании. ` : '') +
            'Перед удалением приложение сделает автокопию всех данных — из нее кампанию можно вернуть (Настройки, «Автокопии»).'
        ))
      )
        return;
      if (api.bakAuto) await api.bakAuto().catch(() => null);
      for (const x of mine) {
        const c = await api.charLoad(x.id);
        if (!c) continue;
        delete c.campId;
        c.campaign = '';
        await api.charSave(c);
      }
      Lore.dropBook(B.id);
      await Lore.flush();
      homeState.camp = '';
      saveHomeUi(homeState);
      toast('Кампания удалена. Вернуть можно из автокопии');
      return render();
    }
    if (b.dataset.hnew) {
      const B = Lore.book(b.dataset.hnew);
      // у системы кампании есть сеттинги (GURPS → АвПП с расами и классами): выбор между ней и ее сеттингами
      if (B.sys && !sys.some(y => y.base === B.sys)) return newChar(B.sys, B);
      state.newCamp = B.id;
      state.pickOnly = B.sys || '';
      b = $('[data-pick="new"]', v);
    }
    if (b.dataset.open) {
      state.step = 'name';
      return go('char', { charId: b.dataset.open, tab: 'sheet' });
    }
    if (b.dataset.pick) {
      const kind = b.dataset.pick;
      const box = Rules.modal(
        HTM`<h2>${kind === 'new' ? 'Новый персонаж' : 'Пустой бланк'}: система</h2><div class="sgrid tiles">${[
          ...sys.filter(x => !x.base),
          ...sys.filter(x => x.base && !sys.some(y => y.id === x.base)),
        ]
          .flatMap(x => [x, ...sys.filter(y => y.base === x.id)])
          .filter(x => !state.pickOnly || x.id === state.pickOnly || x.base === state.pickOnly)
          .map(
            x =>
              HTM`<button type="button" class="sys${x.base ? ' sub' : ''}" data-sysgo="${x.id}"${ENGINES[x.engine] || kind === 'builder' ? '' : ' disabled'}>${icon(x.base ? 'map' : 'package')}\
                <b>${esc(x.name)}</b>\
                <small>${
                  x.base ? 'сеттинг для ' + esc((sys.find(y => y.id === x.base) || {}).name || x.base) + ' · ' : ''
                }версия ${esc(x.version)}\
                ${ENGINES[x.engine] ? '' : ' · расчеты этой системы не подключены'}</small>\
                </button>`
          )
          .join('')}\
          </div>\
          <p class="muted">Другие системы ставятся в «Системы и пакеты».</p>`,
        'wide'
      );
      state.pickOnly = '';
      box.onclick = ev => {
        const t = ev.target.closest('[data-sysgo]');
        if (!t) return;
        $('#mdl').remove();
        const cb = state.newCamp && Lore.book(state.newCamp);
        state.newCamp = null;
        return kind === 'new' ? newChar(t.dataset.sysgo, cb) : openBuilder(t.dataset.sysgo);
      };
      return;
    }
    if (b.dataset.new) return newChar(b.dataset.new);
    if (b.dataset.builder) return openBuilder(b.dataset.builder);
    if (b.dataset.foe) return G$.FoeMaker && G$.FoeMaker.open();
    if (b.dataset.go2) return go(b.dataset.go2);
    if (b.id === 'hComp') return Rules.compendium();
    if (b.dataset.del) {
      const c = list.find(x => x.id === b.dataset.del);
      await toTrash(c.id);
      toastUndo('Персонаж удален: ' + (c.name || 'без имени') + '.', () => fromTrash([c.id]));
      return render();
    }
    if (b.dataset.dup) {
      const c = await api.charLoad(b.dataset.dup);
      const n = clone(c);
      n.id = uid();
      n.name = copyName(
        n.name,
        list.map(x => x.name)
      );
      await api.charSave(n);
      return render();
    }
    if (b.id === 'imp') {
      const f = await api.openText(['json', 'gcs', 'xml']);
      if (!f) return;
      // импорт кнопкой — один файл: новый персонаж сразу открывается (не надо искать его в списке)
      const before = new Set(list.map(x => x.id));
      if (!(await importFile(f, list))) return;
      const nu = list.find(x => !before.has(x.id));
      if (nu) {
        // файл с неполными данными может не открыться листом — тогда персонаж остается в списке, как раньше
        try {
          return await go('char', { charId: nu.id, tab: 'sheet', char: null });
        } catch (err) {
          console.warn('импорт: лист не открылся', err);
          return go('home');
        }
      }
      return render();
    }
    if (b.id === 'bkMake') {
      const f = await api.backupMake();
      if (f) toast('Копия сохранена: ' + f);
    }
    if (b.id === 'bkLoad') {
      const r = await api.backupRestore();
      if (r) {
        // лор, стол и их части в памяти устарели: без перезагрузки следующее сохранение затерло бы восстановленное
        const msg = `Восстановлено: персонажей ${r.chars}, макетов ${r.tpls}${r.tplSkip ? ` (свои новее, оставлены: ${r.tplSkip})` : ''}`;
        try {
          sessionStorage.setItem('vtt:afterReload', msg);
        } catch (e) {
          toast(msg);
        }
        location.reload();
      }
    }
  };
}
export { home };

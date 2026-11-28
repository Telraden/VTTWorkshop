import { G$ } from './reg.js';
import { $, $$, HTM, askText, cleanChar, clone, esc, icon, setTheme, toast, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { Campaign } from './campaign.js';
import { Lore } from './lore.js';
import { Rules } from './rules.js';
// Главная: список персонажей, кампании, импорт и резервные копии, плитки инструментов
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js.
async function home(v) {
  // имена приложения приходят через реестр: модуль подключен раньше app.js
  const { DEFAULT_TEXTS, ENGINES, blankToken, crumbs, ensureTpl, go, homeState, newChar, openBuilder, render, state, topAct } = G$;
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
  const [list, sys] = await Promise.all([api.charList(), api.sysList()]);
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
  const calK = B => (B.sys && SYS_CAL[B.sys]) || Campaign.calendarOf(null);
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
      K = Campaign.calendarOf(S),
      t0 = CAMP_CAL[B.id] || { ...K.start, h: K.start.h ?? 8 };
    const box = Rules.modal(
      HTM`<h2>Дата в игре: ${esc(B.name)}</h2><p class="muted">Одна дата на всех персонажей кампании: календарь каждого станет общим и покажет \
        эту дату. Дальше время, пропущенное у одного персонажа, идет у всех.</p>
        <div class="row gap"><label class="f">День<input type="number" min="1" data-cd="d" value="${t0.d}" style="width:5rem"></label>\
        <label class="f">Месяц<select data-cd="m">${K.months
          .map((m, i) => `<option value="${i}"${i === t0.m ? ' selected' : ''}>${esc(m[0])}</option>`)
          .join('')}</select></label>\
        <label class="f">Год${K.era ? ' (' + esc(K.era) + ')' : ''}<input type="number" data-cd="y" value="${t0.y}" style="width:7rem"></label>\
        <label class="f">Час<input type="number" min="0" max="23" data-cd="h" value="${t0.h}" style="width:5rem"></label></div>
        ${
          B.sys
            ? ''
            : '<p class="muted small">Система кампании не задана — календарь обычный. Свой календарь сеттинга (например, тамриэльский) будет, когда у кампании появится система.</p>'
        }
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
      <div class="row gap">${
        B
          ? HTM`<button type="button" class="btn sm" data-hnew="${B.id}">${icon('plus')}Новый персонаж</button><button type="button" class="btn ghost sm" data-htable="${B.id}\
            ">${icon('map')}Стол \
            кампании</button>\
            <button type="button" class="btn ghost sm" data-hchron="${B.id}">${icon('journal')}Хроника</button><button type="button" class="btn ghost sm" data-hlore="${B.id}\
            ">${icon('spellbook')}Лор</button>`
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
    const q = homeState.q.toLowerCase();
    let l = list.filter(
      c =>
        (!homeState.camp || (homeState.camp === '-' ? !c.campaign : c.campaign === homeState.camp)) &&
        (!q || [c.name, c.concept, c.campaign, sysName(c.system)].join(' ').toLowerCase().includes(q))
    );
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
      HTM`<article class="citem" draggable="true" data-cdrag="${c.id}" title="Перетащи на вкладку кампании, чтобы привязать">\
        <span class="ava">${c.name ? ini(c.name) : icon('character')}</span><button type="button" class="copen" data-open="${c.id}"><b>${esc(c.name || 'Без имени')}</b>\
        <small>${c.wiz ? '<i class="cdraft">создание не закончено</i> · ' : ''}${esc(sysName(c.system))}${brief(c) ? ' · ' + esc(brief(c)) : ''}${c.concept ? ' · ' + esc(c.concept) : ''}${
          c.updated ? ' · изменен ' + new Date(c.updated).toLocaleDateString('ru-RU') : ''
        }</small>\
        </button>
      <details class="camp-m${c.campaign ? '' : ' empty'}"><summary${c.campaign && c.campaign.length > 18 ? ` title="${esc(c.campaign)}"` : ''}>${icon('u-campaign')}<span>${esc(c.campaign || 'Кампания')}</span></summary>\
        <input class="camp" data-camp="${c.id}" value="${esc(c.campaign || '')}" placeholder="Название кампании" list="campList"></details>\
        <span class="row"><button type="button" class="x" data-dup="${c.id}" title="Копия">${icon('copy')}</button><button type="button" class="x" data-del="${c.id}\
        " \
        title="Удалить">${icon('delete')}</button>\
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
    $('#clist').innerHTML =
      groups
        .map(([k, x]) => (k ? `<h3 class="lvl">${esc(k)} <span class="badge">${x.length}</span></h3>` : '') + x.map(card).join(''))
        .join('') ||
      `<p class="muted">${list.length ? 'Никого не нашлось.' : 'Пока никого. Создай персонажа ниже или импортируй файл .json.'}</p>`;
  };
  v.innerHTML = HTM`<div class="home">
    <section class="blk"><div class="row between gap"><h2>Персонажи <span class="badge">${list.length}</span>\
    </h2><span class="row gap"><button type="button" class="btn ghost" id="imp">${icon('import')}Импорт</button><button type="button" class="btn ghost" id="bkMake" \
    title="Все персонажи, шаблоны и фрагменты одним файлом">${icon('export')}Резервная копия</button>\
    <button type="button" class="btn ghost" id="bkLoad">${icon('update')}Восстановить</button></span></div>
    <div class="hfilter">\
    <input id="hq" placeholder="Поиск по имени, концепции, кампании" value="${esc(homeState.q)}"><select id="hsort">\
    <option value="date">Сначала недавние</option><option value="name">По имени</option><option value="sys">По системе</option>\
    </select></div><div class="ctabs" id="ctabs"></div><div id="chub"></div>
    <datalist id="campList">${camps.map(k => `<option value="${esc(k)}">`).join('')}</datalist>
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
      <button type="button" class="sys" \
    data-go2="lore">${icon('journal')}<b>Лор и кампании</b>\
    <small>Миры и кампании: места, НИП, фракции, сессии, раздаточные материалы. Можно показывать игрокам на втором экране.</small>\
    </button>
      <button type="button" class="sys" data-go2="maps">${icon('u-builder-map')}<b>Картограф</b>\
    <small>Карты мира и регионов, боевые карты и подземелья. Сохраняются картинкой или переносятся на стол.</small></button>
      <button type="button" class="sys" data-go2="tokens">${icon('character')}<b>Мастерская токенов</b>\
    <small>Токен из любой картинки: форма, рамка, фон, оттенок и подпись. Сохраняется картинкой, персонажу или в библиотеку.</small>\
    </button>
      <button type="button" class="sys" id="hComp">${icon('search')}<b>Компендиум</b><small>Поиск по правилам и пакетам, хоумбрю. Открывается \
    из любого места: Ctrl+Q.</small>\
    </button>
      <button type="button" class="sys" data-go2="mass">${icon('shield')}<b>Массовый бой</b><small>Армии, сила отрядов, стратегии и раунды \
    боя по GURPS Mass Combat.</small>\
    </button>
      <button type="button" class="sys" data-go2="gurps">${icon('spellbook')}<b>Мастерская GURPS</b>\
    <small>Свои черты, навыки, заклинания и снаряжение для gmentor и GCS.</small></button>
      <button type="button" class="sys" data-go2="systems">${icon('package')}<b>Системы и пакеты</b>\
    <small>Установленные системы, пакеты контента, папка хоумбрю.</small></button></div></section></div>`;
  $('#hsort').value = homeState.sort;
  if (homeState.camp && homeState.camp !== '-' && !camps.includes(homeState.camp)) homeState.camp = '';
  draw();
  $('#hq').oninput = e => {
    homeState.q = e.target.value;
    draw();
  };
  $('#hsort').onchange = e => {
    homeState.sort = e.target.value;
    draw();
  };
  // привязка персонажа к кампании: системы должны совпадать (кампания без системы получает систему персонажа)
  const bind = async (cid, name) => {
    const c = await api.charLoad(cid);
    if (!c) return false;
    name = (name || '').trim();
    const cb = name && Lore.byName(name),
      B = cb && Lore.book(cb.id);
    if (B && B.sys && B.sys !== c.system) {
      toast(`Нельзя: кампания «${name}» идет по системе «${sysName(B.sys)}», а персонаж — «${sysName(c.system)}»`, 'bad');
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
    toast(name ? `${c.name || 'Персонаж'} → кампания «${name}»` : 'Убран из кампании');
    return true;
  };
  v.ondragstart = e => {
    const a = e.target.closest('[data-cdrag]');
    if (a && e.target.tagName !== 'INPUT') e.dataTransfer.setData('text/char', a.dataset.cdrag);
  };
  v.ondragover = e => {
    const t = e.target.closest('[data-ctab]');
    $$('.ctab.drop', v).forEach(x => x.classList.remove('drop'));
    if (t && t.dataset.ctab !== '') {
      e.preventDefault();
      t.classList.add('drop');
    }
  };
  v.ondrop = async e => {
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
    if (!t.dataset.camp) return;
    await bind(t.dataset.camp, t.value);
    return render();
  };
  v.onclick = async e => {
    let b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ctab !== undefined) {
      homeState.camp = b.dataset.ctab;
      return draw();
    }
    if (b.dataset.cnew) {
      const n = await askText('Название кампании');
      if (!n) return;
      const nb = Lore.byName(n.trim()) ? null : Lore.newCampaign(n.trim());
      homeState.camp = n.trim();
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
    if (b.dataset.hchron) return go('chron', { chronBook: b.dataset.hchron });
    if (b.dataset.hlore) return go('lore', { loreBook: b.dataset.hlore, lorePage: null });
    if (b.dataset.hnew) {
      const B = Lore.book(b.dataset.hnew);
      if (B.sys) return newChar(B.sys, B);
      state.newCamp = B.id;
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
          .map(
            x =>
              HTM`<button type="button" class="sys${x.base ? ' sub' : ''}" data-sysgo="${x.id}"${ENGINES[x.engine] || kind === 'builder' ? '' : ' disabled'}>${icon(x.base ? 'map' : 'package')}\
                <b>${esc(x.name)}</b>\
                <small>${
                  x.base ? 'сеттинг для ' + esc((sys.find(y => y.id === x.base) || {}).name || x.base) + ' · ' : ''
                }версия ${esc(x.version)}\
                ${ENGINES[x.engine] ? '' : ' · движок не найден'}</small>\
                </button>`
          )
          .join('')}\
          </div>\
          <p class="muted">Другие системы ставятся в «Системы и пакеты».</p>`,
        'wide'
      );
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
    if (b.dataset.go2) return go(b.dataset.go2);
    if (b.id === 'hComp') return Rules.compendium();
    if (b.dataset.del) {
      const c = list.find(x => x.id === b.dataset.del);
      if (!confirm(`Удалить «${c.name || 'Без имени'}»? Это необратимо. Перед удалением можно сделать резервную копию.`)) return;
      await api.charDelete(c.id);
      toast('Персонаж удален: ' + (c.name || 'без имени'));
      return render();
    }
    if (b.dataset.dup) {
      const c = await api.charLoad(b.dataset.dup);
      const n = clone(c);
      n.id = uid();
      n.name = (n.name || '') + ' (копия)';
      await api.charSave(n);
      return render();
    }
    if (b.id === 'imp') {
      const f = await api.openText(['json', 'gcs', 'xml']);
      if (!f) return;
      let j;
      // «Файл ментора» (.xml gmentor) — свой разбор; остальное — JSON
      const gmx = GURPS4.isGmx && GURPS4.isGmx(f.text);
      try {
        j = gmx ? { gmx: true } : JSON.parse(f.text);
      } catch (err) {
        return toast('Не удалось открыть файл: ' + err.message, 'bad');
      }
      let c = j;
      if (gmx || (j && j.version && j.attributes && (j.traits || j.skills))) {
        const S = await api.sysGet('gurps4');
        await GURPS4.lib(S);
        let g;
        try {
          g = gmx ? GURPS4.fromGMX(S, f.text) : GURPS4.fromGCS(S, j);
        } catch (err) {
          return toast('Не удалось разобрать файл: ' + err.message, 'bad');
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
        toast((gmx ? 'Персонаж GURPS из gmentor: ' : 'Персонаж GURPS из GCS: ') + c.name);
      }
      if (!c.system || !c.data) return toast('Это не файл персонажа', 'bad');
      cleanChar(c);
      c.id = uid();
      await api.charSave(c);
      toast('Персонаж добавлен: ' + (c.name || 'без имени'));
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
        const msg = `Восстановлено: персонажей ${r.chars}, шаблонов ${r.tpls}${r.tplSkip ? ` (свои новее, оставлены: ${r.tplSkip})` : ''}`;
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

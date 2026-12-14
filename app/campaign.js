import { G$, bus, reg } from './reg.js';
import { HTM, $, esc, icon, normQ, toast, uid, askOk, askForm, cleanHTML } from './util.js';
import { RichEdit } from './rich-edit.js';
import { Tpl } from './sheet-layout.js';
import * as CC from './cal-calc.js';
import { Chars } from './data-io.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Campaign: () => Campaign });
// Календарь кампании и журналы персонажа (книга со страницами)
// VTT Workshop © Sardor Isakhodjaev
const Campaign = (() => {
  let C,
    save = () => {},
    blank = false;
  // Календарь берется из пакета системы (sys.calendar); если его нет — обычный.
  const GREG = {
    era: '',
    months: [
      ['января', 31],
      ['февраля', 28],
      ['марта', 31],
      ['апреля', 30],
      ['мая', 31],
      ['июня', 30],
      ['июля', 31],
      ['августа', 31],
      ['сентября', 30],
      ['октября', 31],
      ['ноября', 30],
      ['декабря', 31],
    ],
    week: ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'],
    start: { y: 2026, m: 0, d: 1, h: 8 },
  };
  const PARTS = [
    [0, 'Ночь'],
    [5, 'Рассвет'],
    [7, 'Утро'],
    [12, 'День'],
    [17, 'Вечер'],
    [21, 'Ночь'],
  ];
  let CAL = GREG;
  function bind(sys, c, saveFn, isBlank) {
    CAL = campCal(c && (c.campId || c.campaign)) || sys.calendar || GREG;
    C = c;
    save = saveFn || (() => {});
    blank = !!isBlank;
  }
  // длина месяца m в году y: високосный день (CAL.leap = { m, every, d }) добавляется раз в every лет
  // (расчеты — в cal-calc.js, общие с окном календаря на столе)
  const mdays = (m, y, K = CAL) => CC.mdays(K, m, y);
  function cal() {
    if (!C.calendar) C.calendar = { ...CAL.start, h: CAL.start.h ?? 8, log: [] };
    C.calendar.log = C.calendar.log || [];
    return C.calendar;
  }
  // порядковый номер дня от начала летоисчисления — для дня недели
  const dayIndex = t => CC.dayIndex(CAL, t);
  // сколько месяцев начинается между датами a и b (праздничные дни вне месяцев не считаются): для стоимости жизни (gurps-living.js)
  function monthsBetween(K, a, b) {
    K = K || CAL;
    let n = 0,
      y = a.y,
      m = a.m;
    const L = K.months.length;
    for (let guard = 0; guard < 2000 && (y < b.y || (y === b.y && m < b.m)); guard++) {
      m++;
      if (m >= L) {
        m = 0;
        y++;
      }
      if (!(K.months[m] && K.months[m][2])) n++;
    }
    return n;
  }
  // сдвиг на часы, можно дробные (+10 мин = 1/6): минуты в t.min
  const addHours = (t, hrs) => CC.addHours(CAL, t, hrs);
  const part = h => {
    let p = PARTS[0][1];
    for (const [from, n] of PARTS) if (h >= from) p = n;
    return p;
  };
  // число и месяц; праздничный день вне месяцев — только название
  const dayName = (K, t) => (K.months[t.m][2] && mdays(t.m, t.y, K) <= 1 ? K.months[t.m][0] : `${t.d} ${K.months[t.m][0]}`);
  // день недели: праздничные дни вне месяцев (Харптос) в счет недели не входят — декада начинается заново с месяца
  const fest = (i, K = CAL) => !!(K.months[i] && K.months[i][2]);
  const wdOf = (t, K = CAL) => CC.wdOf(K, t);
  const wd = t => wdOf(t);
  function fmt(t, withTime = true) {
    return `${fest(t.m) ? '' : wd(t) + ', '}${dayName(CAL, t)}${CAL.era ? ' ' + CAL.era : ''} ${t.y}${
      withTime ? ` · ${CC.hm(t)}, ${part(t.h).toLowerCase()}` : ''
    }`;
  }
  const stamp = () => fmt(cal(), true);

  // общий календарь кампании: время одно на всех персонажей с этой кампанией
  // Пока лист открыт, общий календарь мог уйти вперед (стол двигает время в пути). Перед записью он перечитывается:
  // если он новее того, что видел лист, время берется из него, а правка листа ложится поверх
  // (сдвиг на часы — от его времени; события, луны, сезоны, журнал — как на листе). Явно заданная дата (how='set') главнее.
  const TIME = ['y', 'm', 'd', 'h', 'wshift'];
  function touched(how, hrs) {
    const t = cal(),
      prev = t.stamp || 0,
      c0 = C,
      sv = save;
    t.stamp = Date.now();
    // общий календарь включен, пока его не выключили на листе (так же он и читается в app.js)
    if (c0.calShared === false || !(c0.campId || c0.campaign)) return;
    const key = 'cal:' + (c0.campId || c0.campaign);
    return api
      .kvGet(key, null)
      .then(sh => {
        if (sh && how !== 'set' && (sh.stamp || 0) > prev) {
          const base = {};
          for (const k of TIME) if (sh[k] !== undefined) base[k] = sh[k];
          if (!('wshift' in base)) delete t.wshift;
          Object.assign(t, how === 'skip' ? addHours({ ...t, ...base }, hrs) : base);
          t.stamp = Date.now();
          // лист уже записан со старым временем — записать еще раз
          if (C === c0) sv(true);
          else Chars.save(c0);
        }
        return api.kvSet(key, t);
      })
      .catch(e => {
        console.error(e);
        toast('Календарь кампании не записан', 'bad');
      });
  }
  let setOpen = false;
  function skip(hrs, why) {
    const t = cal(),
      from = fmt(t),
      d0 = dayIndex(t),
      m0 = { y: t.y, m: t.m };
    Object.assign(t, addHours(t, hrs));
    {
      const d1 = dayIndex(t),
        hit = (t.events || []).filter(ev => {
          let n = CC.evDay(CAL, { ...t, y: t.y }, ev);
          // ежегодное событие уже прошло — его день в следующем году (с учетом високосного дня того года)
          if (!ev.y && n < d0) n = CC.evDay(CAL, { ...t, y: t.y + 1 }, ev);
          return n > d0 && n <= d1;
        });
      if (hit.length) toast('Наступило: ' + hit.map(ev => ev.text).join('; '));
    }
    t.log.unshift({ at: new Date().toISOString(), from, to: fmt(t), why: why || '' });
    t.log.length = Math.min(t.log.length, 40);
    touched('skip', hrs);
    save(true);
    // календарь листнули вперед: время отдыха (rest.js предложит восстановление)
    if (hrs > 0) bus.emit('timePass', { min: Math.round(hrs * 60), src: 'calendar' });
    const nm = hrs > 0 ? monthsBetween(CAL, m0, t) : 0;
    if (nm > 0) bus.emit('monthPass', { n: nm, src: 'calendar' });
  }
  function untilMorning() {
    const t = cal();
    const h = t.h < 7 ? 7 - t.h : 24 - t.h + 7;
    skip(h, 'До утра');
  }

  // ---------- виджет «Календарь» ----------
  // луны (свой цикл в днях) и события на датах (по мотивам Simple Calendar)
  // время года: последнее, чей начальный месяц уже наступил (до первого в году действует последнее в списке); день — от восхода до заката
  const seasonNow = t => {
    const L = [...(t.seasons || [])].sort((a, b) => a.from - b.from);
    if (!L.length) return null;
    return [...L].reverse().find(s => s.from <= t.m) || L[L.length - 1];
  };
  const seasonLine = t => {
    const s = seasonNow(t);
    if (!s) return '';
    const h = Number(t.h) || 0,
      day = h >= s.rise && h < s.set;
    return `<p class="small"><b>${esc(s.name)}</b>: восход ${s.rise}:00, закат ${s.set}:00 · сейчас ${day ? 'день' : 'ночь'}</p>`;
  };
  const phase = (t, m) => CC.phase(CAL, t, m);
  const evNext = (t, ev) => CC.evNext(CAL, t, ev);
  // луны листа или, пока их не задавали, луны календаря (Тамриэль: Массер и Секунда)
  const moons = t => CC.moonsOf(CAL, t);
  // свой список лун листа: первая правка берет луны календаря за основу
  const ownMoons = t => (Array.isArray(t.moons) ? t.moons : moons(t).map(m => ({ ...m })));
  function calendarHTML(it) {
    if (blank)
      return HTM`<h3>Календарь</h3><div class="row gap"><span>Дата</span><span class="ffl" data-ff="t" data-fn="cal_date" data-fv="">\
        </span><span>Время</span><span class="ffl num" data-ff="t" data-fn="cal_time" data-fv=""></span></div>`;
    const t = cal();
    const opt = (arr, v) => arr.map((x, i) => `<option value="${i}"${i === v ? ' selected' : ''}>${esc(x)}</option>`).join('');
    return HTM`<h3>Календарь кампании</h3>
      <div class="cal-now"><div class="cal-date">${fest(t.m) ? '' : esc(wd(t)) + ', '}<b>${t.d} ${esc(CAL.months[t.m][0])}</b>${CAL.era ? ' ' + esc(CAL.era) : ''} \
      ${t.y} <button type="button" class="btn ghost sm" data-calopen="1">${icon('wizard')}Задать дату</button>\
      </div><div class="cal-time"><span class="cal-h">${CC.hm(t)}</span> <span class="badge">${part(t.h)}</span>\
      </div></div>
      <div class="cal-sun"><span style="left:${(t.h / 24) * 100}%"></span></div>
      <div class="pal cal-skip">\
      <button type="button" class="pal-i" data-cal="-1">−1 час</button><button type="button" class="pal-i" data-cal="1">+1 час</button>\
      <button type="button" class="pal-i" data-cal="4">+4 часа</button><button type="button" class="pal-i" data-cal="8">+8 часов</button>\
      <button type="button" class="pal-i" data-cal="morning">До утра</button><button type="button" class="pal-i" data-cal="24">+1 день</button>\
      <button type="button" class="pal-i" data-cal="168">+7 дней</button></div>
      ${
        setOpen || (!t.log.length && !t.touchedOnce)
          ? HTM`<div class="card pad cal-setbox"><h4>Дата и время${!t.log.length ? ' начала кампании' : ''}</h4>
        <div class="grid3 cal-set">\
            <label class="f">День<input type="number" min="1" max="${mdays(t.m, t.y)}" data-cals="d" value="${t.d}"></label>\
            <label class="f">Месяц<select data-cals="m">${opt(
              CAL.months.map(m => m[0]),
              t.m
            )}</select>\
            </label><label class="f">Год${CAL.era ? ' (' + esc(CAL.era) + ')' : ''}<input type="number" data-cals="y" value="${t.y}">\
            </label><label class="f">Час<input type="number" min="0" max="23" data-cals="h" value="${t.h}"></label><label class="f">День недели<select data-calwd="1">${CAL.week
              .map(w => `<option${w === wd(t) ? ' selected' : ''}>${esc(w)}</option>`)
              .join('')}\
            </select>\
            </label></div>
        <p class="muted small">Если по сюжету сегодня другой день недели, поменяй его — дальше дни пойдут от него.</p>
        ${
          C.campaign
            ? HTM`<label class="chk"><input type="checkbox" data-calshare="1"${C.calShared ? ' checked' : ''}><span>Общий календарь кампании «${esc(C.campaign)}»: время \
              одно для всех ее персонажей</span>\
              </label>`
            : '<p class="muted small">Чтобы время было общим для группы, укажи кампанию персонажу на главной.</p>'
        }\
            
        \
            <div class="row gap">\
            <button type="button" class="btn sm" data-calopen="0">Готово</button>${
              t.log.length ? '<button type="button" class="btn ghost sm" data-callogclr="1">Очистить журнал времени</button>' : ''
            }\
            </div>\
            </div>`
          : ''
      }\
      
      \
      ${(() => {
        const E = (t.events || [])
            .map((ev, i) => ({ ev, i, n: evNext(t, ev) }))
            .filter(x => x.n >= 0)
            .sort((a, b) => a.n - b.n),
          today = E.filter(x => x.n === 0);
        return HTM`${today.length ? `<p class="cal-ev-now"><b>Сегодня:</b> ${today.map(x => esc(x.ev.text)).join('; ')}</p>` : ''}${
          moons(t).length
            ? `<p class="small">${moons(t)
                .map(m => `<b>${esc(m.name)}</b>: ${phase(t, m)}`)
                .join(' · ')}</p>`
            : ''
        }\
          ${seasonLine(t)}
        \
          <details class="pickbox">\
          <summary>События и луны${E.length ? ` (ближайших: ${E.length})` : ''}</summary>
          ${
            E.length
              ? HTM`<ul class="log">${E.slice(0, 8)
                  .map(
                    x =>
                      HTM`<li>${x.ev.d} ${esc(CAL.months[x.ev.m][0])}${x.ev.y ? ' ' + x.ev.y : ' (каждый год)'} — <b>${esc(x.ev.text)}</b> <small class="muted">${x.n ? 'через ' + x.n + ' дн.' : 'сегодня'}\
                        </small> \
                        <button type="button" class="x" data-calevdel="${x.i}" data-tip="Убрать" aria-label="Убрать">×</button>\
                        </li>`
                  )
                  .join('')}\
                </ul>`
              : '<p class="muted small">Событий впереди нет.</p>'
          }\
          
          \
          <div class="row gap"><button type="button" class="btn ghost sm" data-calevadd="1">${icon('plus')}Добавить событие</button></div>
          <h4>Луны</h4>${
            moons(t)
              .map(
                (m, i) =>
                  HTM`<div class="row gap small"><b>${esc(m.name)}</b><span class="muted">цикл ${m.cycle} дн., сдвиг ${m.shift || 0}</span>\
                    <button type="button" class="x" data-calmdel="${i}" data-tip="Убрать" aria-label="Убрать">×</button></div>`
              )
              .join('') ||
            '<p class="muted small">Лун пока нет. Добавь луну: название и сколько дней длится ее цикл. «Сдвиг» подгоняет фазу под сегодняшний день.</p>'
          }<div class="row gap"><button type="button" class="btn ghost sm" data-calmadd="1">${icon('plus')}Добавить луну</button></div>\
          
          \
          <h4>Времена года</h4>${
            (t.seasons || [])
              .map(
                (s, i) =>
                  HTM`<div class="row gap small"><b>${esc(s.name)}</b><span class="muted">с месяца «${esc((CAL.months[s.from] || [''])[0])}», восход ${s.rise}:00, закат ${s.set}\
                    :00</span>\
                    <button type="button" class="x" data-calsdel="${i}" data-tip="Убрать" aria-label="Убрать">×</button></div>`
              )
              .join('') ||
            '<p class="muted small">Времен года пока нет. Добавь: название, месяц начала, час восхода и заката — тогда календарь покажет, день сейчас или ночь.</p>'
          }\
          
          \
          <div class="row gap"><button type="button" class="btn ghost sm" data-calsadd="1">${icon('plus')}Добавить время года</button></div></details>`;
      })()}\
      
      \
      <details class="pickbox">\
      <summary>Пропустить другое время</summary>
        <div class="row gap"><input type="number" id="calN" value="3" min="1" style="width:5rem">\
      <select id="calU"><option value="1">часов</option><option value="24" selected>дней</option><option value="168">недель</option>\
      </select><input id="calWhy" placeholder="Что происходило (необязательно)"><button type="button" class="btn ghost sm" data-cal="custom">Пропустить</button>\
      </div>
      </details>
      ${
        t.log.length
          ? `<details class="pickbox"><summary>Прошедшее время</summary><ul class="log">${t.log
              .slice(0, 12)
              .map(l => `<li>${esc(l.from)} → <b>${esc(l.to)}</b>${l.why ? ` · ${esc(l.why)}` : ''}</li>`)
              .join('')}</ul></details>`
          : ''
      }`;
  }

  // ---------- виджет «Журналы» (книга со страницами) ----------
  let book = null,
    pageIx = 0,
    q = '',
    jf = ''; // фильтр записей: '' все, 'quest' все квесты, 'main', 'side', 'active'
  const QK = { note: 'Запись', main: 'Основной квест', side: 'Побочный квест' },
    QS = { active: 'Активен', done: 'Выполнен', failed: 'Провален' },
    isQ = n => n.kind === 'main' || n.kind === 'side';
  function books() {
    C.books = C.books && C.books.length ? C.books : ['Дневник'];
    (C.journal || []).forEach(n => {
      if (!n.book) n.book = C.books[0];
    });
    return C.books;
  }
  // текст записи и точки «Дописать» (0.046 — общий редактор): html, простой текст text для поиска и выгрузки, tx — каким
  // был text при последней правке в редакторе. Запись до 0.046 (только text) или текст, измененный не здесь (прежний
  // виджет журнала), показывается абзацами из text — ничего не теряется.
  const jHtml = n => (n.html != null && (n.tx == null || n.tx === (n.text || '')) ? cleanHTML(n.html) : RichEdit.fromText(n.text));
  const jEd = (n, attr, ph, ff) =>
    `${RichEdit.bar({ keys: ['ol', 'chk', 'table'] })}<div class="rx jtx" data-rx="at" ${attr} contenteditable="true" spellcheck="true" lang="ru" role="textbox" aria-multiline="true" aria-label="${esc(ph)}" data-ph="${esc(ph)}"${
      ff ? ` data-ff="m" data-fn="${ff}" data-fv="${esc(n.text || '')}"` : ''
    }>${jHtml(n)}</div>`;
  function journalHTML(it) {
    if (blank) return `<h3>Журнал</h3><div class="ffb" style="height:24em" data-ff="m" data-fn="journal" data-fv=""></div>`;
    const B = books();
    if (!B.includes(book)) book = B[0];
    const all = (C.journal || [])
      .filter(
        n => n.book === book && (!q || normQ([n.title, n.text, ...(n.steps || []).map(x => x.game + ' ' + x.text)].join(' ')).includes(q))
      )
      .filter(n => !jf || (jf === 'quest' && isQ(n)) || (jf === 'active' && isQ(n) && (n.status || 'active') === 'active') || n.kind === jf)
      // квесты по порядку: активные, потом выполненные и проваленные; обычные записи — как были
      .map((n, i) => [n, i])
      .sort(([a, i], [b, j]) => {
        const r = x => (isQ(x) ? ((x.status || 'active') === 'active' ? 0 : 1) : 2);
        return jf ? r(a) - r(b) || i - j : i - j;
      })
      .map(([n]) => n);
    const per = Number(it.p.spread ?? 2) || 1,
      pages = Math.max(1, Math.ceil(all.length / per));
    pageIx = Math.min(pageIx, pages - 1);
    const shown = all.slice(pageIx * per, pageIx * per + per);
    const entry = (n, i) =>
      HTM`<article class="jpage" data-jid="${n.id}"><div class="jp-num">${pageIx * per + i + 1}</div>
      <div class="jq-row${isQ(n) ? ' q ' + (n.status || 'active') : ''}"><select data-j="kind" data-tip="Вид записи" aria-label="Вид записи">${Object.entries(
        QK
      )
        .map(([k, v]) => `<option value="${k}"${(n.kind || 'note') === k ? ' selected' : ''}>${v}</option>`)
        .join('')}</select>${
        isQ(n)
          ? `<select data-j="status" data-tip="Статус квеста" aria-label="Статус квеста">${Object.entries(QS)
              .map(([k, v]) => `<option value="${k}"${(n.status || 'active') === k ? ' selected' : ''}>${v}</option>`)
              .join('')}</select>`
          : ''
      }</div>
      <input class="jt" data-j="title" value="${esc(n.title)}" placeholder="${isQ(n) ? 'Название квеста' : 'Заголовок записи'}">${
        isQ(n)
          ? `<div class="jq-meta"><input data-j="giver" value="${esc(n.giver || '')}" placeholder="Кто дал"><input data-j="reward" value="${esc(n.reward || '')}" placeholder="Награда"></div>`
          : ''
      }
      <div class="jp-meta">\
        ${icon('journal')}<input class="jsd" data-j="game" value="${esc(n.game || '')}" placeholder="Дата в игре" data-tip="Дата в игре — можно исправить вручную" aria-label="Дата в игре — можно исправить вручную"><input \
        class="jsd jdd muted" data-j="date" value="${esc(n.date || '')}" placeholder="Дата за столом" data-tip="Дата за столом — можно исправить вручную" aria-label="Дата за столом — можно исправить вручную"><button \
        type="button" class="x" data-jstamp="${n.id}" data-tip="Поставить текущую дату кампании" aria-label="Поставить текущую дату кампании">⌚</button>\
        <button type="button" class="x" data-jdel="${n.id}" data-tip="Удалить запись" aria-label="Удалить запись">×</button></div>
      ${jEd(n, 'data-j="text"', 'Что случилось…', 'journal_' + n.id)}${(n.steps || [])
        .map(
          x =>
            `<div class="jstep" data-jsid="${x.id}"><div class="jp-meta"><input class="jsd" data-js="game" value="${esc(x.game || '')}" placeholder="Дата в игре" data-tip="Дата в игре — можно исправить вручную" aria-label="Дата в игре — можно исправить вручную"><input class="jsd jdd muted" data-js="date" value="${esc(x.date || '')}" placeholder="Дата за столом" data-tip="Дата за столом — можно исправить вручную" aria-label="Дата за столом — можно исправить вручную"><button type="button" class="x" data-jsstamp="${x.id}" data-tip="Поставить текущую дату кампании" aria-label="Поставить текущую дату кампании">⌚</button><button type="button" class="x" data-jsdel="${x.id}" data-tip="Удалить эту точку" aria-label="Удалить эту точку">×</button></div>${jEd(x, 'data-js="text"', 'Что случилось дальше…')}</div>`
        )
        .join('')}<button type="button" class="btn ghost sm jstep-add" data-jsadd="${n.id}">${icon('plus')}Дописать (новая дата)</button>\
        </article>`;
    return HTM`<div class="jhead"><h3>Журналы</h3><nav class="stabs">${B.map(
      b => `<button type="button" class="stab${b === book ? ' on' : ''}" data-jbook="${esc(b)}">${esc(b)}</button>`
    ).join('')}\
      <button \
      type="button" class="stab add" data-jbookadd="1" data-tip="Новый журнал" aria-label="Новый журнал">+</button>\
      </nav></div>
      <div class="jtools"><input class="jq" id="jq" placeholder="Поиск по записям" value="${esc(q)}">\
      <button type="button" class="btn sm" data-jadd="1">${icon('plus')}Новая запись</button><button type="button" class="btn ghost sm" data-jadd="main">+ основной квест</button><button type="button" class="btn ghost sm" data-jadd="side">+ побочный квест</button>${
        B.length > 1
          ? HTM`<button type="button" class="btn ghost sm" data-jbookren="1">Переименовать</button><button type="button" class="btn ghost sm" data-jbookdel="1">Удалить \
            журнал</button>`
          : '<button type="button" class="btn ghost sm" data-jbookren="1">Переименовать</button>'
      }\
      </div>
      \
      <div class="seg jfilt" role="radiogroup" aria-label="Какие записи показать">${[
        ['', 'Все'],
        ['quest', 'Квесты'],
        ['main', 'Основные'],
        ['side', 'Побочные'],
        ['active', 'Активные'],
      ]
        .map(
          ([k, n]) =>
            `<button type="button" role="radio" aria-checked="${jf === k}" class="${jf === k ? 'on' : ''}" data-jf="${k}">${n}</button>`
        )
        .join('')}</div>
      <div class="jspread per${per}">${
        shown.map(entry).join('') ||
        HTM`<div class="jpage empty"><p class="muted">${
          q ? 'Ничего не нашлось.' : 'Записей пока нет. Нажми «Новая запись» — дата из календаря кампании подставится сама.'
        }\
          </p>\
          </div>`
      }\
      </div>
      \
      <div class="jnav">\
      <button type="button" class="x" data-jpg="-1"${pageIx ? '' : ' disabled'}>‹</button><span>Разворот ${pageIx + 1} из ${pages} · записей ${all.length}</span>\
      <button type="button" class="x" data-jpg="1"${pageIx < pages - 1 ? '' : ' disabled'}>›</button></div>`;
  }

  // события: вызываются из листа (Sheet) до его собственных обработчиков
  function onClick(b, rerender) {
    if (b.dataset.cal) {
      const v = b.dataset.cal;
      if (v === 'morning') untilMorning();
      else if (v === 'custom') {
        const n = Number($('#calN').value) || 0,
          u = Number($('#calU').value) || 1;
        if (!n) return true;
        skip(n * u, $('#calWhy').value.trim());
      } else skip(Number(v), '');
      return true;
    }
    // поля добавления — в окне, на листе только кнопки (решение автора 14.12.2026)
    if (b.dataset.calevadd) {
      const t = cal();
      askForm(
        'Новое событие',
        [
          {
            k: 'text',
            label: 'Что произойдет',
            ph: 'Например, ярмарка в столице',
            req: true,
            maxlength: 120,
            reqMsg: 'Впиши, что произойдет.',
          },
          { k: 'd', label: 'День', type: 'number', value: t.d, min: 1, int: true, req: true, reqMsg: 'Впиши день месяца.' },
          { k: 'm', label: 'Месяц', type: 'select', value: t.m, opts: CAL.months.map((m, i) => [i, m[0]]) },
          { k: 'y', label: 'Год', type: 'number', int: true, hint: 'Пусто — событие повторяется каждый год.' },
        ],
        {
          check: v => {
            const dm = (CAL.months[Number(v.m)] || [])[1];
            return dm && v.d > dm ? { d: `В этом месяце ${dm} дн.` } : {};
          },
        }
      ).then(v => {
        if (!v) return;
        (t.events = t.events || []).push({ d: v.d, m: Number(v.m) || 0, y: v.y || 0, text: v.text });
        touched();
        save(true);
      });
      return true;
    }
    if (b.dataset.calevdel !== undefined) {
      cal().events.splice(Number(b.dataset.calevdel), 1);
      touched();
      save(true);
      return true;
    }
    if (b.dataset.calsadd) {
      const t = cal();
      askForm('Новое время года', [
        { k: 'name', label: 'Название', ph: 'Например, Лето', req: true, maxlength: 40, reqMsg: 'Впиши название времени года.' },
        { k: 'from', label: 'С какого месяца', type: 'select', value: 0, opts: CAL.months.map((m, i) => [i, m[0]]) },
        {
          k: 'rise',
          label: 'Час восхода',
          type: 'number',
          value: 6,
          min: 0,
          max: 23,
          int: true,
          req: true,
          reqMsg: 'Впиши час от 0 до 23.',
        },
        {
          k: 'set',
          label: 'Час заката',
          type: 'number',
          value: 20,
          min: 0,
          max: 23,
          int: true,
          req: true,
          reqMsg: 'Впиши час от 0 до 23.',
          hint: 'По восходу и закату календарь покажет, день сейчас или ночь.',
        },
      ]).then(v => {
        if (!v) return;
        (t.seasons = t.seasons || []).push({ name: v.name, from: Number(v.from) || 0, rise: v.rise, set: v.set });
        touched();
        save(true);
      });
      return true;
    }
    if (b.dataset.calsdel !== undefined) {
      cal().seasons.splice(Number(b.dataset.calsdel), 1);
      touched();
      save(true);
      return true;
    }
    if (b.dataset.calmadd) {
      const t = cal();
      askForm('Новая луна', [
        { k: 'name', label: 'Название', ph: 'Например, Массер', req: true, maxlength: 40, reqMsg: 'Впиши название луны.' },
        {
          k: 'cycle',
          label: 'Цикл, дней',
          type: 'number',
          value: 28,
          min: 1,
          int: true,
          req: true,
          reqMsg: 'Впиши, сколько дней длится цикл.',
          hint: 'Сколько дней проходит от полнолуния до полнолуния.',
        },
        { k: 'shift', label: 'Сдвиг, дней', type: 'number', value: 0, int: true, hint: 'Подгоняет фазу под сегодняшний день.' },
      ]).then(v => {
        if (!v) return;
        (t.moons = ownMoons(t)).push({ name: v.name, cycle: v.cycle, shift: v.shift || 0 });
        touched();
        save(true);
      });
      return true;
    }
    if (b.dataset.calmdel !== undefined) {
      (cal().moons = ownMoons(cal())).splice(Number(b.dataset.calmdel), 1);
      touched();
      save(true);
      return true;
    }
    if (b.dataset.calopen) {
      setOpen = b.dataset.calopen === '1';
      if (!setOpen) {
        cal().touchedOnce = true;
        touched();
        save(true);
      } else rerender();
      return true;
    }
    if (b.dataset.callogclr) {
      askOk('Очистить журнал прошедшего времени?').then(ok => {
        if (!ok) return;
        cal().log = [];
        touched();
        save(true);
      });
      return true;
    }
    if (b.dataset.jbook) {
      book = b.dataset.jbook;
      pageIx = 0;
      rerender();
      return true;
    }
    if (b.dataset.jbookadd) {
      const n = 'Журнал ' + (books().length + 1);
      C.books.push(n);
      book = n;
      pageIx = 0;
      save(true);
      return true;
    }
    if (b.dataset.jbookren) {
      const el = $('.jhead .stab.on');
      if (!el) return true;
      el.contentEditable = 'true';
      el.focus();
      document.getSelection().selectAllChildren(el);
      const done = () => {
        el.contentEditable = 'false';
        const nn = el.textContent.trim();
        if (nn && nn !== book && !C.books.includes(nn)) {
          C.books[C.books.indexOf(book)] = nn;
          (C.journal || []).forEach(x => {
            if (x.book === book) x.book = nn;
          });
          book = nn;
          save(true);
        } else rerender();
      };
      el.onblur = done;
      el.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          el.blur();
        }
      };
      return true;
    }
    if (b.dataset.jbookdel) {
      const cnt = (C.journal || []).filter(x => x.book === book).length;
      askOk(`Удалить журнал «${book}»${cnt ? ` и ${cnt} записей в нем` : ''}?`).then(ok => {
        if (!ok) return;
        C.journal = (C.journal || []).filter(x => x.book !== book);
        C.books = C.books.filter(x => x !== book);
        book = null;
        save(true);
      });
      return true;
    }
    if (b.dataset.jf !== undefined) {
      jf = b.dataset.jf;
      pageIx = 0;
      rerender();
      return true;
    }
    if (b.dataset.jadd) {
      books();
      const qk = b.dataset.jadd === 'main' || b.dataset.jadd === 'side' ? b.dataset.jadd : '';
      (C.journal = C.journal || []).unshift({
        id: uid(),
        book,
        ...(qk ? { kind: qk, status: 'active' } : {}),
        title: '',
        game: C.calendar ? stamp() : '',
        date: new Date().toLocaleDateString('ru-RU'),
        text: '',
      });
      pageIx = 0;
      q = '';
      save(true);
      setTimeout(() => {
        const t = $('.jpage .jt');
        if (t) t.focus();
      }, 50);
      return true;
    }
    if (b.dataset.jstamp) {
      const n = C.journal.find(x => x.id === b.dataset.jstamp);
      n.game = stamp();
      save(true);
      return true;
    }
    if (b.dataset.jsadd) {
      const n = (C.journal || []).find(x => x.id === b.dataset.jsadd);
      if (!n) return true;
      const id = uid();
      (n.steps = n.steps || []).push({ id, game: C.calendar ? stamp() : '', date: new Date().toLocaleDateString('ru-RU'), text: '' });
      save(true);
      setTimeout(() => {
        const t = $(`.jstep[data-jsid="${id}"] [data-js="text"]`);
        if (t) t.focus();
      }, 50);
      return true;
    }
    if (b.dataset.jsstamp || b.dataset.jsdel) {
      const id = b.dataset.jsstamp || b.dataset.jsdel,
        n = (C.journal || []).find(x => (x.steps || []).some(y => y.id === id));
      if (!n) return true;
      if (b.dataset.jsstamp) {
        n.steps.find(y => y.id === id).game = stamp();
        save(true);
      } else
        askOk('Удалить эту точку записи?').then(ok => {
          if (!ok) return;
          n.steps = n.steps.filter(y => y.id !== id);
          save(true);
        });
      return true;
    }
    if (b.dataset.jdel) {
      const jid = b.dataset.jdel;
      askOk('Вырвать эту страницу?').then(ok => {
        if (!ok) return;
        C.journal = C.journal.filter(n => n.id !== jid);
        save(true);
      });
      return true;
    }
    if (b.dataset.jpg) {
      pageIx += Number(b.dataset.jpg);
      rerender();
      return true;
    }
    return false;
  }
  // фокус в журнале до перерисовки: поиск, поле записи или поле точки записи — с положением курсора
  function focusOf() {
    const a = document.activeElement;
    if (!a || !a.matches || !a.matches('input, textarea')) return null;
    const pos = [a.selectionStart, a.selectionEnd];
    if (a.id === 'jq') return { sel: '#jq', pos };
    const js = a.closest('[data-jsid]'),
      jp = a.closest('[data-jid]');
    if (a.dataset.js && js) return { sel: `.jstep[data-jsid="${js.dataset.jsid}"] [data-js="${a.dataset.js}"]`, pos };
    if (a.dataset.j && jp) return { sel: `.jpage[data-jid="${jp.dataset.jid}"] [data-j="${a.dataset.j}"]`, pos };
    return null;
  }
  function focusBack(k) {
    if (!k) return;
    const a = document.activeElement;
    // человек уже перешел в другое поле после перерисовки — не мешаем ему
    if (a && a !== document.body && a.matches && a.matches('input, textarea, select, [contenteditable="true"]')) return;
    const el = $(k.sel);
    if (!el) return;
    el.focus();
    try {
      el.setSelectionRange(k.pos[0], k.pos[1]);
    } catch {
      /* поле без курсора */
    }
  }
  const rich = (n, ed) => {
    n.html = ed.innerHTML;
    n.text = RichEdit.plainOf(n.html);
    n.tx = n.text;
    ed.dataset.fv = n.text;
  };
  function onInput(t, live) {
    if (t.dataset && t.dataset.js && t.closest('[data-jsid]')) {
      const id = t.closest('[data-jsid]').dataset.jsid,
        n = (C.journal || []).find(x => (x.steps || []).some(y => y.id === id));
      if (n) {
        const x = n.steps.find(y => y.id === id);
        if (t.isContentEditable) rich(x, t);
        else x[t.dataset.js] = t.value;
      }
      save(false);
      return true;
    }
    if (t.dataset && t.dataset.j && t.closest('[data-jid]')) {
      const n = (C.journal || []).find(x => x.id === t.closest('[data-jid]').dataset.jid);
      if (!n) return true;
      if (t.isContentEditable) {
        rich(n, t);
        return (save(false), true);
      }
      n[t.dataset.j] = t.value;
      // вид и статус меняют вид записи — перерисовка; текст — без нее (курсор не теряется)
      save(live && t.tagName === 'SELECT');
      return true;
    }
    if (t.id === 'jq') {
      // «change» при уходе из поиска не перерисовывает журнал: поиск уже применен по «input»,
      // а лишняя перерисовка уводила фокус из поля, куда человек перешел, и набранное терялось
      if (live) return true;
      q = normQ(t.value.trim());
      pageIx = 0;
      clearTimeout(onInput.t);
      onInput.t = setTimeout(() => {
        const keep = focusOf();
        save(true);
        setTimeout(() => focusBack(keep), 0);
      }, 250);
      return true;
    }
    if (t.dataset.cals && live) {
      const c = cal(),
        k = t.dataset.cals;
      c[k] = Number(t.value) || 0;
      c.m = Math.max(0, Math.min(CAL.months.length - 1, c.m));
      // праздничного дня в этом году нет (не високосный) — дата переходит на 1-е число следующего месяца
      if (!mdays(c.m, c.y)) {
        c.d = 1;
        if (c.m < CAL.months.length - 1) c.m++;
        else ((c.m = 0), c.y++);
      }
      c.d = Math.max(1, Math.min(mdays(c.m, c.y), c.d));
      c.h = Math.max(0, Math.min(23, c.h));
      touched('set');
      save(true);
      return true;
    }
    if (t.dataset.calwd && live) {
      const c = cal();
      c.wshift = 0;
      const cur = CAL.week.indexOf(wd(c)),
        want = CAL.week.indexOf(t.value);
      c.wshift = want - cur;
      touched('set');
      save(true);
      return true;
    }
    if (t.dataset.calshare && live) {
      C.calShared = t.checked;
      if (t.checked && C.campaign) {
        api.kvGet('cal:' + (C.campId || C.campaign), null).then(sh => {
          if (sh && (sh.stamp || 0) > (cal().stamp || 0)) {
            C.calendar = sh;
            toast('Время взято из календаря кампании');
          } else touched();
          save(true);
        });
        return true;
      }
      save(true);
      return true;
    }
    return false;
  }

  Tpl.reg('calendar', {
    group: 'Части',
    name: 'Календарь кампании',
    size: { w: 12, h: 3 },
    csize: { w: 190, h: 30 },
    render: it => calendarHTML(it),
  });
  Tpl.reg('journalBook', {
    group: 'Части',
    name: 'Журналы (книга)',
    size: { w: 12, h: 8 },
    csize: { w: 190, h: 120 },
    render: it => journalHTML(it),
    props: [
      {
        k: 'spread',
        l: 'Записей на развороте',
        t: 'select',
        o: [
          ['1', '1'],
          ['2', '2'],
          ['3', '3'],
        ],
        d: '2',
      },
    ],
  });
  // календарь системы (или обычный) и дата текстом — для даты кампании на главной, без привязки к персонажу
  const campCal = campId => {
    const B = campId && G$.Lore && G$.Lore.book && G$.Lore.book(campId);
    return B && B.cal && Array.isArray(B.cal.months) && B.cal.months.length ? B.cal : null;
  };
  const calendarOf = (sys, campId) => campCal(campId) || (sys && sys.calendar) || GREG;
  function dateText(K, t) {
    return `${fest(t.m, K) ? '' : wdOf(t, K) + ', '}${dayName(K, t)}${K.era ? ' ' + K.era : ''} ${t.y} · ${CC.hm(t)}`;
  }
  // время и дата по календарю системы K без привязки к открытому персонажу (стол двигает время кампании в пути)
  const withCal = (K, fn) => {
    const o = CAL;
    CAL = K || GREG;
    try {
      return fn();
    } finally {
      CAL = o;
    }
  };
  const plusHours = (K, t, hrs) => withCal(K, () => addHours(t, hrs));
  const dateAt = (K, t) => withCal(K, () => fmt(t, true));
  // jEd — поле записи журнала общим редактором (и прежний виджет «Журнал» листа FoM2, sheet-widgets.js)
  return { bind, onClick, onInput, stamp, fmt, cal, skip, calendarOf, dateText, plusHours, dateAt, mdays, GREG, monthsBetween, jEd };
})();

export { Campaign };

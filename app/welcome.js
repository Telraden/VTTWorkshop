import { G$, reg } from './reg.js';
import { $, askOk, esc, icon, toast, uid } from './util.js';
import { Chars } from './data-io.js';
import { need } from './lazy.js';
// Знакомство: короткий тур по главной (7 шагов, подсвечивает настоящие кнопки), пробная кампания и карточка «Что нового».
// Тур показывается сам один раз — на пустой программе (нет персонажей и книг лора); после «Готово» или «Пропустить»
// больше не появляется (kv «qol»: tourDone), повтор — кнопкой «Показать тур» в справке и настройках.
// «Что нового» — после смены версии (kv «qol»: seenVer), пункты берутся из app/whatsnew.json.
// Пробная кампания создается только по кнопке; ее состав записан в kv «sample» и удаляется одним действием.
// VTT Workshop © Sardor Isakhodjaev
reg({ Welcome: () => Welcome });
const STEPS = [
  [
    '[data-pick="new"]',
    'Новый персонаж',
    'Выбери систему — дальше пошаговое «Создание» с проверкой правил. Готовый персонаж открывается листом с бросками.',
  ],
  [
    '#imp',
    'Импорт',
    'Персонажа можно открыть из файла: .json VTT Workshop, .gcs из GCS 5 или .xml из GMentor. Файл можно и просто перетащить на экран.',
  ],
  [
    '.mnu-h .mnu-secs',
    'Разделы',
    'Стол, мир, компендиум, инструменты и сеть. Выбери раздел, и ниже появятся его подразделы: щелчок открывает нужный экран.',
  ],
  ['#menuBtn', 'Меню', 'Те же разделы поверх любого экрана: клавиша Tab или эта кнопка. Esc закрывает меню.'],
  ['#compBtn', 'Компендиум', 'Поиск по правилам систем и своим пакетам из любого места. То же — Ctrl+Q.'],
  ['#helpBtn', 'Справка', 'Подсказки по экранам и горячие клавиши (F1). Здесь же — этот тур, «Что нового» и шпаргалка боя.'],
  ['[data-go="about"]', 'Настройки', 'Темы и шрифты, масштаб интерфейса, автокопии данных и другие удобства.'],
];
let tour = null;
function tourEnd(done) {
  if (!tour) return;
  document.removeEventListener('keydown', tour.key, true);
  removeEventListener('resize', tour.place);
  tour.el.remove();
  tour = null;
  G$.Qol.set('tourDone', true);
  if (done !== undefined) toast(done ? 'Тур пройден. Повторить можно из справки «?»' : 'Тур пропущен. Он есть в справке «?»', 'low');
}
async function tourStart() {
  if (tour) tourEnd();
  const m = $('#mdl');
  if (m) m.remove();
  if (G$.state.view !== 'home') await G$.go('home');
  const el = document.createElement('div');
  el.className = 'tour';
  el.innerHTML =
    '<div class="tour-hole"></div><div class="tour-card" role="dialog" aria-label="Тур по программе"><small class="tour-n"></small><h3></h3><p></p>' +
    '<div class="tour-x"></div><div class="row gap"><button type="button" class="btn ghost sm" data-tour="skip">Пропустить</button><span class="sp"></span>' +
    '<button type="button" class="btn ghost sm" data-tour="prev">Назад</button><button type="button" class="btn sm" data-tour="next">Дальше</button></div></div>';
  document.body.appendChild(el);
  const T = {
    el,
    i: 0,
    place() {
      const [sel, title, text] = STEPS[T.i],
        tg = $(sel),
        hole = $('.tour-hole', el),
        card = $('.tour-card', el),
        last = T.i === STEPS.length - 1;
      $('.tour-n', el).textContent = `Шаг ${T.i + 1} из ${STEPS.length}`;
      $('h3', el).textContent = title;
      $('p', el).textContent = text;
      $('.tour-x', el).innerHTML = last
        ? `<button type="button" class="btn ghost sm" data-qol="sample">${icon('plus')}Создать пробную кампанию</button>`
        : '';
      $('[data-tour="prev"]', el).disabled = !T.i;
      $('[data-tour="next"]', el).textContent = last ? 'Готово' : 'Дальше';
      if (tg) tg.scrollIntoView({ block: 'center', behavior: 'auto' });
      const r = tg
        ? tg.getBoundingClientRect()
        : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0, bottom: innerHeight / 2 };
      Object.assign(hole.style, {
        left: r.left - 6 + 'px',
        top: r.top - 6 + 'px',
        width: r.width + 12 + 'px',
        height: r.height + 12 + 'px',
      });
      const w = card.offsetWidth,
        hh = card.offsetHeight;
      let y = r.bottom + 14;
      if (y + hh > innerHeight - 8) y = r.top - hh - 14;
      if (y < 8) y = Math.max(8, innerHeight - hh - 8);
      card.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))) + 'px';
      card.style.top = Math.round(y) + 'px';
    },
    go(d) {
      const n = T.i + d;
      if (n >= STEPS.length) return tourEnd(true);
      T.i = Math.max(0, n);
      T.place();
      $('[data-tour="next"]', el).focus();
    },
    key(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        tourEnd(false);
      } else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !(e.target.closest && e.target.closest('.tour button')))) {
        e.preventDefault();
        e.stopPropagation();
        T.go(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        T.go(-1);
      }
    },
  };
  tour = T;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-tour]');
    if (!b) return;
    if (b.dataset.tour === 'skip') tourEnd(false);
    else T.go(b.dataset.tour === 'next' ? 1 : -1);
  });
  document.addEventListener('keydown', T.key, true);
  addEventListener('resize', T.place);
  T.place();
  $('[data-tour="next"]', el).focus();
}
// ---------- «Что нового» ----------
let NEWS = null;
async function news() {
  if (!NEWS) NEWS = await api.assetJson('whatsnew.json').catch(() => ({}));
  return NEWS || {};
}
const newsHtml = (ver, L) =>
  `<h3>Что нового в ${esc(ver)}</h3>${L.length ? `<ul class="wn-l">${L.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">Для этой версии список не записан. Полная история — в файле ROADMAP.md.</p>'}`;
// окно «Что нового»: слева (на узком экране — сверху) список всех версий, справа пункты выбранной; кнопка «Все версии» сворачивает список
async function whatsNew(pick) {
  const N = await news(),
    cur = G$.APP.version,
    // черновик следующей версии (ключ новее текущей) не показывается до выпуска; вид версий 0.047b сравнивается строкой
    vers = Object.keys(N).filter(v => v <= cur);
  if (!vers.includes(cur)) vers.unshift(cur);
  let ver = typeof pick === 'string' && vers.includes(pick) ? pick : cur;
  const side = () =>
    vers
      .map(
        v =>
          `<button type="button" class="wn-v${v === ver ? ' on' : ''}" data-wnv="${esc(v)}" aria-pressed="${v === ver}">${esc(v)}${v === cur ? ' <small>текущая</small>' : ''}</button>`
      )
      .join('');
  const box = G$.Rules.modal(
    `<div class="wn-m"><nav class="wn-side" aria-label="Версии"><div class="wn-sh">Все версии</div>${side()}</nav><div class="wn-main"><button type="button" class="btn ghost sm wn-tog" data-wnt="1" aria-expanded="true">${icon('update')}Все версии</button><div class="wn-body">${newsHtml(ver, N[ver] || []).replace(/h3>/g, 'h2>')}</div></div></div>`,
    'wn wide'
  );
  const m = box.querySelector('.wn-m');
  try {
    const pref = localStorage.getItem('vtt:wnside');
    // на узком экране список версий по умолчанию свернут: текст важнее
    if (pref === '0' || (pref === null && innerWidth < 640)) m.classList.add('wn-hide');
  } catch {
    /* без хранилища */
  }
  box.querySelector('[data-wnt]').setAttribute('aria-expanded', String(!m.classList.contains('wn-hide')));
  const tog = () => {
    const hide = m.classList.toggle('wn-hide');
    box.querySelector('[data-wnt]').setAttribute('aria-expanded', String(!hide));
    try {
      localStorage.setItem('vtt:wnside', hide ? '0' : '1');
    } catch {
      /* без хранилища */
    }
  };
  box.addEventListener('click', e => {
    if (e.target.closest('[data-wnt]')) return tog();
    const b = e.target.closest('[data-wnv]');
    if (!b) return;
    ver = b.dataset.wnv;
    box.querySelector('.wn-body').innerHTML = newsHtml(ver, N[ver] || []).replace(/h3>/g, 'h2>');
    box.querySelectorAll('[data-wnv]').forEach(x => {
      x.classList.toggle('on', x.dataset.wnv === ver);
      x.setAttribute('aria-pressed', String(x.dataset.wnv === ver));
    });
  });
  G$.Qol.set('seenVer', cur);
  return box;
}
async function newsCard() {
  const ver = G$.APP.version,
    L = (await news())[ver] || [];
  if (!L.length || $('#wnCard')) return;
  const el = document.createElement('aside');
  el.id = 'wnCard';
  el.className = 'wn-card';
  el.setAttribute('aria-label', 'Что нового');
  el.innerHTML =
    `<button type="button" class="x wn-x" data-wn="x" data-tip="Закрыть" aria-label="Закрыть">×</button><div class="wn-cb" tabindex="0" aria-label="Список изменений">${newsHtml(ver, L.slice(0, 4))}</div>` +
    `<div class="row gap wn-ft"><button type="button" class="btn ghost sm" data-wn="all">Весь список и прошлые версии</button><button type="button" class="btn sm" data-wn="x">Понятно</button></div>`;
  document.body.appendChild(el);
  // не выше места под шапкой (на узком экране шапка в две строки): высоту задает --wn-max, список прокручивается внутри
  const fit = () => {
    if (!el.isConnected) return removeEventListener('resize', fit);
    const hd = document.querySelector('header, .topbar, #top'),
      top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
    el.style.setProperty('--wn-max', Math.max(200, innerHeight - top - 28) + 'px');
  };
  fit();
  addEventListener('resize', fit);
  el.onclick = e => {
    const b = e.target.closest('[data-wn]');
    if (!b) return;
    el.remove();
    G$.Qol.set('seenVer', ver);
    if (b.dataset.wn === 'all') whatsNew();
  };
}
// ---------- пробная кампания ----------
const SKEY = 'sample';
async function sampleMake() {
  const had = await api.kvGet(SKEY, null);
  if (had) return sampleDrop();
  const { ENGINES, DEFAULT_FACTS, DEFAULT_TEXTS, blankToken, ensureTpl, Lore } = G$;
  // стол — ленивый модуль без заглушки (lazy.js, n): до первого открытия G$.Table нет
  const { Table } = await need('table');
  await Lore.ensure();
  const sys = (await api.sysList()).filter(s => ENGINES[s.engine]);
  const B = Lore.newCampaign('Пример: кампания', sys[0] ? sys[0].id : undefined);
  await Lore.flush();
  const scene = await Table.sceneAdd('Пример: пустая сцена с сеткой', { camp: B.id });
  const chars = [];
  for (const s of sys) {
    const S = await api.sysGet(s.id),
      c = {
        id: uid(),
        system: S.id,
        name: 'Пример: ' + s.name,
        facts: DEFAULT_FACTS(),
        portrait: '',
        theme: 'sea-night',
        data: ENGINES[S.engine].blank(S),
        wiz: true,
        items: [],
        attacks: [],
        texts: DEFAULT_TEXTS(),
        journal: [],
        fields: {},
        token: blankToken(),
        sample: true,
      };
    // кампания идет по одной системе: к ней привязан персонаж этой системы, остальные лежат отдельно
    if (S.id === B.sys) {
      c.campaign = B.name;
      c.campId = B.id;
    }
    ensureTpl(c, S);
    await Chars.save(c);
    chars.push(c.id);
  }
  await api.kvSet(SKEY, { book: B.id, scene, chars, t: Date.now() });
  toast(`Пробная кампания создана: кампания, сцена и персонажей — ${chars.length}. Все с пометкой «Пример»`);
  syncSample();
  if (G$.state.view === 'home') G$.render();
  return true;
}
async function sampleDrop() {
  const s = await api.kvGet(SKEY, null);
  if (!s) return false;
  if (!(await askOk('Удалить пробную кампанию: кампанию «Пример», ее сцену и персонажей-примеры?', 'Удалить'))) return false;
  for (const id of s.chars || []) await api.charDelete(id);
  // стол — ленивый модуль: загрузить, чтобы убрать сцену примера
  if (s.scene) await (await need('table')).Table.sceneDrop(s.scene);
  await G$.Lore.ensure();
  if (s.book) G$.Lore.dropBook(s.book);
  await G$.Lore.flush();
  await api.kvSet(SKEY, null);
  toast('Пробная кампания удалена');
  syncSample();
  if (G$.state.view === 'home') G$.render();
  return true;
}
// подпись кнопки: создать или удалить
async function syncSample(root = document) {
  const has = !!(await api.kvGet(SKEY, null));
  root.querySelectorAll('[data-qol="sample"]').forEach(b => {
    b.innerHTML = has ? icon('delete') + 'Удалить пробную кампанию' : icon('plus') + 'Создать пробную кампанию';
  });
}
G$.Qol.act('tour', tourStart);
G$.Qol.act('whatsnew', whatsNew);
G$.Qol.act('sample', sampleMake);
// первый показ: после загрузки приложения
document.addEventListener('vtt-ready', async () => {
  const Q = G$.Qol,
    q = new URLSearchParams(location.search);
  if (q.get('player') || q.get('tab')) return;
  await Q.ready;
  const ver = G$.APP.version;
  if (!Q.auto()) return;
  let empty = false;
  try {
    empty = !(await api.charList()).length && !G$.Lore.books().length;
  } catch (e) {
    empty = false;
  }
  if (!Q.get('tourDone') && empty) {
    Q.set('seenVer', ver);
    return tourStart();
  }
  if (Q.get('seenVer') !== ver) {
    // совсем новая установка без тура (данные уже есть) — тоже карточка
    newsCard();
  }
});
const Welcome = { tourStart, tourEnd, whatsNew, newsCard, sampleMake, sampleDrop, syncSample, STEPS };
export { Welcome };

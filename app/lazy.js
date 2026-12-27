// Ленивая подгрузка модулей (просьба автора 16.12.2026: «разбивка на модули», «принцип их подтягивания без лишнего и перегрузки»).
// Принцип: ядро и первый экран (оболочка, общие функции, главная, меню) грузятся сразу — они перечислены в index.html.
// Большой экран (стол) и редкая функция (Картограф, массовый бой, мастер «Создания», шпаргалка, бестиарий, книги профессий
// и заклинаний, конструктор врагов, выгрузка в Foundry, импорт Pathbuilder) — в момент первого вызова, один раз,
// дальше модуль остается в памяти. Фоновой предзагрузки нет (аудит 7, 20.12.2026: стол тоже по первому открытию).
// Ленивый модуль — запись в LAZY: f — файл (его части, которые импортирует только он, тоже ленивые);
// g — имена в реестре G$; пока модуль не загружен, вместо них — заглушка: вызов любого метода загружает модуль
// и вызывает настоящий (результат — обещание), методы из quiet без загрузки ничего не делают;
// n — имена G$, которые модуль объявляет сам, без заглушки: до загрузки G$.имя === undefined, и прежние проверки
// вида «G$.Table && G$.Table.now ? … : null» значат «стол не открыт» (так у стола: синхронные обращения к нему из листа,
// бросков и чата должны видеть «нет стола», а не обещание). Открыть — await need(k) или later(k, имя);
// with — файлы, которые грузятся вместе с f (модуль из f — первый);
// on — кнопки, которые обрабатывает сам модуль (щелчок по ним загружает модуль и повторяется);
// key — клавиша с Ctrl (e.code), которую ловит сам модуль: первое нажатие загружает модуль и повторяется;
// qol — действия Qol.act (кнопки data-qol="имя"); wiz — движок системы, чей мастер «Создания» в модуле (SysUi);
// sheet — движок системы, чей лист в модуле (SysUi.of(S).sheet появляется после needSheet(S));
// ui — { движок: [имена] }: части SysUi из модуля (заглушка до загрузки, как у мастера).
// Из кода: const { Maps } = await need('maps'). Список модулей index.html (tools/modules.js) ленивые не включает;
// npm run deps не пускает обычный import ленивого модуля из модуля запуска. Проверка — tools/tests/lz1.js.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg, bus } from './reg.js';
import { SysUi } from './sys-ui.js';

export const LAZY = {
  maps: { f: './mapmaker.js', g: ['Maps'], quiet: ['flush'] },
  mass: { f: './mass.js', g: ['Mass', 'MassCamp', 'MassCmd'], quiet: ['flush'] },
  wizGurps: { f: './wizard-gurps.js', with: ['./gurps-edit.js'], wiz: 'gurps4' },
  wizDnd: { f: './wizard-dnd.js', wiz: 'dnd2024' },
  wizPf2: { f: './wizard-pf2.js', wiz: 'pf2e' },
  wizFom2: { f: './wizard-fom2.js', wiz: 'fate-fom2' },
  cheat: { f: './cheat.js', g: ['Cheat'], qol: ['cheat'] },
  // окно папок файлов при выборе картинки (api.imgPick → main.js lib:pick, 20.12.2026)
  libwin: { f: './lib-win.js', g: ['LibWin'] },
  bestiary: { f: './bestiary.js', g: ['Bestiary'], on: '[data-bstopen], [data-bstfrom]', quiet: ['redraw'] },
  // книги профессий и заклинаний — на одном каркасе с переключателем книг внизу: грузятся вместе
  books: {
    f: './prof-win.js',
    with: ['./spellbook.js', './spellbook-d20.js'],
    g: ['ProfWin', 'SpellBook'],
    qol: ['profs'],
    on: '[data-sbook]',
    quiet: ['refresh', 'close'],
  },
  foes: { f: './foe-maker.js', g: ['FoeMaker'] },
  // окно «Добавить НИП или тварь»: стол, список персонажей, экран ведущего
  npcadd: { f: './npc-add.js', g: ['NpcAdd'] },
  // доска связей НИП, врагов, фракций и мест на экране ведущего (карточка «Связи»)
  gmrels: { f: './gm-rels.js', g: ['GmRels'], quiet: ['flush'] },
  // генераторы ведущего: эффект, добыча, враг, НИП, имя (окно «Таблицы» и карточка экрана ведущего)
  rgen: { f: './rgen.js', with: ['./rgen-data.js', './rgen-loot.js'], g: ['RGen'] },
  // стол: при первом открытии экрана «Стол» (app.js), окна игрока (?player=1) и действий «Показать игрокам»,
  // «На стол» из лора, хроники, спутников. Вместе — части стола, которые никто не импортирует: они вешаются на шину
  // (ход, путешествие, бросок по цели) и на реестр (всплывающий текст, эффекты заклинаний, справочник, заготовки сцены)
  table: {
    f: './table.js',
    with: [
      './table-float.js',
      './turn-act.js',
      './spell-fx.js',
      './table-ref.js',
      './party-money.js',
      './travel-supply.js',
      './turn.js',
      './scene-presets.js',
      './table-roll.js',
      './map-nest-table.js',
      './map-3d-table.js',
      // часы-счетчики хроники на панели стола (G$.Chron.clocks)
      './chron.js',
    ],
    n: ['Table', 'TableFloat', 'TurnAct', 'SpellFx', 'TableRef', 'PartyMoney', 'TravelSupply', 'Turn', 'ScenePresets'],
  },
  // экран «Лор» (библиотека, книга, правка, граф связей); данные лора — lore.js, при запуске (кампании, ссылки, справочники)
  loreScreen: { f: './lore-screen.js' },
  // мастерская токенов, мастерская GURPS, вкладка «Тексты» листа, рост персонажа FoM2 — экраны по первому открытию
  tokens: { f: './tokens.js' },
  gurpsWorkshop: { f: './gurps-workshop.js', with: ['./gurps-gcs.js', './gurps-gmx.js'], n: ['Gurps'] },
  texts: { f: './texts.js' },
  fom2Grow: { f: './fom2-grow.js' },
  // окна «Уровень» D&D и «Бросок» PF2e (заглушки в SysUi: первый вызов загружает модуль)
  levelDnd: { f: './level-dnd.js', ui: { dnd2024: ['levelUp'] } },
  rollPf2: { f: './roll-pf2.js', ui: { pf2e: ['rollDialog'] } },
  // окна подбора заклинаний (GURPS и АвПП; D&D и PF2e) и список автокопий в настройках: только вызовы open и mount
  spellPick: { f: './spell-browse.js', g: ['SpellBrowse'] },
  spellPick5: { f: './spell-browse-d20.js', g: ['SpellBrowse5'] },
  backups: { f: './backups.js', g: ['Backups'] },
  // 3D-кубы поверх экрана при броске (у игрока включены в настройках): полет, отрисовка three.js или Canvas 2D
  dice3d: { f: './dice3d.js' },
  // комплекты снаряжения: переодеться одной кнопкой
  invSets: { f: './inv-sets.js', n: ['InvSets'] },
  // окно «Вид кубов» (dice-look.js)
  diceWin: { f: './dice-win.js', n: ['DiceWin'] },
  // живая фигурка поверх своей картинки: портрет, обложка страницы лора (fig-pic.js)
  figView: { f: './fig-view.js' },
  // листы систем: при первом листе персонажа этой системы (app.js charView0 и пустой бланк — needSheet(S)).
  // sheet — движок, чей лист в модуле; лист FoM2 (sheet.js) — общий каркас листов, он при запуске
  sheetGurps: { f: './sheet-gurps.js', with: ['./gurps-edit.js'], sheet: 'gurps4', n: ['GSheet'] },
  sheetDnd: { f: './sheet-dnd.js', sheet: 'dnd2024', n: ['DSheet'] },
  sheetPf2: { f: './sheet-pf2.js', sheet: 'pf2e', n: ['PSheet'] },
  // компендиум (Ctrl+Q, лупа в шапке, «+» на листе): rules.js собирает его при первом открытии; вместе — окна правки
  // записей GURPS (gurps-edit.js и части): «взять персонажу» черту с вариантами открывает их окно
  compendium: { f: './rules-compendium.js', with: ['./gurps-edit.js'] },
  // окна правки записей GURPS и АвПП (gurps-edit.js, gurps-edit-full.js, gurps-edit-fields.js): грузятся вместе с листом,
  // мастером и компендиумом; до того в SysUi — заглушки, вызов загружает модуль (результат — обещание)
  gurpsEdit: { f: './gurps-edit.js', ui: { gurps4: ['recEdit', 'recMenu', 'afterTake', 'modLib', 'recRename'] } },
  // визуальный редактор шаблона листа («Макет», пустой бланк): sheet-layout.js собирает его при первом открытии
  layoutEditor: { f: './sheet-layout-editor.js' },
  // обмен с GCS и GMentor: разбор и выгрузка .gcs и .xml, распознавание АвПП при импорте, непосчитанные свойства записей.
  // Модули дописывают методы движку GURPS4 (fromGCS, toGCS, fromGMX, toGMX, avppDetect…): до загрузки их нет —
  // импорт на главной, выгрузка в «Экспорте», шаблоны GCS и мастерская GURPS сначала ждут need('gcs')
  gcs: { f: './gurps-gcs.js', with: ['./gurps-gmx.js', './import-avpp.js', './import-warn.js'], n: ['ImportWarn'] },
  // вкладка «Экспорт» листа, «Макет» → «Оформление» и печать в PDF (export-tab.js — экран, sheet-export.js — разметка печати)
  exportSheet: { f: './export-tab.js', with: ['./sheet-export.js'] },
  // экран ведущего (кнопка в шапке и Ctrl+G): панели и сетка карточек; хроника (книга кампании, вкладка листа,
  // часы-счетчики на столе) — экран, виды, события, улики, сцены игры; звук и случайные таблицы — при запуске (их зовут сеть и стол)
  gmscreen: { f: './gmscreen.js', g: ['GmScreen'], on: '#gmsBtn', key: 'KeyG', quiet: ['flush', 'close'] },
  chron: { f: './chron.js', n: ['Chron'] },
  // вкладка «Макет» листа и «Редактор чарников» (app.js собирает модуль своими функциями: lazyMake)
  layoutTab: { f: './layout-tab.js' },
  // импорт персонажей из файлов (главная, мини-лист, шапка листа; home.js собирает модуль: lazyMake)
  charImport: { f: './char-import.js' },
  // экран «Сетевая игра» (net.js собирает модуль своим состоянием; прием сообщений сети — в net.js, при запуске)
  netScreen: { f: './net-screen.js' },
  // итоги сессии: «Закончить игру» в сетевой игре и кнопка на столе
  recap: { f: './recap.js', g: ['Recap'], qol: ['recap'] },
  foundry: { f: './foundry.js', g: ['Foundry'] },
  // база партии (кнопка «База» у партии на столе; у игрока — раздел журнала партии)
  campBase: { f: './camp-base.js', n: ['CampBase'], on: '[data-tbase]' },
  // призыв спутников и существ с выбором места, превращение токена (меню токена, «На стол» у спутника)
  summon: { f: './table-summon.js', n: ['Summon'] },
  // головоломки-замки на дверях, контейнерах и заметках карты (table-puz.js)
  puzzle: { f: './puzzle.js', with: ['./puzzle-kinds.js', './puzzle-ui.js'], n: ['Puzzle'] },
  // окно YouTube: кнопка у звука, палитра, видео ведущего у игрока
  yt: { f: './yt.js', n: ['Yt'] },
  // откуда палитра Ctrl+K берет находки и что из них видит игрок (jump.js)
  jumpFind: { f: './jump-find.js' },
  pathbuilder: { f: './pf2-pathbuilder.js', g: ['PF2PB'] },
};

const P = {},
  done = new Set();
// загрузить модуль записи k (один раз); обещание модуля
export function need(k) {
  const L = LAZY[k];
  if (!L) return Promise.reject(new Error('нет ленивого модуля: ' + k));
  return (
    P[k] ||
    (P[k] = Promise.all([import(L.f), ...(L.with || []).map(f => import(f))])
      .then(([m, ...more]) => Object.assign({}, ...more, m))
      .then(
        m => {
          done.add(k);
          bus.emit('lazy', k);
          return m;
        },
        e => {
          delete P[k];
          console.error('не загрузился модуль', L.f, e);
          throw e;
        }
      ))
  );
}
export const isLoaded = k => done.has(k);
// модуль-фабрика: make(m) собирает объект модуля k при первом вызове, один раз (сбой — следующий вызов пробует снова);
// fn('имя') — функция, которая ждет сборку и зовет этот метод (результат — обещание)
export function lazyMake(k, make) {
  let P = null;
  const get = () =>
    (P =
      P ||
      need(k)
        .then(make)
        .catch(e => ((P = null), Promise.reject(e))));
  return name =>
    (...a) =>
      get().then(o => o[name](...a));
}
// лист системы S загружен (или у системы нет своего ленивого листа)
export const needSheet = S =>
  Promise.all(
    Object.entries(LAZY)
      .filter(([, L]) => S && L.sheet === S.engine)
      .map(([k]) => need(k))
  );
// экран из ленивого модуля: сбой загрузки — сообщение и кнопка «Повторить» на месте экрана, а не пустой экран, похожий
// на вечную загрузку (аудит «с пристрастием», п. 16). open(m) — открыть экран модуля
export function needIn(cv, k, open) {
  return need(k).then(
    m => cv.isConnected && open(m),
    e => {
      if (!cv.isConnected) return;
      cv.innerHTML = `<div class="blk"><p>Часть приложения не загрузилась (${String((e && e.message) || e).replace(/[<>&]/g, '')}).</p>
        <button type="button" class="btn" data-lzretry="1">Повторить</button></div>`;
      cv.querySelector('[data-lzretry]').onclick = () => ((cv.innerHTML = ''), needIn(cv, k, open));
    }
  );
}

// заглушка имени реестра: вызов метода загружает модуль и вызывает настоящий метод
const STUB = {};
const stub = (k, name) =>
  STUB[name] ||
  (STUB[name] = new Proxy(
    {},
    {
      get(_, m) {
        if (typeof m === 'symbol' || m === 'then' || m === 'toJSON') return undefined; // не похож на обещание
        if (m === '__lazy') return k;
        if ((LAZY[k].quiet || []).includes(m)) return () => undefined;
        return (...a) =>
          need(k).then(() => {
            const R = G$[name];
            if (!R || R === STUB[name]) throw new Error(`модуль ${LAZY[k].f} не объявил ${name}`);
            return typeof R[m] === 'function' ? R[m](...a) : R[m];
          });
      },
    }
  ));
for (const [k, L] of Object.entries(LAZY)) for (const n of L.g || []) reg({ [n]: () => stub(k, n) });
// то же для модуля, у которого нет заглушки в G$ (запись с n): import { later } … const Table = later('table', 'Table');
// Table.handout(…) загрузит стол и вызовет настоящий метод (результат — обещание)
export const later = (k, name) => stub(k, name);

// мастер «Создания»: заглушка в SysUi до первой загрузки; модуль мастера регистрирует настоящий и заменяет ее
for (const [k, L] of Object.entries(LAZY))
  if (L.wiz)
    (SysUi.register(L.wiz, {
      wizard: (...a) =>
        need(k).then(() => {
          const w = SysUi.get(L.wiz).wizard;
          if (w && !w.__lazy) return w(...a);
        }),
    }),
      (SysUi.get(L.wiz).wizard.__lazy = k));

// части интерфейса системы в SysUi (поле ui: { движок: [имена] }): заглушка до загрузки, модуль регистрирует настоящие
for (const [k, L] of Object.entries(LAZY))
  for (const [eng, fns] of Object.entries(L.ui || {}))
    for (const fn of fns) {
      const f = (...a) =>
        need(k).then(() => {
          const r = SysUi.get(eng)[fn];
          if (r && r !== f) return r(...a);
        });
      f.__lazy = k;
      if (!SysUi.get(eng)[fn]) SysUi.register(eng, { [fn]: f });
    }

// кнопки, которые обрабатывает сам ленивый модуль: первый щелчок загружает модуль и повторяется
if (typeof document !== 'undefined')
  document.addEventListener(
    'click',
    e => {
      for (const [k, L] of Object.entries(LAZY)) {
        if (!L.on || done.has(k)) continue;
        const b = e.target.closest && e.target.closest(L.on);
        if (!b) continue;
        e.preventDefault();
        e.stopImmediatePropagation();
        need(k).then(() => b.isConnected && b.click());
        return;
      }
    },
    true
  );

// клавиши с Ctrl, которые ловит сам ленивый модуль (поле key): первое нажатие загружает модуль и повторяется
if (typeof document !== 'undefined')
  document.addEventListener(
    'keydown',
    e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || /[?&]player=/.test(location.search)) return;
      for (const [k, L] of Object.entries(LAZY)) {
        if (L.key !== e.code || done.has(k)) continue;
        e.preventDefault();
        e.stopImmediatePropagation();
        const o = { code: e.code, key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, bubbles: true };
        need(k).then(() => document.dispatchEvent(new KeyboardEvent('keydown', o)));
        return;
      }
    },
    true
  );

// действия Qol (кнопки data-qol): ставятся, когда Qol уже есть (lazyInit зовет app.js)
export function lazyInit() {
  for (const [k, L] of Object.entries(LAZY))
    for (const a of L.qol || []) {
      if (!G$.Qol || !G$.Qol.act) continue;
      let busy = false; // модуль при загрузке ставит свое действие вместо этого; если не поставил — не зацикливаться
      G$.Qol.act(a, (...x) => {
        if (busy) return null;
        return need(k).then(() => {
          busy = true;
          try {
            return G$.Qol.run(a, ...x);
          } finally {
            busy = false;
          }
        });
      });
    }
}

// для проверок: какие ленивые модули уже загружены
if (typeof window !== 'undefined') window.__vttLazy = { loaded: () => [...done], need, LAZY };
reg({ Lazy: () => ({ need, isLoaded, LAZY }) });
// выбор картинки — окном папок программы (lib-win.js, при первом выборе); без него — прежнее окно Windows
if (typeof window !== 'undefined' && window.api && window.api.onLibPick)
  window.api.onLibPick(o => need('libwin').then(m => m.LibWin.pick(o)));

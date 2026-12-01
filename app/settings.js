import { G$ } from './reg.js';
import {
  HTM,
  $,
  UI_KEYS,
  appTheme,
  applyUiColors,
  askText,
  esc,
  fontChoices,
  fontName,
  icon,
  setTheme,
  toast,
  uiColors,
  uiFonts,
  uiVars,
  uid,
} from './util.js';
import { ICO_LIB, Icons } from './icons.js';
// Экран «Настройки»: тема и цвета интерфейса, шрифты, вид (плотность, вкладки), значки, броски, горячие клавиши, папка данных.
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js.
function about(v) {
  // имена приложения приходят через реестр: настройки подключены раньше app.js
  const { APP, TABS, UI, crumbs, topAct, uiApply, uiSave } = G$;
  setTheme(null);
  crumbs(['Настройки']);
  topAct('<button type="button" class="btn ghost" data-go="home">Персонажи</button>');
  const dark = document.documentElement.dataset.theme !== 'light',
    cur = uiColors() || {},
    vals = uiVars();
  v.innerHTML = HTM`<section class="blk"><h2>Интерфейс</h2>
    <div class="row gap"><span>Тема приложения:</span><button type="button" class="btn${dark ? '' : ' ghost'} \
    sm" data-uimode="dark">Темная</button>\
    <button type="button" class="btn${dark ? ' ghost' : ''} sm" data-uimode="light">Светлая</button></div>
    <h3>Шрифты приложения</h3>\
    <p class="muted">По умолчанию везде Roboto. Здесь можно выбрать любой шрифт из встроенных и установленных на компьютере. С отметкой «И в листах \
    персонажей» этот шрифт стоит везде, в том числе поверх шрифтов из оформления персонажа (вкладка «Экспорт» → «Оформление»); без нее \
    лист берет свои шрифты, если они заданы.</p>
    ${(() => {
      const F = uiFonts(),
        same = F.ui === F.head && F.head === F.body ? F.ui : '',
        list = [...fontChoices(), ['theme', 'Как в оформлении (Inter, Cormorant Unicase, Alegreya)']],
        opts = cur =>
          (cur && !list.some(x => x[0] === cur) ? [[cur, fontName(cur)], ...list] : list)
            .map(([v, t]) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(t)}</option>`)
            .join('');
      return HTM`<div class="row gap"><label class="f">Шрифт всего приложения<select data-uifall="1">${
        same ? '' : '<option value="" selected>Разные (настроены по отдельности)</option>'
      }${opts(same)}</select></label>\
        <button type="button" class="btn ghost sm" data-uifreset="1">Вернуть Roboto</button></div>\n        <label class="chk"><input type="checkbox" data-uiforce="1"${F.force ? ' checked' : ''}><span>И в листах персонажей, поверх их оформления: боковое меню, заголовки, текст листа</span></label>\
        <details class="pickbox"><summary>По отдельности: интерфейс, заголовки, текст</summary><div class="row gap">${[
          ['ui', 'Интерфейс и числа'],
          ['head', 'Заголовки'],
          ['body', 'Текст'],
        ]
          .map(([k, n]) => `<label class="f">${n}<select data-uif="${k}">${opts(F[k])}</select></label>`)
          .join('')}</div></details>`;
    })()}
    <h3>Свои цвета интерфейса</h3>\
    <p class="muted">Меняют цвета всего приложения для ${dark ? 'темной' : 'светлой'} темы. Оттенки (подсветка, рамки, наведение) подбираются сами. Цвета \
    листа персонажа настраиваются у персонажа во вкладке «Экспорт» → «Оформление».</p>
    <div class="colgrid">${UI_KEYS.map(
      ([k, n]) =>
        HTM`<label class="colf${cur[k] ? ' set' : ''}"><input type="color" data-uic="${k}" value="${cur[k] || vals[k] || '#000000'}">\
          <span>${n}</span>${cur[k] ? `<button type="button" class="x" data-uicx="${k}" title="Как было">×</button>` : ''}</label>`
    ).join('')}\
    </div>
    \
    <div class="row gap">\
    <button type="button" class="btn ghost sm" data-uireset="1">Сбросить</button><button type="button" class="btn ghost sm" data-uisave="1">Сохранить как \
    тему</button>\
    </div>
    ${
      UI_THEMES.length
        ? HTM`<h3>Мои темы интерфейса</h3><div class="themes">${UI_THEMES.map(
            t =>
              HTM`<button type="button" class="theme" data-uiload="${t.id}" style="background:${t.colors.bg || ''};color:${t.colors.text || ''};border-color:${t.colors.turquoise || ''}\
                ">\
                <span class="sw" style="background:${t.colors.turquoise || ''}"></span>${esc(t.name)}<span class="x" data-uidel="${t.id}" title="Удалить">×</span>\
                </button>`
          ).join('')}\
          </div>`
        : ''
    }\
    </section>
    \
    <section class="blk">\
    <h2>Иконки</h2><p class="muted">Своя библиотека иконок для листов: в режиме «Редактировать» нажми на иконку навыка, трюка, оружия, заклинания или предмета \
    и выбери из библиотеки. Сейчас иконок: ${ICO_LIB.icons.length}, разделов: ${Icons.cats().length}.</p>
      <div class="row gap">\
    <button type="button" class="btn" data-icolib="1">${icon('search')}Открыть библиотеку</button><button type="button" class="btn ghost" data-icoimp="file">${icon('import')}\
    Добавить \
    архив или картинки</button>\
    <button type="button" class="btn ghost" data-icoimp="folder">Добавить папку</button></div></section>
    <section class="blk"><h2>Вид и вкладки</h2>\
    <label class="chk"><input type="checkbox" id="uiDense"${UI.dense ? ' checked' : ''}><span>Компактный вид: меньше отступы и шрифт, на главной — плитки без пояснений.</span></label>
    <p class="muted small" style="margin:.6rem 0 .3rem">Вкладки персонажа в верхней строке. «Лист» и «Создание» показаны всегда.</p>
    <div class="row gap wrap">${TABS.slice(2)
      .map(
        ([id, t]) =>
          `<label class="chk"><input type="checkbox" data-uitab="${id}"${UI.hideTabs.includes(id) ? '' : ' checked'}><span>${t}</span></label>`
      )
      .join('')}</div>
    <p class="muted small" style="margin:.6rem 0 0">Вкладки листа скрываются кнопкой «⋯» в строке вкладок, блоки листа сворачиваются щелчком по заголовку. \
    Это запоминается для каждого персонажа отдельно; сам файл персонажа не меняется.</p></section>
    <section class="blk">\
    <h2>Броски</h2><label class="chk"><input type="checkbox" id="rcOn"${G$.ROLL_CONFIRM ? ' checked' : ''}><span>Подтверждать бросок: перед броском с листа \
    показывать цель, добавленные модификаторы и поле для еще одного. Shift+щелчок бросает сразу.</span>\
    </label></section>
    ${G$.Qol ? G$.Qol.settingsHtml() : ''}
    <section class="blk"><h2>Горячие клавиши</h2>${hotkeysHTML()}</section>
    <section class="blk about">\
    <h2>${APP.name}</h2><p>Версия ${APP.version}</p><p>© 2026 ${APP.author}. Все права защищены.</p>
    <p class="muted">Создание персонажей и бланков \
    для настольных ролевых игр: создание с проверкой правил, игровой лист с автоматическими расчетами, визуальный редактор макетов листа, тексты с проверками, \
    PDF с заполняемыми полями, стол с картами, лор кампаний.</p>
    <p class="muted">Правила и тексты систем принадлежат их авторам. Пакеты систем собираются \
    из книг, которые есть у пользователя.</p>
    <p class="muted">D&amp;D 5.5e: System Reference Document 5.2 (Wizards of the Coast) под лицензией Creative \
    Commons Attribution 4.0; данные собраны из проекта 5e-database (MIT). Pathfinder 2e: только материалы под лицензией ORC (Player Core, Player Core 2, \
    GM \
    Core, Paizo Inc.), структура данных из системы pf2e для Foundry VTT (Apache 2.0). Тексты лицензий лежат в systems/dnd2024/lib и systems/pf2e/lib. Dungeons \
    &amp; Dragons — торговая марка Wizards of the Coast, Pathfinder — торговая марка Paizo Inc.; VTT Workshop с ними не связан.</p>
    <p class="muted">GURPS \
    — торговая марка Steve Jackson Games. Данные библиотеки GURPS (черты, навыки, техники, заклинания, снаряжение) взяты из GCS master library Ричарда Уилкса \
    под лицензией Mozilla Public License 2.0; текст лицензии лежит в systems/gurps4/lib.</p>
    <p class="muted">Значки систем и символы Картографа — game-icons.net (Lorc, Delapouite и другие авторы) \
    под лицензией Creative Commons Attribution 3.0, перекрашены в стиль приложения; список авторов — assets/CREDITS-game-icons.txt.</p>
    <p class="muted">Где хранятся данные: <span id="dd">\
    </span> <button type="button" class="btn ghost sm" data-opendata="1">Открыть папку</button></p>\
    <p class="muted">Обновления: <button type="button" class="btn ghost sm" data-updchk="1">Проверить обновления</button> <span id="updRes"></span></p></section>`;
  if (G$.Qol) G$.Qol.settingsMount(v);
  api.dataDir().then(d => {
    const el = $('#dd');
    if (el) el.textContent = d;
  });
  v.onchange = e => {
    const t = e.target;
    if (t.id === 'uiDense') {
      UI.dense = t.checked;
      uiApply();
      return void uiSave();
    }
    if (t.dataset.uitab) {
      UI.hideTabs = UI.hideTabs.filter(x => x !== t.dataset.uitab).concat(t.checked ? [] : [t.dataset.uitab]);
      return void uiSave();
    }
    if (t.id === 'rcOn') {
      G$.ROLL_CONFIRM = t.checked;
      api.kvSet('rollConfirm', t.checked);
      return toast(t.checked ? 'Броски с листа теперь с подтверждением' : 'Броски без подтверждения');
    }
    if (t.dataset.uifall) {
      if (!t.value) return;
      uiFonts({ ...uiFonts(), ui: t.value, head: t.value, body: t.value });
      toast('Шрифт всего приложения изменен');
      return about(v);
    }
    if (t.dataset.uiforce) {
      uiFonts({ ...uiFonts(), force: t.checked });
      toast(t.checked ? 'Шрифт приложения — и в листах персонажей' : 'Листы персонажей — со своими шрифтами');
      return about(v);
    }
    if (t.dataset.uif) {
      uiFonts({ ...uiFonts(), [t.dataset.uif]: t.value });
      toast('Шрифт приложения изменен');
      return about(v);
    }
    if (t.dataset.uic) {
      const c = uiColors() || {};
      c[t.dataset.uic] = t.value;
      uiColors(c);
      about(v);
    }
  };
  v.onclick = async e => {
    const del = e.target.closest('[data-uidel]');
    if (del) {
      e.stopPropagation();
      UI_THEMES = UI_THEMES.filter(t => t.id !== del.dataset.uidel);
      await api.kvSet('ui-themes', UI_THEMES);
      return about(v);
    }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.uifreset) {
      uiFonts(null);
      toast('Шрифт приложения: Roboto');
      return about(v);
    }
    if (b.dataset.uimode) {
      appTheme(b.dataset.uimode);
      applyUiColors(uiColors());
      return about(v);
    }
    if (b.dataset.uicx) {
      const c = uiColors() || {};
      delete c[b.dataset.uicx];
      uiColors(Object.keys(c).length ? c : null);
      return about(v);
    }
    if (b.dataset.uireset) {
      uiColors(null);
      return about(v);
    }
    if (b.dataset.uisave) {
      const name = await askText('Название темы интерфейса', 'Моя тема');
      if (!name) return;
      UI_THEMES.push({ id: uid(), name, mode: document.documentElement.dataset.theme, colors: uiVars() });
      await api.kvSet('ui-themes', UI_THEMES);
      toast('Тема сохранена');
      return about(v);
    }
    if (b.dataset.uiload) {
      const t = UI_THEMES.find(x => x.id === b.dataset.uiload);
      if (t.mode) appTheme(t.mode);
      uiColors(t.colors);
      return about(v);
    }
    if (b.dataset.icolib) return Icons.pick(null, { manage: true });
    if (b.dataset.icoimp) {
      await Icons.importIcons(b.dataset.icoimp);
      return about(v);
    }
    if (b.dataset.opendata) api.openData();
    // проверка обновлений: последний выпуск на GitHub; установщик скачивается в браузере по ссылке
    if (b.dataset.updchk) {
      const out = $('#updRes');
      out.textContent = 'проверяю…';
      const r = await api.checkUpdate(),
        num = v =>
          String(v || '')
            .replace(/^v/i, '')
            .split(/[.\-]/)
            .map(x => parseInt(x, 36) || 0),
        newer = (a, c) => {
          const A = num(a),
            B = num(c);
          for (let i = 0; i < Math.max(A.length, B.length); i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) > (B[i] || 0);
          return false;
        };
      if (r.error) out.textContent = r.error;
      else if (r.none) out.textContent = 'выпусков на GitHub пока нет';
      else if (newer(r.tag, G$.APP.version))
        out.innerHTML = `есть ${esc(r.tag)}: <a href="${esc(r.url)}" target="_blank" rel="noopener">скачать установщик</a>`;
      else out.textContent = `у вас последняя версия (${G$.APP.version})`;
    }
  };
}
let UI_THEMES = [];
const HOTKEYS = [
  [
    'Везде',
    [
      ['Ctrl+K', 'Быстрый переход: персонаж, экран, страница лора'],
      ['Ctrl+Q', 'Компендиум'],
      ['Ctrl+B', 'Быстрый лист сбоку (в тексте лора и хроники — жирный шрифт)'],
      ['Ctrl+G', 'Экран ведущего: лор, генераторы, заметки, звук и отряд на одном экране'],
      ['Alt+1…Alt+0', 'Звуковой эффект с этой клавишей (настраивается в окне «Звук»)'],
      ['Ctrl+F', 'Найти на экране; Enter или F3 — следующее, Shift+Enter или Shift+F3 — предыдущее'],
      ['Ctrl+S', 'Сохранить сейчас (вообще все сохраняется само)'],
      ['Ctrl+= / Ctrl+− / Ctrl+0', 'Крупнее, мельче, обычный размер'],
      ['F11', 'Во весь экран'],
      ['Ctrl+,', 'Настройки'],
      ['Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+A', 'Копировать, вставить, вырезать, выделить все в полях и тексте'],
      ['Ctrl+I / Ctrl+U', 'Курсив и подчеркивание в тексте лора и хроники'],
      ['Alt+← и Alt+→', 'Назад и вперед по экранам, как в браузере (или боковыми кнопками мыши)'],
      ['F1', 'Эта справка'],
      ['Esc', 'Закрыть окно, боковую панель или описание'],
    ],
  ],
  [
    'Вкладки и окна',
    [
      ['Ctrl+T / Ctrl+W', 'Новая вкладка, закрыть вкладку (средняя кнопка мыши — тоже закрыть)'],
      ['Ctrl+Tab / Ctrl+Shift+Tab', 'Следующая и предыдущая вкладка (или Ctrl+PgDn / Ctrl+PgUp)'],
      ['Ctrl+1…8 / Ctrl+9', 'Вкладка по номеру, последняя вкладка'],
      ['Перетащить вкладку', 'По строке — поменять порядок или положить в группу; за пределы строки — в новое окно'],
      ['Правая кнопка по вкладке', 'Группы, «Открыть в новом окне», дублировать, закрыть остальные'],
      ['Щелчок по ярлыку группы', 'Свернуть или развернуть; двойной — переименовать, правая кнопка — цвет и другое'],
    ],
  ],
  [
    'Персонаж',
    [
      ['Ctrl+Z / Ctrl+Y', 'Отменить и повторить'],
      ['Ctrl+P', 'PDF листа'],
    ],
  ],
  [
    'Редактор макета',
    [
      ['Shift+щелчок', 'Выбрать несколько блоков'],
      ['Delete', 'Удалить выбранное'],
      ['Ctrl+Z / Ctrl+Y', 'Отменить и повторить'],
    ],
  ],
  [
    'Стол',
    [
      ['V', 'Выбор'],
      ['R', 'Линейка'],
      ['W', 'Стены и двери'],
      ['D', 'Рисование'],
      ['L', 'Свет'],
      ['P', 'Метка'],
      ['Колесо мыши', 'Приблизить или отдалить'],
      ['Правая кнопка мыши', 'Двигать карту (или тянуть с Alt)'],
      ['Ctrl', 'Провести токен сквозь стену'],
      ['Shift', 'Без привязки к сетке'],
      ['Delete', 'Убрать выбранное'],
      ['Esc', 'Закончить стену или фигуру'],
      ['Alt (зажать)', 'Показать все токены с именами'],
      ['Ctrl+Z / Ctrl+Y', 'Отменить и повторить правки сцены'],
      ['Маршрут партии', 'Щелчки по карте — точки; Backspace — убрать последнюю; Enter, Esc или правая кнопка — готово'],
      ['/r 2d6+3, /hp -5', 'Бросок и хиты выбранного токена (строка команд на панели)'],
      ['/fp -2, /status Шок, /mook Орк 12', 'ЕУ персонажа GURPS, состояние токена, новый статист; /help — список'],
    ],
  ],
  [
    'Картограф',
    [
      ['V', 'Выбрать и передвинуть'],
      ['A / L', 'Область / линия'],
      ['S / T', 'Значок / подпись'],
      ['K', 'Свой значок или узор'],
      ['Ctrl+C / Ctrl+V / Ctrl+D', 'Копировать / вставить / копия'],
      ['Alt', 'Стирать полом, высотой, комнатой или кистью'],
    ],
  ],
];
function hotkeysHTML() {
  return HTM`<div class="hk">${HOTKEYS.map(
    ([g, l]) => `<div><h3>${g}</h3><dl>${l.map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl></div>`
  ).join('')}\
    </div>`;
}
// свои темы интерфейса и список горячих клавиш нужны и другим модулям — через реестр
Object.defineProperties(G$, {
  UI_THEMES: { get: () => UI_THEMES, set: v => (UI_THEMES = v), configurable: true, enumerable: true },
  HOTKEYS: { get: () => HOTKEYS, configurable: true, enumerable: true },
});
// Справка «?» в шапке: что можно делать на экранах (неочевидные действия) и горячие клавиши
function helpHTML() {
  const G = [
    [
      'Лист персонажа',
      [
        'Щелкни по портрету в шапке листа — откроется панель персонажа: оформление, вкладки, токен, лавка, компендиум и кубы.',
        'Щелкни по названию навыка, черты, заклинания или предмета — откроется описание. Если просто навести мышь, появится короткая подсказка.',
        'Любую кнопку броска можно перетащить в шапку листа, чтобы она всегда была под рукой. Убрать ее — правым щелчком.',
        'В счетчике «− 10 +» можно щелкнуть по числу и вписать нужное.',
        'Щелчок по заголовку блока сворачивает его. Кнопка «⋯» рядом с вкладками листа прячет лишние вкладки.',
        'Shift+щелчок по броску бросает сразу, без окна подтверждения.',
      ],
    ],
    [
      'Снаряжение',
      [
        'Предметы можно перетаскивать: на другой предмет — чтобы поставить перед ним, на сумку или ящик — чтобы положить внутрь, на «На себе» — чтобы достать.',
        'В лавке GURPS над списком можно выбрать качество и материал — цены сразу пересчитаются.',
        'Единицы веса и расстояния выбираются на первом шаге вкладки «Создание».',
      ],
    ],
    [
      'Приложение',
      [
        'Ctrl+K открывает быстрый переход: начни печатать имя персонажа, экрана или страницы лора и нажми Enter.',
        'Стрелки в шапке: назад, вперед, на уровень выше и обновить экран.',
        'Кнопка «±0» слева — модификаторы к следующему броску. Значок книги — компендиум, значок листа — быстрый лист любого персонажа.',
        'На столе карту можно двигать, зажав пробел. Правый щелчок по токену открывает его меню.',
        'У стен, препятствий и токенов на столе есть высота: низкая стена или ящик не закрывают обзор тому, чьи глаза выше, а через совсем низкую стену можно перелезть. Высота готовой стены меняется, если щелкнуть по ней в режиме выбора.',
        'В редакторе макета правый щелчок по блоку или вкладке открывает меню действий.',
      ],
    ],
  ];
  return `${G$.Qol ? G$.Qol.helpBar() : ''}${G.map(([t, l]) => `<h3>${t}</h3><ul class="help-l">${l.map(x => `<li>${x}</li>`).join('')}</ul>`).join('')}<h3>Горячие клавиши</h3>${hotkeysHTML()}`;
}
export { about, helpHTML, hotkeysHTML };

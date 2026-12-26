import { G$ } from './reg.js';
import {
  HTM,
  $,
  UI_KEYS,
  UI_PRESETS,
  presetCols,
  themeCard,
  uiCardVars,
  uiEffective,
  uiPreset,
  appTheme,
  applyUiColors,
  askOk,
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
import { Books } from './books.js';
import { SetUi } from './settings-ui.js';
import { dlgOpen, dlgClose, h } from './util-base.js';
// Экран «Настройки»: тема и цвета интерфейса, шрифты, вид (плотность, вкладки), значки, броски, горячие клавиши, папка данных.
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js.
// Журнал ошибок в программе (main-guard.js, 20.12.2026): последние записи файла logs\errors.log, свежие внизу.
// «Скопировать» — весь показанный текст (прислать разработчику), «Открыть файл» — в Блокноте, «Очистить» — после вопроса.
async function logWin() {
  const o = h(
    HTM`<div class="mdl"><div class="mdl-b wide lgw"><button type="button" class="btn ghost sm mdl-x" data-lg="x">✕</button><h2>Журнал ошибок</h2><p class="muted lgw-st"></p><pre class="lgw-t" tabindex="0" style="max-height:60vh;overflow:auto;white-space:pre-wrap;word-break:break-word;font-size:.8rem;margin:0 0 .8rem;padding:4px 8px;border:1px solid var(--c-line);border-radius:6px"></pre><div class="row gap"><button type="button" class="btn ghost sm" data-lg="re">Обновить</button><button type="button" class="btn ghost sm" data-lg="copy">Скопировать</button><button type="button" class="btn ghost sm" data-lg="file">Открыть файл</button><span class="sp"></span><button type="button" class="btn ghost sm" data-lg="clear">Очистить</button></div></div></div>`
  );
  document.body.appendChild(o);
  dlgOpen(o, o.firstElementChild);
  let text = '';
  const fill = async () => {
    const r = (await api.logRead().catch(() => null)) || { text: '', size: 0 };
    text = r.text || '';
    const n = (text.match(/^\[\d{4}-/gm) || []).length;
    $('.lgw-st', o).textContent = !text
      ? 'Ошибок не было.'
      : `Записей: ${n}${r.cut ? ' (показан конец журнала)' : ''}. Файл: ${Math.ceil(r.size / 1024)} КБ.`;
    const pre = $('.lgw-t', o);
    pre.textContent = text;
    pre.hidden = !text;
    pre.scrollTop = pre.scrollHeight;
  };
  const close = () => {
    document.removeEventListener('keydown', key, true);
    dlgClose(o);
    o.remove();
  };
  const key = e => {
    if (e.key !== 'Escape' || document.querySelector('.mdl.ask')) return;
    e.stopPropagation();
    e.preventDefault();
    close();
  };
  document.addEventListener('keydown', key, true);
  o.addEventListener('click', async e => {
    if (e.target === o) return close();
    const b = e.target.closest('[data-lg]');
    if (!b) return;
    const a = b.dataset.lg;
    if (a === 'x') return close();
    if (a === 're') return fill();
    if (a === 'file') return api.openLog();
    if (a === 'copy') {
      if (!text) return toast('Журнал пуст');
      await navigator.clipboard.writeText(text).then(
        () => toast('Журнал скопирован'),
        () => toast('Не удалось скопировать', 'bad')
      );
      return;
    }
    if (a === 'clear') {
      if (!text || !(await askOk('Очистить журнал ошибок? Записи удалятся без возврата.'))) return;
      await api.logClear();
      return fill();
    }
  });
  await fill();
}
function about(v) {
  // имена приложения приходят через реестр: настройки подключены раньше app.js
  const { APP, TABS, UI, crumbs, topAct, uiApply, uiSave } = G$;
  setTheme(null);
  crumbs(['Настройки']);
  topAct('');
  const dark = document.documentElement.dataset.theme !== 'light',
    cur = uiColors() || {},
    vals = uiVars();
  v.morphHTML = HTM`<section class="blk"><h2 data-set="mode">Интерфейс</h2>
    <div class="row gap"><span>Приложение:</span><button type="button" class="btn${dark ? '' : ' ghost'} \
    sm" data-uimode="dark">Темная</button>\
    <button type="button" class="btn${dark ? ' ghost' : ''} sm" data-uimode="light">Светлая</button></div>
    <h3 data-set="fonts">Шрифты приложения</h3>\
    <p class="muted">Встроенный или любой установленный на компьютере.</p>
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
    <h3 data-set="theme">Тема интерфейса</h3>${(() => {
      // карточки с превью, как схемы листа в «Оформлении листа» (themeCard): щелчок по карточке ставит тему;
      // свои темы — в той же сетке после готовых, отмечена та, чьи цвета сейчас стоят
      const P = uiPreset(),
        on = ownOn(),
        mine = ownList()
          .map(t =>
            themeCard({
              name: t.name,
              on: on === t,
              attrs: `data-uiload="${esc(t.id)}" title="Своя тема${t.mode ? (t.mode === 'light' ? ', светлая' : ', темная') : ''}"`,
              vars: uiCardVars(t.colors, t.mode),
              extra: `<span class="x" data-uidel="${esc(t.id)}" data-tip="Удалить" aria-label="Удалить тему ${esc(t.name)}">×</span>`,
            })
          )
          .join('');
      // основные первыми: по умолчанию и АвПП, потом остальные встроенные (решение автора 14.12.2026)
      const order = ['base', 'avpp', ...Object.keys(UI_PRESETS).filter(k => k !== 'base' && k !== 'avpp')];
      return HTM`<div class="chs-cards ui-cards" role="group" aria-label="Темы интерфейса">${order
        .map(k =>
          themeCard({
            name: UI_PRESETS[k].name,
            on: P === k,
            attrs: `data-uipreset="${k}" title="${esc(UI_PRESETS[k].hint || '')}"`,
            vars: uiCardVars(k === 'fav' ? null : presetCols(k)),
          })
        )
        .join('')}${mine}</div>`;
    })()}
    <h3 data-set="theme-own">Своя тема интерфейса</h3>${(() => {
      // одно место для своей темы: цвета поверх выбранной, название, «Сохранить» (новая или правка выбранной своей),
      // «Сохранить как новую»; удалить — крестик на карточке выше. Хранение прежнее: ui-themes, vtt:uiColors:<тема>
      const T = ownCur(),
        same = T && ownOn() === T;
      return HTM`<p class="muted small">Поверх ${dark ? 'темной' : 'светлой'} темы. Цвета листа — у персонажа: «Макет» → «Оформление».</p>
    <div class="colgrid">${UI_KEYS.map(
      ([k, n]) =>
        HTM`<label class="colf${cur[k] ? ' set' : ''}"><input type="color" data-uic="${k}" value="${cur[k] || vals[k] || '#000000'}">\
          <span>${n}</span>${cur[k] ? `<button type="button" class="x" data-uicx="${k}" data-tip="Как было" aria-label="Как было">×</button>` : ''}</label>`
    ).join('')}</div>
    <div class="row gap ui-own"><label class="f">Название<input type="text" data-uiname="1" maxlength="60" value="${esc(T ? T.name : '')}" placeholder="Моя тема"></label>\
        <button type="button" class="btn sm" data-uisave="1">${T ? (same ? 'Сохранить' : 'Сохранить изменения') : 'Сохранить тему'}</button>${
          T ? '<button type="button" class="btn ghost sm" data-uisavenew="1">Сохранить как новую</button>' : ''
        }<button type="button" class="btn ghost sm" data-uireset="1" data-tip="Тема «Черно-белая» без своих цветов">Сбросить</button></div>`;
    })()}
    </section>
    \
    <section class="blk">\
    <h2 data-set="icons">Иконки</h2><p class="muted">Иконка на листе меняется щелчком по ней в режиме правки. Иконок: ${ICO_LIB.icons.length}, разделов: ${Icons.cats().length}.</p>
      <div class="row gap">\
    <button type="button" class="btn" data-icolib="1">${icon('search')}Открыть библиотеку</button><button type="button" class="btn ghost" data-icoimp="file">${icon('import')}\
    Добавить \
    архив или картинки</button>\
    <button type="button" class="btn ghost" data-icoimp="folder">Добавить папку</button></div>\
    <label class="chk"><input type="checkbox" data-avmono="1"${(() => {
      try {
        return localStorage.getItem('vtt:avMono') === '1' ? ' checked' : '';
      } catch (e) {
        return '';
      }
    })()}><span>Одноцветные значки рас, классов и фракций АвПП (без цветов WoW)</span></label></section>
    <section class="blk"><h2 data-set="dense">Вид и вкладки</h2>\
    <label class="chk"><input type="checkbox" id="uiDense"${UI.dense ? ' checked' : ''}><span>Компактный вид: меньше отступы и шрифт, на главной — плитки без пояснений.</span></label>
    <p class="muted small" style="margin:.6rem 0 .3rem">«Лист» и «Создание» показаны всегда.</p>
    <div class="row gap wrap">${TABS.slice(2)
      .map(
        ([id, t]) =>
          `<label class="chk"><input type="checkbox" data-uitab="${id}"${UI.hideTabs.includes(id) ? '' : ' checked'}><span>${t}</span></label>`
      )
      .join('')}</div>
    </section>
    <section class="blk">\
    <h2 data-set="rolls">Броски</h2><label class="chk"><input type="checkbox" id="rcOn"${G$.ROLL_CONFIRM ? ' checked' : ''}><span>Подтверждать бросок: перед броском с листа \
    показывать цель, добавленные модификаторы и поле для еще одного. Shift+щелчок бросает сразу.</span>\
    </label>${G$.RollPop ? G$.RollPop.html() : ''}</section>
    <section class="blk" id="saveDirs"><h2>Сохранения на компьютер</h2><p class="muted small">Загрузка…</p></section>
    ${Books.settingsHtml()}
    <section class="blk" id="sndSet"><h2 data-set="sound">Звук</h2><div class="snd" id="sndApp"></div>${
      G$.Qol ? `<h3 data-set="sound-which">Какие звуки приложения играют</h3>${G$.Qol.sndChecksHtml()}` : ''
    }</section>
    ${G$.Qol ? G$.Qol.settingsHtml() : ''}
    <section class="blk"><h2 data-set="hotkeys">Горячие клавиши</h2>${hotkeysHTML()}</section>
    <section class="blk about">\
    <h2>${APP.name}</h2><p>Версия ${APP.version}</p><p>© 2026 ${APP.author}. Все права защищены.</p>
    <p class="muted">Приложение для настольных ролевых игр: создание персонажей, игровой лист с расчетами, редактор макетов, PDF, игровой стол и лор кампаний.</p>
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
    <p class="muted">Заметки по расам: Wowpedia (CC BY-SA).</p>
    <p class="muted">3D-вид карты и 3D-кубы — библиотека three.js (авторы three.js) под лицензией MIT; текст лицензии лежит в vendor/three. \
    Кубы, их полет и числа на гранях нарисованы для приложения.</p>
    <p class="muted">Туннель сетевой игры через интернет — программа cloudflared (Cloudflare, Inc.) под лицензией Apache 2.0; \
    скачивается по кнопке с официальной страницы Cloudflare на GitHub и в приложение не входит. Запасной туннель — localtunnel (MIT).</p>
    <p class="muted">Где хранятся данные: <span id="dd">\
    </span> <button type="button" class="btn ghost sm" data-opendata="1">Открыть папку</button></p>${api.openLog ? '<p><button type="button" class="btn ghost sm" data-openlog="1">Журнал ошибок</button></p>' : ''}</section>${G$.Updates ? G$.Updates.html() : ''}`;
  if (G$.Qol) G$.Qol.settingsMount(v);
  // громкость: панель из sound.js (те же значения и сохранение, что у окна «Звук»)
  if (G$.Sound && $('#sndApp', v)) G$.Sound.mount($('#sndApp', v), 'app');
  api.dataDir().then(d => {
    const el = $('#dd');
    if (el) el.textContent = d;
  });
  // сохранения на компьютер: корень и раскладка по папкам кампаний (save-dirs.js, main.js savePath)
  const sdFill = async () => {
    const box = $('#saveDirs');
    if (!box) return;
    if (!api.saveCfg)
      return void (box.innerHTML = '<h2>Сохранения на компьютер</h2><p class="muted small">Есть только в приложении для компьютера.</p>');
    const c = await api.saveCfg();
    box.morphHTML = HTM`<h2>Сохранения на компьютер</h2><label class="chk"><input type="checkbox" id="sdOn"${c.on ? ' checked' : ''}><span>Раскладывать по папкам: кампания → вид файла (персонажи, листы PDF, токены, карты, хроника, чат…) → папки из приложения</span></label>      <p class="small">Корень: <b>${esc(c.root)}</b></p><div class="row gap"><button type="button" class="btn ghost sm" data-sdpick="1">Выбрать папку</button><button type="button" class="btn ghost sm" data-sdopen="1">Открыть</button></div>      <p class="muted small">Без кампании — папка «Общее». Окно сохранения открывается сразу в нужной папке, имя и место можно поменять.</p>`;
  };
  sdFill();
  // свои PDF книг GURPS для ссылок на страницы (books.js)
  Books.settingsMount(v);
  v.onchange = async e => {
    const t = e.target;
    if (G$.Updates && G$.Updates.onChange(t)) return;
    if (t.id === 'uiDense') {
      UI.dense = t.checked;
      uiApply();
      return void uiSave();
    }
    if (t.dataset.uitab) {
      UI.hideTabs = UI.hideTabs.filter(x => x !== t.dataset.uitab).concat(t.checked ? [] : [t.dataset.uitab]);
      return void uiSave();
    }
    if (t.id === 'sdOn' && api.saveCfg) {
      const c = await api.saveCfg();
      await api.saveCfg({ on: t.checked, root: c.root });
      return toast(t.checked ? 'Файлы раскладываются по папкам кампаний' : 'Раскладка по папкам выключена');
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
    if (t.dataset.avmono) {
      try {
        localStorage.setItem('vtt:avMono', t.checked ? '1' : '0');
      } catch (e) {
        /* без хранилища — до перезапуска как было */
      }
      return toast(t.checked ? 'Значки АвПП: одноцветные' : 'Значки АвПП: цвета WoW');
    }
    if (t.dataset.uic) {
      // правка поверх «Базового» и других готовых начинается с их цветов, а не с бирюзовой
      const P = uiPreset(),
        c = { ...(P && P !== 'fav' ? presetCols(P) : uiColors() || {}) };
      c[t.dataset.uic] = t.value;
      // свой фон: шапка, панели, линии и текст берут оттенок от него, если их цвета пришли из готовой раскраски
      if (t.dataset.uic === 'bg' && P && P !== 'fav') {
        const src = presetCols(P);
        for (const k of ['panel-1', 'panel-2', 'line', 'text', 'text-2']) if (c[k] && c[k] === src[k]) delete c[k];
      }
      uiColors(c);
      about(v);
    }
  };
  v.onkeydown = e => {
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.uiname) {
      e.preventDefault();
      ownSave(v, false);
    }
  };
  v.onclick = async e => {
    if (e.target.closest('[data-sdpick]') && api.savePick) {
      const d = await api.savePick();
      if (d) {
        const c = await api.saveCfg();
        await api.saveCfg({ on: c.on, root: d });
        toast('Папка для сохранений: ' + d);
        return sdFill();
      }
      return;
    }
    if (e.target.closest('[data-sdopen]') && api.saveOpen) return void api.saveOpen();
    const del = e.target.closest('[data-uidel]');
    if (del) {
      e.stopPropagation();
      const t = UI_THEMES.find(x => x.id === del.dataset.uidel);
      if (!t || !(await askOk(`Удалить тему «${t.name}»?`))) return;
      UI_THEMES = UI_THEMES.filter(x => x !== t);
      if (ownId() === t.id) ownId(null);
      await api.kvSet('ui-themes', UI_THEMES);
      toast('Тема удалена: ' + t.name);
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
      applyUiColors(uiEffective());
      return about(v);
    }
    if (b.dataset.uicx) {
      const c = uiColors() || {};
      delete c[b.dataset.uicx];
      uiColors(Object.keys(c).length ? c : null);
      return about(v);
    }
    if (b.dataset.uipreset) {
      const k = b.dataset.uipreset;
      uiColors(k === 'base' ? null : k === 'fav' ? {} : { ...presetCols(k) });
      ownId(null);
      toast('Тема интерфейса: ' + UI_PRESETS[k].name);
      return about(v);
    }
    if (b.dataset.uireset) {
      uiColors(null);
      ownId(null);
      return about(v);
    }
    if (b.dataset.uisave || b.dataset.uisavenew) return ownSave(v, !!b.dataset.uisavenew);
    if (b.dataset.uiload) {
      const t = UI_THEMES.find(x => x.id === b.dataset.uiload);
      if (!t) return;
      if (t.mode) appTheme(t.mode);
      uiColors(t.colors);
      ownId(t.id);
      return about(v);
    }
    if (b.dataset.icolib) return Icons.pick(null, { manage: true });
    if (b.dataset.icoimp) {
      await Icons.importIcons(b.dataset.icoimp);
      return about(v);
    }
    if (b.dataset.opendata) api.openData();
    if (b.dataset.openlog && api.logRead) logWin();
    if (b.dataset.upd && G$.Updates && G$.Updates.onClick(b)) return;
  };
  // новый интерфейс: группы слева, сворачиваемые блоки, поиск (settings-ui.js)
  SetUi.layout(v);
}
let UI_THEMES = [];
// своя тема интерфейса, которую сейчас правят: id в localStorage (новый ключ, данные тем прежние — ui-themes)
const OWN_KEY = 'vtt:uiThemeCur';
function ownId(id) {
  try {
    if (id === undefined) return localStorage.getItem(OWN_KEY) || '';
    if (id) localStorage.setItem(OWN_KEY, id);
    else localStorage.removeItem(OWN_KEY);
  } catch (e) {
    /* без хранилища — до перезапуска без отметки */
  }
  return id || '';
}
const curMode = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
// свои темы этой темы приложения (светлой или темной) и без пометки
const ownList = () => UI_THEMES.filter(t => !t.mode || t.mode === curMode());
// своя тема, которую правят: выбрана карточкой или только что сохранена
const ownCur = () => ownList().find(t => t.id === ownId()) || null;
// своя тема, чьи цвета стоят сейчас
const ownOn = () => {
  const c = uiColors();
  if (!c || !Object.keys(c).length) return null;
  const same = t =>
    Object.keys(t.colors || {}).length === Object.keys(c).length &&
    Object.keys(c).every(k => String((t.colors || {})[k]).toLowerCase() === String(c[k]).toLowerCase());
  const T = ownCur();
  return T && same(T) ? T : ownList().find(same) || null;
};
// «Сохранить»: правка выбранной своей темы (цвета и название) или новая; asNew — всегда новая
async function ownSave(v, asNew) {
  const box = $('[data-uiname]', v),
    T = asNew ? null : ownCur(),
    taken = n => UI_THEMES.some(t => t !== T && t.name.toLowerCase() === n.toLowerCase());
  // название занято другой темой — с номером: «Моя тема 2»
  let name = ((box && box.value) || '').trim() || 'Моя тема';
  for (let i = 2, n0 = name; taken(name); i++) name = n0 + ' ' + i;
  // свои цвета как стоят (готовая тема + правки); «Бирюзовая (прежняя)» и «Черно-белая» без правок — цвета с экрана
  const c0 = uiColors(),
    colors = c0 && Object.keys(c0).length ? { ...c0 } : uiVars();
  if (T) Object.assign(T, { name, mode: curMode(), colors });
  else UI_THEMES.push({ id: uid(), name, mode: curMode(), colors });
  const t = T || UI_THEMES[UI_THEMES.length - 1];
  // цвета темы ставятся как есть: карточка сразу отмечена, правки дальше идут от нее
  if (!(c0 && Object.keys(c0).length)) uiColors(colors);
  ownId(t.id);
  await api.kvSet('ui-themes', UI_THEMES);
  toast((T ? 'Тема изменена: ' : 'Тема сохранена: ') + name);
  return about(v);
}
const HOTKEYS = [
  [
    'Везде',
    [
      ['Ctrl+K', 'Поиск по всему: персонажи, сцены, лор, справочник, бросок и счет в строке'],
      ['Ctrl+Q', 'Компендиум'],
      ['Ctrl+B', 'Быстрый лист сбоку (в тексте лора и хроники — жирный шрифт)'],
      ['Ctrl+G', 'Экран ведущего: лор, генераторы, заметки, звук и отряд на одном экране'],
      ['Alt+1…Alt+0', 'Звуковой эффект с этой клавишей (настраивается в окне «Звук»)'],
      ['Ctrl+F', 'Найти на экране; Enter или F3 — следующее, Shift+Enter или Shift+F3 — предыдущее'],
      ['Ctrl+S', 'Сохранить сейчас (вообще все сохраняется само)'],
      ['Ctrl+N', 'Новый персонаж: главная и выбор системы'],
      ['Ctrl+= / Ctrl+− / Ctrl+0', 'Крупнее, мельче, обычный размер'],
      ['Alt+Enter или F12', 'Полный экран и обратно (обычное окно, без рамки — в «Настройках» → «Окно»)'],
      ['F5', 'Обновить окно: несохраненное сначала записывается, вкладки остаются (Ctrl+F5 — и без кэша)'],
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
      ['Ctrl+2…8 / Ctrl+9', 'Вкладка по номеру (вторая и дальше), последняя вкладка'],
      ['Перетащить вкладку', 'По строке — поменять порядок или положить в группу; за пределы строки — в новое окно'],
      ['Правая кнопка по вкладке', 'Группы, «Открыть в новом окне», дублировать, закрыть остальные'],
      ['Щелчок по ярлыку группы', 'Свернуть или развернуть; двойной — переименовать, правая кнопка — цвет и другое'],
    ],
  ],
  [
    'Персонаж (на листе, на столе и на главной)',
    [
      ['I', 'Инвентарь; еще раз — обратно, где был'],
      ['K', 'Книга профессий'],
      ['J', 'Журнал: на столе — «Журналы», вне стола — «Хроника» персонажа'],
      ['Y', 'Навыки'],
      ['P', 'Книга заклинаний'],
      ['B', 'Сумки: открыть или закрыть все; у ведущего на столе B — «Разрушение»'],
      ['Ctrl+1', 'Спутники: раздел листа с питомцами, союзниками и фамильярами'],
      ['Ctrl+Z / Ctrl+Y', 'Отменить и повторить'],
      ['Ctrl+P', 'PDF листа'],
      ['Ctrl+Enter', 'Мастер создания: следующий шаг'],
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
      ['G', 'Метка'],
      ['Колесо мыши', 'Приблизить или отдалить'],
      ['Правая кнопка мыши', 'Двигать карту (или тянуть с Alt)'],
      ['Ctrl', 'Провести токен сквозь стену'],
      ['Shift', 'Без привязки к сетке'],
      ['Delete', 'Убрать выбранное'],
      ['Esc', 'Закончить стену или фигуру'],
      ['Alt (зажать)', 'Показать все токены с именами'],
      ['PageDown / PageUp', 'В бою: следующий ход / ход назад'],
      ['Enter или PageDown', 'Игрок в сетевой игре: закончить свой ход'],
      ['1…0 / Shift+1…0', 'Ячейка панели быстрых действий / другой набор ячеек'],
      ['Стрелки (Shift — на полклетки)', 'Сдвинуть выбранные токены на клетку'],
      ['Ctrl+C / Ctrl+V', 'Скопировать выбранные токены / вставить под мышью'],
      ['Пробел (зажать)', 'Двигать карту мышью'],
      ['T / Shift+T', 'Цель под мышью / добавить еще цель'],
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
        'Ctrl+K ищет по всему: персонажи, сцены, лор, хроника, справочник, навыки и вещи персонажа. Там же бросок (2d6+3) и счет (12*4).',
        'Стрелки в шапке: назад, вперед, на уровень выше и обновить экран.',
        'Кнопка «±» в шапке — модификаторы к следующему броску. Лупа в строке поиска (или Ctrl+Q) — компендиум, значок листа — быстрый лист любого персонажа.',
        'На столе карту можно двигать, зажав пробел. Правый щелчок по токену открывает его меню.',
        'У стен, препятствий и токенов на столе есть высота: низкая стена или ящик не закрывают обзор тому, чьи глаза выше, а через совсем низкую стену можно перелезть. Высота готовой стены меняется, если щелкнуть по ней в режиме выбора.',
        'В редакторе макета правый щелчок по блоку или вкладке открывает меню действий.',
      ],
    ],
  ];
  return `${G$.Qol ? G$.Qol.helpBar() : ''}${G.map(([t, l]) => `<h3>${t}</h3><ul class="help-l">${l.map(x => `<li>${x}</li>`).join('')}</ul>`).join('')}<h3>Горячие клавиши</h3>${hotkeysHTML()}`;
}
export { about, helpHTML, hotkeysHTML };

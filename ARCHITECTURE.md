# VTT Workshop — устройство

© 2026 Sardor Isakhodjaev

## Общая схема

- Приложение Electron без сборки: `main.js` (главный процесс), `preload.js` (мост `window.api`), `app/` (интерфейс на обычном JavaScript).
- Единый вид кода (форматтер и отступы разметки `HTM`) проверяет `npm run lint`, приводит `npm run format`.
- Модули интерфейса — ES-модули (`<script type="module">` в `app/index.html`). Имя из модуля, подключенного раньше, берется обычным `import`. Обратная ссылка на более поздний модуль (нужна только во время работы) и запись в чужую переменную идут через общий реестр `G$` (`app/reg.js`), куда каждый модуль кладет свои имена геттерами. Так в графе импортов нет циклов; с учетом обратных ссылок через `G$` модули связаны в один большой цикл (около 170 из 226 по подсчету 11.12.2026; 174 из 213 — 08.12.2026), поэтому новые обратные ссылки из `u-*` и `engine-*` лучше не добавлять. `npm run deps` проверяет направление импортов, имена в реестре и таблицу ниже.
- В окне приложения имен модулей нет (только `window.VTT` — реестр, для отладки). Для сценариев проверки имена видны как глобальные: в браузере без приложения и при запуске с `--dbg`.
- В браузере (для проверок) вместо моста работает заглушка в `app/api.js`: те же методы, данные в `localStorage` с префиксом `forge:`.

## Главный процесс (`main.js`)

- Данные лежат в папке пользователя (`userData`): `characters/*.json`, `templates/*.json`, `store-<ключ>.json`, `fragments.json`, `images/`, `icons/`, `backups/`, `history/` (история версий персонажей), `systems/` (свои системы).
- Запись файлов — через временный файл и переименование (`wfile`): сбой не портит старый файл.
- Картинки: при сохранении `data:image…` выносится в `images/<хеш>.<тип>`, в данных остается ссылка `vttimg://i/<имя>`. При выгрузке и в резервной копии картинки возвращаются внутрь файла. Туман войны (`explored`) остается в данных. Неиспользуемые файлы удаляются при запуске через сутки.
- Окно не уходит со страницы приложения, внешние ссылки открываются в браузере и только `http`, `https`, `mailto`.

## Системы и движки

- Система — папка `app/systems/<id>/` с `system.json` (шаблоны листа, кубы) и библиотекой `lib/*.json`.
- Сеттинг поверх системы: `system.json` с полем `base` — все недостающее берется у основы (так сделан «Warcraft: АвПП» поверх GURPS 4e), `libFrom` — чья библиотека, `extraLib` — свой файл с расами, классами, предметами.
- Движок — объект правил (`FOM2`, `GURPS4`, `DND`, `PF2`). Реестр — `app/systems.js` (`Sys`).
- Обязательные методы движка: `blank`, `calc`, `validate`, `values`, `wizard`.
- Необязательные (приложение проверяет наличие, веток по системам в общих модулях нет):
  - `lib(S)` — загрузка библиотеки;
  - `bars(S, data)` — полоски токена;
  - `book(S)`, `take(S, c, e)` — компендиум и «взять персонажу»;
  - `money` или `moneyFor(S)` — цена, кошелек, оплата;
  - `checks(S, data)` — проверки для группового броска;
  - `strikeList(S, data, char)`, `defOf`, `hurt` — атака по цели на столе (у FoM2 еще признак `fate`);
  - у GURPS дополнительно: `injury(o)` — единый расчет травмы, `drAt`, `targetProps`, `majorWound`;
  - боезапас — общий модуль `Ammo` в `util.js` (магазины лежат в предметах: `mag`, у оружия `loaded`); у магазина тип боеприпасов `mag.kind`, время перезарядки берется из характеристики «Выстрелы» оружия, у токена на время перезарядки — `reload`);
  - `addItem(S, c, it)` — предмет со стола;
  - `quick(S, c, head)`, `quickClick(S, c, b)` — быстрый лист;
  - `levelUp` — повышение уровня.

## Модули интерфейса

| Файл | Что делает |
| --- | --- |
| `app.js` | Экраны, переходы (`go`, `render`), главная, кампании, сохранение персонажа |
| `util.js` | Общие функции, кубы (`rollAny`), корзина модификаторов, броски в тексте, инвентарь `Inv`, чистка разметки `cleanHTML`, обработка необработанных ошибок |
| `sheet-layout.js` | Шаблоны листа и редактор шаблонов |
| `sheet*.js` | Листы систем (виджеты для `Tpl`) |
| `engine-*.js` | Правила систем |
| `wizard-fom2.js`, `wizard-gurps.js`, `wizard-dnd.js`, `wizard-pf2.js` | Мастера создания: экран шагов, библиотеки, пределы; правила берут у своего движка. Вынесены инструментом `tools/split-wizard.py` |
| `ui-common.js` | Общие обработчики интерфейса: значки действий, подсказки, вкладки и блоки листа, ввод числа в счетчик |
| `home.js`, `export-tab.js` | Главная (персонажи, кампании, инструменты) и вкладка «Экспорт» персонажа |
| `settings.js` | Экран настроек: темы и цвета интерфейса, шрифты, вид и вкладки, значки, броски, горячие клавиши |
| `sheet-export.js` | Экспорт листа: альбомный PDF с колонками, HTML-файл с вкладками, печать листа и бланка |
| `conds.js` | Состояния для всех систем |
| `rules.js`, `shop.js` | Пакеты контента, компендиум, покупка |
| `table-state.js` | Состояние стола (объект `TS`): сцена, выбранный токен, вид, инструмент, загруженные персонажи |
| `combat.js` | Правила боя без состояния стола: маневры GURPS, бонус скорострельности, укрытие d20, кубы |
| `table-draw.js`, `table-vision.js`, `table-ruler.js`, `table-input.js`, `table-events.js`, `table-zones.js`, `table-panels.js` | Части стола: отрисовка; геометрия и зрение; линейка и шаблоны областей; мышь и клавиатура на полотне; нажатия и поля панелей; зоны-триггеры, меню токена, групповой бросок; панели сцены, токена и боя |
| `table-fog.js`, `table-sky.js`, `table-fx.js`, `table-player.js`, `table-uvtt.js`, `table-party.js` | Части стола: туман вручную; темнота по часу кампании; свечение, живой свет и погода; то, что видят только игроки (здоровье словами, лента хода, занавес); импорт Universal VTT; сводка отряда |
| `attack.js` | Атака по цели на столе: сама `attack()` (подготовка, финт, запись журнала), окно `attackPop`, фасад фабрики `makeAttack(T)`: стол передает доступ к сцене, персонажам и своим функциям (ветки, цель, боезапас и журнал вынесены в `attack-*.js`, 04–05.12.2026) |
| `attack-ammo.js` | Боезапас у стола: `makeAmmo` — `ammoLines`, `nextMag`, `swapMag`, `reloadDone`, `fastDraw` |
| `attack-target.js` | Цель и окружение: `makeTarget` — `targetCalc`, `smPost`, `rangeMod`, `gurpsTok`, `mapCover`, `mapFlank` |
| `attack-tbox.js` | Панель цели в меню токена и отметки целей клавишей T: `makeTargetBox` — `targetBox`, `markedTargets` |
| `attack-log.js` | Журнал атак: `makeLog` — `undoAttack`, `undoLast`, `atkHist` (Ctrl+Z/Ctrl+Y), `ammoBack`, `fateAdjust`, `atkLogHTML` |
| `attack-gurps.js` | Атака GURPS: `gurpsRoll` (поправки и бросок), `gurpsDefend` (защита цели, очередь), `gurpsInjure` (урон по СП и части тела), `gurpsKnock` (отбрасывание), `gurpsStrike` (порядок). Получает контекст атаки `c` и общее состояние `s` |
| `attack-d20.js` | Атаки D&D 5.5e и PF2e (`d20Strike`: КД, укрытие, фланг, преимущество, множественный штраф, урон) и FoM2 (`fateStrike`: 4dF против защиты) |
| `attack-blast.js` | Взрыв и осколки после атаки GURPS (`blastStrike`): урон соседям, нырок, разброс при промахе |
| `attack-hurt.js` | Занесение урона цели (`applyStrikeHurt`; у чата свой `applyHurt` в `dmg-apply.js`): хиты персонажа или статиста, шок, тяжелая рана, падение |
| `attack-util.js` | Мелочи атаки: `hhmm`, `dmgRu`, `recId` |
| `table.js` | Стол: сцены, токены, стены, свет, туман, бой, триггеры |
| `lore.js`, `chron.js`, `campaign.js` | Лор, хроника кампании, календарь и журналы; `lore-pretty.js` (0.043c) — оформление страниц лора при показе: карточки предметов, «Подробнее», списки колонками |
| `sound.js`, `gmscreen.js` | Звук ведущего (обстановка, эффекты, бой, зона-триггер) и экран ведущего (Ctrl+G) |
| `tokens.js`, `mass.js`, `gurps-workshop.js`, `foundry.js` | Мастерская токенов, массовый бой, мастерская GURPS, экспорт в Foundry |
| `mass-data.js`, `mass-calc.js`, `mass-battle.js`, `mass-move.js`, `mass-view.js` | Части массового боя: таблицы книги (классы, качество, особенности, стратегии, ландшафт, скорости); общее состояние `M` и расчеты без записи (СО, цена, превосходство, проверка стратегий, доли особенностей); раунд, разведка, мятеж, преследование, ОМП, выделение отряда; передвижение и марш-бросок; разметка экрана. `mass.js` — загрузка, обработчики и объект `Mass` |

## Данные

- Где лежат данные (20.12.2026, решение автора «не в AppData, а там, где установлено приложение»; `main-datadir.js`): установленная программа — папка `data` рядом с exe: `data\Служебное\` — все прежнее содержимое userData (персонажи, хранилища `store-*.json`, `images`, `audio`, копии, профиль Chromium; `app.setPath('userData'|'sessionData'|'logs')` до `requestSingleInstanceLock`), `data\Кампании\`, `data\Общее\` — папки файлов (ниже). Перенос один раз: `%APPDATA%\VTT Workshop` копируется в `data\.перенос-<время>` (без кэшей Chromium и блокировок), каждый файл сверяется по размеру и SHA-1, потом папка переименовывается в `Служебное` с отметкой `vtt-data.json` (`from`, `files`, `bytes`); прежняя папка не меняется, кроме записки `перенесено.json` (`to` — откуда брать при установке в другую папку). Сбой — работа из прежней папки и сообщение, перенос пробуется при следующем запуске; нет прав на запись рядом с exe — работа из AppData и одно сообщение на папку (`datadir-note.json`); в `Служебное` чужие файлы без отметки — не трогаются. Без установки (`npm start`) и с `--user-data-dir` (все проверки) — как прежде; `--vtt-portable=<папка>` — проверить схему без сборки. Установщик: обновление не трогает `data`, удаление спрашивает (по умолчанию и при тихом — оставляет), `build-installer.js` не соберет установщик, если в `dist\…\data` есть данные запуска. Проверка `ddir1`.
- Папки файлов (20.12.2026, решения автора: «папки по логике: кампания → токены, карты, арты», «игроки … своя папка», «бросать как на Foundry», «открытие папки внутренним интерфейсом»; `main-lib.js`, окно `app/lib-win.js`, ленивое `libwin`): `Кампании\<имя>\Токены|Карты|Арты|Игроки` (папка узнается по записке `.кампания.json` с id, переименование кампании ее не трогает; занятое имя — «Имя (2)»), `Общее\Токены|Карты|Арты`; без папки `data` — `Файлы` в папке данных. Каждый выбор картинки (`api.imgPick`, 26 мест) открывает окно папок программы: окно с `lib-win.js` шлет `lib:ready`, главный процесс спрашивает его (`lib:pick` → `lib:picked`), «С компьютера…» и окна без модуля — окно Windows. Список читается с диска при каждом открытии и по «Обновить», вложенные папки и «Новая папка» есть, превью — `vttlib://x/?k=<папка>&p=<путь>` (CSP `img-src`). Выбранный файл становится обычной картинкой данных (`vttimg://`, копия по хешу): токен не пропадет без файла в папке и уйдет игрокам как всякая картинка. Пути — `safe()` (без `..`, дисков, UNC и ссылок наружу). Игрок по сети видит только `Игроки` кампании игры: сервер ведущего `/plib/list|file` с ключом соединения (`net-plib.js`), у игрока — корень «Ведущий». Проверка `lib1` (две копии приложения).
- Персонаж: `{ id, system, name, data, tpl, texts, journal, token, campaign, campId, calendar … }`; правила системы — в `data`.
- Кампания — книга лора вида `campaign`: `{ id, name, sys, pages, chron, marks }`. Персонаж связан с ней по `campId`, сцена стола — по `camp`.
- Массовый бой: справочник элементов `app/data/masscombat.json` (110 элементов GURPS Mass Combat; `t5: true` — корабль с вариантом конца ТУ5), армии и текущий бой — в хранилище `mass`. У элемента особенности в `u.f` (`amph`, `allw`, `night`, `nightc`, `herm`, `super`, `terr`, `imp`, `fan`, `disl`, `hover`, `flag`, `mil`: `near`|`far`, `merc`: `short`|`long`) и `late5`; у армии `lead` (Лидерство), `move` (передвижение), `disb` (компенсация за роспуск), `logi.heal` (суперлечение); у боя `revolt`, `fanBlock`, `pris`. Правила в `mass-*.js` сверены с книгой 27.11.2026 и 29.11.2026, у каждого правила в комментарии страница («с. N» по копии книги пользователя); проверки — `unit.js` (примеры книги) и `tools/tests/mc1.js`–`mc3.js`.
- Хранилища ключ-значение: `lore`, `table`, `tokens`, `mass`, `packs`, `cal:<id кампании>`, `basket`, `rollConfirm`.
- `lore` и `table` хранятся частями (`Parts` в `util.js`): оглавление `store-lore.json` со списком id и по файлу на книгу (`store-lore-<id>.json`) или сцену (`store-table-<id>.json`). Пишутся только изменившиеся части. Старый единый файл читается как есть и переходит на новый вид при первом сохранении.
- Столы кампаний (14.12.2026, решение автора — отдельное хранилище у каждой кампании; `app/table-store.js`): сцены кампании — `store-table-c-<кампания>.json` (оглавление) и `store-table-c-<кампания>-<сцена>.json`, сцены без кампании — `table-c-none`. В оглавлении кампании — ее `active`, `plScene`, `curtain`, `plPull`, `mnsMode`. Список кампаний, открытая кампания и общие поля (папки списков `dirs`) — `store-tables.json` (`{ v, camps, camp, shared }`). Остальной код не менялся: `Parts.load('table', 'scenes')` через `Parts.virt.table` отдает все сцены всех кампаний одним объектом (`camp` — открытая, поля открытой кампании сверху, остальные — в `byCamp`), `Parts.save('table', …)` раскладывает сцены по `s.camp` и пишет только измененные части каждой кампании. Смена кампании на столе — `TableStore.switchCamp` (в `useCamp`, `table.js`). Перенос: прежнее `store-table.json` читается, сцены раскладываются, записанное сверяется (сцены и части), потом в `store-table.json` ставится `movedAt`; само оно и `store-table-<сцена>.json` остаются резервом (удалять только по слову автора). Если `table` без `movedAt` вернулся из резервной копии, перенос повторяется без дублей (сцены пишутся под своими id). Заготовки врагов — тоже свои у кампании (решение автора 14.12.2026): `store-tableMooks-c-<кампания>.json`; прежний общий `tableMooks` один раз копией ушел в каждую кампанию (книги кампаний лора, кампании стола, «без кампании»), сам остается резервом, пометка — `mooksMovedAt` в `tables`; стол читает список открытой кампании (`table-multi.js`, событие `table-camp`), конструктор врагов пишет туда же (`TableStore.curCamp`). «Взять из другой кампании» (`app/table-copy.js`, вкладка «Сцены» ведущего) копирует сцены новой сценой с новым id и заготовки врагов с новым id; картинки — те же файлы `images/`. Проверки `tcs1` (браузер) и `el-tcs2` (Electron, карта больше 5 МБ), `el-persist` под новую схему.
- Стол держит полные данные только тех персонажей, чьи токены стоят на открытой сцене; для списка «Добавить» берется краткий перечень.
- Рецепты вещей АвПП (11.12.2026): `avpp.json` → `crafts`, записи с `main: 1` и `item` — id вещи (перенесены из описаний 11.12.2026); ингредиенты — названиями вещей. Разбор текста «Профессия: …. Ингредиенты: …» в `avpp-craft.js` (`catalog`) остался запасным путем для вещи без записи в `crafts`.

- Союзники сеттинга: `app/systems/avpp/lib/allies.json` (`ctraits` — черта «Союзник», `allies` — шаблоны существ: атрибуты, черты с `en`/`levels`/`pts`, навыки). Подгружается в `lib()` (`X.allies`, `X.ctraits`); `GURPS4.buildAlly(S, id)` строит данные персонажа с бюджетом 25% от `rules.points` и пределами `dlimit`/`qlimit` по той же доле. Используют конструктор врагов (`foe-maker.js`) и `tools/gmx-templates.js`.

## Безопасность

- `contextIsolation` включен, `nodeIntegration` выключен; интерфейс видит только методы `window.api`.
- Разрешения страниц и журнал ошибок (`main-guard.js`, 20.12.2026): обработчик разрешений у раздела по умолчанию и у `player` дает только запись в буфер обмена и полный экран, остальное (камера, микрофон, место, уведомления, MIDI, HID) — отказ без вопроса. Журнал `%APPDATA%\VTT Workshop\logs\errors.log` (`app.getPath('logs')`): необработанные отказы промисов и исключения главного процесса (`uncaughtExceptionMonitor` — окно Electron об ошибке показывается как прежде), падения окон и служебных процессов, ошибки и отказы промисов окон (обработчики в `app/theme-boot.js`, первыми до модулей; `api.logErr` → `log:err`). Повтор одного текста — не чаще раза в 10 с, до 300 записей за запуск, файл больше 512 КБ уходит в `errors.1.log`. Окно «Журнал ошибок» — в настройках, «О программе» (`logWin` в `settings.js`: конец файла до 256 КБ `log:read`, «Обновить», «Скопировать», «Открыть файл» `log:open` — файл или, пока ошибок не было, папка, «Очистить» после вопроса `log:clear`). Проверка — `tools/tests/el-guard.js`.
- Политика безопасности содержимого в `index.html`: скрипты только свои, встроенных обработчиков нет.
- `app/theme-boot.js` — единственный обычный (не модульный) скрипт: в `<head>` ставит светлую тему до первой отрисовки (ключ `vtt:appTheme`, как у `appTheme` в `util-themes.js`). Окно игроков в своем разделе сессии (`partition: player`), у него свое хранилище и своя тема.
- `asset:json` отдает только `.json` внутри `app/` (путь сверяется после `path.resolve`). Выпуск: `tools/release.js` не публикует без пунктов «Что нового» для версии, с незакоммиченными правками в `app/` и оболочке и с коммитом, которого нет на GitHub; тег ставится на этот коммит (`target_commitish`).
- Картинки только из файлов (решение автора 12.12.2026): в CSP `img-src` нет `http:` и `https:` — из интернета приложение картинок не загружает. `cleanHTML` (`util-base.js`) делает `<img>` по ссылке ссылкой с тем же адресом и убирает `url(http…)` из стилей; вставка из браузера в поле с оформлением проходит через `cleanHTML`; `cleanChar` переносит портрет, токен и облики по ссылке в `extImg` (адрес не теряется) и говорит об этом сообщением. Проверка — `img1`.
- Чужой персонаж по сети (сообщения `char`, `upload`, `offline`, обе стороны): `noExtImg` в `net-main.js` убирает картинки по ссылкам http(s) — поля-картинки (`portrait`, `token`, `img`…), теги `<img>` и `url(…)` в тексте; картинки из файлов и `data:` остаются, ссылки-текст тоже (решение автора 12.12.2026: внешняя картинка — невидимая метка с адресом получателя).
- Разметка из чужих файлов (персонаж, книга лора) чистится `cleanHTML` при загрузке.
- Картинки справочников лора (0.042b): файлы `app/assets/lore/<справочник>/*.webp`, в странице — `<img src="assets/lore/avpp/...">` внутри html (так видны и в лоре, и в справочнике мира на столе; поле `p.img` — обложка до 420 px, для больших картин не годится). АвПП: космология, карта Азерота (2560 px), девять столиц; у `wow` те же картинки на страницах городов. Обновление: растет `rev` книги; `avpp` в `STD_UPD` (`lore.js`) обновляется у тех, у кого уже поставлен, но сам не ставится. Проверка — `tools/tests/wrl1.js`.

## Проверки

См. `tools/tests/README.md`.

## Зависимости модулей

<!-- deps:start -->
| Модуль | Импортирует (подключены раньше) | Через реестр G$ (обратные ссылки) |
| --- | --- | --- |
| `api.js` | — | `util.js` |
| `data-io.js` | — | `util.js`, `app.js` |
| `env.js` | — | — |
| `util-base.js` | `data-io.js`, `data-io.js`, `env.js` | `util-dice.js`, `qol.js`, `sound.js`, `app.js`, `table.js` |
| `pick-win.js` | — | `modal.js` |
| `actions.js` | — | — |
| `util-themes.js` | `pick-win.js` | `app.js` |
| `util-inv.js` | `util-base.js` | — |
| `gurps-throw.js` | — | — |
| `util-ammo.js` | `util-base.js`, `gurps-throw.js` | — |
| `util-dice.js` | `data-io.js`, `util-base.js`, `util-ammo.js` | `env.js`, `sys-ui.js`, `gurps-core.js`, `gurps-influence.js`, `avpp-schools.js`, `roll-fx.js`, `spell-cast.js`, `systems.js`, `net.js`, `app.js`, `gurps-tech-auto.js`, `table.js` |
| `sys-ui.js` | — | `systems.js` |
| `util.js` | `util-base.js`, `util-themes.js`, `util-inv.js`, `util-ammo.js`, `util-dice.js` | — |
| `modal.js` | `util-base.js`, `util.js` | — |
| `books.js` | `util.js` | — |
| `tr-view.js` | `util.js` | — |
| `spell-cols.js` | — | — |
| `gurps-gear-kind.js` | — | — |
| `book-view.js` | `util.js`, `books.js`, `tr-view.js` | — |
| `ui-flags.js` | — | — |
| `ui-select.js` | `util.js` | — |
| `icons.js` | `util.js`, `ui-select.js` | `modal.js` |
| `engine-fom2.js` | `util.js` | `rules.js` |
| `cal-calc.js` | — | — |
| `lore-secrets.js` | `util.js` | — |
| `rich-edit.js` | `util.js`, `lore-secrets.js` | `lore.js`, `app.js`, `table.js` |
| `gurps-bs.js` | — | — |
| `gurps-art.js` | `util.js` | — |
| `gurps-names.js` | — | — |
| `gurps-lib.js` | `gurps-bs.js`, `gurps-names.js` | — |
| `gurps-limbs.js` | — | — |
| `char-schema.js` | — | — |
| `gurps-core.js` | `gurps-throw.js`, `sys-ui.js`, `util.js`, `spell-cols.js`, `gurps-art.js`, `gurps-lib.js`, `gurps-limbs.js`, `char-schema.js` | `rules.js` |
| `item-kind.js` | — | — |
| `gurps-items.js` | `sys-ui.js`, `util.js`, `gurps-core.js`, `item-kind.js` | `qol.js` |
| `gurps-sys.js` | `sys-ui.js`, `util.js`, `gurps-names.js`, `char-schema.js`, `gurps-core.js` | `conds.js` |
| `engine-gurps.js` | `gurps-core.js`, `gurps-items.js`, `gurps-sys.js` | — |
| `gurps-rules.js` | `util.js`, `engine-gurps.js` | — |
| `gurps-book.js` | `spell-cols.js`, `engine-gurps.js` | `rules.js` |
| `gurps-combat.js` | `util.js`, `engine-gurps.js` | `conds.js`, `systems.js`, `table.js` |
| `gurps-units.js` | `sys-ui.js`, `util.js`, `engine-gurps.js` | — |
| `gurps-grade.js` | `util.js`, `engine-gurps.js` | — |
| `gurps-armor-parts.js` | `util.js`, `engine-gurps.js` | — |
| `gurps-purse.js` | `util.js`, `engine-gurps.js` | — |
| `avpp-craft.js` | `util.js` | `gurps-core.js`, `chat.js`, `prof-win.js` |
| `gurps-influence.js` | `data-io.js`, `util.js` | `util.js`, `gurps-core.js` |
| `ui-keep.js` | — | — |
| `wv-icons.js` | — | — |
| `gurps-wv-sum.js` | `util.js`, `gurps-gear-kind.js` | — |
| `conds.js` | `util.js`, `tr-view.js` | `modal.js`, `gurps-limbs.js`, `qol.js`, `systems.js`, `table.js` |
| `dnd-extra.js` | — | — |
| `xp-level.js` | — | — |
| `engine-dnd.js` | `util.js`, `tr-view.js`, `conds.js`, `dnd-extra.js` | `shop.js`, `rules.js` |
| `engine-pf2.js` | `sys-ui.js`, `util.js`, `tr-view.js`, `conds.js` | `xp-level.js`, `shop.js`, `app.js` |
| `craft-d20.js` | `util.js` | `shop.js`, `chat.js` |
| `craft-dnd.js` | `util.js`, `engine-dnd.js`, `craft-d20.js` | — |
| `craft-pf2.js` | `util.js`, `engine-pf2.js`, `craft-d20.js` | — |
| `combat.js` | `util.js` | — |
| `table-state.js` | — | — |
| `camp-log.js` | `table-state.js` | `chat.js` |
| `gurps-light.js` | `sys-ui.js` | `lore.js` |
| `item-light.js` | `sys-ui.js`, `util.js`, `item-kind.js`, `table-state.js`, `gurps-light.js` | `systems.js` |
| `gurps-man-pick.js` | `util.js`, `combat.js`, `table-state.js` | `table.js` |
| `avpp-schools.js` | `table-state.js` | `sys-ui.js`, `systems.js` |
| `save-dirs.js` | — | `lore.js`, `app.js`, `table.js` |
| `roll-fx.js` | `env.js`, `table-state.js` | `qol.js`, `lazy.js`, `table-float.js` |
| `commands.js` | `data-io.js`, `sys-ui.js`, `util.js`, `combat.js`, `table-state.js` | `util.js`, `gurps-core.js`, `conds.js`, `combat.js`, `gurps-fright.js`, `rtables.js`, `systems.js`, `sound.js`, `chat.js`, `app.js`, `actor.js`, `ongoing.js`, `turn-act.js`, `spell-fx.js`, `table.js` |
| `gurps-fright.js` | `data-io.js`, `util.js` | `modal.js`, `gurps-core.js`, `conds.js`, `chat.js` |
| `spell-dmg.js` | — | — |
| `avpp-pick.js` | `util.js`, `spell-cols.js` | `modal.js`, `gurps-core.js`, `spell-browse.js` |
| `quick-more.js` | `sys-ui.js`, `util.js`, `book-view.js` | `util.js`, `gurps-core.js`, `conds.js`, `spell-cast.js`, `item-use.js`, `quick.js` |
| `table-facing.js` | `util.js`, `table-state.js` | — |
| `gurps-def.js` | `engine-gurps.js`, `conds.js`, `table-facing.js` | `systems.js`, `turn-act.js`, `table.js` |
| `inv-move.js` | `util.js`, `conds.js` | `systems.js` |
| `party.js` | `sys-ui.js`, `util.js`, `char-schema.js` | `gurps-core.js`, `net.js` |
| `lore-hist.js` | `util.js`, `lore-secrets.js` | `modal.js`, `party-notes.js`, `qol.js`, `lore.js` |
| `bestiary-net.js` | `lore-secrets.js` | — |
| `party-notes.js` | `data-io.js`, `util-base.js`, `util.js`, `rich-edit.js`, `lore-hist.js`, `bestiary-net.js` | `lore.js` |
| `attack-util.js` | `util.js`, `engine-gurps.js` | — |
| `dmg-apply.js` | `data-io.js`, `util-dice.js`, `sys-ui.js`, `util.js`, `engine-gurps.js`, `table-state.js`, `spell-dmg.js`, `gurps-def.js` | `conds.js`, `avpp-schools.js`, `systems.js`, `chat.js`, `table.js` |
| `spell-cast.js` | `data-io.js`, `sys-ui.js`, `util.js`, `engine-gurps.js`, `spell-dmg.js`, `dmg-apply.js` | `util.js`, `modal.js`, `gurps-core.js`, `conds.js`, `systems.js`, `quick.js`, `chat.js`, `spell-browse.js` |
| `item-use.js` | `gurps-throw.js`, `util.js`, `item-kind.js`, `table-state.js`, `dmg-apply.js` | `util.js`, `modal.js`, `gurps-core.js`, `conds.js`, `camp-log.js`, `spell-cast.js`, `systems.js`, `quick.js`, `chat.js`, `app.js`, `table.js` |
| `item-give.js` | `data-io.js`, `util.js`, `inv-move.js` | `modal.js`, `camp-log.js`, `app.js` |
| `spell-cast-d20.js` | `util.js`, `tr-view.js`, `table-state.js` | `sys-ui.js`, `conds.js`, `systems.js`, `chat.js`, `turn-act.js` |
| `quick-side.js` | `sys-ui.js`, `util.js`, `gurps-wv-sum.js` | `gurps-core.js`, `conds.js`, `gurps-man-pick.js`, `quick-more.js`, `spell-cast.js`, `spell-cast-d20.js`, `fav.js`, `tabs.js`, `app.js`, `prof-win.js` |
| `lore-names.js` | — | — |
| `lore-win.js` | `util.js`, `lore-secrets.js`, `rich-edit.js`, `lore-hist.js` | `tabs.js`, `lore.js`, `app.js` |
| `lore-pretty.js` | — | — |
| `settings-ui.js` | `util.js` | `app-menu.js` |
| `settings.js` | `util-base.js`, `util.js`, `books.js`, `icons.js`, `settings-ui.js` | `util-dice.js`, `updates.js`, `qol.js`, `sound.js` |
| `updates.js` | `util.js` | `app.js` |
| `side-panel.js` | `data-io.js`, `util.js` | `actions.js`, `ui-common.js` |
| `win-dock.js` | `util.js` | `tabs.js`, `app.js` |
| `win-dock-adapters.js` | `win-dock.js` | `quick.js` |
| `qol.js` | `env.js`, `util.js` | `pick-win.js`, `lazy.js`, `sound.js`, `welcome.js`, `backups.js` |
| `soft-rules.js` | `util.js` | `qol.js`, `rules.js` |
| `ui-after.js` | — | — |
| `versions.js` | `data-io.js`, `util.js` | `modal.js`, `qol.js`, `sheet.js`, `app.js` |
| `avpp-res.js` | `data-io.js`, `sys-ui.js`, `util.js`, `table-state.js` | `qol.js`, `app.js`, `table-float.js`, `table.js` |
| `rest.js` | `data-io.js`, `sys-ui.js`, `util.js`, `table-state.js` | `modal.js`, `gurps-core.js`, `qol.js`, `systems.js`, `chat.js`, `app.js`, `table.js` |
| `gurps-hands.js` | `util.js`, `item-kind.js` | `gurps-limbs.js`, `gurps-core.js` |
| `gurps-living.js` | `data-io.js`, `sys-ui.js`, `util.js`, `table-state.js` | `modal.js`, `gurps-core.js`, `qol.js`, `systems.js`, `shop.js`, `chat.js`, `app.js` |
| `improve.js` | `data-io.js`, `util.js` | `gurps-core.js`, `chat.js`, `app.js` |
| `namegen.js` | `util.js` | `modal.js`, `qol.js`, `app.js` |
| `net-lore.js` | `lore-secrets.js`, `bestiary-net.js`, `lore-names.js` | — |
| `menu-row1.js` | — | — |
| `app-menu.js` | `data-io.js`, `util-base.js`, `sys-ui.js`, `util.js`, `gurps-wv-sum.js`, `qol.js`, `menu-row1.js` | `actions.js`, `gurps-core.js`, `settings-ui.js`, `qol.js`, `campaign.js`, `rules.js`, `sound.js`, `lore.js`, `net.js`, `prep.js`, `app.js`, `foe-maker.js`, `bestiary.js`, `prof-win.js`, `spellbook.js`, `sheet-gurps.js` |
| `ui-morph.js` | — | — |
| `lazy.js` | `sys-ui.js` | `qol.js` |
| `rtables.js` | `util.js`, `lazy.js` | `modal.js`, `save-dirs.js`, `qol.js`, `lore.js`, `chat.js` |
| `gurps-templates.js` | `sys-ui.js`, `util.js`, `engine-gurps.js`, `lazy.js` | `save-dirs.js`, `app.js` |
| `systems.js` | `sys-ui.js`, `engine-fom2.js`, `engine-gurps.js`, `gurps-rules.js`, `gurps-book.js`, `gurps-combat.js`, `gurps-units.js`, `gurps-grade.js`, `gurps-armor-parts.js`, `gurps-purse.js`, `engine-dnd.js`, `engine-pf2.js`, `gurps-templates.js` | — |
| `shop.js` | `util.js`, `systems.js` | `modal.js` |
| `hot-drag.js` | `util.js`, `table-state.js` | `app.js` |
| `fav.js` | `util.js`, `ui-after.js`, `hot-drag.js` | `sheet.js`, `app.js`, `table-hotbar.js` |
| `quick.js` | `data-io.js`, `actions.js`, `util-dice.js`, `util.js`, `engine-fom2.js`, `conds.js`, `table-state.js`, `attack-util.js`, `spell-cast-d20.js`, `quick-side.js`, `systems.js`, `hot-drag.js` | `gurps-core.js`, `conds.js`, `engine-dnd.js`, `engine-pf2.js`, `gurps-man-pick.js`, `quick-more.js`, `spell-cast.js`, `spell-cast-d20.js`, `fav.js`, `tabs.js`, `app.js`, `token-cfg.js` |
| `sheet-layout.js` | `util.js`, `lazy.js` | `app.js` |
| `campaign.js` | `data-io.js`, `util.js`, `cal-calc.js`, `rich-edit.js`, `sheet-layout.js` | `lore.js` |
| `sheet-widgets.js` | `util.js`, `icons.js`, `engine-fom2.js`, `rich-edit.js`, `campaign.js` | — |
| `sheet-cards.js` | `util.js`, `icons.js`, `engine-fom2.js`, `sheet-layout.js`, `sheet-widgets.js` | — |
| `sheet.js` | `sys-ui.js`, `util.js`, `icons.js`, `engine-fom2.js`, `sheet-layout.js`, `campaign.js`, `sheet-widgets.js`, `sheet-cards.js` | — |
| `rules.js` | `data-io.js`, `util.js`, `modal.js`, `lazy.js`, `systems.js` | `gurps-core.js`, `save-dirs.js`, `soft-rules.js`, `app-menu.js`, `lore.js`, `home.js`, `app.js` |
| `sound.js` | `data-io.js`, `util.js`, `modal.js`, `table-state.js`, `ui-morph.js` | — |
| `ui-common.js` | `data-io.js`, `actions.js`, `util-themes.js`, `util.js`, `tr-view.js`, `sheet.js`, `rules.js` | `actions.js`, `util.js`, `app-menu.js`, `ui-tip.js` |
| `welcome.js` | `data-io.js`, `util.js`, `lazy.js` | `modal.js`, `qol.js`, `lore.js`, `app.js` |
| `tabs.js` | `data-io.js`, `util.js`, `ui-morph.js` | `win-dock.js`, `qol.js`, `app.js` |
| `jump.js` | `util-base.js`, `util.js`, `tabs.js` | `actions.js`, `rules.js`, `lore.js`, `prep.js`, `app.js` |
| `keys.js` | `data-io.js`, `actions.js`, `util.js`, `table-state.js`, `sheet.js` | `modal.js`, `app.js` |
| `cart.js` | `util.js`, `ui-morph.js`, `shop.js` | `gurps-core.js`, `app.js` |
| `table-store.js` | `util-base.js` | `util.js`, `lore.js`, `table.js` |
| `lore.js` | `data-io.js`, `env.js`, `sys-ui.js`, `util.js`, `lore-secrets.js`, `rich-edit.js`, `lore-names.js`, `lore-pretty.js`, `lazy.js` | `lore-win.js`, `app.js` |
| `home.js` | `data-io.js`, `util-base.js`, `actions.js`, `util.js`, `modal.js`, `ui-select.js`, `engine-gurps.js`, `ui-morph.js`, `lazy.js`, `campaign.js`, `rules.js`, `lore.js` | `save-dirs.js`, `qol.js`, `app-menu.js`, `tabs.js`, `net.js`, `prep.js`, `pets.js`, `app.js`, `foe-maker.js` |
| `net.js` | `util.js`, `util.js`, `inv-move.js`, `party.js`, `party-notes.js`, `net-lore.js`, `lazy.js` | `util.js`, `systems.js`, `sheet.js`, `sound.js`, `lore.js`, `chat.js`, `pets.js`, `app.js`, `table-pop.js`, `recap.js`, `table-items.js`, `table.js` |
| `prep.js` | `util-base.js`, `util.js` | `lore.js`, `net.js`, `app.js`, `table.js` |
| `ui-tip.js` | — | — |
| `table-copy.js` | `util-base.js`, `util.js`, `table-store.js` | `lore.js`, `table.js` |
| `hotkeys.js` | `data-io.js`, `sys-ui.js`, `util.js` | `app-menu.js`, `net.js`, `pets.js`, `bag-bar.js`, `app.js`, `book-frame.js`, `prof-win.js`, `spellbook.js`, `sheet-gurps.js`, `table.js` |
| `win-float.js` | — | `table-store.js`, `app.js` |
| `chat.js` | `data-io.js`, `util-dice.js`, `util.js`, `dmg-apply.js`, `win-float.js` | `gurps-core.js`, `conds.js`, `save-dirs.js`, `roll-fx.js`, `commands.js`, `qol.js`, `turn-act.js`, `table.js` |
| `pets.js` | `data-io.js`, `util.js`, `table-state.js`, `ui-morph.js`, `lazy.js`, `sheet-layout.js` | `gurps-core.js`, `engine-dnd.js`, `engine-pf2.js`, `systems.js`, `quick.js`, `tabs.js`, `net.js`, `pets-add.js`, `app.js` |
| `win-float-adapters.js` | `win-float.js` | — |
| `bag-bar.js` | `data-io.js`, `sys-ui.js`, `util.js`, `ui-select.js`, `icons.js`, `wv-icons.js`, `gurps-wv-sum.js`, `ui-morph.js`, `win-float.js` | `gurps-core.js`, `systems.js`, `app.js`, `sheet-gurps.js`, `table.js` |
| `pets-add.js` | `data-io.js`, `util-base.js`, `sys-ui.js`, `util.js`, `ui-morph.js`, `lazy.js`, `pets.js` | `gurps-core.js`, `systems.js`, `lore.js`, `pets.js`, `app.js`, `foe-maker.js` |
| `sheet-head-fold.js` | — | — |
| `tpl-migrate.js` | `util.js`, `char-schema.js`, `pets.js` | — |
| `app.js` | `data-io.js`, `actions.js`, `sys-ui.js`, `util.js`, `ui-flags.js`, `icons.js`, `char-schema.js`, `engine-gurps.js`, `table-state.js`, `settings.js`, `side-panel.js`, `ui-morph.js`, `lazy.js`, `rtables.js`, `systems.js`, `quick.js`, `sheet-layout.js`, `sheet.js`, `rules.js`, `sound.js`, `ui-common.js`, `tabs.js`, `jump.js`, `keys.js`, `lore.js`, `home.js`, `net.js`, `prep.js`, `ui-tip.js`, `table-copy.js`, `hotkeys.js`, `pets.js`, `win-float-adapters.js`, `pets-add.js`, `sheet-head-fold.js`, `tpl-migrate.js` | `util-themes.js`, `modal.js`, `avpp-craft.js`, `xp-level.js`, `party.js`, `settings.js`, `soft-rules.js`, `versions.js`, `app-menu.js`, `rtables.js`, `sound.js`, `lore.js`, `home.js`, `net.js`, `prep.js`, `chat.js`, `gurps-workshop.js`, `table-cal.js`, `mini-sheet.js`, `chron.js`, `gmscreen.js`, `mapmaker.js`, `token-cfg.js`, `table.js` |
| `mass-data.js` | — | — |
| `mass-cmd.js` | `sys-ui.js` | `gurps-core.js`, `systems.js` |
| `token-side.js` | — | — |
| `graph-core.js` | `util.js` | — |
| `mass-calc.js` | `util.js`, `mass-data.js` | — |
| `props.js` | `util.js` | — |
| `backups.js` | `util.js` | `qol.js`, `app.js` |
| `dir-list.js` | `util.js` | — |
| `foe-maker.js` | `data-io.js`, `sys-ui.js`, `util.js`, `token-side.js` | `modal.js`, `gurps-core.js`, `systems.js`, `table-store.js`, `app.js`, `table.js` |
| `gm-rels-draw.js` | `util.js`, `graph-core.js` | — |
| `gurps-wear.js` | `util.js` | — |
| `gurps-workshop.js` | `sys-ui.js`, `util.js` | `modal.js`, `gurps-core.js`, `save-dirs.js`, `systems.js` |
| `house-gen.js` | `util.js`, `props.js` | — |
| `mass-battle.js` | `util.js`, `mass-data.js`, `mass-cmd.js`, `mass-calc.js` | — |
| `mass-move.js` | `util.js`, `mass-data.js`, `mass-calc.js` | — |
| `pts-grant.js` | `data-io.js`, `util.js` | `gurps-core.js`, `camp-log.js`, `systems.js` |
| `sheet-gurps-defense.js` | `util.js` | `gurps-man-pick.js` |
| `table-roll.js` | `sys-ui.js`, `util.js` | `combat.js`, `avpp-schools.js`, `turn-act.js`, `light-fx.js`, `table.js` |
| `tokens-cut.js` | `util.js` | — |
| `tokens-minis.js` | `util.js` | `save-dirs.js` |
| `wizard-common.js` | `util.js` | `rules.js` |
| `mass-view.js` | `util.js`, `modal.js`, `mass-data.js`, `mass-cmd.js`, `mass-calc.js`, `mass-battle.js`, `mass-move.js` | — |
| `sheet-gurps-rolls.js` | `sys-ui.js`, `util.js`, `books.js` | `modal.js`, `conds.js`, `rules.js`, `gurps-tech-auto.js`, `prof-win.js` |
| `sheet-gurps-magic.js` | `data-io.js`, `util.js`, `spell-cols.js` | `spell-dmg.js`, `spell-cast.js` |
| `wizard-fom2.js` | `sys-ui.js`, `util.js`, `engine-fom2.js`, `wizard-common.js` | `soft-rules.js` |
| `lore-graph.js` | `util-base.js`, `util.js`, `lore-secrets.js`, `graph-core.js` | — |
| `chron-views.js` | `util.js`, `rich-edit.js` | — |
| `sheet-gurps-equip.js` | `sys-ui.js`, `util.js`, `icons.js`, `item-kind.js`, `gurps-wear.js` | `item-use.js`, `item-give.js`, `gurps-hands.js` |
| `gurps-edit-fields.js` | `sys-ui.js`, `util.js`, `engine-gurps.js` | — |
| `gurps-edit-full.js` | `util.js`, `books.js`, `engine-gurps.js` | — |
| `gurps-gcs.js` | `util.js`, `engine-gurps.js` | — |
| `gurps-tech-auto.js` | `engine-gurps.js` | `systems.js`, `app.js`, `table.js` |
| `gurps-view.js` | `util.js`, `engine-gurps.js` | — |
| `import-avpp.js` | `engine-gurps.js` | — |
| `gurps-edit.js` | `util-base.js`, `sys-ui.js`, `util.js`, `books.js`, `gurps-bs.js`, `engine-gurps.js`, `gurps-edit-fields.js`, `gurps-edit-full.js` | `modal.js`, `avpp-schools.js`, `item-use.js`, `ui-common.js`, `app.js`, `sheet-gurps-inv.js` |
| `gurps-gmx.js` | `util.js`, `engine-gurps.js`, `gurps-gcs.js` | — |
| `sheet-gurps-skills.js` | `util.js`, `gurps-tech-auto.js` | `spell-cast.js`, `gurps-tech-auto.js` |
| `wizard-gurps.js` | `sys-ui.js`, `sys-ui.js`, `util.js`, `engine-gurps.js`, `gurps-rules.js`, `wizard-common.js`, `gurps-view.js` | `avpp-pick.js`, `soft-rules.js`, `shop.js`, `rules.js`, `cart.js`, `lore.js`, `app.js`, `spell-browse.js` |
| `sheet-gurps-inv.js` | `sys-ui.js`, `util.js`, `gurps-gear-kind.js`, `ui-select.js`, `icons.js`, `gurps-limbs.js`, `item-kind.js`, `wv-icons.js`, `gurps-wv-sum.js`, `gurps-wear.js` | `conds.js`, `item-use.js`, `item-give.js`, `gurps-hands.js`, `app-menu.js`, `chat.js`, `app.js` |
| `level-dnd.js` | `sys-ui.js`, `util.js`, `modal.js`, `engine-dnd.js` | — |
| `wizard-dnd.js` | `sys-ui.js`, `util.js`, `tr-view.js`, `engine-dnd.js`, `wizard-common.js` | `soft-rules.js`, `shop.js`, `rules.js`, `cart.js`, `spell-browse-d20.js` |
| `foundry.js` | `util.js`, `engine-fom2.js`, `engine-dnd.js`, `engine-pf2.js` | `save-dirs.js`, `systems.js` |
| `pf2-pathbuilder.js` | `util.js`, `engine-pf2.js` | `app.js` |
| `roll-pf2.js` | `sys-ui.js`, `util.js`, `modal.js`, `engine-pf2.js` | — |
| `wizard-pf2.js` | `sys-ui.js`, `util.js`, `tr-view.js`, `engine-pf2.js`, `wizard-common.js` | `soft-rules.js`, `shop.js`, `rules.js`, `cart.js`, `spell-browse-d20.js` |
| `map-nest.js` | — | — |
| `table-pop.js` | `util.js` | `modal.js` |
| `table-enc.js` | `util.js`, `table-state.js` | — |
| `table-sky.js` | `cal-calc.js`, `table-state.js` | — |
| `terrain.js` | — | — |
| `actor.js` | `data-io.js`, `table-state.js` | `conds.js`, `systems.js` |
| `coat-hit.js` | `data-io.js`, `util.js`, `table-state.js`, `actor.js` | `gurps-core.js`, `conds.js`, `chat.js`, `table.js` |
| `attack-ammo.js` | `data-io.js`, `util.js`, `table-state.js` | `systems.js` |
| `attack-hurt.js` | `data-io.js`, `util.js`, `engine-gurps.js`, `conds.js`, `table-state.js`, `coat-hit.js` | — |
| `attack-log.js` | `data-io.js`, `util.js`, `engine-fom2.js`, `table-state.js` | `systems.js`, `turn-act.js` |
| `attack-target.js` | `conds.js`, `combat.js`, `table-state.js`, `token-side.js`, `terrain.js` | `systems.js` |
| `cheat.js` | `util-dice.js`, `sys-ui.js`, `util.js`, `books.js`, `tr-view.js`, `book-view.js`, `combat.js`, `table-state.js` | `gurps-core.js`, `conds.js`, `qol.js`, `systems.js`, `lore.js`, `app.js` |
| `map-nest-table.js` | `util.js`, `table-state.js`, `map-nest.js` | `mapmaker.js`, `table.js` |
| `recap.js` | `util.js`, `table-state.js` | `modal.js`, `camp-log.js`, `qol.js`, `lore.js`, `chat.js`, `app.js`, `turn.js` |
| `scene-presets.js` | `util.js`, `table-state.js` | `qol.js`, `sound.js`, `table.js` |
| `table-amb.js` | `util.js`, `table-state.js` | `sound.js` |
| `table-click-combat.js` | `data-io.js`, `env.js`, `sys-ui.js`, `util.js`, `conds.js`, `table-state.js`, `token-side.js` | `qol.js`, `sound.js`, `turn.js`, `table.js` |
| `table-click-scene.js` | `util.js`, `table-state.js`, `table-enc.js`, `table-sky.js` | `table-vision.js` |
| `table-click-token.js` | `data-io.js`, `util.js`, `conds.js`, `combat.js`, `table-state.js`, `token-side.js`, `house-gen.js` | `camp-log.js`, `systems.js`, `shop.js`, `quick.js`, `tabs.js`, `app.js`, `foe-maker.js`, `party-money.js`, `chron.js` |
| `table-doors.js` | `table-state.js` | — |
| `table-float.js` | `table-state.js` | `table.js` |
| `table-fog.js` | `util.js`, `table-state.js` | — |
| `table-fx.js` | `table-state.js` | `qol.js` |
| `table-help.js` | `util.js`, `table-state.js` | — |
| `table-hold-ping.js` | `data-io.js`, `util.js`, `table-state.js` | — |
| `table-hud.js` | `data-io.js`, `sys-ui.js`, `util.js`, `tr-view.js`, `conds.js`, `combat.js`, `table-state.js`, `token-side.js`, `table-pop.js` | `conds.js`, `systems.js`, `quick.js`, `tabs.js`, `app.js`, `mini-sheet.js` |
| `table-menus.js` | `util.js`, `table-state.js`, `token-side.js`, `table-pop.js` | `systems.js`, `table-vision.js` |
| `table-party.js` | `util.js`, `table-state.js` | `modal.js`, `systems.js`, `shop.js` |
| `table-player.js` | `util.js`, `table-state.js` | `roll-fx.js` |
| `table-pub.js` | `table-state.js` | `item-light.js`, `systems.js`, `table-vision.js` |
| `table-ref.js` | `sys-ui.js`, `util.js`, `table-state.js` | `lore.js` |
| `table-snav.js` | `util.js`, `table-state.js`, `table-pop.js` | — |
| `table-users.js` | `data-io.js`, `util.js`, `table-state.js`, `table-pop.js` | `net.js`, `table.js` |
| `table-uvtt.js` | `util.js`, `table-state.js` | — |
| `ongoing.js` | `util.js`, `table-state.js`, `actor.js` | `gurps-core.js`, `conds.js`, `systems.js`, `chat.js`, `table.js` |
| `turn-act.js` | `sys-ui.js`, `table-state.js`, `actor.js` | `gurps-core.js`, `conds.js`, `table.js` |
| `turn.js` | `data-io.js`, `sys-ui.js`, `util.js`, `table-state.js`, `ongoing.js` | `gurps-core.js`, `conds.js`, `qol.js`, `systems.js`, `sound.js`, `chat.js`, `turn-act.js`, `table.js` |
| `wall-mats.js` | — | — |
| `table-props.js` | `table-state.js`, `props.js`, `wall-mats.js` | — |
| `table-draw.js` | `util.js`, `conds.js`, `combat.js`, `table-state.js`, `table-facing.js`, `token-side.js`, `table-doors.js`, `wall-mats.js`, `table-props.js` | `systems.js`, `turn-act.js`, `table-vision.js` |
| `table-zones.js` | `data-io.js`, `sys-ui.js`, `util.js`, `conds.js`, `table-state.js`, `table-facing.js`, `table-pop.js` | `gurps-man-pick.js`, `rtables.js`, `systems.js`, `quick.js`, `sound.js`, `chat.js` |
| `table-items.js` | `data-io.js`, `util.js`, `table-state.js`, `inv-move.js`, `table-pop.js` | `gurps-core.js`, `systems.js` |
| `mass-camp.js` | `util.js`, `table-state.js`, `party.js`, `mass-calc.js`, `mass-battle.js` | `modal.js`, `camp-log.js`, `lore.js` |
| `party-money.js` | `data-io.js`, `util.js`, `table-state.js`, `inv-move.js`, `party.js` | `camp-log.js`, `systems.js`, `shop.js` |
| `travel-supply.js` | `data-io.js`, `sys-ui.js`, `util.js`, `table-state.js`, `inv-move.js`, `party.js` | `rtables.js`, `chat.js`, `table.js` |
| `mass.js` | `util.js`, `mass-data.js`, `mass-cmd.js`, `mass-calc.js`, `mass-battle.js`, `mass-move.js`, `mass-view.js`, `mass-camp.js` | — |
| `light-fx.js` | — | — |
| `attack-blast.js` | `data-io.js`, `util.js`, `engine-gurps.js`, `conds.js`, `combat.js`, `table-state.js`, `attack-util.js` | `systems.js` |
| `attack-d20.js` | `util.js`, `conds.js`, `combat.js`, `table-state.js`, `attack-util.js`, `light-fx.js` | `turn-act.js` |
| `attack-gurps.js` | `util.js`, `engine-gurps.js`, `conds.js`, `combat.js`, `table-state.js`, `spell-dmg.js`, `table-facing.js`, `gurps-def.js`, `attack-util.js`, `light-fx.js` | `avpp-schools.js`, `systems.js`, `gurps-tech-auto.js`, `turn-act.js` |
| `attack-tbox.js` | `sys-ui.js`, `util.js`, `engine-gurps.js`, `combat.js`, `table-state.js`, `attack-util.js`, `light-fx.js` | `avpp-schools.js`, `systems.js`, `gurps-tech-auto.js`, `turn-act.js`, `table.js` |
| `attack.js` | `data-io.js`, `sys-ui.js`, `util.js`, `engine-gurps.js`, `conds.js`, `combat.js`, `table-state.js`, `attack-util.js`, `table-pop.js`, `attack-ammo.js`, `attack-hurt.js`, `attack-log.js`, `attack-target.js`, `attack-blast.js`, `attack-d20.js`, `attack-gurps.js`, `attack-tbox.js` | `avpp-schools.js`, `systems.js`, `turn-act.js`, `spell-fx.js` |
| `table-clock.js` | `util.js`, `cal-calc.js`, `table-state.js`, `ui-morph.js` | — |
| `table-cal.js` | `util.js`, `cal-calc.js`, `table-state.js`, `table-clock.js` | — |
| `bestiary.js` | `data-io.js`, `util.js`, `lore-secrets.js`, `table-state.js`, `bestiary-net.js`, `party-notes.js`, `ui-morph.js` | `save-dirs.js`, `rules.js`, `lore.js`, `table.js` |
| `book-frame.js` | `util.js`, `ui-morph.js` | `util.js`, `modal.js`, `quick.js`, `app.js` |
| `lib-win.js` | `util-base.js`, `util.js`, `ui-morph.js` | `save-dirs.js`, `lore.js` |
| `mini-sheet.js` | `util.js`, `table-state.js`, `ui-morph.js` | `gurps-core.js`, `quick.js`, `tabs.js`, `lore.js`, `home.js`, `app.js` |
| `net-screen.js` | `util.js`, `net-lore.js`, `ui-morph.js` | `gurps-core.js`, `prep.js`, `app.js` |
| `sheet-layout-editor.js` | `util.js`, `ui-select.js`, `ui-morph.js` | — |
| `spell-browse-d20.js` | `util.js`, `tr-view.js`, `ui-morph.js` | `modal.js`, `engine-dnd.js`, `engine-pf2.js` |
| `spell-browse.js` | `util.js`, `spell-cols.js`, `book-view.js`, `ui-morph.js` | `modal.js`, `gurps-core.js` |
| `lore-io.js` | `util.js`, `modal.js`, `lore-secrets.js`, `rich-edit.js` | — |
| `lore-pv.js` | `util.js` | `lore.js` |
| `prof-win.js` | `data-io.js`, `sys-ui.js`, `util.js`, `gurps-gear-kind.js`, `gurps-wv-sum.js`, `qol.js`, `ui-morph.js`, `book-frame.js` | `gurps-core.js`, `avpp-craft.js`, `app.js` |
| `spellbook.js` | `sys-ui.js`, `util.js`, `spell-cols.js`, `book-view.js`, `ui-select.js`, `book-frame.js` | `sys-ui.js`, `gurps-core.js`, `avpp-schools.js`, `spell-dmg.js`, `spell-cast.js` |
| `char-import.js` | `data-io.js`, `util-base.js`, `sys-ui.js`, `util.js`, `modal.js`, `engine-gurps.js`, `lazy.js` | `versions.js`, `home.js`, `app.js`, `import-warn.js` |
| `chron-graph.js` | `util.js`, `lazy.js`, `graph-core.js` | `app.js` |
| `chron-play.js` | `util.js`, `lazy.js` | — |
| `lore-events.js` | `util.js`, `modal.js`, `icons.js`, `lore-secrets.js`, `lore-hist.js`, `lore-names.js`, `lazy.js`, `lore-io.js`, `lore-pv.js` | `save-dirs.js`, `party-notes.js`, `app.js` |
| `lore-views.js` | `util.js`, `lore-secrets.js`, `rich-edit.js`, `net-lore.js` | `home.js` |
| `table-notes.js` | `util.js`, `table-state.js`, `lore-pv.js` | `lore.js` |
| `lore-screen.js` | `util-base.js`, `util.js`, `icons.js`, `lore-secrets.js`, `lore-hist.js`, `ui-morph.js`, `lore-graph.js`, `lore-events.js`, `lore-views.js` | — |
| `rules-compendium.js` | `data-io.js`, `util-base.js`, `sys-ui.js`, `util.js`, `books.js`, `tr-view.js`, `spell-cols.js`, `gurps-gear-kind.js`, `book-view.js`, `systems.js`, `shop.js` | `modal.js`, `gurps-core.js`, `tabs.js`, `cart.js`, `lore.js`, `app.js` |
| `table-vfx.js` | `util.js`, `table-state.js`, `wall-mats.js` | — |
| `table-hotbar.js` | `util.js`, `engine-fom2.js`, `table-state.js`, `hot-drag.js`, `table-vfx.js` | `util-dice.js`, `modal.js`, `systems.js`, `quick.js`, `chat.js`, `app.js` |
| `layout-tab.js` | `sys-ui.js`, `util.js`, `lazy.js`, `sheet-layout.js` | `sheet-gurps.js` |
| `sheet-gurps-traits.js` | `util.js`, `book-view.js`, `engine-gurps.js`, `sheet-layout.js` | `app.js` |
| `travel-rules.js` | — | — |
| `cal-edit.js` | `util.js`, `campaign.js` | `modal.js`, `lore.js` |
| `chron-events.js` | `util.js`, `lazy.js`, `campaign.js` | `save-dirs.js`, `app.js` |
| `fom2-grow.js` | `util.js`, `modal.js`, `engine-fom2.js`, `campaign.js` | — |
| `table-travel.js` | `util.js`, `table-state.js`, `campaign.js`, `travel-rules.js` | `systems.js`, `lore.js`, `travel-supply.js`, `table.js` |
| `table-side.js` | `data-io.js`, `util.js`, `table-state.js`, `party.js`, `party-notes.js`, `ui-morph.js`, `dir-list.js`, `table-pop.js`, `cal-edit.js` | `actions.js`, `gurps-core.js`, `gurps-light.js`, `qol.js`, `quick.js`, `rules.js`, `sound.js`, `tabs.js`, `lore.js`, `home.js`, `chat.js`, `app.js`, `table-ref.js` |
| `sheet-export.js` | `util.js`, `ui-flags.js`, `sheet-layout.js` | `save-dirs.js`, `app.js` |
| `export-tab.js` | `util.js`, `engine-gurps.js`, `lazy.js`, `sheet.js`, `sheet-export.js` | `util-themes.js`, `save-dirs.js` |
| `sheet-dnd.js` | `sys-ui.js`, `util.js`, `tr-view.js`, `icons.js`, `conds.js`, `engine-dnd.js`, `sheet-layout.js`, `campaign.js`, `sheet.js` | `gurps-core.js`, `dnd-extra.js`, `craft-dnd.js`, `item-use.js`, `item-give.js`, `soft-rules.js`, `rules.js`, `spell-browse-d20.js` |
| `sheet-pf2.js` | `sys-ui.js`, `util.js`, `tr-view.js`, `conds.js`, `engine-pf2.js`, `sheet-layout.js`, `campaign.js`, `sheet.js` | `modal.js`, `gurps-core.js`, `craft-pf2.js`, `item-use.js`, `item-give.js`, `soft-rules.js`, `rules.js`, `spell-browse-d20.js` |
| `table-multi.js` | `data-io.js`, `sys-ui.js`, `util.js`, `conds.js`, `table-state.js`, `table-store.js`, `token-side.js` | `systems.js` |
| `chron-clues.js` | `util.js`, `lore.js` | `app.js` |
| `tokens.js` | `data-io.js`, `util.js`, `lore.js`, `tokens-cut.js`, `tokens-minis.js` | `save-dirs.js`, `app.js` |
| `chron.js` | `data-io.js`, `util.js`, `ui-morph.js`, `lore.js`, `chron-views.js`, `chron-graph.js`, `chron-play.js`, `chron-events.js`, `chron-clues.js` | `modal.js`, `app.js` |
| `gm-rels.js` | `env.js`, `util.js`, `bestiary-net.js`, `ui-morph.js`, `lore.js`, `graph-core.js`, `gm-rels-draw.js`, `chron.js` | `lore-win.js`, `app.js` |
| `dice3d-geo.js` | — | — |
| `mapmaker-geom.js` | — | — |
| `dice3d-art.js` | `dice3d-geo.js` | — |
| `mapmaker-gen.js` | `mapmaker-geom.js` | — |
| `mapmaker-levels.js` | `mapmaker-gen.js` | — |
| `card-grid.js` | — | — |
| `checks.js` | — | — |
| `click-table.js` | — | — |
| `dice3d-2d.js` | `dice3d-geo.js`, `dice3d-art.js` | — |
| `dice3d-gl.js` | `dice3d-geo.js`, `dice3d-art.js` | — |
| `encounter-rules.js` | — | — |
| `grid-snap.js` | — | — |
| `import-warn.js` | — | — |
| `map-3d-height.js` | — | — |
| `terrain-table.js` | `util.js`, `table-state.js`, `map-nest.js`, `terrain.js`, `mapmaker-geom.js`, `map-3d-height.js` | — |
| `table-vision.js` | `util.js`, `table-state.js`, `gurps-light.js`, `table-facing.js`, `terrain.js`, `terrain-table.js` | `conds.js`, `item-light.js`, `systems.js` |
| `map-3d.js` | `util-base.js`, `util.js`, `terrain.js`, `mapmaker-geom.js`, `map-3d-height.js` | — |
| `mapmaker-data.js` | — | — |
| `mapmaker-furnish.js` | `mapmaker-gen.js`, `mapmaker-levels.js` | — |
| `mapmaker-outdoor.js` | `mapmaker-gen.js` | — |
| `mapmaker-scale.js` | `util.js` | — |
| `rgen-data.js` | — | — |
| `rgen-loot.js` | — | `gurps-core.js`, `systems.js`, `shop.js`, `rules.js`, `rgen.js` |
| `spell-fx.js` | — | `table.js` |
| `table-break.js` | — | — |
| `dice3d.js` | `util-dice.js`, `dice3d-geo.js`, `dice3d-art.js`, `dice3d-2d.js`, `dice3d-gl.js` | `roll-fx.js`, `qol.js` |
| `gmscreen.js` | `util.js`, `lore-secrets.js`, `rich-edit.js`, `table-state.js`, `bestiary-net.js`, `ui-morph.js`, `lazy.js`, `rtables.js`, `systems.js`, `sound.js`, `lore.js`, `win-float.js`, `chron-views.js`, `table-enc.js`, `card-grid.js`, `encounter-rules.js` | `lore-win.js`, `prep.js`, `app.js`, `gm-rels.js`, `table.js` |
| `map-3d-table.js` | `util.js`, `table-state.js`, `map-nest.js`, `terrain.js`, `mapmaker-geom.js`, `map-3d-height.js`, `map-3d.js` | `table.js` |
| `mapmaker-events.js` | `util.js`, `map-nest.js`, `mapmaker-levels.js`, `click-table.js`, `mapmaker-data.js` | `app.js` |
| `mapmaker-make.js` | `util.js`, `mapmaker-gen.js`, `mapmaker-levels.js`, `mapmaker-data.js`, `mapmaker-furnish.js`, `mapmaker-outdoor.js`, `mapmaker-scale.js` | `save-dirs.js`, `app.js`, `props.js`, `house-gen.js` |
| `mapmaker-stage.js` | `util.js`, `ui-select.js`, `map-nest.js`, `mapmaker-geom.js`, `mapmaker-data.js` | — |
| `mapmaker-svg.js` | `util.js`, `mapmaker-geom.js`, `mapmaker-gen.js`, `mapmaker-data.js`, `mapmaker-scale.js` | — |
| `rgen.js` | `util.js`, `ui-morph.js`, `lazy.js`, `lore.js`, `rgen-data.js`, `rgen-loot.js` | `conds.js`, `namegen.js`, `rtables.js`, `systems.js`, `shop.js`, `rules.js`, `table-store.js`, `chat.js`, `table.js` |
| `sheet-gurps-click.js` | `util.js`, `campaign.js`, `gurps-wear.js`, `pts-grant.js`, `click-table.js` | `util-base.js`, `modal.js`, `conds.js`, `camp-log.js`, `gurps-fright.js`, `improve.js`, `rules.js`, `app.js`, `gurps-tech-auto.js`, `spell-browse.js` |
| `table-click.js` | `table-click-combat.js`, `table-click-scene.js`, `table-click-token.js`, `click-table.js` | — |
| `table-input.js` | `data-io.js`, `sys-ui.js`, `util.js`, `ui-select.js`, `conds.js`, `combat.js`, `table-state.js`, `table-facing.js`, `terrain.js`, `grid-snap.js` | `util.js`, `systems.js`, `quick.js`, `net.js`, `turn-act.js`, `table-vision.js` |
| `table-panels.js` | `data-io.js`, `sys-ui.js`, `util.js`, `engine-fom2.js`, `conds.js`, `combat.js`, `table-state.js`, `inv-move.js`, `party.js`, `ui-morph.js`, `token-side.js`, `dir-list.js`, `house-gen.js`, `pts-grant.js`, `table-pop.js`, `table-enc.js`, `table-sky.js`, `actor.js`, `wall-mats.js`, `table-props.js`, `encounter-rules.js` | `gurps-core.js`, `camp-log.js`, `gurps-light.js`, `gurps-man-pick.js`, `item-use.js`, `rtables.js`, `systems.js`, `sound.js`, `lore.js`, `home.js`, `chat.js`, `scene-presets.js`, `table-float.js`, `turn.js`, `party-money.js`, `travel-supply.js`, `chron.js`, `table-vision.js` |
| `table-ruler.js` | `sys-ui.js`, `util.js`, `combat.js`, `table-state.js`, `grid-snap.js` | — |
| `texts.js` | `util.js`, `rich-edit.js`, `checks.js` | `gurps-core.js` |
| `mapmaker.js` | `util.js`, `map-nest.js`, `terrain.js`, `mapmaker-geom.js`, `mapmaker-gen.js`, `map-3d-height.js`, `map-3d.js`, `mapmaker-data.js`, `mapmaker-furnish.js`, `mapmaker-scale.js`, `mapmaker-events.js`, `mapmaker-make.js`, `mapmaker-stage.js`, `mapmaker-svg.js` | `save-dirs.js`, `lore.js`, `app.js`, `props.js`, `house-gen.js`, `table.js` |
| `sheet-gurps.js` | `sys-ui.js`, `util.js`, `book-view.js`, `gurps-limbs.js`, `item-kind.js`, `engine-gurps.js`, `ui-morph.js`, `sheet-layout.js`, `campaign.js`, `sheet.js`, `sheet-gurps-defense.js`, `sheet-gurps-rolls.js`, `sheet-gurps-magic.js`, `sheet-gurps-equip.js`, `gurps-view.js`, `sheet-gurps-skills.js`, `sheet-gurps-inv.js`, `sheet-gurps-traits.js`, `sheet-gurps-click.js` | `avpp-craft.js`, `conds.js`, `avpp-schools.js`, `chat.js`, `app.js`, `spell-fx.js` |
| `table-events.js` | `data-io.js`, `sys-ui.js`, `util.js`, `engine-fom2.js`, `conds.js`, `combat.js`, `table-state.js`, `table-enc.js`, `table-click.js` | `modal.js`, `commands.js`, `systems.js`, `sound.js`, `lore.js`, `turn-act.js`, `party-money.js`, `travel-supply.js`, `encounter-rules.js`, `table-vision.js` |
| `token-cfg.js` | `util.js`, `table-state.js` | — |
| `table.js` | `data-io.js`, `sys-ui.js`, `util.js`, `table-state.js`, `party.js`, `table-store.js`, `props.js`, `table-pop.js`, `table-enc.js`, `table-sky.js`, `terrain.js`, `table-amb.js`, `table-fog.js`, `table-fx.js`, `table-help.js`, `table-hold-ping.js`, `table-hud.js`, `table-menus.js`, `table-party.js`, `table-player.js`, `table-pub.js`, `table-snav.js`, `table-users.js`, `table-uvtt.js`, `wall-mats.js`, `table-props.js`, `table-draw.js`, `table-zones.js`, `table-items.js`, `attack.js`, `table-cal.js`, `mini-sheet.js`, `table-notes.js`, `table-vfx.js`, `table-hotbar.js`, `table-travel.js`, `table-side.js`, `table-multi.js`, `terrain-table.js`, `table-vision.js`, `table-break.js`, `table-input.js`, `table-panels.js`, `table-ruler.js`, `table-events.js`, `token-cfg.js` | `env.js`, `modal.js`, `qol.js`, `rtables.js`, `systems.js`, `lore.js`, `app.js`, `table-vision.js` |
<!-- deps:end -->

## Справочные данные GURPS (`app/systems/gurps4/lib`)

- `names.json` — русские названия: `t` черты, `s` навыки и техники, `p` заклинания, `e` предметы, `x` уточнения в скобках, `pre` приставки («Likes …»). Ключ — английское название или его основа без скобок и `/TL`.
- `desc.json` — краткие описания: черты по названию, навыки `s|`, техники `q|`, заклинания `p|`.
- `icons.json` — значки: `t|`, `s|`, `p|`.
- Имена в журнале боя на столе (названия атак и оружия) остаются английскими: они берутся из данных персонажа.
- В данных персонажа и в обмене с GCS и Foundry остается английское название. Перевод подставляется только при показе: `GURPS4.ruName(S, вид, запись)` и `GURPS4.nameHtml(...)` (русское, под ним английское, класс `.nm2`). Записи компендиума несут `name` (русское) и `alt` (английское); поиск идет по обоим.

## Русские названия D&D (`app/systems/dnd2024/lib/names.json`)

- Названия заклинаний, черт, предысторий и магических предметов — из каталогов dndvault.ru (перевод D&D 2024), источник указан в `lib/NAMES-SOURCE.md`. Тексты правил остаются из SRD 5.2.1.
- Файл собирает `node tools/dnd-ru-names.js` из `design/dndvault-names.json`: совпадение по id и английскому имени, имена волшебников, убранные в SRD, убираются и из русского; без пары запись остается английской. Скрипт печатает отчет: найдено, без перевода, с оговоркой.
- Показ: `DND.nm(S, вид, запись)` — «Русское (English)» или английское имя; `DND.ruOf` — только русское; `DND.nmItem(S, предмет)` — для предмета персонажа (магический — по флагу `magic` или редкости). Перевод дается, только если имя записи совпадает с библиотечным.
- Где: мастер создания (предыстории, заклинания, снаряжение, черты при повышении уровня), лист (заклинания, снаряжение, особенности), компендиум (`name` русское, `alt` английское, поиск по обоим).
- В данных персонажа, в проверках требований по имени и в выгрузке в Foundry остается английское имя.
- Описания PF2e: `node tools/pf2-desc-fix.js "<данные Foundry>/systems/pf2e" --foundry "<папка Foundry VTT>"` пересобирает полные английские desc из паков системы pf2e (разметка Foundry → текст: `tools/pf2-conv.js`, общий с `tools/pf2-actions-import.js`).
- Переводы описаний D&D и PF2e (`lib/tr/<файл>.ru.json`, показ — `tr-view.js`): `node tools/tr-merge.js [--src <папка out-*.json>]` собирает ответы переводчиков, единые термины — `tools/tr-glossary.json`; проверки: ё, число строк, кубы, латиница.

## Качество, единицы, панель персонажа (0.031g)

- `gurps-grade.js` — `GURPS4.Grade`: `bar(S)` рисует выбор качества и материала, `make(S, запись)` возвращает копию записи библиотеки с пересчитанными ценой, весом, уроном, точностью и полем `grade: { q, m }`; запись библиотеки не меняется. Таблицы сеттинга — `rules.grades` в данных сеттинга, обычной GURPS — в самом модуле (со ссылками на страницы). Поправка к умению за балансировку — поле предмета `wsk`, учитывается в `weapons()`.
- Луки и арбалеты GURPS (по умению Bow или Crossbow): СЛ оружия — поле предмета `bowST` (нет поля — СЛ стрелка; у прода — число из данных). `weapons()` считает по ней урон, переводит дальность «×15/×20» в ярды (отличное качество — +20%), не дает стрелять из лука сильнее стрелка (`skill: null`), у сильного арбалета удлиняет перезарядку; в строке оружия есть `bow: { kind, st, own, eq }` и `note`. Поле правится в листе в режиме правки (`data-gbst`). Basic Set, с. B270, B276–B277. Обмен с GCS (`gurps-gcs.js`: `bowOut`, `bowTP`): при выгрузке `bowST` пишется в `strength` оружия («12†», хвост после числа сохраняется) и в `third_party.vtt.bowST` предмета; при загрузке `bowST` берется только из `third_party.vtt` — табличная СЛ из библиотеки GCS остается минимальной СЛ, а не СЛ лука.
- Макеты листа: у систем есть «Прежний вид (до 0.036h)» (`<система>-tabs-prev`, `v: 2`) — прежний «Базовый: вкладки» из 0.036g; `v: 2` не дает разовому переносу (`tplMigrate` в `app.js`, подписи `prevTemplates`) заменить его новым макетом.
- Остальные встроенные макеты (экран и печать) доходят до сохраненных копий так (`tplMigrateBuiltin` в `app.js`, 12.12.2026): в `system.json` — `prevTemplates.byId[id макета]` (подписи `tplSig` прежних видов) и `tplRev`; копия у персонажа (`c.tpl.screen`, `c.tpl.print`), совпадающая с прежним видом, заменяется новым видом того же макета (тема, шрифт, id блоков сохраняются), измененная копия и «Мои» макеты не трогаются; сверка раз на `tplRev` (`c.tplRev`). При правке встроенного макета: подпись прежнего вида — в `byId`, `tplRev` + 1. Блоки GURPS получают свой элемент макета (`render: it => B[id](it)`): `hideEmpty` у заклинаний и техник, `rows` — строк в бланке; прочие старые параметры (`limit`, `zones`, `cost`…) блоки не читают. Части тела куклы — `DOLL_ZONES` (`sheet-gurps.js`, экспорт).
- `gurps-units.js` — `GURPS4.unitsOf(S, d)`, `wf` (вес), `lf` (расстояние), `rangeF` (дальность и досягаемость). Расчеты внутри остаются в фунтах и ярдах; единицы меняют только показ и ввод. Выбор хранится в `data.wunit`, `data.lunit`.
- История переходов — в `app.js` (`NAV`, `navPush`, `navStep`, `navUp`); записывается в `go()` и при смене вкладки.
- `side-panel.js` — панель справа от листа: режимы `char` (персонаж), `look` (оформление), `info` (описание записи по щелчку на элементе с `data-tip`).
- Готовые схемы (`PRESET_THEMES`) и фоны (`BACKDROPS`) — в `util-themes.js`; фон персонажа — `c.bg` (`g:<id>` или картинка), затемнение — `c.bgDim`; применяется `setBg()` только на вкладке листа.
- HTML-файл листа (`sheet-export.js`): встроенный скрипт без зависимостей — вкладки, счетчики `.ex-step` (хранение в `localStorage` браузера по id персонажа), броски по элементам `.roll`, карточка описаний.

## Попап описания, шрифты, создание персонажа (0.031j)

- Попап описания — `makeInfo` в `ui-common.js`, в реестре `G$.InfoPop` (`showFor(элемент, x, y)`, `show(html, x, y)`, `close`). Правый щелчок на документе ищет строку (кнопка-карточка, пункт списка, строка таблицы), затем запись компендиума `Rules.elements(state.sys)`: сначала по значениям data-атрибутов строки (id записи библиотеки), потом по названию (русское, английское, без уточнения в скобках). Нет записи — показывается `data-tip`. Список записей кэшируется на 30 секунд.
- Шрифты: по умолчанию Roboto (`UI_FONT_DEF` в `util-themes.js`, файлы в `app/assets/fonts`). `fontChoices()` — встроенные и обычные шрифты плюс установленные в системе (`api.fonts()` → `app:fonts` в `main.js`: на Windows — `InstalledFontCollection` через PowerShell, на Linux — `fc-list`). Свой шрифт блока шаблона — `it.p.font`; `sheet-layout.js` ставит его блоку и переменным шрифтов внутри блока.
- Персонаж в создании несет `c.wiz`: `charView` не открывает лист, пока `E.validate` дает нарушения, и переводит в мастер на шаг с первым нарушением; без нарушений признак снимается.
- Дата кампании: `kv cal:<id кампании>` (и `cal:<название>` для персонажей, привязанных только по названию). У персонажа кампании общий календарь включен, пока `calShared !== false`. `Campaign.calendarOf(sys)` и `Campaign.dateText(K, t)` — календарь системы и дата текстом без привязки к персонажу.

## Карты (`mapmaker.js`, 0.031k)

- Хранение: kv `maps` частями (`Parts`): оглавление и по файлу на карту. Карта: `{ id, name, kind (world|region|battle|dungeon), w, h (px), cell, grid, bg, dstyle, layers[], active }`.
- Слой: `{ id, name, role, visible, locked, opacity, items[], cells[], mat{}, elev{} }`. `role` (terrain, lines, icons, labels, dungeon) — инструмент сам переходит на слой своего назначения.
- Клетки по полуклетке (`step = cell/2`): `cells` — подземелье, `mat` — материал пола, `elev` — уровень высоты. Контуры собирает `loops()` (обход границы, слияние отрезков на прямой); стены для стола — `wallSegs()` (без отрезков под дверями).
- Предметы: `area` (pts, kind, smooth, elev), `line` (pts, kind, w), `sprite` (s, x, y, size, rot), `door` (x, y, v), `label` (text, kind, size, rot).
- Отрисовка — одна функция `svgOf(map, opt)` для редактора, миниатюр и выгрузки. Порядок в слое: пол подземелья → материалы → высоты → сетка и стены → предметы. `opt.inkscape` — слои Inkscape.
- «На стол»: картинка WebP в масштабе клетки стола (70 px, не больше 8000 px по стороне; с 11.12.2026 — WebP вместо PNG: большая карта с текстурами в PNG весила десятки мегабайт), стены и двери отрезками, новая сцена в kv `table`. Выгрузка «PNG» — по-прежнему PNG (`toPng(масштаб, без сетки, тип)`).
- Карта из скрипта: `tools/ratchet-map.js` собирает карту Кабестана (`design/maps/kabestan/`), `tools/map-install.js` кладет карту .json в хранилище приложения (приложение закрыто), `tools/map-png.js` — PNG карты из .json через приложение на 8765.
- Свойства предметов (с 0.033a):
  - у `area` — `fill`, `stroke`, `sw` (толщина обводки), `op` (прозрачность), `pat` (узор: пусто — по виду, `none`, id встроенного или своего), `rough` (изрезанность 0–3) и `seed`;
  - у `line` — `color`, `w`, `op`, `rough`, `closed`;
  - у `sprite` — `color`, `fill`, `op`, `flip`.

  Изрезанность считается при отрисовке (`ptsOf` → `roughen`, повторяемый ряд по `seed`). Сами точки предмета остаются простыми, их правят мышью.
- Фигуры (`SHAPES`, `shapePts`): прямоугольник, эллипс, многоугольник, звезда, клякса. Каждая становится точками области или замкнутой линии. Комнаты, пол и высоты кладутся прямоугольником или овалом; кисть бывает круглой или квадратной (`cellsIn`).
- Цвет до нанесения хранится в `opt.col['вид:id']` (`colKey`, `colDef`) и попадает в новый предмет (`drawCol`).
- Оттенок материала записан в значении клетки: `материал|#цвет`. Свои цвета подземелья лежат в `map.dcol` поверх стиля (`dst`). Фактура бумаги — `map.tex` (0–1).
- Узоры полупрозрачные (темные и светлые штрихи), поэтому ложатся на любой цвет.
- Свои шаблоны хранятся в `store.lib`, в оглавлении kv `maps`, и общие для всех карт: `spr` — значки, `pat` — узоры. Запись: `{ name, cat, vb, body, fill }`.
  - Инструмент «Шаблон» (K) или кнопка «Сохранить шаблоном» снимает предметы в рамке в SVG.
  - Значок — `<symbol id="mm-s-u_…" viewBox=vb>`, узор — `<pattern id="mm-p-u_…">`.
  - Свои узоры есть в списке материалов пола и в выборе узора области.
- Сетка не ловит мышь (`pointer-events="none"`): иначе щелчок по линии сетки не выбирал предмет под ней.

## Картограф: генератор, масштаб, печать

- `mapmaker-gen.js` — расчеты без DOM: `genDungeon` (комнаты с промежутком, остов связей и лишние связи, коридоры углом или извилистые, тупики, неровные стены, двери на ровных проходах шириной в коридор), `genCave` (клеточный автомат по клеткам, сглаживание по полуклеткам, соединение полостей), `chambers` (залы — точки дальше всего от стен), `riverPath` (обход по своему уровню до места, где ниже, до края или низины), гексы (`hexAt`, `hexXY`, `hexLine`, `hexSteps`), `wobble` (линия «от руки»), `rnd` (зерно). Клетки — в полуклетках, как `L.cells`.
- `mapmaker-scale.js` — линейка масштаба (`scaleBarSVG`), роза ветров трех видов (`compassSVG`), раскладка печати по листам (`printPlan`) и разметка листов (`printHTML`).
- Генерация (`generate` в `mapmaker.js`) пишет обычные клетки, двери и номера на слой подземелья (на боевой карте создает его), обстановку — `furnish` с группой `fg…`. Перед генерацией — один `snapshot()`, «Еще раз» возвращает карту к этому снимку (`genLast.base`) и создает заново с новым зерном. Любая правка сбрасывает `genLast`.
- Номер комнаты — предмет `room` `{ x, y, note, book?, page?, size? }`; номер — порядок предметов на карте (`roomNums`). Видны при `map.nums`. Метки лора и номера — `GM_ONLY`: `svgOf` пропускает их при `noGrid` (на стол) и `players` (печать для игроков).
- Вид подземелья — `map.dlook` или свой у слоя `L.dlook`: `hatch` (lines, cross, old, none), `shadow` (hard, soft, none), `rough` 0–3, `round`. Контур пола — `outlineD`; клетки и стены для стола не меняются.
- Масштаб карты: `map.unit`, `map.unitName` (на боевой карте и в подземелье по умолчанию 1,5 м, на карте мира и региона не задано); темп пути по гексам — `map.pace`, вводит пользователь. Предметы `scale` `{ x, y, cells }` и `compass` `{ x, y, size, style, rot }`.
- Печать: листы во `#print`, `@page` без полей, картинка карты — одна ссылка `blob:` на SVG; дальше общий путь `api.printPdf` / `api.printPaper`. Первый лист — сборка (проверочный квадрат в клетку, отрезок 10 см, схема листов), в конце — ключ комнат для ведущего.
- Рамка выбора и шаблоны берут рамку предмета через `boxOf` (с учетом `transform` самого элемента).
.

## Части больших модулей

Большой модуль делится на части одним из трех способов; у каждого свой инструмент в `tools/`:

- **Методы объекта движка** (`split-engine.py`, `split-attach.py`). Часть импортирует движок и дописывает ему методы. Так разобран GURPS: `engine-gurps.js` (расчеты; 2,9 тыс. строк на 08.12.2026, 1,7 тыс. на 17.12.2026) + `gurps-gcs.js` (обмен с GCS: импорт и выгрузка .gcs, исходная запись хранится в поле `gcs` записи), `gurps-edit.js` (окно записи с модификаторами и ценой, общая библиотека модификаторов, меню правой кнопкой, переименование в списке; для листа, «Создания» и справочника), `gurps-templates.js` (шаблоны персонажа, расовые и профессиональные: свой список шаблонов, взять и снять, создать из персонажа, загрузить из .json или .gct GCS; шаг «Шаблоны» в «Создании»), `gurps-gmx.js` (обмен с gmentor в его XML: импорт через `fromGCS`, выгрузка из исходного XML записи `gcs._gmx`), `gurps-rules.js` (требования, шаблоны расы и класса, проверка персонажа), `gurps-book.js` (компендиум), `gurps-combat.js` (атаки, защиты, травма). `systems.js` импортирует все части, поэтому реестр систем отдает полный движок.
- **Фабрика с доступом к переменным** (`split-inner.js`). Диапазон строк изнутри большой функции уходит в `make<Имя>(X)`; X — объект с геттерами (и сеттерами) на переменные исходного модуля. Обращения переписывает разбор областей видимости, а не поиск по тексту. Так разобраны хроника (`chron.js` + `chron-views.js`, `chron-events.js`, `chron-graph.js`), лор (`lore.js` + `lore-views.js`, `lore-events.js`), компендиум (`rules.js` + `rules-compendium.js`), редактор шаблона (`sheet-layout.js` + `sheet-layout-editor.js`).
- **Длина модуля** (17.12.2026): не больше 1000 строк. `tools/mod-size.js` в `npm run lint`: новый длинный модуль не пускается, прежние длинные (`tools/mod-size.json`) не растут; после резки — `node tools/mod-size.js --write`.
- **Цепочка веток обработчика** (`split-branches.js`). Длинный обработчик вида «if (b.dataset.x) { …; return }» подряд режется на части `<имя>_1…N` рядом с ним; на месте части — вызов `{ const r = часть(…); if (r !== NEXT) return r; }`. Переносятся ветки, которые всегда кончаются return (тело с await — async-стрелкой, сразу вызванной: часть до первого await идет без задержки, preventDefault и stopPropagation срабатывают как раньше) и операторы без await; объявления и операторы с await остаются на месте. Местные переменные часть получает аргументами. Дальше части выносятся `split-inner.js` (или `split-inner-cjs.js`). Так разрезаны обработчик нажатий стола (`table-events.js` → `table-click.js`), листа GURPS (`sheet-gurps.js` → `sheet-gurps-click.js`) и разбор сообщений игрока на сервере ведущего (`net-main.js` → `net-msg.js`).
- **Хвост модуля** (`split-tail.js`). Строки вне замыкания (`Объект.метод = …`, константы) уходят в часть, которая импортирует объект из исходного модуля. Так разобран движок GURPS (17.12.2026): `gurps-core.js` (расчеты, бывший `engine-gurps.js`), `gurps-sys.js`, `gurps-items.js`; `engine-gurps.js` — фасад: импортирует ядро и обе части и отдает полный `GURPS4`, поэтому все прежние `import { GURPS4 } from './engine-gurps.js'` получают объект со всеми методами. Части импортируют только `gurps-core.js` (иначе цикл).
- Картограф (17.12.2026, `split-inner.js`): `mapmaker.js` (состояние, список и правка карт, панель, выгрузка, на стол) + `mapmaker-svg.js` (отрисовка SVG), `mapmaker-stage.js` (холст: указатель, кисть, клавиши, вставка, двери), `mapmaker-make.js` (генераторы подземелья и местности, обстановка, номера комнат, реки и маршруты, печать), `mapmaker-events.js` (нажатия и поля панели), `mapmaker-geom.js` (геометрия без состояния). Лист GURPS: `sheet-gurps-traits.js` (реакции, модификаторы, блоки черт), `sheet-gurps-rolls.js` (окно травмы, броски защиты, урона и техник, кнопки справа).
- **Фасад** (`split-util.py`). `util.js` только импортирует и отдает имена; сами функции лежат в `util-base.js` (основа), `util-dice.js` (кубы и корзина), `util-themes.js` (темы и шрифты), `util-inv.js` (инвентарь), `util-ammo.js` (боезапас). Остальные модули по-прежнему импортируют из `util.js`.

## Подгрузка модулей и правка руками (аудит 7, 20.12.2026)

Просьба автора: «все разбито на микромодули, которые при необходимости подгружаются», «не мешало отдельным данным сохраняться», «миганий не будет», «бесконечных обновлений и прогрузов всего подряд», «удобно и аккуратно в эти отдельные модули руками лезть», «названия проверить, чтобы путаниц не было», «старых артефактов тоже». План и замеры — `notes/audit-7-architecture-2026-12-19.md`.

**Что грузится при запуске.** Ядро (`reg.js`, `util-*`, движки, `data-io.js`, `sys-ui.js`), оболочка `app.js`, главная `home.js`, меню, данные лора `lore.js`, чат, звук `sound.js`, случайные таблицы `rtables.js` и прием сообщений сети `net.js` (сеть слышна на любом экране). Список — `index.html`, его пишет `tools/modules.js`: модуль запуска — тот, до которого доходит `import` от модулей запуска; все, что импортирует только ленивый модуль, — тоже ленивое.

Замер (`node tools/tests/boot1.js`, файлы `notes/modules/boot-*.json`):

| | Модулей JS при запуске | Объем | До главной | До главной, медленный процессор (×4) |
| --- | --- | --- | --- | --- |
| До аудита 7 | 266 | 5,2 МБ | 343 мс | 1361 мс |
| После (`boot-after-a7*.json`) | 142 | 2,7 МБ | 273 мс | 1157 мс |

Движки систем (`engine-*.js`, `gurps-core.js` и части движка GURPS, около 420 КБ) остаются при запуске: реестр систем `Sys.ENG` нужен синхронно — выбор системы на главной и в «Знакомстве» показывает, у каких систем есть расчеты, около 30 мест берут систему через `api.sysGet` и сразу зовут ее движок, полоски токенов и проверки стола тоже. Ленивыми сделаны экранные части систем: листы, мастера, окна правки, обмен с GCS и GMentor (таблица ниже). Движок D&D и PF2e можно сделать ленивым позже, если все `api.sysGet` перевести на `Sys.get`.

**Ленивые модули** — записи `LAZY` в `app/lazy.js`. Что когда грузится:

| Запись | Файл (и что грузится вместе с ним) | Когда |
| --- | --- | --- |
| `table` | `table.js` + ход, путешествие, эффекты заклинаний, справочник, заготовки сцены, бросок по цели, вложенные карты, 3D-вид, хроника (часы на панели) | первое открытие стола или окна игроков |
| `chron` | `chron.js` и части (виды, события, улики, сцены игры, граф) | «Хроника», вкладка листа «Хроника», стол |
| `gmscreen` | `gmscreen.js`, сетка карточек | кнопка в шапке или Ctrl+G (поле `key`) |
| `rgen` | `rgen.js` + `rgen-data.js`, `rgen-loot.js` (генераторы ведущего: эффект, добыча, враг, НИП, имя) | «Генераторы» в окне «Таблицы», карточка «Генераторы» экрана ведущего |
| `netScreen` | `net-screen.js` | экран «Сетевая игра», окно партии на столе |
| `loreScreen` | `lore-screen.js` | экран «Лор» |
| `sheetGurps`, `sheetDnd`, `sheetPf2` | листы систем (лист FoM2 `sheet.js` — общий каркас, при запуске) | первый лист персонажа этой системы |
| `wizGurps`, `wizDnd`, `wizPf2`, `wizFom2` | мастера «Создания» | первый мастер системы |
| `gurpsEdit` | окна правки записей GURPS | лист GURPS, мастер, компендиум |
| `compendium` | `rules-compendium.js` | Ctrl+Q, лупа, «+» листа |
| `gcs` | обмен с GCS и GMentor, распознавание АвПП, `import-warn.js` | импорт, «Экспорт», шаблоны GCS, мастерская GURPS |
| `charImport` | `char-import.js` — импорт персонажей из файлов, пакетный импорт | «Импорт», «Загрузить несколько», перетаскивание файла |
| `exportSheet` | `export-tab.js`, `sheet-export.js` | вкладка «Экспорт», «Макет» → «Оформление», печать в PDF |
| `layoutTab`, `layoutEditor` | «Макет» и «Пустой бланк», визуальный редактор шаблона | первое открытие |
| `gurpsWorkshop`, `tokens`, `texts`, `fom2Grow` | мастерские GURPS и токенов, «Тексты», рост FoM2 | первое открытие |
| `maps`, `mass`, `cheat`, `bestiary`, `books`, `foes`, `gmrels`, `recap`, `backups`, `spellPick`, `spellPick5`, `dice3d`, `foundry`, `pathbuilder` | Картограф, массовый бой, шпаргалка, бестиарий, книги профессий и заклинаний, конструктор врагов, доска связей, итоги сессии, автокопии, подбор заклинаний, 3D-кубы, выгрузка в Foundry, Pathbuilder | первый вызов |

Поля записи: `f` — файл; `with` — файлы, которые грузятся вместе с ним; `g` — имена `G$` с заглушкой (вызов метода загружает модуль; `quiet` — методы, которые без загрузки ничего не делают, например `flush`); `n` — имена, которые модуль объявляет сам, без заглушки (до загрузки `G$.Table === undefined`, и проверки `G$.Table && …` значат «стол не открыт»); `on` — кнопки, которые обрабатывает сам модуль (первый щелчок загружает и повторяется); `key` — то же для клавиши с Ctrl; `qol` — действия `Qol.act`; `wiz`, `sheet`, `ui` — части `SysUi` (мастер, лист, окна правки).

**Как вызывать из кода.** `const { X } = await need('имя')` — один раз, дальше из памяти. Экран — `needIn(корень, 'имя', m => m.X.open(корень))`: если загрузка сорвалась, на месте экрана сообщение и «Повторить», а не пустой экран. `later('имя', 'X')` — объект, чьи методы загружают модуль. Модуль, которому нужны внутренние функции хозяина (`layout-tab.js`, `char-import.js`, `net-screen.js`, компендиум), — фабрика `make…(X)`: хозяин собирает его через `lazyMake('имя', m => m.make…({ …свои функции… }))` и получает обертки методов; изменяемые переменные хозяина фабрика читает и пишет через объект с геттерами и сеттерами (`I` в `net.js`). Набор X перечислен одной строкой в месте вызова: чтобы понять, что модуль берет у хозяина, хватает этой строки.

**Сохранение, мигание, лишние загрузки.** Данные (персонажи, лор и хроника, кампании, настройки) пишут модули запуска (`data-io.js`, `lore.js`), поэтому ленивость экранов на сохранение не влияет. `flushAll` в `app.js` (уход из окна, закрытие) зовет `flush` только у загруженных модулей; у заглушек `flush` в `quiet` ничего не загружает. Каждый файл запрашивается один раз (обещание в `lazy.js` хранится; сбой — следующий вызов пробует снова), фоновой предзагрузки нет. Экран после загрузки рисуется в тот же корень сверкой `Morph`. Проверки: `el-persist` (сохранность стола), `flk1` (мигание), `lz1` (ленивые не грузятся при запуске, каждая функция подгружает свое).

**Как править модуль руками.**

1. Найти файл: таблица выше (ленивые), «Модули интерфейса» и таблица зависимостей ниже (все). Имя файла — по экрану или функции: `table-*` — стол, `sheet-*` — листы, `gurps-*` — GURPS и АвПП, `lore-*` и `chron-*` — лор и хроника, `net*` — сеть, `wizard-*` — мастера, `mapmaker-*` — Картограф. В начале каждого файла — комментарий: что в нем и откуда он вызывается.
2. Модуль запуска можно импортировать из любого модуля. Ленивый — только через `need`, `needIn`, `later` или `lazyMake`: обычный `import` ленивого модуля из модуля запуска не пускает `npm run deps`.
3. Новый ленивый модуль: файл, запись в `LAZY` с комментарием (что и когда), вызов через `need`. Потом `node tools/modules.js`, `npm run deps`, `node tools/tests/lz1.js`. Проверка, которая зовет методы ленивого модуля напрямую, сначала загружает его: `await VTT.Lazy.need('имя')`.
4. Сторожа в `npm run lint` и `npm run deps`: модуль не длиннее 1000 строк и не больше 80 КБ (прежние крупные — `tools/mod-size.json`, `tools/mod-kb.json`, расти не могут); `import()` только в `lazy.js` и `map-3d.js`; ядро (`util-*`, `engine-*`, `gurps-core.js`) не берет через `G$` новых имен верхних слоев (`tools/deps-back.json`), для обратной связи — шина `bus` (например, событие `roll` после броска слушают `spell-fx.js` и `spell-cast.js`).

**Названия (20.12.2026).** `gurps.js` → `gurps-workshop.js` (мастерская GURPS путалась с движком `engine-gurps.js`, а запись `gurpsShop` — с лавкой `shop.js`). Похожие пары, которые различаются так: `quick.js` — оболочка бокового быстрого листа (окно, Ctrl+B), `quick-side.js` — его блоки, `quick-more.js` — окно персонажа на столе; `keys.js` — общие сочетания (Ctrl+F, Ctrl+S, Ctrl+N), `hotkeys.js` — клавиши персонажа (I, K, J, Y, P); `sheet.js` — лист FoM2 и общий каркас листов, `sheet-<система>.js` — листы систем; `party.js` — партия кампании, `party-notes.js` — записки партии, `party-money.js` — казна партии.

**Старые артефакты (20.12.2026).** Убраны 17 рабочих копий агентов в `.claude/worktrees` от 26–27.11.2026 (1,6 ГБ; все ветки уже в `main`, незаписанных правок не было; ссылки `node_modules` в них были связками на общую папку, сама папка цела). Модулей, до которых не доходит ни один `import`, `index.html` или `LAZY`, нет; неподключенных файлов стилей нет.

## Устройство `app.js` и его частей

- `app.js` — переходы между экранами (`go`, `render`), экран персонажа (`charView`), сохранение и отмена, шаблоны листа; «Макет» и конструктор бланков — `layout-tab.js`.
- Экраны и общие части лежат отдельно: `home.js` (главная), `settings.js` (настройки), `export-tab.js` (вкладка «Экспорт»), `sheet-export.js` (PDF и HTML), `layout-tab.js` («Макет» и «Пустой бланк»), `char-import.js` (импорт персонажей из файлов), `ui-common.js` (общие обработчики). Ленивые из них — см. «Подгрузка модулей и правка руками».
- `ui-common.js` экспортирует `initUi({ UI, go, render, state, uiFlip, uiSave })`: приложение один раз передает ему свои имена. Внутри — высота верхней строки, значки у действий, ярлыки в шапке листа, всплывающие описания, меню вкладок листа, сворачивание блоков, ввод числа в счетчик.
- Мастера создания всех четырех систем отделены от движков: `wizard-fom2.js`, `wizard-gurps.js`, `wizard-dnd.js`, `wizard-pf2.js`. Движок отвечает за правила и расчеты, мастер — за экран шагов.
- Класс и раса АвПП при импорте GURPS (0.042b, `import-avpp.js`): сначала метки «Класс: X» и «Раса: X» на записях (gmentor: категории; GCS: теги), затем контейнер расы и поле `<race>` профиля, затем совпадение названий черт, навыков и заклинаний. Метка сильнее названий. Шаблон и `avppApply` ставят метки, выгрузка в gmentor их сохраняет. Проверка `hk1`.
- Стабильные id расы и класса (0.042b, `hk2`): выгрузка пишет `d.origin.race` и `d.origin.cls` в профиль gmentor (`vtt_race`, `vtt_class`) и в GCS (`third_party.vtt.origin`); импорт кладет их в `d.avppIds`, `detect` сверяет их первыми (id → метки → названия), `apply` потом удаляет `avppIds`. Работает, даже если все записи шаблона удалены.
- Импорт из Pathbuilder 2e (`pf2-pathbuilder.js`, `PF2PB`): `home.js` узнает JSON с `build.class` и `build.ancestry` и строит персонажа PF2e той же формы, что новый. Народ, наследие, предыстория, класс, черты, заклинания и снаряжение сверяются с данными по английскому имени; повышения характеристик и навыков раскладываются по выборам движка (`boosts`, `skills`, `inc`, `choices`), итоговые ранги считает движок, расхождения с файлом и ненайденное пишутся в заметку `data.notes` и раздел «Импорт из Pathbuilder», ненайденное — еще и в сообщение. Предмет не из данных остается названием без свойств.
- Реестр имен: модуль объявляет свои имена одной записью `reg({ имя: () => имя, … }, { имя: v => (имя = v) })` из `reg.js` (раньше — одиннадцать строк на имя; запись сократила код на 1,5 тыс. строк). `npm run deps` понимает обе записи.

## Вид интерфейса (`G$.UI`, `app.js`)

- `UI = { dense, hideTabs, sheetTabs, fold, cid }` — плотность, отключенные вкладки персонажа, скрытые вкладки листа и свернутые блоки по id персонажа. Хранится в kv `ui-view`; файл персонажа не затрагивается.
- `Tpl.render` рисует строку вкладок листа с меню «⋯» и ставит блокам класс `folded`; при `opt.all` (печать, экспорт) сворачивание отключено.
- Обработчики общие, на `document` в `app.js`: `change` по `[data-ptabh]`, щелчок по заголовку блока.
- Шапка листа — `Quick.head(S, c)` (`quick.js`): та же разметка и те же data-атрибуты, что у быстрого листа, нажатия разбирает `Quick.headClick`. Вставляется в `charView` перед листом.
- Панель разделов справа (`.srail`) рисует `Tpl.render`; значок раздела — `tabIcon(название)`.
- Всплывающее описание — общий обработчик `data-tip` в `app.js`.
- Быстрый переход Ctrl+K — `jump.js`: окно `#jump`, ищет экраны, персонажей (`api.charList`) и страницы лора (`G$.Lore.books()` дает только id и названия книг, страницы берутся через `G$.Lore.book(id)`), переход через `G$.go`. Клавиши ловятся в фазе захвата, чтобы Ctrl+K не доходил до редактора карт.
- Esc — общий разбор плавающих окон (`escLayer(элемент, закрыть, { stop, low })` в `util-base.js`, 12.12.2026): Esc получает одно окно — открытое или тронутое (щелчок, фокус) последним; отказ (`false`) — дальше по стопке; пока открыто обычное окно (`.mdl`, `.modal`, `#jump`, `#findBar`), плавающие Esc не получают. Слушатель — первый на `document` в фазе всплытия: обработчик внутри окна (очистить поиск, закрыть меню) успевает раньше. Через него: шпаргалка, книги (`book-frame.js`), экран ведущего, быстрый лист и окна персонажа, боковая панель, мини-лист, настройки токена, календарь, справочник, запись лора, окно модификаторов `#bsk`, боковая панель компендиума, сообщение об ошибке (последним). Меню и малые окна ввода по-прежнему ловят Esc сами. Проверка — `esc1`.
- Esc закрывает быстрый лист (`quick.js`) и окно модификаторов (`#bsk`, `util-dice.js`), только если поверх нет `#mdl`: проверка в фазе захвата, до того как окно закроется своим обработчиком.
- Превью ссылки лора: `lore-events.js`, наведение на `a[data-lk]` вне правки показывает `#lkPv` (заголовок, обложка, начало текста; для несуществующей страницы — подсказка «щелкни, чтобы создать»).
- `topAct()` на ширине до 1180 px ставит кнопкам шапки подсказку из их текста: там видны только значки.

## Идеи с других платформ (0.033a)

- Лор: `mentions(b, p)` и `linkMentions(x, p)` в `lore.js` — упоминание названия простым текстом (Unicode-границы слова, вне `<a>` и `[[ ]]`); замена идет по текстовым узлам DOM, разметка не трогается.
- Стол, история сцены: `histNote` / `histGo` в `table.js`. Снимок — JSON сцены без `explored` и `_ping`, берется в таймере `save()` (правки до сохранения сливаются в один шаг), до 100 шагов. Исходное состояние запоминается в `draw()` при смене сцены. Ctrl+Z / Ctrl+Y — в `table-input.js`.
- Стол: `TS.altHi` (зажатый Alt) рисует обводку и имена всех токенов в `table-draw.js`. Хиты токена — общая `hpTok(t, n)` в `table-panels.js` (ее берут команда `/hp` и бросок итога на токен). Итог в `#dTotal` перетаскивается с типом `text/vtt-dmg`; цели — холст (`tokenAt`) и строки трекера `[data-tcrow]`.
- Журнал бросков: у записи `d` — кости и строка разбивки из `#dDetail`.
- Карты: `areaBool(a, b, 'add'|'cut')` — растеризация на холсте ~400 px, марширующие квадраты (заполненное справа по ходу), склейка в кольца, упрощение Рамера — Дугласа — Пекера. Результат: `pts` — самый большой контур, `rings` — остальные (дыры и куски), отрисовка `areaD` с `fill-rule="evenodd"`. `transform` и `moveItem` двигают и `rings`.
- Карты: предмет `pin` — `{ book, page, title, x, y, size?, color? }`, название и текст берутся из лора при отрисовке (`loreOf`). Обстановка комнаты — `ROOM_THEMES` и `furnish()`, у значков метка группы `furn`, `refurnish()` заменяет последнюю группу.
- Создание: «Только доступные» — `wst.ok` в мастерах GURPS (через `spellPre`) и PF2e (через `preChk`).

## Высота на столе, ауры, чужой ход (0.033a, по мотивам Wall Height, Token Auras, Not Your Turn)

- Данные: стена и рисунок-препятствие — `b` (низ) и `t` (верх) в единицах сцены, нет поля — без предела; токен — `elev` (над полом), `h` (рост, нет — клетка × размер), `auras: [{ r, color, op, sq, who }]`; свет — `elev`; сцена — `vault` (перелезать, по умолчанию да), `moveRule`: '' / `warn` / `turn` / `none`.
- `table-vision.js`: `blockers(z)` — стены и препятствия, у которых z между низом и верхом (z == null — все); `los(x, y, z)`; глаза `eyes(t)` = над полом + рост. Свет токена и обзор — от глаз, свет сцены — от своей высоты. `moveBlockers(t)` — то, что перекрывает токен от ног до макушки, кроме стен не выше половины роста над ногами при `vault`.
- Выбор стены: `TS.selWall` (щелчок по стене в режиме выбора, если там нет токена и рисунка), панель — поля `data-th` (общие для высот стены, света, препятствия и токена), `data-tw` (дверь, открыта), `data-twdel`. Высота новых стен — `TS.wallDef` из строки инструмента (`data-twdef`).
- Отрисовка: `drawAuras()` до токенов; значок высоты в `drawToken`; подписи «низ–верх» у стен в режиме стен.
- Карты: у вида линии `tall` (м) — на стол уходит стена с `b: 0, t: tall` (забор, живая изгородь).
- Рабочий вход стола для других модулей — `Table.now()`: `sc` (сцена), `store`, `chars`, `ts` (общее состояние), `view`. Отладка: `Table._dbg()` отдает еще `blockers`, `moveBlockers`, `eyes`, `seen(x, y)` и прочее — только для проверок (`tools/tests/hw1.js` и др.), рабочие модули его не зовут (11.12.2026).

## Рельеф сцены (`terrain.js`, `terrain-table.js`, 14.12.2026)

- Включается у каждой сцены отдельно (по умолчанию сцена плоская): `sc.ter = { on, w, h, s }` — сетка узлов через полклетки (`s` px, не больше 600 узлов по длинной стороне), `sc.terD` — base64 из Int16, десятые доли единицы сцены (м или фт, как `elev` токена и `b`/`t` стен). Выключение оставляет данные (`on: false`).
- `terrain.js` — чистый модуль: `grid(sc)` (разбор с кэшем по строке), `at`/`hAt` (высота земли билинейно), `clear` (линия над землей), `maskOf` (маска узлов, видимых с точки, кэш по точке и версии), `drawMask`, `blank`/`fromFn`/`put`, правка кистью `dab` в живую копию и `commit` в `sc.terD`.
- Зрение (`table-vision.js`): `feet(t)` = земля под центром + `elev`, `eyes(t)` = ноги + рост; низ и верх стен и препятствий — от земли под их серединой (`span`); `wallSig` включает `Terrain.sig`. Маска рельефа обрезает слой зрячего (туман — по земле) и каждый источник света в `litMap` (тень за холмом; источник без высоты — на высоте клетки над землей); `lightLvl` проверяет и рельеф (`terLit`). Токен при рельефе виден по `seesTok`: клетка видна зрячему без учета холмов (`e.v0`) и линия от его глаз до макушки токена над землей. Укрытие в атаке (`attack-target.js` `mapCover`) учитывает рельеф до середины роста цели.
- Стол: флажок «Рельеф (3D)» в «Зрение и туман» и кнопки «Из карты» и «Выровнять все» (`TerrainTable.settingsHtml/onSettings`); кисть «Рельеф» (H): поднять и опустить на шаг (мягкий край, Shift — наоборот), задать высоту, выровнять по точке начала, сгладить; высоты цветом под токенами и высота под курсором (`makeTerrainTool`). Правки — в `sc.terD` перед шагом истории (`save`, `histGo`), игрокам — отдельным местом `terD` (как `fogMask`).
- Помещения на сцене «на улице» (`table-vision.js`, 14.12.2026): внутри замкнутых стен (заливка от края сцены по холсту зрения, стены, двери и окна — преграда, невидимые стены нет) и под рисунками с `d.roof` («Потолок») нет дневного и лунного света: темнота внутри — `sc.inDark` (по умолчанию как ночью на улице) и не меньше темноты на улице. `inMask` (кэш по `losSig` и рисункам), `isIn(x, y)`, `indoor` → маска для `seerLayer` (общий свет вырезан внутри), `darkLayer`, `lightLvl` (`inside`). Свет дня внутрь — источники `dayLights()`: у открытых дверей и окон на границе помещения и по открытым краям потолка (яркий 1,5 клетки, тусклый 5, сила по разнице темноты). Погода (`table-fx.js`) рисуется мимо маски помещений. Флажок сцены «Замкнутые стены — помещения» (`sc.rooms === false` — прежнее поведение). Потолок у игрока (`table-draw.js` `underRoof`): рисунок виден сверху, пока токен игрока не под ним; ведущий видит его полупрозрачным. Рельеф помещения не делает: пещеру под холмом закрывают стенами или потолком. Проверка `in1`.
- Картограф: свойство карты `ter3d` («Рельеф у сцены») и `lvM` (метров в уровне «Высоты», по умолчанию 1,5); `buildScene` пишет рельеф из `metersOf` (`map-3d-height.js`: суша — 0, холмы, горы, вода и уровни −5…+10 в уровнях). 3D-окно (`map-3d.js`) с `o.ter` — высоты в настоящем масштабе (px сцены на единицу), метки на высоте `elev`.

## Мастерская токенов: фон, сторона, пакет, фигурки (0.034)

- `tokens-cut.js` — удаление фона до рамки. Рабочая копия картинки (не больше 1600 px по длинной стороне) в `ImageData`; исходные пиксели хранятся отдельно. Палочка — заливка от точки (`wandFill`) или по всей картинке (`wandAll`) по расстоянию цвета RGBA с допуском 0–100; ластик и «вернуть» — круглая кисть (`brush`), «вернуть» берет прозрачность у исходника. Отмена — стек снимков канала прозрачности (до 40). «Готово» отдает PNG в `st.src`; при повторном открытии того же результата стертое можно вернуть.
- `token-side.js` — сторона токена на столе `t.side`: `ally`, `neutral`, `enemy`, `secret`; без поля — союзник для персонажа и `pc`, иначе враг (`sideDef`). Цвет кольца — `sideColor(t, игрок)`, игрокам скрытый показывается нейтралом. Используют `table-draw.js` (кольцо в `drawToken`) и `table-panels.js` (выбор «Сторона», поле `data-tt="side"`).
- Пакет (`runBatch` в `tokens.js`): файлы из `<input type="file" multiple>`, каждый получает текущий рецепт без сдвига и поворота, подпись из имени файла по флажку; запись в kv `tokens` одним разом в конце, полоска хода.
- `tokens-minis.js` — бумажные фигурки: полоса «клапан, оборот (повернут на 180°, отражен), лицо, клапан», ширина — клетка (1 дюйм, 25 мм, полтора дюйма), высота лица 1–2 клетки, клапаны по полклетки. Источники — токены библиотеки (исходная картинка рецепта или готовый токен) и портреты персонажей. Печать — через `#print`, `body.printing` и `api.printPdf` / `api.printPaper`, как у листа; `@page` A4 без полей, поля листа заданы в разметке.

## Известные слабые места

- Установка на Windows: сборка и проверки идут на Windows (с 23.11.2026); установку, удаление и ярлык проверяет пользователь.
- `mass.js` разобран 29.11.2026 (см. таблицу модулей). `attack.js` разобран 04.12.2026: ветки по системам и крупные шаги вынесены в `attack-gurps.js`, `attack-d20.js`, `attack-blast.js`, `attack-hurt.js`, `attack-util.js` (1,8 тыс. строк → 1,2 тыс.); функции получают контекст атаки `c` и общее состояние `s` (`dmg`, `track`, `exScat`, …), после вызова `attack()` забирает значения из `s`. Помощники стола (`tc`, `cell`, `mapCover`, …) передаются в `c.h`. Дальше (05.12.2026) вынесены `attack-ammo.js`, `attack-target.js`, `attack-tbox.js`, `attack-log.js` (фабрики с параметрами стола), `attack.js` — 0,44 тыс. строк: `attack()`, `attackPop`, `turnLine`, `atkName`, `fateDef`. Самые большие модули (замер аудита 6, 17.12.2026, `notes/audit-6-2026-12-17.md`) — `mapmaker.js` (5,0 тыс. строк), `table.js` (2,3 тыс.), `sheet-gurps.js` (2,2 тыс.), `sheet-gurps-inv.js` (2,2 тыс.), `app.js` (2,1 тыс.); самый длинный обработчик — `onClick` в `table-events.js` (1165 строк, около 140 ключей `data-*`), в главном процессе — разбор сообщений игроков в `net-main.js` (435 строк).
  - `sheet.js` разобран (0.042b): `sheet-widgets.js` — общее состояние листа FoM2 (`S`, `C`, `D`, `save`, `rerender`, `blank`, `editing` — живые экспортируемые переменные, меняются только через `bind` и `setEditing`), значки и вспомогательные строки, словарь частей `P` и блоков `B`, карточки `atkCard` и `itemCard` (их зовет `B`, поэтому они здесь, а не в карточках); `sheet-cards.js` — `blockDefs`, `part` и `cardsTemplate`; в `sheet.js` остались `render`, `onClick`, `onInput` (376 строк вместо 1100). Поведение, тексты и разметка не менялись.

- Два пути боя GURPS: из чата (`util-dice.js` → `chat.js` → `dmg-apply.js`: `defOptions`, `injuryOf`) и со стола (`attack-gurps.js`: `gurpsDefend`, `gurpsInjure`). Пометки атаки (огнестрел, заклинание, взрыв, пол цели) и правила защит повторены в обоих — правку делать в двух местах и проверять `cmb2` и `inj2`; дальше их стоит свести в общую функцию защит и сборщик опций травмы.
- Правило успеха 3d6 (`r <= 4 || (r <= tg && r < 17)`) раньше было записано во многих файлах; общие помощники — `ok3` и `crit3` в `util-dice.js` (через `util.js`); проверка страха (`gurps-fright.js`, провал на 14+) — свое правило.
- Поправки при загрузке (`bsFix`, `spFix` в `gurps-bs.js`) ищут записи по точному имени: если имя в GCS сменится, поправка не применится — `spr1` проверяет, что все заклинания из `SPELL_FIX` есть в библиотеке.

## Вкладки, окна, сочетания клавиш, токен партии (0.034a)
- `tabs.js` — вкладки. Вкладка — снимок навигации (`navSnap()` из `app.js`, для лора и хроники уточняется через `Lore.where()` и `Chron.where()`) плюс своя история «назад/вперед» (подменяет массивы `NAV.back/fwd` при переключении). `go()` в конце зовет `Tabs.sync()`, переключение идет через `navTo()`. Группы: `{ id, name, color, fold }`, у вкладки поле `g`; `normalize()` держит вкладки группы подряд. Главное окно хранит вкладки в `localStorage['vtt-tabs']`; окно, открытое из вкладки (`?tab=<JSON>`: один снимок или `{ multi, group }`), свои вкладки не сохраняет.
- Новое окно: `api.winOpen(snap, pos)` → `main.js` `win:open` → `createWindow({ tab }, pos)`. В браузере (заглушка `api.js`) — `window.open`. Окна работают с одними и теми же файлами: последнее сохранение побеждает.
- Оболочка (`main.js`, `stdKeys`): масштаб Ctrl+= / Ctrl+− / Ctrl+0 и F11 по физической клавише; Ctrl+W не закрывает окно, а шлет `app:key` → `closeTab`.
- Стандартного меню нет (`Menu.setApplicationMenu(null)`, без Ctrl+R); инструменты разработчика — F12 и Ctrl+Shift+I. Запускается одна копия программы (`requestSingleInstanceLock`, второй запуск поднимает главное окно).
- Закрытие окна: первое `close` отменяется, окну уходит `win:flush`, оно дописывает все отложенные сохранения (`flushAll({ final: true })`, с выходом из правки листа) и отвечает `win:flushed`; через 3 с окно закрывается в любом случае.
- Свежесть данных: каждая запись увеличивает `dataVer`. На фокусе окно спрашивает `data:stale`; оболочка сначала просит остальные окна дописать сохранения (до 2 с) и только потом отвечает. Если данные устарели, а в окне идет правка листа или фокус в поле, молча не перечитывается: подсказка с кнопкой «Перечитать».
- `keys.js` — Ctrl+F (поиск по экрану через CSS Custom Highlight API, пересчет по MutationObserver), F3, Ctrl+S, Ctrl+, . Все сочетания проверяются по `e.code`, а не `e.key`: иначе не работают на русской раскладке.
- Токен партии (`table-panels.js`: `partyHTML`, `partyPut`, `partyTake`; изъятие из сумки — общая `takeOut`, ее же использует передача между персонажами): общий инвентарь лежит в `TS.store.stash[кампания]` и не зависит от токена.

## Звук и экран ведущего (`sound.js`, `gmscreen.js`)

- `sound.js` — `G$.Sound`. Настройки в kv `sound`: `{ vol, mute, fade, files[{ id, name, src }], sets[{ id, name, tracks[{ id, fid, vol }] }], fx[{ id, name, fid, vol, key }], combat, scn{ id сцены: id набора } }`.
  - Обстановка (`playSet`) — набор зацикленных `<audio>`; при смене набора лишние дорожки плавно уходят, новые входят (`ramp`, время — `fade`). Эффект (`fire`) — новый `Audio` на каждое нажатие; Alt+цифра — эффект с этой клавишей.
  - Раз в секунду `watch()` смотрит `TS.sc`: новая сцена включает свой набор (`scn`), начало боя — набор `combat`, конец боя — прежний.
  - `play(ссылка)`: `fx:<id>`, `set:<id>`, `stop`. Так звук включает зона-триггер (`trig: 'snd'`, поле `tsnd`): строка в `runZones` (`table-zones.js`) и поле `zoneField` в `table-panels.js`.
  - `mount(el, full)` рисует полную панель (окно «Звук» с кнопки стола `[data-sndopen]`) или кнопки для карточки экрана ведущего; все места обновляются вместе.
- Файлы звука выбирает пользователь, в поставку они не входят. В приложении `audio:pick` копирует файл в `userData/audio/<хеш>.<тип>`, ссылка `vttaudio://a/<имя>`; протокол отдает части файла по `Range` (`audioResponse` в `main.js`). В `index.html` `media-src` разрешает `vttaudio:` (`connect-src` — нет: `fetch` к звуку не нужен). В браузере (`api.js`) файл лежит в IndexedDB `forge-audio`, ссылка `idb:<id>`, для `<audio>` — `api.audioUrl` (адрес объекта). В резервную копию файлы звука не входят.
- `gmscreen.js` — `G$.GmScreen`: окно `#gmscreen` поверх приложения (Ctrl+G, кнопка `#gmsBtn` в шапке, Esc закрывает). Карточки: `notes` (свой текст), `party` (персонажи кампании, хиты — первая полоска `E.bars`, нет данных — «—»), `sound`, `lore` (страница кампании или ее сеттинга), `gen` (таблица генератора хроники, бросок через `pickRow` из `chron-views.js`, книга не меняется). Раскладка — kv `gm:<id кампании>` (`gm:-` без кампании), последняя кампания — kv `gmscreen`. В окне игроков (`?player=`) экрана и кнопки нет.
## Лор и хроника: секреты, граф ссылок, улики, оракул и часы (0.034)

- Секреты — `lore-secrets.js` (`Secrets`). В `p.html` остается пустая метка `<div data-secret="id"></div>`, текст секрета лежит в `p.secrets[id] = { html, open, t }`. Поэтому все, что читает `p.html` напрямую (метки на картах, компендиум, превью ссылок, Ctrl+K), закрытого секрета не видит. `Secrets.expand(p, режим)`: `gm` — с подписью и кнопкой «Открыть секрет», `edit` — для редактора, `md` — файл ведущего, `players` — только открытые, без пометок. `Secrets.store(p, редактор)` разбирает редактор обратно (повтор id после Enter получает новый id). Игрокам идет только `players`: «Игрокам» и «Markdown для игроков». «Открыть секрет» пишет «Раскрыто: …» в итоги идущей сессии кампании, иначе последней по номеру (`logReveal`; для сеттинга — его кампания с такой сессией).
- Общая основа графов — `graph-core.js` (`Graph`): `stage` (холст по размеру блока), `seed` и `layout` (раскладка силами), `images`, `interact` (перетаскивание узла, щелчок, сдвиг, колесо), `frame`. Ею пользуются карта связей хроники (`chron-graph.js`) и граф ссылок лора (`lore-graph.js`).
- Граф ссылок лора — кнопка «Граф» в книге, `st.graph`, фильтр `st.gf = { book: '' | '*' | id, type, tag }`. Ребра — `[[ссылки]]` из текста страницы вместе с секретами (через `findAny`, то есть и на сеттинг кампании). Сирота — страница без единой связи во всем лоре. Места узлов — `b.gpos[id страницы]`. У блока `.lg-box` атрибуты `data-nodes`, `data-edges`, `data-orphans` (для проверок).
- Улики — `chron-clues.js`: у нити `concl = [{ id, t, clues: [{ id, t, ref, found }] }]`, `ref` — `n:`/`c:`/`g:` или `p:<книга>/<страница>`. Меньше трех улик у вывода — предупреждение; на карточке нити — «найдено … из … · выводов на руках …».
- Оракул и часы — `chron-play.js`, раздел хроники «Оракул и часы». Оракул: d100 через `rollAny` (окно броска и журнал бросков), шанс «да» 30/50/70, полосы ответов считает `bands(шанс)`; журнал — `chron.oracle`. Часы — `chron.clocks = [{ id, name, seg (4/6/8/12), fill }]`.
- Часы для стола (подключить может стол): `Chron.clocks(id кампании)` — копии часов, `Chron.clockSet(id кампании, id часов, fill)` — закрасить и сохранить, `Chron.clockSVG(часы, размер)` — картинка SVG (классы `.ck-w`, `.ck-w.on` в `style.css`). Вызывать после `Lore.ensure()`.
- Свои нажатия и поля этих модулей хроника отдает им первыми: `chron-events.js` перебирает `X.tools` (`click(e, d)`, `input(t, d)` возвращают `true`, если событие свое).
- Разбор vvd.world (13.12.2026). Другие имена и падежи — `lore-names.js` (`Names`): `p.aliases`, `find(b, t)` — название или другое имя, затем словоформа по основе (русские окончания, слова от 4 букв); `mentionRe`/`bigRe` — упоминания без ссылки (`softLinks` в `lore.js` рисует их пунктиром у ведущего). Игрокам другие имена не уходят: `realLinks` в `net-lore.js` переписывает такие ссылки на название `[[Название|текст]]`. История версий — `lore-hist.js` (`LoreHist.before(p, автор)` перед правкой: снимок, если первый за сессию, сменился автор или прошло 15 минут; хранение `api.histGet/histSet('lore-'+id)`, до 30; `p.eby` — автор последней правки), то же для записок партии. Превью страницы — `lore-pv.js` (`LorePv.show/showPage`), им пользуются ссылки лора и заметки стола с `lore: { book, page }` (`table-notes.js`, перетаскивание записи из журнала на карту). «Как видит игрок» — `playerView` в `lore-views.js`: та же копия, что уходит игрокам (`playersBook`, `shareNow`). Путешествие: `plan(t)` в `table-travel.js` — ночевки, часы в движении, прибытие; у точки маршрута третий элемент — транспорт отрезка. Импорт Markdown и архив .zip — `lore-io.js` (разбор Markdown в окне, `importInto`, `zipEntries`) и `main-lore.js` (IPC `lore:mdPick` — папка, архив с вложенными архивами Notion, файлы; `lore:zipSave` — запись архива, картинки из `vttimg://`). Секрет в Markdown — выноска `> [!secret]`. Проверка `lnx1`.
## Стол: туман вручную, свет, погода, окно игроков (0.034)

- Туман вручную (`table-fog.js`): маска `TS.manC` в масштабе канвы тумана (`TS.FK`), непрозрачное — открыто. В сцене — `fogMan` (включен) и `fogMask` (картинка PNG; как и `explored`, `main.js` не выносит ее в файлы, иначе канва стала бы «грязной» для `toDataURL`). `computeVis` (`table-vision.js`) кладет маску в карту видимости; зрение по стенам (`fog`) и туман вручную работают вместе и порознь. Кисть «закрыть» стирает и из разведанного; окно игроков заменяет свои маску и разведанное присланными. Инструмент `fog` (F).
- Темнота по часу (`table-sky.js`): у сцены `outdoor`; ползунок `darkness` становится темнотой ночи. Час и времена года читаются из kv `cal:<кампания>` (только чтение), доля дневного света — в `sc._sun`, час — в `sc._hour` (в историю отмены не попадают). Рассвет и сумерки — час до и после восхода и заката времени года, без времен года — по частям суток календаря (5–7, 17–21). Перечитывается при открытии стола, смене сцены и возврате в окно. Темноту для зрения дает `sceneDark()`.
- Живые эффекты (`table-fx.js`): у света `color` (только холодные оттенки), `anim` (`flicker`, `pulse`), `aSpeed`, `aStr`; у сцены `weather: { kind, n, area }`. В кадре рисуются только свечение (в многоугольнике света из кэша линии видимости) и частицы погоды (до 420 на сцену); зрение не пересчитывается. Кадры — не чаще 30 в секунду и только пока есть живой свет или погода; пауза в скрытом окне и вне стола (`kick()` в конце `drawNow`).
- Окно игроков (`table-player.js`): `sc.hpWords` ('' / `on` / `combat`) — у противников (без `charId`, `pc`, `party`) вместо полосок слово по доле хитов (четверти полоски, не правило системы); `sc.ribbon !== false` — лента очереди (`combatOrder()` из `table-state.js`, ее же берут трекер и «Следующий»), скрытые не показываются; занавес — `TS.store.curtain: { on, img }`, уходит игрокам с каждой сценой.
- Трудная местность: рисунок с `rough`; `pathCells()` в `table-ruler.js` считает путь перетаскиваемого токена по клеткам с правилом диагоналей сцены, клетка внутри — вдвое. «Пока внутри»: у рисунка `stay` (id состояния) и `stayName`; `stayZones()` в конце `runZones()` ставит состояние при входе и снимает при выходе, только если ставила сама зона (`t.zstay`).
- Импорт Universal VTT (`table-uvtt.js`): `.dd2vtt`, `.df2vtt`, `.uvtt` через `api.openText`; клетка — `pixels_per_grid`, стены — `line_of_sight` и `objects_line_of_sight`, проемы — двери (формат не отличает окна), свет — радиус в сумрак, цвет не берется.
- Сводка отряда (`table-party.js`): по персонажам сцены — `defOf` (хиты, КД или защиты GURPS), `bars` (вторая полоска: ЕУ или мана), `checks` («Восприятие» или «Внимательность»), деньги `Shop`, языки из черт «Language: …», свет токена. Нет значения — «—».

## Путешествие партии (0.034a)
- `table-travel.js` (`T.travel`): данные у токена партии `t.tv = { members, route, pace, mph, acts, rate, dayMax, dayH, carry, on }`, масштаб сцены `sc.tvMi` и `sc.tvUnit`. Таймер 100 мс двигает токен по точкам маршрута; часы копятся в `carry` и целыми часами пишутся в общий календарь кампании (kv `cal:<id>`) через `Campaign.plusHours(K, t, h)` — сдвиг по календарю системы без привязки к открытому персонажу.
- `travel-rules.js` — правила по движку системы: темпы (`paces`) или скорость персонажа (`speedOf` → `toMph`), активности (`acts`, множитель скорости), часы в день, трудная местность, последствия лишних часов. Только открытые тексты со ссылкой; без правил — `manual`.
- Подключение: панель партии (`partyHTML`), `data-tv`/`data-tvf` в `table-events.js`, прокладка маршрута в `onDown`/`onKey` (`table-input.js`), линия маршрута в `draw` (`table-draw.js`).

## Стол как в Foundry (0.036h)

- `table-side.js` — правая панель: полоска значков и вкладки «Чат», «Бой», «Сцены», «Персонажи», «Выбранное», «Журналы», «Справочник», «Музыка», «Настройки стола». Чат (`chat.js`) на столе живет во вкладке.
- `table-hud.js` — меню токена по правому щелчку: высота, ресурсы, «В бой», «Спрятать», «Цель», состояния системы (`G$.Conds`), маневры GURPS.
- `table-notes.js` — заметки на карте, хранятся в сцене (`sc.notes`), режим «видит только ведущий».
- `table-hotbar.js` — панель быстрых действий: 10 наборов по 10 ячеек в kv `hotbar`. Броски с листов попадают в ячейку перехватом `dragstart` на кнопках бросков (`data-wroll`, `data-gdmg`, `data-roll`, `data-pr`), листы для этого не менялись. Макрос — строки команд чата, выполняет `Chat.run`.
- `quick.js` — плавающее окно персонажа: ресурсы, броски, состояния. Правка ресурсов идет через `Chars.commit` (событие шины `char`), стол перерисовывается.
- Все броски (лист, окно персонажа, токен, ячейка, команда чата) идут через `rollAny` → событие `vtt-roll` → чат; между окнами — `BroadcastChannel('vtt-chat')`.
- Сцены для игроков: `scene.plVis` (сцена видна игрокам в их списке), `store.plScene` и `store.plPull` («Позвать всех сюда», «Следовать за мной»).
- Мышь: левая кнопка по пустому месту — рамка выбора, правая с движением или пробел — сдвиг карты, правый щелчок без движения — меню токена.
- Страница стола не прокручивается: стол занимает высоту окна, панели листаются внутри себя.
- `table-enc.js` — несколько боевых встреч на сцене: текущая в `sc.combat`, отложенные в `sc.encs`, номер текущей — `sc.enc`.
- `table-amb.js` — звуки на карте (`sc.sounds`): радиус, громкость, затухание к краю, «Стены глушат звук»; играет `sound.js`, канал «Обстановка».
- `table-pop.js`, `table-menus.js` — небольшие окна у своей кнопки или токена (атака по цели, настройки токена, быстрые настройки сцены, групповой и встречный бросок, раздача опыта): сначала коротко, остальное под «Подробнее»; на узком экране — лист у нижнего края.
- Чат: режим «Только себе» — запись видна только в этом окне, в другие окна не уходит и на диск не пишется.
- Плейлисты в kv `sound`: папки `lfolders`, порядок `lsort`, закрепление играющего `lpin`, музыка сцены `scm`.
- Значки кнопок стола и состояний — белые маски `assets/ui` и `assets/cond` (`uiIcon`, карта `UI_AS` в `util-base.js`; `Conds.symHtml`), красятся цветом текста или состояния.

## Зрение, свет и туман (`table-vision.js`, `table-fog.js`, `table-draw.js`, 0.036h)

- `G$.TableVision`: `settingsHtml(sc)` и `onSettings(t, sc)` — настройки сцены (`data-tvis`), `tokenVisionHtml(tok)` и `onTokenVision(t, tok)` — поля токена (`data-tvt`), `day`, `night`, `resetExplored`, `closeDoors`.
- Поля сцены: `fog` (зрение токенов), `fogExplore` (общее разведанное, у каждого токена свое, только видимое сейчас), `fogMan`, `fogColor`, `expColor`, `darkness`, `globalLight`, `glThr`, `defLight`, `defSight`. Старые сцены без новых полей работают как раньше.
- Свет: яркий круг и сумрак с плавным спадом, ограничен линией видимости, источники складываются. Закрытые двери закрывают обзор.
- У каждого токена своя канва видимости; пересчет только для сдвинутого токена, карта света — при смене света или стен.
- Разведанное каждого токена пишется на диск в `sc.expTok` (канва вдвое меньше, длины серий; меньше 6 КБ на токен). Старые сцены без записи работают как раньше.
- Виды стен: поле `kind` (`window` — проход закрыт, обзор открыт; `invis` — закрыт только проход) и `secret` (тайная дверь: для игроков стена, пока ведущий не откроет или не покажет). Картинка неразведанного `sc.fogImg`, оттенок темноты `sc.darkHue`, `sc.darkSat`, значки дверей игрокам `sc.doorMarks`.

## Кукла брони, фоны листов, шаблоны GURPS (0.036h)

- Картинки куклы: `app/assets/doll/<раса>-<m|f>.webp` и точки отметок СП `points.json`; готовит `tools/doll-import.js`. `GURPS4.dollArt(c)` выбирает файл по расе и полу, у юного дракона — по облику `d.dollForm`. Нет файла — нарисованный силуэт.
- Пол куклы (12.12.2026, решение автора): переключателя на кукле нет. `GURPS4.sexIn(c)` — поле «Пол» в личных данных (разные написания разбирает `GURPS4.sexWord`: «ж», «жен», «female», «М»…), иначе `c.gender` из мастера создания; `genderOf` — то же, без пола мужская кукла; `sexOf` (удар в пах) — то же, без пола пусто. Сменить пол — «Тексты» → «Личные данные».
- Фон листа: `GURPS4.sheetBg(root, c)` ищет `assets/sheet-bg/class-<класс>.webp`, затем `race-<раса>.webp`; готовит `tools/bg-import.js`.
- `gurps-templates.js` — шаблоны (раса, роль, НИП) в kv `gurps-templates`, общие для GURPS и АвПП; `gurps-purse.js` — кошелек с валютами (`d.purse`).

## Удобства (0.036h)

Одиннадцать небольших модулей, подключены перед `app.js`. Импортируют только `util.js`, `reg.js`, `table-state.js` и `combat.js`; все остальное берут через `G$`. Существующие модули зовут их одной строкой с проверкой (`G$.Fav ? … : ''`), поэтому без них приложение работает как раньше.

| Файл | Что делает | Где хранит |
| --- | --- | --- |
| `qol.js` (`G$.Qol`) | Общие настройки удобств, масштаб интерфейса, размер текста листа, «Без анимаций», «Крупные значки состояний», раздел «Удобства» в настройках, кнопки в справке. Кнопка с `data-qol="имя"` вызывает действие, которое модуль объявил через `Qol.act(имя, функция)`; поле с `data-qset="ключ"` пишет настройку | kv `qol` |
| `fav.js` (`G$.Fav`) | Избранное: звезда у броска листа (`#cv .sheet button.roll`), блок «Избранное» над листом на первой вкладке и в плавающем окне персонажа (`Quick.win`) | kv `favs`: `{ id персонажа: [{ k, name, val, tab, hot }] }` |
| `versions.js` (`G$.Versions`) | История версий персонажа: `touch(c)` (показ листа: изменились уровень или опыт — снимок прежнего состояния), `changed(c)` (первая правка за день), `snap(c, вид, заметка)`, окно со сводкой отличий и возвратом | `api.histGet` / `api.histSet`: `userData/history/<id>.json`, последние 30 |
| `turn.js` (`G$.Turn`) | Ход в бою: напоминание в начале хода (чат и заметка у токена), таймер хода, журнал боев. Раз в 400 мс смотрит на `TS.sc.combat`, стол не меняет | kv `combat-log` (60 записей) |
| `cheat.js` (`G$.Cheat`) | «Шпаргалка боя» по системе из данных приложения | — |
| `rtables.js` (`G$.RTables`) | «Таблицы»: случайные таблицы с весами или диапазонами кубов, вложенные ссылки `[[Название]]`, кубы `[2d6]`, итог в чат, JSON и CSV | kv `rtables` |
| `namegen.js` (`G$.NameGen`) | Кнопка «случайное имя» у полей имени (`data-c="name"` в «Создании», `data-tt="name"`, `data-tmd="name"`, `data-nf="name"`); имя из слогов, стили правятся | kv `namegen` |
| `recap.js` (`G$.Recap`) | «Собрать итоги сессии»: черновик из чата и журнала боев с отметки начала сессии (`sess.t0`); сохраняет только по кнопке, в `chron.sess[].html` | — |
| `scene-presets.js` (`G$.ScenePresets`) | «Заготовки сцены»: темнота, общий свет, зрение и туман, погода, музыка сцены одним набором; четыре встроенных и свои; блок в разделе «Основное» настроек сцены | kv `scene-presets` |
| `backups.js` (`G$.Backups`) | Автокопии в настройках: список, «Сделать сейчас», «Восстановить», «Открыть папку»; расписание в браузере | `userData/backups` |
| `welcome.js` (`G$.Welcome`) | Тур по главной (7 шагов), пробная кампания, «Что нового» из `app/whatsnew.json` | kv `qol` (`tourDone`, `seenVer`), kv `sample` |

- Настройки kv `qol`: `remind` (напоминания хода, да), `timer` (таймер хода, нет), `timerSec` (60), `timerSnd` (id эффекта из окна «Звук»), `bak` (автокопии, да), `bakHours` (1), `scale` (80–140), `sheetText` (80–140), `noAnim` (`null` — как в системе), `bigConds`, `tourDone`, `seenVer`.
- Автокопии пишет оболочка (`main.js`: `autoBackup`, `bakTick`): при запуске и раз в `bakHours` часов, если с прошлой копии что-то записано. Файл `backups/auto-ГГГГ-ММ-ДДTЧЧ-ММ-СС.json` — тот же вид, что у ручной копии (`backupData()`, без звука), остаются последние 10. Прежние ежедневные `auto-ГГГГ-ММ-ДД.json` не трогаются. «Восстановить» (`bak:restoreFile`) сначала пишет `before-restore-….json` (остаются три), затем `restoreData(e, j, true)`: данные копии заменяют текущие, созданное позже остается. Обычное «Восстановить из копии» на главной по-прежнему только дополняет (`force = false`).
- Новые методы `api`: `bakList`, `bakAuto`, `bakRestoreFile`, `bakOpenDir`, `histGet`, `histSet`, `zoom` (масштаб окна Electron; в браузере возвращает `null`, тогда берется CSS `zoom`). В заглушке `api.js` копии лежат в `localStorage` (`forge:bak`), история — `forge:hist:<id>`.
- История версий в резервную копию не входит. Картинки из нее при уборке считаются занятыми (`imagesStartup`). Большие картинки, вписанные в файл, в снимок не идут (метка `@keep`): при возврате остаются текущие.
- Автоматические показы (тур, карточка «Что нового», расписание копий в браузере) в автопроверках выключены (`navigator.webdriver`), иначе они перекрывали бы экран сценариям; включает их `localStorage['vtt:qolAuto'] = '1'`.
- События: `vtt-ready` — приложение показало первый экран (`app.js`).
- Стол отдает модулям свои функции через `Table.kit` (тот же объект `T`, что у частей стола), сцены без открытого стола — `Table.sceneAdd`, `Table.sceneDrop`; лор — `Lore.dropBook`; звук — `Sound.sceneMusic(id, { scm, scn })`.
- Шпаргалка боя не содержит правил, записанных от руки: маневры — `MAN`, таблицы числа выстрелов и дальности получены вызовом `rofBonus` и `rangeModBy`, укрытие — `D20COVER`, состояния — `Conds.list`, FoM2 — `ladder`, `consequences`, `resources` из `system.json`. Списка действий боя для D&D, PF2e и FoM2 в данных приложения нет — окно говорит об этом прямо.
- Контраст: `node tools/contrast.js` считает контраст текста подписей на панелях обеих тем (WCAG AA, 4,5:1); правки цветов — в конце `style.css`, блок «Удобства».

## Ревизия 0.038c (исправления слабых мест)

- Инвентарь: метка предмета `Inv.id` — `uid`, затем `id` (у D&D и PF2e `id` — номер записи библиотеки, общий у одинаковых предметов). Старые ссылки `inside` на id библиотеки `Inv.parent` переписывает на метку первого такого контейнера; `Inv.kids` идет через `Inv.parent`. `Inv.qty`: пусто — 1, 0 — 0 (вес и показ в листах).
- Атака: отказ после расхода выстрелов (`refuse` в `attack.js`) возвращает их (`ammoBack`) и снимает автоматическую перезарядку.
- Стол: `open()` после `load()` ищет выделенный токен заново по id, прочее выделение снимает. Ход группой: стена проверяется у каждого токена (`wallHit` в `table-input.js`), зоны срабатывают у всех. `stepTo` (к сетке, стены, зоны) — для хода игрока по сети на открытой сцене; при закрытом столе ход пишется прямо в сохраненные сцены (`Table.moveExternal`), сцены в памяти не записываются. `histGo` закрывает карточку заметки.
- Чат: запись с `net` (из сети) проходит `fromNet` — известные поля, `vis` и `kind` из списка, кубики (`parts`) только `span` с классом; в шапке подпись «игрок …». Очистка расходится по окнам (`{clear}` в канале). У чата и таблиц есть `flush` (в `flushAll`), таблицы перечитываются после `staleReload` (`RTables.reload`).
- Лор: импорт файла книги переносит `chron`, `sys`, `parent` (если сеттинг есть), страницам без названия дает его. Перед удалением книги — автокопия (`bak:auto`). `relink` не трогает копии персонажей из сетевой игры (`net` в `char:list`).
- Прочее: корзина персонажей спрашивает, если старые записи пропадут; возврат версии закрывает правку листа; поля персоны сохраняются через общее отложенное сохранение листа; GCS — `quantity: 0` и `total_points: 0` как есть.
- Сеть (0.038c): стол для игроков чистит главный процесс (`forPlayers` в `net-main.js`: скрытые токены, `side: secret` — имя «?», заметки `gm`, `encs`, тайные двери как стены, листы только под видимыми токенами); крупные части — по ссылкам, каждому игроку недостающие (`c.big`). Разрешения по ключу `c:<id персонажа>` (до выбора `n:<имя>`). Соединения с `Origin` отклоняются; адрес за туннелем — из заголовков только для соединений с loopback. Ограничения: приветствие до 4 КБ, 40 сообщений и 10 запросов в секунду, запись чата до 64 КБ. Отключенные — `H.banned` (ключ приложения, адрес); персонаж ждет игрока минуту (`H.hold`). Запросы и ходы — одному окну (`evOne`, окно, запустившее игру); ответы запоминаются по номеру (`H.done`), клиент после переподключения шлет неотвеченные снова. `beforeSave` не поднимает версию, если содержание то же, и тогда `charSaved` ничего не шлет. `Party.reload`. `table:player` у игрока в игре открывает сетевое окно (`playerNet`), локальный `table:push` в него не идет.
- Проверка: `rvx1`.
- 0.038f: `app/net-lore.js` — `playersBook` (копия книги кампании для игроков по белым спискам полей и галочкам `SHARE`); у ведущего окно собирает ее раз в 5 с (`loreTick`), главный процесс рассылает только перемены (`net:lore`, `H.lore`), у игрока одно окно пишет книгу (`Lore.putNet`, пометка `net`). Копия персонажа у игрока: `netDirty` до подтверждения ведущего; при выборе персонажа грязная копия уходит ведущему или в историю версий (`histAdd`). Имена: `app/names/names.json`, `NameGen.groupOf/fromLib`, стиль `lib`. «Концепция»: `wz-cc` (две колонки), `wz-otabs` (вкладки), `wz-or` (список и описание); `GURPS4.tplLocked` — черты шаблонов сеттинга.
- 0.038e: цвет игрока — `COLORS` в `net-main.js` и `net.js` (одинаковые списки), `freeName`/`freeColor` у ведущего; сообщения `me` (смена ника и цвета) и `mark` (метка: ведущему — `ev`, всем окнам; игрокам — `net:mark` в окно стола). На столе `TS.marks` (гаснут за 2,5 с) и `TS.netOwners` (charId → цвет, кольцо у токена; у ведущего из `st.host.players`, у игрока из `client.players`). Рамка полки быстрых действий: `border-image-width` верх+низ = высота полки.
- 0.038d: `parseExpr` (`util-dice.js`) делит строку на части верхнего уровня по знакам, у каждой — своя группа и множитель (`m` у слагаемого); `d%` — d100. `dupRec` (`gurps-edit.js`) — копия записи с новым `id` и `uid`, без `loaded`. `Table.stepOff(сцена, токен, x, y)` — шаг к сетке со стенами для неоткрытой сцены (временно подставляет сцену в `TS.sc`), его используют `moveExternal` и ход игрока по сети. Проверка: `rvx2`.

## Сетевая игра (`net-main.js`, `app/net.js`, `app/party.js`, `app/inv-move.js`, 0.038a)

- Главный процесс (`net-main.js`, подключается из `main.js`): у ведущего — HTTP-сервер (картинки `/img/<имя>` и звук `/aud/<имя>` по запросу) и WebSocket `/vtt` с паролем (сравнение `timingSafeEqual`), проверка живости каждые 20 с (`ping`, мертвое соединение закрывается). У игрока — клиент с переподключением (2, 4, 8 … до 30 с), сторож молчания 45 с.
- Доступ без белого IP: туннель Cloudflare (`cloudflared` из `userData/bin` или PATH; скачивается только по кнопке пользователя с официальной страницы Cloudflare на GitHub), `localtunnel` (встроен, пакет npm), `ngrok` (если установлен). Напрямую — адреса локальной сети, порт по умолчанию 30777.
- Персонажи хранятся у ведущего. Копия у игрока помечена `netHost` (адрес ведущего). Защита от рассинхрона: у персонажа есть версия `rev`; ведущий повышает ее при каждой записи (`beforeSave` в `char:save`), игрок шлет правку с `base` — версией, на которой правил. Не совпало — правка отклоняется, игроку уходит версия ведущего (`conflict`). У игрока одна правка в пути (`inflight`), следующая ждет (`pending`, последняя по времени); без связи правка ждет и уходит после переподключения, если ведущий персонажа не менял, иначе остается версия ведущего (`lost`).
- Стол: ведущий рассылает то же, что уходит окну игроков (`table:push`), с запомненными крупными частями (`big`) — новый или переподключившийся игрок получает стол целиком. Игрок двигает свой токен и (если разрешено) токен партии: `move` → стол ведущего (`net.js`, `moveToken`) проверяет токен и разрешения.
- Чат: записи расходятся всем, кроме скрытых (`gm`, `blind`, `self`); последние 100 открытых записей ведущий отдает при подключении (`chatlog`), повторы отсекаются по id.
- Разрешения игрокам (`net-perms.json` у ведущего): `sheet` (править лист), `move` (свой токен), `party` (токен партии), `loot` (общий инвентарь), `give` (передача вещей); общие и для отдельного игрока по имени. Главный процесс отклоняет запрещенное сам, стол и `net.js` проверяют еще раз.
- Партия кампании (`party.js`, ключ `party`, запись на кампанию): состав и общий инвентарь. Прежний общий инвентарь стола (`TS.store.stash`, до 0.038a) переносится туда при открытии стола. Запросы игроков (`req`: `join`, `quit`, `put`, `take`, `give`) выполняет приложение ведущего строго по очереди (`net.js`, `doReq`) общими функциями `inv-move.js` (сумка, «достать n штук», выдача в другую систему, сложение в общем инвентаре), ответ — `res`; в чат пишется запись о передаче. Состав и инвентарь игрокам рассылаются после каждой перемены (`Party.save` → `Net.partyChanged` → `net:party`).
- Надежность связи (0.038b): правка в пути запоминается (`sent`); если связь оборвалась до подтверждения, после переподключения игрок сверяет ее с версией ведущего — совпала (версия на 1 больше, содержание то же без `rev`, `updated`, `netHost`) — считается принятой, иначе отправляется заново. Отказ до входа (пароль, версия протокола `VER`) выключает переподключение. Соединение игрока узнается по ключу приложения (`key` в `hello`): прежнее соединение с тем же ключом уступает место, одинаковые имена получают номер («Имя (2)»). Пять неверных паролей с одного адреса (за туннелем — из заголовков `cf-connecting-ip`, `x-forwarded-for`) — минута отказа. Туннель, закрывшийся после выдачи адреса, — событие `tunlost`. Игрок отпускает персонажа сообщением `pick` без номера (`unpick`). Запросы без ответа отклоняются при обрыве сразу. В `char:list` поле `net` — копия персонажа из сетевой игры (пометка на главной).
- Проверки: `net1` (две копии приложения: пароль, выбор персонажа, правки в обе стороны, версии, запрет листа, чат, стол, картинки, партия, общий лут, передача, обрыв связи и переподключение, отключение), `net2` (localtunnel через интернет).

## Бой из чата, слои, двери, эффекты, обстановка (0.039a)

- Урон и защиты из чата — `dmg-apply.js`: `applyHurt(итог, hurt, режим)` снимает хиты с целей (T, иначе выбранные) через `T.hpTok`; у GURPS травма считается `GURPS4.injury` по СП части тела (`GURPS4.drAt` у персонажа, `t.dr` у статиста). `defOptions(цель, атакующий, дальняя)` — защиты с числами и причинами недоступности (маневр цели, дальняя атака, нет щита, `Facing.defense`). Тип урона и часть тела едут в броске: `spec.hurt`, `spec.dloc`, `spec.tgt/atk/rng`; поправки — `spec.mods` (прибавляются в `rollAny`, в чате — плашками). Записи чата из сети проверяет `fromNet` (`safeHurt`).
- Окно подтверждения броска — `#rcWin` в `util-dice.js` (без затемнения, перетаскивается); итог `#dice` гаснет сам при открытом чате (`diceFade`).
- Слои — `layerOf(o, токен)` и `pickable(o, токен)` в `table-state.js`: `tok`, `gm`, `map`, `fore`; активный — `TS.layer`. `table-draw.js` рисует по слоям (карта → токены → передний план), игрокам слой ведущего не рисуется. Перенос — `data-tmovelay`.
- Круг обзора — `Facing.ringOn/zones/ring`, контур рамки токена — `Facing.profile(картинка)` (доли половины стороны по 144 углам, только у картинок с прозрачностью). Токен с контуром рисуется своей формой.
- Двери — `table-doors.js` (значки, замок `w.locked`, угол створки с анимацией, `Doors.at`); щелчок — `table-input.js`, игрок — `api.netZone({ id: 'door:…' })` → `net.js`.
- Материалы — `wall-mats.js` (`MATS` с СП и ЕЖ из Basic Set, с. 558; `FLOORS`; картинки `tex()` из `assets/tex` и `assets/vfx`). Разрушение — `table-break.js` (`breakAt` режет стены по кругу, `sc.rubble`). Эффекты — `table-vfx.js` (`Vfx.fire` пишет `sc._fx`, `Vfx.sync` проигрывает новые у всех; кадры — `T.vfxDraw`).
- Обстановка — `props.js` (каталог `PROPS`, `make`, `furnish` по `ROOMS`), `table-props.js` (рисунок, `flipSync` — низкая стена у перевернутого, `at` — попадание с поворотом). Вещи — `table-items.js` (`t.ground`, `t.cont` + `t.items`/`t.loot`; игрок — `take:`, `stash:` через `net.js`).
- Списки с папками — `dir-list.js` (`Dir.html(kind, …)`, `Dir.on(kind, …)`; папки в `TS.store.dirs[kind]`). Список сцен слева сверху — `table-snav.js`. Панель игроков — `table-users.js` (`api.netStatus` раз в 3 с; задержка `rtt` из `net-main.js`). Время суток — `PHASES` в `table-sky.js`.
- Календарь: `mdays`, `daysBefore` с високосным днем (`K.leap`) и праздниками вне месяцев (третий элемент месяца) в `campaign.js`; календарь кампании (`B.cal` книги кампании) главнее календаря системы (`calendarOf(sys, campId)`); конструктор — `cal-edit.js`.

## Стол игрока, направление взгляда, звуки (0.038h)

- Стол игрока в главном окне (`TS.netp`): `Table.openNet(el)` ждет стол ведущего (`api.netTableLast`, затем `onNetTable`), `netTake(p)` распаковывает сцену, `TS.netBase` — снимок своих токенов. Интерфейс тот же, что у ведущего, с `TS.player = true`; инструменты ведущего скрыты CSS `.tb.netp`, щелчки — по списку `NETP_OK` (`table-events.js`), вкладки правой панели — `NETP_TABS` (`table-side.js`). Свой токен — `netOwn(t)` из `table-state.js` (персонаж игрока с правом `move` или токен партии с правом `party`).
- `save()` у игрока — `netSave()`: разница своих токенов с `TS.netBase` по `NET_FIELDS` уходит ведущему `net:patch`; ведущий (`applyPatch` в `net.js`) берет только `PATCH_FIELDS`, ход — через `stepTo`/`stepOff`. Урон по чужому токену — при разрешении `dmg` («Урон по целям»), иначе всплывающее «Применить» у ведущего. «Закончить ход» — `net:turn` (только когда ходит свой токен).
- Направление взгляда — `table-facing.js` (`Facing`): `t.face` в градусах (0 — вверх, по часовой); дуги: перед до 60°, бок до 120°, дальше тыл; поле зрения — 60° в обе стороны, Периферийное зрение — 120°, Зрение 360° — круг (черты по названию или `t.pv`/`t.v360`). Ctrl+колесико поворачивает (шаг 60° на гексах, 45° на клетках; игрок — свои токены, через `api.netMove` с `face`), перетаскивание поворачивает по ходу (`sc.faceMove`, Alt — без поворота). `Facing.defense` и `Facing.offense` в `attack.js`: B390 (сбоку −2 к защите, щит только со своей стороны), B391 (со спины без защиты; Периферийное — −2; 360° — без штрафа, но парирование −2 и без блока), B388–389 (удар вслепую −5, навык не выше 9; стрельба вслепую −10). Зрение (`seerLayer` в `table-vision.js`) режет круг клином `Facing.wedge`, если у сцены `faceVis`. Сектора рисует `table-draw.js` у выбранного токена или у всех (`sc.faceAll`). Настройки сцены — «Направление взгляда» в `table-panels.js` (`facing`, `faceVis`, `faceMove`, `faceAll`).
- Звуки приложения — `app/assets/sfx` (источники и лицензии — `CREDITS.txt`, исходники и таблица соответствия — `design/sfx`). `sfx(файл, громкость, ключ)` в `util-base.js` молчит, если ключ выключен в «Удобствах» (`diceSnd`, `failSnd`, `clickSnd`, `reloadSnd`, `shotSnd`) или приложение под webdriver. Вид оружия — `Ammo.gunKind` по названию; звуки — `SFX_SHOT`, `SFX_SWING`, `SFX_RELOAD`; заклинания — `Ammo.SPELLS` (вид, образец названия, файл; огонь, молния, лед, вода, земля, воздух, тайная сила, святая и темная магия), `Ammo.spellSfx(заголовок броска)` в `util-dice.js` для бросков не-атак.
- Саундпад (`sound.js`, `pad()`): группы `GROUPS` (эмбиент, холодное и огнестрельное оружие, луки и арбалеты, взрывы, магия, существа, броски и интерфейс, прочее); встроенные звуки — `BUILTIN`, свои эффекты — по полю `fx.cat` (выбор в строке эффекта), наборы обстановки — в «Эмбиенте». Встроенный звук и свой эффект ведущего уходят игрокам (`net:sfx`; свой файл игрок докачивает у ведущего).
- Чат: у записи броска атаки — `dmg` (выражение урона) и кнопка «Урон» (`data-rolldmg`, общий обработчик в `util-dice.js`), если бросок не провален.
- Игрок в сетевой игре: `turnNotice` в `table.js` («Ваш ход», «Вы следующий»), `netTgts` (цели других по нику), `TS.netPend` (стол во время перетаскивания). Сообщения сети: `tgts`, `zone`, `music`, `tableopen`; скрытые броски — заглушка `stub()` в `net-main.js` и `reveal` в `chat.js`. Разрешения игрока: `dmg`, `pull`.
- Музыка ведущего у игроков (`sound.js`): ведущий `netPush()` — что играет (имена файлов, громкость, место в музыке) при каждой смене и сверка раз в 2 с; `net-main.js` хранит `H.music` и шлет новому игроку; у игрока `netApply()` и `netFx()` с его громкостью, панель `netPanel()` во вкладке «Звук» (`mountMusic` при `TS.netp`).
- Стол, новое в `table-draw.js`: `bossBar()` (DOM над картой в блоке холста), `drawTurnStart()`, `splats()` (`sc.splat`, `sc.splats`), `reachRings()` (GURPS, `strikeList`), `attachFollow()` (`t.att` — свет, рисунки, токены), уголки целей других (`TS.netTgtsBy`), вспышка попадания у `TS.beam`. `table-player.js`: `hpSeg()` (`sc.hpWords` = `seg`/`segc`). Подсказка у токена — `tipHover()` в `table-input.js` (`sc.tips`).
- Зоны (`table-zones.js`): `act(z, t)` — действие, `fire()` — с задержкой `z.tdelay`, `zonesWhen(kind)` — повод `z.when` (`turn`, `round`, `timer` с `z.tsec`), `zoneClick(id, charId)`; таймер раз в секунду в `table.js`, ход и раунд — из `turn.js`. Погода по календарю — `autoWeather()` в `table-sky.js` (`sc.autoWx`, доли — ориентир для игры, не правило). Пропуск времени — `T.travel.addHours`.
- После боя — `afterBattle()` в `table-events.js` (Qol `afterBattle`; под webdriver только при значении `force`). PF2: действия в начале хода — `notes()` в `turn.js`, продолжительный урон — `turnEnd()`.
- Ровные кнопки: `qol.js` ставит `--dpx` (1 физический пиксель в CSS px), в `style.css` размеры `.x`, `.btn` — `round(…, var(--dpx))`.

## Автоматика боя и устройство по образцу Foundry (0.039f)

- Шина событий — `bus` в `reg.js` (`bus.on(ev, fn)`, `bus.emit(ev, d)`, также `G$.bus`). События: `preDamage` и `damage` (путь урона), `condAdd` и `condRemove` (`conds.js`), `turnStart`, `turnEnd`, `roundStart`, `roundEnd` (`turn.js`, именно в этом порядке: конец хода → конец раунда → начало раунда → начало хода), `combatEnd`, `timePass` (часы сцены `sc.wmin`, минуты; раунд GURPS — 1 с, D&D и PF2 — 6 с).
- `actorOf(t)` (`actor.js`) — одна модель персонажа и статиста: `ch`, `h` (кто держит хиты и состояния), `sys`, `eng`, `gurps`, `name`, `hp()`, `has()`, `save()`. Там же `tokNs(t, имя, начальное, старое_поле)` и `tokNsSet` — данные модуля на токене в `t.mod.<имя>` (как `flags` в Foundry); старое поле в корне переносится при первом обращении. Сейчас там `turn` (учет хода) и `tgts` (цели по ходам). Поля, которые ходят по сети патчами (`PATCH_FIELDS` в `net.js` и `NET_FIELDS` в `table.js`: `aimAt`, `tshots` и др.), остаются в корне — их читают уже вышедшие версии у игроков.
- Единый путь урона — `injure(t, inj, o)` в `table-panels.js` (`T.injure`): `preDamage` → хиты → шок и пороги GURPS (`GURPS4.shock`, `afterHurt`), статисты ниже 0 в сценах GURPS и АвПП, `autoDown` → `damage` → всплывающее число (`table-float.js`, `sc._flt`, в снимок не входит). Через него идут атака, взрывы и осколки, зоны, `/hp`, урон из чата.
- Раны GURPS (`gurps-combat.js`): `GURPS4.hurt(S, d, n, kind)` возвращает строки последствий для чата; `hpEffects`, `turnChecks` (броски сознания и жизни в начале хода), `stunChecks`, `berserkCR`, `limits` (пределы атрибутов B14–17 для желтого и красного в листе) и `thresholds` (таблица ран). Расчет `calc()` читает состояния `reeling`, `tired`, `berserk`.
- Сроки состояний (`conds.js`): `c.dur = { n, unit: turn|round|min|hour|combat, until: start|end, who: self|src, src, exp, now }`, `c.off` — приостановлено (`has()` и `fx()` его не видят). `Conds.setDur`, `durText`, `turnEvent`, `timePass`, `combatEnd` («Закончить бой» переводит ходы в минуты и снимает только боевые).
- Откат хода — снимки сцены в `turn.js` (`snapAll`, `restore`, `Turn.back`), кнопка «Ход назад».
- Учет действий за ход — `turn-act.js` (`TurnAct.ta(t)`, `parryPen`, `canBlock`, `canRetreat`, `count`); сброс на `turnStart` у всей группы с общей инициативой; защиты (`dmg-apply.js` `defOptions`) и атака (`attack.js`) его читают.
- Команды — `commands.js` (`Commands.run`, `find`, `help`): таблица `[имена, справка, обработчик]`; чат сначала разбирает свои (`/r`, `/g`, `/me`, `/w`…), строка стола — сначала реестр; несколько строк — по очереди (`/wait`).
- Ссылки-броски в текстах — сканер в `util-dice.js`: `[[/r выражение|подпись]]` и `[[имя ±N]]` (`otfRun`: атрибут, защита, навык или заклинание персонажа из `Basket.charFor()`), `[[+N подпись]]` — в корзину.
- Проверка страха — `gurps-fright.js` (`Fright.check`, `open`; таблица B360–361 своими словами).
- Эффекты заклинаний — `spell-fx.js` (`spellFx` распознает направленное заклинание и стихию, `play` от токена к токену через `T.vfxFire`, `fromRoll` после успешного броска).
- Сохранения на компьютер — `save-dirs.js` (`SaveDirs.where(kind, o)` → `{ kind, camp, sub }`) и `main.js` (`SAVE_KINDS`, `saveCfg`, `savePath`; IPC `save:cfg`, `save:pick`, `save:open`). Путь: корень (по умолчанию Документы\VTT Workshop) → кампания или «Общее» → вид файла → группа. Все окна «Сохранить» получают `where`.
- Сеть: `sendTable` в `net-main.js` у каждого игрока помнит отправленное (`c.tv`, `c.tRest`, `c.tTok`); если поменялись только токены — сообщение `tdiff` (`base`, `v`, `up`, `del`, `ord`, `big`), клиент собирает полную сцену и дальше все как раньше (`net:table`, `table:data`). Не сошлась версия — `req` с `op: 'table'`. Счетчики — `netStatus().client.tbl`.

## Состояния токенов работают числами (0.042b)

- Поправки к броскам GURPS — `Conds.gurps(h, kind, attr)`, причина текстом — `Conds.gurpsWhy` (строка «Состояния» в окне броска). Позы не складываются (берется худшая), остальные штрафы складываются.
- Ход GURPS: `GURPS4.calc` считает `moveFull` (раны, усталость, нагрузка) и `move` (еще и поза: пригнувшись ×2/3, колени и ползком ×1/3, лежа 1, сидя и оглушен 0, спринт +20%); `movePost` — причина текстом. `defOf` отдает все три поля, `moveLimit` в `table-input.js` — предел за ход (шаг считается от `moveFull`).
- Зрение: `sightOf` в `table-vision.js` у ослепленного токена (`blind`, `blinded`) возвращает `{ dark: 0, range: свой круг, blind: true }`; ключ кэша слоя зрения содержит дальность, поэтому пересчет идет сам.
- D&D и PF2e: предел хода от состояний — в `moveLimit` (лежа — вдвое меньше, скорость 0, PF2e не перемещаются); штрафы PF2e — `fx.pen` в `conds.js`.

## Заклинания в бою, окно персонажа, значок синхронизации (0.039g)

- `spell-dmg.js`: таблица `TABLE` боевых заклинаний (вид — снаряд `missile`, струя `jet`, касание `melee`; кости за единицу энергии, тип, дальность, точность, цена). `spellDmg(s)` — запись по имени (своя `s.sdmg` важнее), снаряд без записи — 1d за энергию (B240); `dmgFor(info, energy)` — кости по вложенной энергии; `costCut(lvl)` — снижение цены (B236). Ссылки на страницы книг — в `ref`.
- `spell-cast.js`: `controls(S, c, s, idx)` — строка заклинания (поле энергии `data-en`, бросок сотворения, бросок атаки, кнопка ресурса `data-gspend`); `prep(spec, scope)` на клик по `data-wroll` подставляет энергию, урон и цену; `after(spec, verdict)` после броска списывает ресурс: ЕУ через `GURPS4.hurt(…, 'fp')` или счетчик `d.res` по имени; `s.spend = { res, n }` хранит выбор. Для техник и умений тот же путь (`spell: 1, tech: 1`). `winHtml` — блок окна персонажа.
- `quick-more.js`: разделы окна персонажа GURPS и АвПП (чувства, парирование и блок, навыки с поиском, ресурсы, заряды); `charOf(id)` в `Quick` отдает персонажа окна, чтобы списание шло в тот же объект.
- `quick-side.js` (14.12.2026): боковой быстрый лист (Ctrl+B) по блокам — «Ресурсы» (ЕЖ, ЕУ, все `D.res`), «Состояния», «Бой» (маневр, защиты, атаки `atkHTML` из `quick.js`), «Атрибуты и чувства», «Навыки» (поиск, ★ закрепление `cfg.pins`), «Заклинания» (`SpellCast.winHtml`/`SpellCast5.winHtml` без внешнего `<details>`), «Снаряжение» (`wvMoney`, `wvLoad`, заряды из `QuickMore.parts`), «Последние броски» (событие `vtt-roll` по имени), «Заметки» (текст «Заметки» в `c.texts`, с оформлением — только просмотр), «Переходы». У D&D и PF2e блоки собираются из разделов `<h4>` вида движка (`E.quick`). Набор, порядок и свернутые блоки — `localStorage` `vtt:qside`. Обновление после правки — `QSide.patch`: заменяются только блоки с изменившейся разметкой, блок с полем в фокусе не трогается. FoM2 — прежний вид `fomBody`. Проверка `qsd1`.
- Двойной щелчок по токену (`table-input.js`): `pointerdown` не считает щелчки, поэтому отметка времени и токена в `TS._lastTok`.
- Значок синхронизации: `syncMark(kind, text)` в `util-base.js` (kind: `ok`, `bad`, `busy`) ставит кнопку `#syncDot` первой в шапке; `saved()` в `app.js` и `netNote()` в `net.js` теперь только отмечают его. `#saved` и `#netNotes` скрыты. Ошибка записи листа — красный значок.

## Библиотека заклинаний и выбор для АвПП (0.039h)

- `spells-plant.json` (в `app/systems/gurps4/lib`) дописывается к библиотеке GCS при загрузке (`engine-gurps.js`, `lib()`), одно имя — одна запись; у АвПП та же библиотека (`libFrom: gurps4`). Поля как у GCS плюс `ru` (русское имя, его берет `ruName`) и `text` (пересказ). Файл собирает `tools/plant-build.py` из таблицы в самом скрипте.
- Лавка GURPS и АвПП (компендиум, «Предметы»): строка `.cp-gear` — «Оружие» (класс по умению первого режима), «Хват» (СЛ с † и ‡), «Доспех» (материал: `mat` у вещи АвПП, `rules.gurpsEquip.mat` у вещи GURPS), «Часть тела» (по `dr.loc`); вид вещи считает `gurps-gear-kind.js` (`gearOf(raw, S)`, кэш в WeakMap). Дубли вещей GURPS и АвПП сводит `tools/avpp-shop-dedupe.js` (убирает из `keep`, пишет `alias`), отчет — `notes/avpp-shop-dedupe.md`.
- Фильтры заклинаний в компендиуме (`rules-compendium.js`): метаданные `meta(e)` — `col`, `scl`, `df`; «Требования» считает `preOk(e)` через `GURPS4.spellPre` для открытого персонажа.
- `avpp-pick.js` (`AvPick.open({ S, d, set, cur, done })`): окно тотема (по одному стартовому на стихию из `rules.startTotem`) и окно заклинания (список `classSpells(S, d).ok`, по школам, требования `spellPre`). Мастер (`wizard-gurps.js`, кнопка `data-avpickopen`) пишет выбор в `d.origin.pick[i]` и вызывает `applyOrigin`, как прежний список.
- Уровни Дарованной силы Друида для Plant Spells — `learn.need` в `avpp.json`.
- Запас сил (`reservesOf`, `syncReserves` в `engine-gurps.js`): счетчики в `d.res` с пометкой `rsv`; общие ЕУ (`calc().fp`) от черты не растут. Пулы заклинаний — `spell-cast.js` (`resOf`: s.spend → ресурс пула → запас класса → ЕУ; `poolsDialog`, `poolSel`). Дополнения библиотеки GCS — `spells-plant.json`, `skills-extra.json`, `traits-extra.json` (loader в `lib()`).
- Профессии АвПП: поле `tools` (названия предметов) в данных; `avpp-craft.js` `toolKey` — без инструментов профессии −5.
- Окна подбора заклинаний: `spell-browse.js` (GURPS, АвПП; `SpellBrowse.open({ S, c|d, mode: 'add'|'pick', set, pool, cur, done, after, close })`) и `spell-browse-d20.js` (D&D, PF2e; `SpellBrowse5.open({ S, c, kind: 'dnd'|'pf2' })`). Общие названия школ и видов — `spell-cols.js`. Доступность — `classSpells(S, d).ok` и наличие магической черты; требования — `GURPS4.spellPre`.
- Справочник мира на столе: `table-ref.js` (вкладка «Справочник» в `table-side.js`), страницы читаются через `Lore.read`, комплект системы ставится `Lore.stdBook`; вкладка перерисовывается при каждом `render('comp')`.
- Мастерская и библиотека: `gurps-workshop.js` `cacheLib()` пишет записи мастерской в kv `gurps-lib-gcs` (формат GCS, `src: 'W'`, `replaces: []`), `engine-gurps.js` `lib()` подмешивает их первыми; `GURPS4.applyReplace(d, key, entry)` вызывают `GURPS4.take`, окно подбора и мастер.
- 0.040a. Стол: `ongoing.js` (продолжающийся урон на состоянии, концентрация, смерть D&D; подписывается на `turnStart` и `damage` в `bus`), `light-fx.js` + `table-vision.js` (`lightLvl`, `lookAt`: освещенность и зрение для модификаторов атаки; цветовой фильтр в `table-draw.js`), `roll-fx.js` (исход броска → класс и значок, событие `vtt-roll` с полем `crit`). Окна: `win-dock.js` — ядро «окно ↔ вкладка» с `WinDock.register` и адаптерами в `win-dock-adapters.js`; `lore-win.js` — запись лора окном (`Lore.openWindow`). Карты: `map-nest.js` хранит связи `child`/`parent` в данных карты, `map-nest-table.js` — «+»/«−» на столе, сцена помечена `mapId`. Лавка: `cart.js` — единая корзина, выдача предметов остается за прежними путями покупки каждой системы. Палитра фона: `setBg(img, dim, pal)` подставляет `*-cold.webp` рядом с оригиналом (`tools/bg-cold.py`), для автофона листа ключ в `GURPS4.sheetBg`. Значки расходников: `consumableArt` в `engine-gurps.js` (вид × ступень → файл `<вид>-<1..4>.webp`) главнее собственных значков предметов.


## Ревизия интерфейса 0.043a: флаги вместо `:has()`, окна, доступность

- `app/ui-flags.js` — замена CSS `:has()` (дорог при каждой вставке в большой DOM): наблюдатель `MutationObserver` ставит классы-флаги. `PAGE` — условия для всей страницы (классы `f-*` на `body`/`main`, `h-*` на `html`), `NODE` — для блоков (`[селектор блока, класс, селектор внутри]`). `Flags.scan(root)` размечает готовое поддерево сразу (вызывается после перерисовки листа в `app.js` и при выгрузке листа в `sheet-export.js`). Новое правило вида `A:has(B)` записывается строкой в `NODE` и классом в CSS.
- Окна (`util-base.js`): `dlgOpen(слой, окно, {label, alert, back})` — роль `dialog`/`alertdialog`, `aria-modal`, имя по заголовку, Tab по кругу в верхнем окне, фон (`header.top`, `#view`) получает `inert`; `dlgClose(слой, back)` — снятие из стопки и возврат фокуса; окно, убранное мимо этих функций, замечает наблюдатель. На время перетаскивания из окна (`dragstart` внутри окна) `inert` с фона снимается (`dlgDrag`), иначе фон не принимает `drop`. `Modal.open` (`app/modal.js`), `askOk`, `askText` идут через них.
- `toastUndo` («Вернуть»): перехват Ctrl+Z снимается при смене экрана (`body.dataset.view`), чтобы не отменять чужое действие.
- Стили ревизии 0.043a (прежде `ux-0043-table.css`, `ux-0043-screens.css`, `ux-0043-a11y.css`) с 13.12.2026 разложены по экранам вместе со стилями 0.039: `ux-common.css`, `ux-roll.css`, `ux-sheet.css`, `ux-sheet-gurps.css`, `ux-sheet-dnd-pf2.css`, `ux-table.css`, `ux-net.css`, `ux-screens.css`. Цвета исходов — только `--bad`/`--ok` темы.
- `app/wizard-common.js` — общие части мастеров создания всех систем; `app/gurps-def.js` — активные защиты GURPS (`GURPS4.defenses`) для атаки, урона и стола.

## Свои книги GURPS: ссылки на страницы (`books.js`)

- Книги — платные PDF правообладателей: в приложение, сборку и проект не входят. Пользователь указывает свои файлы (или папку — подбор по имени), в kv `books` хранится только `{ КОД: { path, off } }` (тот же вид, что был у кнопок «Открыть B…» в компендиуме). Без книг все работает как раньше.
- Реестр `Books.LIST`: B, MA, M, PS, MC и русские «GURPS 4е» (`B-ru`), «Магия» (`M-ru`). Сдвиг по умолчанию — по файлам автора (сверка номеров страниц через pypdf): B +10 (Revised), MA +1, M +1, PS 0, MC 0, «Магия» +1, «GURPS 4е» `1; 337=3` (с с. 337 сдвиг 3). `Books.pdfPage(k, page)`.
- `Books.parse(text, ctx)` и `Books.linkify(root, ctx)` (TreeWalker по текстовым узлам; поля ввода, код, кнопки и ссылки не трогаются; книга для «с. N» без названия — `ctx` или `data-bk` предка), `Books.refHtml(ref)` для поля reference. Щелчок по `[data-bkref]` ловится на документе в фазе захвата: не сворачивает заголовки шпаргалки и не закрывает окно правки.
- Где ссылки: шпаргалка GURPS (`cheat.js`, после сборки окна), шапка окна правки записи (`gurps-edit.js`), «Бросок по умолчанию» (`sheet-gurps.js`), кнопки «Открыть B…» в карточке компендиума. Настройки — раздел «Книги GURPS» (`settingsHtml`/`settingsMount`). Стили — `app/css/books.css`.
- `main.js`: `book:pick`, `book:pickDir` (PDF в папке до двух уровней), `book:exists`, `book:open` — окно `BrowserWindow` со встроенным просмотрщиком (`plugins: true`), одно на файл (`BOOKW`); новая страница — `?n=…#page=N` (одной смены `#page` просмотрщику мало). Для проверок `VTT_TEST_BOOK`, `VTT_TEST_BOOKDIR` вместо окон выбора. Заглушка `api.js`: адрес http(s) открывается вкладкой, последний вызов — `api.bookLast`.

## Рабочее место ведущего и записки партии (0.046, план `notes/gm-workspace-plan.md`)

- Общий редактор — `rich-edit.js` (`RichEdit`). Редактор — обычный `contenteditable` с классом `rx`; что можно, задает `data-rx` (`sec` — секрет, `img`, `link` — `[[ссылка]]`, `at` — упоминание), книга для «@» — `data-rx-book`. Обработчики — на весь документ (ввод в фазе захвата, клавиши на `window` в захвате, щелчки, правая кнопка, выделение); каждая правка кончается событием `input` на редакторе, поэтому хозяин сохраняет текст как при наборе. Блоки ставятся DOM-кодом (`placeBlock`, `toList`), не `execCommand('insertHTML')`: Chrome вкладывает таблицу и список внутрь `<p>`. Стили — `css/rich-edit.css` (подключает сам модуль, только переменные темы).
- Разметка: чек-лист `ul.rx-chk > li[data-chk="0|1"]` (галочка в чтении — событие `rx-check {i, on}`, лор пишет ее через `Secrets.expand/store`); таблица `table.rx-tbl` с `thead` и `colgroup` (ширины в `style` у `col`); блок `details.rx-tog > summary + div.rx-tg-b`; выноска `div.rx-call`; упоминание `span.rx-at[contenteditable=false][data-at="c:<персонаж>|s:<сцена>|p:<книга>/<страница>"]` (щелчок открывает лист, сцену или страницу; «Ссылаются сюда» учитывает и его). Секрет в ячейке таблицы или пункте списка — `Secrets.toggle` берет только содержимое ячейки.
- `RichEdit.toMd(html, base)` — Markdown с таблицами, `- [ ]`/`- [x]`, нумерацией, `<details>`; заголовок `hN` → `#` × (N + base). `plainOf` — простой текст, `fromText` — абзацы из простого текста (журнал игрока до 0.046: запись с одним `text` показывается абзацами; поле `tx` — текст на момент последней правки в редакторе, чтобы правка старым виджетом журнала не терялась).
- Где: страницы и окно записи лора, итоги сессии хроники, заметки экрана ведущего (`c.html`, `c.text = plainOf`), журнал игрока (`campaign.js`), записки партии.
- Лор (шаг 2): «+» у ветки (`.lr-add`, `data-lnpin`), перетаскивание по зонам строки (`drop-up`/`drop-in`/`drop-dn`, в свою ветку нельзя), шаблоны `TPL` (НИП, Локация, Сессия; свои — `b.tpls`, «Сохранить как шаблон»; у пустой страницы шаблон типа подставляется сам), таблица страниц `st.tbl` (`tableHTML`: поля типа, метки, дата; сортировка, фильтр, правка в ячейке), вложения `p.files = [{ n, ref: 'vttfile://f/<sha1>.<вид>', size }]` — `main.js` `file:add` копирует файл в `userData/files` (виды без программ и html, до 64 МБ), `file:open` открывает только оттуда; ручная резервная копия кладет упомянутые файлы в `out.files` и при восстановлении дописывает недостающие. Игрокам (решение автора 12.12.2026) уходят только вложения видимых им страниц и записок: `playersBook` и `PNotes.forNet` кладут список `files` (имя, ссылка, размер) только у страниц без «Только ведущему» и у записок с правом `see`; корзина и закрытые секреты не уходят. Файл игрок берет по HTTP `/file/<имя>?k=<ключ>`: ключ соединения `ftok` выдается в приветствии `welcome`, ведущий (`net-main.js` `filesFor(c)`) при каждом запросе заново собирает разрешенные имена из `H.lore` и видимых этому игроку записок — после смены прав файл не отдается (404, как нет файла). У игрока `file:open` докачивает недостающее в `userData/files` (`NET.fetchAsset('file', …)`, до 64 МБ), скачанное открывается и без связи. В окне записки вложения — кнопками `data-pnfile`.
- Записки партии — `party-notes.js` (`PNotes`): страницы книги кампании в разделе «Записки партии» с полями `own = { by, byKey?, see, edit }`, `rev`, `rh`, `nk` ('note' | 'journal', записки журнала — через `parent`). `by` — ник владельца ('' — ведущий), `byKey` — ключ приложения владельца (ник можно сменить, ключ — нет); `see`: 'all' | 'own' (ведущий и владелец) | [ники]; `edit`: 'own' | 'all' (все, кто видит) | [ники]. `rev` растет при каждой правке; `rh` — отпечаток содержания: правка ведущего в «Лоре» тоже повышает `rev` (`bump` при рассылке).
- Путь: окно ведущего (`net.js` `notesTick` после `netLore`) отдает все записки главному процессу (`net:notes`); `net-main.js` (`notesFor`) каждому игроку шлет только видимые ему, белым списком полей, без `byKey`. Страницы с `own` в лор игрокам не уходят вовсе (`playersBook`), справочник мира на столе и `Lore.resolve` и `Lore.read` для игроков их не показывают. Запрос игрока `req op 'note'` (`new | put | own | del`): повтор по тому же id — прежний ответ; затем проверка видимости, права правки, владельца (по ключу, если он есть) и `rev`; при расхождении — сначала свежий список, потом отказ `code: 'conflict'`. Окно ведущего (`PNotes.apply`) проверяет еще раз, чистит разметку игрока (`noteClean`: без стилей, полей ввода, кнопок, классы только `rx-*`, data-* только `chk`, `at`, `secret`) и пишет. Открытое у ведущего окно этой записки получает новую версию, его несохраненный текст — ниже.
- У игрока: копия в kv `net:notes` (без связи — только чтение, `copyPanel`), черновик неотправленной правки — kv `net:notes:drafts` (возвращается при открытии записки). При конфликте к свежей версии дописываются только свои блоки, которых в ней нет (`mergeMine`).
- Корзина ведущего: удаленная записка (запрос игрока `del`, «Удалить» в окне записки, удаление страницы-записки в «Лоре») уходит в `B.notesTrash` (книга кампании, до 200 записей, у записи `del = { at, by }`). Рассылка берет только `B.pages`, поэтому корзина игрокам не уходит. «Корзина (N)» на вкладке «Журналы» у ведущего: «Вернуть» (`PNotes.restore`: прежние права и текст, `rev` + 1, журнал-родитель — если он еще есть) и «Удалить насовсем».
- Прежний виджет «Журнал» листа (`sheet-widgets.js`, блок `fom2.journal` своих макетов) — тот же редактор, что журнал игрока: `Campaign.jEd`, сохраняет `Campaign.onInput` (`html`, `text`, `tx`).
- Стол: вкладка «Журналы» (`table-side.js`) — у ведущего прежние записи кампании и раздел «Записки партии»; у сетевого игрока — только записки (`NETP_TABS`). Окно записки `.qwin.pn-win`, окно прав `.mdl.pn-own`; у ведущего «В лор кампании» делает записку обычной страницей.

## Доделка аудита 4 (13.12.2026)

- Признаки систем: синхронный список систем `SysMeta` в `sys-ui.js` (приходит из `api.sysList` при запуске, `Sys.boot()` в `app.js`; до прихода — `Sys.peek`). Помощники: `gurpsy(id)` — система на движке GURPS, `capOf(id, k)` и `chCap(ch, k)` — признак из `system.json` → `caps`, `sysWith(k)`, `gurpsSystems()`, `sysOfLore(std)`. Лор системы — `lore` и `loreRef` в `system.json`. Сравнения `=== 'avpp'` и `['gurps4','avpp'].includes(…)` в коде больше не пишем.
- Главный процесс по частям: `main.js` + `main-backup.js` (копии), `main-books.js` (книги GURPS), `main-update.js` (обновление), `main-icons.js` (значки), `main-packs.js` (`asset:json`, пакеты). Сеть: `net-main.js` + `net-wire.js` (сжатие, счетчики), `net-tunnel.js`, `net-client.js`, `net-table.js`. Резка — `tools/split-inner-cjs.js` (фабрика `make<Имя>(X)`, как `split-inner.js`). Оба резчика отказываются резать кусок, где есть своя переменная `X`.
- Движок GURPS по частям: `engine-gurps.js` (расчеты) + `gurps-lib.js` (`makeLib`: загрузка библиотеки, поправки, связь зелий Алхимии с рецептами — у зелья `recipe`, у техники `makes`), `gurps-art.js` (`makeArt`: значки и арты записей), `gurps-names.js` (чистые словари: типы урона `DMG_RU`, коды урона в тексте, режимы атаки, пол, служебные метки `svcTag`; движок отдает их же через `Object.assign`).
- Лист GURPS по частям: `sheet-gurps.js` + `sheet-gurps-skills.js` (навыки и техники), `sheet-gurps-magic.js` (заклинания), `sheet-gurps-defense.js` (защиты и атаки), `sheet-gurps-equip.js` (снаряжение, автовкладки, кукла брони).
- Список модулей `index.html` собирает `tools/modules.js` (`npm run modules`): по импортам, прежний порядок сохраняется, новый модуль — перед первым, кто его импортирует. `deps` сверяет список.
- Символы Картографа — `app/assets/mapmaker/sprites.json` (`{ id: [название, раздел, тело SVG] }`), грузятся при подключении `mapmaker.js` (ожидание на уровне модуля); пишет их `tools/icon-open.js`.
- Стили ревизий 0.039 и 0.043 разложены по экранам: `ux-common.css` (общее, окна, ползунки, раскраски, доступность), `ux-roll.css` (броски и чат), `ux-sheet.css` (лист всех систем), `ux-sheet-gurps.css`, `ux-sheet-dnd-pf2.css`, `ux-table.css` (стол, трекер, Картограф, журнал мира), `ux-net.css`, `ux-screens.css` (главная, «Создание», компендиум, экспорт, тур). Проверка перекладки — `tools/tests/css-same.js` (вычисленные стили всех элементов 24 экранов до и после).
- Категории D&D: `DND.catPath(cats)` — раздел и подраздел («Оружие / Воинское ближнего боя») для компендиума; метки SRD в данных остаются (по ним владение).
- Чистые расчеты без браузера: `tools/tests/calc-node.js` (`npm run calc`).

## Общее меню и вид меню (`app-menu.js`, 13–14.12.2026)
- `G$.MainMenu`: 7 разделов (Персонаж, Персонажи, Стол, Мир, Компендиум, Инструменты, Сеть) и их подразделы (`subsOf`) — каждый ведет в то, что уже есть (экран, вкладка листа или стола, раздел лора, окно); своих функций у меню нет. Игрок в сетевой игре видит урезанный набор.
- Вид меню (`Qol` `uiMode`): «А» — полоса разделов (`bar`, по умолчанию): `nav#mnuBar` в шапке, вторая строка `#mnuRow2` внутри `.top` (подразделы, перенесенный `#topAct`, сводка персонажа), на узком экране — `nav#mnuBnav` из 5 кнопок внизу. «Б» — меню поверх экрана (`tab`): кнопка «Меню» (`#menuBtn`). Клавиша Tab открывает меню поверх экрана при обоих видах. «Старого интерфейса» нет (убран 22.12.2026).
- Главная — то же меню на месте (`homeHtml`): «Персонажи» со списком и вкладками кампаний, «Компендиум» и «Инструменты» — плитки подразделов, остальные разделы сразу открывают свой экран. Подраздел «Сети» открывает только свою часть экрана (`state.netPart` → `.net[data-part]` в `net.js`).
- Полоса следит за экраном без правок `app.js`: наблюдатель за `#crumbs`, `#topAct`, `body[data-view]` и событие шины `char`. Кнопки разделов полосы несут `data-mnuhsec`, подразделы-вкладки листа — `data-tab`, как прежние кнопки шапки.
- Цвет выбранного раздела — акцент оформления (`window.uiLook.getAcc()`, золото по умолчанию): `Qol.apply` ставит `body[data-mnuc='gold']` и перекрашивает по событию `ui-look`. Подписи разделов и подразделов — обычным регистром.
- Счетчики — только из готовых чисел: замечания «Создания» (`Rules.pending`), число персонажей (`api.charList`), записи разделов лора. Стили — `css/ux-menu.css` (префикс `mnu-`), цвета — `assets/tokens/menu.css`. Проверка `mnu1`.

## Шапка, клавиши, «Подготовка» (`app-menu.js`, `hotkeys.js`, `prep.js`, 14.12.2026)
- Строка поиска в шапке (`form#hdrSearch.mnu-q`, `input#hdrQ`, оба вида меню): Enter, лупа `#compBtn` внутри строки и Ctrl+Q открывают компендиум с набранным текстом (`MainMenu.hdrQ()` отдает и очищает поле; `rules.js` зовет `compendium(hdrQ())`). На узком экране и в «Старом интерфейсе» строки нет, остается лупа. Проверка `hq1`.
- Кнопки экрана в шапке (`#topAct`) — одной строкой (`barFit`, `body.ui-fit`, оба вида меню): по очереди строка поиска сжимается до лупы (класс `ic`), сводка персонажа ужимается (только полоса разделов), вкладки и кнопки становятся значками (`ta-ic`), лишнее уходит в «⋯» (`Bar.more`, `.mnu-ovh`) сразу за `#topAct`. Пересчет — наблюдатели размера и состава шапки. Проверка `hfit1`.
- `app/hotkeys.js`: клавиши персонажа по `e.code` (не зависят от раскладки) — I инвентарь, K профессии, J журнал, Y навыки, P заклинания; не срабатывают в полях ввода и при открытых окнах. Метка на столе — G (`table-input.js`). Список клавиш — `HOTKEYS` в `settings.js`. Проверка `key5`.
- `app/prep.js` (`G$.Prep`): «Подготовка» — стол кампании без сервера (`Prep.camp()`, `Prep.on()`, событие `prep-camp`); в крошках стола — «Подготовка». Хранилища столов кампаний — «Данные», `table-c-<кампания>` и `tableMooks-c-<кампания>`.

## Подсказки (`ui-tip.js`, 14.12.2026)
- Решение автора: у кнопки с видимой подписью подсказка не повторяет подпись; подсказка — только у значков без подписи и у неочевидного (расчет «было N: …», причина недоступности, что пропадет). Один вид: `data-tip`, появляется через 1 с наведения или сразу при фокусе с клавиатуры, уходит при уходе курсора, щелчке, прокрутке и Esc.
- `UiTip.adopt` переводит `title` кнопок-значков (до 3 знаков текста) в `data-tip` и ставит `aria-label`; `UiTip.rowTitles` снимает системные `title` в строках записей. Элементы управления (`UiTip.owns`) — плашка `ui-tip.js`; описания в строках и ячейках — плашка `ui-common.js` сразу, тем же видом `.kb-tip.ui-tip`. Своей плашки фокуса в `app.js` больше нет; `app.js` дает значкам «×», «‹», «›» имя и `data-tip`, «−» и «+» — только `aria-label`.
- `tools/titles.js` — часть `lint`: новый `title` у элемента с подписью не пропускается (прежние — `tools/titles.json`); `--report`, `--write` — перевод по правилам скрипта. Красная подсветка «×» (`style.css`) держится и на `title^="Удалить"`, и на `data-tip^="Удалить"`. Проверки `tip1`, `dsc1`.

## Плавающие окна (`win-float.js`, `win-float-adapters.js`, 14.12.2026)
- Один механизм для всех плавающих окон: `WinFloat.register({ name, sel, head, key, camp, min, modal, dock, edges, match, onBox })`. Наблюдатель за страницей находит окна по `sel` (и `match`), ставит `.wf`, ручку угла `.wf-grip` (отдельный узел в `body`) и восстанавливает место и размер.
- Перетаскивание за заголовок (`head` — селектор или функция; порог 3 px), размер за любой край и угол (зона края 7 px, угла 16 px), курсоры Windows через класс `html.wf-cur-<сторона>`, `wf-busy` на время перетаскивания. Перехват — `pointerdown` в фазе захвата: свое перетаскивание окна не запускается; WinDock (`win-dock.js`) видит те же события и прикрепляет окно вкладкой.
- `pin()` переводит окно на `position: fixed`, `left/top` и сохраняет текущие ширину и высоту (окно с размером через `right/bottom` не сжимается). Окно держится ниже шапки (`header.top`) и выше `#mnuBnav`, пересчет — при смене размера окна приложения, высоты шапки и события `ui-look`. Боковая панель (`dock: 'right'`, лавка `#cpSide`) не двигается, меняется только ширина за левый край (`--cpside-w`, `body.wf-cpw`).
- Хранение: localStorage `vtt:wf:<ключ>[:кампания]` (`{ x, y, w, h, def }`); у окон стола (`camp: true`) — на кампанию, восстановление по событию `table-camp`. Двойной щелчок по заголовку — размер по умолчанию. Alt+стрелки — место (20 px), Alt+Shift+стрелки — размер. `WinFloat.detach(el)` снимает механизм (чат во вкладке стола).
- Подключены (`win-float-adapters.js`): быстрый лист, книги (`.bf-win`), мини-лист, лор поверх стола, записки партии, справочник мира, окно броска, «Свободный бросок», Компендиум и «Звук» (в затемнении), лавка (ширина), шпаргалка, календарь стола; чат и экран ведущего регистрируют себя сами (`chat.js`, `gmscreen.js`). Стили `css/win-float.css`. Проверка `wf1`.

## Вид оформления (`ui-look.js`, `css/ux-look.css`, 14.12.2026)
- `app/ui-look.js` — обычный (не модульный) скрипт первым в `<body>`: ставит классы до первой отрисовки. `window.uiLook = { LOOKS, get, set, getDeco, setDeco, getAcc, setAcc, apply }`: вид `forged` «Кованый» (по умолчанию), `quiet` «Тихий», `soft` «Мягкий» → `body.look-<вид>`; «Детали оформления» (только у «Кованого») → `body.deco`; акцент `gold` (по умолчанию) или `teal` → `body.acc-teal`. Хранит в localStorage (`vtt:look`, `vtt:lookDeco`, `vtt:lookAcc`), потому что kv приложения читается позже первой отрисовки; после смены шлет событие `ui-look`.
- `app/css/ux-look.css` подключен последним; `prefers-reduced-transparency` учтен в его селекторах; «Старый интерфейс», «Плоское оформление» и фактуры под стеклом убраны 22.12.2026. Цвета — `assets/tokens/look.css`.
- Настройки рисует `qol.js` («Удобства» → «Оформление»: «Вид оформления», «Детали оформления», «Акцент») и зовет только `uiLook.set/setDeco/setAcc`; нет модуля — строк нет. Проверки `look1`, `mnu1`.

## Аудит 8: действия, версия схемы, операции с вещами (22.12.2026)
Отчет — `notes/audit-8-2026-12-22.md`; решения автора: «правим все», «кардинально», ответы на шесть вопросов (22.12.2026).
- Реестр действий (`app/actions.js`, `Act`, из модулей — `G$.Act`). Действие — функция с именем: `Act.add(id, { name, kind, key, when, run })`, `Act.run(id, arg)`, `Act.can(id)`, `Act.list()` (с названием и доступные сейчас — для палитры). Объявляет действие тот модуль, который его выполняет (`home.js` — `char.new`, `char.blank`, `trash`; `ui-common.js` — `shop`, `compendium`, `theme`; `quick.js` — `quick`; `keys.js` — `find`; `app.js` — `help`, `gmscreen`; `side-panel.js` — `sheet.look`); ленивый модуль — через `need()` внутри `run`. Палитра Ctrl+K (`jump.js`) берет общие действия из `Act.list()`, меню, клавиши и стол зовут `Act.run`. Действие само переходит на нужный экран и ждет его отрисовки (`await go(...)`), таймеров и поиска кнопки нет. Главная отдает свои действия при каждой отрисовке (`homeDo` в `home.js`). Ход в бою без кнопки на экране — `T.combatStep('tcnext' | 'tcprev')` (`table-menus.js`): PageDown, PageUp и «Закончить ход» игрока по сети. Нажатия кнопок остались там, где это посредник интерфейса (стрелки по вкладкам, меню «⋯» шапки) и у ленивых модулей (`lazy.js`: первый щелчок загружает модуль и повторяется). Проверка `actr1`.
- Версия схемы данных (`app/char-schema.js`, `Schema`). Три документа: `layout` — макет листа персонажа (номер `c.schema`, шаги `app/tpl-migrate.js`: журнал 0.04, «Очки» под атрибутами, страница «Спутники»), `gurps` — данные GURPS и АвПП (`d.schema`, шаги в конце `gurps-sys.js`: черты шаблона, метки происхождения, навыки класса, названия, деньги ÷10, вес), `party` — общий инвентарь партии (`p.schema`, шаги в `party.js`). Номер — число пройденных шагов; `Schema.up(документ, объект, контекст)` выполняет недостающие по порядку. Шаг: `legacy(o)` — прежний флажок говорит, что шаг уже сделан (только у файла без номера); `ready(ctx)` — данных для шага пока нет (система не загружена или загружена другая): перенос останавливается и повторится; `skip(ctx, o)` — шаг к файлу не относится; `run(o, ctx)`. Новый шаг дописывается в конец, порядок не меняется, своих флажков не заводят. Прежние флажки в файле остаются и ставятся, как раньше: версия до 0.051 по ним понимает, что перенос сделан (иначе она разделила бы деньги АвПП второй раз). Копия до переноса: `char:save` и `data:tx` в `main.js` сравнивают номер файла на диске с номером записи (`schemaKeep`) и один раз кладут прежний файл в `DATA/schema-backup/<id>.s<макет>-<данные>.json`. Расчет GURPS знает систему как текущую (`GURPS4._S`); ее ставит реестр `Sys` при каждом обращении к системе (`use` в `systems.js`), а не только загрузка библиотеки. Сверка встроенных макетов по подписям (`tplMigrate`, `tplMigrateBuiltin`) — не разовые флажки, остается в `app.js`. Не переведены в шаги ленивые преобразования при чтении: явный `worn` (`normWorn`), вкладка `auto:Зелья`, поля токена `ta` → `t.mod`, прежнее общее хранилище стола. Проверка `sch1`.
- Операции с вещами (`util-inv.js`): `Inv.into(L, e, box)` — положить в контейнер (`ok`, `same`, `loop`; надетое снимается), `Inv.out`, `Inv.before(L, e, tg)` — встать перед вещью, `Inv.toBin(L, e, id)` — бросить на раздел, `Inv.remove(L, e)` — убрать (обвесы уходят с вещью, содержимое остается там, где лежал контейнер), `Inv.attach`, `Inv.detach`, `Inv.within`. Они ничего не показывают и не сохраняют: вид рисует, спрашивает, сообщает и сохраняет своим путем (лист — `X.save(true)` и история листа, сумки — `persist` и снимок списка, потому что сумки работают и без открытого листа). Зовут их прежнее «Снаряжение» (`sheet-gurps.js`), вид «Инвентарь» (`sheet-gurps-inv.js`), сумки (`bag-bar.js`), окно правки (`gurps-edit.js`), общий вид D&D и PF2e (`Inv.bind`). Проверки — в `unit.js`.
- «Избранное» (`fav.js`) — единственный механизм своих бросков листа: ярлыки шапки (kv `ui-view` → `pins`, код в `ui-common.js` и `app.js`) убраны, прежние переносятся при запуске (`pinsIn`, версия хранилища `F._v` = 2): ярлык с ключом броска — сразу, без ключа — когда откроют его вкладку листа (`F._pend`, кнопка ищется по подписи; не нашлась — ярлык не переносится). Проверка `pin2`.
- Оформление: «Старый интерфейс», «Плоское оформление» и фактуры под стеклом убраны вместе с классами `body.old-ui`, `body.mat`, `body[data-tex]`. Основа `style.css` (стекло, рисованные рамки) осталась: на ней стоит вид «Дневник», три вида оформления перекрывают ее в `css/ux-look.css`. Сверка стилей при правке CSS: обход `scw1` с `SCW_STYLES=<папка>` пишет вычисленный стиль видимых элементов каждого экрана, `tools/tests/style-diff.js <до> <после>` показывает расхождения (так сверены 1440 и 390 в трех видах и двух темах и «Дневник»). Принятые отличия «Дневника»: у выбранной вкладки вида «Инвентарь» своя золотая черта (прежде ее перекрывало общее правило стекла), у красной кнопки шапки в светлой теме видна ее обводка.
- Обработчики нажатий и сообщений — таблицами (В1). `app/click-table.js`: `clickTable()` дает `on(ключи, обработчик, условие)` и `click(e, b, cx)`; нажатие смотрит только правила ключей `data-*` своей кнопки и правила без ключа, в порядке объявления; обработчик, вернувший `NEXT`, нажатие не взял. Стол: `table-click.js` собирает правила трех файлов (`table-click-scene.js` — сцена и инструменты, `table-click-token.js` — токены и выбранное, `table-click-combat.js` — бой; 116 правил), вход — `onClick` в `table-events.js` (права сетевого игрока, потом таблица); бою обработчики получают третьим аргументом `{ C, afterBattle, rollInit, spread, turnStart }`. Лист GURPS: `sheet-gurps-click.js` (50 правил). Сервер ведущего: `net-msg.js` — `onMsg(m, raw)`: до входа только `hello`, потом пределы частоты и размера, потом `Map` «вид сообщения → обработчик» (16 видов; вид от игрока ищется только в `Map`, не в объекте). Прежние части `onClick_1…7`, `onRootClick_1, 2`, `onMsg_1…3` и знак `NEXT` между ними убраны; порядок правил тот же, что был у веток. По пути: «Вступить сейчас» у сетевого игрока обращалось к данным боя до их чтения (ошибка в консоли вместо хода) — бой читается в начале `onClick`; ветка «смена инструмента закрывает панель „Добавить на сцену“» была недостижима и убрана (панель закрывает общий обработчик `pointerdown`). Мосты `X` (доступ частей к переменным хозяина) остались: это отдельная переделка состояния стола и листа. Проверки таблицы — в `unit.js`.
- Поведение под автопроверкой (С2). `app/env.js`: `Env.test` — страница под управлением Playwright; `Env.off('sound' | 'tour' | 'dice3d' | 'diceFade' | 'stdLore' | 'ownDialogs' | 'battleAsk')` — что под проверкой выключено и каким ключом проверка включает это обратно (список — в самом модуле). В рабочем коде `navigator.webdriver` не читается: правило lint `no-restricted-properties`; длинные модули (`table.js`, `util-dice.js`) берут `G$.Env`.
- Вид вещи (В7). `app/item-kind.js`, `Kind`: щит, доспех, боеприпас, обвес, деньги, медицина, зелье, еда, расходник, сырье, услуга, кольцо, шея, плащ, яд — одно определение для вкладок «Снаряжения» (`Kind.cats`), слотов и разделов вида «Инвентарь», занятых рук (`gurps-hands.js`), прочности (`GURPS4.objSolid`), применения расходников (`item-use.js`: `Kind.food`, `Kind.craft`, `Kind.service`, `Kind.consumable`, `Kind.gearType`) и света предметов D&D и PF2e (`Kind.light`). Порядок признаков: данные записи (поле `kind` у вещей АвПП, режимы атаки, СП, защита щита; второй аргумент — запись с модификаторами `GURPS4.eqx(e)`), метки библиотеки GCS и последняя часть группы АвПП, название — запасной путь для своих вещей без меток. Вся строка группы не читается: «Оружие и доспехи» прежде делала оружие, стрелы и точила «Броней», «Снаряжение и зелья» — кирки зельями. Новый вид вещи или слово в названии — только здесь; сверка с прежними выражениями на библиотеках GURPS и АвПП — в отчете аудита, проверки — в `unit.js` («Вид вещи: …»). Класс оружия, хват и материал для фильтров лавки — по-прежнему `gurps-gear-kind.js`, качество — `gurps-grade.js` (оба по навыкам и меткам, не по названию).
- Персонаж изменился (В9) — один канал, событие шины `char` `{ id, c, why, by }` (`data-io.js`). `Chars.save(c, why)` — запись хозяином (`by: 'save'`: свой экран хозяин перерисует сам, остальным достается свежая копия); `Chars.commit(c, why)` — правка со стороны (окно персонажа, сумки, книга заклинаний, спутники): отметка времени, запись, открытый лист этого персонажа перерисовывается, все виды персонажа получают `by: 'commit'`; `Chars.changed(c, why)` — изменился без записи отсюда (пришел по сети, `by: 'change'`). Слушают: стол (`table.js` — панель и полоски, `table-state.js` — в `TS.chars` та же копия объекта), окна и боковой лист персонажа (`quick.js`), мини-лист, сумки, спутники, книги (`book-frame.js`), история версий, полоса разделов. Прежде каналов было два: событие шины `charSave` и событие страницы `vtt-char`, которое семь мест слали руками после записи; четыре копии «записать, перерисовать лист, оповестить» (`quick.js`, `spell-cast.js`, `bag-bar.js`, `pets.js`) заменила `Chars.commit`. Обработчик шины, вернувший `false`, останавливает остальных (`reg.js`): в слушателях `char` значение не возвращать.
- Группы настроек (В6). Блок страницы «Настройки» называет себя ключом: заголовок `<h2 data-set="ключ">` или `<h3 data-set=…>` (`settings.js`, `qol.js`) либо id подгружаемого раздела; список `MAP` в `settings-ui.js` — «ключ → группа, название, открыт ли». Прежде ключом был текст заголовка: переименовал заголовок — блок молча выпадал из своей группы в «Вид». Блок без строки в `MAP` получает отметку `data-unmapped`, проверка `set1` на ней падает. Раскрытые блоки помнятся по ключу (`vtt:setOpen`); прежние записи по тексту заголовка не читаются, блоки открываются по умолчанию.
- Картограф (В1, продолжение): нажатия и поля боковой панели — две таблицы в `mapmaker-events.js` (`K` — кнопки, `F` — поля; `click-table.js`) вместо цепочек из 37 и 15 `if`; условие сложнее «ключ есть» — первой строкой обработчика с `return NEXT`.
- Страница изменилась — событие шины `dom` (В4, вторая часть; `app/ui-after.js`): один наблюдатель за документом вместо своего у каждого модуля дорисовки. Слушают: звезды и блок «Избранного» (`fav.js`), кубик у полей имени (`namegen.js`), статьи книг (`book-view.js`), сворачивание блоков и фильтры-кнопки (`ui-common.js`), подписи значков (`app.js`), прокрутка вкладок (`qol.js`), арт куклы (`sheet-gurps.js`). Слушатель получает записи `MutationObserver`, сам решает, работать сразу или отложив, и не возвращает `false`. Свои наблюдатели оставлены там, где нужны записи по узлам или атрибуты: `ui-keep.js`, `ui-flags.js`, `ui-tip.js`, `win-dock.js`, `win-float.js`, ползунки и подсказки `util-base.js`, ссылки-броски `util-dice.js` (следит и за текстом), обычный скрипт `ui-look.js`.
- «Избранное» (В3): описание броска — `fromButton` из `hot-drag.js`, как у ячейки панели быстрых действий; своей копии и обращения к ленивому столу в `fav.js` нет.
- Сверка на всех экранах (В4, третья часть). Свойство узла `el.morphHTML = html` — запись, как у `innerHTML`, но через `Morph.html`. Свойство объявляет обычный скрипт `app/morph-prop.js` в начале `<body>`, раньше всех модулей (модуль, который рисует при загрузке раньше `ui-morph.js`, иначе записал бы свое поле узла, и экран бы не обновился: так перестал обновляться счетчик модификаторов в шапке; до загрузки `ui-morph.js` запись идет обычным `innerHTML`): прежние узлы остаются в документе, меняется только изменившееся. На него переведены 187 мест в 91 модуле: стол и его окна, листы и окна персонажа, меню, главная, настройки, компендиум, шпаргалка, мастерские, лор, хроника, чат, экран ведущего, панели Картографа, мастера «Создания». Обычный `innerHTML` оставлен намеренно: первое заполнение только что созданного узла и очистка (сверять не с чем), слои SVG карты Картографа и слой стола `table-draw.js` (скорость), поля правки текста (`ed`, `rich-edit.js`), грани и итог кубов (`util-dice.js`, анимация появления), смена экрана целиком в `app.js`, другие документы (печать). Сверка во время нажатия: узел на пути события не берется вместо нового, если у нового другие `data-*` (`hot` в `ui-morph.js`) — иначе нажатая кнопка становилась другой кнопкой, пока нажатие поднимается к общим обработчикам. `ui-keep.js` и подмена `addEventListener` остаются: первая хранит раскрытые блоки и прокрутку там, где узел все же создан заново, вторая нужна сверке, чтобы знать узлы со своими обработчиками.
- Значок кнопки — в разметке (В4, первая часть). Кнопка получает значок там, где создается: `class="btn … ico-lead"` и `icon('u-…')` перед подписью. Прежний наблюдатель в `ui-common.js` после каждой перерисовки раздавал значки кнопкам экрана по тексту подписи (таблица на 31 запись): переименовал кнопку — значок пропадал без ошибки; к 22.12.2026 десять записей уже ни к одной кнопке не подходили. Таблица и наблюдатель удалены, 22 кнопки стола, листов, хроники, Картографа и сети несут значок сами. Остальные наблюдатели за страницей (звезды «Избранного», кубик у полей имени, статьи книг, `ui-keep.js`, подмена `addEventListener` в `ui-morph.js`) остаются: хук «после отрисовки» и перевод всех экранов на `Morph` — отдельная большая работа.
- Два разных `Kind` развели по именам: вид вещи — `Kind` (`item-kind.js`), «персонаж игрока или НИП» на главной — `CharKind` (`data-io.js`).
- Общее окно (С3). `app/modal.js`, `Modal` (из модулей — `G$.Modal`): `Modal.open(html, cls)` — окно посреди экрана, `Modal.pop(html, cls, кнопка)` — малое окно у кнопки, `Modal.close()` — закрыть открытое, `Modal.shut(box)` — закрыть окно, в котором лежит `box` (если его уже сменило другое, ничего не делает), `Modal.on()` и `Modal.cur()` — «окно открыто?» и его узел, `Modal.rect()`, `Modal.place()` — место малого окна. До 22.12.2026 окно жило в модуле правил (`Rules.modal`, `Rules.close`, `Rules.pop`), а закрывали его в 50 местах удалением узла `#mdl`; узел по id теперь ищут только селекторы (`hotkeys.js`, `keys.js`, `win-float-adapters.js`). Движки окон не открывают: окно «Уровень» D&D — `app/level-dnd.js` (`SysUi.of(S).levelUp`), окно броска PF2e — `app/roll-pf2.js` (`SysUi.get('pf2e').rollDialog`), оба ленивые (записи `levelDnd`, `rollPf2` в `lazy.js`, заглушки в `SysUi`).
- Перетаскивание бросков на панель быстрых действий (`app/hot-drag.js`, при запуске): из чего собирается ячейка (`fromButton`) и слушатели `mouseover`, `dragstart`. Сама панель (`table-hotbar.js`) ленивая и грузится со столом; пока этот код жил в ней, кнопка с листа в окне без стола не перетаскивалась (проверка `htb1`).
- Состояние страницы после перерисовки. Классы, которые узел получает уже после отрисовки (`f-…` — `ui-flags.js`, `lk-big` — `ui-look.js`), сверка `ui-morph.js` не снимает (`LIVE`), а ключ узла в `ui-keep.js` их не учитывает (`seg`); блок, которому `ui-keep.js` вернул «раскрыт», помечается как выбор пользователя, и сверка его не закрывает. Описание по «i» и правому щелчку (`ui-common.js`, `showFor`): ряд плиток со своими подсказками — пустое место, строка с кнопками — нет. Проверки `jmp1`, `scr2`.

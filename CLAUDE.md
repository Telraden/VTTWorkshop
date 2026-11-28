# VTT Workshop

Настольное приложение для НРИ под Windows (Electron): конструктор персонажей, игровой стол, лор, хроника.
Системы: FoM2, GURPS 4e, Warcraft АвПП (надстройка над GURPS), D&D 5.5e SRD, PF2e ORC.
Автор и правообладатель: © 2026 Sardor Isakhodjaev.

Подробности устройства — `ARCHITECTURE.md`, история версий и планы — `ROADMAP.md`. Читать их перед крупными правками и обновлять после каждого выпуска.

## Правила работы

- Отвечать по-русски, простым деловым языком. Сначала краткий вывод, потом подробности.
- Буква «е» вместо «ё» везде: в ответах, в интерфейсе, в данных.
- Ничего не выдумывать: цифры правил, названия и ссылки только из документов и данных проекта.
- Персонаж «Виктор Хоулет» (gmentor) — не изменять.
- Палитра только холодная (синий, бирюзовый, лазурный); теплых цветов не использовать.
- GitHub не трогать: ничего не публиковать и не отправлять (push) без прямой просьбы. Локальный git — можно.
- Текст книг дословно не копировать: описания — короткий пересказ своими словами.
- D&D и PF2e — только открытый контент (SRD, ORC).
- Не делаем: Savage Worlds и его колоды, кнопку переброса, календарь встреч с ответами игроков, заявки на опыт от игроков, бросок «с задержкой».
- Русские названия GURPS — собственный перевод (`app/systems/gurps4/lib/names.json`); английское имя сохраняется рядом.

## Версии

- Вид версии: `0.031a`, `0.031b`… Каждая пересборка с правками — следующая буква. Крупный набор изменений — следующий номер (`0.032a`).
- Менять в трех местах: `APP.version` в `app/app.js`; `version` в `package.json` (вид `0.0.32`); параметры `makensis` (`-DVERSION=0.0.32 -DDISPLAYVER=0.032x`).
- Имя установщика: `VTT-Workshop-Setup-0.032x.exe`.
- Последний выпуск: 0.036g.

## Устройство

- `main.js`, `preload.js` — оболочка Electron. `app/` — интерфейс: ES-модули `app/*.js`, `app/index.html`, `app/style.css`.
- `app/reg.js` — реестр `G$` для связей между модулями: `reg({ name: () => name }, { name: v => (name = v) })`.
- `app/api.js` — заглушка API Electron для запуска в браузере (нужна тестам).
- `app/systems/<система>/` — данные систем; `app/lore/` — лор; `app/assets/` — иконки, рамки токенов, бренд.
- `util.js` — точка входа (фасад) для `u-base`, `u-dice`, `u-themes`, `u-inv`, `u-ammo`; остальные модули импортируют из `util.js`.
- Крупные модули, которые еще стоит разобрать: `mass.js`, `attack.js` (одна функция атаки ~590 строк), `sheet.js`.
- `tools/` — служебные скрипты: `deps.js` (граф зависимостей), `ascii-names.js`, `format.js`, `split-*.py|js` (разбор больших модулей), `unused-imports.py`, `icon-open.js` (значки систем и символы Картографа из game-icons.net по `design/icons-v2/open/mapping.json`).

## Команды

```
npm install
npm start              # запуск приложения
npm run unit           # расчеты (135 проверок)
npm run ui             # интерфейс (83 проверки)
npm run scenarios      # 40 сценариев; обновить эталон: npm run scenarios -- --update
npm test               # smoke
npm run lint
npm run deps
```

Отдельные проверки функций (нужен сервер на 8765, запуск `node tools/tests/<имя>.js`): `hw1` высота и ауры, `rd1` идеи 0.033a, `kb1` сочетания клавиш, `pt1` токен партии, `tab1` вкладки, `mmg1` генератор и печать Картографа, `tbx1` новое на столе, `tkx1` мастерская токенов, `lrx1` лор и хроника, `snd1` звук и экран ведущего, `enc1` бюджет встречи и правила путешествия, `mc3` массовый бой по книге, `std1` справочники сеттингов по умолчанию, `gcs2` перенос .gcs, `gmx1` перенос XML gmentor, `gxe1` правка записей GURPS (окно модификаторов, меню, группы навыков, инвентарь, кукла брони, прочность, качество, значки). С файлом персонажа (`node tools/tests/<имя>.js файл`): `gcs-diff` и `gmx-diff` — сверка «файл → приложение → файл», `gcs-levels` — числа против записанных GCS/gmentor. Список всех — `tools/tests/README.md`.

Тесты `ui`, `scenarios`, `smoke`, `m3x.js` используют Playwright (в `package.json` его нет — поставить: `npm i -D playwright` и `npx playwright install chromium`) и открывают приложение по адресу `http://localhost:8765/index.html`. Перед ними поднять сервер из папки `app`:

```
node tools/tests/serve.js
```

(или `cd app` и `py -m http.server 8765`; на Windows команда `python` может открывать Microsoft Store — тогда `py`).

Долгие прогоны: `node tools/tests/m3x.js 1440` и `node tools/tests/m3x.js 390` (автопрогон по кнопкам, 10–15 минут каждый, в конце должно быть `NO ERRORS`). Не запускать одновременно со сборкой и сценариями.

Проверка собранного приложения: `node tools/tests/el24.js <папка сборки>` и `node tools/tests/el-export.js <папка сборки>`.

## Сборка установщика

```
npm run installer
```

`tools/build-installer.js` берет версию из `APP.version` (`app/app.js`), сверяет с `package.json`, проверяет имена файлов, выполняет `npm run pack:win` и `makensis`. Нужен NSIS: `makensis` в PATH или в `C:\Program Files (x86)\NSIS`. `--no-pack` — только `makensis` по готовой сборке. То же вручную:

```
node tools/ascii-names.js
npm run pack:win
makensis -INPUTCHARSET UTF8 -V2 -DVERSION=0.0.32 -DDISPLAYVER=0.032x -DSRC=dist/VTT-Workshop-win32-x64 -DICON=app/assets/brand/app-icon.ico -DOUTFILE=dist/VTT-Workshop-Setup-0.032x.exe installer/vtt.nsi
```

## Перед выпуском

Порядок: `npm run deps` → `npm run lint` → `npm run unit` → `npm run ui` → `npm run scenarios` → `npm test` → автопрогон на 1440 и 390 → сборка → проверка сборки → запись в `ROADMAP.md`.

## Что не проверено на Windows

Проект до версии 0.031i собирался и проверялся на Linux. Скрипты проверок и сборки переписаны под Windows (23.11.2026): `runc.sh` заменен на `tools/tests/runc.js`, Electron-проверки запускаются через `tools/tests/el-launch.js` (без `xvfb-run` и путей `/home/...`), `tools/*.py` открывают файлы в UTF-8 и вызывают `npx.cmd` (запуск: `py tools/<скрипт>.py`). На Windows еще нужно проверить вручную:

- удаление, ярлык и обновление значка (в `installer/vtt.nsi` добавлено обновление кэша значков — не проверено). Сама установка проверена пользователем на 0.036c.

## Открытые вопросы по правилам АвПП

- Шаман, «Молния и Взрывная молния (ДС 1)»: сейчас применено только к Explosive Lightning.
- Граница списка заклинаний мага — трактовка разработчика, требует подтверждения автора.

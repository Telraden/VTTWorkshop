# Дневник / книжка — заготовки (12.12.2026)

Вариация интерфейса «дневник». Решения автора 12.12.2026: используем все три стиля как выбираемые варианты; выбранный стиль распространяется и на листы персонажей. Код Forge пока не менялся — это только база ресурсов.

Сгенерировано в ChatGPT (генерация изображений) из Chrome автора. В промптах только описание стиля, без данных проекта. Права: по условиям использования OpenAI права на сгенерированный результат принадлежат пользователю, использовать в своем приложении можно; исключительности нет.

## Стили

- **A — «Пергамент и бронза»**: теплая старая бумага, темно-коричневая кожа, потемневшая бронза, красная кожа и сургуч.
- **B — «Ледяной фолиант»**: голубовато-серый пергамент, темно-синяя кожа, серебро, бирюзовый камень (ближе всего к палитре Forge).
- **C — «Походный дневник»**: серая плотная бумага, вощеный холст, ремень с пряжкой, кожаные уголки, малярный скотч.

## Папки

- `source/` — картинки из ChatGPT как есть (WebP без потерь).
- `out/<стиль>/` — готовое: `page.png` (бесшовная 1024², уменьшена с 1254), `cover.png` (1024×1536), у A еще `page-lined.png` и `stains.png` (пятна, сгибы, края — накладывать поверх страницы, прозрачный).
- `out/<стиль>/decor/` — `corner-tl|tr|bl|br`, `divider-long`, `divider-short`; A: `ribbon`, `seal`; B: `ribbon`, `clasp`; C: `cord`, `tape`, `clip`, `leaf`.
- `out/<стиль>/kit/` — для листа персонажа: `field-wide`, `field-square`, `header` (плашка раздела), `medallion` (характеристика), `check-off`, `check-on`, `tab-1..3` (закладки).
- `build.py` — собирает `out/` из `source/` (выравнивание света, склейка краев сдвигом на половину, линовка, нарезка листов по прозрачности; имена деталей — `slices.json`). Запуск: `py design/diary/build.py`.
- `preview.py` → `preview-sheets.png` (пример листа в трех стилях) и `preview-tiles.png` (страницы плиткой 2×2).

## Замечания

- Склейка краев оставляет едва заметный ромбовидный узор на крупной плитке; если будет мешать — перегенерировать страницу или брать большую плитку (1024 px и крупнее).
- Линовка A нарисована скриптом (32 строки на плитку), поле слева лучше делать стилем, а не картинкой. Исходная линованная страница из ChatGPT — `source/diary-A-parchment-lined.webp`.
- В B поля внутри светлые: текст в полях — темно-синий; на медальонах и плашках — светлый.
- Плашка заголовка C (скотч) светлая: текст на ней — темный.
- Детали крупные (до 1400 px): при переносе в приложение уменьшить и перевести в WebP.

## Промпты

Общий хвост для страниц: «Square, flat top-down scan, even lighting. Center low-contrast and clean so dark ink text stays readable. No text, no symbols, no borders, no vignette, no objects; edges tile seamlessly.» Для листов деталей: «on a fully transparent background … items well separated on a grid, flat front view, no background shadows, no text».

- **A страница**: seamless tileable texture of an old aged parchment page for a dark fantasy RPG journal UI; warm ivory-beige paper with subtle fibers and very soft mottling.
- **A линованная**: same page with faint thin horizontal ruled lines in pale sepia ink (~28 per height) and one faint vertical margin line on the left.
- **A обложка**: front cover of an old dark fantasy adventurer's journal, flat front view filling the frame, worn dark brown leather with subtle tooling, darkened brass corner protectors, thin embossed border, plain central area; no text, no background, portrait 2:3.
- **A декор**: four ornate darkened-brass page corners (one per orientation), two ornamental dividers of different lengths, a red silk bookmark ribbon with a forked end, a small wax seal.
- **A пятна** (вторая попытка): real transparent background with alpha (do NOT draw a checkerboard, do NOT fill with white); faint sepia tea ring stains, soft water spots, two faint diagonal fold creases, darker burnt edges along the border; low opacity, center mostly empty.
- **A лист**: UI kit for a character sheet page: wide and square empty input field frames with thin darkened-brass border and tiny ornate corners, section header plate (narrow dark brown leather banner with brass edges, empty center), round stat medallion with brass rim and plain parchment center, empty and checked checkbox (red wax dot), three side tab bookmarks of dark red leather with brass tips in different lengths; all interiors empty and plain.
- **B страница**: style 'frost grimoire': cool pale blue-grey vellum paper with faint silver-blue fibers, very soft mottling, cold moonlit tone.
- **B обложка**: deep midnight-blue leather with fine frost-like tooled filigree, tarnished silver corners and thin silver border, small pale teal gemstone clasp on the right edge, plain central area.
- **B декор**: four tarnished-silver corners with frost filigree, two dividers with a small teal gem, deep teal silk ribbon with a forked end, small round silver clasp medallion.
- **B лист**: как A лист, но: thin tarnished-silver border with tiny frost corners; midnight-blue leather banner with silver edges; silver-rimmed medallion with dark blue plain center; checked checkbox with a teal gem; midnight-blue leather tabs with silver tips.
- **C страница**: style 'traveler's field journal': thick rough off-white cotton sketchbook paper with a cool grey tint, visible tooth and faint fibers, very soft uneven tone.
- **C обложка**: weathered slate-grey waxed canvas over boards, darker grey-blue leather spine strip on the left, worn leather strap with a dull iron buckle on the right, scuffs and stitching.
- **C декор**: four folded dark grey leather corners with iron rivets, two hand-drawn ink divider flourishes, a strip of torn translucent tape, an iron clip, a dark blue cord bookmark with knot and tassel, a pressed dried leaf.
- **C лист**: как A лист, но: hand-inked pencil box frames; header as a strip of grey masking tape; stat circle drawn in ink with a small inner ring; ink checkboxes; tabs of grey card with leather edge.

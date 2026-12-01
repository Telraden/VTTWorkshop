# Картинки для стола: что сгенерировать и куда положить

Стол сам подхватывает картинки по имени файла. Пока файла нет, рисуется простая заглушка.
Исходники (то, что выдал GPT) кладите в `design/tex/source/`, готовые файлы — в папки ниже.

Общие требования ко всем картинкам:
- формат WebP (подойдет и PNG — тогда переименуйте в `.webp` после конвертации, например через `cwebp`);
- вид строго сверху (top-down, orthographic), без перспективы и без тени, падающей в сторону;
- реалистичная фэнтезийная или научно-фантастическая отрисовка, как на боевых картах;
- без текста, без рамки, без сетки.

## 1. Стены — `app/assets/tex/wall-<материал>.webp`

Бесшовная полоса, которая повторяется вдоль стены. 512×128, тайлится по горизонтали.

Материалы (имя файла): `clay`, `wattle`, `wood`, `brick`, `stone`, `wallboard`, `glass`, `concrete`, `steel`, `composite`, `alloy`, `force`.

Запрос (подставьте материал):

> Seamless horizontal tileable texture strip of a {MATERIAL} wall seen from directly above, top-down battle map style, 512x128, the wall top surface fills the whole image, no shadows, no perspective, no text, no border

Для `force` (силовое поле): «glowing translucent cyan energy barrier, top-down, seamless horizontal strip, transparent background».

## 2. Полы — `app/assets/tex/floor-<вид>.webp`

Бесшовная плитка 512×512.

Виды: `wood` (доски), `stone` (каменные плиты), `cobble` (булыжник), `tiles` (плитка), `dirt` (земля), `grass` (трава), `sand` (песок), `snow` (снег), `water` (вода), `lava` (лава), `metal` (металлический пол), `scifi` (футуристичный пол).

> Seamless tileable top-down texture of {FLOOR}, battle map style, 512x512, even lighting, no shadows, no perspective, no text

## 3. Эффекты — `app/assets/vfx/<стихия>.webp`

Один мягкий спрайт-частица 256×256 на прозрачном фоне. Стол рисует сотни таких частиц, поворачивает и масштабирует их.

Стихии: `fire`, `frost`, `lightning`, `acid`, `holy`, `shadow`, `arcane`, `water`, `smoke`, `blood`, `charm`, `death`, `slime`, `magic`.

> Single soft particle sprite of {ELEMENT} (for example a wisp of flame), centered, fading to fully transparent edges, transparent background, 256x256, glowing, no text

## 4. Мебель и обстановка — `app/assets/props/<id>-<материал>.webp`

Вид строго сверху, прозрачный фон, предмет занимает всю картинку по своему размеру (размер в клетках указан ниже: 1 клетка = 256 px).
Для перевернутого стола или лавки нужен отдельный файл `<id>-<материал>-flip.webp` (лежит на боку, столешницей к зрителю сбоку).
Если материал не важен, достаточно одного файла `<id>.webp`.

| id | что | клетки | материалы |
|---|---|---|---|
| table | стол | 2×1 | wood, oak, stone, steel, glass, plastic |
| round-table | круглый стол | 1,5×1,5 | wood, oak, stone, glass |
| desk | письменный стол | 1,5×1 | wood, oak, steel, plastic |
| counter | стойка | 3×0,75 | wood, oak, stone, steel |
| chair | стул | 0,5×0,5 | wood, oak, iron, plastic |
| stool | табурет | 0,5×0,5 | wood, iron |
| bench | лавка | 2×0,5 | wood, stone |
| armchair | кресло | 1×1 | cloth, wood |
| bed | кровать | 1×2 | wood, oak, iron |
| bunk | двухъярусная кровать | 1×2 | wood, iron, steel |
| nightstand | тумба | 0,5×0,5 | wood, oak, plastic |
| wardrobe | шкаф | 1,5×0,75 | wood, oak, steel |
| bookshelf | книжная полка | 1,5×0,5 | wood, oak, steel |
| chest | сундук | 1×0,75 | wood, oak, iron |
| barrel | бочка | 0,75×0,75 | wood, iron |
| crate | ящик | 1×1 | wood, steel, plastic |
| sack | мешок | 0,5×0,5 | cloth |
| rack | стойка с оружием | 1,5×0,5 | wood, iron, steel |
| anvil | наковальня | 1×0,5 | iron |
| workbench | верстак | 2×1 | wood, steel |
| fireplace | камин | 2×0,75 | stone |
| stove | печь | 1×1 | stone, iron, steel |
| cauldron | котел | 1×1 | iron |
| altar | алтарь | 2×1 | stone, wood |
| throne | трон | 1,5×1,5 | stone, wood, oak |
| rug | ковер | 2×3 | cloth |
| console | пульт | 2×1 | steel, alloy, plastic |
| locker | шкафчик | 1×0,5 | steel, alloy |
| terminal | терминал | 1×0,5 | steel, alloy, plastic |
| capsule | спальная капсула | 1×2 | alloy, plastic |

> Top-down orthographic view of a {ITEM} made of {MATERIAL}, battle map asset, transparent background, centered, fills a {W}x{H} cell area at 256 px per cell, no shadow, no text

## 5. Обломки — `app/assets/tex/rubble-<материал>.webp` (по желанию)

> Top-down pile of {MATERIAL} rubble and debris, transparent background, 512x512, battle map style, no shadow

## 6. Местность для Картографа — `design/tex/source/terrain.png` (вариант к векторной заливке)

Один лист, сетка 8 × 6, каждая клетка — бесшовная плитка 512 × 512 (лист 4096 × 3072). Порядок строк:

1. трава светлая, трава, трава густая, степь, сухая трава, луг с цветами, мох, папоротник
2. земля, грязь, темная земля, пашня, песок, песок светлый, красный песок, пыль
3. камень, скала, гравий, щебень, булыжник, каменные плиты, брусчатка, мостовая
4. снег, лед, наст, иней, болото, трясина, пепел, выжженная земля
5. мелководье, вода, глубокая вода, море, токсичная вода, лава, магма, кристаллы
6. доски, паркет, ковер, мрамор, плитка, металлический пол, проклятая земля, пустота

> A sprite sheet of 48 seamless tileable top-down terrain textures for a fantasy battle map, strict 8 columns by 6 rows grid, each cell exactly 512x512 px, no gaps, no borders, no labels, no text, even top lighting, no shadows, no perspective, painterly Warcraft-like style, consistent color palette and contrast across all tiles. Rows: (1) light grass, grass, thick grass, steppe, dry grass, flower meadow, moss, ferns; (2) soil, mud, dark soil, ploughed field, sand, pale sand, red sand, dust; (3) bare rock, cliff rock, gravel, rubble, cobblestones, stone slabs, paving, pavement; (4) snow, ice, crusted snow, frost, swamp, bog, ash, scorched earth; (5) shallow water, water, deep water, sea, toxic green water, lava, magma, crystals; (6) wooden planks, parquet, carpet, marble, tiles, metal floor, cursed purple ground, black void.

## 7. Края и переходы — `design/tex/source/edges.png`

Полосы 1024 × 128 на прозрачном фоне, 2 столбца × 8 строк: берег травяной, берег песчаный, берег каменистый, берег болотный, край обрыва, край скалы, кромка льда, кромка лавы; линии границ: государственная, провинции, дорога мощеная, дорога грунтовая, тропа, река узкая, река широкая, частокол.

> Sprite sheet on a transparent background, 2 columns by 8 rows, each cell a horizontal seamless strip 1024x128 px seen strictly from above, painterly Warcraft-like map style, no text: grassy shoreline, sandy shoreline, rocky shoreline, marshy shoreline, cliff edge, rock ridge edge, ice edge, lava edge, national border line, province border line, paved road, dirt road, footpath, narrow river, wide river, wooden palisade.

## 8. Наборы для городов и зданий — `design/tex/source/kits/<набор>.png`

Листы-атласы по расам (дома, стены, башни, площади, дороги, мосты, причалы, рынок, мебель, свет, природа, декор, санитария), как уже сделанные: изометрия слева и вид сверху справа или только вид сверху. Сохраните каждый лист файлом в эту папку (имя латиницей: `humans.png`, `orcs.png`, `belf.png`, `nelf.png`, `goblins.png`, `undead.png`, `draenei.png`, `dwarves.png`, `trolls.png`, `trolls-full.png`, `dunmer-iso.png`, `dunmer-top.png`, `sanitation.png`, `drow.png`, `world-atlas.png`) и запустите `py tools/kits-import.py` — предметы разложатся по `app/assets/kits/<набор>/<ракурс>/<раздел>/`.

# Значки экипировки листами — промпт для Leonardo AI

Один лист — одна категория, сетка 4×4 (16 предметов). Leonardo лучше понимает английский, поэтому запросы на английском.
Готовые листы — мне: разрежу по сетке, уберу фон, приведу к одному размеру и тону и подключу к инвентарю.

## Настройки в Leonardo

- Модель: Leonardo Phoenix (или Leonardo Kino XL / Vision XL, если Phoenix недоступен).
- Размер: 1024×1024 (1:1). Если есть — Upscale после генерации.
- Preset style: **None** или **Illustration** (не Cinematic, не Photography).
- Prompt Magic / Alchemy: включить. Contrast: Medium.
- Transparency: если есть «Transparent background» — включить, тогда строку про фон можно убрать.
- 4 варианта за раз, выбрать лист с самой ровной сеткой.

## Общая часть (вставлять в начало каждого запроса)

```
Game inventory icon sprite sheet, strict 4x4 grid, 16 separate items, each item centered in its own equal square cell,
equal margins, no items touching or overlapping, no item crossing a cell border. Each item shown alone, whole,
three-quarter front view, same scale, same lighting from top left.
Style: hand-painted fantasy RPG item icons, clean bold silhouette, thick dark outline, soft cel shading,
readable at 48 pixels, no tiny details.
Colors: cold palette only — steel gray, silver, dark navy, blue, teal, turquoise, icy blue, black, white.
Background: flat solid magenta #FF00FF, no gradient, no texture, no shadows on the background, no frames,
no cell borders, no grid lines.
No text, no letters, no numbers, no labels, no watermark, no characters, no hands, no mannequins.
```

## Negative prompt (одинаковый для всех листов)

```
text, letters, numbers, labels, watermark, signature, frame, border, grid lines, cell borders, character, person, hand,
mannequin, body, face, scene, landscape, floor, drop shadow, gradient background, photo, 3d render, realistic photo,
warm colors, red, orange, yellow, gold, bronze, copper, brown, pink, purple, tiny details, noise, blurry, cropped,
overlapping items, duplicate items
```

## Листы (после общей части дописать одну из строк)

**1. Перчатки и наручи**
```
Sheet content, 16 different hand armor items: cloth gloves, leather gloves, fingerless gloves, padded gloves,
studded leather gloves, chain mail gloves, plate gauntlets, spiked gauntlets, scale gauntlets, archer bracer,
leather bracers, steel bracers, mage wraps, fur mittens, clawed gauntlet, ornate knight gauntlets. Each as a pair.
```

**2. Кирасы и нагрудная броня**
```
Sheet content, 16 different torso armor items: cloth shirt, padded gambeson, leather jerkin, studded leather vest,
hide armor, chain mail shirt, scale mail, lamellar armor, brigandine, breastplate, full plate cuirass, mage robe,
hooded cloak, fur coat, ringmail vest, ornate knight cuirass. Empty armor, no body inside.
```

**3. Поножи и штаны**
```
Sheet content, 16 different leg armor items: cloth trousers, leather pants, padded leggings, studded leather leggings,
chain mail leggings, scale leggings, plate greaves, plate cuisses, full plate legs, fur leggings, kilt with leather straps,
robe skirt, knee guards, shin guards, leather tassets, ornate knight greaves. Empty armor, no legs inside.
```

**4. Сапоги и обувь**
```
Sheet content, 16 different footwear items: cloth shoes, sandals, leather boots, high riding boots, fur boots,
padded boots, studded leather boots, chain mail boots, plate sabatons, spiked sabatons, soft thief shoes,
mage slippers, heavy work boots, winter boots, wooden clogs, ornate knight boots. Each as a pair.
```

**5. Шлемы и головные уборы**
```
Sheet content, 16 different headgear items: cloth cap, leather hood, leather cap, padded coif, chain mail coif,
open steel helmet, nasal helmet, kettle hat, barbute, visored great helm, horned helmet, winged helmet, mage hat,
circlet, fur hat, full face mask. Empty, no head inside.
```

**6. Щиты, плечи, пояса, плащи**
```
Sheet content, 16 different items: wooden buckler, round wooden shield, kite shield, heater shield, tower shield,
spiked shield, leather pauldrons, plate pauldrons, spiked pauldrons, fur mantle, leather belt, belt with pouches,
wide war belt, short cloak, long cloak, hooded cape. No heraldry, plain surfaces.
```

**7. Клинки**
```
Sheet content, 16 different bladed weapons: dagger, stiletto, curved knife, short sword, arming sword, broadsword,
longsword, two-handed greatsword, rapier, saber, scimitar, falchion, katana, cleaver, machete, ornate knight sword.
Each blade pointing up and to the right at the same angle.
```

**8. Топоры, булавы, древковое**
```
Sheet content, 16 different weapons: hatchet, battle axe, double-bladed axe, great axe, mace, flanged mace, morning star,
war hammer, maul, flail, club, quarterstaff, spear, halberd, glaive, pike head. Same angle for all, pointing up right.
```

**9. Стрелковое и метательное**
```
Sheet content, 16 different ranged items: short bow, longbow, recurve bow, crossbow, hand crossbow, sling,
quiver with arrows, bundle of arrows, crossbow bolts, throwing knife, throwing axe, javelin, blowgun, bolas,
flintlock pistol, musket.
```

**10. Огнестрельное и современное (для GURPS)**
```
Sheet content, 16 different modern items: pistol, revolver, submachine gun, assault rifle, sniper rifle, shotgun,
pistol magazine, rifle magazine, box of ammunition, hand grenade, combat knife, tactical vest, ballistic helmet,
gas mask, rifle scope, laser sight.
```

**11. Магия и украшения**
```
Sheet content, 16 different items: wooden wand, crystal wand, gnarled staff, staff with crystal, spell book, scroll,
rune stone, crystal orb, amulet, ring, signet ring, pendant, talisman, totem, potion vial, large potion flask.
```

**12. Снаряжение путешественника**
```
Sheet content, 16 different items: backpack, belt pouch, sack, wooden chest, coil of rope, torch, lantern, bedroll,
waterskin, rations bundle, tinderbox, lockpicks, healing kit, map, spyglass, coin purse.
```

## Если сетка сбилась

- Предметы наезжают друг на друга или их не 16 — перегенерировать, не чинить.
- Leonardo часто рисует 3×3 или 5×5: добавить в начало `EXACTLY 16 items, 4 rows, 4 columns`.
- Появились теплые цвета — не страшно, тон я выровняю при обработке. Важнее ровная сетка и чистый фон.
- Порядок предметов в сетке может не совпасть со списком — тоже не страшно, разберу по картинкам.

## Чего еще не хватает (по библиотекам GURPS и АвПП, 28.11.2026)

Без цветного значка остаются 479 предметов из 851 в GURPS и 710 из 1092 в АвПП. Листы по убыванию пользы
(строки `Sheet content` — после общей части):

**17. Алхимия (закроет около 135 предметов: мази, порошки, пастилки)**
```
Sheet content, 16 different alchemy items: small ointment jar with lid, large ointment jar, tin of salve, powder pouch tied with string, paper packet of powder, small powder box, round pastille tablets in a tin, single lozenge, empty glass vial, lead vial, crystal vial, mortar and pestle, alchemy flask on stand, dropper bottle, bundle of dried herbs, wax-sealed jar.
```

**09. Стрелковое и метательное (повтор: файла нет)**
```
Sheet content, 16 different ranged items: short bow, longbow, composite recurve bow, crossbow, heavy crossbow with crank, sling, hip quiver with arrows, shoulder quiver, bundle of arrows, crossbow bolts, throwing knife, throwing axe, javelin, blowgun, harpoon, net.
```

**18. Длинноствольное и тяжелое оружие (вариации по калибру и ТУ)**
```
Sheet content, 16 different long guns: matchlock handgonne, lever-action rifle, bolt-action rifle, semi-automatic rifle, modern assault rifle, futuristic gauss rifle, blaster rifle, double-barrel shotgun, pump shotgun, automatic shotgun, small submachine gun, large submachine gun, light machine gun, heavy machine gun on tripod, rocket launcher, flamethrower.
```

**19. Необычное оружие ближнего боя**
```
Sheet content, 16 different melee weapons: brass knuckles, garrote, nunchaku, whip, kusari chain, sickle, scythe, sai, wooden stake, crowbar, chainsaw, stun baton, poleaxe, cestus glove, blackjack sap, lasso.
```

**20. Доспехи: вариации и части**
```
Sheet content, 16 different armor items: roman segmented cuirass, laminar steel armor, buff leather coat, fur loincloth, cloth sleeves, leather sleeves, mail sleeves, studded leather skirt, flak vest, armor plate insert, ballistic suit, tactical suit, hazmat suit, vacuum space suit, combat hard suit, space armor.
```

**21. Инструменты и ремесло**
```
Sheet content, 16 different tools: saw, whetstone, blacksmith hammer, miner pickaxe, skinning knife, fishing rod, scales with weights, knitting needles, spinning wheel, wheelbarrow, iron plow, portable toolkit, climbing gear with carabiners, grappling hook, iron spike, steel cable coil.
```

**22. Электроника, оптика, шпионское**
```
Sheet content, 16 different items: binoculars, night vision goggles, photo camera, video camera, cell phone, satellite phone, mini recorder, batteries, GPS receiver, handcuffs, bug detector, tiny listening bug, disguise kit, radio beacon, mini television, typewriter.
```

**23. Верховое, одежда, быт**
```
Sheet content, 16 different items: saddle, war saddle, bridle, horseshoes, saddlebags, spurs, stirrups, ordinary clothes folded, formal clothes on hanger, winter clothes, cosmetics kit, tallow candle, matches box, fuel can, life jacket, bandages roll.
```

**24. АвПП: еда и сырье**
```
Sheet content, 16 different items: loaf of bread, flatbread, pie, apple, banana, dried meat, ham, roast meat on plate, wheel of cheese, fish, wine bottle, mug of ale, copper ore chunk, iron ore chunk, silver ore chunk, bundle of herbs with flowers.
```

**25. АвПП: ездовые животные и разное**
```
Sheet content, 16 different items: horse, ram, wolf mount, saber cat, raptor, kodo beast, mechanical ostrich, skeletal horse, copper coin, silver coin, gold coin shown in silver-gray, power stone crystal, thread spool, empty flask, fishing bait jar, sharpening stone.
```

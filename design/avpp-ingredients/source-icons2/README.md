# Значки 22 ингредиентов АвПП из WoW (вторая партия)

Источник: Wowhead Classic (www.wowhead.com/classic/search/suggestions-template, поле icon), 06.12.2026. Картинки: wow.zamimg.com/images/wow/icons/large/<значок>.jpg (56x56) — лежат здесь же.
Обработка как у первых 13 (source-icons): обрезка рамки 2 px, LANCZOS до 320x320, скругление углов (радиус 28, жесткая маска), WebP q90 -> `out/<id>.webp` (скрипт `conv.py`, список `map.txt`, итог `mapping.json`).
Подключение в `app/systems/avpp/art/items/` и поле `icon` в avpp.json не сделано (по заданию).

| id | предмет WoW (id) | значок |
|---|---|---|
| av-ing15 | Blackmouth Oil (6370) | inv_drink_12 |
| av-ing18 | Stonescale Oil (13423) | inv_potion_68 |
| av-ing20 | Iron Bar (3575) | inv_ingot_iron |
| av-ing23 | Thorium Bar (12359) | inv_ingot_07 |
| av-ing26 | Jade (1529) | inv_misc_gem_stone_01 |
| av-ing27 | Citrine (3864) | inv_misc_gem_opal_02 |
| av-ing32 | Mithril Bar (3860) | inv_ingot_06 |
| av-ing39 | Illusion Dust (16204) | inv_enchant_dustillusion |
| av-ing41 | Soul Dust (11083) | inv_enchant_dustsoul |
| av-ing47 | Righteous Orb (12811) | inv_misc_gem_pearl_03 |
| av-ing101 | Bolt of Woolen Cloth (2997) | inv_fabric_wool_03 |
| av-ing102 | Dust of Decay (2928) | inv_misc_dust_02 |
| av-ing103 | Deathweed (5173) | inv_misc_flower_03 |
| av-ing104 | Essence of Pain (2930) | inv_potion_12 |
| av-ing105 | Unstable Trigger (10560) | inv_battery_01 |
| av-ing106 | Black Mageweave Boots (10026) | inv_boots_05 |
| av-ing107 | Goblin Rocket Fuel (9061) | inv_cask_02 |
| av-ing108 | Flask of Mojo (8151) | inv_potion_15 |
| av-ing109 | Truesilver Transformer (18631) | inv_staff_18 |
| av-ing110 | Core of Earth (7075) | inv_stone_05 |
| av-ing111 | Globe of Water (7079) | inv_misc_orb_01 |
| av-ing112 | Inlaid Mithril Cylinder (9060) | inv_musket_01 |

Не найдено: нет, все 22 нашлись по точному английскому имени (первый результат поиска).
Замечания: av-ing112 и ранее взятый av-ing28 (Mithril Tube) имеют один и тот же значок inv_musket_01 (так в WoW). Значок av-ing104 (inv_potion_12) тот же, что у Flask of Big Mojo. Радиус скругления подобран на глаз по av-ing4.webp.

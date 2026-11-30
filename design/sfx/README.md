# Звуки — исходники

`source/` — файлы в том виде, как их прислал пользователь (имена с сайтов). В приложении — копии под короткими именами в `app/assets/sfx/` (источник и лицензия каждого — в `app/assets/sfx/CREDITS.txt`).

| Исходный файл | В приложении | Где звучит |
|---|---|---|
| freesound_community-dice-95077.mp3 | dice.mp3 | каждый бросок |
| universfield-sad-trumpet-278822.mp3 | fail.mp3 | проваленный бросок |
| mixkit-cool-interface-click-tone-2568.wav | click.wav | щелчки по кнопкам |
| freesound_community-1911-reload-6248.mp3 | reload-pistol.mp3 | перезарядка пистолета |
| dragon-studio-gun-reload-2-504027.mp3 | reload-rifle.mp3 | перезарядка автомата и винтовки |
| freesound_community-shotgun-reload-sfx-36524.mp3 | reload-shotgun.mp3 | перезарядка дробовика |
| freesound_community-clean-revolver-reload-6889.mp3 | reload-revolver.mp3 | перезарядка револьвера |
| freesound_community-single-pistol-gunshot-33-37187.mp3 | shot-revolver.mp3 | выстрел револьвера |
| mrfriends-pistol-shot-233473.mp3 | shot-pistol.mp3 | выстрел пистолета |
| freesound_community-shot-rifle-39-mm-37542.mp3 | shot-rifle.mp3 | выстрел винтовки |
| freesound_community-burstfirewav-14443.mp3 | shot-burst.mp3 | очередь автомата |
| freesound_community-080902_shotgun-39753.mp3 | shot-shotgun.mp3 | выстрел дробовика |
| u_2c8g87fmmx-bow-sound-596323.mp3 | shot-bow.mp3 | выстрел из лука |
| freesound_community-crossbow-firing-95020.mp3 | shot-crossbow.mp3 | выстрел из арбалета |
| 54427377-sword-slash-476148.mp3 | swing-sword.mp3 | удар мечом, саблей, клинком |
| freesound_community-knife-slice-41231.mp3 | swing-knife.mp3 | удар ножом, кинжалом |
| freesound_community-axe-slash-1-106748.mp3 | swing-axe.mp3 | удар топором, булавой, палицей, молотом |
| freesound_community-hq-explosion-6288.mp3 | explosion.mp3 | граната, взрывчатка, взрывной урон |
| soumages-nuke-333673.mp3 | nuke.mp3 | ядерный удар (массовый бой) |
| koiroylers-fireball-impact-351961.mp3 | spell-fire.mp3 | огненные заклинания и атаки огнем (по названию: Fireball, Fire Bolt, «Огненный шар», «Пламя»…) |
| dragon-studio-lightning-strike-386161.mp3 | spell-lightning.mp3 | заклинания и атаки молнией (Lightning, Shocking Grasp, «Молния», «Взрывная молния»…) |
| dragon-studio-elemental-spell-impact-water-478377.mp3 | spell-water.mp3 | заклинания воды (Water, Wave, Tide, «Водяной», «Волна»…) |
| dragon-studio-earth-spell-impact-478381.mp3 | spell-earth.mp3 | заклинания земли и камня (Earth, Stone, Quake, «Каменный», «Землетрясение»…) |
| dragon-studio-elemental-spell-impact-wind-478376.mp3 | spell-air.mp3 | заклинания воздуха и ветра (Wind, Air, Gust, Storm, «Вихрь», «Порыв ветра»…) |
| yodguard-casting-magic-4-382380.mp3 | spell-arcane.mp3 | тайная магия и силовые заклинания (Arcane, Force, Magic Missile, Eldritch Blast, «Магическая стрела»…) |
| dragon-studio-ice-spell-impact-448563.mp3 | spell-ice.mp3 | заклинания льда и холода (Ice, Frost, Cold, Freeze, «Ледяная стрела», «Мороз»…) |
| dragon-studio-holy-spell-cast-450460.mp3 | spell-holy.mp3 | святая магия: благословения, исцеление, кара, свет (Holy, Divine, Smite, Bless, Heal, «Исцеление», «Благословение»…) |
| yodguard-dark-magic-6-378652.mp3 | spell-dark.mp3 | темная магия, тень, бездна, некромантия, проклятия (Dark, Shadow, Void, Abyss, Necro, Curse, «Тень», «Бездна»…) |

Как подключить новый звук: положить исходник сюда, копию — в `app/assets/sfx/` под коротким именем, строку — в `CREDITS.txt`, заклинание — в `Ammo.SPELLS` (образец названия и файл), вид оружия — в таблицы `Ammo.SFX_SHOT`, `SFX_SWING`, `SFX_RELOAD` (`app/u-ammo.js`; вид определяет `Ammo.gunKind` по названию оружия).

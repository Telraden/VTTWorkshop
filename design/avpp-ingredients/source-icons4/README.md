# Значки рунических жезлов и их ингредиентов (0.042e)

Оригинальные значки WoW (поле `icon` подсказки Wowhead TBC, `https://nether.wowhead.com/tbc/ru/tooltip/item/<id>`), файлы `https://wow.zamimg.com/images/wow/icons/large/<icon>.jpg`, 56×56.
`map.txt` — id предмета АвПП и имя значка; `conv.py` (как `source-icons2/conv.py`) делает webp 320×320 со скругленными углами в `out/`, оттуда — в `app/systems/avpp/art/items/<id>.webp`.
Запуск: `cd design/avpp-ingredients/source-icons4 && py conv.py`.

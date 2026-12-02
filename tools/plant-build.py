# Заклинания Plant Spells (GURPS Magic: Plant Spells, SJ Games, 2010) → app/systems/gurps4/lib/spells-plant.json.
# Числа (цена, время, срок, требования) — из книги; описания в поле text — короткий пересказ своими словами; русские названия — свои.
# Запуск: py tools/plant-build.py
import json, io, re
LIB = json.load(io.open('app/systems/gurps4/lib/spells.json', encoding='utf-8'))
BY = {s['name']: s for s in LIB}


def mag(n):
    return {"type": "prereq_list", "all": False, "prereqs": [
        {"type": "trait_prereq", "has": True, "name": {"compare": "is", "qualifier": "magery"}, "level": {"compare": "at_least", "qualifier": n}, "notes": {"compare": "does_not_contain", "qualifier": "one college"}},
        {"type": "trait_prereq", "has": True, "name": {"compare": "is", "qualifier": "magery"}, "level": {"compare": "at_least", "qualifier": n}, "notes": {"compare": "contains", "qualifier": "one college (plant)"}}]}


def sp(n):
    return {"type": "spell_prereq", "sub_type": "name", "has": True, "qualifier": {"compare": "is", "qualifier": n.lower()}, "quantity": {"compare": "at_least", "qualifier": 1}}


def col(n):
    return {"type": "spell_prereq", "sub_type": "college", "has": True, "qualifier": {"compare": "contains", "qualifier": "Plant"}, "quantity": {"compare": "at_least", "qualifier": n}}


def tr(n):
    return {"type": "trait_prereq", "has": True, "name": {"compare": "is", "qualifier": n}}


def pre(*xs):
    out = []
    for x in xs:
        if isinstance(x, int):
            out.append(mag(x))
        elif isinstance(x, tuple) and x[0] == 'col':
            out.append(col(x[1]))
        elif isinstance(x, tuple) and x[0] == 'tr':
            out.append(tr(x[1]))
        else:
            out.append(sp(x))
    return {"type": "prereq_list", "all": True, "prereqs": out} if out else None


# (en, ru, стр., сложность, класс, цена, поддержание, время, срок, сопротивление, требования, пересказ)
T = [
    ('Blade of Grass', 'Травяной клинок', 10, 'h', 'Regular', '1 за каждые 12 дюймов', 'Половина', '1 sec', '1 min', '', pre('Shape Plant'), 'Стебель травы становится ножом или мечом; тип клинка зависит от длины стебля (от малого ножа до двуручного меча).'),
    ('Bloodsucking Branches', 'Кровососущие ветви', 11, 'h', 'Area', '2', 'Половина', '1 sec × радиус', '1 min', '', pre(1, ('col', 6), 'Weaken Blood'), 'Ветви кустов в области хлещут по проходящим и пьют кровь: жертва оглушена, пока не пройдет бросок ИН, и теряет 1 ЕУ в секунду.'),
    ('Body of Leaves', 'Тело из листьев', 11, 'h', 'Regular', '5', '2', '4 sec', '1 hr', 'HT', pre('Body of Slime', 'Plant Form Other'), 'Тело цели превращается в кучу листьев: незаметность на природе, хрупкость к ветру и огню.'),
    ('Buoyant Plant Life', 'Плавучие растения', 11, 'h', 'Area', '½ / 1 / 2 по глубине', 'Половина', '30 sec', '1 min', '', pre(1, 'Identify Plant'), 'Растения на воде не тонут: по цене — ненадолго под водой, почти целиком или всегда на поверхности.'),
    ('Capturing Vines', 'Хватающие лозы', 12, 'h', 'Area', '1', 'Половина', '4 sec', '1 min', '', pre('Grasping Branch'), 'Лозы протягиваются и хватают всех рядом, как «Связывание» 15 с ограничением по окружению.'),
    ('Change Species', 'Смена вида', 12, 'vh', 'Regular', 'СМ×2 (тот же тип, не меньше 2) или СМ×4 (другая группа, не меньше 4)', 'Половина', '30 sec', '1 hr', 'IQ+5', pre(2, 'Reverse Plant Growth'), 'Растение меняет вид (подсолнух — тюльпан, желудь — орех); масса меняется не больше чем на 20%.'),
    ('Create Paper', 'Создание бумаги', 12, 'h', 'Regular', '1 за стопку из 25 листов или лист 5×5 футов', '', '4 min', 'Permanent', '', pre(2, 'Heal Plant'), 'Создает бумагу из пеньки или древесной массы без растений рядом; знакомый вид бумаги, цвет по выбору.'),
    ("Druid's Panacea", 'Панацея друида', 12, 'vh', 'Regular', '1-3', '', '10 min', '-', '', pre(3, 'Body of Wood', ('tr', 'Plant Empathy')), 'У подножия большого живого дерева цель лечится на (СМ дерева × энергия) ЕЖ и получает одно из лечащих заклинаний на выбор. Раз в день.'),
    ('Fast Plant Growth', 'Быстрый рост растений', 12, 'h', 'Area', '2', 'Половина (+1 за каждую добавленную клетку)', '30 sec', '1 min', 'IQ+5', pre(1, 'Plant Growth'), 'Растения разрастаются на соседнюю клетку каждую минуту; давят и толкают предметы.'),
    ('Forest Defense', 'Защита леса', 13, 'h', 'Blocking', '1-3', '', '', '-', '', pre('Animate Plant'), 'Растения в двух ярдах заслоняют цель от атак: каждая единица энергии дает СП 3.'),
    ('Gather Moss', 'Собирающийся мох', 13, 'vh', 'Regular', '3', '2', '3 sec', '5 sec', 'HT', pre('Fast Plant Growth', 'Hair Growth'), 'Липкий мох растет на цели от рук и ног к шее и голове; в конце цель задыхается и слепнет.'),
    ('Grasping Branch', 'Цепкая ветвь', 14, 'h', 'Regular', '2', '2', '3 sec', '10 min', 'IQ+5', pre(2, 'Animate Plant'), 'Ветка дерева оживает (ИН 5): хватает, таскает вещи и подшучивает над людьми.'),
    ('Green Death', 'Зеленая смерть', 14, 'h', 'Regular', '6', '', '30 sec', '1 hr', 'HT', pre(2, 'Create Plant', 'Sickness'), 'Внутри цели растут зеленые побеги; яд 1d−1 токсичного раз в пять минут, до 13 циклов.'),
    ('Green Telurgy', 'Зеленая связь', 14, 'h', 'Regular', 'равна СМ растения (не меньше 2)', '1', '30 sec', '5 min', '', pre('Plant Speech'), 'Растение — «телефонная линия»: двое, коснувшиеся его, говорят мыслями. Нужен бросок Воли+3.'),
    ('Harvest', 'Сбор урожая', 14, 'h', 'Area', '¼', '', '20 sec на ярд радиуса', '-', '', pre(1, 'Apportation', 'Identify Plant', 'Measurement'), 'Урожай в области сам собирается в кучу. Акр — 10 энергии и 13 минут.'),
    ('Hypnotic Leaves', 'Гипнотические листья', 15, 'h', 'Area', '2', 'Половина', '4 sec', '1 min', 'IQ', pre(1, 'Daze', 'Plant Sense'), 'Листья заворожено шевелятся: увидевший их без броска ИН замирает и не чувствует течения времени.'),
    ('Improved Firewood', 'Улучшенные дрова', 15, 'h', 'Regular', '1 за фунт', '', '10 sec на 5 фунтов', 'Permanent', '', pre('Identify Plant'), 'Дрова горят втрое дольше, без шума и дыма, но загораются только от самого мага.'),
    ('Invoke Fence', 'Призыв изгороди', 15, 'h', 'Regular', '3 на каждые 10 ярдов', '', '2 min', '-', '', pre(2, 'Heal Plant'), 'Из веток и коры в полумиле собирается невысокая (3 фута) обычная изгородь.'),
    ('Join Plants', 'Сращивание растений', 15, 'h', 'Regular', '3 (4 для неживого материала)', '', '10 sec', 'Permanent', 'IQ+5', pre('Shape Plant'), 'Сращивает растения одного типа: плетет веревки, соединяет листья, скрепляет ветки.'),
    ('Miniaturize Plant', 'Уменьшение растения', 16, 'vh', 'Regular', '1 за каждый уровень СМ выше −10', '1 в минуту', '30 sec', '1 min', 'SM+IQ', pre(2, 'Reverse Plant Growth'), 'Растение сжимается до шести дюймов; по окончании удваивает рост каждую секунду.'),
    ('Plant to Object', 'Растение в предмет', 16, 'h', 'Regular', '2 на каждые 5 фунтов', '', 'равно цене в секундах', 'Permanent', 'IQ+6', pre(1, 'Shape Plant'), 'Живое растение становится простым предметом из того же материала: доска, дубинка, посох, кол.'),
    ('Razor Grass', 'Острая трава', 16, 'h', 'Area', '1 (дороже для делителя брони и урона)', '1', '10 sec', '10 min', '', pre(1, 'Essential Wood', 'Plant Growth'), 'Трава режет идущих 1d−3 рубящего за секунду движения (в густой — 1d−1, минимум 1).'),
    ('Resilient Vegetation', 'Стойкие растения', 17, 'h', 'Area', '1 (вдвое — вся категория)', '1', '1 min', '1 min', '', pre(1, 'Shape Plant'), 'Выбранные виды растений (до трех) получают СП 5, а бьющие по ним — −3 к попаданию.'),
    ('Reverse Plant Growth', 'Обратный рост растений', 17, 'h', 'Regular', '2', '2', '1 sec', '30 sec', 'IQ', pre(1, 'Plant Growth'), 'Растение стареет в обратную сторону вплоть до семени: дуб — за восемь минут.'),
    ('Run Across Treetops', 'Бег по кронам', 17, 'h', 'Regular', '2', '2', '1 sec', '1 min', 'HT', pre('Breakfall Plants', 'Levitation'), 'Цель бежит по верхушкам деревьев, как по покрывалу; медленнее бега шагом нельзя.'),
    ('Searching Roots', 'Ищущие корни', 18, 'h', 'Information', '2', '1', '5 min', '10 sec', '', pre(2, 'Animate Plant'), 'Корни растения ищут под землей воду, нефть, клады, склепы; запас успеха определяет подробности.'),
    ('See Plant Health', 'Здоровье растений', 19, 'h', 'Area; Information', '1', '1', '1 sec', '30 sec', '', pre('Seek Plant'), 'Больные и поврежденные растения в области выделяются; при запасе 5+ — причина, остаток дает бонус к Выслеживанию.'),
    ('Shuriken Leaf', 'Лист-сюрикен', 19, 'h', 'Regular', '1 (3 — урон 1d+2 / 1d+1)', '', '1 sec', '-', '', pre(1, 'Blade of Grass'), 'Лист срывается и летит в цель: ½D 20, Макс. 40, Точ. 1; 1d рубящего или 1d−1 колющего. Попадание — Врожденная атака (Projectile).'),
    ('Slimy Skin', 'Скользкая кожа', 19, 'h', 'Regular', '5', '4', '3 sec', '1 min', 'Will', pre('Shape Water', 'Wooden Arm'), 'Кожа покрыта тиной: не удержать, +6 к Освобождению, не лазать; оружие выскальзывает.'),
    ('Spying Blossom', 'Цветок-шпион', 19, 'h', 'Regular', '3', '1 (2, если сорван)', '10 sec', '5 min', '', pre('Plant Sense'), 'Цветок передает магу зрение, слух и запах с любого расстояния.'),
    ('Toxic Plant', 'Ядовитое растение', 19, 'h', 'Regular', '1 (кашель, зуд, чихание) / 3 (оцепенение, рвота) / 5 (эйфория) / 8 (паралич)', 'Половина', '1 min', '2 min', '', pre(1, 'Plant Growth', 'Sickness'), 'Растение получает ИН 3 и выпускает пар против подошедших; цель сопротивляется ЗД.'),
    ('Trapped Light', 'Пойманный свет', 20, 'h', 'Regular', '3', '1', '5 sec', '10 min', '', pre('Flash', 'Plant Growth'), 'Яркий свет заперт в ветке или желуде; при разломе слепит смотрящих (бросок ЗД).'),
    ('Tree Bark Armor', 'Броня из коры', 20, 'h', 'Regular', '4', '3', '4 sec', '10 min', '', pre(1, 'Essential Wood', 'Shape Plant'), 'Кора дерева обвивает стоящего у ствола: СП 5 везде, кроме лица и ступней, 25 фунтов.'),
    ('Treetop Blink', 'Прыжок на верхушку', 20, 'h', 'Blocking', '3', '', '', '-', '', pre(2, 'Forest Defense', 'Run Across Treetops'), 'Мгновенный перенос цели на вершину самого высокого дерева в 20 ярдах; потом бросок ЛВ или Чувства тела+5.'),
    ('Undergrowth Ambush', 'Засада корней', 21, 'h', 'Regular', '3', 'Половина', '6 sec', '15 sec', '', pre('Searching Roots'), 'Корни высокого дерева хватают всех в радиусе, валят и прижимают к земле.'),
    ('Wooden Arm', 'Деревянная рука', 21, 'h', 'Regular', '3 (одна рука) / 4 (обе)', '2', '1 sec', '5 min', 'HT', pre(1, ('col', 6)), 'Рука до бицепса становится деревом: СП 4, удар +1 за кость, кровь останавливается.'),
    ('Woodfall', 'Падающее дерево', 21, 'h', 'Regular', '2 за фунт (до 10 за 5 фунтов)', 'Столько же', '1 sec', '10 sec', '', pre('Rain of Nuts'), 'Ветка, плод или шишка падает на макушку цели: 1d−3 дробящего, +2 за фунт; защиты почти не помогают.'),
]
# заимствованные заклинания: как у основного, но свои требования
D = [
    ('Breakfall Plants', 'Падение на растения', 'Slow Fall', 13, pre(1, 'Apportation', 'Walk Through Plants'), 'Как «Slow Fall», но скорость падения гасится в последнюю десятую секунды; приземлиться надо на живое растение.'),
    ('Exploding Vegetable', 'Взрывающийся овощ', 'Explode', 13, pre('Shape Plant'), 'Как «Explode», но только для помидора, початка, кочана, апельсина и подобного.'),
    ('Fling Fruit', 'Метание плода', 'Poltergeist', 13, pre(1, 'Apportation', 'Shape Plant'), 'Как «Poltergeist», но летят только плоды и овощи.'),
    ('Grant Plant Intelligence', 'Дарование разума растению', 'Wisdom', 13, pre(2, 'Plant Speech'), 'Как «Wisdom»: растение временно получает ИН; 3 энергии за уровень, максимум 15, треть на поддержание.'),
    ('Summon Dryad', 'Призыв дриады', 'Summon Air Elemental', 13, pre(1, 'Sense Spirit', ('col', 7)), 'Как «Summon Air Elemental»: зовет дриаду в полумиле; цена 23.'),
    ('Vine to Snake', 'Лоза в змею', 'Create Animal', 13, pre(2, 'Create Plant'), 'Как «Create Animal»: лоза становится гремучей змеей.'),
    ('Wood Golem', 'Деревянный голем', 'Golem', 13, pre('Animation', 'Enchant', 'Shape Plant'), 'Как «Golem»: глиняный голем с СЛ +2, ЕЖ +10, СП 4, горючий; цена 360.'),
    ('Process Plant/TL', 'Переработка растений', None, 16, pre(2, 'Distill', 'Heal Plant'), 'Растение превращается в производное вещество (мак — героин, кора хинного дерева — хинин); доз столько, на сколько запас успеха, минимум одна.'),
]
OVR = {
    'Grant Plant Intelligence': {'casting_cost': '3 за уровень ИН', 'maintenance_cost': 'Треть'},
    'Summon Dryad': {'casting_cost': '23'},
    'Wood Golem': {'casting_cost': '360'},
    'Process Plant/TL': {'difficulty': 'iq/vh', 'spell_class': 'Regular', 'resist': 'IQ+7', 'casting_cost': '3', 'casting_time': '30 sec', 'duration': 'Permanent', 'maintenance_cost': '-'},
}
out = []


def slug(en):
    return 'plant-' + re.sub(r'[^a-z]+', '-', en.lower()).strip('-')


for en, ru, pg, df, cls, cost, mt, tm, du, rs, pr, tx in T:
    e = {'id': slug(en), 'name': en, 'ru': ru, 'reference': 'PS' + str(pg), 'tags': ['Plant'], 'difficulty': 'iq/' + df,
         'college': ['Plant'], 'spell_class': cls, 'casting_cost': cost, 'maintenance_cost': mt or '-', 'casting_time': tm or '1 sec', 'duration': du or '-',
         'power_source': 'Arcane', 'src': 'PS', 'text': tx}
    if rs:
        e['resist'] = rs
    if pr:
        e['prereqs'] = pr
    out.append(e)
for en, ru, base, pg, pr, tx in D:
    b = BY.get(base, {}) if base else {}
    e = {'id': slug(en), 'name': en, 'ru': ru, 'reference': 'PS' + str(pg), 'tags': ['Plant'], 'difficulty': b.get('difficulty', 'iq/h'),
         'college': ['Plant'], 'spell_class': b.get('spell_class', 'Regular'), 'casting_cost': b.get('casting_cost', ''), 'maintenance_cost': b.get('maintenance_cost', '-'),
         'casting_time': b.get('casting_time', '1 sec'), 'duration': b.get('duration', '-'), 'power_source': 'Arcane', 'src': 'PS', 'prereqs': pr, 'text': tx}
    if b.get('resist'):
        e['resist'] = b['resist']
    e.update(OVR.get(en, {}))
    out.append(e)
names = {s['name'].lower() for s in LIB} | {o['name'].lower() for o in out}
miss = set()


def walk(p, who):
    if not isinstance(p, dict):
        return
    if p.get('type') == 'spell_prereq' and p.get('sub_type') == 'name' and p['qualifier']['qualifier'] not in names:
        miss.add((who, p['qualifier']['qualifier']))
    for x in p.get('prereqs', []) or []:
        walk(x, who)


for o in out:
    walk(o.get('prereqs'), o['name'])
print('записей', len(out), 'неизвестные требования:', sorted(miss))
io.open('app/systems/gurps4/lib/spells-plant.json', 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, indent=1))

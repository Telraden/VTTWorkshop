"""Правки скриптов и стилей гайда 1.22b (замечания аудита 1.22c).

- «Развернуть все»: подпись считается сразу при загрузке (вкладка 5 открывается с раскрытыми разделами);
- переход по ссылке «Класс: X» — на карточку класса (avppGo);
- поиск находит предметы прайса по названию (строка .irow в индексе);
- мертвый код переключателя «Серое / Белое» (.qsw, body.qgray, .pg/.pw) убран.
Каждая замена должна сработать ровно один раз — иначе сборка падает.
"""
import re

LOG = []

JS = [
    # подпись кнопки «Развернуть все» — сразу по состоянию разделов
    ("sec.addEventListener('toggle',lab,true);b.addEventListener('click'",
     "sec.addEventListener('toggle',lab,true);lab();b.addEventListener('click'"),
    # avppGo: «Класс: X» — карточка класса
    ("if(!title)return;var sec=document.getElementById(tid);if(!sec)return;var el=null;\n sec.querySelectorAll(",
     "if(!title)return;var sec=document.getElementById(tid);if(!sec)return;var el=null;\n"
     " if(title.indexOf('Класс: ')===0){var ct=title.slice(7);sec.querySelectorAll('article.card .body>h3').forEach(function(h){if(!el&&h.textContent.trim()===ct)el=h.closest('article.card');});}\n"
     " else sec.querySelectorAll("),
    # findSec — так же
    ("function findSec(sec,title){var res=null;sec.querySelectorAll(",
     "function findSec(sec,title){var res=null;if(title.indexOf('Класс: ')===0){var ct=title.slice(7);sec.querySelectorAll('article.card .body>h3').forEach(function(h){if(!res&&h.textContent.trim()===ct)res=h.closest('article.card');});return res;}sec.querySelectorAll("),
    # поиск: строки предметов прайса
    ("sec.querySelectorAll('tr,li,p,summary,h3,h4,.kv,.pr,details>div').forEach(function(el){",
     "sec.querySelectorAll('tr,li,p,summary,h3,h4,.kv,.pr,details>div,.irow').forEach(function(el){"),
    # переключатель «Серое / Белое»: разметки больше нет
    ("document.addEventListener('click',function(e){var b=e.target.closest('.qsw button');if(!b)return;e.preventDefault();e.stopPropagation();var g=b.dataset.q==='g';document.body.classList.toggle('qgray',g);document.querySelectorAll('.qsw button').forEach(function(x){x.classList.toggle('on',(x.dataset.q==='g')===g);});});\n",
     ""),
]

CSS_RULES = [r'th\.qth \.qsw\{[^}]*\}', r'\.qsw\{[^}]*\}', r'\.qsw button\{[^}]*\}', r'\.qsw button\.on\{[^}]*\}', r'\.pg\{display:none\}',
             r'body\.qgray \.pg\{[^}]*\}', r'body\.qgray \.pw\{[^}]*\}']

# «▾ Свернуть» в шапке раскрытой карточки не помещался в кнопку 30 px и вылезал за рамку («рнуть», +7 px на 390);
# свернуть можно стрелкой в шапке и кнопкой «Свернуть» внизу карточки
CSS_ADD = '\n.tog.open>.body>.tg::before{content:none!important}\n'


def cardable(R):
    """Таблица качества 11.2 (в 1.22c 5 колонок) — карточками на узком экране, как остальные широкие таблицы."""
    n = 0
    for t in R.iter():
        if t.tag != 'table':
            continue
        ths = [x.textc().strip() for x in t.iter() if x.tag == 'th']
        if ths[:4] == ['Качество', 'Множитель цены', 'Вес', 'Дальность'] and 'cardable' not in (t.get('class') or ''):
            t.set('class', ((t.get('class') or '') + ' cardable').strip()); t.raw = None
            for tr in [x for x in t.iter() if x.tag == 'tr']:
                tds = [x for x in tr.kids if x.tag == 'td']
                for i, td in enumerate(tds):
                    if i and i < len(ths):
                        td.set('data-label', ths[i]); td.raw = None
            n += 1
    assert n == 1, ('таблица качества', n)
    LOG.append('таблица качества 11.2: карточками на узком экране')


# запись v.1.22a в «Списке изменений»: суммы в нынешней мерке (после деления денег на 10 в 1.22d), как в лоре
# «Список изменений: обзор» — чтобы старые цены и курс нигде не оставались
OLDLOG = [
    ('1 единица энергии чар — 8с,', '1 единица энергии чар — 80м,'),
    ('Руда подорожала пропорционально множителям материалов: медь 12с 50м, олово 10с, железо 25с, мифрил 1з 25с, торий 2з, истинное серебро 2з 50с, темное железо 3з 75с.',
     'Руда в цене по множителям материалов: медь 13м, олово 10м, железо 25м, мифрил 1с 25м, торий 2с, истинное серебро 2с 50м, темное железо 3с 75м.'),
    ('малое 2 единицы за 3с, обычное 1к+1 за 10с, крупное 2к+2 за 40с.', 'слабое — 2 единицы за 2с, обычное — 1к+1 за 6с, сильнейшее — 2к+2 за 80с.'),
    ('за одно посещение, 5с за каждые 5', 'за одно посещение, 50м за каждые 5'),
    ('по курсу $1 ≈ 25м;', 'по курсу $1 ≈ 2,5м;'),
]


def oldlog(R):
    sec = next(n for n in R.iter() if n.tag == 'section' and n.get('id') == 'tpn')
    texts = [n for n in sec.iter() if n.tag is None and n.text]
    for a, b in OLDLOG:
        hits = [n for n in texts if a in n.text]
        assert len(hits) == 1, ('запись 1.22a', a[:50], len(hits))
        hits[0].text = hits[0].text.replace(a, b)
        LOG.append('1.22a: ' + b[:40])


def run(R):
    cardable(R)
    oldlog(R)
    scripts = [s for s in R.iter() if s.tag == 'script' and s.kids]
    for a, b in JS:
        hits = [s for s in scripts if a in s.kids[0].text]
        assert len(hits) == 1 and hits[0].kids[0].text.count(a) == 1, ('патч скрипта', a[:60], len(hits))
        hits[0].kids[0].text = hits[0].kids[0].text.replace(a, b)
        LOG.append('скрипт: ' + a[:50])
    st = [s for s in R.iter() if s.tag == 'style' and s.kids]
    assert len(st) == 1
    t = st[0].kids[0].text
    for r in CSS_RULES:
        t, n = re.subn(r + r'\n?', '', t)
        assert n == 1, ('css', r, n)
        LOG.append('css убрано: ' + r)
    if CSS_ADD:
        t += CSS_ADD
        LOG.append('css добавлено')
    st[0].kids[0].text = t

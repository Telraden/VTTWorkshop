"""Доработки 1.22c: вкладка «Списки заклинаний», сдвиг нумерации, ссылки из карточек классов,
предметы стартового набора и обучения езде, фраза о союзнике-бесе."""
import re
from dom import Node, parse
import merge as M
import items as IT
from items_lib import ITEMS

LOG = []
NEW_ID = 'tsp'
NEW_NUM = 8          # место новой вкладки: после «Классов» (7)
TITLE = 'Списки заклинаний'


def first(n, tag, c=None):
    for x in n.iter():
        if x.tag == tag and (c is None or x.has(c)):
            return x
    return None


def sec_by_id(R, i):
    return next(n for n in R.iter() if n.tag == 'section' and n.get('id') == i)


def a_x(text, tab, sec=None):
    a = Node('a', [('class', 'x'), ('href', '#'), ('data-tab', tab)] + ([('data-sec', sec)] if sec else []))
    a.append(Node(None, text=text))
    return a


# --- предметы без места в прайсе
def add_kit_items(R):
    t13 = sec_by_id(R, 't13')
    where = {'avk-totem-earth': 'Снаряжение', 'avk-totem-fire': 'Снаряжение', 'avk-totem-water': 'Снаряжение',
             'avk-totem-air': 'Снаряжение', 'avk-hearth': 'Снаряжение', 'avk-ride1': 'Услуги', 'avk-ride2': 'Услуги'}
    for x in ITEMS:
        if x['id'] not in where:
            continue
        det = next(d for d in t13.iter() if d.tag == 'details' and d.kids and d.kids[0].tag == 'summary' and d.kids[0].textc().strip() == where[x['id']])
        il = first(det, 'div', 'ilist')
        h = IT.new_item_html(x)
        if not x['value']:
            # не продается: цены нет — «—» только в цене, слово «бесплатно» в описании остается
            h = re.sub(r'(<span class="ipr qc">|<b>Цена</b> )бесплатно', r'\g<1>—', h)
        for k in parse(h).kids:
            il.append(k)
        LOG.append('предмет %s «%s» → %s' % (x['id'], x['name'], where[x['id']]))


# --- союзник-бес: без упоминания приложения
def warlock(R):
    old = re.compile(r'В приложении союзник — (черта «Союзник: бес \(25%, постоянно\)» \(25% очков — 1, «постоянно» ×4, итого 4; B36\)) и шаблон «Бес» в конструкторе врагов\.')
    n = 0
    for t in R.iter():
        if t.tag is None and 'В приложении союзник' in t.text:
            t.text, k = old.subn(r'Союзник — \1 и шаблон «Бес».', t.text)
            n += k
    LOG.append('фраза о союзнике-бесе переписана: %d' % n)


# --- упоминания приложения в текстах компендиума (гайд — отдельный документ)
APP_TXT = [('В приложении стартовое оружие, доспехи и щиты', 'Стартовое оружие, доспехи и щиты')]


def app_mentions(R):
    n = 0
    for t in R.iter():
        if t.tag is None and t.parent is not None and t.parent.tag not in ('script', 'style'):
            for a, b in APP_TXT:
                if a in t.text:
                    t.text = t.text.replace(a, b); n += 1
    LOG.append('упоминания приложения переписаны: %d' % n)


# --- нумерация: вкладки с номером ≥ 8 сдвигаются на 1
def shift(n):
    n = int(n)
    return n + 1 if n >= NEW_NUM else n


def renumber(R):
    cnt = 0
    for x in R.iter():
        if x.tag == 'section' and x.get('id') == NEW_ID:
            continue
        if x.tag == 'span' and (x.has('num') or x.has('tn')) and x.kids and x.kids[0].tag is None:
            # не трогать узлы внутри новой вкладки
            p = x.parent
            while p is not None and not (p.tag == 'section' and p.get('id') == NEW_ID):
                p = p.parent
            if p is not None:
                continue
            t = x.kids[0].text
            nt = re.sub(r'^(\d+)', lambda m: str(shift(m.group(1))), t)
            if nt != t:
                x.kids[0].text = nt; cnt += 1
    # оглавления и меню: номер в span.tn уже сдвинут выше; подписи pager
    for a in R.iter():
        if a.tag == 'a' and a.has('x') and a.parent is not None and a.parent.has('pager') and a.kids and a.kids[0].tag is None:
            t = a.kids[0].text
            nt = re.sub(r'^(← )?(\d+)\.', lambda m: (m.group(1) or '') + str(shift(m.group(2))) + '.', t)
            if nt != t:
                a.kids[0].text = nt; cnt += 1
    LOG.append('нумерация: изменено %d подписей' % cnt)


def shift_refs(R):
    """Ссылки «АвПП N.M» в тексте 1.22b — до переноса текстов и предметов: компендиум и данные уже в нумерации 1.22c."""
    cnt = 0
    for t in R.iter():
        if t.tag is None and t.parent is not None and t.parent.tag not in ('script', 'style') and 'АвПП ' in t.text:
            nt = re.sub(r'АвПП (\d+)\.(\d+)', lambda m: 'АвПП %d.%s' % (shift(m.group(1)), m.group(2)), t.text)
            if nt != t.text:
                t.text = nt; cnt += 1
    LOG.append('ссылки «АвПП N.M» в тексте 1.22b: %d' % cnt)


def link_refs(R):
    """«АвПП N.M» в карточках предметов → ссылка a.x на подраздел (после нумерации)."""
    idx = {}
    for sec in R.iter():
        if sec.tag == 'section' and sec.has('tab'):
            for h in sec.iter():
                if h.tag == 'h3' and h.has('sub'):
                    num = first(h, 'span', 'num')
                    if num is not None:
                        t = ''.join(k.textc() for k in h.kids if k is not num).strip()
                        idx[num.textc().strip().rstrip('.')] = (sec.get('id'), t)
    n = 0
    t13 = sec_by_id(R, 't13')
    for card in [c for c in t13.iter() if c.tag == 'div' and c.has('icard')]:
        for t in [x for x in card.iter() if x.tag is None and 'АвПП ' in x.text and (x.parent.tag != 'a')]:
            parts = re.split(r'(АвПП \d+\.\d+)', t.text)
            if len(parts) == 1:
                continue
            rep = []
            for i, s in enumerate(parts):
                if i % 2 and s[5:] in idx:
                    rep.append(a_x(s, *idx[s[5:]])); n += 1
                elif s:
                    rep.append(Node(None, text=s))
            p = t.parent; i = p.kids.index(t); p.kids[i:i + 1] = rep
            for r in rep:
                r.parent = p
    LOG.append('ссылки «АвПП N.M» в карточках предметов: %d' % n)


# --- вкладка «Списки заклинаний»
def wiki(nodes_root, own_titles):
    """[[Заголовок]] → ссылка a.x: на раздел новой вкладки, на «Магию и ресурсы классов», на вкладку «Классы»."""
    for t in list(nodes_root.iter()):
        if t.tag is None and '[[' in t.text:
            parts = re.split(r'\[\[([^\]]+)\]\]', t.text)
            rep = []
            for i, s in enumerate(parts):
                if i % 2 == 0:
                    if s:
                        rep.append(Node(None, text=s))
                elif s in own_titles:
                    rep.append(a_x(s, NEW_ID, s))
                elif s in ('Магия и ресурсы классов', 'Что может выучить каждый класс'):
                    rep.append(a_x('«' + s + '»', 't4', s))
                else:
                    rep.append(a_x(s, 't4', 'Класс: ' + s))   # карточка класса (см. патч avppGo)
            p = t.parent
            i = p.kids.index(t)
            p.kids[i:i + 1] = rep
            for r in rep:
                r.parent = p


def conv(html, own):
    # гайд: «Магия и ресурсы классов» — раздел 7.3, а не страница; раздел «Что может выучить…» — ссылкой
    html = html.replace('на странице [[Магия и ресурсы классов]]', 'в разделе 7.3 [[Магия и ресурсы классов]]')
    html = html.replace('«Что может выучить каждый класс»', '[[Что может выучить каждый класс]]')
    r = parse(html)
    for x in r.iter():
        if x.tag == 'h3':
            x.tag = 'h4'; x.attrs = [('class', 'th')]; x.raw = None
    wiki(r, own)
    out = []
    for k in r.kids:
        if M.is_ws(k):
            continue
        if k.tag == 'a' or k.tag is None:
            out.append(k)
        else:
            out.append(keep_links(k))
    return out


def keep_links(n):
    """Как M.convert, но ссылки a.x оставляются как есть."""
    if n.tag == 'a' and n.has('x'):
        return n
    if n.tag is None:
        return Node(None, text=n.text)
    m = M.convert(Node(n.tag, list(n.attrs)), None)
    if n.tag == 'h4':
        m.attrs = [('class', 'th')]
    for k in n.kids:
        m.append(keep_links(k))
    return m


def spell_tab(R, d):
    pages = [p for p in d['pages'] if p['cat'] == TITLE]
    ov = next(p for p in pages if p['title'].endswith(': обзор'))
    sub = [p for p in pages if p is not ov]
    own = {p['title'] for p in sub}
    t4 = sec_by_id(R, 't4')
    h = ('<section class="tab" id="%s" hidden><h2><span class="num">%d.</span>%s<button type="button" class="tall">Развернуть все</button></h2></section>'
         % (NEW_ID, NEW_NUM, TITLE))
    sec = parse(h).kids[0]
    for k in conv(ov['html'], own):
        sec.append(k)
    for i, p in enumerate(sub, 1):
        det = parse('<details class="pt sec"><summary><h3 class="sub"><span class="num">%d.%d.</span>%s</h3></summary><div class="secb"></div></details>'
                    % (NEW_NUM, i, p['title'])).kids[0]
        body = first(det, 'div', 'secb')
        for k in conv(p['html'], own):
            body.append(k)
        sec.append(det)
    # pager
    pg = Node('div', [('class', 'pager')])
    pg.append(a_x('← 7. Классы', 't4'))
    nx = a_x('%d. Обучение →' % (NEW_NUM + 1), 't11'); nx.set('class', 'x nx')
    pg.append(nx)
    sec.append(pg)
    par = t4.parent
    i = par.kids.index(t4)
    nl = Node(None, text='\n')
    par.kids[i + 1:i + 1] = [nl, sec]
    nl.parent = par; sec.parent = par
    # соседние pager
    for a in t4.iter():
        if a.tag == 'a' and a.has('nx') and a.parent.has('pager'):
            a.set('data-tab', NEW_ID); a.kids = []; a.append(Node(None, text='%d. %s →' % (NEW_NUM, TITLE)))
    t11 = sec_by_id(R, 't11')
    for a in t11.iter():
        if a.tag == 'a' and a.parent is not None and a.parent.has('pager') and not a.has('nx'):
            a.set('data-tab', NEW_ID); a.kids = []; a.append(Node(None, text='← %d. %s' % (NEW_NUM, TITLE)))
    # меню и полоса вкладок
    nav = next(n for n in R.iter() if n.tag == 'nav' and n.has('tabs'))
    b4 = next(b for b in nav.iter() if b.tag == 'button' and b.get('data-t') == 't4')
    nb = parse('<button role="tab" aria-selected="false" data-t="%s"><span class="tn">%d</span>%s</button>' % (NEW_ID, NEW_NUM, TITLE)).kids[0]
    b4.parent.kids.insert(b4.parent.kids.index(b4) + 1, nb); nb.parent = b4.parent
    m4 = next(a for a in nav.iter() if a.tag == 'a' and a.get('data-mt') == 't4')
    na = parse('<a href="#" role="tab" data-mt="%s">Заклинания</a>' % NEW_ID).kids[0]
    m4.parent.kids.insert(m4.parent.kids.index(m4) + 1, na); na.parent = m4.parent
    LOG.append('вкладка «%s»: обзор и %d разделов' % (TITLE, len(sub)))
    return own


def class_links(R, d, own):
    """Строка «Список заклинаний класса: [[Заклинания: X]]» → ссылка в строке ссылок карточки класса."""
    t4 = sec_by_id(R, 't4')
    n = 0
    for p in d['pages']:
        if p['cat'] != 'Классы':
            continue
        m = re.search(r'Список заклинаний класса:</b>\s*\[\[([^\]]+)\]\]', p['html'])
        if not m or m.group(1) not in own:
            continue
        card = next(c for c in t4.iter() if c.tag in ('article', 'div') and c.has('card') and first(c, 'h3') is not None and first(c, 'h3').textc().strip() == p['title'])
        cl = first(card, 'p', 'clinks')
        if cl.kids:
            cl.append(Node(None, text=' · '))
        cl.append(a_x('Список заклинаний', NEW_ID, m.group(1)))
        n += 1
    LOG.append('ссылки «Список заклинаний» в карточках классов: %d' % n)

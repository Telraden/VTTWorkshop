"""Предметы и цены гайда по данным приложения (avpp.json): имена, цены, вес, профессии, ингредиенты, значки, металл, качество."""
import base64, json, os, re
from dom import Node, parse
from items_lib import *

ART = 'D:/Claude Projects/forge/app/'
CH = []  # журнал изменений


def ch(*a):
    CH.append(' '.join(str(x) for x in a))


def frag(html):
    return parse(html).kids


def first(n, tag, c):
    for x in n.iter():
        if x.tag == tag and x.has(c):
            return x
    return None


ICON_CACHE = {}


def icon_uri(x):
    p = x.get('icon')
    if not p:
        return None
    f = ART + p
    if not os.path.exists(f):
        return None
    if f not in ICON_CACHE:
        ICON_CACHE[f] = 'data:image/webp;base64,' + base64.b64encode(open(f, 'rb').read()).decode()
    return ICON_CACHE[f]


def set_text_after_b(p, label, new_nodes):
    """В p.istat заменить значение после <b>label</b> до ';'."""
    ks = p.kids
    i = next((j for j, k in enumerate(ks) if k.tag == 'b' and k.textc().strip() == label), None)
    if i is None:
        return False
    j = i + 1
    tail = None
    while j < len(ks):
        k = ks[j]
        if k.tag is None and ';' in k.text:
            tail = k.text[k.text.index(';'):]
            break
        j += 1
    rep = [Node(None, text=' ')] + new_nodes + ([Node(None, text=tail)] if tail is not None else [])
    p.kids[i + 1:j + 1 if tail is not None else len(ks)] = rep
    for r in rep:
        r.parent = p
    return True


def chips_node(lst):
    d = Node('div', [('class', 'ichips')])
    for c in lst:
        s = Node('span', [('class', 'ichip')]); s.append(Node(None, text=c)); d.append(s)
    return d


def want_chips(x):
    pf = prof(x['notes'])
    c = ([pf[0]] + ([pf[1]] if pf[1] else [])) if pf else []
    # инструменты профессий: профессия — по списку tools в profs
    if x['grp'] == 'Сырье и ремесло / Инструменты':
        c += [p['name'] for p in A['profs'] if x['name'] in (p.get('tools') or []) and p['name'] not in c]
    # fixM — металл уже в записи (ружья инженеров): материал не выбирается, отметки «Металл» нет
    if x.get('kind') and 'Металл' in x['notes'] and 'Металл' not in c and not x.get('fixM'):
        c.append('Металл')
    return c


def update_item(it, x):
    card = first(it, 'div', 'icard')
    gear = it.has('gear')
    # имя
    nm = first(it, 'span', 'inm')
    old = ''.join(k.textc() for k in nm.kids if k.tag != 'span').strip()
    if old != x['name']:
        t = next(k for k in nm.kids if k.tag is None)
        t.text = x['name'] + (' ' if gear and any(k.tag == 'span' for k in nm.kids) else '')
        ch('имя', x['id'], old, '→', x['name'])
    en = first(it, 'p', 'ien')
    if en.textc() != x['en']:
        ch('en', x['id'], en.textc(), '→', x['en'])
        en.kids = []; en.append(Node(None, text=x['en']))
    # значок
    pic = first(it, 'img', 'picon')
    u = icon_uri(x)
    if pic is not None and u and pic.get('src') != u:
        pic.set('src', u)
        ch('значок', x['id'])
    cp = copper(x)
    coins = coins_html(cp)
    ipr = first(it, 'span', 'ipr')
    st = first(card, 'p', 'istat')
    oldp = re.sub(r'\s', '', ipr.textc())
    if gear:
        if it.get('data-p') != str(cp):
            ch('цена', x['id'], x['name'], it.get('data-p'), '→', cp, 'м')
            it.set('data-p', str(cp))
        ipr.kids = []; [ipr.append(k) for k in frag(coins)]
        gp2 = first(st, 'span', 'gp2'); gp2.kids = []; [gp2.append(k) for k in frag(coins)]
        met = '1' if 'Металл' in x['notes'] else '0'
        if it.get('data-m') != met:
            ch('металл', x['id'], x['name'], it.get('data-m'), '→', met)
            it.set('data-m', met)
        if x.get('fixQ') == 'gray' and it.get('data-fq') != 'g':
            it.set('data-fq', 'g'); ch('всегда серое', x['id'], x['name'])
    else:
        # одна цена: качества у прочих предметов нет
        ipr.kids = []; [ipr.append(k) for k in frag(coins)]
        set_text_after_b(st, 'Цена', frag(coins))
        if oldp != re.sub(r'\s', '', re.sub('<[^>]+>', '', coins)):
            ch('цена', x['id'], x['name'], oldp, '→', re.sub('<[^>]+>', '', coins))
    # вес
    w = kg(x['weight'])
    if w:
        wtv = first(st, 'span', 'wtv')
        if wtv is not None:
            if abs(float(wtv.get('data-w')) - w[1]) > 1e-9:
                ch('вес', x['id'], wtv.get('data-w'), '→', w[1])
            wtv.set('data-w', ('%g' % w[1])); wtv.kids = []; wtv.append(Node(None, text=w[0]))
        else:
            ks = st.kids
            i = next((j for j, k in enumerate(ks) if k.tag == 'b' and k.textc().strip() == 'Вес'), None)
            if i is not None:
                oldw = ''.join(k.textc() for k in ks[i + 1:]).split(';')[0].strip()
                if oldw != w[0]:
                    ch('вес', x['id'], oldw, '→', w[0])
                set_text_after_b(st, 'Вес', [Node(None, text=w[0])])
    # чипы
    want = want_chips(x)
    cn = first(card, 'div', 'ichips')
    have = [c.textc() for c in cn.iter() if c.tag == 'span' and c.has('ichip')] if cn is not None else []
    if have != want:
        ch('чипы', x['id'], x['name'], have, '→', want)
        if cn is not None:
            card.kids.remove(cn)
        if want:
            i = card.kids.index(en) + 1
            nn = chips_node(want); nn.parent = card; card.kids.insert(i, nn)
    # ингредиенты
    ig = ingr(x['notes'])
    pi = first(card, 'p', 'iing')
    oldi = pi.textc().replace('Ингредиенты:', '').strip() if pi is not None else None
    if oldi != ig:
        ch('ингредиенты', x['id'], x['name'], oldi, '→', ig)
        if ig is None:
            card.kids.remove(pi)
        else:
            if pi is None:
                pi = Node('p', [('class', 'iing')])
                # после описания/цены
                anchor = first(card, 'p', 'idesc') or st
                card.kids.insert(card.kids.index(anchor) + 1, pi); pi.parent = card
            pi.kids = []
            for k in frag('<b>Ингредиенты:</b> ' + ig):
                pi.append(k)
    # описание у простых предметов (не оружие/доспехи): по notes, если текст поменялся
    if not gear:
        de = first(card, 'p', 'idesc'); sr = first(card, 'p', 'isrc')
        gn = ((de.textc() if de else '') + ' ' + (sr.textc() if sr else '')).strip()
        bn = base_notes(x['notes'])
        if re.sub(r'\W', '', gn) != re.sub(r'\W', '', bn) and de is not None:
            s = sr.textc().strip() if sr else ''
            nd = bn[:-len(s)].strip() if s and bn.endswith(s) else bn
            ch('описание', x['id'], de.textc(), '→', nd)
            de.kids = []; de.append(Node(None, text=nd))
    # оружие ближнего боя с метанием (булава, кинжал…): дальности в карточке нет, но качество ее меняет — пометка для пояснения
    if gear and it.get('data-k') == 'melee' and any(re.search(r'\d', w.get('range') or '') for w in x.get('weapons') or []):
        it.set('data-rt', '1')
    # дальность и СП щита — для пересчета по качеству
    if gear and it.get('data-k') == 'ranged':
        for i, k in enumerate(st.kids):
            if k.tag == 'b' and k.textc().strip() == 'Дальность':
                t = st.kids[i + 1]
                if t.tag is None and re.search(r'\d', t.text.split(';')[0]):
                    val = t.text.split(';')[0].strip()
                    rest = t.text[t.text.index(';'):] if ';' in t.text else ''
                    sp = Node('span', [('class', 'rgv'), ('data-r', val)]); sp.append(Node(None, text=val))
                    rep = [Node(None, text=' '), sp, Node(None, text=rest)]
                    st.kids[i + 1:i + 2] = rep
                    for r in rep: r.parent = st
                break
    if gear and it.get('data-k') == 'shield' and first(st, 'span', 'drv') is None:
        for i, k in enumerate(st.kids):
            if k.tag is None and re.match(r'\s*\d+/\d+', k.text) and i > 0 and 'щита' in st.kids[i - 1].textc():
                m = re.match(r'(\s*)(\d+)(/\d+.*)', k.text, re.S)
                sp = Node('span', [('class', 'drv'), ('data-b', m.group(2))]); sp.append(Node(None, text=m.group(2)))
                rep = [Node(None, text=m.group(1)), sp, Node(None, text=m.group(3))]
                st.kids[i:i + 1] = rep
                for r in rep: r.parent = st
                break
        # подпись в строке: «(БЗ 1)» — СП щита в карточке


def no_ids(s):
    """Служебные id записей приложения (avg-63) в тексте карточки не нужны: «Как Грубый кожаный жилет (avg-63)» → «Как Грубый кожаный жилет»."""
    s = re.sub(r'\s*\(av[a-z]*[-−][\w-]+\)', '', s)
    return re.sub(r',\s*av[a-z]*[-−][\w-]+(?=[.;,)])', '', s)


def new_gear_html(x):
    """Доспех лавки (не рецепт) — карточка .gear, как у прежних доспехов: цена, СП, вес и пояснение пересчитываются по качеству и материалу (gearjs)."""
    cp = copper(x)
    coins = coins_html(cp)
    u = icon_uri(x)
    parts = [p.strip() for p in x['notes'].split(';')]
    met = 'Металл' in x['notes']
    f = {}
    rest = []
    for p in parts:
        m = re.match(r'(СП|Защищает|Вес) (.+)$', p)
        if m:
            f[m.group(1)] = m.group(2)
        elif p != 'Металл':
            rest.append(p)
    src = rest.pop() if rest and re.search(r'B\d+$', rest[-1]) else ''
    dm = re.match(r'([\d/]+)(.*)$', f['СП'])
    drb, drs = dm.group(1), dm.group(2)
    w = kg(x['weight'])
    h = '<div class="it gear" data-p="%s" data-m="%s" data-k="%s" data-mg="0"><button type="button" class="irow">' % (cp, '1' if met else '0', x['kind'])
    if u:
        h += '<img class="picon" src="%s" alt="">' % u
    h += ('<span class="inm">%s <span class="ikey">(СП <span class="drv" data-b="%s">%s</span>%s)</span></span><span class="ipr qc gp">%s</span></button>'
          % (x['name'], drb, drb, drs, coins))
    h += '<div class="icard" hidden><p class="ien">%s</p>' % x['en']
    wc = want_chips(x)
    if wc:
        h += '<div class="ichips">' + ''.join('<span class="ichip">%s</span>' % c for c in wc) + '</div>'
    h += ('<p class="istat"><b>Цена</b> <span class="gp2">%s</span>; <b><abbr title="Сопротивление повреждениям (DR)">СП</abbr></b> <span class="drv2">%s</span>%s; <b>Защищает</b> %s'
          % (coins, drb, drs, f.get('Защищает', '')))
    if w and w[1]:
        h += '; <b>Вес</b> <span class="wtv" data-w="%g">%s</span>' % (w[1], w[0])
    h += '</p>'
    if rest:
        h += '<p class="idesc">%s.</p>' % no_ids('; '.join(rest))
    h += '<p class="idyn"><span class="gdyn"></span></p>'
    if src:
        h += '<p class="isrc">%s</p>' % src
    h += '</div></div>'
    return h


def gradable(x):
    """Как gradable в avpp-craft.js: качество бывает у оружия, доспехов и щитов."""
    return bool(x.get('weapons')) or x.get('kind') in ('armor', 'shield')


def item_desc(x, notes):
    if x['id'].startswith('av-ing') and notes.startswith('Ингредиент рецептов'):
        m = re.match(r'Ингредиент рецептов(?: \(([^)]*)\))?', notes)
        desc = 'Ингредиент рецептов' + (': ' + m.group(1) if m and m.group(1) else '') + '.'
        if 'цена ориентировочная' in notes:
            desc += ' Цена ориентировочная — по похожим предметам.'
        return desc
    desc = re.split(r'(?<=\))\.\s|(?<=\.)\s(?=Цена)', notes)[0].strip()
    return desc if desc.endswith('.') else desc + '.'


def new_rgear_html(x):
    """Вещь рецепта с видом оружия или доспеха (ружья инженеров, кожаные и тканевые доспехи): карточка .gear —
    цена, урон, дальность, СП и вес пересчитываются по качеству, как в приложении (Grade.make). Металл ружей уже в записи (fixM)."""
    cp = copper(x)
    coins = coins_html(cp)
    u = icon_uri(x)
    w = kg(x['weight'])
    notes = no_ids(x['notes'])
    desc = item_desc(x, notes)
    k = x['kind']
    met = 'Металл' in x['notes'] and not x.get('fixM')
    wt = ('<span class="wtv" data-w="%g">%s</span>' % (w[1], w[0])) if w and w[1] else ''
    h = '<div class="it gear" data-p="%s" data-m="%s" data-k="%s" data-mg="0"><button type="button" class="irow">' % (cp, '1' if met else '0', k)
    if u:
        h += '<img class="picon" src="%s" alt="">' % u
    if k == 'armor':
        sp = re.search(r'СП (\d+)', desc).group(1)
        key = '(СП <span class="drv" data-b="%s">%s</span>)' % (sp, sp)
        desc = re.sub(r'СП (\d+)', lambda m: 'СП <span class="drv2">%s</span>' % m.group(1), desc, count=1)
        stat = '<b>Цена</b> <span class="gp2">%s</span>' % coins + ('; <b>Вес</b> ' + wt if wt else '')
    else:
        parts = [p.strip() for p in desc.rstrip('.').split(';')]
        f, rest = {}, []
        for p in parts:
            m = re.match(r'(Урон|Точность|Дальность|СЛ|Вес) (.+)$', p)
            if m:
                f[m.group(1)] = m.group(2)
            else:
                rest.append(p)
        dm = re.match(r'(\S+ [a-z+\-]+)(.*)$', f['Урон'])
        db, dtail = dm.group(1), dm.group(2)
        key = '(<span class="dmv" data-b="%s">%s</span>)' % (db, db)
        rg = f.get('Дальность', '—')
        rgh = ('<span class="rgv" data-r="%s">%s</span>' % (rg, rg)) if re.search(r'\d', rg) else rg
        stat = ('<b>Цена</b> <span class="gp2">%s</span>; <b>Урон</b> <span class="dmv" data-b="%s">%s</span>%s; <b>Точность</b> %s; <b>Дальность</b> %s; '
                '<b><abbr title="Сила (ST)">СЛ</abbr></b> %s' % (coins, db, db, dtail, f.get('Точность', '—'), rgh, f.get('СЛ', '—')))
        if wt:
            stat += '; <b>Вес</b> ' + wt
        desc = '; '.join(rest) + '.' if rest else ''
    h += '<span class="inm">%s <span class="ikey">%s</span></span><span class="ipr qc gp">%s</span></button>' % (x['name'], key, coins)
    h += '<div class="icard" hidden><p class="ien">%s</p>' % x['en']
    wc = want_chips(x)
    if wc:
        h += '<div class="ichips">' + ''.join('<span class="ichip">%s</span>' % c for c in wc) + '</div>'
    h += '<p class="istat">%s</p>' % stat
    if desc:
        h += '<p class="idesc">%s</p>' % desc
    ig = ingr(notes)
    if ig:
        h += '<p class="iing"><b>Ингредиенты:</b> %s</p>' % ig
    h += '<p class="idyn"><span class="gdyn"></span></p></div></div>'
    return h


def new_item_html(x):
    if x.get('kind') == 'armor' and 'Профессия:' not in x['notes'] and re.match(r'СП [\d/]+', x['notes']):
        return new_gear_html(x)
    if gradable(x) and 'Профессия:' in x['notes']:
        return new_rgear_html(x)
    cp = copper(x)
    coins = coins_html(cp)
    u = icon_uri(x)
    w = kg(x['weight'])
    notes = no_ids(x['notes'])
    # описание: первая фраза записи (служебные пометки приложения о цене не переносятся)
    if x['id'].startswith('av-ing'):
        m = re.match(r'Ингредиент рецептов(?: \(([^)]*)\))?', notes)
        desc = 'Ингредиент рецептов' + (': ' + m.group(1) if m and m.group(1) else '') + '.'
        # пометка данных «цена ориентировочная» (своей записи в путеводителе не было) — и в карточке, как обещано в списке изменений 1.22c
        if 'цена ориентировочная' in notes:
            desc += ' Цена ориентировочная — по похожим предметам.'
    else:
        desc = re.split(r'(?<=\))\.\s|(?<=\.)\s(?=Цена)', notes)[0].strip()
        if not desc.endswith('.'):
            desc += '.'
    h = '<div class="it"><button type="button" class="irow">'
    if u:
        h += '<img class="picon" src="%s" alt="">' % u
    h += '<span class="inm">%s</span><span class="ipr qc">%s</span></button>' % (x['name'], coins)
    h += '<div class="icard" hidden><p class="ien">%s</p>' % x['en']
    wc = want_chips(x)
    if wc:
        h += '<div class="ichips">' + ''.join('<span class="ichip">%s</span>' % c for c in wc) + '</div>'
    h += '<p class="istat"><b>Цена</b> %s' % coins + ('; <b>Вес</b> %s' % w[0] if w and w[1] else '') + '</p>'
    h += '<p class="idesc">%s</p>' % desc
    ig = ingr(notes)
    if ig:
        h += '<p class="iing"><b>Ингредиенты:</b> %s</p>' % ig
    h += '</div></div>'
    return h


def run(R):
    t13 = next(n for n in R.iter() if n.tag == 'section' and n.get('id') == 't13')
    seen = set()
    for it in t13.find_all(lambda n: n.tag == 'div' and n.has('it')):
        nm = first(it, 'span', 'inm')
        nmt = ''.join(k.textc() for k in nm.kids if k.tag != 'span').strip()
        en = first(it, 'p', 'ien').textc()
        x = find(nmt, en)
        if x is None:
            ch('НЕ НАЙДЕН', nmt, en); continue
        seen.add(x['id'])
        update_item(it, x)
        # качество меняет цену только у оружия, доспехов и щитов (как в приложении): у колчанов, стрел, пуль — одна цена
        if it.has('gear') and not gradable(x):
            it.attrs = [("class", "it")]; it.raw = None
            dy = first(it, 'p', 'idyn')
            if dy is not None:
                dy.parent.kids.remove(dy)
            ch('без качества', x['id'], x['name'])
    # переключатель «Серое / Белое» у снаряжения: качества у прочих предметов больше нет
    for d in t13.find_all(lambda n: n.tag == 'div' and n.has('iqs')):
        d.parent.kids.remove(d); ch('убран переключатель Серое/Белое (качество только у оружия, доспехов и щитов)')
    # новые группы: инструменты и ингредиенты рецептов
    pg = next(n for n in t13.find_all(lambda n: n.tag == 'div' and n.has('pgrp')) if 'Сырье и ремесло' in n.kids[0].textc())
    added = []
    for grp, title in [('Сырье и ремесло / Инструменты', 'Инструменты профессий'), ('Сырье и ремесло / Ингредиенты рецептов', 'Ингредиенты рецептов')]:
        xs = [x for x in ITEMS if x['grp'] == grp and x['id'] not in seen]
        if not xs:
            continue
        intro = ''
        if all('цена ориентировочная' in x['notes'] for x in xs):
            # пометка данных: «В гайде отдельной записи нет, цена ориентировочная — по аналогам гайда»
            intro = '<p>Отдельных записей у этих предметов в путеводителе не было: цена ориентировочная — по похожим предметам.</p>'
        h = '<details class="pt"><summary>%s</summary>%s<div class="ilist">' % (title, intro) + ''.join(new_item_html(x) for x in xs) + '</div></details>'
        for k in frag(h):
            pg.append(k)
        added.append((title, len(xs)))
        for x in xs:
            seen.add(x['id'])
    # рецепты профессий (07.12.2026): новые вещи — в раздел своей группы (по grp данных; доспехи — комплекты или части по числу защищаемых мест)
    secs = {}
    for pgd in t13.find_all(lambda n: n.tag == 'div' and n.has('pgrp')):
        for dd in pgd.find_all(lambda n: n.tag == 'details' and n.has('pt')):
            sm = next(k for k in dd.kids if k.tag == 'summary').textc().strip()
            secs[sm] = next((k for k in dd.find_all(lambda n: n.tag == 'div' and n.has('ilist'))), dd)

    def sec_of(x):
        g = x['grp']
        if g == 'Доспехи':
            locs = {l for r in x.get('dr', []) for l in r['loc'] if l != 'vitals'}
            return 'Доспехи: комплекты' if len(locs) >= 4 else 'Доспехи: части'
        return g.split(' / ')[-1]
    more = {}
    for x in ITEMS:
        if x['id'] in seen or not re.match(r'av-r\d|avg-7[6-9]|avg-[89]\d|av-1[6-9]\d', x['id']) and 'Профессия:' not in x.get('notes', ''):
            continue
        sc = sec_of(x)
        if sc not in secs:
            continue
        for k in frag(new_item_html(x)):
            secs[sc].append(k)
        seen.add(x['id'])
        more[sc] = more.get(sc, 0) + 1
    added.extend(sorted(more.items()))
    # рецепты кузнеца на металл (setting.crafts): известный предмет из названного металла
    CR = A.get('crafts') or []
    if CR:
        TI = ['Ученик', 'Подмастерье', 'Умелец', 'Искусник']
        MN = {m['id']: m['name'].lower() for m in A['rules']['grades']['materials']}
        # 0.044a: рецепты на металл есть у кузнеца и инженера, у алхимика — превращение металлов; по разделу на профессию
        groups = {}
        for c in CR:
            groups.setdefault((c['prof'], 'mat' in c), []).append(c)
        for (prof, has_mat), L in groups.items():
            rows = ''
            for c in L:
                b = BYID[c['item']]
                if has_mat:
                    what = 'Делает «%s» из металла: %s. Цена, урон и <abbr title="Сопротивление повреждениям (DR)">СП</abbr> — по таблице материалов (13.3, 11.2).' % (b['name'], MN.get(c['mat'], c['mat']))
                else:
                    what = 'Делает «%s» (%s).' % (b['name'], c.get('vname', 'рецепт'))
                if c.get('out', 1) != 1:
                    what += ' Выход: %d шт.' % c['out']
                rows += ('<div class="it"><button type="button" class="irow"><span class="inm">%s</span><span class="ipr qc">%s</span></button>'
                         '<div class="icard" hidden><p class="ien">%s</p><div class="ichips"><span class="ichip">%s</span></div>'
                         '<p class="idesc">%s</p>'
                         '<p class="iing"><b>Ингредиенты:</b> %s</p></div></div>') % (
                    c['name'], TI[c['tier']], c['en'], c['prof'] + ' ' + TI[c['tier']], what,
                    ', '.join(n + (' (%d)' % q if q != 1 else '') for n, q in c['ings']))
            ttl = 'Рецепты: %s — %s' % (prof.lower(), 'металл' if has_mat else 'превращение')
            lead = 'Рецепт делает уже известный предмет из названного металла.' if has_mat else 'Рецепт превращает один металл в другой.'
            h = '<details class="pt"><summary>%s</summary><p>%s</p><div class="ilist">%s</div></details>' % (ttl, lead, rows)
            for k in frag(h):
                pg.append(k)
            added.append((ttl, len(L)))
    rest = [x for x in ITEMS if x['id'] not in seen]
    return added, rest

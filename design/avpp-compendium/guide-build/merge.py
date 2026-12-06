"""Перенос текстов страниц компендиума (N) в узлы гайда (G) с сохранением классов и разметки гайда."""
import re
from difflib import SequenceMatcher
from dom import Node, parse, ser

INLINE = {'b', 'i', 'em', 'strong', 'abbr', 'a', 'span', 'br', 'small', 'sup', 'sub', 'code', 'mark', 'u', 's', 'q', 'kbd', 'wbr'}
PRECIOUS = {'script', 'style', 'button', 'select', 'input', 'textarea', 'svg', 'canvas', 'img', 'map', 'area', 'option', 'label', 'iframe', 'video', 'audio', 'picture', 'source'}
SIG = {'article': 'div', 'details': 'div', 'section': 'div', 'summary': 'h4', 'dl': 'div', 'dd': 'div', 'ol': 'ul', 'figure': 'div', 'nav': 'div', 'header': 'div', 'main': 'div'}

LOG = []
NEWTXT = []  # тексты из N, вставленные без обертки гайда
ABBR = {}       # текст сокращения → title
G_SRCS = set()  # src картинок гайда (для отсева дублей)


def log(*a):
    LOG.append(' '.join(str(x) for x in a))


def norm(s):
    s = re.sub(r'&nbsp;|&#160;| ', ' ', s)
    s = s.replace('&amp;', '&').replace('&quot;', '"').replace('&lt;', '<').replace('&gt;', '>')
    return re.sub(r'\s+', '', s)


def is_ws(n):
    return n.tag is None and not n.text.strip()


def is_inline(n):
    return n.tag is None or n.tag in INLINE or n.tag == '#c'


def has_precious(n):
    return any(x.tag in PRECIOUS for x in n.iter() if x.tag)


def text_of(nodes):
    return ''.join(x.textc() for x in nodes)


class Item:
    __slots__ = ('kind', 'nodes', 'sig')

    def __init__(self, kind, nodes, sig):
        self.kind, self.nodes, self.sig = kind, nodes, sig


def segment(kids, side, opaque=None):
    """Разбить детей на элементы выравнивания: '#run' (строчное содержимое), блоки, 'keep' (G: не выравнивается)."""
    out, run = [], []

    def flush():
        if run:
            if any(not is_ws(x) for x in run):
                out.append(Item('run', list(run), '#run'))
            elif side == 'G':
                out.append(Item('keep', list(run), None))
            run.clear()

    for k in kids:
        if k.tag == '#c':
            if side == 'G':
                flush(); out.append(Item('keep', [k], None))
            continue
        if k.tag == 'img' and side == 'G':
            flush(); out.append(Item('keep', [k], None)); continue
        if k.tag == 'img' and side == 'N':
            flush(); out.append(Item('nimg', [k], None)); continue
        if is_inline(k):
            # строчный элемент с блоками внутри (редко) — считаем блоком
            if k.tag and any(x.tag and x.tag not in INLINE and x.tag != 'img' and x.tag[0] != '#' for x in k.iter() if x is not k):
                flush(); out.append(Item('blk', [k], k.tag)); continue
            if side == 'G' and k.tag in ('button',):
                flush(); out.append(Item('keep', [k], None)); continue
            run.append(k); continue
        flush()
        if side == 'G' and (k.tag in PRECIOUS or (opaque and opaque(k))):
            out.append(Item('keep', [k], None)); continue
        out.append(Item('blk', [k], SIG.get(k.tag, k.tag) if side == 'G' else k.tag))
    flush()
    return out


def is_pager(n):
    t = n.textc().strip()
    return n.tag == 'div' and (t.startswith('←') or t.endswith('→')) and len(t) < 120


def wiki_strip(n):
    """[[Заклинания: X]] — страниц нет в гайде; убрать скобки."""
    for x in list(n.iter()):
        if x.tag == 'p' and re.match(r'\s*Список заклинаний класса:\s*\[\[[^\]]+\]\]\s*$', x.textc()):
            x.parent.kids.remove(x)
            log('N-DROP строка со ссылкой на список заклинаний (вкладки нет в гайде)')
            continue
        if x.tag is None and '[[' in x.text:
            x.text = re.sub(r'\[\[([^\]]+)\]\]', r'«\1»', x.text)


def merge_run(gnodes, nnodes):
    if norm(text_of(gnodes)) == norm(text_of(nnodes)):
        return list(gnodes)
    # текст из N, строчные обертки G возвращаются по тексту
    out = [convert(x, None) for x in nnodes]
    wraps = []
    for g in gnodes:
        for x in g.iter():
            if x.tag in ('a', 'span') and x.get('class') and x.textc().strip() and len(x.textc().strip()) >= 2:
                if not any(y.tag in ('a', 'span') and y.get('class') for y in x.iter() if y is not x):
                    wraps.append(x)
    for w in wraps:
        t = w.textc().strip()
        for i, o in enumerate(out):
            if o.tag is None and t in o.text:
                a, b = o.text.split(t, 1)
                nw = Node(w.tag, list(w.attrs)); nw.raw = w.raw
                nw.kids = []
                nw.append(Node(None, text=t))
                rep = []
                if a:
                    rep.append(Node(None, text=a))
                rep.append(nw)
                if b:
                    rep.append(Node(None, text=b))
                out[i:i + 1] = rep
                break
    return out


def default_attrs(n, parent_out):
    t = n.tag
    if t == 'abbr':
        ti = ABBR.get(n.textc().strip())
        return [('title', ti)] if ti else []
    if t == 'table':
        return [('class', 'rt')]
    if t == 'td':
        return [('class', 'l')]
    if t == 'ul':
        return [('class', 'segl')]
    if t == 'div' and len(n.elems()) == 1 and n.elems()[0].tag == 'table' and not ''.join(k.text for k in n.kids if k.tag is None).strip():
        return [('class', 'tablewrap')]
    return [(k, v) for k, v in n.attrs if k in ('colspan', 'rowspan', 'href', 'target', 'alt', 'src', 'style')]


def convert(n, tmpl, parent_out=None):
    """Узел N без пары в G: классы по образцу соседа того же тега или по правилам гайда."""
    if n.tag is None:
        t = Node(None, text=n.text)
        NEWTXT.append(t)
        return t
    m = Node(n.tag)
    if tmpl is not None and tmpl.tag == n.tag and tmpl.get('class'):
        m.attrs = [('class', tmpl.get('class'))] + [(k, v) for k, v in n.attrs if k in ('colspan', 'rowspan', 'src', 'alt', 'style')]
    else:
        m.attrs = default_attrs(n, parent_out)
    if n.tag == 'abbr' and not m.get('title') and ABBR.get(n.textc().strip()):
        m.set('title', ABBR[n.textc().strip()])
    if n.tag == 'img':
        return m
    if n.tag == 'table' and not (parent_out is not None and parent_out.has('tablewrap')):
        if not m.get('class'):
            m.attrs = [('class', 'rt')] + m.attrs
        w = Node('div', [('class', 'tablewrap')])
        inner = convert_kids(n, tmpl, m)
        w.append(m)
        return w
    convert_kids(n, tmpl, m)
    return m


def convert_kids(n, tmpl, m):
    used = {}
    for k in n.kids:
        ct = None
        if k.tag and tmpl is not None:
            cands = [x for x in tmpl.elems() if x.tag == k.tag]
            i = used.get(k.tag, 0)
            ct = cands[min(i, len(cands) - 1)] if cands else None
            used[k.tag] = i + 1
        m.append(convert(k, ct, m))
    return m


def words(it):
    t = text_of(it.nodes).lower()
    return set(re.findall(r'\w+', t))


def align(ga, NI):
    """Взвешенное выравнивание: пара только при равной сигнатуре, вес 1 + сходство слов."""
    n, m = len(ga), len(NI)
    if n == 0 or m == 0:
        return []
    if n * m > 60000:
        sm = SequenceMatcher(None, [it.sig for it in ga], [it.sig for it in NI], autojunk=False)
        res = []
        for op, i1, i2, j1, j2 in sm.get_opcodes():
            if op == 'equal':
                res.extend(zip(range(i1, i2), range(j1, j2)))
        return res
    GW = [words(it) for it in ga]
    NW = [words(it) for it in NI]

    def sc(i, j):
        if ga[i].sig != NI[j].sig:
            return None
        a, b = GW[i], NW[j]
        sim = len(a & b) / len(a | b) if (a or b) else 1.0
        return 1.0 + 2.0 * sim
    D = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        Di, Dn = D[i], D[i + 1]
        for j in range(m - 1, -1, -1):
            best = Dn[j] if Dn[j] > Di[j + 1] else Di[j + 1]
            s_ = sc(i, j)
            if s_ is not None and s_ + Dn[j + 1] > best:
                best = s_ + Dn[j + 1]
            Di[j] = best
    res = []
    i = j = 0
    while i < n and j < m:
        s_ = sc(i, j)
        if s_ is not None and abs(D[i][j] - (s_ + D[i + 1][j + 1])) < 1e-9:
            res.append((i, j)); i += 1; j += 1
        elif abs(D[i][j] - D[i + 1][j]) < 1e-9:
            i += 1
        else:
            j += 1
    return res


def merge(g, nkids, opaque=None, skip=None, path=''):
    """Новые дети для g по детям N. g не меняется; возвращает список узлов."""
    gk = [k for k in g.kids if not (skip and skip(k))]
    pre = [k for k in g.kids if skip and skip(k)]
    GI = segment(gk, 'G', opaque)
    NI = [it for it in segment(nkids, 'N') if not (it.kind == 'blk' and is_pager(it.nodes[0]))]
    # картинки N: дубли гайда и пути приложения не переносим
    NI2 = []
    for it in NI:
        if it.kind == 'nimg':
            src = it.nodes[0].get('src') or ''
            if src.startswith('data:') and src not in G_SRCS:
                NI2.append(Item('blk', it.nodes, 'img'))
                log('N-IMG новая картинка', path)
            continue
        NI2.append(it)
    NI = NI2
    ga = [it for it in GI if it.kind != 'keep']
    pairs = {}      # id(G item) → N item
    ins_after = {}  # индекс в ga (−1 = в начало) → список N items
    al = align(ga, NI)
    matched_n = set()
    for gi, nj in al:
        pairs[id(ga[gi])] = NI[nj]; matched_n.add(nj)
    # N без пары — после ближайшего предыдущего сопоставленного G
    prev_g = -1
    mp = {nj: gi for gi, nj in al}
    for j in range(len(NI)):
        if j in mp:
            prev_g = mp[j]
        else:
            ins_after.setdefault(prev_g, []).append(NI[j])
    out = list(pre)
    idx = {id(it): i for i, it in enumerate(ga)}

    def tmpl_for(nit, near):
        if nit.kind != 'blk':
            return None
        t = nit.nodes[0].tag
        for it in near:
            for x in it.nodes:
                if x.tag == t:
                    return x
        return None

    def emit_ins(i):
        for nit in ins_after.get(i, []):
            if nit.kind == 'blk' and not nit.nodes[0].textc().strip() and not any(x.tag == 'img' for x in nit.nodes[0].iter()):
                continue
            if nit.kind == 'run':
                out.extend(convert(x, None) for x in nit.nodes)
                log('N-RUN вставка', path, '|', text_of(nit.nodes)[:100])
            else:
                tm = tmpl_for(nit, ga)
                out.append(convert(nit.nodes[0], tm))
                log('N-BLK вставка', path, nit.nodes[0].tag, '|', nit.nodes[0].textc()[:100])

    emit_ins(-1)
    for it in GI:
        if it.kind == 'keep':
            out.extend(it.nodes)
            continue
        nit = pairs.get(id(it))
        if nit is None:
            g0 = it.nodes[0]
            if it.kind == 'blk' and (has_precious(g0) or (opaque and any(opaque(x) for x in g0.iter())) or g0.tag in ('h2', 'h3')):
                out.append(g0)
                log('G-KEEP (есть картинки/кнопки)', path, g0.tag, g0.get('class'), '|', g0.textc()[:80])
            elif text_of(it.nodes).strip():
                log('G-DROP', path, it.sig, '|', text_of(it.nodes)[:160])
            else:
                out.extend(it.nodes)
        elif it.kind == 'run':
            out.extend(merge_run(it.nodes, nit.nodes))
        else:
            g0, n0 = it.nodes[0], nit.nodes[0]
            if norm(g0.textc()) == norm(n0.textc()):
                out.append(g0); emit_ins(idx[id(it)]); continue
            if any(x.tag in ('input', 'select', 'textarea', 'button') for x in g0.iter()):
                out.append(g0); emit_ins(idx[id(it)])
                log('FORM-KEEP текст отличается', path, g0.tag, g0.get('class'), '| G:', g0.textc()[:120].replace(chr(10), ' '), '| N:', n0.textc()[:120].replace(chr(10), ' '))
                continue
            m = Node(g0.tag, list(g0.attrs)); m.raw = g0.raw
            for x in merge(g0, n0.kids, opaque, None, path + '/' + g0.tag + ('.' + g0.cls()[0] if g0.cls() else '')):
                m.append(x)
            out.append(m)
        emit_ins(idx[id(it)])
    return out


def replace_kids(g, new):
    g.kids = []
    for x in new:
        g.append(x)


def relink(root):
    """Ссылки гайда («Вкладка», «Раздел») — и в новых текстах из компендиума."""
    from collections import defaultdict
    cand = defaultdict(set)
    for a in root.iter():
        if a.tag == 'a' and a.has('x') and a.get('data-tab'):
            t = a.textc().strip()
            if t.startswith('«') and t.endswith('»'):
                cand[t].add(tuple(a.attrs))
    links = {t: list(v)[0] for t, v in cand.items() if len(v) == 1}
    n = 0
    for t in NEWTXT:
        p = t.parent
        if p is None or p.tag == 'a' or t not in p.kids:
            continue
        parts = re.split(r'(«[^«»]+»)', t.text)
        if not any(x in links for x in parts):
            continue
        rep = []
        for x in parts:
            if x in links:
                a = Node('a', list(links[x])); a.append(Node(None, text=x)); rep.append(a); n += 1
            elif x:
                rep.append(Node(None, text=x))
        i = p.kids.index(t)
        p.kids[i:i + 1] = rep
        for r in rep:
            r.parent = p
    return n

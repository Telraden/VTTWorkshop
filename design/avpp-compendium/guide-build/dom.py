"""Мини-DOM на html.parser: разбор и обратная запись без потерь (сущности сохраняются как есть)."""
from html.parser import HTMLParser
from html import escape

VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
RAW = {'script', 'style'}
# автозакрытие p, li, td... не используется: исходники корректны


class Node:
    __slots__ = ('tag', 'attrs', 'kids', 'parent', 'text', 'raw')

    def __init__(self, tag=None, attrs=None, text=None):
        self.tag = tag          # None для текста, '#c' для комментария, '#d' для doctype
        self.attrs = attrs if attrs is not None else []
        self.kids = []
        self.parent = None
        self.text = text
        self.raw = None

    # --- атрибуты
    def get(self, k, d=None):
        for a, v in self.attrs:
            if a == k:
                return v
        return d

    def set(self, k, v):
        self.raw = None
        for i, (a, _) in enumerate(self.attrs):
            if a == k:
                self.attrs[i] = (k, v)
                return
        self.attrs.append((k, v))

    def cls(self):
        return (self.get('class') or '').split()

    def has(self, c):
        return c in self.cls()

    def append(self, n):
        n.parent = self
        self.kids.append(n)
        return n

    def elems(self):
        return [k for k in self.kids if k.tag and k.tag[0] != '#']

    def iter(self):
        yield self
        for k in self.kids:
            yield from k.iter()

    def find_all(self, pred):
        return [n for n in self.iter() if n.tag and n.tag[0] != '#' and pred(n)]

    def textc(self):
        if self.tag is None:
            return self.text
        if self.tag in RAW or (self.tag and self.tag[0] == '#'):
            return ''
        return ''.join(k.textc() for k in self.kids)

    def html(self):
        return ser(self)

    def inner(self):
        return ''.join(ser(k) for k in self.kids)


def ser(n):
    if n.tag is None:
        return n.text
    if n.tag == '#c':
        return '<!--' + n.text + '-->'
    if n.tag == '#d':
        return '<!' + n.text + '>'
    if n.tag == '#root':
        return ''.join(ser(k) for k in n.kids)
    if n.raw is not None:
        st = n.raw
        if n.tag in VOID or (st.endswith('/>') and not n.kids):
            return st
        if n.tag in RAW:
            return st + (n.kids[0].text if n.kids else '') + '</%s>' % n.tag
        return st + ''.join(ser(k) for k in n.kids) + '</%s>' % n.tag
    a = ''.join(' ' + k if v is None else ' %s="%s"' % (k, v.replace('&', '&amp;').replace('"', '&quot;')) for k, v in n.attrs)
    if n.tag in VOID:
        return '<%s%s>' % (n.tag, a)
    if n.tag in RAW:
        return '<%s%s>%s</%s>' % (n.tag, a, n.kids[0].text if n.kids else '', n.tag)
    return '<%s%s>%s</%s>' % (n.tag, a, ''.join(ser(k) for k in n.kids), n.tag)


class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.root = Node('#root')
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        n = Node(tag, [(k, v) for k, v in attrs])
        n.raw = self.get_starttag_text()
        self.cur.append(n)
        if tag not in VOID:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        n = Node(tag, [(k, v) for k, v in attrs])
        n.raw = self.get_starttag_text()
        self.cur.append(n)

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        c = self.cur
        while c is not None and c.tag != tag:
            c = c.parent
        if c is None:
            return  # лишний закрывающий
        self.cur = c.parent

    def handle_data(self, data):
        if self.cur.tag in RAW:
            if self.cur.kids:
                self.cur.kids[0].text += data
            else:
                self.cur.append(Node(None, text=data))
            return
        if self.cur.kids and self.cur.kids[-1].tag is None:
            self.cur.kids[-1].text += data
        else:
            self.cur.append(Node(None, text=data))

    def handle_entityref(self, name):
        self.handle_data('&%s;' % name)

    def handle_charref(self, name):
        self.handle_data('&#%s;' % name)

    def handle_comment(self, data):
        self.cur.append(Node('#c', text=data))

    def handle_decl(self, decl):
        self.cur.append(Node('#d', text=decl))


def parse(s):
    p = P()
    p.CDATA_CONTENT_ELEMENTS = ('script', 'style')
    p.feed(s)
    p.close()
    return p.root

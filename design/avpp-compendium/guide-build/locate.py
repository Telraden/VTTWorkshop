"""Поиск места каждой страницы компендиума в гайде."""
import re
from dom import Node

STOP = lambda k: k.tag == 'details' and k.has('sec') or (k.tag == 'h3' and k.has('sub')) or (k.tag == 'div' and k.has('pgrp')) or (k.tag == 'div' and k.has('pager'))


def htext(h):
    return ''.join(k.textc() for k in h.kids if not (k.tag == 'span' and k.has('num')) and k.tag != 'button').strip()


def tabs(root):
    T = {}
    for s in root.iter():
        if s.tag == 'section' and s.has('tab'):
            h2 = next((x for x in s.iter() if x.tag == 'h2'), None)
            T[htext(h2)] = s
    return T


class Loc:
    """kind: body (карточка), secb (раздел), seq (последовательность узлов в родителе)."""

    def __init__(self, kind, node=None, parent=None, start=None, end=None, outer=None, skip=None):
        self.kind, self.node, self.parent, self.start, self.end, self.outer, self.skip = kind, node, parent, start, end, outer, skip


def seq_after(parent, i, stop=STOP):
    j = i
    while j < len(parent.kids) and not stop(parent.kids[j]):
        j += 1
    return j


def locate(sec, title):
    """Вернуть Loc или None."""
    if title.endswith(': обзор'):
        # вступление вкладки: после h2 и оглавления до первого раздела
        i = 0
        while i < len(sec.kids) and not (sec.kids[i].tag == 'h2'):
            i += 1
        i += 1
        while i < len(sec.kids) and (sec.kids[i].tag is None and not sec.kids[i].text.strip() or (sec.kids[i].tag == 'div' and sec.kids[i].has('toc'))):
            i += 1
        j = seq_after(sec, i, lambda k: STOP(k) or (k.tag == 'div' and k.has('grid')) or (k.tag == 'details' and k.has('pt')))
        return Loc('seq', parent=sec, start=i, end=j)
    res = []
    for n in sec.iter():
        if n.tag == 'details' and n.has('sec'):
            sm = n.kids[0] if n.kids and n.kids[0].tag == 'summary' else None
            h = next((x for x in sm.iter() if x.tag == 'h3'), None) if sm else None
            if h is not None and htext(h) == title:
                body = next((x for x in n.elems() if x.tag == 'div'), None)
                res.append(Loc('secb', node=body, outer=n))
        elif n.tag in ('article', 'div') and n.has('card'):
            body = next((x for x in n.elems() if x.has('body')), None)
            if body is None:
                continue
            h = next((x for x in body.elems() if x.tag == 'h3'), None)
            if h is not None and htext(h) == title:
                res.append(Loc('body', node=body, outer=n, skip=lambda k, h=h: k is h))
        elif n.tag == 'h3' and n.has('sub') and n.parent.tag != 'summary' and htext(n) == title:
            p = n.parent; i = p.kids.index(n) + 1
            j = seq_after(p, i)
            res.append(Loc('seq', parent=p, start=i, end=j, outer=n))
        elif n.tag == 'details' and n.has('pt') and not n.has('sec'):
            sm = n.kids[0] if n.kids and n.kids[0].tag == 'summary' else None
            h = next((x for x in sm.iter() if x.tag == 'h3'), None) if sm else None
            if h is not None and htext(h) == title:
                body = next((x for x in n.elems() if x.tag == 'div'), None)
                res.append(Loc('secb', node=body, outer=n))
    return res

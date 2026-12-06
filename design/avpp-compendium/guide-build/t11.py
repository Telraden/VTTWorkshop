import sys,re; sys.path.insert(0,'.')
from lib import *
from dom import parse
def rows(h):
    r=parse(h); t=[x for x in r.iter() if x.tag=='table' and 'Человек' in x.textc() and '●' in x.textc()][0]
    out=[]
    for tr in [x for x in t.iter() if x.tag=='tr']:
        out.append('|'.join(c.textc().strip() or '.' for c in tr.elems()))
    return out
a=rows(H); b=rows(page('Создание персонажа','Класс')['html'])
for x,y in zip(a,b): print(x==y, x[:150]); print('      ',y[:150]) if x!=y else None

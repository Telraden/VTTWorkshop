import sys,json; sys.path.insert(0,'.')
from dom import parse
from locate import *
R=parse(open('strip.html',encoding='utf-8').read())
d=json.load(open('D:/Claude Projects/forge/app/lore/avpp.json',encoding='utf-8'))
T=tabs(R); print(list(T))
for p in d['pages']:
    s=T.get(p['cat'])
    if s is None: print('NO TAB',p['cat'],p['title']); continue
    L=locate(s,p['title'])
    if isinstance(L,Loc): L=[L]
    if len(L)!=1: print(len(L),p['cat'],'|',p['title'],[l.kind for l in L])
    else:
        l=L[0]
        if l.kind=='seq': print('seq',p['cat'],'|',p['title'],l.start,l.end,[ (k.tag,k.get('class')) for k in l.parent.kids[l.start:l.end] if k.tag][:6])

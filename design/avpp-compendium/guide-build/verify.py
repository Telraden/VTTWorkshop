import sys,json,re; sys.path.insert(0,'.')
from dom import parse
from locate import *
import merge as M
from build_text import prep_n, nkids_for, ITEM_PAGES, GTITLE
out=sys.argv[1]
R=parse(open(out,encoding='utf-8').read())
d=json.load(open('D:/Claude Projects/forge/app/lore/avpp.json',encoding='utf-8'))
T=tabs(R); bad=0; rep=open('verify.txt','w',encoding='utf-8')
LEAF={'p','li','td','th','h4','h3','dt','dd','b'}
for p in d['pages']:
    s=T.get(p['cat'])
    if s is None or p['cat']=='Список изменений' or (p['cat']=='Предметы и цены' and p['title'] in ITEM_PAGES): continue
    if re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',p['html'])).strip().startswith('В разделе:'): continue
    L=locate(s,GTITLE.get((p['cat'],p['title']),p['title'])); L=[L] if isinstance(L,Loc) else L
    if len(L)!=1: continue
    l=L[0]
    if l.kind=='seq':
        txt=M.norm(''.join(k.textc() for k in l.parent.kids[l.start:]))
    else: txt=M.norm(l.outer.textc())
    r=prep_n(p['html'])
    miss=[]
    for x in r.iter():
        if x.tag in LEAF and not any(y.tag in LEAF for y in x.iter() if y is not x):
            t=M.norm(x.textc())
            if t and t not in txt: miss.append(x.textc()[:150])
    if miss:
        bad+=1; rep.write('== %s / %s: %d\n'%(p['cat'],p['title'],len(miss)))
        for m in miss[:8]: rep.write('   '+m.replace('\n',' ')+'\n')
print('pages with missing N text:',bad)

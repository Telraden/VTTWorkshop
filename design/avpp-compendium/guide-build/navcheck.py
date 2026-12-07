import sys,re; sys.path.insert(0,'.')
from dom import parse
from locate import htext
R=parse(open(sys.argv[1],encoding='utf-8').read())
secs={}; err=[]
for s in R.iter():
    if s.tag=='section' and s.has('tab'):
        h2=next(x for x in s.iter() if x.tag=='h2'); n=int(next(x for x in h2.iter() if x.tag=='span' and x.has('num')).textc().strip('.'))
        secs[s.get('id')]=(n,htext(h2),s)
        for sp in s.iter():
            if sp.tag=='span' and sp.has('num') and sp.parent.tag=='h3' and not sp.textc().startswith('%d.'%n): err.append(('h3',s.get('id'),sp.textc()))
            if sp.tag=='span' and sp.has('tn') and sp.parent.tag=='button' and sp.parent.parent.has('toc') and not sp.textc().startswith('%d.'%n): err.append(('toc',s.get('id'),sp.textc()))
nums=sorted(v[0] for v in secs.values()); print('nums',nums, nums==list(range(1,len(nums)+1)))
byn={v[0]:k for k,v in secs.items()}
nav=next(n for n in R.iter() if n.tag=='nav')
order=[b.get('data-t') for b in nav.iter() if b.tag=='button' and b.get('data-t')]
for b in nav.iter():
    if b.tag=='button' and b.get('data-t'):
        tn=int(next(x for x in b.iter() if x.tag=='span' and x.has('tn')).textc())
        if secs[b.get('data-t')][0]!=tn: err.append(('nav',b.get('data-t'),tn))
print('nav order by num:', [secs[t][0] for t in order])
mst=[a.get('data-mt') for a in nav.iter() if a.tag=='a' and a.get('data-mt')]; print('mstrip==order', mst==order)
for k,(n,t,s) in secs.items():
    pg=[x for x in s.kids if x.tag=='div' and x.has('pager')]
    for p in pg:
        for a in p.elems():
            tab=a.get('data-tab'); m=re.match(r'(?:← )?(\d+)\. (.+?)(?: →)?$',a.textc())
            tn=int(m.group(1)); exp=secs[tab]
            if tn!=exp[0] or m.group(2)!=exp[1]: err.append(('pager',k,a.textc(),tab,exp[:2]))
            want = n-1 if not a.has('nx') else n+1
            if tn!=want: err.append(('pager-order',k,a.textc()))
# data-tab ссылки на существующие вкладки и data-sec находимы
for a in R.iter():
    if a.tag=='a' and a.has('x') and a.get('data-tab') and a.get('data-tab') not in secs: err.append(('link',a.get('data-tab')))
print('errors',len(err)); [print(e) for e in err[:30]]

import sys,re,json; sys.path.insert(0,'.')
from dom import parse
from items_lib import *
from collections import Counter
print(Counter(x.get('kind') for x in ITEMS))
R=parse(open('strip.html',encoding='utf-8').read())
t13=[n for n in R.iter() if n.tag=='section' and n.get('id')=='t13'][0]
o=open('gear.txt','w',encoding='utf-8')
for it in t13.find_all(lambda n:n.tag=='div' and n.has('gear')):
    nm=[n for n in it.iter() if n.tag=='span' and n.has('inm')][0]; nmt=''.join(k.textc() for k in nm.kids if k.tag!='span').strip()
    en=[n for n in it.iter() if n.tag=='p' and n.has('ien')][0].textc()
    x=find(nmt,en)
    st=[n for n in it.iter() if n.tag=='p' and n.has('istat')][0]
    o.write('%s %s %s | G: %s | %s\n   A: kind=%s fixQ=%s dr=%s w=%s | %s | %s\n'%(x['id'],x['name'],dict(it.attrs),st.textc(), st.inner()[:0], x.get('kind'),x.get('fixQ'),x.get('dr'),x['weight'],x['notes'][:220], json.dumps([{k:v for k,v in w.items() if k in('damage','reach','parry','strength','range','accuracy','block')} for w in x.get('weapons',[])],ensure_ascii=False)))
print('----')
for it in t13.find_all(lambda n:n.tag=='div' and n.has('gear')):
    nm=[n for n in it.iter() if n.tag=='span' and n.has('inm')][0]; nmt=''.join(k.textc() for k in nm.kids if k.tag!='span').strip()
    en=[n for n in it.iter() if n.tag=='p' and n.has('ien')][0].textc()
    x=find(nmt,en)
    st=[n for n in it.iter() if n.tag=='p' and n.has('istat')][0].textc()
    gs=re.sub(r'^Цена[^;]*;\s*','',st).strip()
    an=x['notes']
    met='Металл' in an
    gm=it.get('data-m')=='1'
    src=[n for n in it.iter() if n.tag=='p' and n.has('isrc')]; src=src[0].textc() if src else ''
    gfull=gs+'; '+src
    if not an.replace(' ','').startswith(gs.replace(' ','')) or met!=gm:
        print(x['id'],x['name'],'| m:',gm,'->',met, it.get('data-k'), x.get('kind'))
        print('   G:',gfull); print('   A:',an)

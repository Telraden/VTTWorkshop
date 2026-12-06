import sys,re,json; sys.path.insert(0,'.')
from dom import parse
R=parse(open('strip.html',encoding='utf-8').read())
A=json.load(open('D:/Claude Projects/forge/app/systems/avpp/lib/avpp.json',encoding='utf-8'))
items=A['items']; byen={}; 
for x in items: byen.setdefault(x['en'].lower(),[]).append(x)
ren={}
for k,v in A['renames'].items():
    for o in v: ren[o]=k
byid={x['id']:x for x in items}
t13=[n for n in R.iter() if n.tag=='section' and n.get('id')=='t13'][0]
its=t13.find_all(lambda n:n.tag=='div' and n.has('it'))
out=open('items_cmp.txt','w',encoding='utf-8'); seen=set(); miss=0
for it in its:
    nm=[n for n in it.iter() if n.tag=='span' and n.has('inm')][0]
    nmt=''.join(k.textc() for k in nm.kids if not (k.tag=='span'))
    en=[n for n in it.iter() if n.tag=='p' and n.has('ien')]; en=en[0].textc() if en else ''
    st=[n for n in it.iter() if n.tag=='p' and n.has('istat')]; st=st[0].textc() if st else ''
    grp=it.parent.parent.kids[0].textc() if it.parent.parent.tag=='details' else '?'
    c=byen.get(en.lower(),[])
    if len(c)>1: c=[x for x in c if x['name']==nmt.strip() or ren.get(nmt.strip())==x['id']] or c
    if not c and nmt.strip() in ren: c=[byid[ren[nmt.strip()]]]
    if not c: c=[x for x in items if x['name']==nmt.strip()]
    if c:
        x=c[0]; seen.add(x['id'])
        out.write(f"{x['id']}\t{grp}\t{nmt.strip()} -> {x['name']}\t{en}->{x['en']}\t{st}\t|| {x['value']}{x['cur']} {x['weight']} | {x['notes'][:150]}\n")
    else:
        miss+=1; out.write(f"MISS\t{grp}\t{nmt}\t{en}\t{st}\t{dict(it.attrs)}\n")
out.write('\nAPP ONLY\n')
for x in items:
    if x['id'] not in seen: out.write(f"{x['id']}\t{x['grp']}\t{x['name']}\t{x['en']}\t{x['value']}{x['cur']}\t{x['weight']}\t{x['notes'][:200]}\n")
print(len(its),miss,len(seen))

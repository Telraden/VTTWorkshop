import sys,re; sys.path.insert(0,'.')
from dom import parse
from items_lib import *
R=parse(open('strip.html',encoding='utf-8').read())
t13=[n for n in R.iter() if n.tag=='section' and n.get('id')=='t13'][0]
o=open('items_diff.txt','w',encoding='utf-8')
def cls1(it,tag,c):
    r=[n for n in it.iter() if n.tag==tag and n.has(c)]; return r[0] if r else None
for it in t13.find_all(lambda n:n.tag=='div' and n.has('it')):
    nm=cls1(it,'span','inm'); nmt=''.join(k.textc() for k in nm.kids if k.tag!='span').strip()
    en=cls1(it,'p','ien').textc()
    x=find(nmt,en); d=[]
    if x['name']!=nmt: d.append('имя: %s → %s'%(nmt,x['name']))
    if x['en']!=en: d.append('en: %s → %s'%(en,x['en']))
    st=cls1(it,'p','istat').textc()
    pr=re.search(r'Цена\s*([^;]+)',st); gp=pr.group(1).strip() if pr else ''
    np=re.sub('<[^>]+>','',coins_html(copper(x)))
    if norm:=None: pass
    if gp.replace(' ','')!=np.replace(' ',''): d.append('цена: %s → %s'%(gp,np))
    w=re.search(r'Вес\s*([\d,]+ кг)',st); gw=w.group(1) if w else None
    aw=kg(x['weight']); aw=aw[0] if aw else None
    if gw!=aw: d.append('вес: %s → %s'%(gw,aw))
    ch=[c.textc() for c in it.iter() if c.tag=='span' and c.has('ichip')]
    pf=prof(x['notes']); 
    nch=([pf[0]]+([pf[1]] if pf[1] else [])) if pf else []
    if 'Металл' in x['notes'] and 'kind' in x: nch=nch+['Металл'] if 'Металл' not in nch else nch
    if ch!=nch: d.append('чипы: %s → %s'%(ch,nch))
    ig=cls1(it,'p','iing'); ig=ig.textc().replace('Ингредиенты:','').strip() if ig else None
    if ig!=ingr(x['notes']): d.append('ингр: %s → %s'%(ig,ingr(x['notes'])))
    if not x.get('kind'):
        de=cls1(it,'p','idesc'); de=de.textc().strip() if de else ''
        sr=cls1(it,'p','isrc'); sr=sr.textc().strip() if sr else ''
        gn=(de+' '+sr).strip(); bn=base_notes(x['notes'])
        if re.sub(r'\W','',gn)!=re.sub(r'\W','',bn): d.append('описание: [%s] → [%s]'%(gn,bn))
    o.write('%s %s\n'%(x['id'],x['name'])+''.join('    '+l+'\n' for l in d))

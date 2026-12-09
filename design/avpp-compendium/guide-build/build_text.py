import os
HERE = os.path.dirname(os.path.abspath(__file__))
import sys,json,re; sys.path.insert(0,HERE)
from dom import parse, ser, Node
from locate import *
import merge as M

SPECIAL_CATS={'Списки заклинаний'}
# страницы справочника, названные иначе, чем раздел путеводителя: (вкладка, страница) → раздел; без места в путеводителе — None
GTITLE={('Словарь','Словарь: деньги'):'Деньги'}
ITEM_PAGES={'Еда и жилье','Снаряжение и зелья','Оружие и доспехи','Сырье и ремесло','Ездовые животные'}

def prep_n(html):
    r=parse(html)
    M.wiki_strip(r)
    # картинки N: дубли гайда и пути приложения убрать
    for x in list(r.iter()):
        if x.tag=='img':
            src=x.get('src') or ''
            x.parent.kids.remove(x)
    return r

def nkids_for(r, kind):
    ks=[k for k in r.kids if not M.is_ws(k)]
    ks=[k for k in ks if not (k.tag and M.is_pager(k)) and k.tag!='footer']
    while ks and ks[-1].tag=='div' and not ks[-1].textc().strip():
        ks.pop()
    if kind=='secb' and len(ks)==1 and ks[0].tag=='div':
        return ks[0].kids
    return ks

def run(R, d):
    for n in R.iter():
        if n.tag=='abbr' and n.get('title'): M.ABBR.setdefault(n.textc().strip(), n.get('title'))
        if n.tag=='img' and n.get('src'): M.G_SRCS.add(n.get('src'))
    T=tabs(R); locs=[]; notfound=[]
    for p in d['pages']:
        # правовая информация — в подвале путеводителя, не в разделе
        if p['title']=='Правовая информация': continue
        s=T.get(p['cat'])
        if s is None: notfound.append((p['cat'],p['title'],'нет вкладки')); continue
        L=locate(s,GTITLE.get((p['cat'],p['title']),p['title']))
        if isinstance(L,Loc): L=[L]
        if len(L)!=1: notfound.append((p['cat'],p['title'],'мест: %d'%len(L))); continue
        locs.append((p,L[0]))
    outer=set()
    for p,l in locs:
        if l.outer is not None: outer.add(id(l.outer))
    opaque=lambda k: id(k) in outer
    done=[]; same=[]
    for p,l in locs:
        if p['cat']=='Список изменений' or (p['cat']=='Предметы и цены' and p['title'] in ITEM_PAGES): continue
        # калькулятор очков гайда остается как в 1.22b: страница компендиума описывает лист персонажа приложения
        if p['cat']=='Создание персонажа' and p['title']=='Калькулятор очков': continue
        # страницы-разделы справочника («В разделе: …», 09.12.2026): перечень своих страниц, в путеводителе его нет
        if re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',p['html'])).strip().startswith('В разделе:'): continue
        r=prep_n(p['html']); nk=nkids_for(r,l.kind)
        path=p['cat']+' / '+p['title']
        gtxt=''.join(k.textc() for k in (l.node.kids if l.kind!='seq' else l.parent.kids[l.start:l.end]) if not (l.skip and l.skip(k)) and not (k.tag and opaque(k)))
        if M.norm(gtxt)==M.norm(''.join(k.textc() for k in nk)):
            same.append(path); continue
        if l.kind in ('secb','body'):
            new=M.merge(l.node,nk,opaque,l.skip,path)
            M.replace_kids(l.node,new)
        else:
            fake=Node('div'); fake.kids=l.parent.kids[l.start:l.end]
            new=M.merge(fake,nk,opaque,None,path)
            l.parent.kids[l.start:l.end]=new
            for x in new: x.parent=l.parent
            # индексы соседних seq-мест в том же родителе сдвигаются
            delta=len(new)-(l.end-l.start)
            for p2,l2 in locs:
                if l2 is not l and l2.kind=='seq' and l2.parent is l.parent and l2.start>=l.end:
                    l2.start+=delta; l2.end+=delta
        done.append(path)
    M.LOG.append('SAME '+str(len(same))+': '+'; '.join(same))
    return locs,notfound,done

if __name__=='__main__':
    src=sys.argv[1]; dst=sys.argv[2]
    R=parse(open(src,encoding='utf-8').read())
    d=json.load(open('D:/Claude Projects/forge/app/lore/avpp.json',encoding='utf-8'))
    locs,nf,done=run(R,d)
    open(dst,'w',encoding='utf-8').write(ser(R))
    open('merge_log.txt','w',encoding='utf-8').write('\n'.join(M.LOG)+'\n\nNOT FOUND\n'+'\n'.join(map(str,nf)))
    print(len(done),len(nf))

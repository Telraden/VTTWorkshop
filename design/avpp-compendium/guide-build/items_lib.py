import json,re
A=json.load(open('D:/Claude Projects/forge/app/systems/avpp/lib/avpp.json',encoding='utf-8'))
ITEMS=A['items']; BYID={x['id']:x for x in ITEMS}
REN={}
for k,v in A['renames'].items():
    for o in v: REN[o]=k
def find(nm,en):
    c=[x for x in ITEMS if x['en'].lower()==en.lower()]
    if len(c)>1: c=[x for x in c if x['name']==nm or REN.get(nm)==x['id']] or c
    if not c and nm in REN: c=[BYID[REN[nm]]]
    if not c: c=[x for x in ITEMS if x['name']==nm]
    return c[0] if c else None
def copper(x):
    assert x['cur']=='с', x
    return round(x['value']*100,3)  # доли медяка — у вещей дешевле 1м (деньги ÷10, 0.042g)
def coins_html(c):
    if 0<c<1-1e-9: return '<span class="cp">1м</span> за %d шт'%round(1/c)
    c=round(c)
    if not c: return 'бесплатно'
    z,s,k=c//10000,c%10000//100,c%100; o=[]
    if z: o.append('<span class="g">%dз</span>'%z)
    if s: o.append('<span class="sv">%dс</span>'%s)
    if k: o.append('<span class="cp">%dм</span>'%k)
    return ' '.join(o)
def kg(w):
    m=re.match(r'([\d.]+)\s*kg',w or '')
    if not m: return None
    v=float(m.group(1)); s=('%g'%v).replace('.',',')
    return s+' кг', v
def prof(notes):
    m=re.search(r'Профессия: ([^,.]+)(?:, ступень ([^.]+))?\.',notes)
    return (m.group(1).strip(), (m.group(2) or '').strip()) if m else None
def ingr(notes):
    m=re.search(r'Ингредиенты: (.+?)\.(?:\s|$)',notes)
    return m.group(1).strip() if m else None
def base_notes(notes):
    n=re.split(r'\s*Профессия:',notes)[0].strip()
    return n

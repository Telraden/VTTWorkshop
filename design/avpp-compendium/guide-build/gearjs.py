"""Скрипт пересчета оружия и доспехов по качеству и материалу — по таблицам rules.grades приложения."""
import json
from items_lib import A

QK = {'gray': 'g', '': 'w', 'green': 'gr', 'blue': 'b', 'purple': 'p'}
MK = {'copper': 'cu', 'bronze': 'br', '': 'fe', 'steel': 'st', 'mithril': 'mi', 'thorium': 'th', 'truesilver': 'ts', 'darkiron': 'di', 'arcanite': 'ar'}


def tables():
    G = A['rules']['grades']
    Q, M = {}, {}
    for q in G['quality']:
        if q['id'] not in QK:
            continue
        Q[QK[q['id']]] = {k: v for k, v in {
            'x': q.get('mult'), 'wt': q.get('wt', 1), 'rg': q.get('range', 1), 'dmg': (q.get('dmg') or {}).get('all', 0),
            'adr': (q.get('adr') or {}).get('all', 0), 'wn': q.get('wnote', ''),
            # как setEffect в gurps-grade.js: оружие — wnote или note; доспех и щит — note или «<качество> качество»; у белого пояснения нет
            'wn2': q.get('wnote') or q.get('note') or '', 'an': (q.get('note') or q['name'].lower() + ' качество') if q['id'] else ''}.items()}
    for m in G['materials']:
        M[MK[m['id']]] = {'x': m.get('mult', 1), 'wt': m.get('wt', 1), 'dmg': m.get('dmg') or {}, 'adr': (m.get('adr') or {}).get('all', 0),
                          'wn': m.get('wnote', ''), 'an': m.get('anote', ''), 'wo': bool(m.get('weaponOnly'))}
    return Q, M


def js():
    Q, M = tables()
    return '''
var Q=%s,M=%s,q='w',m='fe';
function coins(c){c=Math.round(c);if(!c)return 'бесплатно';var z=Math.floor(c/10000),s=Math.floor(c%%10000/100),k=c%%100,o=[];
 if(z)o.push('<span class="g">'+z+'з</span>');if(s)o.push('<span class="sv">'+s+'с</span>');if(k)o.push('<span class="cp">'+k+'м</span>');return o.join(' ');}
function dmg(b,add){var t=b.replace(/−/g,'-'),mm=t.match(/^(sw|thr|\\d+[dк])([+-]\\d+)?(\\([^)]*\\))?\\s+(\\S+)$/);if(!mm||!add)return b.replace(/-/g,'−');
 var n=(mm[2]?+mm[2]:0)+add;return mm[1]+(n>0?'+'+n:n<0?'−'+(-n):'')+(mm[3]||'')+' '+mm[4];}
function num(x){return (Math.round(x*100)/100).toString().replace('.',',');}
function kg(w){return num(w)+' кг';}
function rng(s,k){return s.replace(/\\d+(?:[.,]\\d+)?/g,function(a){return num(parseFloat(a.replace(',','.'))*k);});}
function upd(){
 document.querySelectorAll('.it.gear').forEach(function(r){var met=r.dataset.m==='1',k=r.dataset.k,mag=r.dataset.mg==='1',qq=r.dataset.fq||q,Qr=Q[qq],isW=(k==='melee'||k==='ranged')&&!!r.querySelector('.dmv'),isA=k==='armor'||k==='shield';
  var Mr=met?M[m]:M.fe;if(Mr.wo&&!isW)Mr=M.fe;
  var mu=(Qr.x==null?1:Qr.x)*(met?Mr.x:1),pc=coins(Math.round(+r.dataset.p/100*mu*100)/100*100);r.querySelectorAll('.gp,.gp2').forEach(function(x){x.innerHTML=pc;});
  var notes=[];
  if(r.dataset.fq)notes.push('качество всегда серое');
  var wk=(isW||isA)?Qr.wt*Mr.wt:Mr.wt,w=r.querySelector('.wtv');if(w&&w.dataset.w){w.textContent=kg(+w.dataset.w*wk);w.classList.toggle('chg',wk!==1);}
  if(isW){
   r.querySelectorAll('.dmv').forEach(function(v){var b=v.dataset.b,tp=(b.split(' ')[1]||''),a=0;
    a+=Qr.dmg||0;a+=(Mr.dmg.all||0)+(Mr.dmg[tp]||0);
    v.textContent=dmg(b,a);v.classList.toggle('chg',a!==0);});
   var rv=r.querySelector('.rgv');if(rv){rv.textContent=rng(rv.dataset.r,Qr.rg);rv.classList.toggle('chg',Qr.rg!==1);if(Qr.rg!==1)notes.push('дальность ×'+num(Qr.rg));}
   else if(r.dataset.rt&&Qr.rg!==1)notes.push('дальность ×'+num(Qr.rg));
   if(Qr.wn2)notes.push(Qr.wn2);if(Mr.wn)notes.push(Mr.wn);
  } else if(isA){var d=r.querySelector('.drv'),a=(Qr.adr||0)+(Mr.adr||0);
   if(d){var b=d.dataset.b;d.textContent=a?b.split('/').map(function(x){x=+x;return x>0?Math.max(1,x+a):x;}).join('/'):b;d.classList.toggle('chg',a!==0);
    r.querySelectorAll('.drv2').forEach(function(x){x.textContent=d.textContent;x.classList.toggle('chg',a!==0);});}
   if(Qr.an)notes.push(Qr.an);if(Mr.an)notes.push(Mr.an);}
  var g=r.querySelector('.gdyn');if(g){var tx=notes.join('; ');g.textContent=tx?tx.charAt(0).toUpperCase()+tx.slice(1)+'. ':'';}});}
document.addEventListener('click',function(e){var b=e.target.closest('.gpanel button');if(!b)return;
 if(b.dataset.q){q=b.dataset.q;document.querySelectorAll('.gpanel .gq').forEach(function(x){x.classList.toggle('on',x===b);});}
 if(b.dataset.mat){m=b.dataset.mat;document.querySelectorAll('.gpanel .gm').forEach(function(x){x.classList.toggle('on',x===b);});}
 upd();});
upd();
''' % (json.dumps(Q, ensure_ascii=False), json.dumps(M, ensure_ascii=False))

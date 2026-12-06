import sys,re; sys.path.insert(0,'.')
from lib import *
def nb(s): return re.sub(r'data:[a-z/+]+;base64,[A-Za-z0-9+/=]+','B64',s)
i=H.find('<section class="tab" id="t13"'); print(H[i:i+6000]); 
print('=====N'); print(nb(page('Предметы и цены','Оружие и доспехи')['html'])[:4000])
i=H.find('<section class="tab" id="tpn"'); print('=====tpn'); print(H[i:i+3000])
print('=====Ntpn'); print(page('Список изменений','Список изменений: обзор')['html'][-3000:])

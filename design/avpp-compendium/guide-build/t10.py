import sys,re; sys.path.insert(0,'.')
from lib import *
def nb(s): return re.sub(r'data:[a-z/+]+;base64,[A-Za-z0-9+/=]+',lambda m:'B64['+str(len(m.group(0)))+']',s)
p=page('Расы','Отрекшийся')['html']; print('Почему' in p, 'Бесплодный' in p, 'Нечастая' in p)
i=p.find('Уязвимость'); print(p[i-300:i+1500])
print('=====Словарь'); print(page('Словарь','Деньги')['html'])
i=H.find('14.5.</span>Деньги'); print(H[i:i+1500])
print('=====Монеты'); print(nb(page('Деньги и жизнь','Монеты')['html'])[:2500])
i=H.find('11.1.</span>Монеты'); print(H[i:i+2500])

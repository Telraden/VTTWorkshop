import sys,re,json; sys.path.insert(0,'.')
from lib import *
from dom import parse
i=H.find('<section class="tab" id="t13"'); j=H.find('</section>',i); T=H[i:j]
print(T.count('class="it"'), T.count('class="it '))
k=T.find('12.3.'); print(T[k-200:k+5000])
k=T.find('Сырье'); print('=====SYR'); print(T[k:k+3000])

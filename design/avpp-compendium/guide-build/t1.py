import sys; sys.path.insert(0,'.')
from lib import *
p=page('Бой','Слабости'); print(p['html']); print('-----')
i=H.find('Слабости</h3>'); print(H[i-200:i+2000])

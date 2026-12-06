import sys,re; sys.path.insert(0,'.')
from lib import *
for key,n in [('Святой Свет<',3000),('>Человек<',3000),('Воин</h3>',2500)]:
    i=H.find(key); print('=====',key,i); print(H[max(0,i-700):i+n])

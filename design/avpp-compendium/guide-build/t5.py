import sys,re; sys.path.insert(0,'.')
from lib import *
def nb(s): return re.sub(r'data:[a-z/+]+;base64,[A-Za-z0-9+/=]+','B64',s)
for p in d['pages']:
    if p['title'].endswith('обзор') or p['cat']=='Списки заклинаний':
        print('=====',p['cat'],'|',p['title']); print(nb(p['html'])[:1500])

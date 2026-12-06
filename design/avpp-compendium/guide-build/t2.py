import sys,re; sys.path.insert(0,'.')
from lib import *
from collections import Counter
tags=Counter(); attrs=Counter()
for p in d['pages']:
    for m in re.finditer(r'<(\w+)([^>]*)>',p['html']):
        tags[m.group(1)]+=1
        for a in re.findall(r'\s([\w-]+)=',m.group(2)): attrs[(m.group(1),a)]+=1
print(tags.most_common()); print(attrs.most_common())
for p in d['pages']:
    if 'base64' in p['html']: print('b64',p['cat'],p['title'],p['html'].count('base64'))

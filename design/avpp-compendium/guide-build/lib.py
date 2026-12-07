import os
HERE = os.path.dirname(os.path.abspath(__file__))
import json,re
C='D:/Claude Projects/forge/app/lore/avpp.json'
d=json.load(open(C,encoding='utf-8'))
H=open(HERE + '/strip.html',encoding='utf-8').read()
def page(cat,title):
    for p in d['pages']:
        if p['cat']==cat and p['title']==title: return p

import json,re
C='D:/Claude Projects/forge/app/lore/avpp.json'
d=json.load(open(C,encoding='utf-8'))
H=open('C:/Users/Home/AppData/Local/Temp/claude/272e39e0aea7bd1d/5cdf773b-2932-4f3b-9af9-0c92e77da95d/scratchpad/g/strip.html',encoding='utf-8').read()
def page(cat,title):
    for p in d['pages']:
        if p['cat']==cat and p['title']==title: return p

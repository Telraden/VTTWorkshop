import sys,json,re; sys.path.insert(0,'.')
import merge as M
d=json.load(open('D:/Claude Projects/forge/app/lore/avpp.json',encoding='utf-8'))
P={p['cat']+' / '+p['title']:M.norm(re.sub('<[^>]+>','',p['html'])) for p in d['pages']}
for line in open('merge_log.txt',encoding='utf-8'):
    if line.startswith('G-DROP'):
        path=line.split(' ',1)[1].split('/')[0:2]; key=(path[0]+'/'+path[1]).strip()
        key=' / '.join(x.strip() for x in key.split('/'))
        t=line.split('|',1)[1].strip()
        if M.norm(t)[:40] not in P.get(key,''): print(key,'||',t[:200])

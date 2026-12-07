# Значки WoW 56x56 -> webp 320x320 со скругленными углами (как source-icons2/conv.py; в map.txt полный id предмета)
from PIL import Image, ImageDraw
import json
m={}
for l in open('map.txt'):
    i,ic=l.split(); m[i]=ic
json.dump(m,open('mapping.json','w'),indent=1)
mask=Image.new('L',(320,320),0)
ImageDraw.Draw(mask).rounded_rectangle((0,0,319,319),radius=28,fill=255)
mask=mask.point(lambda v:255 if v>127 else 0)
for k,ic in m.items():
    im=Image.open(ic+'.jpg').convert('RGB')
    w,h=im.size
    im=im.crop((2,2,w-2,h-2)).resize((320,320),Image.LANCZOS).convert('RGBA')
    im.putalpha(mask)
    im.save('out/'+k+'.webp','WEBP',quality=90)
print(len(m))

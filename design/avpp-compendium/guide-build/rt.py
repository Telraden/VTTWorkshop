import sys; sys.path.insert(0,'.')
from dom import *
import time
s=open('C:/Users/Home/Downloads/АВПП 1.22b.html',encoding='utf-8').read()
t=time.time(); r=parse(s); o=ser(r); print(time.time()-t, len(s), len(o), s==o)
if s!=o:
    i=next(i for i in range(min(len(s),len(o))) if s[i]!=o[i]); print(i, repr(s[i-200:i+100])); print(repr(o[i-200:i+100]))

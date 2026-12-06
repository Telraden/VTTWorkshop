import re,sys
h=open(sys.argv[1],encoding='utf-8').read()
h2=re.sub(r'data:[a-z/+]+;base64,[A-Za-z0-9+/=]+',lambda m:'B64['+str(len(m.group(0)))+']',h)
print(len(h),len(h2))
open('strip.html','w',encoding='utf-8').write(h2)

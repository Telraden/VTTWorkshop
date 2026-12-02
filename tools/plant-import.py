# Заклинания колледжа «Растения» из GURPS Magic: Plant Spells (e23, 2010) → app/systems/gurps4/lib/spells-plant.json.
# Берутся только числа и названия (класс, цена, время, срок, требования); описания книги не копируются.
# Запуск: py tools/plant-import.py "<путь к PDF>"
import sys, re, json, io
import pypdf
src = sys.argv[1] if len(sys.argv) > 1 else r'D:\OneDrive\Documents\Настолки\ГУРПС\GURPS Magic - Plant spells.pdf'
r = pypdf.PdfReader(src)
pages = [(i + 1, (p.extract_text() or '')) for i, p in enumerate(r.pages)]
NAMES = ['Blade of Grass','Bloodsucking Branches','Body of Leaves','Buoyant Plant Life','Capturing Vines','Change Species','Create Paper','Druid’s Panacea','Fast Plant Growth','Forest Defense','Gather Moss','Grasping Branch','Green Death','Green Telurgy','Harvest','Hypnotic Leaves','Improved Firewood','Invoke Fence','Join Plants','Miniaturize Plant','Plant to Object','Razor Grass','Resilient Vegetation','Reverse Plant Growth','Run Across Treetops','Searching Roots','See Plant Health','Shuriken Leaf','Slimy Skin','Spying Blossom','Toxic Plant','Trapped Light','Tree Bark Armor','Treetop Blink','Undergrowth Ambush','Wooden Arm','Woodfall']
CLS = re.compile(r'^(Regular|Missile|Melee|Area|Blocking|Information|Enchantment|Special)(?:[;/ ].*)?$')
lines = []
for pg, t in pages:
    if pg < 10: continue
    for ln in t.split('\n'): lines.append((pg, ln.strip()))
out = []
for n in NAMES:
    for i in range(len(lines) - 1):
        pg, ln = lines[i]
        m = re.match(r'^' + re.escape(n) + r'(?: \((VH|H)\))?$', ln)
        if m and CLS.match(lines[i + 1][1]):
            body = []
            j = i + 2
            while j < len(lines) and not (re.match(r'^[A-Z][A-Za-z’\' /-]{2,40}(?: \((VH|H)\))?$', lines[j][1]) and j + 1 < len(lines) and CLS.match(lines[j + 1][1])):
                body.append(lines[j][1]); j += 1
            txt = ' '.join(body).replace('- ', '')
            def field(*keys):
                for k in keys:
                    mm = re.search(k + r':\s*(.*?)(?=\s(?:Duration|Base Cost|Cost|Time to cast|Prerequisites?|Item|Maintenance)\b:?|$)', txt)
                    if mm: return mm.group(1).strip()
                return ''
            out.append({'name': n.replace('’', "'"), 'pg': pg, 'diff': m.group(1) or 'H', 'cls': lines[i + 1][1], 'txt': txt})
            break
    else:
        print('НЕТ', n)
json.dump(out, io.open('design/gurps-books/plant-raw.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(out))

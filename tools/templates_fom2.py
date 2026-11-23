# Оригинальные шаблоны FoM2 для VTT Workshop © Sardor Isakhodjaev
import json, itertools, os
n = itertools.count(1)
def it(t, x, y, w, h, **p): return {"id": "o%d" % next(n), "type": t if '.' in t or t in ('heading','text','image','divider','frame','spacer','counter','track','checks','note','formula','input') else 'fom2.' + t, "x": x, "y": y, "w": w, "h": h, "p": p}
def pg(title, items): return {"id": "p%d" % next(n), "title": title, "items": items}
base = {"system": "fom2", "cols": 12, "row": 40, "page": {"w": 210, "h": 297, "m": 10}, "builtin": True}
tabs = dict(base, id="fom2-tabs", name="Вкладки, как в телефоне", kind="screen", mode="grid", pages=[
  pg("Персонаж", [it("hero", 0, 0, 12, 6), it("texts", 0, 6, 12, 6)]),
  pg("Аспекты", [it("aspects", 0, 0, 12, 7)]),
  pg("Навыки", [it("skills", 0, 0, 12, 10)]),
  pg("Трюки", [it("stunts", 0, 0, 12, 6)]),
  pg("Бой", [it("combat", 0, 0, 12, 6)]),
  pg("Магия", [it("magic", 0, 0, 12, 8)]),
  pg("Инвентарь", [it("inv", 0, 0, 12, 8)]),
  pg("Ресурсы", [it("pool_phys", 0, 0, 4, 2), it("pool_ment", 4, 0, 4, 2), it("pool_mana", 8, 0, 4, 2), it("armor", 0, 2, 6, 3), it("fate", 6, 2, 6, 3),
                 it("cons", 0, 5, 6, 4), it("wealth", 6, 5, 6, 2), it("rest", 6, 7, 6, 2), it("rolls", 0, 9, 12, 4)]),
  pg("Журнал", [it("journal", 0, 0, 12, 6)])])
one = dict(base, id="fom2-one", name="Одна страница, две колонки", kind="screen", mode="grid", pages=[pg("Лист", [
  it("hero", 0, 0, 8, 6), it("aspects", 0, 6, 8, 7), it("skills", 0, 13, 8, 10), it("stunts", 0, 23, 8, 6), it("combat", 0, 29, 8, 6), it("magic", 0, 35, 8, 8), it("inv", 0, 43, 8, 8), it("texts", 0, 51, 8, 6),
  it("pool_phys", 8, 0, 4, 2), it("pool_ment", 8, 2, 4, 2), it("pool_mana", 8, 4, 4, 2), it("armor", 8, 6, 4, 3), it("fate", 8, 9, 4, 2), it("cons", 8, 11, 4, 4), it("rest", 8, 15, 4, 2), it("rolls", 8, 17, 4, 4), it("journal", 8, 21, 4, 8)])])
a4 = dict(base, id="fom2-a4", name="Печатный A4", kind="print", mode="canvas", snap=2, pages=[
  pg("Лист", [it("name", 10, 10, 130, 16), it("facts", 10, 28, 130, 28), it("portrait", 145, 10, 55, 46), it("aspects", 10, 60, 190, 78),
              it("skillsCompact", 10, 142, 60, 145), it("stunts", 74, 142, 126, 85), it("pool_phys", 74, 231, 40, 20), it("pool_ment", 118, 231, 40, 20), it("pool_mana", 162, 231, 38, 20),
              it("cons", 74, 255, 80, 32), it("fate", 158, 255, 42, 32)]),
  pg("Снаряжение и магия", [it("armor", 10, 10, 92, 28), it("wealth", 106, 10, 94, 28), it("combat", 10, 42, 190, 60), it("magic", 10, 106, 190, 110), it("inv", 10, 220, 190, 67)]),
  pg("Биография", [it("story", 10, 10, 190, 277, text="Биография")]),
  pg("История", [it("story", 10, 10, 190, 277, text="История")]),
  pg("Близкие", [it("story", 10, 10, 190, 277, text="Близкие")]),
  pg("Журнал", [it("journal", 10, 10, 190, 277)])])
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'systems', 'fom2', 'system.json')
s = json.load(open(p, encoding='utf-8')); s['templates'] = [tabs, one, a4]; s['defaultTemplates'] = {"screen": "fom2-tabs", "print": "fom2-a4"}
json.dump(s, open(p, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False)
print('ok', len(s['templates']))

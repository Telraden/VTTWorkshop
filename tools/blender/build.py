# Сборка наборов моделей: blender --background --factory-startup --python tools/blender/build.py -- [набор…] [--sheet папка]
# Итог: app/assets/models/<набор>.bin (для приложения) и design/models3d/<набор>.blend (для правки в Blender).
import os, sys, importlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy, kit
ROOT = os.path.dirname(os.path.dirname(HERE))
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
shots = a[a.index('--sheet') + 1] if '--sheet' in a else None
sets = [x for x in a if x in ('figures', 'nature', 'furniture', 'map')] or ['figures', 'nature', 'furniture', 'map']
MOD = {n: importlib.import_module(n) for n in ('figures', 'nature', 'furniture', 'map')}
for n in sets:
    # облегченный набор — <набор>-lite.bin; у фигурок его нет: их на карте немного
    for lite in ((False,) if n == 'figures' else (True, False)):
        kit.LITE = lite
        if n == 'nature':
            MOD[n].SETS[:] = [q for q in MOD[n].SETS if not q[0].startswith('roofs/')]
        kit.fresh()
        O = MOD[n].make(bpy.context.scene.collection)
        for d in ('app/assets/models', 'design/models3d'):
            os.makedirs(os.path.join(ROOT, d), exist_ok=True)
        p = os.path.join(ROOT, 'app/assets/models', n + ('-lite' if lite else '') + '.bin')
        kit.export(O, p)
        print('SET', n, 'lite' if lite else '', len(O), 'моделей,', sum(len(o.data.loop_triangles) for o in O), 'тр.,', os.path.getsize(p) // 1024, 'КБ')
    if n == 'figures':
        kit.thumbs(O, os.path.join(ROOT, 'app/assets/models'))
        for o in O:
            o.location = (0, 0, 0)
            o.hide_render = False
    if shots:
        kit.sheet(O, os.path.join(shots, n + '.png'), **({'cols': 4, 'step': 2.0, 'tilt': 22} if n == 'figures' else {}))
    else:
        for i, o in enumerate(O):
            o.location = ((i % 8) * 2.5, -(i // 8) * 2.5, 0)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'design/models3d', n + '.blend'), compress=True)

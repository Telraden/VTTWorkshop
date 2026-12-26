# Моделирование деталей для 3D-карт (Blender 5.3, bpy). Детали складываются в одну модель, у каждой — слот (материал):
# в приложении слоты перекрашиваются (дерево, камень, ткань), поэтому одна модель служит всем материалам и сторонам.
# Единица — клетка карты; середина основания в нуле, перед модели смотрит на −Y (вниз по карте), вверх — Z.
# VTT Workshop © Sardor Isakhodjaev
import math, os, random
import bpy, bmesh
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

COL = dict(
    wood='8a5c34', wood2='5f3d22', plank='a3713f', metal='8d959c', iron='4b5157', gold='c99a3c', stone='8b8b88', stone2='63656a',
    cloth='3f5f8a', cloth2='6b4a35', linen='d9cdb4', skin='d3a07c', leather='6a4328', hair='4a3020', leaf='5c8a2e', leaf2='3f6b28',
    bark='6b4e35', thatch='c59a42', fire='ff9a2e', glow='6fe3ff', bone='ddd2b4', earth='5a4632', roof='ffffff', plaster='c9b48c',
    glass='bfe3ee', red='9c2f2a', dark='23262b', water='2c5a70', rope='b0905a', page='e6dcc0', fur='6d6259')

# облегченный набор (слабые компьютеры, большие карты): те же модели без фасок и листьев, тела грубее
LITE = False


def rgb(h):
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(f(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


class Model:
    def __init__(s, name, seed=1):
        s.name, s.parts, s.r = name, [], random.Random(seed)
        s.M = [Matrix.Identity(4)]

    # вложенное положение: with m.at(x, y, z, поворот вокруг Z в градусах, масштаб)
    def at(s, x=0, y=0, z=0, rz=0, k=1, rx=0, ry=0):
        s.M.append(s.M[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rz), 4, 'Z')
                   @ Matrix.Rotation(math.radians(ry), 4, 'Y') @ Matrix.Rotation(math.radians(rx), 4, 'X') @ Matrix.Scale(k, 4))
        return s

    def __enter__(s):
        return s

    def __exit__(s, *a):
        s.M.pop()

    def add(s, bm, slot, col=None, var=0.08, ao=True, uv=None):
        bm.transform(s.M[-1])
        if s.M[-1].determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        s.parts.append((bm, slot, col or COL[slot], 1 + s.r.uniform(-var, var), ao, uv))
        return bm

    # ---------- простые тела ----------
    def box(s, x0, y0, z0, x1, y1, z1, slot='wood', bev=0.012, taper=1, **k):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            t = taper if v.co.z > 0 else 1
            v.co = ((x0 + x1) / 2 + v.co.x * (x1 - x0) * t, (y0 + y1) / 2 + v.co.y * (y1 - y0) * t, z0 if v.co.z < 0 else z1)
        b = 0 if LITE else min(bev, (x1 - x0) * 0.3, (y1 - y0) * 0.3, (z1 - z0) * 0.3)
        if b > 0.002:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=1, affect='EDGES')
        return s.add(bm, slot, **k)

    # тело вращения: точки [(радиус, z)…] снизу вверх
    def lathe(s, prof, slot='wood', n=16, x=0, y=0, sx=1, sy=1, jit=0, **k):
        if LITE:
            n = max(5, round(n * 0.55))
        bm = bmesh.new()
        rings = []
        for r, z in prof:
            if r < 1e-4:
                rings.append([bm.verts.new((x, y, z))])
            else:
                rings.append([bm.verts.new((x + math.cos(a) * r * sx * (1 + s.r.uniform(-jit, jit)), y + math.sin(a) * r * sy * (1 + s.r.uniform(-jit, jit)), z))
                              for a in (2 * math.pi * i / n for i in range(n))])
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                if len(a) == 1 and len(b) == 1:
                    continue
                f = [a[0], b[j], b[i]] if len(a) == 1 else [a[i], a[j], b[0]] if len(b) == 1 else [a[i], a[j], b[j], b[i]]
                bm.faces.new(f)
        if len(rings[0]) > 1:
            bm.faces.new(rings[0][::-1])
        if len(rings[-1]) > 1:
            bm.faces.new(rings[-1])
        return s.add(bm, slot, **k)

    def cyl(s, x, y, z0, z1, r, slot='wood', r2=None, n=12, **k):
        return s.lathe([(r, z0), (r if r2 is None else r2, z1)], slot, n, x, y, **k)

    def ball(s, x, y, z, r, slot='skin', sx=1, sy=1, sz=1, sub=2, rough=0, freq=3, **k):
        if LITE:
            sub = max(1, sub - 1)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        o = Vector((s.r.random() * 50,) * 3)
        for v in bm.verts:
            if rough:
                v.co *= 1 + rough * noise.noise(v.co / r * freq * 0.5 + o)
            v.co = (x + v.co.x * sx, y + v.co.y * sy, z + v.co.z * sz)
        return s.add(bm, slot, **k)

    # конечность: капсула от a до b с разными радиусами
    def limb(s, a, b, r1, r2=None, slot='skin', n=10, flat=1, cap=True, **k):
        a, b = Vector(a), Vector(b)
        r2 = r1 if r2 is None else r2
        d = b - a
        L = d.length
        P = []
        cap = cap and not LITE
        if cap:
            for i in range(3):
                t = math.pi / 2 * i / 3
                P.append((r1 * math.sin(t) if i else 0, -r1 * math.cos(t)))
        P += [(r1, 0), (r2, L)]
        if cap:
            for i in range(2, -1, -1):
                t = math.pi / 2 * i / 3
                P.append((r2 * math.sin(t) if i else 0, L + r2 * math.cos(t)))
        q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        s.M.append(s.M[-1] @ Matrix.Translation(a) @ q)
        r = s.lathe(P, slot, n, sy=flat, **k)
        s.M.pop()
        return r

    # полоса по точкам (плащ, ветка, веревка): список сечений [[точки]…]
    def sheet(s, rows, slot='cloth', thick=0.015, **k):
        bm = bmesh.new()
        V = [[bm.verts.new(p) for p in r] for r in rows]
        for a, b in zip(V, V[1:]):
            for i in range(len(a) - 1):
                bm.faces.new([a[i], a[i + 1], b[i + 1], b[i]])
        bm.normal_update()
        bmesh.ops.solidify(bm, geom=bm.faces[:] + bm.edges[:] + bm.verts[:], thickness=thick)
        return s.add(bm, slot, **k)

    # многогранник: точки и грани; uv='top' — картинка предмета сверху (W × D — размер картинки в клетках)
    def poly(s, pts, faces, slot, **k):
        bm = bmesh.new()
        V = [bm.verts.new(p) for p in pts]
        for f in faces:
            bm.faces.new([V[i] for i in f])
        bm.normal_update()
        return s.add(bm, slot, **k)

    # листья: короткие плоскости вокруг тела кроны
    def leaves(s, c, r, n, size, slot='leaf', col=None, sz=1, long=1.5, droop=0):
        if LITE:
            n = n // 5
            size *= 1.5
        bm = bmesh.new()
        for _ in range(n):
            z = s.r.uniform(-0.55, 1)
            a = s.r.uniform(0, 2 * math.pi)
            q = math.sqrt(max(0, 1 - z * z))
            d = Vector((math.cos(a) * q, math.sin(a) * q, z))
            p = Vector(c) + Vector((d.x * r, d.y * r, d.z * r * sz)) * s.r.uniform(0.9, 1.06)
            t = d.cross(Vector((s.r.uniform(-1, 1), s.r.uniform(-1, 1), s.r.uniform(-1, 1)))).normalized()
            u = (d * s.r.uniform(0.3, 1) + d.cross(t) * 0.9 + Vector((0, 0, -droop))).normalized()
            w, l = size * s.r.uniform(0.7, 1.2), size * long * s.r.uniform(0.7, 1.2)
            v = [bm.verts.new(p - t * w * 0.15), bm.verts.new(p + t * w * 0.5 + u * l * 0.45), bm.verts.new(p + u * l), bm.verts.new(p - t * w * 0.5 + u * l * 0.45)]
            bm.faces.new(v)
        return s.add(bm, slot, col, var=0.05)

    # ---------- сборка ----------
    def build(s, coll, ao=True, uvbox=None):
        me = bpy.data.meshes.new(s.name)
        ob = bpy.data.objects.new(s.name, me)
        coll.objects.link(ob)
        V, F, FM, FC, mats, AO = [], [], [], [], {}, []
        for bm, slot, col, sh, a, uv in s.parts:
            bm.normal_update()
            key = slot + '#' + col
            if key not in mats:
                mt = bpy.data.materials.get(key) or bpy.data.materials.new(key)
                mt.use_nodes = True
                bs = mt.node_tree.nodes.get('Principled BSDF')
                bs.inputs['Base Color'].default_value = rgb(col)
                bs.inputs['Roughness'].default_value = 0.8
                mt.diffuse_color = rgb(col)
                me.materials.append(mt)
                mats[key] = len(mats)
            o = len(V)
            bm.verts.index_update()
            V += [v.co[:] for v in bm.verts]
            for f in bm.faces:
                F.append([o + v.index for v in f.verts])
                FM.append(mats[key])
                # грани чуть разной яркости: дощечки и камни не сливаются
                soft = 0.5 if slot == 'leaf' else 0.75
                FC.append((sh * (1 + (s.r.uniform(-0.05, 0.05) if slot not in ('skin', 'roof', 'fire', 'glow') else 0)), a * soft))
            bm.free()
        me.from_pydata(V, [], F)
        me.polygons.foreach_set('material_index', FM)
        me.polygons.foreach_set('use_smooth', [True] * len(F))
        me.update()
        me.set_sharp_from_angle(angle=math.radians(38))
        bv = BVHTree.FromPolygons(V, F)
        R = random.Random(5)
        dirs = []
        for i in range(28):
            z = (i + 0.5) / 28
            a = i * 2.399963
            q = math.sqrt(1 - z * z)
            dirs.append(Vector((math.cos(a) * q, math.sin(a) * q, z)))
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        dist = max(ob.dimensions) * 0.45 or 0.5
        cache = {}
        big = (max(ob.dimensions) * 0.12) ** 2
        for p in me.polygons:
            n = p.normal
            sh, a = FC[p.index]
            for li in p.loop_indices:
                vi = me.loops[li].vertex_index
                k = (vi, round(n.x, 1), round(n.y, 1), round(n.z, 1))
                if k not in cache:
                    if not (ao and a):
                        cache[k] = 1
                    else:
                        # у больших граней — ближе к середине: угол, закрытый рамкой, не темнит всю доску
                        pull = 0.35 if p.area > big else 0.015
                        co = Vector(V[vi]) * (1 - pull) + p.center * pull + n * 0.004
                        q = n.to_track_quat('Z', 'Y')
                        hit = 0
                        for d in dirs:
                            w = q @ d
                            h = bv.ray_cast(co, w, dist)
                            if h[0] is not None:
                                hit += 1 - h[3] / dist * 0.6
                            elif w.z < 0 and co.z / -w.z < dist:
                                hit += 0.45
                        cache[k] = 1 - a * hit / len(dirs)
                c = max(0.05, min(1, cache[k] * sh * 0.92))
                ca.data[li].color_srgb = (c, c, c, 1)
        uv = me.uv_layers.new(name='UV')
        W, D = uvbox or (ob.dimensions.x or 1, ob.dimensions.y or 1)
        for l in me.loops:
            c = V[l.vertex_index]
            uv.data[l.index].uv = (0.5 + c[0] / W, 0.5 + c[1] / D)
        me['box'] = [round(q, 3) for q in ob.dimensions]
        return ob


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# Набор одним файлом для приложения (app/map-3d-models.js): длина заголовка (uint32), заголовок JSON, точки, индексы.
# Точка — 12 байт: x, y, z (int16, доля коробки модели; оси three.js: y вверх, перед к +z), запас, нормаль (int8 × 3), яркость (uint8)
def export(objs, path):
    import json, struct
    import numpy as np
    head, VB, IB, v0, i0 = [], [], [], 0, 0
    for o in objs:
        me = o.data
        me.calc_loop_triangles()
        co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        lv = np.empty(len(me.loops), 'i4'); me.loops.foreach_get('vertex_index', lv)
        no = np.array([n.vector[:] for n in me.corner_normals], 'f4')
        ca = np.empty(len(me.loops) * 4, 'f4'); me.color_attributes['Col'].data.foreach_get('color_srgb', ca); ca = ca.reshape(-1, 4)[:, 0]
        P = co[lv][:, [0, 2, 1]] * (1, 1, -1); N = no[:, [0, 2, 1]] * (1, 1, -1)
        k = float(np.abs(P).max())
        R = np.zeros(len(P), dtype=[('p', '<i2', 4), ('n', 'i1', 3), ('c', 'u1')])
        R['p'][:, :3] = np.round(P / k * 32767); R['n'] = np.round(N * 127); R['c'] = np.round(ca * 255)
        U, inv = np.unique(R, return_inverse=True)
        T = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('loops', T)
        M = np.empty(len(me.loop_triangles), 'i4'); me.loop_triangles.foreach_get('material_index', M)
        T = inv.reshape(-1)[T].reshape(-1, 3); T = T[np.argsort(M, kind='stable')]; M = np.sort(M)
        assert len(U) < 65536, o.name
        slots, at = [], 0
        for i, m in enumerate(me.materials):
            n = int((M == i).sum()) * 3
            s, c = m.name.split('.')[0].split('#')
            if n:
                slots.append([s, c, at, n]); at += n
        lo, hi = P.min(0), P.max(0)
        head.append(dict(n=o.name, k=round(k, 5), box=[round(float(q), 3) for q in (*lo, *hi)], v=[v0, len(U)], i=[i0, at], s=slots))
        VB.append(U.tobytes()); IB.append(T.astype('<u2').tobytes()); v0 += len(U); i0 += at
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    open(path, 'wb').write(struct.pack('<I', len(h)) + h + b''.join(VB) + b''.join(IB))


# показать запеченную яркость вершин в материалах (для снимков)
def vcol(o):
    for m in o.data.materials:
        nt = m.node_tree
        if not nt.nodes.get('vc'):
            a = nt.nodes.new('ShaderNodeVertexColor'); a.name = 'vc'; a.layer_name = 'Col'
            x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1
            b = nt.nodes['Principled BSDF']
            x.inputs[6].default_value = b.inputs['Base Color'].default_value
            nt.links.new(a.outputs[0], x.inputs[7]); nt.links.new(x.outputs[2], b.inputs['Base Color'])


# картинки для выбора в приложении: каждая модель отдельно, прозрачный фон
def thumbs(objs, folder, res=384):
    sc = bpy.context.scene
    keep = list(sc.collection.objects)
    cam = bpy.data.cameras.new('tc'); co = bpy.data.objects.new('tc', cam); sc.collection.objects.link(co); sc.camera = co
    cam.type = 'ORTHO'
    L = bpy.data.lights.new('ts', 'SUN'); L.energy = 3.4; lo = bpy.data.objects.new('ts', L); lo.rotation_euler = (0.8, -0.5, 0); sc.collection.objects.link(lo)
    w = bpy.data.worlds.new('tw'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.68, 0.75, 1); sc.world = w
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = res
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'WEBP'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.quality = 82
    for o in objs:
        vcol(o)
        for q in objs:
            q.hide_render = q is not o
        z = [v.co.z for v in o.data.vertices]; x = [v.co.x for v in o.data.vertices]
        cam.ortho_scale = max(max(z) - min(z), max(x) - min(x), 0.5) * 1.14
        c = Vector(((max(x) + min(x)) / 2, 0, (max(z) + min(z)) / 2))
        co.location = c + Vector((2, -5, 1.4)); co.rotation_euler = (c - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(folder, 'fig-' + o.name + '.webp')
        bpy.ops.render.render(write_still=True)
    for q in (co, lo):
        bpy.data.objects.remove(q)
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'


# лист для просмотра: все модели рядами
def sheet(objs, path, cols=8, step=2.4, res=1800, tilt=50):
    sc = bpy.context.scene
    rows = math.ceil(len(objs) / cols)
    for i, o in enumerate(objs):
        k = 1.75 / max(max(o.dimensions), 0.01)
        o.scale = (k, k, k)
        o.location = ((i % cols) * step, -(i // cols) * step * 1.05, 0)
        vcol(o)
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    cam.type = 'ORTHO'
    W, H = cols * step, rows * step * 1.05
    cam.ortho_scale = max(W, H)
    t = math.radians(tilt)
    c = Vector(((cols - 1) * step / 2, -(rows - 1) * step * 1.05 / 2, 0.5))
    co.location = c + Vector((0, -math.cos(t) * 60, math.sin(t) * 60)); co.rotation_euler = (math.pi / 2 - t, 0, 0)
    cam.clip_end = 300
    L = bpy.data.lights.new('s', 'SUN'); L.energy = 3.4; lo = bpy.data.objects.new('s', L); lo.rotation_euler = (0.7, -0.5, 0); sc.collection.objects.link(lo)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.62, 0.7, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9; sc.world = w
    g = bpy.data.meshes.new('g'); g.from_pydata([(-9, -90, 0), (90, -90, 0), (90, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)]); go = bpy.data.objects.new('g', g); sc.collection.objects.link(go)
    gm = bpy.data.materials.new('gm'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.13, 0.18, 0.2, 1); g.materials.append(gm)
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = res; sc.render.resolution_y = int(res * H / W * math.sin(t) + 120)
    sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

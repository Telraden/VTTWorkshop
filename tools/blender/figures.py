# Базовые фигурки персонажей для 3D-стола: рост человека — около клетки, подставка своя, в приложении.
# Слот cloth красится в цвет фигурки, остальное — свое.
from kit import *


def body(m, h=1.0, bulk=1.0, skin='d3a07c', legs='cloth2', torso='cloth', boots='leather', arms=None, la=None, ra=None,
         head=1.0, robe=False, legcol=None, torcol=None, stance=0.105, nose=True, gloves='leather', armcol=None):
    """человек лицом к −Y; возвращает точки рук. la, ra — кисти (левая и правая рука фигуры: правая — со стороны −X)"""
    b = bulk
    hip, sh, hd = 0.47 * h, 0.77 * h, 0.93 * h
    la = la or (0.25 * b, -0.10, 0.50 * h)
    ra = ra or (-0.25 * b, -0.10, 0.50 * h)
    if robe:
        m.lathe([(0.20 * b, 0.02), (0.205 * b, 0.05), (0.165 * b, 0.25 * h), (0.125 * b, 0.47 * h), (0.13 * b, 0.55 * h)], torso, 18, sy=0.86, col=torcol)
        for x in (-0.07, 0.07):
            m.ball(x, -0.15 * b, 0.035, 0.05, boots, sy=1.5, sz=0.6)
    else:
        for x, y in ((-stance * b, -0.035), (stance * b, 0.035)):
            k = (x * 1.08, y - 0.02, 0.26 * h)
            m.limb((x * 0.72, 0, hip), k, 0.076 * b, 0.058 * b, legs, col=legcol)
            m.limb(k, (x * 1.15, y + 0.01, 0.07), 0.058 * b, 0.045 * b, boots)
            m.lathe([(0.066 * b, 0.19 * h), (0.07 * b, 0.235 * h)], boots, 10, x * 1.1, y)
            m.ball(x * 1.18, y - 0.045, 0.036, 0.055 * b, boots, sy=1.65, sz=0.68)
    # торс
    m.lathe([(0.105 * b, hip - 0.03), (0.125 * b, hip + 0.02), (0.112 * b, 0.56 * h), (0.145 * b, 0.68 * h), (0.15 * b, 0.745 * h), (0.10 * b, 0.80 * h), (0.045 * b, 0.825 * h)],
            torso, 16, sy=0.72, col=torcol)
    m.lathe([(0.131 * b, 0.485 * h), (0.131 * b, 0.525 * h)], 'leather', 16, sy=0.78)
    m.box(-0.022, -0.115 * b, 0.483 * h, 0.022, -0.095 * b, 0.527 * h, 'gold', 0.005)
    m.limb((0, 0, 0.80 * h), (0, -0.01, 0.87 * h), 0.042 * b, slot='skin', col=skin, cap=False)
    for s, q in ((-1, ra), (1, la)):
        S = Vector((s * 0.165 * b, 0, 0.735 * h))
        Q = Vector(q)
        mid = (S + Q) / 2 + Vector((s * 0.045 * b, 0.05, -0.03))
        m.limb(S, mid, 0.052 * b, 0.045 * b, arms or torso, col=armcol or (torcol if not arms else None))
        m.limb(mid, Q, 0.045 * b, 0.036 * b, arms or torso, col=armcol or (torcol if not arms else None))
        m.ball(Q.x, Q.y, Q.z, 0.043 * b, gloves, col=skin if gloves == 'skin' else None)
    r = 0.088 * head
    m.ball(0, -0.01, hd, r, 'skin', sx=0.92, sy=1.0, sz=1.12, sub=3, col=skin)
    m.ball(0, -0.028, hd - r * 0.62, r * 0.62, 'skin', sy=0.95, sz=0.7, col=skin)
    if nose:
        m.limb((0, -0.09 * head, hd + 0.005), (0, -0.108 * head, hd - 0.022), 0.009, 0.014, 'skin', n=6, col=skin)
    for x in (-0.032, 0.032):
        m.ball(x * head, -0.088 * head, hd + 0.014, 0.0095 * head, 'dark', sub=1, ao=False)
        m.limb((x * head - 0.016, -0.092 * head, hd + 0.034), (x * head + 0.016, -0.092 * head, hd + 0.034), 0.006, slot='hair', n=5)
        m.ball(x * 2.62 * head, 0, hd, 0.02 * head, 'skin', sx=0.5, col=skin)
    return dict(la=la, ra=ra, hd=hd, sh=sh, hip=hip, r=r)


def hair(m, B, col='4a3020', long=False, beard=0):
    hd, r = B['hd'], B['r']
    m.ball(0, 0.014, hd + 0.018, r * 1.08, 'hair', sz=1.08, sy=0.98, col=col, rough=0.12)
    if long:
        m.ball(0, 0.055, hd - 0.075, r * 1.0, 'hair', sy=0.6, sz=1.7, col=col, rough=0.15)
    if beard:
        m.lathe([(0.0, hd - 0.075 - beard), (r * 0.45, hd - 0.05 - beard * 0.6), (r * 0.8, hd - 0.055), (r * 0.7, hd - 0.02)], 'hair', 10, 0, -0.05, sy=0.62, col=col)


def ears(m, B, skin, L=0.11):
    for s in (-1, 1):
        m.poly([(s * 0.075, -0.012, B['hd'] - 0.012), (s * 0.075, 0.02, B['hd'] - 0.005), (s * 0.08, 0.0, B['hd'] + 0.035), (s * (0.075 + L * 0.75), 0.045, B['hd'] + L * 0.62)],
               [(0, 1, 3), (1, 2, 3), (2, 0, 3)] if s > 0 else [(1, 0, 3), (2, 1, 3), (0, 2, 3)], 'skin', col=skin)


def sword(m, p, tilt=(0, 0, 1), L=0.5, w=0.028, slot='metal'):
    d = Vector(tilt).normalized()
    q = d.to_track_quat('Z', 'Y').to_euler()
    m.M.append(m.M[-1] @ Matrix.Translation(p) @ q.to_matrix().to_4x4())
    m.cyl(0, 0, -0.075, 0.03, 0.015, 'leather', n=8)
    m.ball(0, 0, -0.09, 0.022, 'gold', sub=1)
    m.box(-0.075, -0.014, 0.03, 0.075, 0.014, 0.055, 'gold', 0.006)
    z = 0.055
    m.poly([(-w, 0, z), (0, -0.01, z), (w, 0, z), (0, 0.01, z), (-w * 0.8, 0, z + L * 0.86), (0, -0.008, z + L * 0.86), (w * 0.8, 0, z + L * 0.86), (0, 0.008, z + L * 0.86), (0, 0, z + L)],
           [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 8), (5, 6, 8), (6, 7, 8), (7, 4, 8)], slot, var=0)
    m.M.pop()


def shield(m, x, y, z, k=1, round_=False, slot='cloth', yaw=0):
    with m.at(x, y, z, yaw, k):
        if round_:
            with m.at(rx=90):
                m.lathe([(0.0, -0.012), (0.17, -0.012), (0.175, 0.01), (0.12, 0.035), (0.0, 0.045)], slot, 20)
                m.lathe([(0.165, -0.016), (0.185, -0.01), (0.185, 0.014), (0.165, 0.02)], 'metal', 20)
                m.ball(0, 0, 0.045, 0.042, 'metal', sz=0.7)
        else:
            P = [(-0.15, 0.2), (0, 0.225), (0.15, 0.2), (0.15, 0.0), (0.09, -0.15), (0, -0.23), (-0.09, -0.15), (-0.15, 0.0)]
            for g, s0, y0, y1 in ((1.0, 'metal', 0.012, -0.014), (0.86, slot, 0.0, -0.028)):
                pts = [(a * g, y0, b * g) for a, b in P] + [(a * g, y1 - 0.03 * (1 - abs(a) / 0.15), b * g) for a, b in P] + [(0, y1 - 0.034, 0)]
                m.poly(pts, [tuple(range(8))[::-1][::-1]] + [((i + 1) % 8, i, i + 8, (i + 1) % 8 + 8) for i in range(8)] + [(i + 8, 16, (i + 1) % 8 + 8) for i in range(8)], s0, var=0.02)


def cloak(m, h=1.0, b=1.0, slot='cloth', z0=0.09, col=None, wide=1.0):
    rows = []
    for i in range(8):
        t = i / 7
        z = (0.80 - t * 0.80) * h + z0 * t
        R = (0.155 + 0.10 * t * wide) * b
        rows.append([(math.sin(a) * R * 1.05, 0.035 + math.cos(a) * R * 0.78 + 0.05 * t + 0.014 * math.sin(a * 7) * t, z) for a in (math.radians(-88 + 176 * j / 14) for j in range(15))])
    m.sheet(rows, slot, 0.014, col=col)
    m.lathe([(0.125 * b, 0.775 * h), (0.13 * b, 0.80 * h), (0.075 * b, 0.835 * h)], slot, 14, sy=0.8, col=col)


def helm(m, B, kind='open', slot='metal'):
    hd, r = B['hd'], B['r'] * 1.17
    m.lathe([(r, hd + 0.0), (r * 1.0, hd + 0.035), (r * 0.8, hd + 0.075), (r * 0.42, hd + 0.105), (0, hd + 0.115)], slot, 16, 0, 0.0, sy=1.06)
    m.lathe([(r * 1.06, hd - 0.002), (r * 1.06, hd + 0.02)], slot, 16, 0, 0.0, sy=1.06)
    if kind == 'open':
        m.box(-0.011, -r * 1.14, hd - 0.045, 0.011, -r * 1.0, hd + 0.03, slot, 0.004)
        for s in (-1, 1):
            m.box(s * r * 1.0 - 0.01, -0.05, hd - 0.085, s * r * 1.0 + 0.01, 0.04, hd + 0.01, slot, 0.004)
    if kind == 'full':
        m.lathe([(r * 0.78, hd - 0.105), (r * 0.98, hd - 0.05), (r * 1.02, hd + 0.005)], slot, 16, 0, -0.004, sy=1.1)
        m.box(-0.062, -r * 1.2, hd + 0.004, 0.062, -r * 1.02, hd + 0.018, 'dark', 0.002)
        m.box(-0.008, -r * 1.22, hd - 0.08, 0.008, -r * 1.02, hd + 0.05, 'gold', 0.003)


def pauldrons(m, h, b, slot='metal', k=1):
    for s in (-1, 1):
        for i in range(2):
            m.ball(s * (0.17 + 0.022 * i) * b, 0, (0.758 - 0.038 * i) * h, 0.075 * b * k, slot, sy=1.05, sz=0.72)


def staff(m, p, h=1.12, slot='wood2'):
    x, y = p
    m.limb((x, y, 0.02), (x * 1.02, y, h), 0.016, 0.018, slot, n=8)


F = {}


def fig(name, seed=1):
    def w(f):
        F[name] = (f, seed)
        return f
    return w


@fig('warrior')
def warrior(m):
    B = body(m, torso='cloth', arms='metal', legs='metal', boots='iron', ra=(-0.27, -0.14, 0.50), la=(0.21, -0.17, 0.50), legcol='6d747b', armcol='7a828a', gloves='iron')
    m.lathe([(0.148, 0.60), (0.155, 0.69), (0.158, 0.745), (0.11, 0.80)], 'metal', 16, sy=0.76)
    m.lathe([(0.17, 0.36), (0.135, 0.50)], 'cloth', 16, sy=0.76)
    pauldrons(m, 1, 1)
    helm(m, B, 'open')
    sword(m, B['ra'], (-0.18, -0.45, 1), 0.46)
    shield(m, 0.23, -0.245, 0.50, 0.95, yaw=12)


@fig('knight', 2)
def knight(m):
    B = body(m, bulk=1.1, torso='metal', arms='metal', legs='metal', boots='metal', gloves='iron', ra=(-0.045, -0.24, 0.60), la=(0.045, -0.245, 0.49), torcol='99a1a8', legcol='868e95', armcol='8d959c')
    m.box(-0.085, -0.142, 0.22, 0.085, -0.108, 0.74, 'cloth', 0.006)
    m.box(-0.085, 0.10, 0.22, 0.085, 0.13, 0.74, 'cloth', 0.006)
    pauldrons(m, 1, 1.1, k=1.15)
    helm(m, B, 'full')
    m.limb((0, 0.03, 1.04), (0, 0.14, 1.02), 0.03, 0.012, 'cloth')
    sword(m, (0, -0.255, 0.60), (0, 0.02, -1), 0.52, 0.036)
    cloak(m, 1, 1.12)


@fig('archer', 3)
def archer(m):
    B = body(m, bulk=0.93, torso='cloth', arms='linen', legs='cloth2', ra=(-0.12, -0.12, 0.70), la=(0.33, -0.15, 0.73), legcol='5a4a34')
    m.lathe([(0.15, 0.37), (0.125, 0.50)], 'cloth', 14, sy=0.78)
    hair(m, B, '6b4423', long=True)
    P = []
    for i in range(13):
        a = math.radians(-78 + 156 * i / 12)
        P.append((0.335 + 0.02, -0.15 - math.cos(a) * 0.15 + 0.11, 0.73 + math.sin(a) * 0.36))
    for a, b in zip(P, P[1:]):
        m.limb(a, b, 0.014, slot='wood2', n=6)
    m.limb(P[0], (-0.10, -0.13, 0.70), 0.004, slot='linen', n=4, cap=False)
    m.limb(P[-1], (-0.10, -0.13, 0.70), 0.004, slot='linen', n=4, cap=False)
    m.limb((-0.10, -0.135, 0.705), (0.46, -0.20, 0.745), 0.006, slot='wood', n=5)
    m.lathe([(0.0, 0), (0.016, 0.0), (0, 0.045)], 'metal', 6) if False else None
    with m.at(0.07, 0.13, 0.52, 0, 1, 0, 24):
        m.cyl(0, 0, 0, 0.30, 0.045, 'leather', r2=0.052)
        for i in range(5):
            m.cyl(0.02 * math.cos(i * 1.3), 0.02 * math.sin(i * 1.3), 0.28, 0.38 + 0.01 * i, 0.007, 'red' if i % 2 else 'linen', n=5)
    m.limb((-0.12, -0.10, 0.52), (0.13, -0.075, 0.76), 0.014, slot='leather', n=6)


@fig('rogue', 4)
def rogue(m):
    B = body(m, h=0.96, bulk=0.93, torso='leather', arms='cloth2', legs='cloth2', ra=(-0.27, -0.20, 0.47), la=(0.27, -0.17, 0.44), torcol='4a3526', legcol='33302f', armcol='3b3634', stance=0.14)
    cloak(m, 0.96, 0.98)
    hd, r = B['hd'], B['r']
    m.lathe([(r * 1.35, hd - 0.105), (r * 1.3, hd - 0.03), (r * 1.22, hd + 0.05), (r * 0.8, hd + 0.105), (0, hd + 0.13)], 'cloth', 16, 0, 0.032, sy=1.0)
    m.ball(0, -0.028, hd + 0.0, r * 1.02, 'dark', sx=0.93, sz=1.0)
    m.ball(0, -0.05, hd - 0.018, r * 0.82, 'skin', col='c9966f', sz=0.92)
    for x in (-0.03, 0.03):
        m.ball(x, -0.122, hd + 0.004, 0.009, 'dark', sub=1, ao=False)
    m.lathe([(r * 0.86, hd - 0.085), (r * 0.9, hd - 0.03)], 'cloth', 12, 0, -0.048, sy=0.92)
    sword(m, B['ra'], (-0.2, -1, 0.35), 0.22, 0.02)
    sword(m, B['la'], (0.35, -1, 0.1), 0.22, 0.02)


@fig('mage', 5)
def mage(m):
    B = body(m, bulk=0.96, robe=True, torso='cloth', arms='cloth', ra=(-0.29, -0.13, 0.58), la=(0.25, -0.24, 0.62), gloves='skin')
    hair(m, B, 'cfcabd', beard=0.17)
    hd = B['hd']
    m.lathe([(0.185, hd + 0.045), (0.19, hd + 0.055), (0.095, hd + 0.075), (0.075, hd + 0.16), (0.045, hd + 0.26), (0.0, hd + 0.36)], 'cloth', 18, 0, 0.012)
    m.lathe([(0.099, hd + 0.07), (0.092, hd + 0.105)], 'gold', 16, 0, 0.012)
    for s in (-1, 1):
        q = B['ra'] if s < 0 else B['la']
        m.limb((q[0] * 0.9, q[1] * 0.75, q[2] + 0.01), (q[0] * 0.97, q[1] * 0.93, q[2]), 0.045, 0.068, 'cloth')
    m.lathe([(0.21, 0.02), (0.213, 0.055)], 'gold', 18, sy=0.86)
    staff(m, (-0.30, -0.14), 1.05)
    for i in range(4):
        a = math.radians(90 * i + 45)
        m.limb((-0.306, -0.14, 1.02), (-0.306 + math.cos(a) * 0.05, -0.14 + math.sin(a) * 0.05, 1.12), 0.012, 0.007, 'wood2', n=5)
    m.ball(-0.306, -0.14, 1.115, 0.045, 'glow', ao=False, var=0)
    m.ball(0.25, -0.26, 0.70, 0.035, 'glow', ao=False, var=0)


@fig('priest', 6)
def priest(m):
    B = body(m, bulk=0.98, robe=True, torso='linen', arms='linen', ra=(-0.27, -0.15, 0.52), la=(0.22, -0.20, 0.57), gloves='skin')
    m.box(-0.065, -0.185, 0.07, 0.065, -0.13, 0.50, 'cloth', 0.006)
    m.box(-0.065, -0.135, 0.50, 0.065, -0.10, 0.78, 'cloth', 0.006)
    m.lathe([(0.155, 0.71), (0.165, 0.76), (0.10, 0.815)], 'cloth', 16, sy=0.8)
    hair(m, B, '7a4a22', long=True)
    m.lathe([(0.102, B['hd'] + 0.042), (0.103, B['hd'] + 0.06)], 'gold', 16, 0, 0.0)
    x, y, z = B['ra']
    m.limb((x, y, z - 0.10), (x - 0.03, y - 0.10, z + 0.30), 0.014, slot='wood2', n=8)
    m.ball(x - 0.033, y - 0.108, z + 0.335, 0.05, 'metal', sub=1)
    for i in range(6):
        a = math.radians(60 * i)
        m.box(*(lambda c, s: (x - 0.033 + c * 0.05 - 0.012, y - 0.108 + s * 0.05 - 0.012, z + 0.30, x - 0.033 + c * 0.05 + 0.012, y - 0.108 + s * 0.05 + 0.012, z + 0.37))(math.cos(a), math.sin(a)), 'metal', 0.004)
    x, y, z = B['la']
    m.box(x - 0.055, y - 0.045, z + 0.02, x + 0.055, y - 0.005, z + 0.17, 'red', 0.006)
    m.box(x - 0.048, y - 0.04, z + 0.027, x + 0.058, y - 0.01, z + 0.163, 'page', 0.0)
    m.box(x - 0.007, y - 0.052, z + 0.05, x + 0.007, y - 0.044, z + 0.14, 'gold', 0)
    m.box(x - 0.03, y - 0.052, z + 0.10, x + 0.03, y - 0.044, z + 0.115, 'gold', 0)


def axe(m, p, d, L=0.62, k=1, two=False):
    q = Vector(d).normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    m.M.append(m.M[-1] @ Matrix.Translation(p) @ q)
    m.limb((0, 0, -L * 0.4), (0, 0, L * 0.6), 0.015, slot='wood2', n=8)
    for s in ((-1, 1) if two else (1,)):
        P = [(0.012, -0.04), (0.10, -0.095), (0.155, -0.05), (0.17, 0.0), (0.155, 0.055), (0.10, 0.10), (0.012, 0.04)]
        n = len(P)
        z = L * 0.5
        pts = [(s * a * k, t, z + b * k) for t in (-0.012, 0.012) for a, b in P]
        fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [((i + 1) % n, i, i + n, (i + 1) % n + n) for i in range(n)]
        if s < 0:
            fs = [f[::-1] for f in fs]
        m.poly(pts, fs, 'metal', var=0.03)
    m.cyl(0, 0, L * 0.5 - 0.045 * k, L * 0.5 + 0.045 * k, 0.026, 'iron', n=8)
    m.M.pop()


@fig('barbarian', 7)
def barbarian(m):
    sk = 'c98f66'
    B = body(m, h=1.05, bulk=1.16, skin=sk, torso='skin', arms='skin', legs='cloth2', gloves='skin', torcol=sk, armcol=sk, ra=(-0.16, -0.23, 0.50), la=(0.13, -0.24, 0.68), stance=0.13)
    m.lathe([(0.20, 0.33), (0.155, 0.53)], 'cloth', 16, sy=0.8, jit=0.05)
    hair(m, B, '9a4a1e', long=True, beard=0.06)
    m.ball(0, 0.05, 0.80, 0.19, 'fur', sx=1.15, sy=0.72, sz=0.38, rough=0.35, freq=7, sub=3)
    m.limb((-0.17, -0.10, 0.72), (0.13, -0.10, 0.54), 0.018, slot='leather', n=6)
    axe(m, (0.0, -0.245, 0.60), (0.75, 0, 0.55), 0.80, 1.05, True)


@fig('dwarf', 8)
def dwarf(m):
    B = body(m, h=0.74, bulk=1.2, head=1.12, torso='metal', arms='cloth', legs='cloth2', ra=(-0.30, -0.16, 0.38), la=(0.25, -0.21, 0.38), torcol='7f878e', stance=0.12)
    B['hd'] = 0.93 * 0.74
    m.lathe([(0.185, 0.27), (0.158, 0.40)], 'cloth', 16, sy=0.8)
    pauldrons(m, 0.74, 1.2)
    helm(m, B, 'open')
    for s in (-1, 1):
        m.limb((s * 0.10, 0, B['hd'] + 0.045), (s * 0.17, -0.01, B['hd'] + 0.08), 0.022, 0.017, 'bone', n=8)
        m.limb((s * 0.17, -0.01, B['hd'] + 0.08), (s * 0.185, -0.01, B['hd'] + 0.15), 0.017, 0.004, 'bone', n=8)
    hd = B['hd']
    m.lathe([(0.02, hd - 0.33), (0.075, hd - 0.23), (0.098, hd - 0.12), (0.085, hd - 0.05), (0.05, hd - 0.03)], 'hair', 12, 0, -0.095, sy=0.6, col='b0622a')
    m.lathe([(0.04, hd - 0.29), (0.042, hd - 0.262)], 'gold', 10, 0, -0.10, sy=0.8)
    for s in (-1, 1):
        m.limb((s * 0.012, -0.12, hd - 0.035), (s * 0.075, -0.125, hd - 0.085), 0.018, 0.008, 'hair', col='b0622a', n=6)
    axe(m, B['ra'], (-0.1, -0.35, 1), 0.52, 0.95)
    shield(m, 0.27, -0.27, 0.38, 0.92, True, yaw=10)


@fig('orc', 9)
def orc(m):
    sk = '6f8a45'
    B = body(m, h=1.1, bulk=1.28, head=1.08, skin=sk, torso='skin', arms='skin', legs='cloth2', torcol=sk, armcol=sk, gloves='skin', ra=(-0.36, -0.18, 0.55), la=(0.36, -0.14, 0.47), stance=0.13)
    m.lathe([(0.215, 0.34), (0.17, 0.55)], 'cloth', 16, sy=0.8, jit=0.06)
    hd = B['hd']
    for s in (-1, 1):
        m.limb((s * 0.035, -0.085, hd - 0.068), (s * 0.042, -0.112, hd - 0.02), 0.012, 0.003, 'bone', n=6)
        m.lathe([(0.052, 0.0), (0.055, 0.07)], 'iron', 10) if False else None
        m.ball(s * 0.225, 0, 0.85, 0.10, 'iron', sz=0.7)
        for i in range(3):
            a = math.radians(-35 + 35 * i)
            m.limb((s * (0.25 + 0.03 * math.cos(a)), math.sin(a) * 0.07, 0.89), (s * (0.30 + 0.05 * math.cos(a)), math.sin(a) * 0.13, 0.965), 0.018, 0.002, 'bone', n=6)
    ears(m, B, sk, 0.075)
    m.ball(0, 0.02, hd + 0.075, 0.04, 'hair', col='1f1a18')
    m.limb((0, 0.04, hd + 0.09), (0, 0.13, hd - 0.05), 0.032, 0.012, 'hair', col='1f1a18')
    m.limb((0.17, -0.11, 0.76), (-0.15, -0.12, 0.56), 0.02, slot='leather', n=6)
    axe(m, B['ra'], (-0.25, -0.35, 1), 0.70, 1.2)


@fig('elf', 10)
def elf(m):
    sk = 'e2b593'
    B = body(m, h=1.04, bulk=0.9, skin=sk, torso='cloth', arms='linen', legs='linen', boots='leather', ra=(-0.27, -0.17, 0.56), la=(0.23, -0.08, 0.50), legcol='b9ab8c')
    m.lathe([(0.165, 0.34), (0.12, 0.52)], 'cloth', 16, sy=0.78)
    m.lathe([(0.14, 0.64), (0.15, 0.76), (0.10, 0.83)], 'gold', 16, sy=0.75)
    hair(m, B, 'd9b65c', long=True)
    ears(m, B, sk, 0.12)
    m.lathe([(0.095, B['hd'] + 0.045), (0.096, B['hd'] + 0.058)], 'gold', 16)
    x, y, z = B['ra']
    m.limb((x, y, 0.02), (x, y, 1.12), 0.014, slot='wood', n=8)
    m.poly([(x - 0.032, y, 1.17), (x, y - 0.012, 1.13), (x + 0.032, y, 1.17), (x, y + 0.012, 1.13), (x, y, 1.33)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)], 'metal', var=0)
    m.lathe([(0.02, 1.09), (0.024, 1.13)], 'gold', 8, x, y)
    cloak(m, 1.04, 0.92, 'leaf2', col='3b5f3a')


@fig('skeleton', 11)
def skeleton(m):
    bn = dict(slot='bone', n=7)
    hip, h = 0.47, 1.0
    for s, y in ((-1, -0.05), (1, 0.05)):
        k = (s * 0.10, y - 0.03, 0.25)
        m.limb((s * 0.06, 0, hip), k, 0.024, 0.02, **bn)
        m.ball(*k, 0.03, 'bone', sub=1)
        m.limb(k, (s * 0.11, y, 0.05), 0.019, 0.017, **bn)
        m.ball(s * 0.115, y - 0.05, 0.028, 0.034, 'bone', sy=1.9, sz=0.6, sub=1)
    m.lathe([(0.03, hip - 0.04), (0.095, hip), (0.10, hip + 0.045), (0.05, hip + 0.03)], 'bone', 12, sy=0.62)
    for i in range(7):
        m.ball(0, 0.03, hip + 0.05 + i * 0.043, 0.026, 'bone', sub=1, sz=0.75)
    for i in range(5):
        z, R = 0.60 + i * 0.036, 0.095 + 0.022 * math.sin(math.pi * (i + 1.2) / 6)
        P = [(math.sin(a) * R * 1.12, -math.cos(a) * R * 0.75, z - 0.012 * math.cos(a)) for a in (math.radians(22 + 316 * j / 14) for j in range(15))]
        for a, b in zip(P, P[1:]):
            m.limb(a, b, 0.011, slot='bone', n=5, cap=False)
    m.box(-0.014, -0.09, 0.60, 0.014, -0.075, 0.76, 'bone', 0.004)
    m.limb((-0.155, 0, 0.775), (0.155, 0, 0.775), 0.017, **bn)
    for s, q in ((-1, (-0.25, -0.17, 0.52)), (1, (0.22, -0.18, 0.50))):
        e = (s * 0.215, 0.03, 0.61)
        m.limb((s * 0.16, 0, 0.77), e, 0.02, 0.016, **bn)
        m.limb(e, q, 0.016, 0.014, **bn)
        m.ball(*q, 0.03, 'bone', sub=1)
    m.ball(0, -0.005, 0.95, 0.086, 'bone', sx=0.95, sy=1.05, sz=1.0, sub=3)
    m.box(-0.045, -0.09, 0.855, 0.045, -0.01, 0.90, 'bone', 0.012)
    for x in (-0.034, 0.034):
        m.ball(x, -0.078, 0.95, 0.023, 'dark', ao=False, sub=1)
        m.ball(x, -0.095, 0.95, 0.009, 'glow', ao=False, sub=1)
    m.ball(0, -0.09, 0.915, 0.012, 'dark', ao=False, sub=1)
    for i in range(5):
        m.box(-0.036 + i * 0.016, -0.097, 0.872, -0.026 + i * 0.016, -0.088, 0.895, 'linen', 0)
    m.lathe([(0.14, 0.33), (0.105, 0.49)], 'cloth', 14, sy=0.75, jit=0.12)
    sword(m, (-0.25, -0.17, 0.52), (-0.2, -0.4, 1), 0.42, 0.024, 'iron')
    shield(m, 0.24, -0.235, 0.50, 0.85, True, 'wood2', yaw=8)


@fig('wolf', 12)
def wolf(m):
    f = dict(slot='fur')
    m.limb((0, 0.20, 0.42), (0, -0.14, 0.45), 0.115, 0.14, 'fur', 14)
    m.ball(0, -0.15, 0.48, 0.155, 'fur', sy=1.0, rough=0.22, freq=8, sub=3)
    m.limb((0, -0.20, 0.52), (0, -0.33, 0.63), 0.10, 0.08, 'fur', 12)
    m.ball(0, -0.37, 0.65, 0.088, 'fur', sy=1.1)
    m.limb((0, -0.42, 0.635), (0, -0.535, 0.605), 0.052, 0.034, 'fur', 10, col='8a8077')
    m.ball(0, -0.565, 0.612, 0.02, 'dark', sub=1)
    for s in (-1, 1):
        m.poly([(s * 0.03, -0.35, 0.72), (s * 0.085, -0.34, 0.69), (s * 0.05, -0.30, 0.70), (s * 0.068, -0.335, 0.82)], [(0, 1, 3), (1, 2, 3), (2, 0, 3)] if s > 0 else [(1, 0, 3), (2, 1, 3), (0, 2, 3)], 'fur', col='564c45')
        m.ball(s * 0.05, -0.435, 0.672, 0.012, 'gold', sub=1, ao=False)
        for y, k in ((-0.16, 1), (0.21, -1)):
            m.limb((s * 0.085, y, 0.42), (s * 0.10, y + 0.02 * k, 0.24), 0.07 if k < 0 else 0.055, 0.038, 'fur')
            m.limb((s * 0.10, y + 0.02 * k, 0.24), (s * 0.10, y - 0.015, 0.05), 0.036, 0.026, 'fur')
            m.ball(s * 0.10, y - 0.04, 0.032, 0.04, 'fur', sy=1.5, sz=0.7)
    m.limb((0, 0.28, 0.44), (0, 0.42, 0.34), 0.045, 0.065, 'fur')
    m.limb((0, 0.42, 0.34), (0, 0.52, 0.20), 0.062, 0.012, 'fur')


def make(coll):
    o = []
    for n, (f, seed) in F.items():
        m = Model(n, seed)
        f(m)
        o.append(m.build(coll))
    return o

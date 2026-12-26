# «Знаки карты»: горы, поселения и отметки для карт мира и региона. Имя модели — id значка (app/assets/mapmaker/sprites.json).
# Место значка — квадрат 1 × 1. Деревья, камни и мебель берутся из наборов nature и furniture (app/map-3d-kinds.js).
from kit import *

SETS = []
SNOW, ROCK, ROCK2, GRASS, WALL, TILE, SLATE, STRAW = 'eef3f6', '7d7f82', '5f6266', '6d8f3a', 'b9b4a6', 'a5452f', '4d6078', 'c59a42'


def reg(name, **o):
    def w(f):
        SETS.append((name, f, None, o))
        return f
    return w


# гора: кольца с неровным краем; цвет — по высоте (bands: [(до какой доли высоты, цвет)…])
def peak(m, x, y, R, H, bands, n=22, sharp=1.25, jit=0.16, top=0.0, sq=1):
    if kit_lite():
        n = 11
    K = 8
    ph = [m.r.uniform(-1, 1) for _ in range(n)]
    ridge = [1 + jit * (1 if i % 3 == 0 else -0.5) + jit * 0.5 * ph[i] for i in range(n)]
    P = []
    for k in range(K + 1):
        f = k / K
        r = R * (1 - f * (1 - top)) ** sharp if top == 0 else R * (1 - f * (1 - top))
        P.append([(x + math.cos(2 * math.pi * i / n) * r * (1 + (ridge[i] - 1) * (1 - f * 0.5) + m.r.uniform(-0.05, 0.05)),
                   y + math.sin(2 * math.pi * i / n) * r * sq * (1 + (ridge[i] - 1) * (1 - f * 0.5)),
                   max(-0.01, H * f + (m.r.uniform(-0.025, 0.025) if 0 < k < K else 0))) for i in range(n)])
    lo = 0
    for hi, col in bands:
        a, b = round(lo * K), round(hi * K)
        pts, F = [], []
        for k in range(a, b + 1):
            pts += P[k]
        for k in range(b - a):
            for i in range(n):
                j = (i + 1) % n
                F.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
        if b == K:
            F.append(tuple((b - a) * n + i for i in range(n)))
        m.poly(pts, F, 'stone', col=col, var=0.03)
        lo = hi


def kit_lite():
    import kit
    return kit.LITE


STONY = [(0.25, GRASS), (1, ROCK)]
SNOWY = [(0.2, '6f7a58'), (0.62, ROCK), (1, SNOW)]


@reg('mountain', seed=1)
def _(m):
    peak(m, 0.02, 0, 0.46, 0.72, [(0.2, GRASS), (0.8, ROCK), (1, SNOW)])
    peak(m, -0.24, -0.12, 0.24, 0.36, STONY)


@reg('peak', seed=2)
def _(m): peak(m, 0, 0, 0.42, 1.0, SNOWY, sharp=1.5)


@reg('snowpeak', seed=3)
def _(m):
    peak(m, 0.04, 0.03, 0.44, 0.9, [(0.12, ROCK2), (0.4, ROCK), (1, SNOW)], sharp=1.35)
    peak(m, -0.24, -0.14, 0.24, 0.48, [(0.3, ROCK), (1, SNOW)])


@reg('range', seed=4)
def _(m):
    for x, y, R, H in ((-0.3, 0.04, 0.24, 0.42), (-0.06, -0.02, 0.28, 0.62), (0.2, 0.05, 0.27, 0.52), (0.37, -0.03, 0.18, 0.32)):
        peak(m, x, y, R, H, [(0.2, GRASS), (0.72, ROCK), (1, SNOW)], n=16)


@reg('hill', seed=5)
def _(m):
    m.ball(0.05, 0, 0, 0.4, 'leaf', sx=1.1, sz=0.55, sub=3, rough=0.12, freq=2, col=GRASS)
    m.ball(-0.26, -0.08, 0, 0.24, 'leaf', sz=0.55, sub=3, rough=0.12, freq=2, col='7c9c44')


def volcano(m, smoke):
    peak(m, 0, 0, 0.46, 0.62, [(0.2, '5c5a44'), (0.75, ROCK2), (1, '4a4543')], top=0.3)
    m.cyl(0, 0, 0.6, 0.635, 0.105, 'fire', n=14)
    for a in (20, 150, 265):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        m.limb((c * 0.12, s * 0.12, 0.62), (c * 0.33, s * 0.33, 0.27), 0.022, 0.012, 'fire', 6)
    if smoke:
        for x, y, z, r in ((0, 0, 0.74, 0.09), (0.05, 0.02, 0.87, 0.12), (0.12, 0.0, 1.02, 0.15)):
            m.ball(x, y, z, r, 'linen', rough=0.25, col='8b8d92', ao=False)


@reg('volcano', seed=6)
def _(m): volcano(m, False)


@reg('volcano2', seed=6)
def _(m): volcano(m, True)


@reg('caldera', seed=7)
def _(m):
    peak(m, 0, 0, 0.48, 0.3, [(0.25, GRASS), (1, ROCK2)], top=0.68)
    m.cyl(0, 0, 0.29, 0.31, 0.27, 'water', n=20, col='3f8fae')


@reg('mesa', seed=8)
def _(m):
    peak(m, 0.03, 0, 0.44, 0.42, [(0.25, 'b98a5a'), (0.55, 'a5673f'), (0.8, 'c08150'), (1, 'a5673f')], top=0.78, jit=0.1)
    peak(m, -0.33, -0.2, 0.13, 0.24, [(1, 'b07548')], top=0.7, n=12)


@reg('crag', seed=9)
def _(m):
    for x, y, R, H in ((-0.12, 0.02, 0.2, 0.8), (0.12, 0.06, 0.2, 0.6), (0.02, -0.16, 0.18, 0.42), (0.28, -0.08, 0.13, 0.3)):
        peak(m, x, y, R, H, [(0.5, ROCK2), (1, ROCK)], n=10, sharp=0.7, top=0.12)


@reg('cave', seed=10)
def _(m):
    peak(m, 0, 0.08, 0.42, 0.52, STONY, sharp=0.9, top=0.15)
    m.ball(0, -0.25, 0.09, 0.13, 'dark', sy=0.75, sz=1.2, col='121416', ao=False)
    for a in range(0, 181, 30):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        m.ball(c * 0.15, -0.33, 0.08 + s * 0.17, 0.05, 'stone', rough=0.3, col=ROCK)


# ---------- поселения ----------
def house(m, x, y, w, d, h, rz=0, roof=TILE, wall=WALL, slot='plaster'):
    with m.at(x, y, 0, rz):
        m.box(-w / 2, -d / 2, 0, w / 2, d / 2, h, slot, bev=0.004, col=wall)
        o, r = 0.014, d * 0.62
        P = [(-w / 2 - o, -d / 2 - o, h), (w / 2 + o, -d / 2 - o, h), (w / 2 + o, d / 2 + o, h), (-w / 2 - o, d / 2 + o, h), (-w / 2 - o, 0, h + r), (w / 2 + o, 0, h + r)]
        m.poly(P, [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4), (3, 2, 1, 0)], 'cloth2', col=roof)
        m.box(-0.012, -d / 2 - 0.004, 0, 0.012, -d / 2 + 0.004, h * 0.62, 'dark', bev=0, col='3a2a1c')


def tower(m, x, y, r, h, roof=SLATE, wall=WALL, n=12):
    m.lathe([(r * 1.08, 0), (r, h * 0.12), (r, h), (r * 1.2, h + 0.015), (r * 1.2, h + 0.05)], 'stone', n, x, y, col=wall)
    if roof:
        m.lathe([(r * 1.32, h + 0.05), (0, h + 0.05 + r * 2.6)], 'cloth2', n, x, y, col=roof)
    else:
        for i in range(6):
            a = math.pi * i / 3
            m.box(x + math.cos(a) * r - 0.012, y + math.sin(a) * r - 0.012, h + 0.05, x + math.cos(a) * r + 0.012, y + math.sin(a) * r + 0.012, h + 0.08, 'stone', bev=0, col=wall)


def wall(m, a, b, h=0.12, t=0.03, col=WALL):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    with m.at(a[0], a[1], 0, math.degrees(math.atan2(dy, dx))):
        m.box(0, -t / 2, 0, L, t / 2, h, 'stone', bev=0, col=col)
        for i in range(max(2, round(L / 0.06))):
            x = (i + 0.25) * L / max(2, round(L / 0.06))
            m.box(x, -t / 2, h, x + 0.025, t / 2, h + 0.022, 'stone', bev=0, col=col)


def ring(m, R, k, h, r, roofs=SLATE, gate=True):
    P = [(math.cos(math.radians(-90 + 180 / k + 360 / k * i)) * R, math.sin(math.radians(-90 + 180 / k + 360 / k * i)) * R) for i in range(k)]
    for i in range(k):
        wall(m, P[i], P[(i + 1) % k], h)
        tower(m, *P[i], r, h * 1.45, roofs)
    if gate:
        y = -R * math.cos(math.pi / k)
        m.box(-0.06, y - 0.035, 0, 0.06, y + 0.035, h * 1.35, 'stone', col=WALL)
        m.box(-0.03, y - 0.04, 0, 0.03, y - 0.03, h * 0.85, 'wood2', bev=0)


# дома внутри круга: не ближе d друг к другу
def fill(m, R, n, k, roofs, keep=0.0):
    P = []
    for _ in range(400):
        a, r = m.r.uniform(0, 6.283), R * math.sqrt(m.r.random())
        x, y = math.cos(a) * r, math.sin(a) * r
        if r < keep or any(math.hypot(x - q[0], y - q[1]) < k * 1.55 for q in P):
            continue
        P.append((x, y))
        house(m, x, y, k * m.r.uniform(0.95, 1.3), k * 0.75, k * m.r.uniform(0.6, 0.95), m.r.choice((0, 90, 20, -25, 70)), m.r.choice(roofs))
        if len(P) == n:
            break


@reg('village', seed=21)
def _(m):
    fill(m, 0.34, 6, 0.17, (STRAW, STRAW, 'a9793a'))
    for x, y in ((-0.4, 0.2), (0.4, -0.22), (0.36, 0.3)):
        m.ball(x, y, 0.13, 0.08, 'leaf', rough=0.3)
        m.cyl(x, y, 0, 0.08, 0.014, 'bark')


@reg('town', seed=22)
def _(m):
    fill(m, 0.38, 11, 0.14, (TILE, 'b0603c', STRAW), keep=0.17)
    house(m, 0, 0.02, 0.15, 0.13, 0.15)
    tower(m, 0, -0.08, 0.042, 0.28)


@reg('city', seed=23)
def _(m):
    ring(m, 0.45, 8, 0.13, 0.045)
    fill(m, 0.35, 15, 0.11, (TILE, TILE, 'b0603c', SLATE), keep=0.13)
    house(m, 0, 0.02, 0.17, 0.12, 0.17, roof=SLATE)
    tower(m, 0.07, -0.06, 0.035, 0.34)


@reg('capital', seed=24)
def _(m):
    ring(m, 0.47, 10, 0.12, 0.042)
    fill(m, 0.38, 18, 0.095, (TILE, TILE, 'b0603c'), keep=0.26)
    m.cyl(0, 0.02, 0, 0.09, 0.23, 'stone', 0.2, n=16, col=ROCK)
    with m.at(0, 0.02, 0.09, 0, 0.42):
        keep(m, '35679a')
    m.cyl(0, 0.05, 0.5, 0.62, 0.005, 'metal')
    m.box(0, 0.047, 0.565, 0.09, 0.053, 0.615, 'red', bev=0)


def keep(m, roof):
    ring(m, 0.44, 4, 0.24, 0.085, roof)
    m.box(-0.17, -0.1, 0, 0.17, 0.22, 0.42, 'stone', col=WALL)
    for x in (-0.17, 0.17):
        for y in (-0.1, 0.22):
            tower(m, x, y, 0.055, 0.5, roof)
    tower(m, 0, 0.08, 0.09, 0.66, roof)


@reg('castle', seed=25)
def _(m): keep(m, SLATE)


@reg('tower', seed=26)
def _(m):
    m.cyl(0, 0, 0, 0.05, 0.27, 'stone', 0.22, n=16, col=ROCK)
    tower(m, 0, 0, 0.15, 0.68, SLATE, n=16)
    m.box(-0.045, -0.175, 0.04, 0.045, -0.13, 0.2, 'wood2')
    for z, a in ((0.34, -90), (0.5, -40), (0.5, -140), (0.4, 60)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        m.ball(c * 0.15, s * 0.15, z, 0.022, 'fire', sz=1.6, sub=1, col='ffd27a')


@reg('gate', seed=27)
def _(m):
    for x in (-0.24, 0.24):
        tower(m, x, 0, 0.11, 0.42, None)
    m.box(-0.16, -0.06, 0.26, 0.16, 0.06, 0.42, 'stone', col=WALL)
    m.box(-0.14, 0.0, 0, 0.14, 0.03, 0.27, 'wood2')
    for x in (-0.09, 0, 0.09):
        m.box(x - 0.008, -0.05, 0.02, x + 0.008, -0.035, 0.28, 'iron', bev=0)
    for x in (-0.47, 0.35):
        m.box(x, -0.035, 0, x + 0.12, 0.035, 0.26, 'stone', bev=0, col=WALL)


@reg('ruins', seed=28)
def _(m):
    m.cyl(0, 0, 0, 0.025, 0.42, 'stone', 0.4, n=14, col='8d8b7c')
    for i in range(7):
        a = 2 * math.pi * i / 7 + 0.3
        x, y, h = math.cos(a) * 0.32, math.sin(a) * 0.32, (0.44, 0.2, 0.36, 0.12, 0.46, 0.28, 0.4)[i]
        m.cyl(x, y, 0.02, h, 0.045, 'stone', 0.04, n=9, col='a5a294')
        if h > 0.35:
            m.box(x - 0.06, y - 0.06, h, x + 0.06, y + 0.06, h + 0.04, 'stone', col='a5a294')
    m.limb((-0.12, -0.1, 0.06), (0.17, 0.02, 0.06), 0.042, 0.04, 'stone', 9, col='a5a294')
    for _ in range(9):
        m.ball(m.r.uniform(-0.3, 0.3), m.r.uniform(-0.3, 0.3), 0.035, m.r.uniform(0.025, 0.05), 'stone', rough=0.4, sub=1, col='8d8b7c')
    m.ball(0.3, -0.2, 0.05, 0.08, 'leaf', rough=0.3, sz=0.6)


@reg('temple', seed=29)
def _(m):
    for i in range(3):
        m.box(-0.42 + i * 0.03, -0.32 + i * 0.03, i * 0.03, 0.42 - i * 0.03, 0.32 - i * 0.03, (i + 1) * 0.03, 'stone', bev=0.004, col='cfcabb')
    for i in range(6):
        for y in (-0.22, 0.22):
            m.cyl(-0.32 + i * 0.128, y, 0.09, 0.4, 0.028, 'stone', 0.024, n=9, col='ddd8c9')
    m.box(-0.24, -0.13, 0.09, 0.24, 0.13, 0.4, 'stone', col='c3beae')
    m.box(-0.37, -0.27, 0.4, 0.37, 0.27, 0.445, 'stone', col='cfcabb')
    m.poly([(-0.38, -0.28, 0.445), (0.38, -0.28, 0.445), (0.38, 0.28, 0.445), (-0.38, 0.28, 0.445), (-0.38, 0, 0.6), (0.38, 0, 0.6)],
           [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4), (3, 2, 1, 0)], 'gold', col='b98f3e')


def hull(m, L, B, H, col='6b452a'):
    rows = []
    for i in range(9):
        t = i / 8 * 2 - 1
        w = B * (1 - abs(t) ** 2.6 * (0.98 if t > 0 else 0.55))
        up = H * (1 + 0.35 * t * t)
        rows.append([(t * L, -w, up), (t * L * 0.94, -w * 0.72, H * 0.35), (t * L * 0.86, 0, 0), (t * L * 0.94, w * 0.72, H * 0.35), (t * L, w, up)])
    m.sheet(rows, 'wood', 0.012, col=col)
    m.poly([(t * L * 0.93, k * B * 0.8 * (1 - abs(t) ** 2.6 * (0.98 if t > 0 else 0.55)), H * 0.72) for k in (-1, 1) for t in [i / 8 * 2 - 1 for i in range(9)]],
           [(i, i + 1, i + 10, i + 9) for i in range(8)], 'plank')


def sail(m, x, w, z0, z1, belly=0.07, col='e4dcc4'):
    m.sheet([[(x + belly * math.sin(math.pi * j / 5) * 1.0, w * (i / 4 * 2 - 1) * (1 - 0.15 * j / 5), z0 + (z1 - z0) * j / 5) for i in range(5)] for j in range(6)], 'linen', 0.006, col=col)


@reg('boat', seed=30)
def _(m):
    hull(m, 0.4, 0.14, 0.13)
    for x in (-0.14, 0.1):
        m.box(x - 0.03, -0.11, 0.1, x + 0.03, 0.11, 0.115, 'plank', bev=0)
    for s in (-1, 1):
        m.limb((0, s * 0.1, 0.14), (-0.14, s * 0.34, 0.03), 0.01, 0.01, 'wood2', 5)


def ship(m):
    hull(m, 0.44, 0.13, 0.17)
    m.box(-0.42, -0.1, 0.17, -0.24, 0.1, 0.25, 'wood', col='6b452a')
    m.limb((0.4, 0, 0.2), (0.6, 0, 0.28), 0.012, 0.006, 'wood2', 6)
    for x, h, w in ((0.2, 0.62, 0.15), (-0.02, 0.76, 0.18), (-0.26, 0.56, 0.12)):
        m.cyl(x, 0, 0.1, h + 0.06, 0.011, 'wood2', 0.007, n=6)
        sail(m, x + 0.012, w, 0.26, 0.26 + (h - 0.26) * 0.55)
        sail(m, x + 0.012, w * 0.75, 0.28 + (h - 0.26) * 0.57, h, 0.045)
    m.box(-0.02, -0.003, 0.8, 0.07, 0.003, 0.84, 'red', bev=0)


@reg('ship', seed=31)
def _(m): ship(m)


@reg('port', seed=32)
def _(m):
    m.box(-0.46, 0.0, 0, 0.46, 0.44, 0.03, 'stone', col='8d8b7c')
    for x, w in ((-0.3, 0.2), (-0.03, 0.18), (0.27, 0.22)):
        house(m, x, 0.24, w, 0.15, 0.13, 0, m.r.choice((TILE, SLATE)))
    for x in (-0.26, 0.22):
        m.box(x - 0.045, -0.42, 0.035, x + 0.045, 0.02, 0.05, 'plank', bev=0)
        for y in (-0.4, -0.22, -0.04):
            for s in (-0.05, 0.05):
                m.cyl(x + s, y, 0, 0.07, 0.011, 'wood2', n=6)
    with m.at(-0.02, -0.22, 0, 90, 0.52):
        ship(m)
    tower(m, 0.42, 0.36, 0.04, 0.34, 'b0402f', 'e6e1d3')


@reg('bridge', seed=33)
def _(m):
    N = 10
    z = lambda x: 0.2 * (1 - (x / 0.48) ** 2) + 0.03
    X = [-0.48 + 0.96 * i / N for i in range(N + 1)]
    m.sheet([[(x, -0.11, z(x)), (x, 0.11, z(x))] for x in X], 'stone', 0.03, col='9a968a')
    for s in (-0.115, 0.115):
        m.sheet([[(x, s, z(x) - 0.03), (x, s, z(x) + 0.05)] for x in X], 'stone', 0.022, col=WALL)
    for x in (-0.24, 0, 0.24):
        m.box(x - 0.035, -0.1, 0, x + 0.035, 0.1, z(x) - 0.02, 'stone', col='8d8b7c')


# ---------- отметки ----------
@reg('flag', seed=41)
def _(m):
    m.cyl(0, 0, 0, 0.03, 0.08, 'stone', 0.05, n=10)
    m.cyl(0, 0, 0, 0.92, 0.016, 'wood2', 0.012, n=8)
    m.ball(0, 0, 0.93, 0.026, 'gold')
    m.sheet([[(0.01 + 0.44 * i / 6, 0.035 * math.sin(i * 1.1), 0.88 - 0.05 * i / 6 * k - (0.3 * k)) for k in (0, 1)] for i in range(7)], 'red', 0.006)


@reg('obelisk', seed=42)
def _(m):
    m.box(-0.2, -0.2, 0, 0.2, 0.2, 0.06, 'stone')
    m.box(-0.14, -0.14, 0.06, 0.14, 0.14, 0.12, 'stone')
    m.box(-0.1, -0.1, 0.12, 0.1, 0.1, 0.82, 'stone2', taper=0.68)
    m.lathe([(0.096, 0.82), (0, 0.94)], 'gold', 4)
    for z in (0.3, 0.45, 0.6):
        m.box(-0.03, -0.098, z, 0.03, -0.085, z + 0.05, 'glow', bev=0)


@reg('portal', seed=43)
def _(m):
    m.cyl(0, 0, 0, 0.05, 0.36, 'stone', 0.33, n=16)
    for i in range(13):
        a = math.radians(-30 + 240 * i / 12)
        with m.at(math.cos(a) * 0.3, 0, 0.4 + math.sin(a) * 0.32, 0, 1, 0, -math.degrees(a)):
            m.box(-0.05, -0.06, -0.075, 0.05, 0.06, 0.075, 'stone2')
    with m.at(0, 0, 0.4, 0, 1, 90):
        m.cyl(0, 0, -0.01, 0.01, 0.26, 'glow', n=20)


@reg('signpost', seed=44)
def _(m):
    m.cyl(0, 0, 0, 0.72, 0.028, 'wood2', 0.022, n=8)
    for z, r, s in ((0.6, 12, 1), (0.47, -18, -1), (0.35, 30, 1)):
        with m.at(0, -0.025, z, r):
            m.poly([(s * -0.06, -0.012, -0.045), (s * 0.27, -0.012, -0.045), (s * 0.34, -0.012, 0), (s * 0.27, -0.012, 0.045), (s * -0.06, -0.012, 0.045),
                    (s * -0.06, 0.012, -0.045), (s * 0.27, 0.012, -0.045), (s * 0.34, 0.012, 0), (s * 0.27, 0.012, 0.045), (s * -0.06, 0.012, 0.045)],
                   [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4), (4, 9, 5, 0)], 'plank')
    m.ball(0.05, 0.03, 0.02, 0.06, 'stone', rough=0.3)


@reg('crystal', seed=45)
def _(m):
    for x, y, h, r, a, b in ((0, 0, 0.75, 0.09, 4, -5), (0.15, 0.03, 0.5, 0.07, 0, 20), (-0.15, 0, 0.55, 0.075, 5, -18), (0.05, -0.14, 0.38, 0.06, 20, 6), (-0.08, 0.13, 0.42, 0.06, -18, -8)):
        with m.at(x, y, -0.02, 0, 1, a, b):
            m.lathe([(r * 0.8, 0), (r, h * 0.75), (0, h)], 'glass', 6, col='69b7d8')
    for _ in range(7):
        m.ball(m.r.uniform(-0.26, 0.26), m.r.uniform(-0.2, 0.2), 0.02, m.r.uniform(0.04, 0.07), 'stone', rough=0.4, sub=1)


# переходы стола (app/table-links.js): место 1 × 1 — клетка
@reg('stairs', seed=51)
def _(m):
    n = 6
    for i in range(n):
        y = -0.42 + 0.84 * i / n
        m.box(-0.3, y, 0, 0.3, 0.42, 0.13 * (i + 1), 'stone' if i % 2 else 'stone2')
    for s in (-1, 1):
        m.box(s * 0.36 - 0.06, 0.3, 0, s * 0.36 + 0.06, 0.44, 0.98, 'stone2')
        m.box(s * 0.36 - 0.06, -0.44, 0, s * 0.36 + 0.06, -0.32, 0.34, 'stone2')


@reg('hatch', seed=52)
def _(m):
    m.box(-0.42, -0.42, 0, 0.42, -0.32, 0.08, 'wood2')
    m.box(-0.42, 0.32, 0, 0.42, 0.42, 0.08, 'wood2')
    m.box(-0.42, -0.32, 0, -0.32, 0.32, 0.08, 'wood2')
    m.box(0.32, -0.32, 0, 0.42, 0.32, 0.08, 'wood2')
    m.box(-0.32, -0.32, 0, 0.32, 0.32, 0.012, 'stone2', col='0b0d10', bev=0)
    for y in (-0.16, 0.04, 0.24):
        m.box(-0.12, y, 0.02, 0.12, y + 0.04, 0.05, 'wood2')
    for s in (-1, 1):
        m.box(s * 0.13 - 0.02, -0.3, 0.02, s * 0.13 + 0.02, 0.32, 0.05, 'wood2')
    with m.at(0, 0.36, 0.08, 0, 1, -72):
        for i in range(4):
            m.box(-0.33 + i * 0.165, -0.68, 0, -0.33 + i * 0.165 + 0.155, 0, 0.045, 'plank')
        for y in (-0.56, -0.16):
            m.box(-0.33, y - 0.03, 0.045, 0.33, y + 0.03, 0.065, 'stone2')


@reg('pass', seed=53)
def _(m):
    for s in (-1, 1):
        for i in range(4):
            m.box(s * 0.38 - 0.08, -0.1, i * 0.2, s * 0.38 + 0.08, 0.1, i * 0.2 + 0.19, 'stone' if i % 2 else 'stone2')
    for i in range(7):
        a = math.radians(180 * (i + 0.5) / 7)
        with m.at(math.cos(a) * 0.38, 0, 0.8 + math.sin(a) * 0.38, 0, 1, 0, -math.degrees(a)):
            m.box(-0.085, -0.1, -0.08, 0.085, 0.1, 0.08, 'stone2' if i % 2 else 'stone')
    m.box(-0.46, -0.14, 0, 0.46, 0.14, 0.02, 'stone2')


def make(coll):
    out = []
    for name, f, box, o in SETS:
        m = Model(name, o.get('seed', 1))
        f(m)
        out.append(m.build(coll))
    return out

# Обстановка стола и Картографа (app/props.js): мебель и источники света. Имя — id предмета, место — ширина × глубина в клетках.
# Материал (дерево, камень, орочий…) — перекраска слотов в приложении: wood, wood2 — основа, metal — оковка, cloth — ткань.
from kit import *
from nature import barrel, crate, sack, chest, altar, brazier, firepit, flames, candle, anvil, rock, wheel

SETS = []


def reg(name, w, d, seed=1):
    def f(g):
        SETS.append((name, g, (w, d), seed))
        return g
    return f


def legs(m, a, b, h, t=0.05, slot='wood2'):
    for x in (-a, a):
        for y in (-b, b):
            m.box(x - t, y - t, 0, x + t, y + t, h, slot)


def planks(m, x0, y0, x1, y1, z0, z1, n, slot='wood', axis='y'):
    for i in range(n):
        if axis == 'y':
            t = (y1 - y0) / n
            m.box(x0, y0 + i * t, z0, x1, y0 + (i + 1) * t - 0.008, z1, slot, var=0.12)
        else:
            t = (x1 - x0) / n
            m.box(x0 + i * t, y0, z0, x0 + (i + 1) * t - 0.008, y1, z1, slot, var=0.12)


@reg('table', 2, 1)
def table(m):
    planks(m, -0.96, -0.45, 0.96, 0.45, 0.44, 0.50, 5)
    legs(m, 0.82, 0.34, 0.44, 0.06)
    for s in (-1, 1):
        m.box(-0.82, s * 0.34 - 0.03, 0.33, 0.82, s * 0.34 + 0.03, 0.44, 'wood2')
        m.box(s * 0.88 - 0.05, -0.46, 0.485, s * 0.88 + 0.05, 0.46, 0.515, 'wood2')


@reg('round-table', 1.5, 1.5)
def round_table(m):
    m.cyl(0, 0, 0.44, 0.50, 0.70, 'wood', n=28)
    m.lathe([(0.69, 0.425), (0.73, 0.425), (0.73, 0.515), (0.69, 0.515), (0.69, 0.425)], 'wood2', 28)
    for i in range(4):
        with m.at(0, 0, 0, 45 + 90 * i):
            m.box(0.36, -0.05, 0, 0.48, 0.05, 0.44, 'wood2')
            m.box(0.0, -0.03, 0.14, 0.38, 0.03, 0.20, 'wood2')


@reg('desk', 1.5, 1)
def desk(m):
    m.box(-0.72, -0.44, 0.46, 0.72, 0.44, 0.51, 'wood')
    for s in (-1, 1):
        m.box(s * 0.50 - 0.18, -0.40, 0, s * 0.50 + 0.18, 0.40, 0.46, 'wood', var=0.05)
        for z in (0.05, 0.18, 0.31):
            m.box(s * 0.50 - 0.155, -0.42, z, s * 0.50 + 0.155, -0.395, z + 0.115, 'wood2')
            m.ball(s * 0.50, -0.43, z + 0.058, 0.018, 'gold', sub=1)
    m.box(-0.32, 0.34, 0.1, 0.32, 0.38, 0.46, 'wood2')
    with m.at(-0.05, -0.05, 0.512, 8):
        m.box(-0.13, -0.17, 0, 0.13, 0.17, 0.006, 'page', 0)
    with m.at(0.42, 0.12, 0.51, -14):
        m.box(-0.11, -0.15, 0, 0.11, 0.15, 0.05, 'red', 0.006)
    m.lathe([(0.035, 0.51), (0.045, 0.55), (0.02, 0.58)], 'dark', 10, -0.48, 0.16)
    m.limb((-0.48, 0.16, 0.57), (-0.42, 0.2, 0.74), 0.012, 0.002, 'linen', 5)


@reg('counter', 3, 0.75)
def counter(m):
    m.box(-1.40, -0.27, 0, 1.40, 0.27, 0.56, 'wood2')
    planks(m, -1.38, -0.30, 1.38, -0.26, 0.04, 0.54, 12, axis='x')
    m.box(-1.48, -0.36, 0.56, 1.48, 0.35, 0.62, 'wood')
    for x in (-1.40, -0.47, 0.47, 1.40):
        m.box(x - 0.05, -0.325, 0, x + 0.05, -0.25, 0.56, 'wood2')


def chair(m, k=1, cloth=False):
    legs(m, 0.185, 0.185, 0.27, 0.028)
    m.box(-0.225, -0.225, 0.27, 0.225, 0.225, 0.31, 'wood')
    if cloth:
        m.box(-0.19, -0.2, 0.31, 0.19, 0.18, 0.345, 'cloth', 0.02)
    for s in (-1, 1):
        m.box(s * 0.185 - 0.028, 0.165, 0.30, s * 0.185 + 0.028, 0.22, 0.72, 'wood2')
    for z in (0.42, 0.60):
        m.box(-0.16, 0.175, z, 0.16, 0.21, z + 0.09, 'wood')
    m.box(-0.215, 0.165, 0.68, 0.215, 0.222, 0.75, 'wood')


@reg('chair', 0.5, 0.5)
def chair0(m): chair(m)


@reg('stool', 0.5, 0.5)
def stool(m):
    m.cyl(0, 0, 0.26, 0.31, 0.22, 'wood', n=18)
    for i in range(3):
        a = 2.094 * i + 0.5
        m.limb((math.cos(a) * 0.11, math.sin(a) * 0.11, 0.26), (math.cos(a) * 0.19, math.sin(a) * 0.19, 0), 0.027, slot='wood2', n=7)


@reg('bench', 2, 0.5)
def bench(m):
    planks(m, -0.96, -0.20, 0.96, 0.20, 0.27, 0.32, 2)
    for x in (-0.72, 0.72):
        m.box(x - 0.045, -0.17, 0, x + 0.045, 0.17, 0.27, 'wood2')
    m.box(-0.7, -0.025, 0.10, 0.7, 0.025, 0.16, 'wood2')


@reg('armchair', 1, 1)
def armchair(m):
    legs(m, 0.34, 0.34, 0.12, 0.04)
    m.box(-0.40, -0.40, 0.12, 0.40, 0.38, 0.24, 'wood')
    m.box(-0.29, -0.40, 0.24, 0.29, 0.26, 0.38, 'cloth', 0.04)
    for s in (-1, 1):
        m.box(s * 0.36 - 0.075, -0.40, 0.24, s * 0.36 + 0.075, 0.38, 0.50, 'cloth', 0.035)
        with m.at(s * 0.36, -0.01, 0.51, 0, 1, 90):
            m.cyl(0, 0, -0.39, 0.40, 0.082, 'cloth', n=12)
        m.cyl(s * 0.36, -0.415, 0.0, 0.0, 0.01, 'wood', n=6) if False else m.ball(s * 0.36, -0.41, 0.51, 0.045, 'wood2', sy=0.4, sub=2)
    m.box(-0.36, 0.22, 0.30, 0.36, 0.40, 0.86, 'cloth', 0.05)
    for x in (-0.18, 0, 0.18):
        for z in (0.55, 0.72):
            m.ball(x, 0.215, z, 0.018, 'gold', sub=1)
    m.box(-0.38, 0.26, 0.84, 0.38, 0.42, 0.91, 'wood', 0.03)


def bedding(m, z, a=0.40, b=0.88):
    m.box(-a, -b, z, a, b, z + 0.13, 'linen', 0.03)
    m.box(-a - 0.02, -b - 0.015, z + 0.05, a + 0.02, b * 0.32, z + 0.165, 'cloth', 0.035)
    m.box(-a - 0.025, b * 0.30, z + 0.06, a + 0.025, b * 0.46, z + 0.175, 'linen', 0.02)
    m.box(-a * 0.75, b * 0.56, z + 0.12, a * 0.75, b * 0.94, z + 0.22, 'linen', 0.045)


@reg('bed', 1, 2)
def bed(m):
    m.box(-0.45, -0.94, 0.12, 0.45, 0.94, 0.24, 'wood')
    for s, h in ((-1, 0.42), (1, 0.68)):
        for x in (-0.44, 0.44):
            m.box(x - 0.05, s * 0.93 - 0.05, 0, x + 0.05, s * 0.93 + 0.05, h, 'wood2')
        m.box(-0.40, s * 0.93 - 0.03, 0.2, 0.40, s * 0.93 + 0.03, h - 0.06, 'wood')
    bedding(m, 0.24)


@reg('bunk', 1, 2)
def bunk(m):
    for x in (-0.44, 0.44):
        for y in (-0.93, 0.93):
            m.box(x - 0.045, y - 0.045, 0, x + 0.045, y + 0.045, 1.28, 'wood2')
    for z in (0.16, 0.86):
        m.box(-0.45, -0.92, z, 0.45, 0.92, z + 0.09, 'wood')
        with m.at(0, 0, 0):
            bedding(m, z + 0.09, 0.38, 0.86)
    for y in (-0.93, 0.93):
        m.box(-0.40, y - 0.02, 1.10, 0.40, y + 0.02, 1.2, 'wood')
    for y in (-0.62, -0.32):
        m.box(0.46, y - 0.02, 0, 0.49, y + 0.02, 1.15, 'wood2')
    for i in range(5):
        m.box(0.455, -0.62, 0.16 + i * 0.2, 0.495, -0.32, 0.195 + i * 0.2, 'wood')


@reg('nightstand', 0.5, 0.5)
def nightstand(m):
    m.box(-0.2, -0.18, 0.05, 0.2, 0.2, 0.40, 'wood')
    m.box(-0.235, -0.225, 0.40, 0.235, 0.225, 0.44, 'wood2')
    legs(m, 0.17, 0.16, 0.06, 0.03)
    m.box(-0.16, -0.2, 0.22, 0.16, -0.17, 0.36, 'wood2')
    m.ball(0, -0.21, 0.29, 0.017, 'gold', sub=1)
    m.lathe([(0.05, 0.44), (0.055, 0.45), (0.02, 0.455)], 'gold', 10)
    candle(m, 0, 0, 0.45, 0.10, 0.018)


@reg('wardrobe', 1.5, 0.75)
def wardrobe(m):
    m.box(-0.70, -0.28, 0.08, 0.70, 0.33, 1.45, 'wood', var=0.03)
    m.box(-0.74, -0.33, 0, 0.74, 0.35, 0.10, 'wood2')
    m.box(-0.75, -0.35, 1.45, 0.75, 0.36, 1.53, 'wood2', 0.02)
    m.box(-0.45, -0.30, 1.53, 0.45, 0.30, 1.60, 'wood2', 0.03)
    for s in (-1, 1):
        m.box(min(s * 0.02, s * 0.62), -0.32, 0.15, max(s * 0.02, s * 0.62), -0.27, 1.40, 'wood2')
        for z0, z1 in ((0.21, 0.72), (0.80, 1.34)):
            m.box(min(s * 0.09, s * 0.55), -0.335, z0, max(s * 0.09, s * 0.55), -0.31, z1, 'wood', 0.012)
        m.ball(s * 0.055, -0.345, 0.76, 0.024, 'gold', sub=1)


@reg('bookshelf', 1.5, 0.5)
def bookshelf(m):
    m.box(-0.73, 0.17, 0, 0.73, 0.22, 1.40, 'wood2')
    for x in (-0.71, 0.71):
        m.box(x - 0.035, -0.22, 0, x + 0.035, 0.22, 1.42, 'wood')
    for i in range(5):
        z = 0.06 + i * 0.335
        m.box(-0.70, -0.21, z - 0.03, 0.70, 0.2, z, 'wood')
        if i == 4:
            break
        x = -0.65
        while x < 0.6:
            w, h = m.r.uniform(0.035, 0.07), m.r.uniform(0.18, 0.26)
            if m.r.random() < 0.88:
                m.box(x, -0.13, z, x + w, 0.12, z + h, 'cloth2', 0.004, col=m.r.choice(['7d2c28', '2f4f73', '3f6240', '7a5a2e', '55386b', '2c2f36', 'a08a5c']), var=0.12)
            x += w + 0.004
    m.box(-0.75, -0.24, 1.40, 0.75, 0.23, 1.46, 'wood2')


@reg('chest', 1, 0.75)
def chest0(m): chest(m, 0.92, 0.6, 0.52)


@reg('barrel', 0.75, 0.75)
def barrel0(m): barrel(m, r=0.33, h=0.75, n=16)


@reg('crate', 1, 1)
def crate0(m): crate(m, 0.9, 0.8)


@reg('sack', 0.5, 0.5)
def sack0(m): sack(m, k=0.95)


@reg('rack', 1.5, 0.5)
def rack(m):
    from figures import sword
    for x in (-0.66, 0.66):
        m.box(x - 0.04, -0.2, 0, x + 0.04, 0.2, 0.07, 'wood2')
        m.box(x - 0.035, -0.035, 0.07, x + 0.035, 0.035, 0.85, 'wood2')
    for z in (0.18, 0.72):
        m.box(-0.66, -0.05, z, 0.66, 0.05, z + 0.07, 'wood')
    for x in (-0.46, -0.28, -0.10):
        sword(m, (x, -0.085, 0.80), (0, 0.06, -1), 0.55, 0.032)
    for x in (0.12, 0.28, 0.44):
        m.limb((x, -0.10, 0.03), (x, -0.06, 1.16), 0.014, slot='wood', n=7)
        m.lathe([(0.0, 1.14), (0.035, 1.20), (0.0, 1.36)], 'metal', 6, x, -0.055, sy=0.4)


@reg('anvil', 1, 0.5)
def anvil0(m):
    m.cyl(0, 0, 0, 0.28, 0.22, 'bark', r2=0.2, n=16)
    m.lathe([(0.215, 0.2), (0.225, 0.2), (0.225, 0.24), (0.215, 0.24)], 'iron', 16)
    anvil(m, 0.28, 1.3)


@reg('workbench', 2, 1)
def workbench(m):
    planks(m, -0.96, -0.44, 0.96, 0.44, 0.46, 0.53, 4)
    legs(m, 0.84, 0.34, 0.46, 0.065)
    m.box(-0.84, -0.34, 0.14, 0.84, 0.34, 0.18, 'wood2')
    m.box(-0.96, 0.40, 0.53, 0.96, 0.45, 0.72, 'wood2')
    m.limb((-0.6, -0.2, 0.55), (-0.42, 0.1, 0.55), 0.018, slot='wood', n=6)
    with m.at(-0.41, 0.12, 0.56, -30):
        m.box(-0.09, -0.035, -0.03, 0.09, 0.035, 0.04, 'iron')
    m.box(0.0, -0.1, 0.53, 0.34, -0.03, 0.545, 'metal', 0.004)
    m.box(-0.1, -0.09, 0.53, 0.0, -0.04, 0.56, 'wood2')
    m.box(0.55, -0.30, 0.53, 0.75, -0.05, 0.63, 'iron')
    m.limb((0.65, -0.44, 0.58), (0.65, -0.3, 0.58), 0.018, slot='metal', n=6)


@reg('fireplace', 2, 0.75)
def fireplace(m):
    m.box(-0.95, -0.36, 0, 0.95, 0.36, 0.09, 'stone2', 0.02)
    for s in (-1, 1):
        for z in range(4):
            m.box(s * 0.70 - 0.22, -0.27, 0.09 + z * 0.19, s * 0.70 + 0.22, 0.34, 0.27 + z * 0.19, 'stone', 0.02, var=0.14)
    m.box(-0.5, 0.2, 0.09, 0.5, 0.34, 0.88, 'dark')
    m.box(-0.94, -0.30, 0.85, 0.94, 0.34, 1.02, 'stone', 0.02)
    m.box(-0.99, -0.35, 1.02, 0.99, 0.35, 1.10, 'wood2', 0.02)
    m.box(-0.6, -0.12, 1.10, 0.6, 0.34, 1.55, 'stone', 0.03, taper=0.8)
    for y in (-0.08, 0.05):
        m.limb((-0.32, y, 0.15), (0.32, y + 0.04, 0.15), 0.055, slot='bark', n=8)
    for i in range(6):
        flames(m, 0.12, 0.42 + 0.1 * (i % 2), 0.17, 3) if False else None
    for x in (-0.18, 0.02, 0.2):
        with m.at(x, 0.0, 0):
            flames(m, 0.14, 0.46 if x == 0.02 else 0.34, 0.16, 4)


@reg('stove', 1, 1)
def stove(m):
    m.box(-0.45, -0.42, 0, 0.45, 0.42, 0.08, 'stone2', 0.02)
    for z in range(3):
        m.box(-0.42, -0.38, 0.08 + z * 0.17, 0.42, 0.40, 0.245 + z * 0.17, 'stone', 0.018, var=0.1)
    m.box(-0.47, -0.45, 0.59, 0.47, 0.44, 0.66, 'stone2', 0.02)
    m.cyl(-0.05, -0.1, 0.66, 0.68, 0.24, 'iron', n=20)
    m.box(-0.2, -0.41, 0.16, 0.2, -0.36, 0.44, 'iron')
    for i in range(5):
        m.box(-0.14 + i * 0.062, -0.42, 0.21, -0.11 + i * 0.062, -0.40, 0.39, 'fire', 0, ao=False, col='ff8a2a')
    m.cyl(0.26, 0.24, 0.66, 1.5, 0.085, 'iron', n=12)


@reg('cauldron', 1, 1)
def cauldron(m):
    m.lathe([(0.0, 0.10), (0.22, 0.12), (0.37, 0.28), (0.39, 0.44), (0.32, 0.60), (0.37, 0.66), (0.34, 0.67), (0.29, 0.60)], 'iron', 22)
    m.cyl(0, 0, 0.5, 0.56, 0.32, 'leaf', n=20, col='5f8f3a', ao=False)
    for i in range(3):
        a = 2.094 * i + 0.5
        m.limb((math.cos(a) * 0.24, math.sin(a) * 0.24, 0.17), (math.cos(a) * 0.33, math.sin(a) * 0.33, 0), 0.035, slot='iron', n=7)
    for s in (-1, 1):
        P = [(s * (0.375 + 0.07 * math.sin(q)), 0.07 * math.cos(q), 0.50) for q in (math.pi * i / 6 for i in range(7))]
        for a, b in zip(P, P[1:]):
            m.limb(a, b, 0.016, slot='metal', n=5)


@reg('altar', 2, 1)
def altar0(m):
    altar(m, 1.9, 0.86, 0.58)
    for x in (-0.55, 0.55):
        m.box(x - 0.15, -0.445, 0.14, x + 0.15, 0.44, 0.592, 'cloth', 0.004)
        m.box(x - 0.15, -0.452, 0.14, x + 0.15, -0.44, 0.17, 'gold', 0)
    m.lathe([(0.05, 0.58), (0.02, 0.61), (0.02, 0.68), (0.07, 0.74), (0.075, 0.80), (0.065, 0.80), (0.0, 0.73)], 'gold', 14)
    for x in (-0.85, 0.85):
        candle(m, x, 0.2, 0.58, 0.2, 0.03)


@reg('throne', 1.5, 1.5)
def throne(m):
    m.box(-0.70, -0.70, 0, 0.70, 0.70, 0.10, 'stone2', 0.02)
    m.box(-0.58, -0.45, 0.10, 0.58, 0.62, 0.20, 'stone', 0.02)
    m.box(-0.42, -0.35, 0.20, 0.42, 0.42, 0.50, 'wood', 0.02)
    m.box(-0.36, -0.36, 0.50, 0.36, 0.34, 0.57, 'cloth', 0.03)
    for s in (-1, 1):
        m.box(s * 0.44 - 0.08, -0.38, 0.20, s * 0.44 + 0.08, 0.42, 0.74, 'wood2', 0.02)
        m.ball(s * 0.44, -0.36, 0.79, 0.085, 'gold')
        m.box(s * 0.46 - 0.075, 0.34, 0.2, s * 0.46 + 0.075, 0.54, 1.62, 'wood2', 0.02)
        m.lathe([(0.09, 1.62), (0.05, 1.70), (0, 1.88)], 'gold', 8, s * 0.46, 0.44)
    m.box(-0.40, 0.38, 0.5, 0.40, 0.52, 1.70, 'wood', 0.02)
    m.poly([(-0.42, 0.37, 1.70), (0.42, 0.37, 1.70), (0, 0.37, 2.05), (-0.42, 0.53, 1.70), (0.42, 0.53, 1.70), (0, 0.53, 2.05)], [(0, 1, 2), (5, 4, 3), (1, 4, 5, 2), (2, 5, 3, 0)], 'wood')
    m.box(-0.30, 0.35, 0.62, 0.30, 0.39, 1.55, 'cloth', 0.02)
    m.ball(0, 0.36, 1.80, 0.07, 'gold', sy=0.5)
    m.box(-0.24, -0.72, 0.10, 0.24, -0.36, 0.115, 'cloth', 0)


@reg('console', 2, 1)
def console(m):
    for rz, x, y in ((0, 0, 0.12), (-32, -0.66, -0.05), (32, 0.66, -0.05)):
        with m.at(x, y, 0, -rz):
            m.box(-0.34, -0.12, 0, 0.34, 0.24, 0.42, 'wood')
            m.poly([(-0.34, -0.22, 0.42), (0.34, -0.22, 0.42), (0.34, 0.10, 0.52), (-0.34, 0.10, 0.52), (-0.34, -0.22, 0.38), (0.34, -0.22, 0.38), (0.34, 0.10, 0.42), (-0.34, 0.10, 0.42)],
                   [(0, 1, 2, 3), (4, 5, 1, 0), (5, 6, 2, 1), (7, 4, 0, 3), (7, 6, 5, 4)], 'wood2')
            for i in range(5):
                m.box(-0.26 + i * 0.11, -0.14, 0.43, -0.18 + i * 0.11, -0.08, 0.468, 'glow', 0, ao=False, col='39d6c0' if i % 2 else 'ffb347')
            m.box(-0.34, 0.12, 0.42, 0.34, 0.22, 0.95, 'wood')
            m.box(-0.29, 0.10, 0.54, 0.29, 0.125, 0.90, 'glow', 0, ao=False, col='39d6c0', var=0.03)


@reg('locker', 1, 0.5)
def locker(m):
    m.box(-0.46, -0.20, 0.05, 0.46, 0.22, 1.40, 'wood', 0.02)
    m.box(-0.48, -0.22, 0, 0.48, 0.23, 0.06, 'wood2')
    for s in (-1, 1):
        m.box(min(s * 0.02, s * 0.43), -0.225, 0.10, max(s * 0.02, s * 0.43), -0.19, 1.35, 'wood2')
        for i in range(4):
            m.box(s * 0.225 - 0.12, -0.235, 1.10 + i * 0.05, s * 0.225 + 0.12, -0.22, 1.12 + i * 0.05, 'dark', 0)
        m.box(s * 0.07 - 0.015, -0.255, 0.66, s * 0.07 + 0.015, -0.22, 0.80, 'gold', 0.004)


@reg('terminal', 1, 0.5)
def terminal(m):
    m.box(-0.36, -0.12, 0, 0.36, 0.2, 0.50, 'wood')
    m.box(-0.46, -0.20, 0.50, 0.46, 0.20, 0.56, 'wood2')
    m.box(-0.40, 0.02, 0.56, 0.40, 0.18, 1.05, 'wood')
    m.box(-0.33, 0.0, 0.63, 0.33, 0.025, 0.99, 'glow', 0, ao=False, col='39d6c0', var=0)
    for i in range(8):
        m.box(-0.34 + i * 0.088, -0.15, 0.56, -0.28 + i * 0.088, -0.06, 0.575, 'glow' if i % 3 == 0 else 'dark', 0, ao=False)


@reg('capsule', 1, 2)
def capsule(m):
    m.box(-0.45, -0.95, 0, 0.45, 0.95, 0.30, 'wood', 0.08)
    m.box(-0.36, -0.84, 0.30, 0.36, 0.84, 0.36, 'linen', 0.04)
    m.box(-0.2, 0.52, 0.36, 0.2, 0.78, 0.43, 'linen', 0.03)
    for y in (-0.88, 0.88):
        m.box(-0.45, y - 0.07, 0.28, 0.45, y + 0.07, 0.60, 'wood2', 0.05)
    for s in (-1, 1):
        rows = [[(s * 0.42 * math.cos(q), y, 0.32 + 0.40 * math.sin(q)) for q in (0, 0.25, 0.5, 0.75)] for y in (-0.82, 0.82)]
        m.sheet(rows, 'glow', 0.012, ao=False, col='57c9e0')


@reg('privy', 1, 1)
def privy(m):
    m.box(-0.46, -0.10, 0, 0.46, 0.42, 0.38, 'wood2')
    planks(m, -0.48, -0.14, 0.48, 0.44, 0.38, 0.42, 4)
    m.cyl(0, 0.13, 0.42, 0.425, 0.15, 'dark', n=18)
    m.lathe([(0.15, 0.42), (0.19, 0.42), (0.19, 0.445), (0.15, 0.445), (0.15, 0.42)], 'wood', 18, 0, 0.13)


@reg('washtub', 1, 1)
def washtub(m):
    m.lathe([(0.37, 0), (0.44, 0.40), (0.40, 0.40), (0.37, 0.30)], 'wood', 20)
    m.cyl(0, 0, 0.25, 0.32, 0.385, 'water', n=20, ao=False, col='5fa3b8')
    for z, r in ((0.08, 0.388), (0.30, 0.426)):
        m.lathe([(r, z), (r + 0.012, z), (r + 0.017, z + 0.04), (r, z + 0.04)], 'metal', 20)


# ---------- свет ----------
def torch(m, x, y, z, h=0.4):
    m.limb((x, y, z), (x, y - 0.0, z + h), 0.02, 0.03, 'wood2', 7)
    m.lathe([(0.035, z + h * 0.8), (0.055, z + h), (0.045, z + h)], 'iron', 10, x, y)
    with m.at(x, y, 0):
        flames(m, 0.07, 0.24, z + h - 0.02, 5)


@reg('light-torch-wall', 0.5, 0.5)
def torch_wall(m):
    m.box(-0.06, 0.18, 0.62, 0.06, 0.23, 0.92, 'iron')
    m.limb((0, 0.2, 0.68), (0, 0.04, 0.74), 0.018, slot='iron', n=6)
    torch(m, 0, 0.03, 0.62, 0.42)


def banner(m, x, y, z0, z1, w):
    m.sheet([[(x - w, y, z1), (x, y, z1), (x + w, y, z1)], [(x - w, y - 0.02, (z0 + z1) / 2), (x, y - 0.03, (z0 + z1) / 2), (x + w, y - 0.02, (z0 + z1) / 2)], [(x - w, y, z0 + 0.12), (x, y, z0), (x + w, y, z0 + 0.12)]], 'cloth', 0.012)
    m.box(x - w - 0.03, y - 0.015, z1 - 0.01, x + w + 0.03, y + 0.015, z1 + 0.02, 'wood2')


@reg('light-torch-banner', 0.75, 0.75)
def torch_banner(m):
    m.lathe([(0.2, 0), (0.18, 0.05), (0.05, 0.08)], 'stone2', 12)
    m.box(-0.03, -0.03, 0.05, 0.03, 0.03, 1.1, 'wood2')
    banner(m, 0, -0.045, 0.35, 0.98, 0.17)
    torch(m, 0, 0, 1.0, 0.25)


@reg('light-torch-stand', 0.5, 0.5)
def torch_stand(m):
    for i in range(3):
        a = 2.094 * i + 0.5
        m.limb((0, 0, 0.35), (math.cos(a) * 0.2, math.sin(a) * 0.2, 0), 0.018, slot='iron', n=6)
    m.limb((0, 0, 0.33), (0, 0, 0.8), 0.02, slot='iron', n=7)
    torch(m, 0, 0, 0.72, 0.32)


@reg('light-brazier-small', 0.75, 0.75)
def bs(m): brazier(m, 0.27, 0.36, 3)


@reg('light-brazier', 1, 1)
def b1(m): brazier(m, 0.40, 0.58)


def lantern(m, x, y, z, k=1):
    with m.at(x, y, z, 0, k):
        m.box(-0.085, -0.085, 0, 0.085, 0.085, 0.03, 'iron')
        m.box(-0.06, -0.06, 0.03, 0.06, 0.06, 0.2, 'glow', 0, ao=False, col='ffd27a', var=0)
        for a in (-0.07, 0.07):
            for b in (-0.07, 0.07):
                m.box(a - 0.01, b - 0.01, 0.03, a + 0.01, b + 0.01, 0.2, 'iron', 0)
        m.lathe([(0.12, 0.2), (0.05, 0.27), (0.02, 0.31)], 'iron', 4 * 2)


@reg('light-lantern-hang', 0.5, 0.5)
def lh(m):
    m.box(-0.03, 0.14, 0.7, 0.03, 0.2, 1.15, 'wood2')
    m.box(-0.02, -0.06, 1.1, 0.02, 0.2, 1.14, 'wood2')
    m.limb((0, -0.03, 1.1), (0, -0.03, 0.98), 0.006, slot='iron', n=5)
    lantern(m, 0, -0.03, 0.68)


def post(m, flag):
    m.lathe([(0.20, 0), (0.19, 0.07), (0.09, 0.12), (0.045, 0.2), (0.04, 1.45)], 'iron', 12)
    m.box(-0.33, -0.018, 1.40, 0.05, 0.018, 1.45, 'iron')
    m.limb((-0.24, 0, 1.4), (-0.24, 0, 1.33), 0.007, slot='iron', n=5)
    lantern(m, -0.24, 0, 1.02, 1)
    if flag:
        m.box(-0.05, -0.018, 1.40, 0.38, 0.018, 1.44, 'iron')
        banner(m, 0.22, 0, 0.75, 1.38, 0.13)


@reg('light-lamppost-banner', 1, 1)
def lpb(m): post(m, True)


@reg('light-lamppost', 1, 1)
def lp(m): post(m, False)


@reg('light-lantern-stand', 0.75, 0.75)
def ls(m):
    m.lathe([(0.2, 0), (0.18, 0.05), (0.05, 0.1), (0.035, 0.6), (0.1, 0.66)], 'wood2', 12)
    lantern(m, 0, 0, 0.66, 1.3)


@reg('light-chandelier', 1.5, 1.5)
def ch(m):
    z = 1.55
    m.lathe([(0.55, z), (0.60, z), (0.60, z + 0.06), (0.55, z + 0.06), (0.55, z)], 'wood2', 24)
    for i in range(4):
        with m.at(0, 0, 0, 45 * i):
            m.box(-0.56, -0.025, z + 0.01, 0.56, 0.025, z + 0.045, 'iron') if i < 2 else None
    for i in range(8):
        a = i * math.pi / 4
        candle(m, math.cos(a) * 0.575, math.sin(a) * 0.575, z + 0.06, 0.13, 0.028)
        if i % 2:
            m.limb((math.cos(a) * 0.56, math.sin(a) * 0.56, z + 0.05), (0, 0, z + 0.5), 0.008, slot='iron', n=5)


@reg('light-campfire-small', 1, 1)
def cf(m):
    for i in range(5):
        a = 1.2566 * i
        m.limb((math.cos(a) * 0.34, math.sin(a) * 0.34, 0.04), (0, 0, 0.18), 0.05, slot='bark', n=7, col='5a3f28')
    flames(m, 0.26, 0.42, 0.06)


@reg('light-firepit', 1, 1)
def fp(m): firepit(m, 0.38, 0.4, 10)


@reg('light-firepit-big', 1.5, 1.5)
def fpb(m): firepit(m, 0.60, 0.62, 14, 7)


@reg('light-bonfire', 2, 2)
def bf(m):
    for i in range(12):
        a = 0.5236 * i
        m.limb((math.cos(a) * 0.62, math.sin(a) * 0.62, 0.0), (math.cos(a) * 0.06, math.sin(a) * 0.06, 1.0), 0.06, 0.045, 'bark', 7, col='5a3f28' if i % 2 else '6d4c30')
    flames(m, 0.62, 1.35, 0.08, 12)
    for i in range(16):
        a = 0.3927 * i
        rock(m, math.cos(a) * 0.84, math.sin(a) * 0.84, 0.12, 0.7, sub=1)


def make(coll):
    o = []
    for i, (n, f, box, seed) in enumerate(SETS):
        m = Model(n, 300 + i)
        f(m)
        o.append(m.build(coll, uvbox=box))
    return o

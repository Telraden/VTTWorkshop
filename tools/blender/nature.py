# «Природа и обстановка»: деревья, дома, камни, лагерь, склеп. Имя модели — раздел/номер картинки набора kits/nature/top.
# Дом: скаты берут картинку предмета (слот roof, проекция сверху), поэтому крыша та же, что на 2D-карте.
import os
from kit import *

SETS = []


def reg(name, box=None, **o):
    def w(f):
        SETS.append((name, f, box, o))
        return f
    return w


# ---------- деревья: место картинки — квадрат 1 × 1, рост — в тех же долях ----------
def trunk(m, h, r, col='6b4e35', bend=0.03, roots=4):
    a = (0, 0, 0)
    for i in range(3):
        b = (m.r.uniform(-bend, bend), m.r.uniform(-bend, bend), h * (i + 1) / 3)
        m.limb(a, b, r * (1 - i * 0.2), r * (0.8 - i * 0.2), 'bark', 8, col=col, cap=False)
        a = b
    for i in range(roots):
        q = 2 * math.pi * (i + m.r.random() * 0.5) / roots
        m.limb((0, 0, r * 1.2), (math.cos(q) * r * 2.4, math.sin(q) * r * 2.4, -0.005), r * 0.5, r * 0.15, 'bark', 6, col=col)
    return a


def broad(m, col, col2, h=0.95, n=9, leaf=0.05, trunkcol='6b4e35', lv=80):
    trunk(m, h * 0.55, 0.045, trunkcol)
    B = [(0, 0, h * 0.72, 0.27)]
    for i in range(n):
        a = 2 * math.pi * (i + m.r.uniform(-0.2, 0.2)) / n * (1 if i < n else 1)
        up = i % 3
        R = (0.29, 0.25, 0.15)[up]
        B.append((math.cos(a) * R, math.sin(a) * R, h * (0.58, 0.70, 0.86)[up], (0.17, 0.18, 0.17)[up] * m.r.uniform(0.9, 1.1)))
    for i, (x, y, z, r) in enumerate(B):
        m.limb((0, 0, h * 0.4), (x * 0.8, y * 0.8, z), 0.018, 0.008, 'bark', 5, col=trunkcol)
        m.ball(x, y, z, r, 'leaf', sz=0.82, sub=2, rough=0.4, freq=5, col=col if i % 2 else col2)
        m.leaves((x, y, z), r, lv // 2 if i else lv, leaf, 'leaf', col if i % 3 else col2, sz=0.82)


@reg('trees/01', seed=1)
def t1(m): broad(m, '5d8a2c', '456f24')


@reg('trees/07', seed=7)
def t7(m): broad(m, 'b7b433', '98992a', trunkcol='c9c3b4', n=8)


@reg('trees/04', seed=4)
def t4(m): broad(m, 'd9641c', 'b8431a', n=9, leaf=0.06)


def conifer(m, col, col2, h=1.45, tiers=6, n=11):
    trunk(m, h * 0.3, 0.04, '5a4130')
    m.limb((0, 0, h * 0.2), (0, 0, h * 0.95), 0.03, 0.008, 'bark', 6, col='5a4130')
    for t in range(tiers):
        f = t / (tiers - 1)
        z, R = h * (0.17 + 0.68 * f), 0.47 * (1 - f * 0.78)
        k = max(6, round(n * (1 - f * 0.4)))
        m.lathe([(R * 0.62, z), (0.0, z + 0.32 * (1 - f * 0.35))], 'leaf', k, jit=0.12, col=col2)
        for i in range(k):
            a = 2 * math.pi * (i + 0.5 * (t % 2) + m.r.uniform(-0.15, 0.15)) / k
            c, s = math.cos(a), math.sin(a)
            r = R * m.r.uniform(0.88, 1.05)
            w = 2.6 * R / k
            m.poly([(0, 0, z + 0.20 * (1 - f * 0.4)), (c * r * 0.55 - s * w, s * r * 0.55 + c * w, z + 0.035), (c * r, s * r, z - 0.045), (c * r * 0.55 + s * w, s * r * 0.55 - c * w, z + 0.035), (c * r * 0.45, s * r * 0.45, z - 0.02)],
                   [(0, 1, 2), (0, 2, 3), (4, 2, 1), (4, 3, 2)], 'leaf', col=col if (i + t) % 3 else col2, var=0.12)


@reg('trees/02', seed=2)
def t2(m): conifer(m, '4d7a35', '35592a')


@reg('trees/03', seed=3)
def t3(m): conifer(m, '3c5a52', '2b4640', 1.55, 7)


@reg('trees/05', seed=5)
def t5(m):
    def br(p, d, l, r, k):
        q = Vector(p) + d * l
        m.limb(p, q, r, r * 0.62, 'bark', 7 if k > 1 else 5, col='54443a')
        if k:
            for i in range(3 if k > 1 else 2):
                e = (d + Vector((m.r.uniform(-1, 1), m.r.uniform(-1, 1), m.r.uniform(-0.3, 0.4))) * 1.15).normalized()
                br(q, e, l * m.r.uniform(0.62, 0.82), r * 0.6, k - 1)
    trunk(m, 0.12, 0.055, '54443a')
    br((0, 0, 0.05), Vector((0.03, 0, 1)), 0.30, 0.05, 4)


@reg('trees/06', seed=6)
def t6(m):
    trunk(m, 0.62, 0.05)
    for i in range(7):
        a = 2 * math.pi * i / 7
        m.ball(math.cos(a) * 0.17, math.sin(a) * 0.17, 0.78, 0.17, 'leaf', sz=0.75, rough=0.3, col='7d9433')
    m.ball(0, 0, 0.88, 0.2, 'leaf', sz=0.7, rough=0.3, col='8ba03a')
    for i in range(80):
        a, R = m.r.uniform(0, 6.283), m.r.uniform(0.2, 0.42)
        c, s = math.cos(a), math.sin(a)
        z0, L, w = 0.86 - R * 0.45, m.r.uniform(0.3, 0.6), 0.024
        P = [(c * (R + 0.10 * math.sin(t * 1.7)) , s * (R + 0.10 * math.sin(t * 1.7)), z0 - L * t) for t in (0, 0.33, 0.66, 1)]
        m.sheet([[(x - s * w * k, y + c * w * k, z), (x + s * w * k, y - c * w * k, z)] for (x, y, z), k in zip(P, (0.6, 1, 0.9, 0.2))], 'leaf', 0.006, col='7d9433' if i % 2 else '95a844', var=0.12)


@reg('trees/08', seed=8)
def t8(m):
    a = Vector((0, 0, 0))
    for i in range(8):
        b = a + Vector((0.012 * i * 0.6, 0.0, 0.11))
        m.limb(a, b, 0.052 - i * 0.002, 0.040 - i * 0.002, 'bark', 9, col='8a6b45' if i % 2 else '7a5c3a', cap=False)
        a = b
    for i in range(13):
        q = 2 * math.pi * i / 13 + m.r.uniform(-0.1, 0.1)
        c, s, up = math.cos(q), math.sin(q), 0.18 if i % 2 else 0.08
        rows = []
        for j in range(8):
            t = j / 7
            r, z, w = t * 0.47, a.z + up * math.sin(t * 2.2) - 0.30 * t * t, 0.055 * math.sin(math.pi * min(1, 0.12 + t * 0.9)) + 0.004
            x, y = a.x * (1 - t) + c * r, s * r
            rows.append([(x - s * w, y + c * w, z - w * 0.5), (x, y, z), (x + s * w, y - c * w, z - w * 0.5)])
        m.sheet(rows, 'leaf', 0.005, col='6f9a30' if i % 2 else '55822a')


def bush(m, col, col2, n=7, dots=None, h=0.52, leaf=0.055):
    for i in range(n + 1):
        a = 2 * math.pi * i / n
        x, y, z, r = (0, 0, h * 0.55, 0.27) if i == n else (math.cos(a) * 0.25, math.sin(a) * 0.25, h * 0.38, 0.2)
        m.ball(x, y, z, r, 'leaf', sz=0.85, rough=0.4, freq=5, col=col if i % 2 else col2)
        m.leaves((x, y, z), r, 45, leaf, 'leaf', col if i % 3 else col2, sz=0.85)
        if dots:
            for _ in range(7):
                q, u = m.r.uniform(0, 6.283), m.r.uniform(0.25, 1)
                k = math.sqrt(1 - u * u)
                m.ball(x + math.cos(q) * k * r * 1.06, y + math.sin(q) * k * r * 1.06, z + u * r * 0.92, dots[1], 'cloth2', sub=1, col=dots[0], sz=0.7)


@reg('trees/09', seed=9)
def t9(m): bush(m, '55822c', '406a24')


@reg('trees/10', seed=10)
def t10(m): bush(m, '4a7030', '3a5c28', dots=('d873b4', 0.034))


@reg('trees/12', seed=12)
def t12(m): bush(m, '47692f', '375527', dots=('b8231d', 0.024))


@reg('trees/11', seed=11)
def t11(m):
    for i in range(46):
        a, u = m.r.uniform(0, 6.283), m.r.uniform(0.1, 1)
        k = math.sqrt(1 - u * u)
        p, L = Vector((0, 0, 0.03)), 0.42
        d = Vector((math.cos(a) * k, math.sin(a) * k, u * 0.9))
        q = p + d * L * 0.55 + Vector((0, 0, 0.03))
        m.limb(p, q, 0.012, 0.008, 'bark', 5, col='75543a')
        for _ in range(2):
            m.limb(q, q + (d + Vector((m.r.uniform(-1, 1), m.r.uniform(-1, 1), m.r.uniform(-0.5, 0.5))) * 0.6) * L * 0.42, 0.008, 0.003, 'bark', 4, col='8a6748')


def blades(m, n, L, w, col, col2, spread=0.5, bend=0.5):
    for i in range(n):
        a, l = m.r.uniform(0, 6.283), L * m.r.uniform(0.65, 1.1)
        c, s, R = math.cos(a), math.sin(a), spread * m.r.uniform(0.5, 1)
        x0, y0 = c * m.r.uniform(0, 0.1), s * m.r.uniform(0, 0.1)
        rows = []
        for j in range(5):
            t = j / 4
            k = w * (1 - t * 0.92)
            rows.append([(x0 + c * R * t ** 1.4 - s * k, y0 + s * R * t ** 1.4 + c * k, l * (t - bend * t * t)), (x0 + c * R * t ** 1.4 + s * k, y0 + s * R * t ** 1.4 - c * k, l * (t - bend * t * t))])
        m.sheet(rows, 'leaf', 0.004, col=col if i % 2 else col2, var=0.14)


@reg('trees/13', seed=13)
def t13(m): blades(m, 22, 0.62, 0.05, '5d8f33', '47772a', 0.47, 0.62)


@reg('trees/14', seed=14)
def t14(m): blades(m, 90, 0.62, 0.014, '8d9a3c', '6d8232', 0.42, 0.35)


@reg('trees/15', seed=15)
def t15(m):
    for i in range(13):
        a, R = i * 2.4, 0.03 + 0.036 * i if i else 0
        x, y, k = math.cos(a) * R * 0.95, math.sin(a) * R * 0.95, (1.25 if not i else m.r.uniform(0.45, 0.85))
        h = 0.3 * k
        m.lathe([(0.045 * k, 0), (0.032 * k, h * 0.6), (0.036 * k, h)], 'linen', 9, x, y, col='d6c3a0')
        m.lathe([(0.04 * k, h - 0.015), (0.155 * k, h - 0.01), (0.15 * k, h + 0.03 * k), (0.10 * k, h + 0.085 * k), (0, h + 0.11 * k)], 'cloth2', 14, x, y, col='b5672c')
        for j in range(4):
            q = j * 1.7 + i
            m.ball(x + math.cos(q) * 0.085 * k, y + math.sin(q) * 0.085 * k, h + 0.088 * k, 0.014 * k, 'linen', sz=0.5, sub=1)


@reg('trees/16', seed=16)
def t16(m):
    for i in range(6):
        a = i * 1.05
        q = Vector((math.cos(a) * 0.32, math.sin(a) * 0.32, 0.38 + 0.08 * (i % 2)))
        m.limb((0, 0, 0), q, 0.012, 0.006, 'bark', 5)
        for j in range(3):
            p = q * (0.6 + 0.2 * j)
            m.leaves(p, 0.05, 5, 0.12, 'leaf', '6f9c3a' if j % 2 else '557f2e', long=1.2)


# ---------- камни и частокол ----------
def rock(m, x, y, r, sz=0.75, col='7f8286', moss=None, sub=3):
    bm = m.ball(x, y, r * sz * 0.62, r, 'stone', sz=sz, sub=sub, rough=0.55, freq=2.6, col=col)
    if moss:
        for f in range(9):
            a = m.r.uniform(0, 6.283)
            q = m.r.uniform(0, 0.55)
            m.ball(x + math.cos(a) * r * q, y + math.sin(a) * r * q, r * sz * (1.42 - q * 0.62), r * 0.27, 'leaf', sz=0.42, rough=0.5, freq=6, col=moss)


@reg('terrain/01', (1, 1), seed=21)
def r1(m): rock(m, 0, 0, 0.47, 0.85)


@reg('terrain/03', (1, 1), seed=22)
def r3(m): rock(m, 0, 0, 0.46, 0.85, '74776f', '6d8a2c')


@reg('terrain/02', (1, 0.84), seed=23)
def r2(m):
    for x, y, r in ((0.02, 0.26, 0.17), (0.28, 0.05, 0.19), (-0.27, 0.02, 0.18), (0.05, -0.22, 0.09), (0.30, -0.30, 0.055), (-0.18, -0.28, 0.07), (-0.02, 0.0, 0.06)):
        rock(m, x, y, r, 0.8, sub=2)


@reg('terrain/04', (1, 0.55), seed=24)
def r4(m):
    m.limb((-0.44, -0.02, 0.11), (0.42, 0.03, 0.12), 0.115, 0.10, 'bark', 12, col='6d5034')
    for s in (-1, 1):
        m.cyl(0, 0, 0, 0, 0, 'wood') if False else None
    for x, y, z in ((-0.2, 0.2, 0.26), (0.1, -0.22, 0.24), (0.3, 0.18, 0.3), (-0.05, 0.05, 0.36)):
        m.limb((x * 0.7, 0, 0.13), (x, y, z), 0.028, 0.008, 'bark', 6, col='6d5034')
    for x in (-0.25, 0.0, 0.2):
        m.ball(x, 0.0, 0.205, 0.075, 'leaf', sz=0.35, sx=1.4, rough=0.4, col='6d8a2c')


def stakes(m, x0, y0, x1, y1, n, h=0.62):
    for i in range(n):
        t = i / (n - 1)
        x, y, r = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, math.hypot(x1 - x0, y1 - y0) / n * 0.55
        k = m.r.uniform(0.92, 1.05)
        m.lathe([(r, 0), (r, h * 0.8 * k), (r * 0.92, h * 0.82 * k), (0, h * k)], 'wood', 9, x, y, col='8a6238')
    d = Vector((x1 - x0, y1 - y0, 0)).normalized().cross(Vector((0, 0, 1))) * (math.hypot(x1 - x0, y1 - y0) / n * 0.5)
    for z in (0.2, 0.42):
        m.limb((x0 + d.x, y0 + d.y, z), (x1 + d.x, y1 + d.y, z), 0.02, slot='wood2', n=6)


@reg('terrain/05', (1, 0.36), seed=25)
def r5(m): stakes(m, -0.44, 0, 0.44, 0, 8)


@reg('terrain/06', (0.86, 0.96), seed=26)
def r6(m):
    stakes(m, -0.36, 0.28, 0.30, 0.28, 6)
    stakes(m, 0.31, 0.38, 0.31, -0.40, 7)


@reg('terrain/07', (1, 0.38), seed=27)
def r7(m):
    for z in range(4):
        n = 6
        for i in range(-1, n):
            x0, x1 = -0.48 + (i + 0.5 * (z % 2)) * 0.16, -0.48 + (i + 1 + 0.5 * (z % 2)) * 0.16
            x0, x1 = max(-0.48, x0), min(0.48, x1)
            if x1 - x0 > 0.03:
                m.box(x0 + 0.004, -0.13 + m.r.uniform(-0.01, 0.01), z * 0.11, x1 - 0.004, 0.13, z * 0.11 + 0.105, 'stone', 0.02, var=0.16)
    for i in range(6):
        m.ball(-0.4 + 0.16 * i, 0.03, 0.44, 0.06, 'leaf', sz=0.3, rough=0.5, col='71833a')


@reg('terrain/11', (1, 0.96), seed=28)
def r11(m):
    n = 14
    for z in range(3):
        for i in range(n):
            a = 360 / n * (i + 0.5 * (z % 2))
            with m.at(0, 0, 0, a):
                m.box(0.27, -0.082, z * 0.13, 0.41, 0.082, z * 0.13 + 0.125, 'stone', 0.02, var=0.16)
    m.cyl(0, 0, 0, 0.16, 0.28, 'water', n=18, ao=False)
    for s in (-1, 1):
        m.box(s * 0.42 - 0.035, -0.035, 0, s * 0.42 + 0.035, 0.035, 0.92, 'wood2')
    m.limb((-0.46, 0, 0.80), (0.46, 0, 0.80), 0.025, slot='wood', n=8)
    m.limb((-0.12, 0, 0.80), (0.12, 0, 0.80), 0.045, slot='rope', n=8)
    m.limb((0.05, -0.04, 0.80), (0.05, -0.04, 0.52), 0.006, slot='rope', n=5)
    m.lathe([(0.045, 0.40), (0.058, 0.52)], 'wood', 10, 0.05, -0.04)
    for s in (-1, 1):
        m.poly([(-0.52, 0, 1.12), (0.52, 0, 1.12), (0.52, s * 0.26, 0.90), (-0.52, s * 0.26, 0.90), (-0.52, 0, 1.08), (0.52, 0, 1.08), (0.52, s * 0.26, 0.86), (-0.52, s * 0.26, 0.86)],
               [f if s < 0 else f[::-1] for f in ((0, 3, 2, 1), (4, 5, 6, 7), (3, 7, 6, 2), (0, 4, 7, 3), (1, 2, 6, 5))], 'wood', col='7a5432')


@reg('terrain/12', (1, 0.72), seed=29)
def r12(m):
    for z in range(4):
        for i in range(6 - z):
            x = (i - (5 - z) / 2) * 0.155
            y = m.r.uniform(-0.02, 0.02)
            m.limb((x, -0.30 + y, 0.078 + z * 0.132), (x, 0.30 + y, 0.078 + z * 0.132), 0.076, slot='bark', n=10, cap=False, col='75532f')
            m.limb((x, -0.305 + y, 0.078 + z * 0.132), (x, -0.30 + y, 0.078 + z * 0.132), 0.064, slot='linen', n=10, cap=False, col='c79a5b')


def tower(m, x, r=0.11, h=0.95):
    for z in range(6):
        m.box(x - r, -0.13, z * h / 6, x + r, 0.13, (z + 1) * h / 6 - 0.008, 'stone', 0.018, var=0.15)
    m.box(x - r * 1.15, -0.15, h, x + r * 1.15, 0.15, h + 0.07, 'stone2', 0.015)


@reg('terrain/13', (1, 0.7), seed=30)
def r13(m):
    tower(m, -0.39); tower(m, 0.39)
    for s in (-1, 1):
        for i in range(4):
            x = s * (0.035 + i * 0.065)
            m.box(min(x, x + s * 0.062), -0.035, 0.02, max(x, x + s * 0.062), 0.035, 0.80 + 0.03 * (3 - i), 'wood', 0.006, var=0.14)
        for z in (0.2, 0.62):
            m.box(min(s * 0.02, s * 0.28), -0.05, z, max(s * 0.02, s * 0.28), 0.05, z + 0.05, 'iron', 0.006)
        m.lathe([(0.03, -0.008), (0.03, 0.008)], 'iron', 10, s * 0.07, -0.06) if False else m.ball(s * 0.07, -0.06, 0.45, 0.024, 'iron', sub=1)
    m.box(-0.30, -0.08, 0.90, 0.30, 0.08, 0.99, 'wood2')


@reg('terrain/14', (1, 0.7), seed=31)
def r14(m):
    tower(m, -0.39); tower(m, 0.39)
    for i in range(7):
        x = -0.24 + i * 0.08
        m.box(x - 0.014, -0.02, 0.05, x + 0.014, 0.02, 0.9, 'iron', 0.004)
        m.limb((x, 0, 0.06), (x, 0, 0.0), 0.018, 0.002, 'iron', 5, cap=False)
    for z in (0.18, 0.36, 0.54, 0.72):
        m.box(-0.28, -0.026, z, 0.28, 0.026, z + 0.026, 'iron', 0.004)
    m.box(-0.30, -0.09, 0.88, 0.30, 0.09, 1.0, 'stone2', 0.015)


# ---------- лагерь ----------
def barrel(m, x=0, y=0, z=0, r=0.3, h=0.8, n=14):
    with m.at(x, y, z):
        m.lathe([(r * 0.82, 0), (r * 0.95, h * 0.25), (r, h * 0.5), (r * 0.95, h * 0.75), (r * 0.82, h), (r * 0.74, h), (r * 0.74, h * 0.95)], 'wood', n)
        for q, k in ((0.1, 0.90), (0.32, 0.985), (0.66, 0.985), (0.88, 0.90)):
            m.lathe([(r * k, h * q - 0.02), (r * k * 1.035, h * q - 0.02), (r * k * 1.035, h * q + 0.02), (r * k, h * q + 0.02)], 'iron', n)


def crate(m, w=0.8, h=0.8, d=None):
    d = d or w
    a, b, t = w / 2, d / 2, w * 0.09
    m.box(-a + t * 0.4, -b + t * 0.4, t * 0.4, a - t * 0.4, b - t * 0.4, h - t * 0.4, 'wood', 0.004)
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box(sx * (a - t / 2) - t / 2, sy * (b - t / 2) - t / 2, 0, sx * (a - t / 2) + t / 2, sy * (b - t / 2) + t / 2, h, 'wood2')
    for z in (0, h - t):
        for s in (-1, 1):
            m.box(-a + t, s * (b - t / 2) - t / 2, z, a - t, s * (b - t / 2) + t / 2, z + t, 'wood2')
            m.box(s * (a - t / 2) - t / 2, -b + t, z, s * (a - t / 2) + t / 2, b - t, z + t, 'wood2')
    L = math.hypot(w - 2 * t, h - 2 * t) / 2
    for rz in (0, 90, 180, 270):
        o = b if rz % 180 == 0 else a
        with m.at(0, 0, h / 2, rz):
            with m.at(0, -o + t * 0.45, 0, 0, 1, 0, math.degrees(math.atan2(h, w))):
                m.box(-L, -t * 0.25, -t / 2, L, t * 0.25, t / 2, 'wood2')
    with m.at(0, 0, h - t * 0.2, math.degrees(math.atan2(d, w))):
        m.box(-math.hypot(w, d) / 2 + t * 1.4, -t / 2, -0.01, math.hypot(w, d) / 2 - t * 1.4, t / 2, t * 0.25, 'wood2')


def sack(m, x=0, y=0, z=0, k=1, open_=False):
    with m.at(x, y, z, m.r.uniform(0, 360), k):
        m.lathe([(0.17, 0), (0.24, 0.05), (0.25, 0.16), (0.19, 0.30), (0.07, 0.38), (0.06, 0.40), (0.11, 0.47), (0.0, 0.46)], 'linen', 14, jit=0.05, col='b3936030'[:6])
        m.lathe([(0.068, 0.375), (0.076, 0.39), (0.068, 0.41)], 'rope', 10)


@reg('camp/01', (0.9, 1), seed=41)
def c1(m): barrel(m, r=0.43, h=1.0, n=18)


@reg('camp/02', (1, 1), seed=42)
def c2(m):
    for x, z in ((-0.24, 0.23), (0.24, 0.23), (0, 0.62)):
        with m.at(x, 0.36, z, 0, 1, 90):
            barrel(m, r=0.23, h=0.72)


@reg('camp/03', (1, 1), seed=43)
def c3(m): crate(m, 0.98, 0.9)


@reg('camp/04', (1, 0.92), seed=44)
def c4(m):
    with m.at(-0.22, -0.02, 0, 4):
        crate(m, 0.44, 0.42)
    with m.at(-0.2, 0.0, 0.42, 18):
        crate(m, 0.34, 0.3)
    with m.at(-0.26, -0.34, 0, 0):
        m.lathe([(0.07, 0), (0.13, 0.0), (0.14, 0.05), (0.13, 0.1), (0.07, 0.1)], 'rope', 14)
    for x, y, k in ((0.22, 0.2, 0.95), (0.33, -0.12, 0.8), (0.1, -0.26, 0.75), (0.34, -0.33, 0.62)):
        sack(m, x, y, 0, k)


def wheel(m, x, y, r):
    with m.at(x, y, r, 0, 1, 90):
        m.lathe([(r * 0.82, -0.025), (r, -0.025), (r, 0.025), (r * 0.82, 0.025), (r * 0.82, -0.025)], 'wood2', 18)
        m.cyl(0, 0, -0.05, 0.05, r * 0.2, 'iron', n=10)
        for i in range(8):
            a = i * math.pi / 4
            m.limb((0, 0, 0), (math.cos(a) * r * 0.86, math.sin(a) * r * 0.86, 0), 0.014, slot='wood', n=5)


def cart(m):
    for i in range(5):
        m.box(-0.18, -0.25 + i * 0.1, 0.24, 0.48, -0.155 + i * 0.1, 0.27, 'wood', 0.004, var=0.13)
    for s in (-1, 1):
        for z in (0.29, 0.38):
            m.box(-0.18, s * 0.26 - 0.014, z, 0.48, s * 0.26 + 0.014, z + 0.075, 'wood', 0.004, var=0.12)
        for x in (-0.17, 0.46):
            m.box(x - 0.02, s * 0.255 - 0.025, 0.2, x + 0.02, s * 0.255 + 0.025, 0.50, 'wood2')
        m.limb((-0.15, s * 0.2, 0.23), (-0.49, s * 0.17, 0.20), 0.02, slot='wood2', n=7)
        wheel(m, 0.16, s * 0.33, 0.21)
    for x in (-0.18, 0.47):
        m.box(x - 0.012, -0.25, 0.27, x + 0.012, 0.25, 0.45, 'wood', 0.004)


@reg('camp/05', (1, 0.8), seed=45)
def c5(m): cart(m)


@reg('camp/06', (1, 0.72), seed=46)
def c6(m):
    cart(m)
    rows = []
    for j in range(9):
        x = -0.24 + 0.78 * j / 8
        k = 0.97 if j % 2 else 1.03
        rows.append([(x, math.cos(a) * 0.285 * k, 0.40 + math.sin(a) * 0.40 * k) for a in (math.pi * i / 12 for i in range(13))])
    m.sheet(rows, 'linen', 0.012)


def tent_round(m):
    n = 10
    for i in range(n):
        a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        f = lambda q, r, z: (math.cos(q) * r, math.sin(q) * r, z)
        P = [f(a, 0.47, 0.42), f(b, 0.47, 0.42), (0, 0, 1.0), f(a, 0.43, 0), f(b, 0.43, 0)]
        c = 'red' if i % 2 else 'linen'
        if i != 7:
            m.poly([*P, ], [(3, 4, 1, 0)], 'linen', var=0.05)
        m.poly(P, [(0, 1, 2)], c, col='a5372e' if i % 2 else 'd9cdb4', var=0.04)
        m.limb(P[0], (P[0][0] * 1.08, P[0][1] * 1.08, 0), 0.006, slot='rope', n=4)
    m.poly([(math.cos(q) * 0.40, math.sin(q) * 0.40, 0.01) for q in (2 * math.pi * i / 12 for i in range(12))], [tuple(range(12))], 'dark')
    m.ball(0, 0, 1.0, 0.035, 'gold', sub=1)


@reg('camp/07', (1, 1), seed=47)
def c7(m): tent_round(m)


@reg('camp/08', (1, 0.94), seed=48)
def c8(m):
    for s in (-1, 1):
        rows = []
        for j in range(9):
            y = 0.44 - 0.86 * j / 8
            rows.append([(s * 0.47 * t, y, 0.02 + 0.72 * (1 - t) - 0.05 * math.sin(math.pi * t)) for t in (i / 6 for i in range(7))])
        m.sheet(rows, 'linen', 0.012, col='d6c8a8')
        m.sheet([[(s * 0.47 * t, y, 0.03 + 0.72 * (1 - t) - 0.05 * math.sin(math.pi * t) + 0.004) for t in (i / 6 for i in range(7))] for y in (-0.425, -0.35)], 'red', 0.014)
        m.limb((s * 0.02, -0.44, 0.76), (s * 0.02, -0.44, 0), 0.014, slot='wood2', n=6)
        m.sheet([[(s * 0.40 * t, -0.40 - 0.03 * t, z * (1 - t * 0.98)) for t in (0.45, 0.7, 1.0)] for z in (0.02, 0.7)], 'linen', 0.01)
    m.poly([(-0.44, 0.42, 0), (0.44, 0.42, 0), (0, 0.42, 0.72)], [(1, 0, 2)], 'linen')
    m.poly([(-0.42, 0.40, 0.012), (0.42, 0.40, 0.012), (0.42, -0.38, 0.012), (-0.42, -0.38, 0.012)], [(3, 2, 1, 0)], 'dark')


def flames(m, r, h, z=0.05, n=7):
    for i in range(n):
        a, q = i * 2.4, r * 0.55 * (i / n) ** 0.5
        k = m.r.uniform(0.6, 1) * (1 - 0.45 * i / n)
        c = ('ffd24a', 'ff9a2e', 'f0641e')[i % 3]
        m.lathe([(0.0, z), (r * 0.30 * k + 0.01, z + h * 0.18 * k), (r * 0.22 * k, z + h * 0.5 * k), (0, z + h * k)], 'fire', 7, math.cos(a) * q, math.sin(a) * q, col=c, ao=False, var=0)


def firepit(m, R=0.42, h=0.42, stones=11, logs=5):
    for i in range(stones):
        a = 2 * math.pi * i / stones
        rock(m, math.cos(a) * R, math.sin(a) * R, R * 0.28 * m.r.uniform(0.85, 1.1), 0.8, sub=2, col='85878a' if i % 2 else '6f7276')
    m.cyl(0, 0, 0, 0.02, R * 0.85, 'dark', n=16)
    for i in range(logs):
        a = 2 * math.pi * i / logs
        m.limb((math.cos(a) * R * 0.72, math.sin(a) * R * 0.72, 0.03), (0, 0, h * 0.36), R * 0.1, slot='bark', n=7, col='4d3522')
    flames(m, R * 0.95, h)


@reg('camp/09', (1, 1), seed=49)
def c9(m): firepit(m)


@reg('camp/10', (1, 1), seed=50)
def c10(m):
    for x in (-0.44, 0.44):
        for y, h in ((-0.18, 0.80), (0.42, 1.0)):
            m.box(x - 0.025, y - 0.025, 0, x + 0.025, y + 0.025, h, 'wood2')
    n = 8
    for i in range(n):
        x0, x1 = -0.5 + i / n, -0.5 + (i + 1) / n
        c = dict(slot='red', col='a5372e') if i % 2 else dict(slot='linen')
        m.sheet([[(x0, y, z), (x1, y, z)] for y, z in ((0.46, 1.02), (0.16, 0.95), (-0.14, 0.86), (-0.26, 0.80), (-0.275, 0.72))], c['slot'], 0.012, col=c.get('col'))
    m.box(-0.45, -0.45, 0.34, 0.45, 0.05, 0.38, 'wood')
    m.box(-0.43, -0.43, 0, 0.43, -0.39, 0.34, 'wood', var=0.1)
    for x in (-0.42, 0.42):
        m.box(x - 0.02, -0.42, 0, x + 0.02, 0.04, 0.34, 'wood2')
    for x, c in ((-0.28, 'b3261e'), (0.0, '6f9a30'), (0.28, 'd8b24a')):
        m.lathe([(0.10, 0.38), (0.13, 0.46), (0.11, 0.455)], 'wood2', 12, x, -0.28)
        for i in range(9):
            m.ball(x + math.cos(i * 2.4) * 0.028 * math.sqrt(i), -0.28 + math.sin(i * 2.4) * 0.028 * math.sqrt(i), 0.47 + (0.02 if i < 4 else 0), 0.033, 'leaf', sub=1, col=c)


@reg('camp/11', (1, 0.64), seed=51)
def c11(m):
    m.box(-0.47, -0.28, 0, 0.47, 0.28, 0.46, 'straw' if 'straw' in COL else 'thatch', 0.05)
    for i in range(150):
        a, z = m.r.uniform(-0.45, 0.45), m.r.uniform(0.04, 0.44)
        f = i % 3
        p = Vector((a, -0.28, z)) if f == 0 else Vector((a, m.r.uniform(-0.26, 0.26), 0.455)) if f == 1 else Vector((a, 0.28, z))
        d = Vector((m.r.uniform(-1, 1), (-0.35 if f == 0 else 0.35 if f == 2 else m.r.uniform(-0.5, 0.5)), 0.4 if f == 1 else m.r.uniform(-0.4, 0.4))).normalized()
        m.limb(p, p + d * 0.09, 0.006, 0.003, 'thatch', 3, cap=False, col='dcb65a', ao=False)
    for x in (-0.18, 0.18):
        m.box(x - 0.012, -0.29, -0.0, x + 0.012, 0.29, 0.47, 'rope', 0.004)


@reg('camp/12', (0.96, 1), seed=52)
def c12(m):
    m.lathe([(0.42, 0), (0.46, 0.18), (0.42, 0.42), (0.28, 0.72), (0.10, 0.93), (0.0, 0.98)], 'thatch', 20, jit=0.05)
    for i in range(260):
        a, t = m.r.uniform(0, 6.283), m.r.uniform(0.02, 0.95)
        r = 0.46 * math.sqrt(max(0.02, 1 - t ** 1.7))
        p = Vector((math.cos(a) * r, math.sin(a) * r, t * 0.95))
        m.limb(p, p + Vector((math.cos(a) * 0.035, math.sin(a) * 0.035, -0.10)), 0.007, 0.002, 'thatch', 3, cap=False, col='dcb65a' if i % 2 else 'b98d38', ao=False)
    m.limb((0, 0, 0.9), (0.01, 0, 1.08), 0.02, slot='wood2', n=6)


def bench_table(m):
    for i in range(4):
        m.box(-0.48, -0.24 + i * 0.12, 0.40, 0.48, -0.125 + i * 0.12, 0.44, 'wood', var=0.13)
    for s in (-1, 1):
        m.box(-0.45, s * 0.40 - 0.065, 0.23, 0.45, s * 0.40 + 0.065, 0.265, 'wood', var=0.1)
        for x in (-0.34, 0.34):
            m.limb((x, s * 0.10, 0.40), (x, s * 0.34, 0.0), 0.024, slot='wood2', n=6)
            m.box(x - 0.022, s * 0.40 - 0.04, 0, x + 0.022, s * 0.40 + 0.04, 0.23, 'wood2')
    for x in (-0.34, 0.34):
        m.box(x - 0.02, -0.38, 0.19, x + 0.02, 0.38, 0.23, 'wood2')


@reg('camp/13', (1, 0.95), seed=53)
def c13(m): bench_table(m)


@reg('camp/14', (1, 0.5), seed=54)
def c14(m):
    rows = []
    for j in range(13):
        t = -1 + 2 * j / 12
        w = 0.23 * math.sqrt(max(0.0, 1 - abs(t) ** 2.6)) + 0.004
        rows.append([(t * 0.49, math.cos(a) * w, 0.24 + 0.06 * t * t - math.sin(a) * (0.22 - 0.06 * abs(t) ** 3)) for a in (math.pi * i / 10 for i in range(11))])
    m.sheet(rows, 'wood', 0.022, col='86592f')
    for x in (-0.24, 0.05, 0.28):
        w = 0.21 * math.sqrt(1 - abs(x / 0.49) ** 2.6)
        m.box(x - 0.045, -w, 0.17, x + 0.045, w, 0.195, 'wood2')
    for s in (-1, 1):
        m.limb((-0.12, s * 0.05, 0.21), (0.3, s * 0.12, 0.23), 0.011, slot='wood', n=6)
        m.box(0.27, s * 0.125 - 0.03, 0.222, 0.41, s * 0.125 + 0.03, 0.236, 'wood', 0.004)


def anvil(m, z=0, k=1):
    with m.at(0, 0, z, 0, k):
        m.box(-0.12, -0.09, 0, 0.12, 0.09, 0.05, 'iron')
        m.box(-0.06, -0.05, 0.05, 0.06, 0.05, 0.13, 'iron')
        m.box(-0.14, -0.07, 0.13, 0.16, 0.07, 0.21, 'iron')
        m.limb((-0.13, 0, 0.175), (-0.30, 0, 0.19), 0.05, 0.008, 'iron', 8)


@reg('camp/15', (1, 0.98), seed=55)
def c15(m):
    for i in range(5):
        m.box(-0.47 + 0.188 * i, -0.45, 0.30, -0.29 + 0.188 * i, 0.10, 0.34, 'wood', var=0.12)
    for x in (-0.42, 0.42):
        for y in (-0.41, 0.05):
            m.box(x - 0.035, y - 0.035, 0, x + 0.035, y + 0.035, 0.30, 'wood2')
    for i in range(10):
        a = 36 * i
        with m.at(-0.16, 0.22, 0, a):
            for z in range(3):
                m.box(0.13, -0.055, z * 0.11, 0.22, 0.055, z * 0.11 + 0.105, 'stone', 0.015, var=0.15)
    m.cyl(-0.16, 0.22, 0, 0.27, 0.14, 'dark')
    for i in range(9):
        m.ball(-0.16 + math.cos(i * 2.4) * 0.035 * math.sqrt(i), 0.22 + math.sin(i * 2.4) * 0.035 * math.sqrt(i), 0.29, 0.038, 'fire', sub=1, ao=False, col='ff8a2a' if i % 2 else 'd8401a', var=0)
    m.box(-0.27, 0.34, 0.33, -0.05, 0.47, 0.98, 'stone', 0.02)
    with m.at(0.30, 0.22, 0, 0):
        m.cyl(0, 0, 0, 0.3, 0.13, 'bark')
        anvil(m, 0.3, 0.75)
    m.limb((-0.05, -0.2, 0.36), (0.16, -0.24, 0.36), 0.012, slot='wood2', n=6)
    m.box(0.14, -0.29, 0.335, 0.20, -0.19, 0.39, 'iron')


@reg('camp/16', (0.9, 1), seed=56)
def c16(m):
    m.box(-0.40, -0.04, 0, -0.32, 0.04, 1.35, 'wood2')
    m.box(-0.44, -0.035, 1.22, 0.42, 0.035, 1.29, 'wood2')
    m.limb((-0.34, 0, 0.98), (-0.10, 0, 1.22), 0.025, slot='wood2', n=6)
    for x in (0.02, 0.26):
        m.limb((x, 0, 1.22), (x, 0, 1.05), 0.008, slot='iron', n=5)
    with m.at(0.14, 0, 0.82, 0, 1, 90):
        m.cyl(0, 0, -0.025, 0.025, 0.24, 'wood', n=22)
        m.lathe([(0.225, -0.035), (0.262, -0.035), (0.262, 0.035), (0.225, 0.035), (0.225, -0.035)], 'iron', 22)


# ---------- склеп ----------
def mound(m):
    m.ball(0, -0.18, 0.0, 0.27, 'earth', sy=1.25, sz=0.38, rough=0.35, freq=7, sub=3)
    m.leaves((0, -0.18, 0.0), 0.31, 60, 0.045, 'leaf', '6d8a35', sz=0.2)


@reg('crypt/01', (0.72, 1), seed=61)
def g1(m):
    mound(m)
    P = [(-0.24, 0.0), (0.24, 0.0), (0.24, 0.42)] + [(math.cos(a) * 0.24, 0.42 + math.sin(a) * 0.2) for a in (math.pi * i / 8 for i in range(1, 8))] + [(-0.24, 0.42)]
    n = len(P)
    m.poly([(x, 0.26, z) for x, z in P] + [(x, 0.38, z) for x, z in P], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [((i + 1) % n, i, i + n, (i + 1) % n + n) for i in range(n)], 'stone')
    m.box(-0.29, 0.22, 0, 0.29, 0.42, 0.09, 'stone2')
    for z in (0.30, 0.37):
        m.box(-0.13, 0.252, z, 0.13, 0.262, z + 0.022, 'stone2', 0)


@reg('crypt/02', (0.66, 1), seed=62)
def g2(m):
    mound(m)
    m.box(-0.22, 0.22, 0, 0.22, 0.42, 0.11, 'stone2')
    m.box(-0.06, 0.27, 0.11, 0.06, 0.37, 0.80, 'stone')
    m.box(-0.22, 0.275, 0.50, 0.22, 0.365, 0.61, 'stone')
    with m.at(0, 0.32, 0.555, 0, 1, 90):
        m.lathe([(0.125, -0.028), (0.16, -0.028), (0.16, 0.028), (0.125, 0.028), (0.125, -0.028)], 'stone', 18)


@reg('crypt/03', (0.62, 1), seed=63)
def g3(m):
    m.box(-0.29, -0.48, 0, 0.29, 0.48, 0.09, 'stone2')
    m.box(-0.25, -0.44, 0.09, 0.25, 0.44, 0.30, 'stone')
    m.box(-0.28, -0.47, 0.30, 0.28, 0.47, 0.37, 'stone2')
    m.ball(0, 0.33, 0.43, 0.075, 'stone', sz=1)
    m.box(-0.12, 0.26, 0.36, 0.12, 0.42, 0.40, 'stone', 0.02)
    m.limb((0, 0.20, 0.38), (0, -0.36, 0.37), 0.13, 0.09, 'stone', 12)
    for s in (-1, 1):
        m.limb((s * 0.14, 0.18, 0.40), (s * 0.02, 0.02, 0.49), 0.035, slot='stone', n=8)
    m.limb((0, 0.08, 0.505), (0, -0.33, 0.48), 0.014, slot='stone2', n=6)


@reg('crypt/04', (0.84, 1), seed=64)
def g4(m):
    from figures import body, helm, sword, pauldrons
    m.box(-0.40, -0.42, 0, 0.40, 0.42, 0.16, 'stone2', 0.02)
    m.box(-0.33, -0.34, 0.16, 0.33, 0.34, 0.30, 'stone', 0.02)
    o = len(m.parts)
    with m.at(0, 0, 0.30, 0, 1.15):
        B = body(m, bulk=1.15, ra=(-0.045, -0.24, 0.60), la=(0.045, -0.245, 0.49))
        pauldrons(m, 1, 1.15); helm(m, B, 'full')
        sword(m, (0, -0.255, 0.60), (0, 0.02, -1), 0.5, 0.04)
    # статуя вся каменная
    m.parts[o:] = [(b, 'stone', COL['stone'], s, a, u) for b, _, _, s, a, u in m.parts[o:]]


@reg('crypt/05', (0.8, 1), seed=65)
def g5(m):
    m.lathe([(0.38, 0), (0.38, 0.10), (0.33, 0.15), (0.28, 0.20), (0.26, 0.9), (0.26, 1.45), (0.30, 1.52), (0.38, 1.60), (0.38, 1.72)], 'stone', 20)


@reg('crypt/06', (0.86, 1), seed=66)
def g6(m):
    m.box(-0.36, -0.36, 0, 0.36, 0.36, 0.16, 'stone2', 0.02)
    for z in range(5):
        m.box(-0.26, -0.26, 0.16 + z * 0.26, 0.26, 0.26, 0.415 + z * 0.26, 'stone', 0.018, var=0.12)
    m.box(-0.32, -0.32, 1.46, 0.32, 0.32, 1.56, 'stone2', 0.02)
    m.box(-0.38, -0.38, 1.56, 0.38, 0.38, 1.72, 'stone', 0.02)


@reg('crypt/07', (1, 0.66), seed=67)
def g7(m):
    m.limb((-0.22, -0.02, 0.17), (0.32, 0.02, 0.18), 0.17, 0.165, 'stone', 16, cap=False)
    with m.at(0.32, 0.02, 0.2, 0, 1, 0, 90):
        m.lathe([(0.17, 0), (0.22, 0.04), (0.23, 0.12)], 'stone', 16)
    for i in range(9):
        rock(m, m.r.uniform(-0.48, -0.2), m.r.uniform(-0.26, 0.26), m.r.uniform(0.03, 0.075), 0.8, '8b8b88', sub=1)


def candle(m, x, y, z, h=0.12, r=0.022):
    m.cyl(x, y, z, z + h, r, 'linen', n=8, col='eadfbe')
    m.lathe([(0, z + h), (r * 0.6, z + h + 0.02), (0, z + h + 0.07)], 'fire', 6, x, y, ao=False, var=0, col='ffc850')


def altar(m, w=1.0, d=0.5, h=0.5):
    a, b = w / 2, d / 2
    m.box(-a, -b, 0, a, b, h * 0.14, 'stone2', 0.015)
    m.box(-a * 0.86, -b * 0.8, h * 0.14, a * 0.86, b * 0.8, h * 0.82, 'stone', 0.015)
    m.box(-a, -b, h * 0.82, a, b, h, 'stone', 0.02)


@reg('crypt/08', (1, 0.82), seed=68)
def g8(m):
    altar(m, 0.98, 0.56, 0.52)
    m.box(-0.13, -0.29, 0.16, 0.13, 0.285, 0.532, 'red', 0.004)
    for z in (0.17,):
        m.box(-0.13, -0.296, z, 0.13, -0.285, z + 0.02, 'gold', 0)
    for x in (-0.41, 0.41):
        candle(m, x, 0.12, 0.52, 0.16); candle(m, x * 0.8, 0.18, 0.52, 0.10)


def brazier(m, R=0.4, h=0.55, legs=4):
    m.lathe([(R * 0.35, h * 0.42), (R * 0.75, h * 0.58), (R, h), (R * 0.88, h), (R * 0.66, h * 0.72), (0, h * 0.68)], 'iron', 18)
    for i in range(legs):
        a = 2 * math.pi * (i + 0.5) / legs
        c, s = math.cos(a), math.sin(a)
        m.limb((c * R * 0.65, s * R * 0.65, h * 0.6), (c * R * 0.85, s * R * 0.85, 0.02), R * 0.07, slot='iron', n=6)
    for i in range(14):
        q = R * 0.21 * math.sqrt(i)
        m.ball(math.cos(i * 2.4) * q, math.sin(i * 2.4) * q, h * 0.86, R * 0.16, 'fire', sub=1, ao=False, col='ff8a2a' if i % 2 else 'c23a16', var=0)
    flames(m, R * 0.8, R * 1.15, h * 0.85)


@reg('crypt/10', (1, 1), seed=69)
def g10(m): brazier(m, 0.42, 0.42)


@reg('crypt/11', (0.52, 1), seed=70)
def g11(m):
    m.lathe([(0.22, 0), (0.22, 0.05), (0.08, 0.12), (0.045, 0.2), (0.045, 0.62), (0.10, 0.70), (0.20, 0.80), (0.17, 0.82), (0.0, 0.76)], 'iron', 14)
    flames(m, 0.2, 0.55, 0.76)


@reg('crypt/14', (1, 1), seed=71)
def g14(m):
    def skull(x, y, z, k, a):
        with m.at(x, y, z, a, k):
            m.ball(0, 0, 0.1, 0.11, 'bone', sy=1.12)
            m.box(-0.05, -0.13, 0.0, 0.05, -0.03, 0.06, 'bone', 0.012)
            for s in (-1, 1):
                m.ball(s * 0.042, -0.10, 0.10, 0.028, 'dark', sub=1, ao=False)
    for i in range(34):
        a, R = m.r.uniform(0, 6.283), m.r.uniform(0.05, 0.36)
        x, y, z, d, l = math.cos(a) * R, math.sin(a) * R, 0.03 + 0.2 * (1 - R / 0.4) * m.r.random(), m.r.uniform(0, 3.14), m.r.uniform(0.07, 0.14)
        p, q = (x - math.cos(d) * l, y - math.sin(d) * l, z), (x + math.cos(d) * l, y + math.sin(d) * l, z + m.r.uniform(-0.02, 0.05))
        m.limb(p, q, 0.016, slot='bone', n=5)
        m.ball(*p, 0.026, 'bone', sub=1); m.ball(*q, 0.026, 'bone', sub=1)
    skull(0.05, 0.12, 0.16, 1.1, 10); skull(-0.24, -0.08, 0.05, 1, -30); skull(0.24, -0.2, 0.04, 1.05, 25); skull(-0.02, -0.28, 0.02, 0.9, 5)


def chest(m, w=0.9, d=0.6, h=0.55, open_=False):
    a, b, z = w / 2, d / 2, h * 0.58
    m.box(-a, -b, 0, a, b, z, 'wood', 0.012)
    rows = [[(x, math.cos(q) * b, math.sin(q) * (h - z)) for q in (math.pi * i / 8 for i in range(9))] for x in (-a, a)]
    with m.at(0, b if open_ else 0, z, 0, 1, -100 if open_ else 0):
        with m.at(0, -b if open_ else 0, 0):
            m.poly(rows[0] + rows[1], [tuple(range(9)), tuple(range(17, 8, -1))] + [(i + 1, i, i + 9, i + 10) for i in range(8)] + [(0, 8, 17, 9)], 'wood')
            for x in (-a * 0.86, 0, a * 0.86):
                m.sheet([[(x - 0.035, math.cos(q) * (b + 0.006), math.sin(q) * (h - z + 0.006)), (x + 0.035, math.cos(q) * (b + 0.006), math.sin(q) * (h - z + 0.006))] for q in (math.pi * i / 8 for i in range(9))], 'iron', 0.012)
    for x in (-a * 0.86, 0, a * 0.86):
        m.box(x - 0.035, -b - 0.012, 0, x + 0.035, b + 0.012, z, 'iron', 0.004)
    m.box(-0.06, -b - 0.035, z - 0.10, 0.06, -b - 0.008, z + 0.03, 'gold', 0.008)
    if open_:
        m.box(-a * 0.9, -b * 0.85, z - 0.02, a * 0.9, b * 0.85, z + 0.012, 'gold', 0.0)
        for i in range(60):
            m.cyl(m.r.uniform(-a, a) * 0.8, m.r.uniform(-b, b) * 0.75, z + 0.01, z + 0.03 + 0.03 * m.r.random(), 0.032, 'gold', n=8, var=0.2)


@reg('crypt/15', (1, 0.78), seed=72)
def g15(m): chest(m, 0.96, 0.62, 0.62)


@reg('crypt/16', (0.9, 0.98), seed=73)
def g16(m): chest(m, 0.86, 0.58, 0.58, True)


# ---------- дома: W × D — место картинки в клетках (длинная сторона 4), скаты — картинка ----------
def slab(m, P, F, t=0.07):
    """скаты: верх — картинка (слот roof), низ и торцы — темное дерево"""
    m.poly(P, F, 'roof', var=0, ao=False)
    n = len(P)
    Q = [(x, y, z - t) for x, y, z in P]
    m.poly(Q, [f[::-1] for f in F], 'wood2')
    E = {}
    for f in F:
        for a, b in zip(f, f[1:] + f[:1]):
            E[(a, b)] = 1
    m.poly(list(P) + Q, [(b, a, a + n, b + n) for a, b in E if (b, a) not in E], 'wood2')


WALL = dict(half=('plaster', None), stone=('stone', None), wood=('wood', '7a5230'), clay=('plaster', 'b59a6c'), dark=('stone', '6b6e74'))


def walls(m, x0, y0, x1, y1, h, style, door=True, gable=None):
    sl, c = WALL[style]
    k = dict(col=c) if c else {}
    m.box(x0 - 0.05, y0 - 0.05, 0, x1 + 0.05, y1 + 0.05, 0.16, 'stone2', 0.02)
    m.box(x0, y0, 0.16, x1, y1, h, sl, 0.0, **k)
    if style in ('half', 'clay', 'wood'):
        t = 0.075
        for x in (x0, x1):
            for y in (y0, y1):
                m.box(x - t, y - t, 0.16, x + t, y + t, h, 'wood2')
        for y in (y0, y1):
            for z in (0.16, h * 0.55, h - 0.12):
                m.box(x0, y - t * 0.7, z, x1, y + t * 0.7, z + 0.1, 'wood2')
            n = max(1, round((x1 - x0) / 0.9))
            for i in range(1, n):
                x = x0 + (x1 - x0) * i / n
                m.box(x - 0.045, y - t * 0.6, 0.2, x + 0.045, y + t * 0.6, h, 'wood2')
        for x in (x0, x1):
            for z in (0.16, h * 0.55, h - 0.12):
                m.box(x - t * 0.7, y0, z, x + t * 0.7, y1, z + 0.1, 'wood2')
            m.box(x - t * 0.6, (y0 + y1) / 2 - 0.045, 0.2, x + t * 0.6, (y0 + y1) / 2 + 0.045, h, 'wood2')
    else:
        for x in (x0, x1):
            for y in (y0, y1):
                for i in range(int(h / 0.25)):
                    a = 0.15 if i % 2 else 0.11
                    m.box(x - a, y - a, 0.16 + i * 0.22, x + a, y + a, 0.36 + i * 0.22, 'stone', 0.02, var=0.14)
    cx = (x0 + x1) / 2
    n = max(1, int((x1 - x0) / 1.1))
    for sy, y in ((-1, y0), (1, y1)):
        for i in range(n):
            x = x0 + (x1 - x0) * (i + 0.5) / n
            if sy < 0 and door and i == n // 2:
                m.box(x - 0.27, y - 0.09, 0.0, x + 0.27, y + 0.05, 1.12, 'wood2', 0.015)
                for j in range(4):
                    m.box(x - 0.21 + j * 0.105, y - 0.115, 0.05, x - 0.11 + j * 0.105, y - 0.05, 1.05, 'wood', 0.006, var=0.14)
                m.ball(x + 0.14, y - 0.13, 0.55, 0.03, 'iron', sub=1)
                m.box(x - 0.33, y - 0.36, 0, x + 0.33, y - 0.02, 0.08, 'stone', 0.015)
                continue
            win(m, x, y, sy, h, 0)
    for sx, x in ((-1, x0), (1, x1)):
        if y1 - y0 > 1.2:
            win(m, x, (y0 + y1) / 2 + 0.28, sx, h, 1)


def win(m, x, y, s, h, side):
    z = h * 0.58
    with m.at(x, y, z, (0 if s < 0 else 180) if not side else (-90 if s < 0 else 90)):
        m.box(-0.2, -0.085, -0.2, 0.2, 0.0, 0.22, 'wood2', 0.01)
        m.box(-0.15, -0.095, -0.15, 0.15, -0.02, 0.17, 'glow', 0, col='ffd98a', ao=False, var=0)
        m.box(-0.012, -0.105, -0.15, 0.012, -0.08, 0.17, 'wood2', 0)
        m.box(-0.15, -0.105, 0.0, 0.15, -0.08, 0.024, 'wood2', 0)
        m.box(-0.23, -0.15, -0.235, 0.23, 0.0, -0.2, 'wood2', 0.01)


def chimney(m, x, y, z0, z1):
    for i in range(int((z1 - z0) / 0.16)):
        m.box(x - 0.17, y - 0.17, z0 + i * 0.16, x + 0.17, y + 0.17, z0 + i * 0.16 + 0.15, 'stone', 0.02, var=0.14)
    m.box(x - 0.22, y - 0.22, z1 - 0.04, x + 0.22, y + 0.22, z1 + 0.05, 'stone2', 0.02)
    m.box(x - 0.1, y - 0.1, z1 + 0.05, x + 0.1, y + 0.1, z1 + 0.06, 'dark', 0)


def gable(m, W, D, ry, style, h=1.35, rise=1.05, chim=None):
    a, b, y = W / 2, D / 2, D * (0.5 - ry)
    H = h + rise
    i = 0.22
    walls(m, -a + i, -b + i, a - i, b - i, h, style)
    sl, c = WALL[style]
    zf = lambda q: h - 0.06 + rise * (1 - (abs(q - y) / ((b - y) if q > y else (b + y))))
    for s in (-1, 1):
        x = s * (a - i)
        P = [(x, -b + i, h), (x, b - i, h), (x, b - i, zf(b - i) - 0.05), (x, y, H - 0.12), (x, -b + i, zf(-b + i) - 0.05)]
        m.poly(P, [(0, 1, 2, 3, 4) if s > 0 else (4, 3, 2, 1, 0)], sl, **(dict(col=c) if c else {}))
        m.box(x - 0.06, y - 0.05, h, x + 0.06, y + 0.05, H - 0.14, 'wood2')
    e = h - 0.06
    slab(m, [(-a, -b, e), (a, -b, e), (a, y, H), (-a, y, H), (a, b, e), (-a, b, e)], [(0, 1, 2, 3), (3, 2, 4, 5)])
    if chim:
        chimney(m, a * chim[0], b * chim[1], h, H + 0.3)


def hip(m, W, D, style, h=1.5, rise=1.35, chim=None):
    a, b, i, e = W / 2, D / 2, 0.24, h - 0.06
    walls(m, -a + i, -b + i, a - i, b - i, h, style)
    slab(m, [(-a, -b, e), (a, -b, e), (a, b, e), (-a, b, e), (0, 0, h + rise)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)])
    m.lathe([(0.09, h + rise - 0.05), (0.07, h + rise + 0.1), (0, h + rise + 0.3)], 'stone', 8)
    if chim:
        chimney(m, a * chim[0], b * chim[1], h, h + rise * 0.9)


def ell(m, W, D, xw, yb, rx, ry, style, h=1.35, rise=1.0, chim=None):
    """Г-образный дом: полоса сверху во всю ширину до yb и крыло справа от xw до низа; rx, ry — коньки (доли картинки)"""
    X, Y = (lambda q: -W / 2 + q * W), (lambda q: D / 2 - q * D)
    i, e, H = 0.2, h - 0.06, h + rise
    x0, x1, xi, xr = X(0), X(1), X(xw), X(rx)
    y1, y0, yi, yr = Y(0), Y(1), Y(yb), Y(ry)
    walls(m, x0 + i, yi + i, x1 - i, y1 - i, h, style, door=False)
    walls(m, xi + i, y0 + i, x1 - i, yi + i, h, style)
    sl, c = WALL[style]
    k = dict(col=c) if c else {}
    m.poly([(x0 + i, yi + i, h), (x0 + i, y1 - i, h), (x0 + i, yr, H - 0.12)], [(2, 1, 0)], sl, **k)
    m.poly([(xi + i, y0 + i, h), (x1 - i, y0 + i, h), (xr, y0 + i, H - 0.12)], [(0, 1, 2)], sl, **k)
    P = [(x0, yi, e), (xi, yi, e), (xr, yr, H), (x0, yr, H), (x0, y1, e), (x1, y1, e), (x1, y0, e), (xr, y0, H), (xi, y0, e)]
    slab(m, P, [(0, 1, 2, 3), (3, 2, 5, 4), (2, 7, 6, 5), (1, 8, 7, 2)])
    if chim:
        chimney(m, X(chim[0]), Y(chim[1]), h, H + 0.3)


def cone(m, W, style, h=1.5, rise=1.7, r=0.86, n=20):
    a = W / 2
    sl, c = WALL[style]
    m.cyl(0, 0, 0, 0.16, a * r + 0.06, 'stone2', n=n)
    m.cyl(0, 0, 0.16, h, a * r, sl, n=n, **(dict(col=c) if c else {}))
    for i in range(6):
        with m.at(0, 0, 0, 60 * i):
            if i:
                win(m, 0, -a * r * 0.985, -1, h, 0)
            else:
                m.box(-0.27, -a * r - 0.07, 0, 0.27, -a * r + 0.2, 1.1, 'wood2', 0.015)
                m.box(-0.2, -a * r - 0.1, 0.05, 0.2, -a * r, 1.03, 'wood', 0.006)
            m.box(a * r - 0.07, -0.06, 0.16, a * r + 0.05, 0.06, h, 'wood2')
    e = h - 0.05
    P = [(math.cos(q) * a, math.sin(q) * a, e) for q in (2 * math.pi * i / n for i in range(n))] + [(math.cos(q) * a * 0.5, math.sin(q) * a * 0.5, e + rise * 0.52) for q in (2 * math.pi * i / n for i in range(n))] + [(0, 0, h + rise)]
    slab(m, P, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [(i + n, (i + 1) % n + n, 2 * n) for i in range(n)])


def house(n, W, D, f, *a, **k):
    SETS.append((f'roofs/{n:02d}', lambda m: f(m, *a, **k), (W, D), dict(seed=80 + n)))


def houses():
    from PIL import Image


# пропорции — по размеру картинок (ширина × высота); конек — доля высоты картинки сверху
AR = {1: (254, 193)}


def add_houses(sizes):
    def b(n):
        w, h = sizes[n]
        k = 4 / max(w, h)
        return w * k, h * k
    G = lambda n, ry, st, **k: house(n, *b(n), lambda m, W, D: gable(m, W, D, ry, st, **k), *b(n))
    G(1, 0.40, 'half', chim=(0.55, 0.35)); G(4, 0.42, 'stone', chim=(-0.5, 0.35)); G(7, 0.38, 'wood'); G(9, 0.40, 'wood', chim=(0.5, 0.35))
    G(11, 0.40, 'clay'); G(13, 0.45, 'dark', chim=(0.5, 0.3)); G(15, 0.45, 'wood')
    for n, st, c in ((2, 'half', (0.5, 0.45)), (5, 'stone', (0.5, 0.45)), (8, 'wood', None)):
        house(n, *b(n), lambda m, W, D, st=st, c=c: hip(m, W, D, st, chim=c), *b(n))
    house(3, *b(3), lambda m, W, D: ell(m, W, D, 0.42, 0.62, 0.73, 0.34, 'half', chim=(0.2, 0.2)), *b(3))
    house(6, *b(6), lambda m, W, D: ell(m, W, D, 0.47, 0.60, 0.74, 0.30, 'stone', chim=(0.2, 0.18)), *b(6))
    house(10, *b(10), lambda m, W, D: ell(m, W, D, 0.46, 0.60, 0.74, 0.32, 'wood', chim=(0.2, 0.2)), *b(10))
    house(12, *b(12), lambda m, W, D: cone(m, min(W, D), 'clay'), *b(12))
    house(14, *b(14), lambda m, W, D: cone(m, min(W, D), 'dark', 2.6, 2.1), *b(14))

    def shed(m, W, D):
        a, c = W / 2, D / 2
        slab(m, [(-a, -c * 0.62, 0.95), (a, -c * 0.62, 0.95), (a, c, 1.55), (-a, c, 1.55)], [(0, 1, 2, 3)])
        for x in (-a * 0.88, a * 0.88):
            m.box(x - 0.07, -c * 0.55, 0, x + 0.07, -c * 0.55 + 0.14, 0.92, 'wood2')
            m.box(x - 0.07, c * 0.85, 0, x + 0.07, c * 0.85 + 0.14, 1.45, 'wood2')
        n = 9
        for i in range(n):
            x = -a * 0.9 + i * a * 1.8 / n
            m.box(x, c * 0.86, 0, x + a * 1.8 / n - 0.015, c * 0.86 + 0.06, 1.4, 'wood', 0.006, var=0.14)
        for i in range(4):
            m.limb((-0.6 + i * 0.32, c * 0.2, 0.14), (-0.6 + i * 0.32, c * 0.7, 0.14), 0.13, slot='bark', n=9)
    house(16, *b(16), shed, *b(16))


def make(coll):
    ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    sizes = {}
    for n in range(1, 17):
        im = bpy.data.images.load(os.path.join(ROOT, f'app/assets/kits/nature/top/roofs/{n:02d}.webp'))
        sizes[n] = tuple(im.size)
        bpy.data.images.remove(im)
    add_houses(sizes)
    o = []
    for n, f, box, k in SETS:
        m = Model(n, k.get('seed', 1))
        f(m)
        o.append(m.build(coll, uvbox=box))
    return o

# Импорт артов карточек (PNG 1024 от генератора) в приложение: убирает темный фон и подложки (прозрачность),
# обрезает по рисунку, сжимает до 512 px WebP; на знаки рождения FoM2 рисует созвездие (звезды и линии),
# снятое с оригинальных артов (design/art-gemini/originals/fom2-signs, координаты в пикселях 200×~166).
# Запуск: py -I tools/art-import.py <папка с fom2-signs/, fom2-races/, avpp-races/, avpp-classes/, avpp-factions/>
# Нужны Pillow, numpy, scipy. VTT Workshop © Sardor Isakhodjaev.
import sys, os, glob, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DEST = {
    'fom2-signs': 'app/systems/fom2/signs',
    'fom2-races': 'app/systems/fom2/races',
    'avpp-races': 'app/systems/avpp/art/races',
    'avpp-classes': 'app/systems/avpp/art/classes',
    'avpp-factions': 'app/systems/avpp/art/factions',
}

# созвездия: звезды (x, y) в увеличенных втрое координатах оригинала и пары соединенных звезд (с 1)
C = {
    'apprentice': ([(262, 38), (466, 67), (430, 153), (368, 216), (286, 220), (186, 258), (487, 258), (298, 295), (376, 284), (211, 330), (350, 451)],
                   [(1, 5), (5, 8), (2, 3), (3, 4), (4, 8), (6, 8), (8, 9), (9, 7), (7, 3), (10, 8), (8, 11)]),
    'atronach': ([(245, 80), (338, 92), (220, 133), (412, 157), (318, 190), (218, 233), (252, 280), (368, 285), (262, 365), (340, 360)],
                 [(1, 2), (1, 3), (3, 6), (6, 7), (7, 9), (7, 10), (2, 5), (5, 10), (2, 4), (4, 8), (8, 10)]),
    'lady': ([(316, 88), (341, 188), (241, 290), (400, 428)], [(1, 2), (2, 3), (3, 4)]),
    'lord': ([(297, 57), (322, 108), (232, 128), (396, 150), (318, 172), (228, 256), (337, 265), (238, 348), (375, 330), (222, 378), (245, 390), (285, 370), (334, 385), (368, 375)],
             [(1, 2), (3, 2), (2, 4), (2, 5), (5, 6), (6, 7), (7, 12), (12, 11), (11, 10), (10, 8), (12, 13), (13, 14), (14, 9)]),
    'lover': ([(208, 108), (248, 80), (348, 85), (378, 158), (345, 195), (272, 186), (230, 220), (190, 192), (320, 256), (366, 262), (232, 349), (318, 368), (316, 410)],
              [(1, 2), (2, 3), (3, 4), (4, 5), (1, 8), (8, 7), (7, 6), (6, 2), (9, 10), (9, 12), (12, 13), (11, 13)]),
    'mage': ([(158, 42), (272, 35), (282, 68), (335, 72), (185, 102), (140, 152), (275, 132), (335, 98), (360, 115), (522, 72), (500, 145), (442, 190),
              (105, 220), (220, 207), (275, 198), (338, 195), (355, 232), (330, 262), (195, 258), (300, 288), (272, 340), (100, 352), (168, 410), (212, 425)],
             [(1, 5), (5, 7), (7, 8), (2, 3), (3, 4), (4, 8), (8, 9), (9, 10), (10, 11), (11, 12), (12, 9), (5, 6), (6, 13), (14, 19), (19, 22), (22, 23),
              (23, 24), (24, 21), (21, 20), (20, 18), (18, 17), (17, 16), (16, 15), (15, 7), (9, 16)]),
    'ritual': ([(163, 92), (258, 45), (418, 78), (318, 226), (475, 300), (472, 385), (283, 433)], [(1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 7)]),
    'serpent': ([(352, 46), (293, 222), (168, 256), (325, 412)], [(1, 2), (2, 3), (2, 4)]),
    'shadow': ([(338, 68), (358, 182), (425, 286), (290, 402), (172, 288)], [(1, 2), (2, 3), (3, 4), (4, 5)]),
    'steed': ([(362, 68), (222, 156), (465, 140), (335, 204), (250, 262), (170, 332), (315, 308), (325, 388)],
              [(1, 2), (2, 4), (4, 3), (4, 5), (5, 6), (4, 7), (7, 8)]),
    'thief': ([(272, 50), (418, 52), (208, 110), (232, 112), (115, 138), (230, 152), (320, 135), (380, 162), (445, 178), (183, 175), (165, 208),
               (318, 200), (348, 222), (388, 226), (200, 268), (432, 250), (472, 270), (260, 312)],
              [(1, 3), (3, 6), (4, 6), (5, 6), (6, 2), (2, 9), (6, 12), (10, 6), (11, 10), (7, 8), (8, 12), (12, 15), (15, 18), (12, 13), (13, 14),
               (14, 16), (16, 17)]),
    'tower': ([(310, 22), (302, 170), (398, 145), (380, 222), (175, 315), (258, 402), (175, 445), (285, 448), (380, 450)],
              [(1, 2), (2, 8), (3, 4), (5, 6), (6, 8), (7, 9)]),
    'warrior': ([(262, 68), (200, 82), (213, 108), (167, 128), (167, 145), (200, 198), (292, 170), (337, 122), (382, 112), (422, 140), (360, 195),
                 (410, 235), (448, 230), (62, 220), (287, 260), (420, 272), (495, 283), (510, 340), (457, 355), (265, 325), (193, 350), (295, 353),
                 (335, 305), (375, 325), (427, 368), (360, 403), (423, 402), (217, 412), (178, 430)],
                [(2, 3), (2, 4), (4, 5), (5, 6), (6, 15), (1, 7), (7, 15), (1, 8), (8, 9), (9, 10), (8, 11), (11, 12), (12, 13), (13, 17), (14, 15),
                 (15, 16), (16, 17), (17, 18), (18, 19), (19, 24), (15, 20), (20, 21), (21, 28), (28, 29), (15, 23), (23, 22), (23, 26), (26, 27),
                 (27, 25), (24, 25)]),
}


def cut(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.int32)
    H, W, _ = a.shape
    mx = a.max(2)
    dark = mx < 72
    lab, n = nd.label(dark)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgc = np.median(a[np.isin(lab, list(border))], 0) if border else np.array([18, 26, 32])
    idx = range(1, n + 1)
    sizes = nd.sum(dark, lab, idx)
    near = nd.mean(np.abs(a - bgc).sum(2), lab, idx)
    keep = np.zeros(n + 1, bool)
    for k in idx:
        # фон, связанный с краем, и крупные замкнутые участки цвета фона (просветы внутри рисунка)
        if k in border or (sizes[k - 1] > W * H * 0.002 and near[k - 1] < 30):
            keep[k] = True
    R = keep[lab]
    band = nd.binary_dilation(R, iterations=2) & ~R
    al = np.full((H, W), 255.0)
    al[R] = 0
    al[band] = np.clip((mx[band] - 40) * 255 / 150, 0, 255)
    im = Image.fromarray(np.dstack([a, al]).astype(np.uint8), 'RGBA')
    ys, xs = np.where(al > 20)
    bb = (xs.min(), ys.min(), xs.max(), ys.max())
    cx, cy = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
    s = max(bb[2] - bb[0], bb[3] - bb[1]) * 1.06 / 2
    return im.crop((int(cx - s), int(cy - s), int(cx + s), int(cy + s))).resize((512, 512), Image.LANCZOS)


def sparkle(d, x, y, r, fill):
    pts = []
    for i in range(8):
        ang = i * math.pi / 4 - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.28
        pts.append((x + rr * math.cos(ang), y + rr * math.sin(ang)))
    d.polygon(pts, fill=fill)


def stars(im, name):
    P, E = C[name]
    xs, ys = [p[0] for p in P], [p[1] for p in P]
    bw, bh = max(xs) - min(xs), max(ys) - min(ys)
    al = np.asarray(im)[..., 3]
    yy, xx = np.where(al > 40)
    fb = (xx.min(), yy.min(), xx.max(), yy.max())
    fw, fh = fb[2] - fb[0], fb[3] - fb[1]
    k = min(fw * 0.84 / bw, fh * 0.84 / bh)
    ox = (fb[0] + fb[2]) / 2 - (min(xs) + bw / 2) * k
    oy = (fb[1] + fb[3]) / 2 - (min(ys) + bh / 2) * k
    Q = [(x * k + ox, y * k + oy) for x, y in P]
    S = 4  # рисуем крупнее и сжимаем — ровные края
    big = lambda: Image.new('RGBA', (512 * S, 512 * S), (0, 0, 0, 0))
    glow, line, dots = big(), big(), big()
    dg, dl, dd = ImageDraw.Draw(glow), ImageDraw.Draw(line), ImageDraw.Draw(dots)
    for i, j in E:
        (x1, y1), (x2, y2) = Q[i - 1], Q[j - 1]
        seg = [(x1 * S, y1 * S), (x2 * S, y2 * S)]
        dg.line(seg, fill=(18, 26, 32, 200), width=6 * S)
        dl.line(seg, fill=(232, 247, 251, 200), width=int(3 * S))
    for x, y in Q:
        dg.ellipse([(x - 11) * S, (y - 11) * S, (x + 11) * S, (y + 11) * S], fill=(18, 26, 32, 200))
        dd.ellipse([(x - 13) * S, (y - 13) * S, (x + 13) * S, (y + 13) * S], fill=(127, 211, 227, 80))
        sparkle(dd, x * S, y * S, 16 * S, (232, 247, 251, 255))
        dd.ellipse([(x - 3.4) * S, (y - 3.4) * S, (x + 3.4) * S, (y + 3.4) * S], fill=(255, 255, 255, 255))
    out = im.copy()
    for layer, blur in ((glow, 2), (line, 0), (dots, 0)):
        L = layer.resize((512, 512), Image.LANCZOS)
        if blur:
            L = L.filter(ImageFilter.GaussianBlur(blur))
        out = Image.alpha_composite(out, L)
    return out


def main(src):
    n = 0
    for folder, dest in DEST.items():
        for f in sorted(glob.glob(os.path.join(src, folder, '*.png'))):
            name = os.path.splitext(os.path.basename(f))[0]
            im = cut(f)
            if folder == 'fom2-signs' and name in C:
                im = stars(im, name)
            dst = os.path.join(ROOT, dest, name + '.webp')
            im.save(dst, 'WEBP', quality=88, method=6)
            n += 1
            print(folder, name, os.path.getsize(dst) // 1024, 'KB')
    print('готово:', n)


if __name__ == '__main__':
    main(sys.argv[1])

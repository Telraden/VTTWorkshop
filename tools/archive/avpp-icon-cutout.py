# Эмблемы класса и расы АвПП без фона для левой колонки листа: однотонный фон картинки (темно-синий у классов,
# почти черный у рас) убирается заливкой от краев с мягкой границей. Исходники не меняются; результат —
# app/systems/avpp/art/classes-cut/*.webp и races-cut/*.webp (RGBA). Запуск: py tools/avpp-icon-cutout.py
import os
from collections import deque
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'systems', 'avpp', 'art')
T_IN, T_OUT = 22, 48  # расстояние цвета от фона: до T_IN — фон, до T_OUT — полупрозрачный край


def cut(src, dst):
    im = Image.open(src).convert('RGB')
    w, h = im.size
    px = im.load()
    # цвет фона — среднее по углам
    cs = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    bg = tuple(sum(c[i] for c in cs) // 4 for i in range(3))
    dist = lambda c: max(abs(c[0] - bg[0]), abs(c[1] - bg[1]), abs(c[2] - bg[2]))
    a = Image.new('L', (w, h), 255)
    al = a.load()
    seen = bytearray(w * h)
    q = deque((x, y) for x in range(w) for y in (0, h - 1))
    q.extend((x, y) for y in range(h) for x in (0, w - 1))
    while q:
        x, y = q.popleft()
        if seen[y * w + x]:
            continue
        seen[y * w + x] = 1
        d = dist(px[x, y])
        if d >= T_OUT:
            continue
        al[x, y] = 0 if d <= T_IN else int(255 * (d - T_IN) / (T_OUT - T_IN))
        if d > T_IN:
            continue  # край: дальше не идем
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx]:
                q.append((nx, ny))
    a = a.filter(ImageFilter.GaussianBlur(0.6))
    out = im.convert('RGBA')
    out.putalpha(a)
    out.save(dst, 'WEBP', quality=92, method=6)


for sub in ('classes', 'races'):
    src_dir, dst_dir = os.path.join(ROOT, sub), os.path.join(ROOT, sub + '-cut')
    os.makedirs(dst_dir, exist_ok=True)
    n = 0
    for f in sorted(os.listdir(src_dir)):
        if f.endswith('.webp'):
            cut(os.path.join(src_dir, f), os.path.join(dst_dir, f))
            n += 1
    print(sub, n)

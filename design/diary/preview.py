"""Превью: пример листа персонажа в каждом стиле и проверка плитки страниц. py design/diary/preview.py"""
import os
from PIL import Image, ImageDraw, ImageFont
H = os.path.dirname(os.path.abspath(__file__)); O = os.path.join(H, 'out')
F = 'C:/Windows/Fonts/georgia.ttf'; FB = 'C:/Windows/Fonts/georgiab.ttf'
def f(s, b=False): return ImageFont.truetype(FB if b else F, s)
def im(*p): return Image.open(os.path.join(O, *p)).convert('RGBA')
def fit(img, w=None, h=None):
    if w and h: return img.resize((w, h), Image.LANCZOS)
    r = (w / img.width) if w else (h / img.height)
    return img.resize((max(1, round(img.width * r)), max(1, round(img.height * r))), Image.LANCZOS)
INK = {'A': (52, 34, 20), 'B': (18, 34, 58), 'C': (34, 36, 40)}
HEAD = {'A': (240, 225, 195), 'B': (225, 238, 245), 'C': (40, 42, 46)}
def sheet(st, W=640, Hh=860):
    pg = im(st, 'page-lined.png' if st == 'A' else 'page.png').resize((512, 512), Image.LANCZOS)
    c = Image.new('RGBA', (W, Hh))
    for x in range(0, W, 512):
        for y in range(0, Hh, 512): c.paste(pg, (x, y))
    if st == 'A':
        c.alpha_composite(fit(im('A', 'stains.png'), W, Hh))
    d = ImageDraw.Draw(c); ink = INK[st]
    cs = 90
    for n, (x, y) in {'tl': (0, 0), 'tr': (W - cs, 0), 'bl': (0, Hh - cs), 'br': (W - cs, Hh - cs)}.items():
        c.alpha_composite(fit(im(st, 'decor', f'corner-{n}.png'), cs, cs), (x, y))
    # закладки справа
    for i, t in enumerate(['tab-1', 'tab-2', 'tab-3']):
        tb = im(st, 'kit', t + '.png')
        if tb.height > tb.width: tb = tb.rotate(90, expand=True)
        tb = fit(tb, h=40)
        tb = tb.crop((0, 0, min(tb.width, 140), tb.height))
        c.alpha_composite(tb, (W - tb.width + 20, 140 + i * 54))
    rib = 'ribbon' if st != 'C' else None
    if rib: c.alpha_composite(fit(im(st, 'decor', rib + '.png'), h=180), (W - 150, -20))
    if st == 'C':
        c.alpha_composite(fit(im('C', 'decor', 'tape.png'), w=150).rotate(-12, expand=True), (W - 190, 10))
    d.text((60, 60), 'Тарен Вейл', font=f(36, True), fill=ink)
    d.text((62, 104), 'Человек, следопыт · 150 очков', font=f(18), fill=ink)
    hd = fit(im(st, 'kit', 'header.png'), w=420, h=58)
    c.alpha_composite(hd, (60, 150)); d.text((60 + 210, 179), 'Характеристики', font=f(22, True), fill=HEAD[st], anchor='mm')
    md = fit(im(st, 'kit', 'medallion.png'), 92, 92)
    for i, (k, v) in enumerate([('СЛ', '11'), ('ЛВ', '13'), ('ИН', '12'), ('ЗД', '10')]):
        x = 60 + i * 110
        c.alpha_composite(md, (x, 225))
        col = (235, 240, 245) if st == 'B' else ink
        d.text((x + 46, 271), v, font=f(30, True), fill=col, anchor='mm')
        d.text((x + 46, 330), k, font=f(17, True), fill=ink, anchor='mm')
    fw = fit(im(st, 'kit', 'field-wide.png'), 400, 64); fs = fit(im(st, 'kit', 'field-square.png'), 64, 64)
    rows = [('Скрытность', 'ЛВ-1', '14'), ('Выживание', 'ИН', '13'), ('Лук', 'ЛВ-1', '15')]
    hd2 = (60, 380); c.alpha_composite(hd, hd2); d.text((hd2[0] + 210, hd2[1] + 29), 'Навыки', font=f(22, True), fill=HEAD[st], anchor='mm')
    for i, (n, b, v) in enumerate(rows):
        y = 455 + i * 76
        c.alpha_composite(fw, (60, y)); c.alpha_composite(fs, (470, y))
        col = ink
        d.text((84, y + 32), n, font=f(21), fill=col, anchor='lm'); d.text((440, y + 32), b, font=f(17), fill=col, anchor='rm')
        d.text((502, y + 32), v, font=f(24, True), fill=col, anchor='mm')
    ck0 = fit(im(st, 'kit', 'check-off.png'), 30, 30); ck1 = fit(im(st, 'kit', 'check-on.png'), 30, 30)
    for i, (on, t) in enumerate([(1, 'Знакомая местность'), (0, 'Ночное зрение')]):
        y = 760 + i * 42; c.alpha_composite(ck1 if on else ck0, (64, y)); d.text((104, y + 15), t, font=f(19), fill=ink, anchor='lm')
    dv = fit(im(st, 'decor', 'divider-long.png'), w=440); c.alpha_composite(dv, ((W - dv.width) // 2, 700 - dv.height // 2))
    return c
row = [sheet(s) for s in 'ABC']
out = Image.new('RGB', (3 * 640 + 4 * 20, 860 + 40), (22, 26, 32))
for i, s in enumerate(row): out.paste(s, (20 + i * 660, 20), s)
out.save(os.path.join(H, 'preview-sheets.png'))
# плитка 2x2 уменьшенных страниц
pages = [('A', 'page.png'), ('A', 'page-lined.png'), ('B', 'page.png'), ('C', 'page.png')]
t = Image.new('RGB', (4 * 520 + 20, 540), (22, 26, 32))
for k, (st, p) in enumerate(pages):
    pg = im(st, p).resize((256, 256), Image.LANCZOS).convert('RGB')
    for x in (0, 256):
        for y in (0, 256): t.paste(pg, (20 + k * 520 + x, 20 + y))
t.save(os.path.join(H, 'preview-tiles.png'))

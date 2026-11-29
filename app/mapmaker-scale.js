import { esc, numRu } from './util.js';
// Картограф: масштаб. Линейка масштаба и роза ветров (предметы карты, рисуются в SVG карты),
// печать в масштабе: раскладка карты по листам с нахлестом, метки совмещения, номера листов, проверочный квадрат.
// VTT Workshop © Sardor Isakhodjaev

// число по-русски: запятая, без лишних нулей
const fmtNum = v => numRu(v);
const FONT = `font-family="Roboto, 'Segoe UI', sans-serif"`;

// ---------- линейка масштаба ----------
// делений столько, чтобы каждое было целым числом клеток (не больше 10)
const segsOf = cells => (cells <= 10 ? cells : [10, 8, 6, 5, 4, 3, 2].find(n => cells % n === 0) || 1);
// it: { x, y — левый край, cells — длина в клетках, k — крупность полосы и подписей }; u: { v — сколько в клетке, n — единица }
function scaleBarSVG(it, m, u, col, fill, id = '') {
  const cells = Math.max(1, Math.round(it.cells || 5)),
    n = segsOf(cells),
    len = cells * m.cell,
    K = Math.max(0.25, Number(it.k) || 1),
    hb = m.cell * 0.2 * K,
    fs = Math.max(10, m.cell * 0.4 * K),
    seg = len / n,
    total = u.v ? `${fmtNum(cells * u.v)} ${u.n}` : `${cells} кл.`,
    text = (x, s, a) =>
      `<text x="${x.toFixed(1)}" y="${(hb + fs * 1.15).toFixed(1)}" text-anchor="${a}" ${FONT} font-size="${fs.toFixed(1)}" font-weight="600" fill="${col}" stroke="${fill}" stroke-width="${(fs / 5).toFixed(1)}" paint-order="stroke">${esc(s)}</text>`;
  let bars = '';
  for (let k = 0; k < n; k++)
    bars += `<rect x="${(k * seg).toFixed(1)}" y="0" width="${seg.toFixed(1)}" height="${hb.toFixed(1)}" fill="${k % 2 ? fill : col}"/>`;
  return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)})">${bars}<rect width="${len.toFixed(1)}" height="${hb.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${Math.max(1, hb / 6).toFixed(1)}"/>${text(0, '0', 'start')}${text(len, total, 'end')}</g>`;
}

// ---------- роза ветров ----------
const COMPASS = { arrow: 'Стрелка', rose: 'Роза ветров', sea: 'Морская' };
const polar = (a, r) => [Math.sin(a) * r, -Math.cos(a) * r]; // угол от севера по часовой
const pt = p => p.map(v => v.toFixed(1)).join(' ');
// луч звезды: две половины (светлая и темная), как объем
function ray(a, len, w, col, fill) {
  const tip = polar(a, len),
    l = polar(a - Math.PI / 4, w),
    r = polar(a + Math.PI / 4, w);
  return `<path d="M0 0 L${pt(tip)} L${pt(l)} Z" fill="${fill}" stroke="${col}" stroke-width="${(len / 40).toFixed(2)}" stroke-linejoin="round"/><path d="M0 0 L${pt(tip)} L${pt(r)} Z" fill="${col}" stroke="${col}" stroke-width="${(len / 40).toFixed(2)}" stroke-linejoin="round"/>`;
}
// буквы сторон света: С, В, Ю, З (или только С)
function letters(R, fs, col, fill, only) {
  return ['С', 'В', 'Ю', 'З']
    .slice(0, only ? 1 : 4)
    .map((s, i) => {
      const [x, y] = polar((i * Math.PI) / 2, R);
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" ${FONT} font-size="${fs.toFixed(1)}" font-weight="700" fill="${col}" stroke="${fill}" stroke-width="${(fs / 6).toFixed(1)}" paint-order="stroke">${s}</text>`;
    })
    .join('');
}
// it: { x, y — середина, size, style (arrow|rose|sea), rot }
function compassSVG(it, col, fill, id = '') {
  const R = (it.size || 120) / 2,
    sw = (R / 30).toFixed(2);
  let body = '';
  if (it.style === 'rose') {
    body += `<circle r="${(R * 0.5).toFixed(1)}" fill="none" stroke="${col}" stroke-width="${sw}"/>`;
    for (let k = 0; k < 8; k++) body += ray((k * Math.PI) / 4, k % 2 ? R * 0.45 : R * 0.78, R * 0.11, col, fill);
    body += letters(R * 0.9, R * 0.2, col, fill);
  } else if (it.style === 'sea') {
    let ticks = '';
    for (let k = 0; k < 72; k++) {
      const a = (k * Math.PI) / 36,
        r2 = k % 9 === 0 ? R * 0.6 : k % 3 === 0 ? R * 0.66 : R * 0.7;
      ticks += `M${pt(polar(a, R * 0.74))} L${pt(polar(a, r2))}`;
    }
    body += `<circle r="${(R * 0.74).toFixed(1)}" fill="${fill}" fill-opacity=".55" stroke="${col}" stroke-width="${sw}"/><circle r="${(R * 0.6).toFixed(1)}" fill="none" stroke="${col}" stroke-width="${(R / 60).toFixed(2)}"/><path d="${ticks}" stroke="${col}" stroke-width="${(R / 70).toFixed(2)}"/>`;
    for (let k = 0; k < 16; k++) body += ray((k * Math.PI) / 8, k % 4 === 0 ? R * 0.72 : k % 2 ? R * 0.3 : R * 0.5, R * 0.06, col, fill);
    body += letters(R * 0.88, R * 0.17, col, fill);
  } else {
    body += `<circle r="${(R * 0.62).toFixed(1)}" fill="${fill}" fill-opacity=".5" stroke="${col}" stroke-width="${sw}"/>`;
    body += `<path d="M0 ${-R * 0.78} L${R * 0.2} 0 L${-R * 0.2} 0 Z" fill="${col}"/><path d="M0 ${R * 0.78} L${R * 0.2} 0 L${-R * 0.2} 0 Z" fill="${fill}" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    body += letters(R * 0.92, R * 0.24, col, fill, true);
  }
  return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)}) rotate(${it.rot || 0})">${body}</g>`;
}

// ---------- печать в масштабе ----------
const PAPER = { a4: ['A4', 210, 297], letter: ['Letter', 215.9, 279.4] };
const MARGIN = 8; // поле листа, мм: в него не печатается карта, там метки и подпись
// раскладка: W×H — печатаемая часть карты в мм, ox, oy — ее сдвиг от угла карты, MW×MH — вся карта в мм;
// лист с полями; соседние листы заходят друг на друга на overlap мм
function printPlan({ W, H, ox = 0, oy = 0, MW = W, MH = H, paper = 'a4', land = false, overlap = 10 }) {
  const [name, a, b] = PAPER[paper] || PAPER.a4,
    pw = land ? b : a,
    ph = land ? a : b,
    aw = pw - 2 * MARGIN,
    ah = ph - 2 * MARGIN,
    ov = Math.max(0, Math.min(overlap, Math.min(aw, ah) / 3)),
    n = (len, area) => (len <= area ? 1 : Math.ceil((len - ov) / (area - ov))),
    cols = n(W, aw),
    rows = n(H, ah),
    pages = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pages.push({ c, r, x: c * (aw - ov), y: r * (ah - ov) });
  return { name, land, pw, ph, aw, ah, ov, W, H, ox, oy, MW, MH, cols, rows, pages };
}
// лист карты: участок картинки, метки углов (по ним резать), пунктир нахлеста (сюда кладется край соседа), подпись
function sheetHTML(url, P, pg, i, cellMm) {
  const m = MARGIN,
    { pw, ph, aw, ah, ov } = P,
    num = (c, r) => r * P.cols + c + 2, // первый лист — сборка
    right = pg.c < P.cols - 1,
    down = pg.r < P.rows - 1,
    L = (x1, y1, x2, y2, ex = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${ex}/>`;
  let marks = '';
  // углы участка: короткие линии в полях
  for (const [x, y, sx, sy] of [
    [m, m, -1, -1],
    [m + aw, m, 1, -1],
    [m, m + ah, -1, 1],
    [m + aw, m + ah, 1, 1],
  ])
    marks += L(x + sx * 1, y, x + sx * 6, y) + L(x, y + sy * 1, x, y + sy * 6);
  const dash = ' stroke-dasharray="2 1.5"';
  if (right && ov)
    marks += L(m + aw - ov, m - 5, m + aw - ov, m + ah + 5, dash) + cross(m + aw - ov, m - 3) + cross(m + aw - ov, m + ah + 3);
  if (down && ov)
    marks += L(m - 5, m + ah - ov, m + aw + 5, m + ah - ov, dash) + cross(m - 3, m + ah - ov) + cross(m + aw + 3, m + ah - ov);
  const next = [right ? `справа лист ${num(pg.c + 1, pg.r)}` : '', down ? `снизу лист ${num(pg.c, pg.r + 1)}` : '']
    .filter(Boolean)
    .join(', ');
  return `<section class="mmp-page" style="width:${pw}mm;height:${ph}mm">
<div class="mmp-area" style="left:${m}mm;top:${m}mm;width:${aw}mm;height:${ah}mm"><img src="${url}" alt="" style="left:${-pg.x - P.ox}mm;top:${-pg.y - P.oy}mm;width:${P.MW}mm;height:${P.MH}mm"></div>
<svg class="mmp-marks" viewBox="0 0 ${pw} ${ph}" style="width:${pw}mm;height:${ph}mm" fill="none" stroke="#0e1a20" stroke-width=".25">${marks}</svg>
<div class="mmp-lab"><span>Лист ${i + 2} из ${P.pages.length + 1} · ряд ${pg.r + 1}, столбец ${pg.c + 1}${next ? ' · ' + next : ''}</span><span>клетка ${fmtNum(cellMm)} мм${ov && (right || down) ? ' · пунктир — край соседнего листа' : ''}</span></div></section>`;
}
const cross = (x, y) => `<path d="M${x - 2} ${y} H${x + 2} M${x} ${y - 2} V${y + 2}"/>`;
// первый лист: как собрать, проверка масштаба (квадрат в клетку и отрезок 10 см), схема листов, ключ комнат
function coverHTML(url, P, info) {
  const s = info.cellMm,
    k = Math.min(150 / P.W, 110 / P.H),
    plan = P.pages
      .map(
        (pg, i) =>
          `<rect x="${pg.x + P.ox}" y="${pg.y + P.oy}" width="${Math.min(P.aw, P.W - pg.x)}" height="${Math.min(P.ah, P.H - pg.y)}" fill="#5aa9d6" fill-opacity=".12" stroke="#123047" stroke-width="${0.6 / k}"/><text x="${pg.x + P.ox + 4 / k}" y="${pg.y + P.oy + 9 / k}" font-size="${7 / k}" font-weight="700" fill="#123047">${i + 2}</text>`
      )
      .join(''),
    ticks = Array.from({ length: 11 }, (_, i) => `<line x1="${i * 10}" y1="0" x2="${i * 10}" y2="${i % 5 ? 2 : 3.5}"/>`).join('');
  return `<section class="mmp-page mmp-cover" style="width:${P.pw}mm;height:${P.ph}mm">
<h1>${esc(info.title)}</h1>
<p>Клетка — ${fmtNum(s)} мм${info.inch ? ' (1 дюйм)' : ''}. Листов с картой: ${P.pages.length} (${P.cols} × ${P.rows}), бумага ${P.name}${P.land ? ', альбомная' : ''}${P.ov && P.pages.length > 1 ? `, нахлест ${fmtNum(P.ov)} мм` : ''}.</p>
<p>Печатай в масштабе 100% («Фактический размер»), без «Вписать в страницу». Потом проверь линейкой квадрат и отрезок ниже. Лист обрезай по меткам углов и клади на соседа до пунктира.</p>
<div class="mmp-test"><svg viewBox="-1 -1 ${s + 2} ${s + 2}" style="width:${s + 2}mm;height:${s + 2}mm" fill="none" stroke="#0e1a20" stroke-width=".3"><rect width="${s}" height="${s}"/></svg><span>Квадрат — одна клетка: ${fmtNum(s)} × ${fmtNum(s)} мм</span></div>
<div class="mmp-test"><svg viewBox="-1 -1 102 5" style="width:102mm;height:5mm" fill="none" stroke="#0e1a20" stroke-width=".3"><line x1="0" y1="0" x2="100" y2="0"/>${ticks}</svg><span>Отрезок — 10 см</span></div>
<svg class="mmp-plan" viewBox="${P.ox} ${P.oy} ${P.W} ${P.H}" style="width:${P.W * k}mm;height:${P.H * k}mm"><image href="${url}" width="${P.MW}" height="${P.MH}"/>${plan}</svg></section>`;
}
// ключ комнат для ведущего — в конце, обычным текстом (длинный ключ переходит на следующие листы)
const keyHTML = (title, legend) =>
  legend && legend.length
    ? `<section class="mmp-keys"><h2>${esc(title)}: ключ</h2><ol>${legend.map(([n, t]) => `<li value="${n}">${esc(t || '—')}</li>`).join('')}</ol></section>`
    : '';
// вся печать: сборка, листы карты, ключ. url — картинка карты (SVG), info: { title, cellMm, inch, legend: [[номер, заметка]] }
function printHTML(url, P, info) {
  return (
    coverHTML(url, P, info) + P.pages.map((pg, i) => sheetHTML(url, P, pg, i, info.cellMm)).join('') + keyHTML(info.title, info.legend)
  );
}

export { fmtNum, scaleBarSVG, COMPASS, compassSVG, PAPER, printPlan, printHTML };

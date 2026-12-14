import { G$, reg } from './reg.js';
import { HTM, $, askText, esc, icon, imgX, toast, uid, askOk } from './util.js';
import { Lore } from './lore.js';
import { Cut } from './tokens-cut.js';
import { makeMinis } from './tokens-minis.js';
import { Chars } from './data-io.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Tokens: () => Tokens });
// Мастерская токенов (по мотивам Token Stamp): картинка в круге, квадрате или шестиугольнике, сдвиг, масштаб и поворот,
// фон, рамка (готовые стили или своя PNG), подпись, выгрузка PNG, токен персонажу, своя библиотека токенов.
// Части: удаление фона — tokens-cut.js, бумажные фигурки — tokens-minis.js, пакетная обработка — здесь (runBatch).
// VTT Workshop © Sardor Isakhodjaev
const Tokens = (() => {
  const SZ = 512,
    RINGS = [
      ['none', 'Без рамки'],
      ['simple', 'Простая'],
      ['double', 'Двойная'],
      ['metal', 'Металл'],
      ['dots', 'Точки'],
      ['notch', 'С засечками'],
      ['runes', 'Деления'],
      ['glow', 'Свечение'],
      ['custom', 'Готовая или своя PNG'],
    ];
  // готовые рамки (набор v2: assets/frames/<circle|square|hex|oct|dodec|wave>/<id>.webp, 2048×2048, прозрачные центр и фон; миниатюры — в thumb); мотивы свои, гербы игр не копировались
  const FRAMES = [
    ['wc-warrior', 'Воин', 'Warcraft'],
    ['wc-paladin', 'Паладин', 'Warcraft'],
    ['wc-hunter', 'Охотник', 'Warcraft'],
    ['wc-rogue', 'Разбойник', 'Warcraft'],
    ['wc-priest', 'Жрец', 'Warcraft'],
    ['wc-deathknight', 'Рыцарь смерти', 'Warcraft'],
    ['wc-shaman', 'Шаман', 'Warcraft'],
    ['wc-mage', 'Маг', 'Warcraft'],
    ['wc-warlock', 'Чернокнижник', 'Warcraft'],
    ['wc-monk', 'Монах', 'Warcraft'],
    ['wc-druid', 'Друид', 'Warcraft'],
    ['wc-demonhunter', 'Охотник на демонов', 'Warcraft'],
    ['wc-evoker', 'Пробудитель', 'Warcraft'],
    ['mw-hlaalu', 'Дом Хлаалу', 'Морровинд'],
    ['mw-redoran', 'Дом Редоран', 'Морровинд'],
    ['mw-telvanni', 'Дом Телванни', 'Морровинд'],
    ['mw-temple', 'Храм Трибунала', 'Морровинд'],
    ['mw-imperial', 'Империя', 'Морровинд'],
    ['mw-sixthhouse', 'Шестой Дом', 'Морровинд'],
    ['mw-ashlanders', 'Эшлендеры', 'Морровинд'],
    ['mw-daedric', 'Даэдра', 'Морровинд'],
    ['dn-barbarian', 'Варвар', 'D&D 5.5e'],
    ['gu-cyber', 'Киберпанк', 'GURPS'],
    ['gu-fantasy', 'Фэнтези', 'GURPS'],
    ['gu-horror', 'Ужасы', 'GURPS'],
    ['gu-martial', 'Боевые искусства', 'GURPS'],
    ['gu-modern', 'Современность', 'GURPS'],
    ['gu-postapoc', 'Постапокалипсис', 'GURPS'],
    ['gu-space', 'Космос', 'GURPS'],
    ['gu-steampunk', 'Паропанк', 'GURPS'],
    ['dn-bard', 'Бард', 'D&D 5.5e'],
    ['dn-cleric', 'Жрец', 'D&D 5.5e'],
    ['dn-druid', 'Друид', 'D&D 5.5e'],
    ['dn-fighter', 'Воин', 'D&D 5.5e'],
    ['dn-monk', 'Монах', 'D&D 5.5e'],
    ['dn-paladin', 'Паладин', 'D&D 5.5e'],
    ['dn-ranger', 'Следопыт', 'D&D 5.5e'],
    ['dn-rogue', 'Плут', 'D&D 5.5e'],
    ['dn-sorcerer', 'Чародей', 'D&D 5.5e'],
    ['dn-warlock', 'Колдун', 'D&D 5.5e'],
    ['dn-wizard', 'Волшебник', 'D&D 5.5e'],
    ['gen-boss', 'Главный противник', 'Общие'],
    ['gen-ice', 'Лед', 'Общие'],
    ['gen-steel', 'Простая сталь', 'Общие'],
    ['gen-stone', 'Камень', 'Общие'],
    ['pf-alchemist', 'Алхимик', 'PF2e'],
    ['pf-arcane', 'Арканная магия', 'PF2e'],
    ['pf-champion', 'Чемпион', 'PF2e'],
    ['pf-divine', 'Божественная магия', 'PF2e'],
    ['pf-investigator', 'Сыщик', 'PF2e'],
    ['pf-occult', 'Оккультная магия', 'PF2e'],
    ['pf-oracle', 'Оракул', 'PF2e'],
    ['pf-primal', 'Природная магия', 'PF2e'],
    ['pf-swashbuckler', 'Фехтовальщик', 'PF2e'],
    ['pf-witch', 'Ведьма', 'PF2e'],
  ];
  const frameUrl = id => `assets/frames/${['circle', 'hex', 'oct', 'dodec', 'wave'].includes(st.shape) ? st.shape : 'square'}/${id}.webp`;
  let frGrp = '',
    frQ = '';
  // свернутые группы рамок помнятся между запусками (только у этого пользователя)
  const FRK = 'vtt:tkFrClosed';
  const frClosed = (() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(FRK) || '[]'));
    } catch (e) {
      return new Set();
    }
  })();
  document.addEventListener(
    'toggle',
    e => {
      const d = e.target;
      if (!d.matches || !d.matches('.tk-frd') || frQ.trim()) return;
      if (d.open) frClosed.delete(d.dataset.tfd);
      else frClosed.add(d.dataset.tfd);
      try {
        localStorage.setItem(FRK, JSON.stringify([...frClosed]));
      } catch (er) {
        /* хранилище недоступно: просто не запомнится */
      }
    },
    true
  );
  // галерея рамок: группы, поиск по названию; вид рамки (круг или квадрат) берется по форме токена
  const frameGal = () => {
    const q = frQ.trim().toLowerCase(),
      L = FRAMES.filter(f => (!frGrp || f[2] === frGrp) && (!q || f[1].toLowerCase().includes(q)));
    const grp = [...new Set(FRAMES.map(f => f[2]))];
    return HTM`<div class="tk-fr"><div class="row gap">${[['', 'Все'], ...grp.map(g => [g, g])]
      .map(
        ([k, n]) =>
          `<button type="button" class="pal-i${frGrp === k ? ' on' : ''}" data-tfg="${esc(k)}">${esc(n)} <small>${k ? FRAMES.filter(f => f[2] === k).length : FRAMES.length}</small></button>`
      )
      .join('')}<input type="search" class="small" data-tfq="1" placeholder="Поиск рамки" value="${esc(frQ)}">\
      <button type="button" class="btn ghost sm" data-tka="frame">Свой PNG</button></div>${
        (frGrp ? [frGrp] : grp)
          .map(g => {
            const R = L.filter(f => f[2] === g);
            // при поиске группы раскрыты, иначе — как оставил пользователь
            return R.length
              ? HTM`<details class="tk-frd" data-tfd="${esc(g)}"${q || !frClosed.has(g) ? ' open' : ''}><summary>${esc(g)} <small>${R.length}</small></summary><div class="tk-frg">${R.map(
                  f =>
                    `<button type="button" class="tk-fri${st.frame === frameUrl(f[0]) ? ' on' : ''}" data-tfr="${f[0]}" data-tip="${esc(f[1])}"><img src="${frameUrl(f[0]).replace('assets/frames/', 'assets/frames/thumb/')}" alt="" loading="lazy"><span>${esc(f[1])}</span></button>`
                ).join('')}</div></details>`
              : '';
          })
          .join('') || '<p class="muted">Ничего не нашлось</p>'
      }</div>`;
  };
  const SHAPES = [
    ['circle', 'Круг'],
    ['square', 'Квадрат'],
    ['hex', 'Шестиугольник'],
    ['oct', 'Восьмиугольник'],
    ['dodec', 'Двенадцатиугольник'],
    ['wave', 'Волна'],
  ];
  const PRESETS = [
    ['#34d6c8', '#0b3b48'],
    ['#c9d4dc', '#5b6b78'],
    ['#4a8fe7', '#0d2240'],
    ['#7ad1ff', '#1f4f6b'],
    ['#9b8cff', '#2a2160'],
    ['#5fd4e6', '#0f3a44'],
    ['#4cc98a', '#123d2a'],
    ['#e6edf2', '#1b232b'],
  ];
  const def = () => ({
    src: '',
    zoom: 1,
    x: 0,
    y: 0,
    rot: 0,
    flip: false,
    shape: 'circle',
    bg: 'color',
    bg1: '#0b1a22',
    bg2: '#123543',
    ring: 'metal',
    c1: '#34d6c8',
    c2: '#0b3b48',
    rw: 34,
    frame: '',
    label: '',
    lc: '#e6f6f4',
    lf: '', // шрифт подписи: '' — Roboto (шрифт приложения по умолчанию)
    size: 512,
    name: '',
    ro: 1,
    ov: '#4a8fe7',
    oo: 0,
    frot: 0, // поворот рамки вместе с формой, градусы; у прежних токенов поля нет — 0
  });
  let st = def(),
    root = null,
    cv = null,
    imgs = {},
    lib = [],
    minis = null;
  const im = src => {
    if (!src) return null;
    if (!imgs[src]) {
      const i = imgX();
      i.onload = () => render();
      i.src = src;
      imgs[src] = i;
    }
    return imgs[src].complete && imgs[src].naturalWidth ? imgs[src] : null;
  };
  // то же, но с ожиданием загрузки: пакету нужно, чтобы картинка была готова до рисования
  function imgReady(src) {
    if (!src || im(src)) return Promise.resolve();
    if (imgs[src].complete) return Promise.reject(new Error('картинка не открылась'));
    return new Promise((res, rej) => {
      imgs[src].addEventListener('load', res, { once: true });
      imgs[src].addEventListener('error', rej, { once: true });
    });
  }
  function path(g, s, r, c = SZ / 2) {
    g.beginPath();
    if (s === 'circle') g.arc(c, c, r, 0, Math.PI * 2);
    else if (s === 'square') {
      const k = r * 0.18,
        a = c - r,
        b = c + r;
      g.moveTo(a + k, a);
      g.arcTo(b, a, b, b, k);
      g.arcTo(b, b, a, b, k);
      g.arcTo(a, b, a, a, k);
      g.arcTo(a, a, b, a, k);
    } else if (s === 'wave') {
      for (let i = 0; i <= 360; i++) {
        const t = (i * Math.PI) / 180,
          rr = r * (1 - (0.035 * (1 + Math.cos(t * 16))) / 2);
        g[i ? 'lineTo' : 'moveTo'](c + rr * Math.cos(t), c + rr * Math.sin(t));
      }
    } else {
      const n = { hex: 6, oct: 8, dodec: 12 }[s] || 6;
      for (let i = 0; i < n; i++) {
        const t = Math.PI / n + (i * 2 * Math.PI) / n;
        g[i ? 'lineTo' : 'moveTo'](c + r * Math.cos(t), c + r * Math.sin(t));
      }
    }
    g.closePath();
  }
  // поворот рамки: форма и рамка вертятся вокруг центра. Многоугольники, круг и волна вписаны в круг радиуса r —
  // в любом повороте остаются в холсте. Квадрат углами выходит за край, поэтому на время поворота уменьшается
  // так, чтобы повернутый квадрат со скругленными углами влез в прежний размер. Картинку рамки (готовую или свою)
  // уменьшаем по ее непрозрачной части: дальняя точка от центра (frameReach) или угол квадрата — что ближе.
  function frameReach(I) {
    if (I._reach == null) {
      const n = 128,
        c = document.createElement('canvas');
      c.width = c.height = n;
      const g = c.getContext('2d');
      g.drawImage(I, 0, 0, n, n);
      let m = 0;
      try {
        const d = g.getImageData(0, 0, n, n).data;
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++)
            if (d[(y * n + x) * 4 + 3]) m = Math.max(m, (Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) + 1) / (n / 2)); // +1: край пикселя и сглаживание
      } catch (e) {
        m = Math.SQRT2; // пиксели не читаются: считаем, что рамка занимает весь квадрат
      }
      I._reach = m;
    }
    return I._reach;
  }
  function frameFit(S, I) {
    const a = ((Number(S.frot) || 0) * Math.PI) / 180;
    if (!a) return { a: 0, k: 1 };
    const e = Math.abs(Math.cos(a)) + Math.abs(Math.sin(a));
    if (I) return { a, k: 1 / Math.max(1, Math.min(frameReach(I), e)) };
    if (S.shape !== 'square') return { a, k: 1 };
    return { a, k: 1 / (0.82 * e + 0.18) }; // угол скруглен на 0.18 радиуса (path)
  }
  function frameTf(g, F) {
    if (!F.a) return;
    g.translate(SZ / 2, SZ / 2);
    g.rotate(F.a);
    g.scale(F.k, F.k);
    g.translate(-SZ / 2, -SZ / 2);
  }
  // координаты рисунка — в поле 512×512; при выгрузке холст масштабируется до нужного размера
  function paint(g, S = st) {
    const R = SZ / 2 - 6,
      w = S.ring === 'none' || S.ring === 'custom' ? 0 : S.rw,
      inner = R - w * 0.5;
    g.clearRect(0, 0, SZ, SZ);
    g.save();
    {
      // контур обрезки строится в повернутых координатах, а картинка и фон рисуются уже в обычных
      const m = g.getTransform();
      frameTf(g, frameFit(S, S.ring === 'custom' ? im(S.frame) : null));
      path(g, S.shape, inner);
      g.setTransform(m);
    }
    g.clip();
    if (S.bg !== 'none') {
      if (S.bg === 'gradient') {
        const gr = g.createRadialGradient(SZ / 2, SZ * 0.4, 10, SZ / 2, SZ / 2, R);
        gr.addColorStop(0, S.bg2);
        gr.addColorStop(1, S.bg1);
        g.fillStyle = gr;
      } else g.fillStyle = S.bg1;
      g.fillRect(0, 0, SZ, SZ);
    }
    const I = im(S.src);
    if (I) {
      const k = Math.max(SZ / I.naturalWidth, SZ / I.naturalHeight) * S.zoom;
      g.translate(SZ / 2 + S.x, SZ / 2 + S.y);
      g.rotate((S.rot * Math.PI) / 180);
      if (S.flip) g.scale(-1, 1);
      g.drawImage(I, (-I.naturalWidth * k) / 2, (-I.naturalHeight * k) / 2, I.naturalWidth * k, I.naturalHeight * k);
    }
    if (S.oo > 0) {
      g.globalAlpha = S.oo;
      g.fillStyle = S.ov;
      g.fillRect(-SZ * 2, -SZ * 2, SZ * 5, SZ * 5);
      g.globalAlpha = 1;
    }
    g.restore();
    if (w) {
      const r = R - w / 2;
      g.save();
      frameTf(g, frameFit(S));
      g.lineJoin = 'round';
      g.globalAlpha = S.ro;
      if (S.ring === 'glow') {
        g.shadowColor = S.c1;
        g.shadowBlur = w * 0.9;
      }
      if (S.ring === 'metal') {
        const gr = g.createLinearGradient(0, 0, SZ, SZ);
        gr.addColorStop(0, S.c1);
        gr.addColorStop(0.45, S.c2);
        gr.addColorStop(0.55, S.c1);
        gr.addColorStop(1, S.c2);
        g.strokeStyle = gr;
      } else g.strokeStyle = S.c1;
      g.lineWidth = S.ring === 'double' ? w * 0.55 : w;
      path(g, S.shape, S.ring === 'double' ? r + w * 0.22 : r);
      g.stroke();
      g.shadowBlur = 0;
      if (S.ring === 'metal') {
        g.lineWidth = 2;
        g.strokeStyle = 'rgba(255,255,255,.35)';
        path(g, S.shape, r - w / 2 + 1);
        g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.45)';
        path(g, S.shape, r + w / 2 - 1);
        g.stroke();
      }
      if (S.ring === 'double') {
        g.lineWidth = Math.max(2, w * 0.14);
        g.strokeStyle = S.c2;
        path(g, S.shape, r - w * 0.38);
        g.stroke();
      }
      if (S.ring === 'dots') {
        g.fillStyle = S.c2;
        const n = 24;
        for (let i = 0; i < n; i++) {
          const t = (i / n) * Math.PI * 2;
          g.beginPath();
          g.arc(SZ / 2 + r * Math.cos(t), SZ / 2 + r * Math.sin(t), w * 0.18, 0, Math.PI * 2);
          g.fill();
        }
      }
      if (S.ring === 'notch') {
        g.strokeStyle = S.c2;
        g.lineWidth = w * 0.5;
        for (let i = 0; i < 8; i++) {
          const t = (i / 8) * Math.PI * 2;
          g.beginPath();
          g.moveTo(SZ / 2 + (r - w / 2) * Math.cos(t), SZ / 2 + (r - w / 2) * Math.sin(t));
          g.lineTo(SZ / 2 + (r + w / 2) * Math.cos(t), SZ / 2 + (r + w / 2) * Math.sin(t));
          g.stroke();
        }
      }
      if (S.ring === 'runes') {
        g.strokeStyle = S.c2;
        for (let i = 0; i < 60; i++) {
          const t = (i / 60) * Math.PI * 2,
            L = i % 5 ? w * 0.25 : w * 0.55;
          g.lineWidth = i % 5 ? 1.5 : 3;
          g.beginPath();
          g.moveTo(SZ / 2 + (r + w / 2 - 2) * Math.cos(t), SZ / 2 + (r + w / 2 - 2) * Math.sin(t));
          g.lineTo(SZ / 2 + (r + w / 2 - 2 - L) * Math.cos(t), SZ / 2 + (r + w / 2 - 2 - L) * Math.sin(t));
          g.stroke();
        }
      }
      g.restore();
    }
    if (S.ring === 'custom') {
      const F = im(S.frame);
      if (F) {
        g.save();
        frameTf(g, frameFit(S, F));
        g.globalAlpha = S.ro;
        g.drawImage(F, 0, 0, SZ, SZ);
        g.restore();
      }
    }
    if (S.label) {
      const h = 64,
        y = SZ - h - 18;
      g.save();
      g.font = `600 ${Math.min(38, 640 / Math.max(6, S.label.length))}px "${S.lf || 'Roboto'}", "Segoe UI", sans-serif`;
      const tw = Math.min(SZ - 40, g.measureText(S.label).width + 56);
      g.fillStyle = S.c2;
      g.strokeStyle = S.c1;
      g.lineWidth = 4;
      g.beginPath();
      g.roundRect((SZ - tw) / 2, y + 8, tw, h - 16, 12);
      g.fill();
      g.stroke();
      g.fillStyle = S.lc;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(S.label, SZ / 2, y + h / 2);
      g.restore();
    }
  }
  function render() {
    if (!cv) return;
    paint(cv.getContext('2d'));
  }
  // выгрузка рисуется сразу в нужном размере (до 2048): картинка и рамка берутся в полном разрешении, а не растягиваются из 512
  function png(S = st) {
    const c = document.createElement('canvas'),
      n = Math.max(64, Math.min(2048, Number(S.size) || SZ));
    c.width = c.height = n;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.scale(n / SZ, n / SZ);
    paint(g, S);
    return c.toDataURL('image/png');
  }
  // шрифты подписи: встроенные в приложение и обычные системные
  const TK_FONTS = [
    ['', 'Roboto'],
    ['Cormorant Unicase', 'Cormorant Unicase'],
    ['Alegreya', 'Alegreya'],
    ['Philosopher', 'Philosopher'],
    ['Ruslan Display', 'Ruslan Display'],
    ['Inter', 'Inter'],
    ['Times New Roman', 'Times New Roman'],
    ['Georgia', 'Georgia'],
    ['Palatino Linotype', 'Palatino'],
    ['Garamond', 'Garamond'],
    ['Cambria', 'Cambria'],
    ['Calibri', 'Calibri'],
    ['Segoe UI', 'Segoe UI'],
    ['Arial', 'Arial'],
    ['Verdana', 'Verdana'],
    ['Impact', 'Impact'],
    ['Comic Sans MS', 'Comic Sans MS'],
  ];
  const sel = (k, list) =>
    `<select data-tk="${k}">${list
      .map(([v, n]) => `<option value="${v}"${st[k] === v ? ' selected' : ''}>${n}</option>`)
      .join('')}</select>`;
  const rng = (k, n, min, max, step = 1) =>
    // ползунок с полем для точного значения и возвратом к исходному: случайный сдвиг легко исправить
    HTM`<div class="f tk-rng"><span class="row gap"><span>${n}</span><input type="number" class="tk-num" data-tkn="${k}" min="${min}" max="${max}" step="${step}" \
      value="${st[k]}"><button type="button" class="x" data-tkr="${k}" data-tip="Вернуть исходное значение: ${def()[k]}" aria-label="Вернуть исходное значение: ${def()[k]}">${icon('undo')}</button></span>\
      <input type="range" data-tk="${k}" min="${min}" max="${max}" step="${step}" value="${st[k]}"></div>`;
  const col = (k, n) => `<label class="colf"><input type="color" data-tk="${k}" value="${st[k]}"><span>${n}</span></label>`;
  async function open(el, opt = {}) {
    root = el;
    await Lore.ensure();
    lib = (await api.kvGet('tokens', [])) || [];
    const chars = await api.charList();
    // открыта с листа персонажа: его портрет уже подставлен, сверху — кнопка «поставить токен и вернуться»
    const forC = opt.charId ? await api.charLoad(opt.charId) : null;
    if (forC && forC.portrait) Object.assign(st, { src: forC.portrait, name: forC.name, zoom: 1, x: 0, y: 0 });
    el.innerHTML = HTM`<div class="tkw"><section class="blk tk-l"><h2>Мастерская токенов</h2>${
      forC
        ? `<div class="row gap tk-for"><button type="button" class="btn" data-tkfor="${esc(forC.id)}">${icon('check')}Поставить токен: ${esc(forC.name || 'персонаж')}</button><span class="muted small">${
            forC.portrait ? 'Портрет персонажа уже подставлен.' : 'У персонажа нет портрета: вставьте или перетащите картинку.'
          }</span></div>`
        : ''
    }<div class="tk-cv tk-main"><canvas width="${SZ}" height="${SZ}">\
      </canvas></div><div class="tkc" hidden></div>
      <p class="muted small">Тяни картинку мышью, колесо — масштаб. Картинку можно вставить из буфера (Ctrl+V) или перетащить файл в \
      окно.</p>
      <div class="row gap">\
      <button type="button" class="btn" data-tka="img">${icon('import')}Картинка</button><select data-tka="portrait">\
      <option value="">Портрет персонажа…</option>${chars
        .map(c => `<option value="${c.id}">${esc(c.name || 'Без имени')}</option>`)
        .join('')}</select>\
      <button type="button" class="btn ghost sm" data-tka="fit">По размеру</button><button type="button" class="btn ghost sm" data-tka="reset">Сбросить</button>\
      <button type="button" class="btn ghost sm" data-tka="cut">${icon('u-magic-wand-bg')}Убрать фон</button>\
      </div></section>
      <section class="blk tk-r"><div class="tk-opts"></div>
      <h3>Итоговый токен</h3><div class="row gap">\
      <label class="f">Размер, px<select data-tk="size">${[256, 400, 512, 1024, 2048]
        .map(n => `<option${st.size === n ? ' selected' : ''}>${n}</option>`)
        .join('')}</select>\
      </label><button type="button" class="btn" data-tka="save">${icon('export')}Сохранить PNG</button></div>
      <div class="row gap">\
      <select data-tka="char"><option value="">Поставить персонажу…</option>${chars
        .map(c => `<option value="${c.id}">${esc(c.name || 'Без имени')}</option>`)
        .join('')}</select>\
      <button type="button" class="btn ghost sm" data-tka="lib">В библиотеку</button></div>
      ${(() => {
        const N = [];
        (Lore.books ? Lore.books() : [])
          .filter(b => b.kind === 'campaign')
          .forEach(b => {
            const B = Lore.book(b.id);
            ((B.chron || {}).npcs || []).forEach(n => N.push([b.id + '|' + n.id, `${n.name} (${b.name})`]));
          });
        return N.length
          ? HTM`<div class="row gap"><select data-tka="npc"><option value="">Облик для НИП…</option>${N.map(
              ([v, n]) => `<option value="${v}">${esc(n)}</option>`
            ).join('')}</select>\
            </div>`
          : '';
      })()}
      <h3>Библиотека токенов <small class="muted tk-n">${lib.length}</small>\
      </h3><div class="tk-lib"></div>
      <details class="tk-more" data-tkm="batch"><summary>Пакетом: много картинок сразу</summary>${batchHTML()}</details>
      <details class="tk-more" data-tkm="minis"><summary>Бумажные фигурки для печати</summary><div class="tk-minis"></div></details>\
      </section></div>`;
    cv = $('canvas', el);
    Cut.close();
    minis = makeMinis($('.tk-minis', el), () => lib);
    $('[data-tkm="minis"]', el).ontoggle = e => e.target.open && minis.show();
    opts();
    drawLib();
    render();
    let dr = null;
    cv.onpointerdown = e => {
      dr = { x: e.clientX, y: e.clientY, sx: st.x, sy: st.y, k: SZ / cv.getBoundingClientRect().width };
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = e => {
      if (!dr) return;
      st.x = dr.sx + (e.clientX - dr.x) * dr.k;
      st.y = dr.sy + (e.clientY - dr.y) * dr.k;
      render();
    };
    cv.onpointerup = () => {
      dr = null;
    };
    cv.onwheel = e => {
      e.preventDefault();
      st.zoom = Math.max(0.1, Math.min(8, st.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)));
      opts();
      render();
    };
    el.ondragover = e => e.preventDefault();
    el.ondrop = e => {
      e.preventDefault();
      const f = [...(e.dataTransfer.files || [])].find(x => x.type.startsWith('image/'));
      if (f) readFile(f);
    };
    window.onpaste = e => {
      if (!document.body.contains(cv)) return;
      const f = [...(e.clipboardData.items || [])].find(x => x.type.startsWith('image/'));
      if (f) readFile(f.getAsFile());
    };
    el.oninput = e => {
      const t = e.target,
        k = t.dataset.tk;
      if (t.dataset.tfq) {
        frQ = t.value;
        const pos = t.selectionStart;
        opts();
        const n = $('[data-tfq]', el);
        if (n) {
          n.focus();
          n.setSelectionRange(pos, pos);
        }
        return;
      }
      if (t.dataset.tkn) {
        const kn = t.dataset.tkn,
          n = Number(String(t.value).replace(',', '.'));
        if (t.value === '' || isNaN(n)) return;
        st[kn] = Math.max(Number(t.min), Math.min(Number(t.max), n));
        const r = $(`[data-tk="${kn}"]`, el);
        if (r) r.value = st[kn];
        return render();
      }
      if (!k) return;
      st[k] = t.type === 'range' || k === 'size' ? Number(t.value) : t.value;
      const v = $(`[data-tkn="${k}"]`, el);
      if (v) v.value = st[k];
      render();
    };
    el.onchange = async e => {
      const t = e.target,
        a = t.dataset.tka;
      if (t.dataset.tkb === 'files') {
        const F = [...t.files];
        t.value = ''; // тот же набор файлов можно выбрать еще раз
        return runBatch(F);
      }
      if (t.dataset.tk && t.tagName === 'SELECT') {
        st[t.dataset.tk] = t.dataset.tk === 'size' ? Number(t.value) : t.value;
        // готовая рамка идет за формой токена: у каждой формы свой набор
        if (t.dataset.tk === 'shape' && /^assets\/frames\//.test(st.frame || ''))
          st.frame = frameUrl(
            st.frame
              .split('/')
              .pop()
              .replace(/\.(webp|png)$/, '')
          );
        opts();
        // шрифт подписи мог еще не загрузиться: рисуем сразу и еще раз, когда он готов
        if (t.dataset.tk === 'lf' && document.fonts && document.fonts.load)
          document.fonts
            .load(`600 30px "${st.lf || 'Roboto'}"`)
            .then(render)
            .catch(() => {});
        return render();
      }
      if (t.dataset.tk === 'flip') {
        st.flip = t.checked;
        return render();
      }
      if (a === 'portrait' && t.value) {
        const c = await api.charLoad(t.value);
        if (c && c.portrait) {
          st.src = c.portrait;
          st.name = c.name;
          st.zoom = 1;
          st.x = st.y = 0;
          render();
        } else toast('У персонажа нет портрета', 'bad');
        t.value = '';
      }
      if (a === 'npc' && t.value) {
        const [bid, nid] = t.value.split('|'),
          B = Lore.book(bid),
          n = B && ((B.chron || {}).npcs || []).find(x => x.id === nid);
        if (n) {
          n.looks = n.looks || [];
          const l = { id: uid(), name: st.label || 'Токен', img: png({ ...st, size: 400 }) };
          n.looks.push(l);
          n.look = l.id;
          Lore.save();
          toast('Облик добавлен НИП: ' + n.name);
        }
        t.value = '';
      }
      if (a === 'char' && t.value) {
        const c = await api.charLoad(t.value);
        if (c) {
          c.token = c.token || {};
          c.token.img = png({ ...st, size: Math.min(st.size, 512) });
          await Chars.save(c);
          toast('Токен поставлен: ' + (c.name || 'персонаж'));
        }
        t.value = '';
      }
    };
    el.onclick = async e => {
      {
        const fb = e.target.closest('[data-tkfor]');
        if (fb) {
          if (!st.src) return toast('Сначала добавь картинку', 'bad');
          const c = await api.charLoad(fb.dataset.tkfor);
          if (!c) return;
          c.token = c.token || {};
          c.token.img = png({ ...st, size: Math.min(st.size, 512) });
          await Chars.save(c);
          toast('Токен поставлен: ' + (c.name || 'персонаж'));
          return G$.go('char', { charId: c.id, tab: 'sheet', char: null });
        }
      }
      const b = e.target.closest('button');
      if (!b) return;
      const a = b.dataset.tka;
      if (a === 'img') {
        const d = await api.imgPick();
        if (d) {
          st.src = d;
          st.zoom = 1;
          st.x = st.y = 0;
          opts();
          render();
        }
      }
      if (a === 'fit') {
        st.zoom = 1;
        st.x = st.y = 0;
        st.rot = 0;
        opts();
        render();
      }
      if (a === 'reset') {
        const s = st.src;
        st = def();
        st.src = s;
        opts();
        render();
      }
      if (a === 'frame') return pickFrame();
      if (a === 'cut') return cutBg();
      if (a === 'batch') return $('[data-tkb="files"]', root).click();
      if (b.dataset.tkr) {
        st[b.dataset.tkr] = def()[b.dataset.tkr];
        opts();
        return render();
      }
      if (b.dataset.tfg !== undefined) {
        frGrp = b.dataset.tfg;
        return opts();
      }
      if (b.dataset.tfr) {
        st.frame = frameUrl(b.dataset.tfr);
        st.ring = 'custom';
        opts();
        return render();
      }
      if (b.dataset.tkp) {
        const [c1, c2] = b.dataset.tkp.split('|');
        st.c1 = c1;
        st.c2 = c2;
        opts();
        return render();
      }
      if (a === 'save') {
        const f = await api.saveDataUrl(
          `${(st.label || st.name || 'токен').replace(/[\\/:*?"<>|]/g, '')}.png`,
          png(),
          G$.SaveDirs ? G$.SaveDirs.where('token', { name: st.name || st.label }) : null
        );
        if (f) toast('Сохранено: ' + f);
      }
      if (a === 'lib') {
        const name = await askText('Название токена', st.label || st.name || 'Токен');
        if (!name) return;
        lib.unshift({ id: uid(), name, png: png({ ...st, size: 256 }), recipe: { ...st } });
        await api.kvSet('tokens', lib);
        drawLib();
        toast('В библиотеке: ' + name);
      }
      if (b.dataset.tkl) {
        const x = lib.find(t => t.id === b.dataset.tkl);
        if (x) {
          st = { ...def(), ...x.recipe };
          opts();
          render();
        }
      }
      if (b.dataset.tkx) {
        const t = lib.find(x => x.id === b.dataset.tkx);
        if (t) {
          const f = await api.saveDataUrl(
            `${(t.name || 'токен').replace(/[\\/:*?"<>|]/g, '')}.png`,
            t.png,
            G$.SaveDirs ? G$.SaveDirs.where('token', { name: t.name }) : null
          );
          if (f) toast('Сохранено: ' + f);
        }
        return;
      }
      if (b.dataset.tkd) {
        if (!(await askOk('Удалить токен из библиотеки?'))) return;
        lib = lib.filter(t => t.id !== b.dataset.tkd);
        await api.kvSet('tokens', lib);
        drawLib();
      }
    };
  }
  async function pickFrame() {
    const d = await api.imgPick();
    if (d) {
      st.frame = d;
      st.ring = 'custom';
    }
    opts();
    render();
  }
  // удаление фона: на время правки поле токена прячется, готовая картинка (PNG с прозрачностью) встает вместо исходной
  async function cutBg() {
    if (!st.src) return toast('Сначала добавь картинку', 'bad');
    const main = $('.tk-main', root);
    main.hidden = true;
    try {
      await Cut.open($('.tkc', root), st.src, out => {
        main.hidden = false;
        if (!out) return;
        st.src = out;
        render();
        toast('Фон убран');
      });
    } catch (e) {
      main.hidden = false;
      toast('Картинку не удалось открыть для правки', 'bad');
    }
  }
  const fileUrl = f =>
    new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(f);
    });
  function readFile(f) {
    fileUrl(f).then(d => {
      st.src = d;
      st.zoom = 1;
      st.x = st.y = 0;
      opts();
      render();
    });
  }
  // ---------- пакет: много картинок с текущими настройками сразу в библиотеку ----------
  const batchHTML = () =>
    HTM`<div class="tk-batch"><p class="muted small">Каждая картинка получит текущие форму, фон, рамку, тонировку и подпись \
      и сразу ляжет в библиотеку.</p><label class="chk"><input type="checkbox" data-tkb="name" checked><span>Подпись из имени файла</span></label>\
      <div class="row gap"><button type="button" class="btn sm" data-tka="batch">${icon('u-token-batch')}Выбрать картинки…</button>\
      <input type="file" accept="image/*" multiple hidden data-tkb="files"></div>\
      <div class="tk-prog" hidden><progress max="1" value="0"></progress><span class="small muted"></span></div></div>`;
  // «goblin_archer-2.png» → «goblin archer 2»
  const fileLabel = n =>
    n
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
  function progress(i, n) {
    const p = $('.tk-prog', root);
    if (!p) return;
    p.hidden = false;
    $('progress', p).max = n;
    $('progress', p).value = i;
    $('span', p).textContent = i < n ? `${i} из ${n}` : `Готово: ${n}`;
  }
  // одна картинка пакета: рецепт — текущие настройки с этой картинкой, без сдвига и поворота
  async function batchOne(f, byName) {
    const src = await fileUrl(f),
      name = fileLabel(f.name),
      S = { ...st, src, zoom: 1, x: 0, y: 0, rot: 0, name, label: byName ? name : st.label };
    await imgReady(src);
    const item = { id: uid(), name: S.label || name || 'Токен', png: png({ ...S, size: 256 }), recipe: S };
    delete imgs[src]; // кэш картинок не копит весь пакет
    return item;
  }
  async function runBatch(files) {
    const F = files.filter(f => /^image\//.test(f.type));
    if (!F.length) return toast('Нет картинок среди выбранных файлов', 'bad');
    const byName = !!($('[data-tkb="name"]', root) || {}).checked,
      added = [];
    if (st.ring === 'custom') await imgReady(st.frame).catch(() => {});
    progress(0, F.length);
    for (let i = 0; i < F.length; i++) {
      try {
        added.push(await batchOne(F[i], byName));
      } catch (e) {
        /* файл не читается как картинка: пропускаем, остальные идут дальше */
      }
      progress(i + 1, F.length);
      await new Promise(r => requestAnimationFrame(r)); // дать полоске перерисоваться
    }
    lib.unshift(...added);
    await api.kvSet('tokens', lib);
    drawLib();
    toast(
      added.length === F.length
        ? `В библиотеке новых токенов: ${added.length}`
        : `Добавлено ${added.length} из ${F.length}: часть файлов не открылась`
    );
  }
  function opts() {
    const o = $('.tk-opts', root);
    if (!o) return;
    o.innerHTML = HTM`<h3>Картинка</h3><div class="tk-g">${rng('zoom', 'Масштаб', 0.1, 8, 0.01)}${rng('rot', 'Поворот, °', -180, 180)}<label class="chk">\
      <input type="checkbox" data-tk="flip"${st.flip ? ' checked' : ''}><span>Отразить</span></label></div>
      <h3>Форма и фон</h3>\
      <div class="tk-g"><label class="f">Форма${sel('shape', SHAPES)}</label><label class="f">Фон${sel('bg', [
        ['none', 'Прозрачный'],
        ['color', 'Цвет'],
        ['gradient', 'Переход'],
      ])}\
      </label>${st.bg !== 'none' ? col('bg1', 'Фон') : ''}${st.bg === 'gradient' ? col('bg2', 'Центр') : ''}</div>
      \
      <h3>Рамка</h3>\
      <div class="tk-g"><label class="f">Стиль${sel('ring', RINGS)}</label>${
        st.ring === 'custom' ? '' : st.ring !== 'none' ? rng('rw', 'Толщина', 6, 80) + col('c1', 'Основной') + col('c2', 'Второй') : ''
      }${st.ring !== 'none' ? rng('ro', 'Непрозрачность рамки', 0, 1, 0.05) : ''}${rng('frot', 'Поворот рамки, °', -180, 180)}</div>${st.ring === 'custom' ? frameGal() : ''}
      \
      ${
        !['none', 'custom'].includes(st.ring)
          ? HTM`<div class="tk-pre">${PRESETS.map(
              ([a, b]) =>
                HTM`<button type="button" data-tkp="${a}|${b}" data-tip="Набор цветов" aria-label="Набор цветов" style="background:linear-gradient(135deg,${a} 50%,${b} 50%)">\
                  </button>`
            ).join('')}\
            </div>`
          : ''
      }\
      
      \
      <h3>Тонировка</h3>\
      <div class="tk-g">${col('ov', 'Цвет')}${rng('oo', 'Сила', 0, 1, 0.05)}</div><p class="muted small">Например, синий оттенок для замерзшего, бирюзовый для призрака или цвет команды.</p>
      \
      <h3>Подпись</h3>\
      <div class="tk-g"><label class="f">Текст<input data-tk="label" value="${esc(st.label)}" placeholder="Имя на ленте">\
      </label>${st.label ? col('lc', 'Цвет текста') : ''}${st.label ? `<label class="f">Шрифт подписи${sel('lf', TK_FONTS)}</label>` : ''}</div>`;
  }
  function drawLib() {
    const L = $('.tk-lib', root);
    if (!L) return;
    const n = $('.tk-n', root);
    if (n) n.textContent = lib.length;
    L.innerHTML = lib.length
      ? lib
          .map(
            t =>
              HTM`<figure class="tk-it"><button type="button" data-tkl="${t.id}" data-tip="Править" aria-label="Править"><img src="${t.png}" alt="">\
                </button><figcaption>${esc(t.name)}</figcaption><button type="button" class="x" data-tkx="${t.id}" data-tip="Сохранить PNG в файл" aria-label="Сохранить PNG в файл">${icon('export')}</button>\
                <button type="button" class="x" data-tkd="${t.id}" data-tip="Удалить" aria-label="Удалить">×</button></figure>`
          )
          .join('')
      : '<p class="muted">Здесь появятся твои токены: собери токен и нажми «В библиотеку».</p>';
    if (minis) minis.refresh();
  }
  // _dbg — для проверок (tools/tests/tkx1.js): текущий рецепт и библиотека
  return { open, png, paint, _dbg: () => ({ st, lib }) };
})();

export { Tokens };

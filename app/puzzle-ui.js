import { esc, icon, sfxGain } from './util.js';
import { NOTES, near } from './puzzle-kinds.js';
// Головоломки-замки: поле каждого вида. draw(el, z, send) рисует поле в узле el; send(ответ) — ответ готов. Виды, где
// решение видно сразу (кольца, тумблеры, пятнашки, судоку, пары), отвечают сами. VTT Workshop © Sardor Isakhodjaev
const btn = (a, html, cls = '') => `<button type="button" class="${cls}" ${a}>${html}</button>`;
const DONE = '<button type="button" class="btn" data-pz="go">Проверить</button>';
// рисунок по умолчанию для колец и пятнашек: лучи и круги, по которым видно, что не сошлось
const PIC =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#10202c"/>${Array.from({ length: 12 }, (_, i) => `<path d="M100 100 L${100 + 140 * Math.cos((i * Math.PI) / 6)} ${100 + 140 * Math.sin((i * Math.PI) / 6)}" stroke="hsl(${185 + i * 7} 60% ${38 + (i % 4) * 9}%)" stroke-width="${i % 3 ? 3 : 8}"/>`).join('')}<path d="M100 8 L122 74 L190 74 L135 114 L156 182 L100 141 L44 182 L65 114 L10 74 L78 74Z" fill="none" stroke="#8fe3ff" stroke-width="6"/><circle cx="100" cy="30" r="9" fill="#eaf6ff"/><path d="M100 58 L109 100 L91 100Z" fill="#eaf6ff"/><path d="M58 150 q42 34 84 0" fill="none" stroke="#5ee8dc" stroke-width="7"/></svg>`
  );
const VIEW = {
  code(el, z, send) {
    const { n, abc } = z.pub,
      keys = abc.length <= 12;
    let v = '';
    const show = () =>
      (el.innerHTML = `<div class="pz-code">${Array.from({ length: n }, (_, i) => `<span class="pz-cell">${esc(v[i] || '')}</span>`).join('')}</div>${
        keys
          ? `<div class="pz-keys">${[...abc].map(c => btn(`data-k="${c}"`, c, 'btn ghost')).join('')}${btn('data-k="<"', '⌫', 'btn ghost')}</div>`
          : `<input class="pz-in" maxlength="${n}" autocomplete="off" aria-label="Код" value="${esc(v)}">`
      }<div class="row gap pz-go">${DONE}</div>`);
    show();
    el.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.pz) return v.length === n && send(v);
      if (!b.dataset.k) return;
      v = b.dataset.k === '<' ? v.slice(0, -1) : (v + b.dataset.k).slice(0, n);
      show();
    };
    el.oninput = e => {
      v = e.target.value.toUpperCase().slice(0, n);
      el.querySelectorAll('.pz-cell').forEach((c, i) => (c.textContent = v[i] || ''));
    };
    el.onkeydown = e => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && v.length === n) send(v);
    };
  },
  cryptex(el, z, send) {
    const { n, abc, start } = z.pub,
      v = [...start].map(c => abc.indexOf(c));
    const L = abc.length,
      at = i => abc[((i % L) + L) % L],
      show = () =>
        (el.innerHTML = `<div class="pz-cry">${v
          .map(
            (q, i) =>
              `<div class="pz-wheel" data-w="${i}">${btn(`data-w="${i}" data-d="-1" aria-label="Кольцо ${i + 1}: назад"`, '▲', 'pz-ar')}<span class="dim">${at(q - 1)}</span><b>${at(q)}</b><span class="dim">${at(q + 1)}</span>${btn(`data-w="${i}" data-d="1" aria-label="Кольцо ${i + 1}: вперед"`, '▼', 'pz-ar')}</div>`
          )
          .join('')}</div><div class="row gap pz-go">${DONE}</div>`);
    const step = (i, d) => {
      const f = document.activeElement && document.activeElement.dataset;
      v[i] = (v[i] + d + L) % L;
      show();
      if (f && f.d) el.querySelector(`[data-w="${f.w}"][data-d="${f.d}"]`).focus();
    };
    show();
    el.onclick = e => {
      const b = e.target.closest('button');
      if (b && b.dataset.pz) return send(v.map(at).join(''));
      if (b && b.dataset.d) step(Number(b.dataset.w), Number(b.dataset.d));
    };
    el.onwheel = e => {
      const w = e.target.closest('.pz-wheel');
      if (!w) return;
      e.preventDefault();
      step(Number(w.dataset.w), e.deltaY > 0 ? 1 : -1);
    };
    void n;
  },
  rings(el, z, send) {
    const { n, seg, link, start, img } = z.pub,
      a = [...start],
      // внутреннее кольцо — круг, дальше кольца одной толщины
      r = i => (100 * (i + 1)) / n,
      src = esc(img || PIC),
      id = 'pz' + z.id;
    el.innerHTML = `<svg class="pz-rings" viewBox="-104 -104 208 208" role="group" aria-label="Кольца">${Array.from(
      { length: n },
      (_, k) => n - 1 - k
    )
      .map(
        i =>
          `<clipPath id="${id}-${i}"><path clip-rule="evenodd" d="M${r(i)} 0A${r(i)} ${r(i)} 0 1 1 ${-r(i)} 0A${r(i)} ${r(i)} 0 1 1 ${r(i)} 0Z${i ? `M${r(i - 1)} 0A${r(i - 1)} ${r(i - 1)} 0 1 1 ${-r(i - 1)} 0A${r(i - 1)} ${r(i - 1)} 0 1 1 ${r(i - 1)} 0Z` : ''}"/></clipPath><g class="pz-ring" data-r="${i}" tabindex="0" role="button" aria-label="Кольцо ${i + 1}"><g clip-path="url(#${id}-${i})"><image href="${src}" x="-100" y="-100" width="200" height="200" preserveAspectRatio="xMidYMid slice"/></g><circle r="${r(i)}" fill="none"/></g>`
      )
      .join(
        ''
      )}</svg><p class="small muted pz-note">Щелчок — по часовой, правый щелчок или Shift — против.${link ? ' Кольцо тянет за собой следующее, внешнее.' : ''}</p>`;
    const full = [...a], // без остатка — чтобы поворот шел в ту же сторону
      paint = () => el.querySelectorAll('.pz-ring').forEach(g => (g.style.transform = `rotate(${(full[g.dataset.r] * 360) / seg}deg)`)),
      go = (i, d) => {
        for (const j of link ? [i, i + 1] : [i])
          if (j < n) {
            full[j] += d;
            a[j] = ((full[j] % seg) + seg) % seg;
          }
        paint();
        if (a.every(v => !v)) setTimeout(() => send(a.join(',')), 350);
      };
    paint();
    const on = e => e.target.closest('.pz-ring');
    el.onclick = e => on(e) && go(Number(on(e).dataset.r), e.shiftKey ? -1 : 1);
    el.oncontextmenu = e => {
      if (!on(e)) return;
      e.preventDefault();
      go(Number(on(e).dataset.r), -1);
    };
    el.onkeydown = e => {
      const d = { ArrowRight: 1, Enter: 1, ' ': 1, ArrowLeft: -1 }[e.key];
      if (!d || !on(e)) return;
      e.preventDefault();
      go(Number(on(e).dataset.r), d);
    };
  },
  levers(el, z, send) {
    const { n, start } = z.pub,
      s = [...start];
    el.innerHTML = `<div class="pz-lev">${s.map((_, i) => btn(`data-i="${i}" aria-label="Тумблер ${i + 1}"`, '<i></i>', 'pz-l')).join('')}</div>`;
    const paint = () =>
      el.querySelectorAll('.pz-l').forEach((b, i) => {
        b.classList.toggle('on', !!s[i]);
        b.setAttribute('aria-pressed', String(!!s[i]));
      });
    paint();
    el.onclick = e => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      const i = Number(b.dataset.i);
      for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < n) s[j] ^= 1;
      paint();
      if (s.every(Boolean)) setTimeout(() => send(s.join('')), 250);
    };
  },
  fifteen(el, z, send) {
    const { n, start, img } = z.pub,
      s = [...start],
      face = v =>
        img
          ? `style="background-image:url('${esc(img)}');background-size:${n * 100}% ${n * 100}%;background-position:${(((v - 1) % n) * 100) / (n - 1)}% ${(Math.floor((v - 1) / n) * 100) / (n - 1)}%"`
          : '';
    const show = () =>
      (el.innerHTML = `<div class="pz-15${img ? ' pic' : ''}" style="--n:${n}">${s
        .map((v, i) => (v ? btn(`data-i="${i}" ${face(v)} aria-label="Плитка ${v}"`, img ? '' : v, 'pz-t') : '<span></span>'))
        .join('')}</div>`);
    show();
    el.onclick = e => {
      const b = e.target.closest('[data-i]'),
        k = s.indexOf(0);
      if (!b) return;
      const i = Number(b.dataset.i);
      if (!near(k, n).includes(i)) return;
      [s[k], s[i]] = [s[i], 0];
      show();
      el.querySelector(`[data-i="${k}"]`).focus();
      if (s.every((v, j) => v === (j + 1) % (n * n))) setTimeout(() => send(s.join(',')), 250);
    };
  },
  sudoku(el, z, send) {
    const { n, box, given } = z.pub,
      g = [...given];
    let sel = g.indexOf(0);
    const show = () =>
      (el.innerHTML = `<div class="pz-sud" style="--n:${n}" role="grid" tabindex="0" aria-label="Судоку: стрелки и цифры">${g
        .map((v, i) => {
          const r = Math.floor(i / n),
            c = i % n;
          return `<button type="button" tabindex="-1" data-i="${i}" class="pz-s${given[i] ? ' fix' : ''}${i === sel ? ' on' : ''}${c % box[1] === 0 && c ? ' bl' : ''}${r % box[0] === 0 && r ? ' bt' : ''}">${v || ''}</button>`;
        })
        .join(
          ''
        )}</div><div class="pz-keys">${Array.from({ length: n }, (_, i) => btn(`data-v="${i + 1}"`, i + 1, 'btn ghost')).join('')}${btn('data-v="0" aria-label="Стереть"', '⌫', 'btn ghost')}</div>`);
    const focus = () => el.querySelector('.pz-sud').focus({ preventScroll: true }),
      put = v => {
        if (sel < 0 || given[sel]) return;
        g[sel] = v;
        show();
        focus();
        if (!g.includes(0)) send(g.join(''));
      };
    show();
    el.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.v) return put(Number(b.dataset.v));
      sel = Number(b.dataset.i);
      show();
      focus();
    };
    el.onkeydown = e => {
      const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n }[e.key];
      if (d && sel + d >= 0 && sel + d < n * n) {
        e.preventDefault();
        sel += d;
        show();
        focus();
      } else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) put(Number(e.key));
      else if (e.key === 'Backspace' || e.key === 'Delete') put(0);
    };
  },
  letters(el, z, send) {
    let k = 0;
    // слово не рвется между строками
    el.innerHTML = `<div class="pz-text">${z.pub.cells
      .map(c => (c === 0 ? `<input class="pz-ch" maxlength="1" autocomplete="off" aria-label="Буква ${++k}">` : c === '\n' ? '<br>' : c === ' ' ? '</span> <span class="pz-w">' : esc(c)))
      .join('')
      .replace(/^/, '<span class="pz-w">')}</span></div><div class="row gap pz-go">${DONE}</div>`; // prettier-ignore
    const I = [...el.querySelectorAll('.pz-ch')],
      go = () => I.every(i => i.value) && send(I.map(i => i.value).join(''));
    el.oninput = e => {
      const i = I.indexOf(e.target);
      if (e.target.value && I[i + 1]) I[i + 1].focus();
    };
    el.onkeydown = e => {
      const i = I.indexOf(e.target);
      if (e.key === 'Enter') go();
      if (e.key === 'Backspace' && i > 0 && !e.target.value) I[i - 1].focus();
    };
    el.onclick = e => e.target.closest('[data-pz]') && go();
  },
  notes(el, z, send) {
    const { n, mel } = z.pub;
    let L = [];
    el.innerHTML = `<div class="pz-dots">${'<i></i>'.repeat(n)}</div><div class="pz-piano">${NOTES.map((q, i) => btn(`data-i="${i}"`, `<span>${q}</span>`, 'pz-key')).join('')}</div>${mel ? `<div class="row gap pz-go">${btn('data-hear="1"', icon('u-music') + 'Послушать', 'btn ghost')}</div>` : ''}`;
    const dots = () => el.querySelectorAll('.pz-dots i').forEach((d, i) => d.classList.toggle('on', i < L.length)),
      lit = i => {
        const b = el.querySelector(`.pz-key[data-i="${i}"]`);
        if (!b) return;
        b.classList.add('on');
        setTimeout(() => b.classList.remove('on'), 260);
      };
    el.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.hear) return mel.forEach((i, k) => setTimeout(() => el.isConnected && (tone(i), lit(i)), k * 420));
      const i = Number(b.dataset.i);
      tone(i);
      lit(i);
      L.push(i);
      dots();
      if (L.length === n) {
        const v = L.join('');
        L = [];
        setTimeout(() => (dots(), send(v)), 350);
      }
    };
  },
  pairs(el, z, send) {
    const { l, r } = z.pub,
      to = Array(l.length).fill(-1);
    let sel = -1;
    el.innerHTML = `<div class="pz-pairs"><div>${l.map((s, i) => btn(`data-l="${i}"`, esc(s), 'pz-p')).join('')}</div><svg aria-hidden="true"></svg><div>${r.map((s, i) => btn(`data-r="${i}"`, esc(s), 'pz-p')).join('')}</div></div><p class="small muted pz-note">Нажми слева, потом справа.</p>`;
    const S = el.querySelector('svg'),
      paint = () => {
        const b0 = S.getBoundingClientRect(),
          y = (k, i) => {
            const b = el.querySelector(`[data-${k}="${i}"]`).getBoundingClientRect();
            return b.top + b.height / 2 - b0.top;
          };
        S.innerHTML = to.map((q, i) => (q < 0 ? '' : `<path d="M0 ${y('l', i)} L${b0.width} ${y('r', q)}"/>`)).join('');
        el.querySelectorAll('[data-l]').forEach((b, i) => {
          b.classList.toggle('on', i === sel);
          b.classList.toggle('set', to[i] >= 0);
        });
        el.querySelectorAll('[data-r]').forEach((b, i) => b.classList.toggle('set', to.includes(i)));
      };
    el.onclick = e => {
      const b = e.target.closest('.pz-p');
      if (!b) return;
      if (b.dataset.l) sel = sel === Number(b.dataset.l) ? -1 : Number(b.dataset.l);
      else if (sel >= 0) {
        const q = Number(b.dataset.r),
          was = to.indexOf(q);
        if (was >= 0) to[was] = -1;
        to[sel] = q;
        sel = -1;
      }
      paint();
      if (b.dataset.r && !to.includes(-1)) send(to.join(','));
    };
  },
};
// нота: 0–7, до первой октавы — до второй
const HZ = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25];
let ac = null;
function tone(i) {
  const k = sfxGain();
  if (!k) return;
  try {
    ac = ac || new AudioContext();
    const t = ac.currentTime,
      o = ac.createOscillator(),
      g = ac.createGain();
    o.type = 'triangle';
    o.frequency.value = HZ[i];
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25 * k, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.75);
  } catch {
    /* без звука */
  }
}
function draw(el, z, send) {
  el.onclick = el.oninput = el.onkeydown = el.onwheel = el.oncontextmenu = null;
  el.className = 'pz-field pz-k-' + z.k;
  VIEW[z.k](el, z, send);
}
export { draw, tone };

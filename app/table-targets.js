import { TS, netOwn } from './table-state.js';
import { toast } from './util.js';
// Стол: выбор целей мышью и метки целящихся (решение автора 26.12.2026, по мотивам Smart Target).
// Alt+щелчок по токену — цель (еще раз — снять), Alt+Shift — добавить к целям; Alt+щелчок по шаблону области или по
// рисунку-зоне — все, кто внутри; Alt+C — снять все. У токена-цели видно, кто в него целится: портрет или инициалы.
// Игрок отмечает только тех, кого видит. T — доступ к состоянию и функциям стола.
// VTT Workshop © Sardor Isakhodjaev
const ini = s =>
  String(s || '?')
    .split(/\s+/)
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
function makeTargets(T) {
  const tok = id => (TS.sc.tokens || []).find(t => t.id === id);
  // игроку — только видимые: не скрытые и не в тумане (свой персонаж виден всегда)
  const seen = t => !t.hidden && (!TS.player || netOwn(t) || !T.fogOn() || T.seesToken(t));
  const real = t => !t.prop && !t.ground && !t.party;
  // чьим токеном целится этот пользователь: выбранный свой, иначе единственный свой на сцене
  function aimer() {
    const mine = t => t && !(TS.tgts || []).includes(t.id) && (!TS.netp || netOwn(t));
    if (mine(TS.sel)) return TS.sel;
    const L = TS.netp ? TS.sc.tokens.filter(mine) : [];
    return L.length === 1 ? L[0] : null;
  }
  // что уходит по сети: цели и токен, которым целятся. Скрытый токен ведущего не называется
  function msg() {
    const a = aimer();
    return { ids: TS.tgts || [], src: a && !a.hidden && a.layer !== 'gm' && !a.gm ? a.id : '' };
  }
  const among = f => TS.sc.tokens.filter(t => real(t) && seen(t) && t !== TS.sel && f(t)),
    inside = f => among(t => f(...T.tc(t)));
  // область под точкой: последний шаблон, затем замкнутый рисунок (рисунки ведущего игроку не приходят)
  function area(x, y) {
    const tp = [...(TS.sc.templates || [])].reverse().find(q => T.inTpl(q, x, y));
    if (tp) return among(t => T.tpl.hits(tp, t));
    const z = [...(TS.sc.drawings || [])].reverse().find(q => q.type !== 'text' && !q.roof && T.inZone(q, x, y));
    return z ? inside((a, b) => T.inZone(z, a, b)) : null;
  }
  function setAll(L, add) {
    T.multi.targets(add ? [...new Set([...(TS.tgts || []), ...L.map(t => t.id)])] : L.map(t => t.id));
    toast(L.length ? `Цели: ${L.map(t => t.name || 'токен').join(', ')}` : 'В области никого нет');
  }
  // Alt+щелчок; true — нажатие разобрано. По области — на отпускании без сдвига: Alt с движением двигает карту
  function click(e, x, y) {
    if (e.button !== 0 || !e.altKey || TS.spaceDown || (TS.player && !TS.netp) || !['select', 'target'].includes(TS.tool)) return false;
    const t = T.tokenAt(x, y);
    if (t && real(t) && seen(t)) {
      T.multi.target(t, e.shiftKey);
      return true;
    }
    const L = area(x, y);
    if (L)
      document.addEventListener(
        'pointerup',
        u => Math.hypot(u.clientX - e.clientX, u.clientY - e.clientY) < 5 && TS.sc && setAll(L, e.shiftKey),
        { once: true }
      );
    return false;
  }
  // Alt+C — снять все цели (по месту клавиши: работает и в русской раскладке); true — клавиша разобрана
  function key(e) {
    if (e.code !== 'KeyC' || !e.altKey || e.ctrlKey || e.metaKey || (TS.player && !TS.netp)) return false;
    e.preventDefault();
    T.multi.target(null);
    return true;
  }
  // шаблон последней области — кнопка «Цели из шаблона»
  function fromTpl() {
    const tp = (TS.sc.templates || []).at(-1);
    if (tp) setAll(among(t => T.tpl.hits(tp, t)));
  }
  const color = () => (TS.netp && TS.netColor ? TS.netColor : '#8fd8ff');
  // кто целится в токен: сначала сам, затем другие участники сетевой игры
  function who(t) {
    const out = [];
    if ((!TS.player || TS.netp) && (TS.tgts || []).includes(t.id))
      out.push({ me: true, color: color(), src: (aimer() || {}).id, name: '' });
    for (const [name, m] of Object.entries(TS.netTgtsBy || {}))
      if ((m.ids || []).includes(t.id)) out.push({ color: m.color || '#8fd8ff', src: m.src, name });
    return out;
  }
  // кружки над верхним краем токена; cx, cy — середина токена, s — его размер в точках сцены
  function draw(t, cx, cy, s) {
    const L = who(t);
    // своя единственная цель понятна по уголкам — кружок нужен, когда известно, кто целится
    const M = TS.ui.tgtFaces === false ? [] : L.filter(m => !m.me || m.src).slice(0, 6);
    if (M.length) {
      const c = TS.ctx,
        r = Math.max(8 / TS.view.s, Math.min(s * 0.16, 16 / TS.view.s)),
        y = cy - s / 2 - r - 10 / TS.view.s;
      let x = cx - ((M.length - 1) * r * 2.2) / 2;
      for (const m of M) {
        const a = m.src && tok(m.src),
          vis = a && seen(a),
          ch = vis && a.charId && TS.chars[a.charId],
          im = vis && T.img(a.img || (ch && ((ch.token && ch.token.img) || ch.portrait)) || '');
        c.save();
        c.setLineDash([]);
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fillStyle = '#081e2c';
        c.fill();
        if (im) {
          c.save();
          c.clip();
          const k = (r * 2) / Math.min(im.width, im.height);
          // лицо на высокой картинке — у верхнего края
          c.drawImage(im, x - (im.width * k) / 2, im.height > im.width ? y - r : y - (im.height * k) / 2, im.width * k, im.height * k);
          c.restore();
        } else {
          c.fillStyle = m.color;
          c.font = `600 ${r * 0.95}px Roboto, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(ini((vis && a.name) || m.name), x, y + r * 0.06);
        }
        c.strokeStyle = m.color;
        c.lineWidth = 2 / TS.view.s;
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.stroke();
        c.restore();
        x += r * 2.2;
      }
    }
    return L;
  }
  return { click, key, fromTpl, draw, who, msg, color, seen };
}
export { makeTargets };

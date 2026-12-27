import { G$, reg } from './reg.js';
import { rollAny, toast } from './util.js';
import { Net } from './data-io.js';
import { safeHurt } from './dmg-apply.js';
// Бросок «Вслепую» в сетевой игре (замечание автора 27.12.2026: «игрок видит броски мастеру и вслепую»).
// Кубы такого броска бросает приложение ведущего, а не игрока: игрок отправляет только заявку (навык, поправки, урон),
// обратно получает запись «??? скрыто». Числа не попадают ни в его чат, ни в карточку броска, ни в журнал, ни в 3D-кубы —
// их у него просто нет. «Только ведущему» игрок бросает сам и видит; другим игрокам оболочка ведущего отдает «??? скрыто».
// VTT Workshop © Sardor Isakhodjaev
const KINDS = new Set(['fate', 'd20', 'gurps', 'expr']);
// последнее состояние связи — из события оболочки: копия в net.js сразу после входа еще прежняя
let seen = null;
// этот экземпляр — игрок, подключенный к ведущему
const client = () => {
  const s = (G$.Net && G$.Net.status && G$.Net.status()) || {},
    c = seen || s.client;
  return c && c.on && !(s.host && s.host.on) ? c : null;
};
const str = (v, n) => (v === undefined || v === null ? '' : String(v).slice(0, n));
const num = (v, lim = 1000) => Math.max(-lim, Math.min(lim, Number(v) || 0));
// заявка: только известные поля (так же чистится и у ведущего — чужому приложению не верим)
function clean(s) {
  const o = {
    kind: KINDS.has(s.kind) ? s.kind : 'expr',
    title: str(s.title, 200) || 'Бросок',
    detail: str(s.detail, 1000),
    expr: /^[\dd+\-*×xкkhlF().,% ]{1,60}$/i.test(str(s.expr, 80)) ? String(s.expr) : '1d20',
    mod: num(s.mod),
    target: num(s.target),
    adv: Math.sign(num(s.adv)),
    system: str(s.system, 12),
    mods: (Array.isArray(s.mods) ? s.mods : []).slice(0, 12).map(x => ({ n: str(x && x.n, 40), v: num(x && x.v) })),
    noBasket: true,
  };
  if (s.dc !== undefined && s.dc !== null && s.dc !== '') o.dc = num(s.dc);
  if (Number(s.shots) > 1) Object.assign(o, { shots: Math.min(200, num(s.shots)), rcl: Math.max(1, num(s.rcl)) });
  for (const [k, n] of [['dmg', 80], ['dloc', 12], ['tgt', 40], ['atk', 40], ['ammoNote', 80], ['sd', 60]]) if (s[k]) o[k] = str(s[k], n); // prettier-ignore
  if (s.rng) o.rng = ['t', 'ts'].includes(s.rng) ? s.rng : 1;
  if (s.nat) o.nat = 1;
  if (s.gun) o.gun = 1;
  if (Number(s.dec) > 0) o.dec = Math.min(5, num(s.dec));
  if (s.hurt) o.hurt = safeHurt(s.hurt);
  return o;
}
// у игрока: бросок вслепую уходит заявкой; true — сами не бросаем
function away(vis, spec, kind, base, mods, notes) {
  const c = vis === 'blind' && client();
  if (!c) return false;
  if (c.state === 'нет связи') {
    toast('Нет связи с ведущим: бросок вслепую бросает его приложение', 'bad');
    return true;
  }
  Net.send('blind', clean({ ...spec, kind, mods, detail: [spec.detail, ...notes].filter(Boolean).join('. '), [kind === 'gurps' ? 'target' : 'mod']: base })); // prettier-ignore
  toast(`${spec.title || 'Бросок'}: вслепую, результат увидит ведущий`);
  // цена заклинания зависит от исхода — по списанию было бы видно, что выпало
  if (spec.pay) toast('Энергию за заклинание спишет ведущий: по цене был бы виден исход');
  return true;
}
// связь; у ведущего — заявка игрока
if (typeof window !== 'undefined' && window.api && window.api.onNet)
  window.api.onNet(e => {
    if (e && e.type === 'client' && e.status) seen = e.status;
    if (!e || e.type !== 'blind' || !e.spec) return;
    rollAny({ ...clean(e.spec), vis: 'blind', who: str(e.who, 80), col: str(e.color, 7) });
  });
const RollBlind = { away, client, clean };
reg({ RollBlind: () => RollBlind });
export { RollBlind };

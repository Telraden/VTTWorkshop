import { G$, bus, reg } from './reg.js';
import { TS } from './table-state.js';
// Журнал событий кампании: опыт, добыча, деньги, повышения уровня, смена сцен, пройденное время, итоги боев и массового боя.
// Нужен для «Итогов сессии» (recap.js): записи собираются данными, а не регулярными выражениями по ленте чата.
// Хранится в kv «camp-events» (последние 500 записей). Каждое событие дублируется системным сообщением в чат
// (кроме видов «scene» и «time»: они копятся тихо).
// VTT Workshop © Sardor Isakhodjaev
const KEY = 'camp-events',
  MAX = 500;
let L = null,
  loading = null,
  saveT = 0;
async function load() {
  if (L) return L;
  if (!loading)
    loading = api
      .kvGet(KEY, null)
      .then(d => (L = Array.isArray(d) ? d : []))
      .catch(() => (L = []));
  return loading;
}
const persist = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => L && api.kvSet(KEY, L).catch(() => {}), 200);
};
const WHO = { xp: 'Награда: опыт', loot: 'Награда: добыча', money: 'Награда: деньги', level: 'Повышение уровня', mass: 'Массовый бой' };
// kind: xp | loot | money | level | scene | time | fight | mass; text — одна строка; data — подробности для итогов
async function add(kind, text, data = {}, o = {}) {
  await load();
  const e = {
    t: Date.now(),
    kind,
    text: String(text || ''),
    camp: (TS.store && TS.store.camp) || '',
    ...(Object.keys(data).length ? { data } : {}),
  };
  // подряд идущие «время» складываются в одну запись, повтор той же сцены подряд не пишется
  const last = L[L.length - 1];
  if (kind === 'time' && last && last.kind === 'time' && e.t - last.t < 6 * 3600 * 1000) {
    last.data = { min: (Number((last.data || {}).min) || 0) + (Number(data.min) || 0) };
    last.t = e.t;
    last.text = `Прошло времени: ${fmtMin(last.data.min)}`;
    persist();
    return last;
  }
  if (kind === 'scene' && last && last.kind === 'scene' && last.text === e.text) return last;
  L.push(e);
  if (L.length > MAX) L.splice(0, L.length - MAX);
  persist();
  if (WHO[kind] && !o.quiet && G$.Chat) G$.Chat.add({ kind: 'sys', who: WHO[kind], text: e.text, vis: 'open' });
  return e;
}
const fmtMin = m => (m >= 60 ? `${Math.round((m / 60) * 10) / 10} ч` : `${m} мин`);
async function since(t) {
  await load();
  return L.filter(e => e.t >= t);
}
async function all() {
  await load();
  return L.slice();
}
async function clear() {
  await load();
  L.length = 0;
  persist();
}
// время и сцены копятся сами
bus.on('timePass', e => add('time', 'Прошло времени', { min: Number(e && e.min) || 0 }, { quiet: true }));
bus.on('sceneEnter', e => e && e.sc && e.sc.name && add('scene', `Сцена: ${e.sc.name}`, { id: e.sc.id }, { quiet: true }));
const CampLog = { add, since, all, clear, load, fmtMin };
reg({ CampLog: () => CampLog });
export { CampLog };

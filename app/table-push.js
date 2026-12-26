import { TS } from './table-state.js';
import { pubOf, seesOf } from './table-pub.js';
import { TabLinks } from './table-links.js';
import { Terrain } from './terrain.js';
// Отправка стола игрокам: окну игроков на втором экране и по сети. Вынесено из table.js 26.12.2026.
// VTT Workshop © Sardor Isakhodjaev
function makePush(T) {
  // Окну игроков крупные строки (картинка карты, картинки токенов) уходят один раз, дальше — короткой ссылкой «номер»:
  // иначе каждое сохранение гнало бы через IPC мегабайты. Новое окно игроков сообщает о себе — и все отправляется заново.
  const BIG = 4096;
  const bigSent = new Map();
  // номера крупных частей только растут: после «отправить заново» старый номер не получит другое содержимое
  let bigN = 0;
  const packBig = (obj, add) =>
    JSON.parse(
      JSON.stringify(obj, (k, v) => {
        if (typeof v !== 'string' || v.length < BIG) return v;
        let r = bigSent.get(v);
        if (!r) {
          r = '\u0002' + ++bigN;
          bigSent.set(v, r);
          add[r] = v;
        }
        return r;
      })
    );
  // Разведанное и маска тумана меняются часто: в общий пул не попадают (он рос бы без конца). У каждого поля одно место:
  // новое значение уходит целиком и заменяет прежнее, неизменное — меткой SAME.
  const SAME = '\u0002same';
  const packAsk = new Set();
  const slotSent = { explored: null, fogMask: null, terD: null };
  const slot = (k, v) => {
    v = v || null;
    if (v && v === slotSent[k]) return SAME;
    slotSent[k] = v;
    return v;
  };
  const resend = () => {
    bigSent.clear();
    slotSent.explored = slotSent.fogMask = slotSent.terD = null;
  };
  // заглушка API в браузере тоже имеет onAppKey (пустой): окно игроков там сообщает о себе через BroadcastChannel,
  // поэтому слушаем его всегда, когда нет оболочки Electron (нет tablePush) — иначе новое окно получало бы ссылки на картинки без самих картинок
  if (api.onAppKey && api.tablePush)
    api.onAppKey(k => {
      if (k !== 'playerNew') return;
      resend();
      if (TS.sc && !TS.player) push();
    });
  else if (window.BroadcastChannel)
    new BroadcastChannel('vtt-table-hello').onmessage = () => {
      resend();
      if (TS.sc && !TS.player) push();
    };
  // одна сцена для игроков: сама сцена, листы, полоски и кто кого видит. sub — сцена отделившегося игрока
  function pack(P, big, sub) {
    const own = P === TS.sc,
      put = sub ? (k, v) => v || null : slot;
    // игрокам уходит свежее разведанное каждого токена
    if (own) T.storeExp();
    // листы другой сцены могли быть не загружены
    const miss = P.tokens.map(t => t.charId).filter(id => id && !TS.chars[id] && !packAsk.has(id));
    if (miss.length) (miss.forEach(id => packAsk.add(id)), T.need(miss).then(push));
    // скрытое имя (отметка «Имя скрыто»): игроки видят подставное, настоящее к ним не уходит
    const tokens = P.tokens.map(t => (t.anon ? { ...t, name: t.anonName || 'Неизвестный' } : t)),
      scene = packBig({ ...P, explored: null, fogMask: null, terD: null, tokens }, big);
    scene.explored = put('explored', own && TS.expC && !TS.expLoad && TS.expSid === P.id ? TS.expC.toDataURL('image/png') : P.explored);
    scene.fogMask = put('fogMask', own ? T.fog.maskURL() : P.fogMask || null);
    // рельеф (terrain.js): мазки кисти еще не записаны — записать, чтобы игроки видели их сразу
    if (own) Terrain.commit(P);
    scene.terD = put('terD', P.terD || null);
    return {
      scene,
      chars: packBig(
        Object.fromEntries(P.tokens.filter(t => t.charId && TS.chars[t.charId]).map(t => [t.charId, slimChar(TS.chars[t.charId])])),
        big
      ),
      // игрокам по сети: картинка, полоски, зрение и свет токенов с персонажем без листа (net-main.js playerView)
      pub: packBig(pubOf(P.tokens), big),
      // кого видит каждый персонаж: чужих за стенами и в темноте игрокам не отправляем
      sees: seesOf(P, T, push),
    };
  }
  // не чаще раза в 150 мс: уже назначенная отправка не откладывается (иначе частые вызовы не дали бы отправить ничего)
  function push() {
    if (TS.netp) return;
    if (TS.pushT) return;
    TS.pushT = setTimeout(() => {
      TS.pushT = null;
      if (!TS.sc || !TS.store) return;
      // окно игроков показывает сцену, куда ведущий «позвал всех», иначе — ту, где сейчас ведущий
      const P = (TS.store.plScene && TS.store.scenes.find(s => s.id === TS.store.plScene)) || TS.sc;
      const big = {},
        A = TabLinks.split(P),
        payload = {
          ...pack(P, big),
          curtain: TS.store.curtain || null,
          roll: TS.rollShow || null,
          timers: (TS.store.timers || []).filter(t => !t.gm),
          // сцены, которые игроки могут выбрать сами (глаз во вкладке «Сцены»), и метка «позвать всех»
          pscenes: TS.store.scenes
            .filter(s => (s.camp || '') === (P.camp || '') && (s.plVis || s === P))
            .map(s => ({ id: s.id, name: s.name })),
          lead: P.id,
          pull: TS.store.plPull || 0,
          // календарь кампании без скрытых событий (table-cal.js)
          cal: TS.calPub || null,
        };
      // партия разделилась (table-links.js): каждому игроку — стол той сцены, где его токен
      if (A.list.length) Object.assign(payload, { at: A.at, sub: Object.fromEntries(A.list.map(s => [s.id, pack(s, big, true)])) });
      payload.big = big;
      if (api.tablePush) api.tablePush(payload);
      else if (window.BroadcastChannel) new BroadcastChannel('vtt-table').postMessage(payload);
    }, 150);
  }
  const slimChar = c => ({
    id: c.id,
    name: c.name,
    portrait: c.portrait,
    system: c.system,
    data: c.data,
    token: c.token,
    // спутник: хозяин — права игрока-хозяина на токен спутника (table-state.js myChar, net-main.js playerView)
    ...(c.pet ? { pet: c.pet } : {}),
    items: (c.items || []).filter(i => i.cat === 'Доспехи'),
  });
  return push;
}
export { makePush };

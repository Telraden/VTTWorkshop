import { TS } from './table-state.js';
import { G$ } from './reg.js';
// Стол игрокам по сети (аудит 5, п. 2): лист персонажа уходит только его игроку. Для остальных токенов с персонажем окно
// стола готовит то, что игроку нужно без листа: картинку, полоски, зрение и свет готовыми числами. Что из этого кому
// отдать, решает главный процесс (net-main.js playerView): у врага — картинка и свет, у персонажей партии — все.
// VTT Workshop © Sardor Isakhodjaev

// поля токена главнее настроек токена персонажа; пустое поле токена лист не перекрывает (как в table-vision.js)
const own = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== '' && v != null));
const bar = b => ({
  ...(b.k != null ? { k: String(b.k) } : {}),
  n: String(b.n || ''),
  v: Number(b.v) || 0,
  max: Number(b.max) || 0,
  ...(b.color ? { color: String(b.color) } : {}),
});
function pubOf(tokens) {
  const o = {};
  for (const t of tokens || []) {
    const ch = t && t.charId && TS.chars[t.charId];
    if (!ch) continue;
    let bars = [];
    try {
      bars = ((G$.Sys && G$.Sys.bars(ch, () => {})) || []).filter(Boolean).map(bar);
    } catch {
      bars = [];
    }
    // зрение: темное зрение из листа (черта, преимущество) уже внутри «темного», ослепленный видит только соседние клетки
    const V = { ...((ch.token && ch.token.vision) || {}), ...own(t.vision) },
      S = G$.TableVision && G$.TableVision.sightOf ? G$.TableVision.sightOf(t) : null,
      vision =
        S && S.blind
          ? { range: S.range, dark: 0, auto: false }
          : { ...V, dark: S ? (Number.isFinite(S.dark) ? S.dark : 9999) : Number(V.dark) || 0, auto: false };
    let light = {};
    try {
      light = {
        ...((ch.token && ch.token.light) || {}),
        ...((G$.ItemLight && G$.ItemLight.of(ch)) || {}),
        ...own(t.light),
      };
    } catch {
      light = own(t.light);
    }
    o[t.id] = { img: (ch.token && ch.token.img) || ch.portrait || '', bars, vision, light };
  }
  return o;
}
export { pubOf };

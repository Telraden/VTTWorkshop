import { GURPS4 } from './engine-gurps.js';
import { HTM, Inv, askOk, esc, toast, uid } from './util.js';
// Кошелек GURPS: основные деньги в $ (d.money — с них идут покупки) и свои валюты (d.purse): название, курс в $,
// количество, вес одной монеты. Готовые: золотая монета $80, серебряная $4, медная $1 (по указанию автора приложения).
// Монеты, лежащие предметами в инвентаре, переносятся в кошелек с их весом — нагрузка не меняется.
// В сеттинге со своими монетами (АвПП: з/с/м) не используется.
// VTT Workshop © Sardor Isakhodjaev
const G = GURPS4;
const PRESET = [
  ['Золотая монета', 80, /gold|золот/i],
  ['Серебряная монета', 4, /silver|серебр/i],
  ['Медная монета', 1, /copper|медн/i],
];
const COIN = /\b(coin|coins)\b|монет/i;
const usd = v => '$' + (Math.round(v * 100) / 100).toLocaleString('ru-RU');
const sum = d => (d.purse || []).reduce((s, x) => s + (Number(x.n) || 0) * (Number(x.rate) || 0), 0);
// вес монет кошелька в фунтах — для нагрузки
const weight = d => (d.purse || []).reduce((s, x) => s + (Number(x.n) || 0) * (Number(x.wt) || 0), 0);
// монеты-предметы в инвентаре (Gold Coin, «Серебряная монета»)
const coinItems = d => (d.equip || []).filter(e => COIN.test([e.name, e.ru, e.en].filter(Boolean).join(' ')) && !Inv.isBox(d.equip, e));
function html(S, d, label) {
  const P = d.purse || [],
    v = Number(d.money) || 0,
    ci = coinItems(d);
  return HTM`<div class="f g-money g-purse"><div class="row gap gp-main"><label class="f">${label}, $<input type="number" min="0" step="0.01" data-gmoney value="${v}" data-tip="Основные деньги: с них списываются покупки" aria-label="Основные деньги: с них списываются покупки"></label>\
    <span class="gp-tot">Всего: <b>${usd(v + sum(d))}</b></span></div>${
      P.length
        ? `<table class="gp-t"><tr><th>Валюта</th><th>Курс, $</th><th>Сколько</th><th>Это</th><th></th></tr>${P.map(
            (x, i) =>
              `<tr><td><input data-gpf="${i}|name" value="${esc(x.name)}" aria-label="Название валюты"></td><td><input type="number" min="0" step="0.01" data-gpf="${i}|rate" value="${Number(x.rate) || 0}" aria-label="Курс"></td>\
<td><span class="stepper"><button type="button" data-gpn="${i}|-1">−</button><input type="number" min="0" step="1" data-gpf="${i}|n" value="${Number(x.n) || 0}" aria-label="Количество"><button type="button" data-gpn="${i}|1">+</button></span></td>\
<td class="muted">${usd((Number(x.n) || 0) * (Number(x.rate) || 0))}</td><td class="gp-a"><button type="button" class="ib" data-gpx="${i}" data-tip="Разменять все в $ по курсу" aria-label="Разменять все в $ по курсу">в $</button><button type="button" class="ib x" data-gpdel="${i}" data-tip="Убрать валюту (если монет нет)" aria-label="Убрать валюту (если монет нет)">×</button></td></tr>`
          ).join('')}</table>`
        : ''
    }<div class="row gap gp-btns"><select data-gpadd="1" data-tip="Добавить валюту в кошелек" aria-label="Добавить валюту в кошелек"><option value="">+ валюта…</option>${PRESET.filter(
      ([n]) => !P.some(x => x.name === n)
    )
      .map(([n, r]) => `<option value="${esc(n)}">${n} ($${r})</option>`)
      .join('')}<option value="__own">Своя валюта…</option></select>${
      ci.length
        ? `<button type="button" class="btn ghost sm" data-gpmove="1" data-tip="Монеты из инвентаря (${ci.map(e => esc(G.ruName(S, 'e', e) || e.name)).join(', ')}) — в кошелек, с их весом">Монеты из инвентаря в кошелек</button>`
        : ''
    }</div></div>`;
}
// валюта по названию: есть — она, нет — новая (курс из готовых или 0)
function cur(d, name, wt) {
  d.purse = d.purse || [];
  let x = d.purse.find(y => y.name.toLowerCase() === name.toLowerCase());
  if (!x) {
    const p = PRESET.find(q => q[0] === name);
    x = { id: uid(), name, rate: p ? p[1] : 0, n: 0, ...(wt ? { wt } : {}) };
    d.purse.push(x);
  }
  if (wt && !x.wt) x.wt = wt;
  return x;
}
function move(S, d) {
  const L = coinItems(d);
  let n = 0;
  for (const e of L) {
    const t = [e.name, e.ru, e.en].filter(Boolean).join(' '),
      p = PRESET.find(q => q[2].test(t)),
      name = p ? p[0] : G.ruName(S, 'e', e) || e.name,
      q = Number(e.qty) || 1,
      wt = (G.lbs(e.weight) || 0) / 1; // вес одной монеты: в записи — за штуку
    const x = cur(d, name, wt);
    if (!p && !x.rate) x.rate = Number(String(e.value ?? '').replace(/[^\d.]/g, '')) || 0;
    x.n = (Number(x.n) || 0) + q;
    d.equip.splice(d.equip.indexOf(e), 1);
    n += q;
  }
  return n;
}
// нажатия и правки в панели кошелька: true — обработано (save(true) — с перерисовкой)
function click(b, S, c, save) {
  const d = c.data,
    ds = b.dataset;
  if (ds.gpn) {
    const [i, k] = ds.gpn.split('|').map(Number),
      x = (d.purse || [])[i];
    if (!x) return true;
    x.n = Math.max(0, (Number(x.n) || 0) + k);
    save(true);
    return true;
  }
  if (ds.gpx !== undefined) {
    const x = (d.purse || [])[Number(ds.gpx)];
    if (!x || !x.n) return true;
    const v = x.n * (Number(x.rate) || 0);
    d.money = Math.round(((Number(d.money) || 0) + v) * 100) / 100;
    toast(`Разменяно: ${x.n} × ${x.name} → ${usd(v)}`);
    x.n = 0;
    save(true);
    return true;
  }
  if (ds.gpdel !== undefined) {
    const i = Number(ds.gpdel),
      x = (d.purse || [])[i];
    if (!x) return true;
    const drop = () => {
      if (!d.purse.includes(x)) return;
      d.purse.splice(d.purse.indexOf(x), 1);
      save(true);
    };
    if (x.n) askOk(`Убрать «${x.name}» вместе с ${x.n} шт.? Лучше сначала разменять в $.`).then(ok => ok && drop());
    else drop();
    return true;
  }
  if (ds.gpmove) {
    const n = move(S, d);
    toast(n ? `В кошелек перенесено монет: ${n}` : 'Монет в инвентаре нет');
    save(true);
    return true;
  }
  return false;
}
async function change(t, S, c, save) {
  const d = c.data,
    ds = t.dataset;
  if (ds.gpadd !== undefined) {
    let name = t.value;
    t.value = '';
    if (!name) return true;
    if (name === '__own') {
      name = ((await G$ask('Название валюты (например, «Имперская крона»)', '')) || '').trim();
      if (!name) return true;
      const r = Number(String((await G$ask('Курс: сколько $ стоит одна монета', '1')) || '').replace(',', '.')) || 0;
      cur(d, name).rate = r;
    } else cur(d, name);
    save(true);
    return true;
  }
  if (ds.gpf) {
    const [i, k] = ds.gpf.split('|'),
      x = (d.purse || [])[Number(i)];
    if (!x) return true;
    x[k] = k === 'name' ? t.value.trim() || x.name : Math.max(0, Number(t.value) || 0);
    save(k !== 'name');
    return true;
  }
  return false;
}
// окно ввода текста приложения (askText) — через реестр, иначе prompt
const G$ask = (q, def) => (window.VTT && window.VTT.askText ? window.VTT.askText(q, def) : Promise.resolve(prompt(q, def)));
G.Purse = { html, click, change, sum, weight, move, coinItems, PRESET };
export { html, click, change, sum, weight };

// Боезапас у стола: что заряжено, смена магазина, перезарядка, быстрое выхватывание
// (вынесено из attack.js без изменения поведения).
import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, Ammo, esc, toast } from './util.js';
import { d6 } from './combat.js';

// h — помощники стола: gurpsTok, panel, save, draw
export function makeAmmo(h) {
  const { chars } = TS;
  const { gurpsTok } = h,
    panel = (...a) => h.panel(...a),
    save = (...a) => h.save(...a),
    draw = (...a) => h.draw(...a);
  // боезапас у стола: что заряжено и кнопка смены магазина (берется самый полный подходящий)
  const nextMag = (eq, w) =>
    Ammo.fits(eq, w)
      .filter(m => Ammo.id(m) !== w.loaded && m.mag.cur > 0)
      .sort((p, q) => q.mag.cur - p.mag.cur)[0] || null;
  function ammoLines(t, ch) {
    const eq = ch.data.equip || [];
    return eq
      .filter(w => !w.mag && (Ammo.tracked(eq, w) || (t.reload && t.reload.wid === Ammo.id(w))))
      .map(w => {
        const m = Ammo.loaded(eq, w),
          nx = nextMag(eq, w),
          rl = t.reload && t.reload.wid === Ammo.id(w) ? t.reload : null,
          R = gurpsTok(t) ? Ammo.reload(w) : { n: 0 },
          kn = Ammo.kindName(m);
        return HTM`<p class="small tb-ammo"><b>${esc(w.name || 'Оружие')}</b>: <span class="${m && m.mag.cur && !rl ? '' : 'bad'}">${
          rl ? `перезарядка, осталось ходов: ${rl.left}` : m ? `${m.mag.cur} из ${m.mag.cap}${kn ? ', ' + esc(kn) : ''}` : 'не заряжено'
        }\
          </span> \
          ${
            rl
              ? HTM`<button type="button" class="btn ghost sm" data-tmagnow="1" title="Решение ведущего: закончить перезарядку сейчас (например, Быстрое выхватывание)">Готово \
                сейчас</button>`
              : nx
                ? HTM`<button type="button" class="btn ghost sm" data-tmag="${esc(Ammo.id(w))}" title="Зарядить: ${esc(nx.name || 'магазин')} (${nx.mag.cur} из ${nx.mag.cap}\
                  ${Ammo.kindName(nx) ? ', ' + esc(Ammo.kindName(nx)) : ''})${
                    R.n && TS.sc.combat.on ? `. В бою займет ходов: ${R.n * (R.each ? nx.mag.cur : 1)}` : ''
                  }\
                  ">${m ? 'Сменить магазин' : 'Зарядить'}</button>`
                : '<span class="muted">запасных магазинов нет</span>'
          }\
          </p>`;
      })
      .join('');
  }
  // перезарядка закончена: магазин в оружии
  async function reloadDone(t) {
    const ch = chars[t.charId],
      eq = (ch && ch.data.equip) || [],
      rl = t.reload,
      w = rl && eq.find(x => Ammo.id(x) === rl.wid),
      m = rl && eq.find(x => Ammo.id(x) === rl.mag);
    delete t.reload;
    if (!w || !m) return '';
    eq.forEach(x => {
      if (x.loaded === rl.mag) delete x.loaded;
    });
    w.loaded = rl.mag;
    Ammo.reloadSfx(w);
    await api.charSave(ch);
    return `${t.name || ch.name}: ${w.name} заряжено (${m.mag.cur} из ${m.mag.cap})`;
  }
  // смена магазина. В бою GURPS занимает столько маневров «Подготовка», сколько указано в скобках у «Выстрелов» оружия
  // (Basic Set, с. 270, 373); «i» — время на каждый выстрел. Нажатие — первый такой ход, остальные идут сами в начале раундов.
  // Быстрое выхватывание (Basic Set, с. 194): «Стрела» — для лука, арбалета и духовой трубки, «Боеприпасы» — для огнестрельного и лучевого;
  // успешный бросок сокращает перезарядку на ход
  function fastDraw(ch, w) {
    const S = G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    if (!E || !E.skillLevel) return null;
    const arrow = /bow|blowpipe|лук|арбалет/i.test(w.name || ''),
      sk = (ch.data.skills || []).find(
        x =>
          /^(Fast-Draw|Быстрое выхватывание)/i.test(x.name || '') &&
          (Number(x.points) || 0) > 0 &&
          (arrow ? /arrow|стрел/i : /ammo|боеприпас/i).test(x.specialization || '')
      );
    if (!sk) return null;
    const lvl = E.skillLevel(ch.data, sk).lvl,
      roll = d6() + d6() + d6(),
      ok = roll <= 4 || (roll <= lvl && roll < 17);
    return { ok, text: `Быстрое выхватывание 3d6 = ${roll} против ${lvl} — ${ok ? 'на ход быстрее' : 'не вышло'}` };
  }
  async function swapMag(t, wid) {
    const ch = chars[t.charId],
      eq = (ch && ch.data.equip) || [],
      w = eq.find(x => Ammo.id(x) === wid),
      nx = w && nextMag(eq, w);
    if (!nx) return toast('Запасных магазинов нет', 'bad');
    const R = gurpsTok(t) && TS.sc.combat.on ? Ammo.reload(w) : { n: 0 },
      fd = R.n ? fastDraw(ch, w) : null,
      turns = Math.max(0, R.n * (R.each ? nx.mag.cur : 1) - (fd && fd.ok ? 1 : 0));
    if (R.n && turns === 0) {
      w.loaded = Ammo.id(nx);
      Ammo.reloadSfx(w);
      await api.charSave(ch);
      panel();
      return toast(`${w.name}: заряжено сразу. ${fd.text}`);
    }
    if (turns > 0) {
      delete w.loaded;
      t.reload = { wid, mag: Ammo.id(nx), left: turns - 1 };
      t.man = 'ready';
      await api.charSave(ch);
      if (t.reload.left <= 0) toast(await reloadDone(t));
      else toast(`${w.name}: перезарядка, ходов всего ${turns} — этот первый. Маневр «Подготовка»${fd ? '. ' + fd.text : ''}`);
      save();
      panel();
      return draw();
    }
    w.loaded = Ammo.id(nx);
    Ammo.reloadSfx(w);
    await api.charSave(ch);
    panel();
    toast(`${w.name}: заряжено — ${nx.name || 'магазин'} (${nx.mag.cur} из ${nx.mag.cap})`);
  }
  return { nextMag, ammoLines, reloadDone, fastDraw, swapMag };
}

import { HTM, clone, sign, toast, uid, sfx } from './util.js';
import { MassCmd } from './mass-cmd.js';
import { ST, TR } from './mass-data.js';
import {
  M,
  save,
  army,
  fmt,
  money,
  d6,
  r3,
  critFail,
  rollVs,
  bArmy,
  bArmy0,
  sum,
  share,
  revoltTarget,
  basics,
  stratMod,
  lossRow,
  misf,
  halfWin,
  stratErr,
  slowSiege,
} from './mass-calc.js';
// Массовый бой (GURPS Mass Combat): действия боя — раунд, состязание разведки, мятеж нелояльных, преследование,
// оружие массового поражения, выделение отряда. Страницы («с. N») — по копии книги пользователя (перевод AntiFriz).
// VTT Workshop © Sardor Isakhodjaev

const done = () => {
  save();
  M.draw();
};
const lead = X => Number(X.lead) || Number(X.skill) || 10;
// мятеж нелояльных перед боем (с. 11): шанс — 3d против (процент СО нелояльных / 10) + 2, если их больше 10% СО войска.
// Восставшие переходят к противнику, а их бывшая сторона теряет бонус защиты за местность и укрепления
export function revolt() {
  const B = M.db.battle,
    L = [];
  B.revolt = {};
  ['a', 'b'].forEach(k => {
    const A = bArmy0(B, k);
    if (!A) return;
    const s = sum(A, B, k),
      tg = revoltTarget(s);
    if (!tg) return;
    const r = r3(),
      p = Math.round((s.dislTS / s.ts) * 100);
    if (r <= tg) B.revolt[k] = true;
    L.push(
      `Нелояльные «${A.name}»: ${p}% СО, бросок 3d ${r} против ${tg} — ${
        r <= tg
          ? 'мятеж! Они переходят на сторону противника, а войска «' + A.name + '» теряют бонус защиты за местность и укрепления'
          : 'мятежа нет'
      }.`
    );
  });
  B.revoltDone = true;
  if (!L.length) L.push('Нелояльных больше 10% СО ни у одной стороны: мятежа быть не может.');
  B.log.unshift({ r: 0, lines: L });
  done();
}
// один раунд боя (этапы — с. 48–57, 71)
export function round() {
  const B = M.db.battle,
    A = bArmy(B, 'a'),
    E = bArmy(B, 'b');
  if (!A || !E) return toast('Выбери обе армии', 'bad');
  if (B.over) return toast('Бой окончен. Начни новый.', 'bad');
  const K = B.kind || 'field',
    def = B.besieged || 'b',
    atkS = def === 'a' ? 'b' : 'a',
    err = stratErr(B);
  if (err) return toast(err, 'bad');
  const slow = slowSiege(B),
    first = !B.round,
    sp = B.surp || '';
  const bs = basics(B),
    S = { a: { ...B.side.a }, b: { ...B.side.b } },
    L = [],
    nm = { a: A.name, b: E.name },
    cat = k => ST[S[k].st][1],
    X = { a: A, b: E };
  // фанатики: при 10% и больше фанатиков (по числу или СО) Полное отступление и Переговоры — только после броска
  // Лидерства −1 за каждые 10%; провал — их вожаки пытаются свергнуть или убить командира (с. 11)
  for (const k of ['a', 'b']) {
    const p = share(bs['s' + k], 'fan');
    if (p < 10 || !['fr', 'parl'].includes(S[k].st)) continue;
    const pen = Math.floor(p / 10 + 1e-9),
      R = rollVs(lead(X[k]) - pen);
    if (!R.ok) {
      B.fanBlock = { ...(B.fanBlock || {}), [k]: B.round };
      B.log.unshift({
        r: B.round + 1,
        lines: [
          HTM`${nm[k]}: фанатиков ${Math.round(p)}%, бросок Лидерства ${R.r} против ${R.sk} (−${pen}) — провал. Фанатики не дают выбрать «${ST[S[k].st][0]}»: их \
            вожаки пытаются свергнуть или убить командира. Исход решает ведущий; в этом раунде выбери другую стратегию (с. 11).`,
        ],
      });
      return done();
    }
    L.push(`${nm[k]}: фанатиков ${Math.round(p)}%, бросок Лидерства ${R.r} против ${R.sk} (−${pen}) — успех, «${ST[S[k].st][0]}» выбрана.`);
  }
  if (K === 'siege')
    L.push(`Осада: раунд длится ${slow ? 'в 24 раза' : 'в 4 раза'} дольше обычного${slow ? '; ночь и погода не учитываются' : ''}.`);
  // особые случаи (с. 53): обе стороны на переговорах — пауза на раунд, бонус позиции сохраняется
  if (S.a.st === 'parl' && S.b.st === 'parl') {
    B.round++;
    B.log.unshift({
      r: B.round,
      lines: [
        ...L,
        'Обе стороны выбрали Переговоры: бой приостановлен на раунд, бросков нет, позиции и бонус позиции сохраняются. Если переговоры сорвутся, выберите стратегии заново.',
      ],
    });
    return done();
  }
  // несдержанные (и фанатики, с. 11): при 10% и больше (по числу или СО) — +1 в первом раунде к Атаке, Тотальной атаке
  // или Рейду; при любой другой стратегии бросок Лидерства −1 за каждые 10%, провал — −2 к Стратегии (с. 12)
  const impM = { a: 0, b: 0 },
    impT = { a: '', b: '' };
  ['a', 'b'].forEach(k => {
    const p = share(bs['s' + k], 'imp');
    if (p < 10) return;
    const st = B.side[k].st;
    if (['atk', 'aoa', 'raid'].includes(st)) {
      if (first) {
        impM[k] = 1;
        impT[k] = ', несдержанные +1';
      }
      return;
    }
    const pen = Math.floor(p / 10 + 1e-9),
      R = rollVs(lead(X[k]) - pen);
    if (!R.ok) {
      impM[k] = -2;
      impT[k] = ', несдержанных не удержать −2';
    }
    L.push(
      `${nm[k]}: несдержанных ${Math.round(p)}%, бросок Лидерства ${R.r} против ${R.sk} (−${pen}) — ${R.ok ? 'войска удержаны' : 'провал, −2 к Стратегии'}.`
    );
  });
  // тупик: обе стороны в обороне (отклоненные Переговоры считаются Защитой) — обе стратегии заменяются Перестрелкой
  if (cat('a') === 'defense' && cat('b') === 'defense') {
    S.a.st = S.b.st = 'skir';
    L.push('Обе стороны в обороне — тупик: обе стратегии заменены на Перестрелку.');
  }
  const ret = k => cat(k) === 'retreat',
    o = k => (k === 'a' ? 'b' : 'a');
  if ((ret('a') && ret('b')) || (ret('a') && cat('b') === 'defense') || (ret('b') && cat('a') === 'defense')) {
    B.round++;
    B.over = 'Бой прекращен: отступающие разорвали контакт без потерь в этом раунде.';
    B.log.unshift({ r: B.round, lines: [...L, B.over] });
    return done();
  }
  const R = {};
  ['a', 'b'].forEach(k => {
    const s = S[k],
      sk = Number(X[k].skill) || 10,
      // каждые 5% потерь — −1 к базовому модификатору (с. 45, 55)
      casMod = -Math.floor(B.cas[k] / 5),
      sm = stratMod(k, s.st, bs[k].sup, B);
    // бонус защиты — только при защитной стратегии; у устроившего засаду — в первом раунде при любой (с. 48, 51);
    // сторона, против которой восстали свои, бонус защиты теряет (с. 11)
    let dbn = cat(k) === 'defense' || (first && B.ambush === k) ? Number(s.db) || 0 : 0;
    if ((B.revolt || {})[k]) dbn = 0;
    if (dbn && S[o(k)].st === 'datk') dbn = Math.floor(dbn / 2);
    const pb = B.pbSide === k ? B.pb : 0,
      desp = s.desp ? 4 : 0,
      // отступление с плацдарма при десанте −4 (с. 61); полное отступление застигнутых врасплох −2 (с. 53)
      frS = (K === 'amph' && k === atkS && cat(k) === 'retreat' ? -4 : 0) + (s.st === 'fr' && sp.includes(k) ? -2 : 0);
    const eff =
        sk +
        bs[k].total +
        casMod +
        sm +
        dbn +
        (Number(s.risk) || 0) +
        (Number(s.hero) || 0) +
        (Number(s.spec) || 0) +
        pb +
        desp +
        frS +
        impM[k] -
        Math.abs(Number(s.split) || 0) -
        (B.chem && B.chem[k] ? 2 : 0),
      roll = r3();
    R[k] = {
      eff,
      roll,
      mos: eff - roll,
      parts: HTM`навык ${sk}, базовый ${sign(bs[k].total)}, потери ${sign(casMod)}, стратегия ${sign(sm)}${dbn ? ', защита ' + sign(dbn) : ''}${s.risk ? ', риск ' + sign(Number(s.risk)) : ''}\
        ${s.hero ? ', действия героев ' + sign(Number(s.hero)) : ''}${s.spec ? ', особое ' + sign(Number(s.spec)) : ''}${pb ? ', БП ' + sign(pb) : ''}${desp ? ', отчаянная +4' : ''}\
        ${frS ? ', трудный отход ' + sign(frS) : ''}${impT[k]}`,
    };
    L.push(
      `${nm[k]}: ${ST[s.st][0]}${s.desp ? ' (отчаянная)' : ''} — цель ${eff} (${R[k].parts}); бросок ${roll}, ${
        R[k].mos >= 0 ? 'успех на ' + R[k].mos : 'провал на ' + -R[k].mos
      }.`
    );
  });
  let w = R.a.mos > R.b.mos ? 'a' : R.b.mos > R.a.mos ? 'b' : '',
    margin = Math.abs(R.a.mos - R.b.mos);
  if (w && S[w].st === 'ind') {
    margin = B.indirect[w] ? Math.ceil(margin * 1.5) : margin * 2;
    L.push(`Непрямая атака: степень успеха ${B.indirect[w] ? '×1,5' : '×2'} = ${margin}.`);
  }
  if (w && S[w].st === 'skir') {
    margin = Math.floor(margin / 2);
    L.push(`Перестрелка: степень успеха вдвое меньше = ${margin}.`);
  }
  const row = lossRow(w ? Math.max(margin, 0) : 0),
    tie = !w || margin === 0;
  if (tie) w = '';
  const loss = { a: 0, b: 0 };
  if (tie) {
    loss.a = loss.b = 10;
  } else {
    loss[o(w)] = row[0];
    loss[w] = row[1];
  }
  // поправки стратегий к потерям (с. 51–53)
  ['a', 'b'].forEach(k => {
    const s = S[k].st,
      e = o(k),
      won = w === k;
    if (s === 'aoa' && won) loss[e] += 5;
    if (s === 'ddef' && (won || tie)) loss[e] += 5;
  });
  ['a', 'b'].forEach(k => {
    const s = S[k].st,
      e = o(k);
    if (s === 'fw') loss[e] = Math.floor(loss[e] / 2);
    if (s === 'fr') loss[e] = 0;
  });
  ['a', 'b'].forEach(k => {
    const s = S[k].st;
    // мобильная защита: −5% только при поражении или ничьей; перестрелка — всегда (с. 52–53)
    if ((s === 'mdef' && w !== k) || s === 'skir') loss[k] = Math.max(0, loss[k] - 5);
    if (s === 'fr') loss[k] = Math.max(0, loss[k] - 10);
    if ((s === 'aoa' || s === 'aod') && loss[k] > 0) loss[k] *= 2;
    if (S[k].desp) loss[k] += 10;
  });
  // бонус позиции (с. 55–56): у него только одна сторона; сначала снимается БП проигравшего, остаток идет победителю
  const dpb = tie ? 0 : row[2];
  const gain = (k, n, canGain) => {
    if (!n) return;
    const e = o(k);
    if (B.pbSide === e && B.pb > 0) {
      // Тотальная защита: проигравший теряет на 1 БП меньше (с. 52)
      const cut = S[e].st === 'aod' ? Math.max(0, n - 1) : n,
        left = B.pb - cut;
      if (left >= 0) {
        B.pb = left;
        if (!left) B.pbSide = '';
        n = 0;
      } else {
        B.pb = 0;
        B.pbSide = '';
        n = -left;
      }
    }
    if (n > 0 && canGain) {
      B.pb = (B.pbSide === k ? B.pb : 0) + n;
      B.pbSide = k;
    }
  };
  if (w) {
    const s = S[w].st,
      e = o(w);
    if (ST[s][1] === 'attack') gain(w, dpb, true);
    else if (s === 'raid') gain(w, dpb, false);
    if (S[e].st === 'mdef' || S[e].st === 'fw') gain(w, 1, true);
  }
  if (tie)
    ['a', 'b'].forEach(k => {
      if (S[k].st === 'mdef') gain(o(k), 1, true);
    });
  // потери тыла: при отступлении и от рейда по тылам (с. 53)
  B.rear = B.rear || { a: 0, b: 0 };
  ['a', 'b'].forEach(k => {
    const s = S[k].st,
      e = o(k);
    if ((s === 'fr' || (s === 'fw' && w === e)) && loss[k]) {
      B.rear[k] = Math.min(100, B.rear[k] + loss[k]);
      L.push(`Тыл ${nm[k]}: потери ${loss[k]}% (отступление) — всего ${B.rear[k]}%.`);
    }
    if (s === 'raid' && w === k && loss[e] && S[k].rear) {
      B.rear[e] = Math.min(100, B.rear[e] + loss[e]);
      L.push(`Рейд по тылам: потери ${loss[e]}% нанесены тылу ${nm[e]} (всего ${B.rear[e]}%), а не боевым частям.`);
      loss[e] = 0;
    }
  });
  B.cas.a = Math.min(100, B.cas.a + loss.a);
  B.cas.b = Math.min(100, B.cas.b + loss.b);
  B.round++;
  ['a', 'b'].forEach(k => {
    if (S[k].st === 'ind') B.indirect[k]++;
    B.lastInd[k] = S[k].st === 'ind';
  });
  L.push(tie ? 'Ничья.' : `Раунд выиграл: ${nm[w]}, степень успеха ${margin}.`);
  L.push(`Потери за раунд: ${nm.a} ${loss.a}%, ${nm.b} ${loss.b}%. Всего: ${nm.a} ${B.cas.a}%, ${nm.b} ${B.cas.b}%.`);
  L.push(B.pb ? `Бонус позиции: ${nm[B.pbSide]} ${sign(B.pb)}.` : 'Бонуса позиции нет.');
  ['a', 'b'].forEach(k => {
    if (S[k].st === 'rally' && sp.includes(k) && B.cas[k] < 100)
      L.push(`${nm[k]}: бросок Лидерства−2 командира. При успехе войска собраны — сними отметку «застигнута врасплох» (с. 52).`);
  });
  // превратности войны (с. 56–57)
  ['a', 'b'].forEach(k => {
    const base = misf(loss[k]);
    if (base)
      L.push(
        HTM`Превратности войны, ${nm[k]}: бросок 3d6 за ${MassCmd.who(X[k])}; ранен при результате не больше ${base}${S[k].desp ? ' +1 (отчаянная стратегия)' : ''} \
          + его модификатор риска (командир: ${base + (Number(S[k].risk) || 0) + (S[k].desp ? 1 : 0)}); +1 с Фанатичным или Несдержанным элементом, −1 с элементом поддержки \
          или в тылу. Ранение 2d−1 ЕЖ; критический успех — 6d или сдаться. Новый командир сразу бросает Лидерство: провал — войска застигнуты врасплох.`
      );
  });
  // исход (с. 57)
  const frK = ['a', 'b'].find(k => S[k].st === 'fr'),
    fwK = ['a', 'b'].find(k => S[k].st === 'fw' && (w === k || tie));
  ['a', 'b'].forEach(k => {
    // уничтоженная армия теряет и тыл (с. 59)
    if (B.cas[k] >= 100 && B.rear[k] < 100) {
      B.rear[k] = 100;
      L.push(`${nm[k]}: армия уничтожена — силы тылового обеспечения тоже.`);
    }
  });
  if (B.cas.a >= 100 || B.cas.b >= 100)
    B.over =
      B.cas.a >= 100 && B.cas.b >= 100
        ? 'Взаимное уничтожение: обе армии дошли до 100% потерь.'
        : `Победа: ${nm[B.cas.a >= 100 ? 'b' : 'a']} — противник дошел до 100% потерь.`;
  else if (frK) B.over = `Победа: ${nm[o(frK)]} — ${nm[frK]} полностью отступает.`;
  else if (fwK) B.over = `Победа: ${nm[o(fwK)]} — ${nm[fwK]} вышел из боя, отступив с боем.`;
  if (B.over) {
    const win = /Победа: (.+?) —/.exec(B.over),
      wk = win ? (win[1] === nm.a ? 'a' : 'b') : '';
    L.push(B.over);
    if (wk) {
      const half = halfWin(B.cas[wk]),
        lk = o(wk);
      L.push(
        HTM`После боя: потери победителя (${nm[wk]}) уменьшаются вдвое с округлением до 5% — ${half}%; СО после боя ${fmt(bs['s' + wk].ts * (1 - half / 100))}. Проигравший \
          потерь не возвращает: ${B.cas[lk]}%, СО ${fmt(bs['s' + lk].ts * (1 - B.cas[lk] / 100))}; половина потерь — убитые, остальные бежали или сдались. Если победитель \
          преследует или остается на поле, потери пересчитываются.`
      );
      B.after = { [wk]: half, [lk]: B.cas[lk] };
      B.afterRaw = B.cas[wk];
    } else {
      // взаимное уничтожение: обе стороны считаются как победитель (с. 58)
      B.after = { a: halfWin(B.cas.a), b: halfWin(B.cas.b) };
      B.afterRaw = 0;
      L.push(`После боя обе армии собирают уцелевших: потери ${nm.a} ${B.after.a}%, ${nm.b} ${B.after.b}%.`);
    }
    L.push(lootLine(B, bs, wk, nm));
  }
  B.log.unshift({ r: B.round, lines: L });
  done();
}
// добыча (с. 59): 1/5 цены создания проигравшего × его итоговый процент потерь; грабить поле 30 минут при 1–9 элементах,
// вдвое дольше за каждый десятикратный рост числа элементов
export function lootLine(B, bs, wk, nm) {
  const n = bs.sa.n + bs.sb.n,
    mins = 30 * Math.pow(2, Math.max(0, String(Math.max(1, Math.floor(n))).length - 1)),
    time = mins < 60 ? mins + ' мин' : fmt(mins / 60) + ' ч',
    part = k => (bs['s' + k].raise * (B.cas[k] || 0)) / 100 / 5;
  if (!wk) return `Добыча на поле: ${nm.a} оставляет снаряжения примерно на $${money(part('a'))}, ${nm.b} — на $${money(part('b'))}.`;
  const lk = wk === 'a' ? 'b' : 'a';
  return `Добыча (если ${nm[wk]} держит поле): снаряжение примерно на $${money(part(lk))} (продать можно около 20% от этого), на сбор нужно ${time}.`;
}
// пленные (с. 59): сдавшиеся элементы × людей в элементе, за вычетом процента потерь; для добычи сдавшийся элемент
// считается потерянным на 100% — к добыче прибавляется 1/5 цены его создания за долю, не вошедшую в потери
export function prisoners(B, bs, lk, n, men) {
  const cas = Math.min(100, Math.max(0, Number((B.after || {})[lk] ?? B.cas[lk]) || 0)),
    s = bs['s' + lk],
    q = Math.max(0, Math.min(s.n, Number(n) || 0)),
    per = s.n ? s.raise / s.n : 0;
  return { cas, men: Math.round(q * (Number(men) || 0) * (1 - cas / 100)), loot: (q * per * (1 - cas / 100)) / 5 };
}
// состязание разведки перед боем (с. 41–43, 70: «Состязание разведки», «Таблица ландшафта и неожиданности»)
export function recon() {
  const B = M.db.battle,
    A = bArmy(B, 'a'),
    E = bArmy(B, 'b');
  if (!A || !E) return toast('Выбери обе армии', 'bad');
  const rc = (B.recon = B.recon || { a: { sk: 12, mod: 0 }, b: { sk: 12, mod: 0 } }),
    K = B.kind || 'field';
  // открытый океан — 8, остров, пляж, побережье — 6 (с. 70)
  let rate = K === 'ocean' ? 8 : K === 'coast' ? 6 : TR[B.terrain] || 6;
  if (B.night) rate = Math.ceil(rate / 2);
  if (B.weather) rate -= 1;
  rate = Math.max(1, rate);
  // бонусы превосходства разведки и в воздухе добавляются сами (с. 42, 70); до боя он считается спланированным
  const bs = basics({ ...B, meet: false }),
    supB = k => (bs[k].sup['Разв'] || 0) + (bs[k].sup['Воз'] || 0);
  const R = {};
  ['a', 'b'].forEach(k => {
    const eff = (Number(rc[k].sk) || 0) + (Number(rc[k].mod) || 0) + supB(k),
      roll = r3();
    R[k] = { eff, roll, mos: eff - roll, cf: critFail(roll, eff) };
  });
  const nm = { a: A.name, b: E.name },
    sb = k => (supB(k) ? `, превосходство ${sign(supB(k))}` : ''),
    L = [
      `Разведка. Рейтинг ландшафта ${rate}. ${nm.a}: цель ${R.a.eff}${sb('a')}, бросок ${R.a.roll}. ${nm.b}: цель ${R.b.eff}${sb('b')}, бросок ${R.b.roll}.`,
    ];
  const w = R.a.mos > R.b.mos ? 'a' : R.b.mos > R.a.mos ? 'b' : '',
    m = Math.abs(R.a.mos - R.b.mos);
  B.surp = B.surp0 = B.ambush = '';
  if (R.a.cf && R.b.cf) {
    // обе стороны провалились критически: встречный бой, обе застигнуты врасплох (с. 43)
    B.meet = true;
    B.surp = B.surp0 = 'ab';
    L.push('Обе стороны провалились критически: встречный бой, обе армии застигнуты врасплох (отметки поставлены).');
  } else if (w) {
    const lk = w === 'a' ? 'b' : 'a';
    if (m >= rate + 5) {
      B.ambush = w;
      B.surp = B.surp0 = lk;
      L.push(
        `${nm[w]} выигрывает на ${m} и устраивает засаду: в первом раунде ему доступна любая стратегия, кроме защитной, и бонус защиты при ней; ${nm[lk]} застигнут врасплох (отметки поставлены).`
      );
    } else if (m >= rate)
      L.push(
        `${nm[w]} выигрывает на ${m} и застает противника врасплох: если он начнет встречный бой, отметь «застигнута врасплох» у ${nm[lk]}; в спланированном бою — как инициатива.`
      );
    else
      L.push(
        `${nm[w]} выигрывает на ${m} и получает инициативу: выбирает спланированный или встречный бой; в спланированном бонус защиты у него.`
      );
    B.meet = false;
  } else {
    const d = d6();
    const pitched = d <= rate;
    B.meet = !pitched;
    L.push(`Ничья. Бросок 1d: ${d} — ${pitched ? 'спланированный бой' : 'встречный бой (отметка поставлена)'}.`);
  }
  B.log.unshift({ r: 0, lines: L });
  done();
}
// преследование отступающих (с. 57–58): бросок 1d, если командир не удержал войска броском Лидерства.
// Преследование и стоянка меняют потери до того, как потери победителя уменьшаются вдвое (с. 58)
export function pursuit(force) {
  const B = M.db.battle,
    win = /Победа: (.+?) —/.exec(B.over || '');
  if (!win || !B.after || B.pursued) return;
  const A = bArmy(B, 'a'),
    wk = win[1] === A.name ? 'a' : 'b',
    lk = wk === 'a' ? 'b' : 'a',
    bs = basics(B),
    d = force || d6(),
    L = [];
  if (d <= 3) {
    const add = 5 + (bs[wk].sup['Кав'] ? 5 : 0) + (bs[wk].sup['Воз'] ? 5 : 0);
    B.after[lk] = Math.min(100, B.after[lk] + add);
    const rl = d6() * 5;
    B.rear = B.rear || { a: 0, b: 0 };
    B.rear[lk] = Math.min(100, B.rear[lk] + rl);
    L.push(`Преследование (1d: ${d}): потери проигравшего +${add}% — всего ${B.after[lk]}%. Его тыл теряет ${rl}% (всего ${B.rear[lk]}%).`);
  } else {
    const raw = Math.max(0, (B.afterRaw != null ? Number(B.afterRaw) : B.after[wk] * 2) - 5);
    B.afterRaw = raw;
    B.after[wk] = halfWin(raw);
    L.push(`Остались на поле (1d: ${d}): потери победителя −5% до уменьшения вдвое — ${raw}%, после боя ${B.after[wk]}%.`);
  }
  B.pursued = true;
  B.log.unshift({ r: B.round, lines: L });
  done();
}
// ---------- выделение отряда: раздел сил между сражениями и подчиненная команда (с. 62) ----------
export function detach(A, pct, picks) {
  const N = { id: uid(), name: A.name + (picks ? ' — отряд' : ` — часть ${pct}%`), skill: A.skill, units: [] };
  if (A.lead != null) N.lead = A.lead;
  A.units.forEach((u, i) => {
    const q = Math.max(0, Number(u.qty) || 0),
      n = Math.min(q, picks ? Math.max(0, Number(picks[i]) || 0) : Math.round((q * pct) / 100));
    if (!n) return;
    N.units.push({ ...clone(u), qty: n });
    u.qty = q - n;
  });
  if (!N.units.length) return null;
  A.units = A.units.filter(u => (Number(u.qty) || 0) > 0);
  M.db.armies.push(N);
  return N;
}
// ---------- оружие массового поражения (с. 63) ----------
// химическое: элементы с плохим снаряжением и все с ТУ ниже, чем у атакующего, кроме герметичных, сразу теряют 40%; остальные в костюмах
// — их командир −2 к Стратегии
// ядерное: уничтожено 90% войск, герметичных — 40%
export function wmd(kind, k, tlAtk) {
  const B = M.db.battle,
    T = [army(B[k]), army(B[k + '2'])].filter(Boolean);
  if (!T.length) return toast('Выбери армии', 'bad');
  M.db.undoWmd = JSON.stringify(M.db.armies);
  let hit = 0,
    n = 0;
  T.forEach(A =>
    A.units.forEach(u => {
      const q = Math.max(0, Number(u.qty) || 0),
        herm = !!(u.f || {}).herm;
      let p = 0;
      if (kind === 'nuke') p = herm ? 40 : 90;
      else if (!herm && ((u.qe || 'basic') === 'poor' || (Number(u.tlNow) || u.tl) < tlAtk)) p = 40;
      n += q;
      if (!p) return;
      const lost = Math.ceil((q * p) / 100);
      u.qty = q - lost;
      hit += lost;
    })
  );
  const nm = T.map(A => A.name).join(' + ');
  let line;
  if (kind === 'nuke') {
    sfx('nuke.mp3', 0.7, 'shotSnd');
    line = `Ядерный удар по «${nm}»: уничтожено элементов ${hit} из ${n} (90%, герметичные 40%). Силы тылового обеспечения уничтожены.`;
  } else {
    B.chem = B.chem || {};
    const o = k === 'a' ? 'b' : 'a';
    if (B.chem[k + 'Used']) {
      // обе стороны применили химическое оружие: штрафы к Стратегии отменяются, потери остаются
      B.chem = { aUsed: true, bUsed: true };
    } else {
      B.chem[k] = true;
      B.chem[o + 'Used'] = true;
    }
    line = HTM`Химическая атака по «${nm}» (ТУ атакующего ${tlAtk}): потеряно элементов ${hit} из ${n} (40% у плохо снаряженных и у тех, чей ТУ ниже; герметичные не \
      страдают). ${B.chem[k] ? 'Остальные в защитных костюмах: командир −2 к Стратегии.' : 'Обе стороны применили химическое оружие: штрафы к Стратегии отменены.'}`;
  }
  B.log.unshift({ r: 0, lines: [line] });
  done();
}

// Листы значков экипировки (Leonardo, сетка 4×4 на пурпурном фоне) → app/assets/items/<имя>.webp.
// Лист режется на 16 равных клеток, пурпурный фон вырезается, предмет обрезается по контуру и ставится в квадрат 160×160.
// Какой лист какой категории и имена клеток — в списке SHEETS (порядок предметов — как в design/icons-leonardo/PROMPT.md).
// Запуск: node tools/item-icons-import.js <папка с листами> [--to <папка вместо app/assets/items>] [--peek <png>]
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const src = process.argv[2],
  ti = process.argv.indexOf('--to'),
  pk = process.argv.indexOf('--peek'),
  OUT = ti > 0 ? path.resolve(process.argv[ti + 1]) : path.join(__dirname, '..', 'app/assets/items');
// файл листа определяется по слову в имени; имена клеток — слева направо, сверху вниз
const SHEETS = [
  [
    /перчат|наруч|glove/i,
    'gloves-cloth gloves-leather gloves-fingerless gloves-padded gloves-studded gloves-mail gauntlets-plate gauntlets-spiked gauntlets-scale bracer-archer bracers-leather bracers-steel wraps-mage mittens-fur gauntlets-clawed gauntlets-ornate',
  ],
  [
    /элементов брони|доспехов и одеяний|torso|кирас|body/i,
    'body-shirt body-gambeson body-jerkin body-studded body-hide body-mail body-scale body-lamellar body-brigandine body-breastplate body-plate body-robe body-cloak body-furcoat body-ringmail body-ornate',
  ],
  [
    /для ног|leg/i,
    'legs-cloth legs-leather legs-padded legs-studded legs-mail legs-scale legs-greaves legs-cuisses legs-plate legs-fur legs-kilt legs-robe legs-knee legs-shin legs-tassets legs-ornate',
  ],
  [
    /обув|сапог|boot/i,
    'boots-shoes boots-sandals boots-leather boots-riding boots-fur boots-padded boots-studded boots-mail boots-plate boots-spiked boots-thief boots-mage boots-work boots-winter boots-clogs boots-ornate',
  ],
  [
    /шлем|головн|helm|head/i,
    'head-cap head-hood head-leather head-coif head-mail head-open head-nasal head-kettle head-barbute head-great head-horned head-winged head-magehat head-circlet head-furhat head-mask',
  ],
  [
    /снаряжени|щит|gear|shield/i,
    'shield-buckler shield-round shield-kite shield-heater shield-tower shield-spiked shoulders-leather shoulders-plate shoulders-spiked mantle-fur belt-leather belt-pouches belt-war cloak-short cloak-long cloak-hooded',
  ],
  [
    /клинк|blade/i,
    'blade-dagger blade-stiletto blade-knife blade-short blade-arming blade-broad blade-long blade-great blade-rapier blade-saber blade-scimitar blade-falchion blade-katana blade-cleaver blade-machete blade-ornate',
  ],
  [
    /стрелков|метательн|ranged|лук/i,
    'bow-short bow-long bow-recurve crossbow - sling quiver arrows bolts throwing-knife throwing-axe javelin blowgun bolas pistol-flint musket',
  ],
  [
    /современ|огнестрел|modern|firearm/i,
    'gun-pistol gun-revolver gun-smg gun-rifle gun-sniper gun-shotgun mag-pistol mag-rifle ammo-box grenade knife-combat vest-tactical helmet-ballistic gasmask scope laser-sight',
  ],
  [
    /маги|украшен|magic|jewel/i,
    'wand-wood wand-crystal staff-gnarled staff-crystal spellbook scroll rune-stone orb amulet ring ring-signet pendant talisman totem potion-vial potion-flask',
  ],
  [
    /путешеств|поход|travel|adventur/i,
    'backpack pouch sack chest rope torch lantern bedroll waterskin rations tinderbox lockpicks healing-kit map spyglass coin-purse',
  ],
  [
    /tools|инструмент/i,
    'saw whetstone hammer-smith pickaxe-miner knife-skinning fishing-rod scales knitting spinning-wheel wheelbarrow plow toolkit climbing-gear grapple spike cable',
  ],
  [/food|еда/i, 'bread flatbread pie apple banana jerky ham roast cheese fish wine ale ore-copper ore-iron ore-silver herbs-flowers'],
  [
    /equestrian|верхов/i,
    'saddle saddle-war bridle horseshoes saddlebags spurs stirrups clothes clothes-formal clothes-winter cosmetics candle matches fuel-can life-jacket bandages',
  ],
  [
    /electronics|электроник/i,
    'binoculars nvg camera videocam phone satphone recorder batteries gps handcuffs bug-detector bug disguise-kit beacon tv typewriter',
  ],
  [
    /mounts|ездов/i,
    'mount-horse mount-ram mount-wolf mount-sabercat mount-raptor mount-kodo mount-ostrich mount-skeletal coin-copper coin-silver coin-gold powerstone thread flask-leather bait-jar -',
  ],
  [
    /armor-suits|скафандр/i,
    'armor-segmented armor-laminar coat-buff loincloth-fur sleeves-cloth sleeves-mail skirt-studded vest-flak suit-ballistic suit-hazmat suit-space suit-combat parachute scuba suitcase antibiotics',
  ],
  [
    /martial|единоборств/i,
    'nunchaku kusari scythe sai stake crowbar chainsaw baton war-fan cane bolas lasso shuriken dart holster-belt holster-shoulder',
  ],
  [
    /оружи|weapon|axes/i,
    'axe-hatchet axe-battle axe-double axe-great mace-spiked mace-flanged flail-morning hammer-war hammer-maul flail-ball club-studded staff-quarter pole-spear pole-halberd pole-glaive pole-pike',
  ],
];
if (!src || !fs.existsSync(src)) {
  console.log('Укажи папку с листами: node tools/item-icons-import.js <папка>');
  process.exit(1);
}
(async () => {
  // листы extra-* другого вида (темные плашки 4×3) идут через tools/item-icons-dark.js
  const files = fs.readdirSync(src).filter(f => /\.(png|jpe?g|webp)$/i.test(f) && !/^extra-/i.test(f));
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(),
    p = await b.newPage(),
    used = new Set(),
    done = [],
    peek = [];
  for (const [re, names] of SHEETS) {
    // если подходят два листа одной категории — берется более поздний
    const fit = files
      .filter(f => re.test(f) && !used.has(f))
      .sort((x, y) => fs.statSync(path.join(src, y)).mtimeMs - fs.statSync(path.join(src, x)).mtimeMs);
    if (!fit.length) continue;
    fit.forEach(f => used.add(f));
    const f = fit[0],
      mime = /\.png$/i.test(f) ? 'image/png' : /\.webp$/i.test(f) ? 'image/webp' : 'image/jpeg',
      url = `data:${mime};base64,${fs.readFileSync(path.join(src, f)).toString('base64')}`;
    const cells = await p.evaluate(async url => {
      const im = new Image();
      im.src = url;
      await im.decode();
      const W = im.width,
        H = im.height,
        c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0);
      const D = g.getImageData(0, 0, W, H),
        a = D.data;
      // пурпурный ключ → прозрачность, край без розовой каймы
      for (let i = 0; i < a.length; i += 4) {
        const dist = Math.hypot(255 - a[i], a[i + 1], 255 - a[i + 2]),
          m = Math.min(a[i], a[i + 2]) - a[i + 1];
        if (dist < 70) {
          a[i + 3] = 0;
          continue;
        }
        if (dist < 150) a[i + 3] = Math.round(255 * ((dist - 70) / 80));
        if (m > 20 && dist < 220) {
          a[i] = Math.max(0, a[i] - m);
          a[i + 2] = Math.max(0, a[i + 2] - m);
          a[i + 3] = Math.round(a[i + 3] * Math.max(0, 1 - m / 120));
        }
      }
      g.putImageData(D, 0, 0);
      const out = [],
        cw = W / 4,
        ch = H / 4,
        S = 160;
      for (let r = 0; r < 4; r++)
        for (let q = 0; q < 4; q++) {
          const x0 = Math.round(q * cw),
            y0 = Math.round(r * ch),
            x1 = Math.round((q + 1) * cw),
            y1 = Math.round((r + 1) * ch);
          let bx0 = x1,
            by0 = y1,
            bx1 = x0,
            by1 = y0;
          for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++)
              if (a[(y * W + x) * 4 + 3] > 60) {
                if (x < bx0) bx0 = x;
                if (x > bx1) bx1 = x;
                if (y < by0) by0 = y;
                if (y > by1) by1 = y;
              }
          const o = document.createElement('canvas');
          o.width = o.height = S;
          if (bx1 > bx0) {
            const w = bx1 - bx0 + 1,
              h = by1 - by0 + 1,
              k = Math.min((S - 8) / w, (S - 8) / h);
            o.getContext('2d').drawImage(c, bx0, by0, w, h, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k);
          }
          out.push(o.toDataURL('image/webp', 0.9));
        }
      return out;
    }, url);
    names.split(' ').forEach((n, i) => {
      if (n === '-') return;
      fs.writeFileSync(path.join(OUT, n + '.webp'), Buffer.from(cells[i].split(',')[1], 'base64'));
      done.push(n);
      peek.push([n, cells[i]]);
    });
    console.log(`${f} → ${names.split(' ').length}`);
  }
  if (pk > 0) {
    await p.setViewportSize({ width: 1640, height: 900 });
    await p.setContent(
      '<body style="margin:0;background:#12222c;display:flex;flex-wrap:wrap;font:10px sans-serif;color:#9cc">' +
        peek.map(([n, u]) => `<div style="width:100px;text-align:center"><img src="${u}" width="72"><br>${n}</div>`).join('') +
        '</body>'
    );
    await p.screenshot({ path: process.argv[pk + 1], fullPage: true });
  }
  await b.close();
  // список имеющихся значков — приложение берет только их
  const have = fs
    .readdirSync(OUT)
    .filter(f => /.webp$/.test(f))
    .map(f => f.replace(/.webp$/, ''))
    .sort();
  fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify(have));
  console.log(`Готово: ${done.length}. Папка: ${OUT}`);
  const skip = files.filter(f => !used.has(f));
  if (skip.length) console.log('Не разобрано (нет такой категории в SHEETS): ' + skip.join(', '));
})();

// Готовит icons.json и копирует картинки в app/systems/avpp/art/items (avpp.json не трогает)
const fs = require('fs'), path = require('path');
const R = path.resolve(__dirname, '..', '..');
const MAP = {
  'av-ing1': 'mat-raw-5', 'av-ing2': 'mat-cloth-1', 'av-ing3': 'mat-cloth-5', 'av-ing5': 'mat-herb-14', 'av-ing6': 'mat-herb-15',
  'av-ing7': 'mat-herb-12', 'av-ing8': 'mat-herb-9', 'av-ing13': 'mat-herb-11', 'av-ing19': 'mat-raw-11', 'av-ing21': 'mat-raw-11',
  'av-ing24': 'mat-raw-11', 'av-ing31': 'mat-raw-11', 'av-ing29': 'mat-raw-9', 'av-ing30': 'mat-raw-9', 'av-ing33': 'cable',
  'av-ing34': 'mat-reagent-10', 'av-ing35': 'mat-reagent-8', 'av-ing36': 'mat-ore-13', 'av-ing37': 'mat-ore-11', 'av-ing42': 'mat-cloth-7',
  'av-ing43': 'mat-reagent-4', 'av-ing44': 'mat-reagent-6', 'av-ing45': 'mat-gem-10', 'av-ing46': 'mat-reagent-7'
};
const icons = {};
for (const id in MAP) {
  const dst = path.join(R, 'app/systems/avpp/art/items', id + '.webp');
  fs.copyFileSync(path.join(R, 'app/assets/items', MAP[id] + '.webp'), dst);
  icons[id] = 'systems/avpp/art/items/' + id + '.webp';
}
fs.writeFileSync(path.join(__dirname, 'icons.json'), JSON.stringify(icons, null, 1));
console.log(Object.keys(icons).length);

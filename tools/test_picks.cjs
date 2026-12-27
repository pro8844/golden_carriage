const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const pool = require('../assets/monthly-picks.json');
const code = fs.readFileSync(__dirname + '/../assets/picks.js', 'utf8');
const {matchPicks, picksById, comparisonActive} = vm.runInNewContext(
  code + '\n({matchPicks, picksById, comparisonActive})');
const items = pool.map(({name, size, vendor}, id) => ({
  id, n: '(영외) ' + name, s: size, v: vendor, p: 100
}));
function select(now) {
  matchPicks(items, pool, now);
  assert.equal(picksById.size, 8);
  assert.equal(new Set([...picksById.values()].map(p => p.tag)).size, 8);
  return [...picksById.keys()].sort();
}
const jan = Date.parse('2027-01-01T00:00:00+09:00');
pool.forEach(p => p.offer.checked = '2026-12-27');
assert.notDeepEqual(select(jan - 1), select(jan));
let previous = select(jan);
for (let month = 1; month <= 13; month++) {
  const date = new Date(Date.UTC(2027, month, 1));
  pool.forEach(p => p.offer.checked = date.toISOString().slice(0, 10));
  const ids = select(+date);
  assert.notDeepEqual(ids, previous);
  previous = ids;
}
const offer = {price: 1000, checked: '2027-01-01'};
assert.equal(comparisonActive(offer, jan - 1), false);
assert.equal(comparisonActive(offer, jan), true);
assert.equal(comparisonActive(offer, jan + 32 * 86400000), false);
matchPicks([{...items[0], s: '0ml'}, {...items[1], p: 0}], pool, jan);
assert.equal(picksById.size, 0);
matchPicks(items, [], jan);
assert.equal(picksById.size, 0);
console.log('KST rotation, availability and expiry OK');

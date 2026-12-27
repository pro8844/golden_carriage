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

const blogs = require('../assets/blog-picks.json');
const {blogRanking, blogHtml, priceComparison, blogPicksById} = vm.runInNewContext(
  code + '\n({blogRanking, blogHtml, priceComparison, blogPicksById})',
  {URL, escapeHtml: value => String(value)});
const catalog = blogs.products.map(({name, size, vendor}, id) => ({
  id, n: '(영외) ' + name, s: size, v: vendor, c:'test', p:1000
}));
const ranking = blogRanking(catalog, blogs);
assert.ok(ranking.length > 0);
assert.equal(ranking.length, blogs.products.length);
for (const [index, row] of ranking.entries()) {
  assert.equal(row.count, row.pick.mentions.length);
  assert.equal(row.rank, ranking.findIndex(r => r.count === row.count) + 1);
  if (index) assert.ok(row.count <= ranking[index-1].count);
}
const html = blogHtml(catalog, blogs, pool);
assert.equal((html.match(/class="blog-item"/g) || []).length, ranking.length);
assert.equal((html.match(/class="rec-compare"/g) || []).length, ranking.length);
assert.equal((html.split('<details>')[1].match(/<a href=/g) || []).length, Object.keys(blogs.sources).length);
assert.equal(blogPicksById.size, ranking.length);
const pack = {name:'마스크', size:'25ml', offer:{shop:'몰', url:'https://example.com', price:10500,
  checked:'2027-01-01', until:'2027-01-02', pack:10, unit:'매'}};
const compare = (p, time=jan) => priceComparison({p}, pack, time);
assert.match(compare(590), /10매 10,500원 → 1매 1,050원/);
assert.match(compare(590), /군마트가 1매당 460원 저렴/);
assert.match(compare(1100), /온라인이 1매당 50원 저렴/);
assert.match(compare(1050), /같은 가격/);
assert.doesNotMatch(compare(590, jan + 2*86400000), /저렴|10,500/);
assert.match(priceComparison({p:100}, {name:'test',size:'1개'}), /현재가 확인/);
assert.equal(blogHtml([], blogs), '');
assert.equal(blogHtml(catalog, null), '');
const duplicate = structuredClone(blogs);
const key = duplicate.products[0].mentions[0];
duplicate.sources.alias = duplicate.sources[key];
duplicate.sources.old = {date:'2000-01-01', url:'https://old.example.org'};
duplicate.products[0].mentions = [key, key, 'alias', 'old'];
assert.equal(blogRanking(catalog, duplicate).length, ranking.length - 1);
assert.equal(blogRanking(catalog.slice(1), blogs).length, ranking.length - 1);
console.log('Blog references, dates, deduplication and ranks OK');

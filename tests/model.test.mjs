/**
 * Run with: npm test   (node tests/model.test.mjs)
 *
 * These pin the four judgement calls the page makes, so a change to the rules shows
 * up as a failing test rather than a wrong number on the page.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStory, parseFiledDate } from '../assets/model.js';

const payload = JSON.parse(readFileSync(new URL('../data/filings.json', import.meta.url)));
const story = buildStory(payload);

const byFy = (fy) => story.years.find((year) => year.fy === fy);
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok  ${name}`);
}

test('both date formats read as the same day', () => {
  assert.equal(parseFiledDate('29/10/2019').iso, '2019-10-29');
  assert.equal(parseFiledDate('2019-10-29').iso, '2019-10-29');
  assert.equal(parseFiledDate('31/02/2019').iso, null, 'an impossible date is rejected, not guessed');
  assert.equal(parseFiledDate('not-a-date').iso, null);
});

test('the duplicate filing is counted once', () => {
  assert.equal(story.rawCount, 19);
  assert.equal(story.rows.length, 18);
  assert.equal(story.duplicates.length, 1);
  assert.equal(story.duplicates[0].kept.id, 'S1081');
});

test('rupees, lakhs and crores are all read in lakh', () => {
  assert.equal(byFy('2016-17').revenueLakh, 18.4); // 1,840,000 rupees
  assert.equal(byFy('2018-19').revenueLakh, 214.7); // 214.7 lakh
  assert.equal(byFy('2022-23').revenueLakh, 638); // 6.38 crore
  assert.equal(byFy('2022-23').profitLakh, 54);
});

test('the revised filing wins for 2021-22', () => {
  const year = byFy('2021-22');
  assert.equal(year.id, 'S1171');
  assert.equal(year.revenueLakh, 412.9);
  assert.equal(year.superseded[0].id, 'S1166');
  assert.equal(year.superseded[0].revenueLakh, 402.9);
});

test('the 2023-24 unit error is caught and corrected', () => {
  const year = byFy('2023-24');
  assert.equal(year.corrected, true);
  assert.equal(year.unitSuspect.asFiledLakh, 8.91);
  assert.equal(year.revenueLakh, 891);
  assert.equal(year.profitLakh, 77);
});

test('the missing year stays missing', () => {
  const year = byFy('2020-21');
  assert.equal(year.missing, true);
  assert.equal(year.revenueLakh, null);
  assert.equal(story.years.length, 9, 'nine years from 2016-17 to 2024-25, gap included');
});

test('the loan chronology break is reported', () => {
  assert.ok(story.issues.find((issue) => issue.key === 'loan'), 'a loan issue is raised');
});

test('every issue the brief asks for is found', () => {
  const keys = story.issues.map((issue) => issue.key).sort();
  assert.deepEqual(keys, ['duplicate', 'gap', 'loan', 'losses', 'revision', 'unit-error', 'units']);
});

test('totals include the loss years and the corrected year', () => {
  assert.equal(Math.round(story.totals.profitLakh * 10) / 10, 259.7);
  assert.equal(story.totals.lossYears, 2);
});

test('an empty file does not throw', () => {
  const empty = buildStory({ company: 'X', filings: [] });
  assert.equal(empty.years.length, 0);
  assert.equal(empty.totals.reportedYears, 0);
});

test('a damaged file keeps the records it can read', () => {
  const broken = buildStory({
    company: 'X',
    filings: [
      { id: 'A', form: 'Accounts', filed: '2017-10-28', financial_year: '2016-17', unit: 'lakhs', revenue: 10, profit: 1 },
      { id: 'B', form: 'Accounts', filed: 'nope', financial_year: '2017-18', unit: 'lakhs', revenue: 20, profit: 2 },
      { id: 'C', form: 'Accounts', filed: '2019-10-29', financial_year: '2018-19', unit: 'dollars', revenue: 30, profit: 3 },
      null,
    ],
  });
  assert.equal(broken.rows.length, 1);
  assert.equal(broken.unreadable.length, 3);
});

test('numeric strings are accepted', () => {
  const story2 = buildStory({
    company: 'X',
    filings: [
      { id: 'A', form: 'Accounts', filed: '2017-10-28', financial_year: '2016-17', unit: 'lakhs', revenue: '96.4', profit: '4.1' },
    ],
  });
  assert.equal(story2.years[0].revenueLakh, 96.4);
});

console.log(`\n${passed} checks passed`);

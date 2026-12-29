// Law of the copyright year (web/magic/copyright.ts), checked without a browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { copyrightYear } from '../magic/copyright.ts';

type Year = (now: Date) => number;

/** Returns the problems of a copyright year: it follows the clock and never precedes publication. */
function yearLaws(year: Year): string[] {
  const problems: string[] = [];
  if (year(new Date(2026, 11, 31, 23, 59, 59)) !== 2026) problems.push('the year changes before New Year');
  if (year(new Date(2027, 0, 1)) !== 2027) problems.push('the year does not follow the clock');
  if (year(new Date(2020, 0, 1)) !== 2026) problems.push('a clock set before publication moves the year back');
  return problems;
}

test('the copyright year follows the clock and never precedes publication', () => {
  assert.deepEqual(yearLaws(copyrightYear), []);
});

test('the year law rejects a frozen year and a year without a lower bound', () => {
  assert.deepEqual(yearLaws(() => 2026), ['the year does not follow the clock']);
  assert.deepEqual(yearLaws((now) => now.getFullYear()), ['a clock set before publication moves the year back']);
});

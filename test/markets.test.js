import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildQuote, roundMetric } from '../api/markets.js';

const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

const BRENT = { symbol: 'BZ=F', name: 'Brent Crude', unit: '/bbl', category: 'commodity', baseline: 75 };

function chart({ price, prevClose, closes }) {
  return {
    meta: {
      regularMarketPrice: price,
      chartPreviousClose: prevClose,
      currency: 'USD',
    },
    indicators: { quote: [{ close: closes }] },
  };
}

test('unchanged prices keep a 0% day change, month change, and baseline impact', () => {
  const quote = buildQuote(BRENT, chart({
    price: 75,
    prevClose: 75,
    closes: [75, 75, 75],
  }));

  assert.equal(quote.price, 75);
  assert.equal(quote.dayChange, 0);
  assert.equal(quote.monthChange, 0);
  assert.equal(quote.warImpact, 0);
});

test('missing previous close still reports day change as unavailable', () => {
  const quote = buildQuote(BRENT, chart({
    price: 80,
    prevClose: null,
    closes: [78, 80],
  }));

  assert.equal(quote.dayChange, null);
  assert.equal(quote.monthChange, 2.56);
  assert.equal(quote.warImpact, 6.67);
});

test('nonzero moves still round to two decimal places', () => {
  const quote = buildQuote(BRENT, chart({
    price: 82.5,
    prevClose: 80,
    closes: [75, 82.5],
  }));

  assert.equal(quote.dayChange, 3.13);
  assert.equal(quote.monthChange, 10);
  assert.equal(quote.warImpact, 10);
});

test('roundMetric keeps zero and drops missing or non-finite values', () => {
  assert.equal(roundMetric(0), 0);
  assert.equal(roundMetric(-0), 0);
  assert.equal(roundMetric(1.234), 1.23);
  assert.equal(roundMetric(null), null);
  assert.equal(roundMetric(undefined), null);
  assert.equal(roundMetric(Number.NaN), null);
});

test('market cards treat a 0% stress component as a real value', () => {
  assert.match(indexHtml, /oilImpact!=null\?stress\.components\.oilImpact\.toFixed\(1\)/);
  assert.match(indexHtml, /sp500Month!=null\?stress\.components\.sp500Month\.toFixed\(1\)/);
  assert.match(indexHtml, /q\.dayChange!==null\?q\.dayChange\.toFixed\(1\)/);
  assert.match(indexHtml, /q\.warImpact!==null\?\(q\.warImpact>0\?'\+':''\)\+q\.warImpact\.toFixed\(0\)/);
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testDirectory, '..');
const html = fs.readFileSync(path.join(root, 'phx-land-leads.html'), 'utf8');
const HOUSE_COMP_POLICY_ID = 'home-3800-25pct-3m-v2';
const fixtures = JSON.parse(fs.readFileSync(path.join(testDirectory, 'underwriting-fixtures.json'), 'utf8')).cases;

test('every inline page script parses', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes]) => !/\bsrc\s*=|\btype\s*=\s*["']application\//i.test(attributes));
  assert.ok(scripts.length > 0, 'Found inline scripts');
  for (const [index, [, , source]] of scripts.entries()) {
    assert.doesNotThrow(() => new vm.Script(source), `inline script ${index + 1}`);
  }
});

// Compile progressively so nested functions, comments and template strings use
// V8's parser rather than a brittle brace-counting regular expression.
function declaration(name) {
  const match = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(html);
  assert.ok(match, `Missing page function ${name}`);
  return completeScript(match.index);
}

function completeScript(start) {
  let end = html.indexOf('\n', start);
  while (end !== -1) {
    const source = html.slice(start, end);
    try {
      new vm.Script(source);
      return source;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    end = html.indexOf('\n', end + 1);
  }
  throw new Error(`Could not extract complete script at ${start}`);
}

function approximately(actual, expected, label) {
  // A fraction of one cent for money and 1e-10 for fractional margins.
  const tolerance = Math.max(1e-10, Math.abs(expected) * 1e-12);
  assert.ok(Number.isFinite(actual), `${label}: expected finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected}, got ${actual} (tolerance ${tolerance})`);
}

function pureContext() {
  const context = vm.createContext({ slopeStore: {}, SCREEN_BUILD: 325, SCREEN_BUILD_LOW: 275, SCREEN_SELL: 0.03, renderClosest() {}, luxuryHtml: () => '',});
  vm.runInContext(declaration('homeEcon') + '\n' + declaration('supportableLand'), context);
  return context;
}

for (const fixture of fixtures) {
  test(`shared economics: ${fixture.name}`, () => {
    const context = pureContext();
    const result = context.homeEcon(fixture.input);
    for (const field of ['C', 'finished', 'cost', 'profit', 'aduCost', 'margin']) {
      approximately(result[field], fixture.expected[field], `${fixture.name}.${field}`);
    }
    const max = context.supportableLand(fixture.input, fixture.target);
    approximately(max, fixture.expected.maxLand, `${fixture.name}.maxLand`);
    const atOffer = context.homeEcon({ ...fixture.input, land: max });
    approximately(atOffer.margin, fixture.target, `${fixture.name}.marginAtMaxLand`);
    const aboveOffer = context.homeEcon({ ...fixture.input, land: max + 1000 });
    assert.ok(aboveOffer.margin < fixture.target, 'Paying more than max land must miss target');
  });
}

class Element {
  constructor(value = '') {
    this.value = String(value);
    this.textContent = '';
    this.innerHTML = '';
    this.style = {};
    this.listeners = {};
  }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  dispatchEvent(event) {
    for (const callback of this.listeners[event.type] || []) callback(event);
  }
  scrollIntoView() {}
}

function calculatorContext(fixture, leads = [], splits = true) {
  const x = fixture.input;
  const values = {
    hcLand: x.land, hcDemo: x.demo, hcLots: x.n, hcSf: x.sf,
    hcPrice: x.psf, hcHard: x.hard, hcSite: x.site,
    hcSoft: x.soft * 100, hcFin: x.fin * 100, hcSell: x.sell * 100,
    hcProfit: fixture.target * 100, hcOpen: 80, hcMode: 'sell', hcLead: '',
    moSplitCost: x.splitCost, moSplitHaircut: x.haircut * 100, moMinLot: 14375,
    hcAduN: x.adu?.n || 0, hcAduSf: x.adu?.sf || 0,
    hcAduHard: x.adu?.hard || 0, hcAduSite: x.adu?.site || 0,
    hcAduVal: x.adu?.value || 0,
  };
  const elements = new Map(Object.entries(values).map(([id, value]) => [id, new Element(value)]));
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const stored = new Map();
  let refreshCount = 0;
  const context = vm.createContext({ slopeStore: {}, SCREEN_BUILD: 325, SCREEN_BUILD_LOW: 275, SCREEN_SELL: 0.03, renderClosest() {}, luxuryHtml: () => '',
    document: { getElementById },
    window: {},
    localStorage: {
      getItem: key => stored.get(key) || null,
      setItem: (key, value) => stored.set(key, String(value)),
      removeItem: key => stored.delete(key),
    },
    Event: class { constructor(type) { this.type = type; } },
    D: { leads },
    esc: value => String(value ?? ''),
    money: value => '$' + Math.round(value || 0).toLocaleString('en-US'),
    usablePct: 85, LOT_SPLITS: splits,   // default ON = the pre-switch behaviour all older tests cover
    renderTopProfit() {}, renderBids() {},
    refreshProfitLines() { refreshCount++; },
    showTab() {},
    fetchHouseComps: async () => ({ rows: [], error: 'Test GIS unavailable' }),
    todayStr: () => '2026-10-18',
  });
  const compBegin = html.indexOf('const HOUSE_COMP_POLICY =');
  const compEnd = html.indexOf('async function fetchHouseComps(', compBegin);
  vm.runInContext(html.slice(compBegin, compEnd), context);
  // This section contains the actual page economics and selector dependencies.
  const begin = html.indexOf('function homeEcon(');
  const end = html.indexOf('\nfunction sellerSignals(', begin);
  assert.ok(begin >= 0 && end > begin);
  vm.runInContext(html.slice(begin, end), context);
  const sc = html.indexOf('const SCREEN ='); vm.runInContext(html.slice(sc, html.indexOf('\n', sc)), context);
  vm.runInContext('Object.assign(SCREEN, { close: 0, cont: 0, hold: 0 })', context);   // fixtures predate the screen costs; test them separately below
  vm.runInContext(declaration('splitInfo'), context);
  const init = html.indexOf('(function hcInit(){');
  assert.ok(init >= 0, 'Missing calculator initialization');
  vm.runInContext(completeScript(init), context);
  return { context, elements, stored, getElementById, refreshes: () => refreshCount };
}

for (const fixture of fixtures) {
  test(`calculator uses shared economics: ${fixture.name}`, () => {
    const { context } = calculatorContext(fixture);
    const last = context.window.hcLast;
    assert.ok(last, 'Calculator produced a result');
    approximately(last.gain * fixture.input.n, fixture.expected.profit, 'calculator total profit');
    approximately(last.margin, fixture.expected.margin, 'calculator margin');
    approximately(last.maxLand, fixture.expected.maxLand, 'calculator max land');
  });
}

for (const fixture of fixtures.filter(f => f.input.land > 0)) {
  test(`profitFor agrees with calculator: ${fixture.name}`, () => {
    const { context } = calculatorContext(fixture);
    const x = fixture.input;
    const lead = {
      apn: 'TEST', address: fixture.name, currentZoning: 'R1-8',
      landSf: x.n * 8000 / .85 + 1,
      parcelStatus: x.demo ? 'improved' : 'vacant', defaultDemoCost: x.demo,
      houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: x.psf, n: 5, radiusMi: 1 },
      valuation: { mostLikelyValue: x.land, unreliable: false },
      assessedValue: x.land,
    };
    const result = context.profitFor(lead);
    assert.ok(result, 'profitFor returned a scenario');
    assert.equal(result.n, x.n, 'same home count');
    approximately(result.profit, fixture.expected.profit, 'profitFor profit');
    approximately(result.margin, context.window.hcLast.margin, 'profitFor/calculator margin');
  });
}

test('screen costs (closing, contingency, hold) are hand-checked and keep the offer consistent', () => {
  const x = { sf: 3800, hard: 325, soft: 0.08, site: 65000, cont: 0.10, close: 0.01, hold: 20000, fin: 0.07, sell: 0.03, land: 500000, n: 1, psf: 600, haircut: 0.8, splitCost: 0 };
  const context = pureContext(), e = context.homeEcon(x);
  approximately(e.cost, 2208137.6, 'cost');   // (1,538,680 + 505,000 + 20,000) x 1.07
  approximately(e.profit, 3462.4, 'profit');
  approximately(context.homeEcon({ ...x, land: context.supportableLand(x, 0.1) }).margin, 0.1, 'offer reproduces the target');
});

test('lots mode: site work and NAOS add to lot dev cost and carry soft cost and contingency', () => {
  const context = vm.createContext({ slopeStore: {}, SCREEN_BUILD: 325, SCREEN_BUILD_LOW: 275, SCREEN_SELL: 0.03, renderClosest() {}, luxuryHtml: () => '',});
  vm.runInContext(declaration('calcSubdivision'), context);
  const r = context.calcSubdivision({ askingPrice: 1000000, lots: 4, costPerLot: 65000, siteDrive: 60000, naosCost: 0, softPct: 0.08, contPct: 0.10, lotSalePrice: 300000, sellingCostPct: 0.07 });
  approximately(r.lotDevCost, 320000, 'lot dev cost');          // 4 x 65,000 + 60,000
  approximately(r.direct, 377600, 'direct');                    // 320,000 x 1.18
  assert.equal(context.calcSubdivision({ askingPrice: 1, lots: 4, costPerLot: 65000 }).lotDevCost, 260000);   // old saved scenarios are unchanged
});

test('sale loan is the lower of LTC and LTV', () => {
  const context = vm.createContext({ slopeStore: {}, SCREEN_BUILD: 325, SCREEN_BUILD_LOW: 275, SCREEN_SELL: 0.03, renderClosest() {}, luxuryHtml: () => '',});
  vm.runInContext(declaration('calcSale'), context);
  const s = { askingPrice: 500000, hard1: 1000000, contPct: 0, ltcPct: 0.65, ltvPct: 0.70, salePrice: 1000000 };
  const lo = context.calcSale(s);   // LTC 650,000 vs LTV 700,000: LTC binds
  assert.equal(lo.constrLoan, 650000); assert.equal(lo.ltvLimited, false);
  const hi = context.calcSale({ ...s, salePrice: 800000 });   // LTV 560,000 binds
  assert.equal(hi.constrLoan, 560000); assert.equal(hi.ltvLimited, true);
  assert.equal(context.calcSale({ ...s, salePrice: 800000, ltvPct: 0 }).constrLoan, 650000);   // 0 = no cap
});

test('profitFor is gated on land price and zoning; ungated keeps maxLand', () => {
  const { context } = calculatorContext(fixtures[0]);
  const x = fixtures.find(f => f.input.land > 0).input;
  const base = { apn: 'G', landSf: 40000, currentZoning: 'R1-8', houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: x.psf, n: 5, radiusMi: 1 },
    valuation: { mostLikelyValue: x.land, unreliable: false }, assessedValue: x.land };
  assert.ok(context.profitFor(base));
  const noPrice = { ...base, valuation: { unreliable: true } };
  assert.equal(context.profitFor(noPrice), null);
  assert.ok(Number.isFinite(context.profitFor(noPrice, 0, 0, { ungated: true }).maxLand));
  const cp = { ...base, currentZoning: 'CP/GCP' };
  assert.equal(context.profitFor(cp), null);
  assert.equal(context.profitFor(cp, 0, 0, { ungated: true }), null);   // ungated waives only the land price
  assert.equal(context.splitInfo({ ...base, currentZoning: 'PAD-2', landSf: 76231 }).n, 1);
});

test('stored new-build fallback exposes its source, date, and GIS reason', () => {
  const { context } = calculatorContext(fixtures[0]);
  const lead = {
    houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 0, error: 'HTTP 503 from county GIS' },
    newBuild: {
      selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 500, n: 6, radiusMi: 2,
      source: 'Maricopa County Assessor stored new-build sales',
      sourceUrl: 'https://example.test/public-comps', retrievedAt: '2026-10-18',
    },
  };
  const selected = context.selectedComps(lead);
  assert.equal(selected.psf, 500);
  assert.equal(selected.fellBack, true);
  const rendered = context.compSourceHtml(lead);
  assert.match(rendered, /FALLBACK/);
  assert.match(rendered, /503/);
  assert.match(rendered, /2026-10-18/);
  assert.match(rendered, /https:\/\/example.test\/public-comps/);
  assert.equal(context.selectedComps({ houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 0 } }), null,
    'empty home-comp payload cannot masquerade as usable pricing');
});

test('old saved comp metadata explicitly marks an unknown retrieval date', () => {
  const { context } = calculatorContext(fixtures[0]);
  const rendered = context.compSourceHtml({ houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 500, n: 5, radiusMi: 1 } });
  assert.match(rendered, /Assessor/);
  assert.match(rendered, /retrieved unknown/i);
});

test('sourced dated override takes priority and incomplete override is rejected', () => {
  const { context } = calculatorContext(fixtures[0]);
  const lead = {
    valuation: { mostLikelyValue: 250000, unreliable: false }, assessedValue: 100000,
    landPriceOverride: {
      landCost: 535000, source: 'Public sale record',
      sourceUrl: 'https://example.test/public-record', priceDate: '2026-04-30',
      observedAt: '2026-10-18', priceType: 'recorded historical purchase',
    },
  };
  assert.equal(context.landBasis(lead).land, 535000);
  assert.equal(context.landBasis(lead).ok, true);
  const invalid = { ...lead, landPriceOverride: { ...lead.landPriceOverride, sourceUrl: '' } };
  assert.equal(context.landBasis(invalid).land, 250000,
    'unsourced override never silently wins over a valid proxy');
  for (const patch of [
    { priceDate: '2026-02-30' }, { observedAt: '2026-13-05' },
    { source: '  ' }, { priceType: '  ' }, { landCost: -1 },
    { sourceUrl: 'javascript:alert(1)' },
  ]) {
    const incomplete = { ...lead, landPriceOverride: { ...lead.landPriceOverride, ...patch } };
    assert.equal(context.landBasis(incomplete).land, 250000,
      `invalid override falls back: ${JSON.stringify(patch)}`);
  }
});

test('split settings recalculate the open calculator', () => {
  const fixture = fixtures.find(f => f.name === 'four_home_split_325');
  const { context, getElementById } = calculatorContext(fixture);
  const before = context.window.hcLast.gain;
  getElementById('moSplitCost').value = '50000';
  getElementById('moSplitCost').dispatchEvent({ type: 'input' });
  approximately(context.window.hcLast.gain,
    before - 3 * 25000 * 1.07 / 4, 'extra split cost includes financing');
  getElementById('moSplitHaircut').value = '75';
  getElementById('moSplitHaircut').dispatchEvent({ type: 'input' });
  const x = { ...fixture.input, splitCost: 50000, haircut: .75 };
  approximately(context.window.hcLast.gain * x.n, context.homeEcon(x).profit,
    'split sale discount changes profit immediately');
});

test('global underwriting inputs refresh visible lead badges and offers', () => {
  const { getElementById, refreshes } = calculatorContext(fixtures[0]);
  let before = refreshes();
  getElementById('hcProfit').value = '20';
  getElementById('hcProfit').dispatchEvent({ type: 'input' });
  assert.equal(refreshes(), before + 1, 'target refreshes visible lead offers');
  before = refreshes();
  getElementById('hcSf').value = '4000';
  getElementById('hcSf').dispatchEvent({ type: 'input' });
  assert.equal(refreshes(), before + 1, 'home size refreshes visible lead offers');
  before = refreshes();
  getElementById('moSplitCost').value = '50000';
  getElementById('moSplitCost').dispatchEvent({ type: 'input' });
  assert.equal(refreshes(), before + 1, 'split assumptions refresh visible lead offers');
});

test('lead offer wrapper survives a temporarily empty input and recovers', () => {
  const lead = {
    apn: 'REFRESH_RECOVERY', address: '24 Recovery Way', currentZoning: 'R1-8',
    landSf: 9000, landUseClass: 'residential', parcelStatus: 'vacant',
    houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 450, n: 5, radiusMi: 1 },
    valuation: { mostLikelyValue: 250000, unreliable: false },
  };
  const { context, getElementById } = calculatorContext(fixtures[0], [lead]);
  const wrapper = { dataset: { profitApn: lead.apn }, connected: true, textContent: '', rendered: '' };
  Object.defineProperty(wrapper, 'outerHTML', {
    set(value) { this.rendered = value; this.connected = !!value; },
  });
  context.document.querySelectorAll = () => wrapper.connected ? [wrapper] : [];
  context.loadRuns = () => [];
  vm.runInContext(declaration('profitLine') + '\n' + declaration('refreshProfitLines'), context);
  getElementById('hcSf').value = '';
  getElementById('hcSf').dispatchEvent({ type: 'input' });
  assert.equal(wrapper.connected, true, 'temporary missing input retains the update target');
  assert.match(wrapper.textContent, /input|unavailable/i);
  getElementById('hcSf').value = '3800';
  getElementById('hcSf').dispatchEvent({ type: 'input' });
  assert.equal(wrapper.connected, true);
  assert.match(wrapper.rendered, /data-profit-apn="REFRESH_RECOVERY"/);
  assert.match(wrapper.rendered, /profit <b/);
});

test('lead autofill uses underwriting count, current comps, and resets demolition', async () => {
  const fixture = fixtures.find(f => f.name === 'four_home_split_325');
  const improved = {
    apn: 'TEST_SPLIT', address: '12 Test Way  Phoenix AZ 85085', score: 90,
    landAcres: 1, landSf: 4 * 8000 / .85 + 1, currentZoning: 'R1-8',
    byRightUnits: 99, parcelStatus: 'improved', defaultDemoCost: 45000,
    houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 600, n: 5, radiusMi: 1 },
    valuation: { mostLikelyValue: 535000, rangeLow: 500000, rangeHigh: 550000 },
  };
  const vacant = {
    apn: 'TEST_VACANT', address: '14 Test Way  Phoenix AZ 85085', score: 80,
    landAcres: .2, landSf: 9000, currentZoning: 'R1-8',
    byRightUnits: 8, parcelStatus: 'vacant', defaultDemoCost: 90000,
    houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 450, n: 5, radiusMi: 1 },
    valuation: { mostLikelyValue: 250000, rangeLow: 200000, rangeHigh: 300000 },
  };
  const { context, getElementById } = calculatorContext(fixture, [improved, vacant]);
  getElementById('hcLead').value = '12 Test Way';
  getElementById('hcLead').dispatchEvent({ type: 'input' });
  assert.equal(+getElementById('hcLots').value, 4, 'autofill caps at the same four-home split');
  assert.equal(+getElementById('hcLand').value, 535000);
  assert.equal(+getElementById('hcDemo').value, 45000);
  assert.equal(+getElementById('hcPrice').value, 600, 'saved effective comp price fills immediately');
  approximately(context.window.hcLast.gain * 4, fixture.expected.profit, 'autofilled split profit');
  await Promise.resolve();
  assert.match(getElementById('hcHouse').innerHTML, /GIS unavailable/i);

  getElementById('hcLead').value = '14 Test Way';
  getElementById('hcLead').dispatchEvent({ type: 'input' });
  assert.equal(+getElementById('hcLots').value, 1, 'new lead resets count');
  assert.equal(+getElementById('hcLand').value, 250000);
  assert.equal(+getElementById('hcDemo').value, 0, 'vacant lead never retains prior demo budget');
  assert.equal(+getElementById('hcPrice').value, 450, 'new lead replaces the prior comp price');
});

for (const unreliable of [false, true]) {
  test(`autofill clears stale land and comps when valuation is ${unreliable ? 'unreliable' : 'missing'}`, () => {
    const lead = {
      apn: 'TEST_UNSUPPORTED', address: '99 Unknown Way  Phoenix AZ 85085', score: 50,
      landAcres: .2, landSf: 9000, currentZoning: 'R1-8', parcelStatus: 'vacant',
      assessedValue: 999999,
      ...(unreliable ? { valuation: { mostLikelyValue: 500000, unreliable: true } } : {}),
      houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 0 },
    };
    const { context, getElementById } = calculatorContext(fixtures[0], [lead]);
    assert.ok(context.window.hcLast, 'previous calculator values had a result');
    getElementById('hcLead').value = '99 Unknown Way';
    getElementById('hcLead').dispatchEvent({ type: 'input' });
    assert.equal(getElementById('hcLand').value, '', 'assessed value is not silently autofilled');
    assert.equal(getElementById('hcPrice').value, '', 'missing comps do not retain previous sale price');
    assert.equal(context.window.hcLast, null, 'stale profitable result cannot be saved');
    assert.match(getElementById('hcOut').textContent, /supported land price/);
  });
}

test('zero split resale factor is honored instead of defaulting to 100 percent', () => {
  const fixture = fixtures.find(f => f.name === 'four_home_split_325');
  const { context, getElementById } = calculatorContext(fixture);
  getElementById('moSplitHaircut').value = '0';
  getElementById('moSplitHaircut').dispatchEvent({ type: 'input' });
  const expected = context.homeEcon({ ...fixture.input, haircut: 0 });
  approximately(context.window.hcLast.totalProfit, expected.profit, 'zero split value total profit');
  approximately(context.window.hcLast.finished, 0, 'zero split value revenue');
});

for (const savedDemo of [undefined, 0]) {
  test(`loading saved teardown run ${savedDemo === undefined ? 'adds default demo for an old run' : 'preserves explicit zero demo'}`, () => {
    const fixture = fixtures.find(f => f.name === 'four_home_split_325');
    const lead = {
      apn: 'SAVED_TEARDOWN', address: '12 Saved Way  Phoenix AZ 85085', score: 90,
      landAcres: 1, landSf: 4 * 8000 / .85 + 1, currentZoning: 'R1-8',
      parcelStatus: 'improved', defaultDemoCost: fixture.input.demo,
      houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 600, n: 5, radiusMi: 1 },
      valuation: { mostLikelyValue: 535000, rangeLow: 500000, rangeHigh: 550000 },
    };
    const { context, getElementById, stored } = calculatorContext(fixture, [lead]);
    const begin = html.indexOf('const RUN_IDS =');
    const end = html.indexOf('\nfunction delRun(', begin);
    vm.runInContext(html.slice(begin, end), context);
    const vals = Object.fromEntries(['hcLand', 'hcLots', 'hcSf', 'hcPrice', 'hcHard', 'hcSite', 'hcSoft', 'hcFin', 'hcSell', 'hcProfit', 'hcMode']
      .map(id => [id, getElementById(id).value]));
    if (savedDemo !== undefined) vals.hcDemo = savedDemo;
    stored.set('savedRuns', JSON.stringify([{ name: '12 Saved Way', vals }]));
    getElementById('hcDemo').value = '100000';
    context.loadRun(0);
    const demo = savedDemo ?? fixture.input.demo;
    assert.equal(+getElementById('hcDemo').value, demo);
    const expected = context.homeEcon({ ...fixture.input, demo });
    approximately(context.window.hcLast.totalProfit, expected.profit, 'loaded-run demo profit');
  });
}

test('loading unnamed old run resets the previous parcel demolition context', () => {
  const fixture = fixtures.find(f => f.name === 'four_home_split_325');
  const { context, getElementById, stored } = calculatorContext(fixture);
  const begin = html.indexOf('const RUN_IDS =');
  const end = html.indexOf('\nfunction delRun(', begin);
  vm.runInContext(html.slice(begin, end), context);
  stored.set('savedRuns', JSON.stringify([{ name: 'Unnamed (land $535,000)', vals: {} }]));
  getElementById('hcDemo').value = '100000';
  context.loadRun(0);
  assert.equal(+getElementById('hcDemo').value, 0);
  assert.equal(getElementById('hcLead').value, '');
  approximately(context.window.hcLast.totalProfit,
    context.homeEcon({ ...fixture.input, demo: 0 }).profit, 'unnamed-run demo context');
});

test('Maybe cannot pass a loss at $325 even when $275 clears the target', () => {
  const fixture = fixtures[0];
  const { context } = calculatorContext(fixture);
  vm.runInContext(declaration('profitLine'), context);
  context.loadRuns = () => [{ name: '20 Boundary Way', margin: .25, gain: 500000,
    vals: { hcProfit: 10, hcLots: 1, hcLand: 35079 } }];
  const lead = {
    apn: 'MAYBE_BOUNDARY', address: '20 Boundary Way', currentZoning: 'R1-8',
    landSf: 9000, landUseClass: 'residential', parcelStatus: 'vacant',
    houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 400, n: 5, radiusMi: 1 },
    valuation: { mostLikelyValue: 35079, unreliable: false },
  };
  assert.ok(context.profitFor(lead, 0, 0, { hard: 325 }).profit < 0);
  assert.ok(context.profitFor(lead, 0, 0, { hard: 275 }).margin >= .1);
  const rendered = context.profitLine(lead);
  assert.match(rendered, /PASS · \$325\/sf/);
  assert.doesNotMatch(rendered, />MAYBE|>GOOD/);
});

test('saved run target cannot override the current badge target', () => {
  const { context, getElementById } = calculatorContext(fixtures[0]);
  vm.runInContext(declaration('profitLine'), context);
  context.loadRuns = () => [{ name: '22 Boundary Way', margin: .25, gain: 500000,
    vals: { hcProfit: 10, hcLots: 1, hcLand: 150000 } }];
  const lead = {
    apn: 'SAVED_TARGET', address: '22 Boundary Way', currentZoning: 'R1-8',
    landSf: 9000, landUseClass: 'residential', parcelStatus: 'vacant',
    houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 550, n: 5, radiusMi: 1 },
    valuation: { mostLikelyValue: 150000, unreliable: false },
  };
  const margin = context.profitFor(lead, 0, 0, { hard: 325 }).margin;
  assert.ok(margin > .1 && margin < .3, 'scenario differentiates saved and current targets');
  getElementById('hcProfit').value = '30';
  const rendered = context.profitLine(lead);
  assert.match(rendered, /MAYBE · \$325\/sf/);
  assert.doesNotMatch(rendered, /GOOD ·/);
});

function gisContext(response) {
  let calls = 0;
  const context = vm.createContext({ slopeStore: {}, SCREEN_BUILD: 325, SCREEN_BUILD_LOW: 275, SCREEN_SELL: 0.03, renderClosest() {}, luxuryHtml: () => '',
    URLSearchParams, AbortSignal,
    fetch: async (url, options) => { calls++; return typeof response === 'function' ? response(calls, url, options) : response; },
    esc: value => String(value ?? ''),
    money: value => '$' + Math.round(value || 0).toLocaleString('en-US'),
    num1: value => (+value).toFixed(1),
  });
  const begin = html.indexOf('const HOUSE_COMP_POLICY =');
  const end = html.indexOf('\nfunction houseCompsHtml(', begin);
  assert.ok(begin >= 0 && end > begin, 'Missing house-comp cache and fetch section');
  const economicsBegin = html.indexOf('function homeEcon(');
  const economicsEnd = html.indexOf('\nfunction sellerSignals(', economicsBegin);
  vm.runInContext(html.slice(economicsBegin, economicsEnd), context);
  vm.runInContext(html.slice(begin, end), context);
  vm.runInContext(declaration('houseCompsHtml'), context);
  return { context, calls: () => calls };
}

test('county HTTP failures remain visible with saved-comp fallback', async () => {
  const { context, calls } = gisContext({ ok: false, status: 503, json: async () => ({ features: [] }) });
  const lead = {
    apn: 'GIS_HTTP', lat: 33.7, lng: -112.1,
    houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: 500, price: 1900000, n: 5, radiusMi: 1 },
  };
  const result = await context.fetchHouseComps(lead);
  assert.match(result.error, /503/, 'HTTP status is explained');
  assert.equal(calls(), 1, 'failure stops repeated radius queries');
  context.failedResult = result;
  vm.runInContext('houseCache.GIS_HTTP = failedResult', context);
  const rendered = context.houseCompsHtml(lead);
  assert.match(rendered, /503/);
  assert.match(rendered, /500/);
  assert.match(rendered, /scan|saved|fallback/i);
  assert.match(rendered, /Try again/);
});

test('ArcGIS JSON error is treated as a GIS failure even with HTTP 200', async () => {
  const { context, calls } = gisContext({
    ok: true, status: 200,
    json: async () => ({ error: { code: 500, message: 'County query failed' } }),
  });
  const result = await context.fetchHouseComps({ apn: 'GIS_ESRI', lat: 33.7, lng: -112.1 });
  assert.match(result.error, /County query failed/);
  assert.equal(calls(), 1);
});

test('missing coordinates explains why no GIS query can run', async () => {
  const { context, calls } = gisContext({ ok: true, status: 200, json: async () => ({ features: [] }) });
  const result = await context.fetchHouseComps({ apn: 'GIS_NO_COORDS' });
  assert.match(result.error, /coordinates/i);
  assert.equal(calls(), 0);
});

test('successful live GIS lookup keeps source, retrieval time, and matching rows', async () => {
  const features = Array.from({ length: 10 }, (_, index) => ({ attributes: {
    APN: `COMP${index}`, PHYSICAL_ADDRESS: `${index + 1} Sold Way`,
    SALE_DATE: '05/01/2026', SALE_PRICE: '1900000', LAND_SIZE: '43560',
    LIVING_SPACE: '3800', CONST_YEAR: '2025', LATITUDE: '33.7', LONGITUDE: '-112.1',
  } }));
  const { context, calls } = gisContext({ ok: true, status: 200, json: async () => ({ features }) });
  const lead = { apn: 'GIS_OK', lat: 33.7, lng: -112.1, landSf: 43560 };
  const result = await context.fetchHouseComps(lead);
  assert.equal(calls(), 1, 'ten valid matches stop radius expansion');
  assert.equal(result.rows.length, 5);
  assert.equal(result.error, null);
  assert.equal(result.fellBack, false);
  assert.equal(result.medianPsf, 500);
  assert.match(result.source, /Maricopa County Assessor live/i);
  assert.match(result.sourceUrl, /^https:\/\/gis\.mcassessor\.maricopa\.gov\//);
  assert.match(result.retrievedAt, /^\d{4}-\d{2}-\d{2}T/);
  const rendered = context.houseCompsHtml(lead);
  assert.match(rendered, /Median of these 5/);
  assert.match(rendered, /retrieved/);
  assert.match(rendered, /Sold Way/);
});

test('malformed county response is explained instead of becoming empty comps', async () => {
  const { context } = gisContext({ ok: true, status: 200, json: async () => ({ unexpected: [] }) });
  const result = await context.fetchHouseComps({ apn: 'GIS_BAD', lat: 33.7, lng: -112.1 });
  assert.match(result.error, /missing parcel features/i);
});


const riskCases = JSON.parse(fs.readFileSync(path.join(testDirectory, 'underwriting-fixtures.json'), 'utf8')).riskCases;
for(const item of riskCases){
  test(`shared risk: ${item.name}`, () => {
    const {context} = calculatorContext(fixtures[0]);
    const parcel = {apn:'RISK', landSf:10000, currentZoning:'R1-100', floodKnown:item.floodKnown, jurisdiction:item.jurisdiction,
      valuation:{mostLikelyValue:100000}, houseComps:{selectionPolicy:HOUSE_COMP_POLICY_ID,psf:item.psf,n:item.n,radiusMi:1}};
    assert.equal(context.profitFor(parcel).risk, item.risk);
  });
}

test('median sensitivity flags changed verdict and shared comps', () => {
  const {context} = calculatorContext(fixtures[0]);
  const parcel={apn:'A',landSf:9000,currentZoning:'R1-8',floodKnown:true,
    valuation:{mostLikelyValue:150000}, houseComps:{selectionPolicy:HOUSE_COMP_POLICY_ID,psf:600,medPsf:300,n:5,radiusMi:1,
    comps:[300,300,300,600,650].map((psf,i)=>({apn:'C'+i,sf:3800,price:psf*3800}))}};
  context.D.leads=[parcel,{...parcel,apn:'B'}];
  const rendered=context.compSensitivityHtml(parcel);
  assert.match(rendered,/FRAGILE/);assert.match(rendered,/Shared comps/);
});

test('saved runs round-trip ADU, split and usable-area assumptions', () => {
  const {context,getElementById:g,stored} = calculatorContext(fixtures[0]);
  const begin=html.indexOf('const RUN_IDS ='), end=html.indexOf('\nfunction delRun(',begin);
  vm.runInContext(html.slice(begin,end),context);
  context.renderRuns=()=>{};context.drawMaps=()=>{};
  context.setParcelAssumption=(key,value)=>{context.usablePct=value;};
  for(const [id,value] of Object.entries({hcAduN:2,hcAduSf:850,hcAduHard:375,hcAduSite:16000,hcAduVal:400000,moSplitCost:40000,moSplitHaircut:70,moMinLot:15000,hcDscr:1.4})) g(id).value=String(value);
  context.usablePct=72; context.saveRun();
  const saved=JSON.parse(stored.get('savedRuns'))[0];
  assert.equal(saved.usablePct,72);
  g('hcAduN').value='0';g('moSplitHaircut').value='90';context.usablePct=85;
  context.loadRun(0);
  assert.equal(+g('hcAduN').value,2);assert.equal(+g('moSplitHaircut').value,70);
  assert.equal(context.usablePct,72);assert.equal(+g('hcDscr').value,1.4);
});

test('white-marker reason distinguishes commercial use from missing comps', () => {
  const {context} = calculatorContext(fixtures[0]);
  vm.runInContext(declaration('noVerdictReason'),context);
  assert.match(context.noVerdictReason({landUseClass:'commercial'}),/county use is commercial/);
  assert.match(context.noVerdictReason({landUseClass:'residential'}),/comps are missing/);
});

test('map scenario button opens the selected APN calculator', () => {
  const parcel={apn:'ABC',landUseClass:'commercial'};
  const {context,getElementById:g}=calculatorContext(fixtures[0],[parcel]);
  let calcOpened=false,detailOpened=false;
  g('detail-0').classList={contains:()=>false};g('calc-0').classList={contains:()=>false};
  Object.assign(context,{currentLeads:[],applyFilters:()=>{context.currentLeads=[parcel];},toggleCalc:()=>{calcOpened=true;},toggleLead:()=>{detailOpened=true;}});
  vm.runInContext(declaration('openLeadScenario'),context);
  context.openLeadScenario('ABC');
  assert.equal(g('addrSearch').value,'ABC');assert.equal(g('landUseFilter').value,'all');
  assert.ok(calcOpened && detailOpened);
});


const houseCompFixtures = JSON.parse(fs.readFileSync(path.join(testDirectory, 'house-comp-fixtures.json'), 'utf8'));
test('browser house-comp policy matches the shared daily-job policy', () => {
  const { context } = calculatorContext(fixtures[0]);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(HOUSE_COMP_POLICY)', context)), houseCompFixtures.policy);
});
for (const item of houseCompFixtures.cases) {
  test(`shared house-comp filter: ${item.name}`, () => {
    const { context } = calculatorContext(fixtures[0]);
    assert.equal(context.houseCompMatchesPolicy(item), item.expected);
  });
}

test('cached home sales drop mansions and recompute the second-highest price', () => {
  const { context } = calculatorContext(fixtures[0]);
  const original = {
    psf: 950, medPsf: 900, price: 4000000, lowPsf: 800, n: 5, radiusMi: 2,
    source: 'Stored county sales', sourceUrl: 'https://example.test/sales', retrievedAt: null,
    error: 'Previous GIS refresh failed',
    comps: [
      { apn: 'MANSION', sf: 5332, price: 3325000 },
      { apn: 'MID', sf: 3800, price: 1900000 },
      { apn: 'SMALL_BOUNDARY', sf: 2850, price: 1140000 },
      { apn: 'LARGE_BOUNDARY', sf: 4750, price: 2850000 },
      { apn: 'SMALL', sf: 2500, price: 1750000 },
    ],
  };
  const selected = context.selectedComps({ houseComps: original });
  assert.equal(selected.n, 3);
  assert.equal(selected.psf, 500);
  assert.equal(selected.medPsf, 500);
  assert.equal(selected.price, 1900000);
  assert.equal(selected.lowPsf, 400);
  assert.equal(selected.highPsf, 600);
  assert.equal(selected.selectionPolicy, HOUSE_COMP_POLICY_ID);
  assert.equal(selected.requiresRefresh, false);
  assert.equal(selected.retrievedAt, null, 'unknown retrieval date remains unknown');
  assert.equal(selected.source, original.source);
  assert.equal(selected.error, original.error, 'existing GIS error remains visible');
  assert.deepEqual(Array.from(selected.comps, c => c.apn), ['MID', 'SMALL_BOUNDARY', 'LARGE_BOUNDARY']);
  assert.equal(original.psf, 950, 'normalization does not rewrite stored source data');
});

test('cached filtering keeps at most five remaining sales in their chosen order', () => {
  const { context } = calculatorContext(fixtures[0]);
  const comps = Array.from({ length: 7 }, (_, i) => ({ apn: 'C' + i, sf: 3800, price: 1140000 + i * 380000 }));
  const selected = context.selectedComps({ houseComps: { comps } });
  assert.equal(selected.n, 5);
  assert.deepEqual(Array.from(selected.comps, c => c.apn), ['C0', 'C1', 'C2', 'C3', 'C4']);
  assert.equal(selected.psf, 600, 'second-highest among chosen five, not the seventh sale');
});

test('fewer than three cached filtered sales clears price and requests a refresh', () => {
  const { context } = calculatorContext(fixtures[0]);
  const houseComps = { psf: 950, n: 5, retrievedAt: '2026-10-18', comps: [
    { sf: 3800, price: 1900000 }, { sf: 4750, price: 2850000 },
    { sf: 6000, price: 3000000 }, { sf: 3800, price: 3000001 },
  ] };
  const normalized = context.normalizeHouseComps(houseComps);
  assert.equal(normalized.n, 2);
  assert.equal(normalized.psf, null);
  assert.equal(normalized.medPsf, null);
  assert.equal(normalized.requiresRefresh, true);
  assert.equal(normalized.retrievedAt, houseComps.retrievedAt);
  assert.equal(context.selectedComps({ houseComps }), null);
  assert.match(context.compSourceHtml({ houseComps }), /Insufficient filtered comps: 2/);
});

test('old summary-only comps and unqualified new-build examples cannot bypass the filter', () => {
  const { context } = calculatorContext(fixtures[0]);
  const summary = { psf: 700, n: 5, radiusMi: 1 };
  assert.equal(context.selectedComps({ houseComps: summary }), null);
  assert.equal(context.selectedComps({ houseComps: { ...summary, selectionPolicy: 'obsolete-policy' } }), null);
  assert.equal(context.selectedComps({ houseComps: { ...summary, selectionPolicy: HOUSE_COMP_POLICY_ID } }).psf, 700);
  const unqualified = { ...summary, examples: Array.from({ length: 3 }, () => ({ sf: 3800, price: 1900000 })) };
  assert.equal(context.selectedComps({ newBuild: unqualified }), null,
    'partial examples cannot qualify an unknown aggregate population');
  const fallback = { ...unqualified, selectionPolicy: HOUSE_COMP_POLICY_ID };
  assert.equal(context.selectedComps({ newBuild: fallback }).psf, 700,
    'qualified full-population summary retains its aggregate rather than recalculating from examples');
  assert.equal(context.selectedComps({ newBuild: fallback }).fellBack, true);
  assert.equal(context.selectedComps({ newBuild: { ...fallback, n: 2 } }), null);
  assert.equal(context.selectedComps({ newBuild: fallback, newBuildLookup: { error: 'County unavailable' } }), null);
});

test('live radius expansion counts only eligible, dated, located, distinct sales', async () => {
  const base = { SALE_DATE: '05/01/2026', SALE_PRICE: '1900000', LIVING_SPACE: '3800',
    LATITUDE: '33.7', LONGITUDE: '-112.1', LAND_SIZE: '43560', CONST_YEAR: '2025' };
  const features = [
    { APN: 'VALID0' }, { APN: 'VALID1' },
    { APN: 'MANSION', SALE_PRICE: '3325000', LIVING_SPACE: '5332' },
    { APN: 'TOO_LARGE', LIVING_SPACE: '4751' },
    { APN: 'TOO_SMALL', LIVING_SPACE: '2849' },
    { APN: 'EXPENSIVE', SALE_PRICE: '3000001' },
    { APN: 'BAD_DATE', SALE_DATE: '02/30/2026' },
    { APN: 'FUTURE_DATE', SALE_DATE: '01/01/2099' },
    { APN: 'BAD_LAT', LATITUDE: 'not a coordinate' },
    { APN: 'NO_LNG', LONGITUDE: '' },
    { APN: 'VALID1' }, { APN: 'SUBJECT' },
  ].map(a => ({ attributes: { ...base, ...a } }));
  const expanded = Array.from({ length: 10 }, (_, i) => ({ attributes: { ...base, APN: 'EXPANDED' + i } }));
  const { context, calls } = gisContext(call => ({ ok: true, status: 200,
    json: async () => ({ features: call === 1 ? features : expanded }) }));
  const result = await context.fetchHouseComps({ apn: 'SUBJECT', lat: 33.7, lng: -112.1 });
  assert.equal(calls(), 2, 'invalid and duplicate rows do not trigger the ten-match early stop');
  assert.equal(result.rows.length, 5);
  assert.ok(result.rows.every(c => c.apn.startsWith('EXPANDED')));
  assert.equal(result.selectionPolicy, HOUSE_COMP_POLICY_ID);
});

test('live lookup excludes mansions and exposes the filter on insufficient matches', async () => {
  const base = { SALE_DATE: '05/01/2026', SALE_PRICE: '1900000', LIVING_SPACE: '3800',
    LATITUDE: '33.7', LONGITUDE: '-112.1' };
  const features = [ { APN: 'A' }, { APN: 'B' }, { APN: 'MANSION', SALE_PRICE: '3325000', LIVING_SPACE: '5332' } ]
    .map(a => ({ attributes: { ...base, ...a } }));
  const { context, calls } = gisContext({ ok: true, status: 200, json: async () => ({ features }) });
  const lead = { apn: 'THIN', lat: 33.7, lng: -112.1 };
  const result = await context.fetchHouseComps(lead);
  assert.equal(calls(), 3);
  assert.equal(result.rows.length, 0);
  assert.equal(result.requiresRefresh, true);
  assert.equal(result.selectionPolicy, HOUSE_COMP_POLICY_ID);
  assert.match(result.note, /2,850–4,750/);
  assert.match(result.note, /150,000–\$3,000,000/);
  assert.match(context.houseCompsHtml(lead), /Filter:.*2,850–4,750/);
});


test('policy-qualified stored fallback keeps its full-population aggregate with partial examples', () => {
  const { context } = calculatorContext(fixtures[0]);
  const houseComps = { selectionPolicy: HOUSE_COMP_POLICY_ID, fellBack: true, n: 12, psf: 700,
    comps: [{ sf: 3800, price: 1900000 }], retrievedAt: null };
  assert.equal(context.selectedComps({ houseComps }).psf, 700);
  assert.equal(context.selectedComps({ houseComps }).n, 12);
  assert.equal(context.selectedComps({ houseComps: { ...houseComps, selectionPolicy: undefined } }), null);
  assert.equal(context.selectedComps({ houseComps: { ...houseComps, requiresRefresh: true } }), null);
});

test('automatic maximum offers require a qualified usable new-build population', () => {
  const valid = { psf: 500, arv: 1900000, n: 6, selectionPolicy: HOUSE_COMP_POLICY_ID };
  const leads = [
    { apn: 'QUALIFIED', address: 'Qualified Way', newBuild: { ...valid, examples: [] } },
    { apn: 'OLD', newBuild: { ...valid, selectionPolicy: undefined } },
    { apn: 'THIN', newBuild: { ...valid, n: 2 } },
    { apn: 'FAILED', newBuild: valid, newBuildLookup: { error: 'GIS failed' } },
    { apn: 'NO_VALUE', newBuild: { ...valid, arv: null } },
    { apn: 'NONFINITE', newBuild: { ...valid, arv: Infinity } },
    { apn: 'REFRESH', newBuild: { ...valid, requiresRefresh: true } },
  ];
  const { context, getElementById: g } = calculatorContext(fixtures[0], leads);
  g('moLotPct').value = '30'; g('moProfitPct').value = '10'; g('moCostPct').value = '5';
  context.loadCondition = () => ({});
  context.isDiscarded = () => false;
  context.isContacted = () => false;
  vm.runInContext(declaration('splitLots') + declaration('maxOfferRows'), context);
  const rows = context.maxOfferRows();
  assert.deepEqual(Array.from(rows, r => r.l.apn), ['QUALIFIED']);
  assert.equal(rows[0].max, 484500);
  g('moSort').value = 'max'; g('moOpenPct').value = '80';
  context.xBtn = () => '';
  vm.runInContext(declaration('renderMaxOffer'), context);
  context.renderMaxOffer();
  assert.match(g('mo-summary').textContent, /^1 leads work.*top 1/);
  assert.match(g('mo-table').innerHTML, /Qualified Way/);
  assert.doesNotMatch(g('mo-table').innerHTML, /OLD|FAILED|THIN/);
});


test('unusable cached comps show refresh notes and escaped stored and lookup GIS errors', () => {
  const { context } = calculatorContext(fixtures[0]);
  vm.runInContext(declaration('esc'), context);
  const rendered = context.compSourceHtml({
    houseComps: { psf: 0, n: 0, error: 'HTTP 503 <county>', fallbackReason: 'Retry <county> lookup' },
    newBuildLookup: { error: 'Timeout <new-build>' },
  });
  assert.match(rendered, /summary needs a refresh/);
  assert.match(rendered, /Retry &lt;county&gt; lookup/);
  assert.match(rendered, /GIS error: HTTP 503 &lt;county&gt;/);
  assert.match(rendered, /New-build lookup error: Timeout &lt;new-build&gt;/);
  assert.doesNotMatch(rendered, /<county>|<new-build>/);
});

test('one-pager combined stress rejects lead 21668446 and missing medians', () => {
  const context = vm.createContext({ slopeStore: {}, SCREEN_BUILD: 325, SCREEN_BUILD_LOW: 275, SCREEN_SELL: 0.03, renderClosest() {}, luxuryHtml: () => '', ONEPAGER_BUILD_PSF: 400, ONEPAGER_MIN_LAND_SHARE: 0.5 });
  vm.runInContext(declaration('onePagerStress'), context);
  const v = { land: 232168, offerHomes: 1, medianStress: { profit: 42448, homes: 1 } };
  assert.equal(Math.round(context.onePagerStress(v)), -254173)   // 42,448 - 75x3,800x1.20x1.15x1.07 + 0.5x232,168x1.07;
  assert.ok(!(context.onePagerStress({ land: 1, medianStress: {} }) >= 0));
});

test('opening a lead calculator works fresh and with a saved run; save/reset refresh CALL FIRST', () => {
  const { context, getElementById: g, stored } = calculatorContext(fixtures[0]);
  let top = 0;
  Object.assign(context, {
    calcStates: {}, currentLeads: [{ apn: 'X1' }], top: 0,
    planUnits: () => ({ nonResidential: false, units: 1 }),
    landBasis: () => ({ land: 0 }), calcRender() {}, renderRuns() {}, drawMaps() {},
    calcSummary: () => 'summary', renderTopProfit() { top++; },
  });
  vm.runInContext(declaration('loadCalcs') + declaration('initCalc') + declaration('persistCalc') + declaration('resetCalc'), context);
  context.calcStateFor = () => ({ buildingSf: 3800 });
  g('calc-note-0').innerHTML = '';
  assert.doesNotThrow(() => context.initCalc(0, { apn: 'X1' }));
  stored.set('leadCalcs', JSON.stringify({ X1: { st: {}, at: '1/1/2026' } }));
  assert.doesNotThrow(() => context.initCalc(0, { apn: 'X1' }));
  assert.match(g('calc-note-0').innerHTML, /Loaded the numbers you saved/);
  context.persistCalc(0); context.resetCalc(0);
  assert.equal(top, 2);
});

// Lot-splits switch: OFF prices one house only; ON must equal the old best-of-1-or-N behaviour (independent Decimal numbers).
const splitCases = JSON.parse(fs.readFileSync(path.join(testDirectory, 'underwriting-fixtures.json'), 'utf8')).lotSplitCases;
for (const c of splitCases) for (const mode of ['off', 'on']) {
  test(`lot splits ${mode}: ${c.name}`, () => {
    const { context } = calculatorContext(fixtures.find(f => f.name === 'four_home_split_325'), [], mode === 'on');
    const lead = { apn: 'S', address: 'S', currentZoning: c.lead.currentZoning, landSf: c.lead.landSf, parcelStatus: 'improved', defaultDemoCost: c.lead.demo,
      houseComps: { selectionPolicy: HOUSE_COMP_POLICY_ID, psf: c.lead.psf, n: 5, radiusMi: 1 }, valuation: { mostLikelyValue: c.lead.land, unreliable: false }, assessedValue: c.lead.land };
    const r = context.profitFor(lead), want = c.expected[mode];
    assert.equal(r.n, want.n); assert.equal(r.offerN, want.offerN);
    approximately(r.profit, want.profit, 'profit'); approximately(r.maxLand, want.maxLand, 'maxLand');
    assert.equal(context.splitInfo(lead).n, mode === 'on' ? 4 : 1);
    assert.equal(context.leadAutofill(lead).lots, want.n);
    assert.equal(r.strategy.startsWith('Lot split'), mode === 'on');
    if (mode === 'off') assert.equal(r.strategy, 'Custom home');
  });
}

test('slow-market test: 7% price cut plus 6 months of interest, and the land price that breaks even', () => {
  const consts = ['const SCREEN = {', 'const SCREEN_BUILD =', 'const SLOW =', 'const HOUSE_OPTIONS ='].map(s => { const i = html.indexOf(s); assert.ok(i > 0, s); return html.slice(i, html.indexOf('\n', i)); }).join('\n');
  const ctx = vm.createContext({ localStorage: { getItem: () => null }, D: { leads: [] } });
  vm.runInContext(consts + '\n' + ['homeEcon', 'optCosts', 'maxBuild', 'houseOptions'].map(declaration).join('\n'), ctx);
  const run = land => vm.runInContext(`houseOptions({ parcelStatus: 'vacant', verdict: { land: ${land}, salePsf: 840, maxBuildSalePsf: 804, hillsideSitePerLot: 0 } })`, ctx);
  const o = run(400000)[0], cost = 804 * 3000 * 0.945 - o.profit;
  assert.ok(Math.abs(o.slow - (804 * 3000 * 0.93 * 0.945 - cost * (1 + 0.75 * 0.1183 / 2))) < 1);
  assert.ok(o.slow < o.profit);
  assert.ok(Math.abs(run(o.slowLand)[0].slow) < 1);
});

test('price warnings: repeat sales at one address, and prices far above the town median', () => {
  const c = (a, n, price, sf = 1000) => ({ address: a, apn: n, price, sf, distanceMi: 1 });
  const lead = { jurisdiction: 'X', verdict: { maxBuildSalePsf: 800 }, houseComps: { comps: [c('1 A RD   UNIT 2', 'a', 800000), c('1 A RD', 'b', 801000), c('5 C ST', 'd', 500000)] } };
  const filler = { jurisdiction: 'X', houseComps: { comps: Array.from({ length: 30 }, (_, k) => c(`${k} B ST`, 'f' + k, 500000 + k)) } };
  const ctx = vm.createContext({ D: { leads: [lead, filler] }, lead, filler });
  vm.runInContext('var _town = null;\n' + declaration('saleSite') + '\n' + declaration('townMedians') + '\n' + declaration('priceWarnings'), ctx);
  const w = vm.runInContext('priceWarnings(lead)', ctx);
  assert.equal(w.length, 2); assert.match(w[0], /2 of 3 sales are at one address/); assert.match(w[1], /60% above/);
  assert.equal(vm.runInContext('priceWarnings({ ...filler, verdict: { maxBuildSalePsf: 510 } }).length', ctx), 0);
});

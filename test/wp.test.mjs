import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWpQueryUrl, normalizePlugin, matchesFilters } from '../src/wp.js';

test('buildWpQueryUrl builds official WordPress.org v1.2 query URLs', () => {
    const searchUrl = buildWpQueryUrl({ search: 'woocommerce', page: 2, perPage: 50 });
    assert.match(searchUrl, /api\.wordpress\.org\/plugins\/info\/1\.2/);
    assert.match(searchUrl, /request%5Bsearch%5D=woocommerce/);

    const browseUrl = buildWpQueryUrl({ browse: 'popular', page: 1 });
    assert.match(browseUrl, /request%5Bbrowse%5D=popular/);
});

test('normalizePlugin computes M&A score, signals, and developer domain for stale high-install plugin', () => {
    const fixedNow = Date.parse('2026-12-01T00:00:00Z');
    const raw = {
        slug: 'legacy-woo-checkout',
        name: 'Legacy Woo Checkout &amp; Fields',
        version: '1.8.0',
        active_installs: 30000,
        rating: 86,
        num_ratings: 95,
        last_updated: '2024-06-01 10:00am GMT',
        support_threads: 20,
        support_threads_resolved: 2,
        author: '<a href="https://acmewp.io">Acme WP Studio</a>',
        homepage: 'https://www.acmewp.io/plugins/legacy-woo',
    };

    const rec = normalizePlugin(raw, fixedNow);
    assert.equal(rec.name, 'Legacy Woo Checkout & Fields');
    assert.equal(rec.developerDomain, 'acmewp.io');
    assert.equal(rec.supportResolutionRate, 0.1);
    assert.ok(rec.daysSinceLastUpdate >= 900);
    assert.ok(rec.maScore >= 85);
    assert.ok(rec.maSignals.includes('abandoned-2y-plus'));
    assert.ok(rec.maSignals.includes('low-support-resolution'));
});

test('normalizePlugin omits null optional numeric fields when unavailable', () => {
    const rec = normalizePlugin({
        slug: 'fresh-plugin',
        name: 'Fresh Plugin',
        active_installs: 500,
        support_threads: 0,
        support_threads_resolved: 0,
        last_updated: '',
        homepage: 'https://wordpress.org/plugins/fresh-plugin/',
    });
    assert.equal('daysSinceLastUpdate' in rec, false);
    assert.equal('supportResolutionRate' in rec, false);
    assert.equal(rec.developerDomain, '');
});

test('matchesFilters enforces installs, staleness, and M&A score before charging', () => {
    const rec = {
        activeInstalls: 10000,
        daysSinceLastUpdate: 400,
        maScore: 68,
    };
    assert.equal(matchesFilters(rec, { minActiveInstalls: 5000, minDaysSinceUpdate: 365, minMaScore: 60 }), true);
    assert.equal(matchesFilters(rec, { minActiveInstalls: 50000 }), false);
    assert.equal(matchesFilters(rec, { minDaysSinceUpdate: 500 }), false);
    assert.equal(matchesFilters(rec, { minMaScore: 80 }), false);
});

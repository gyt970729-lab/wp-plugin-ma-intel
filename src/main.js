import { Actor, log } from 'apify';
import { buildWpQueryUrl, normalizePlugin, matchesFilters } from './wp.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

await Actor.init();

let isAborting = false;
Actor.on('aborting', async () => {
    log.warning('Actor aborting gracefully; stopping WordPress.org API fetches.');
    isAborting = true;
});

try {
    const input = (await Actor.getInput()) ?? {};
    const {
        search = 'woocommerce',
        tag = '',
        browse = 'popular',
        minActiveInstalls = 1000,
        minDaysSinceUpdate = 0,
        minMaScore = 0,
        onlyNewPlugins = false,
        stateStoreName = 'wp-plugin-ma-state',
        maxItems = 25,
    } = input;

    let stateStore = null;
    let seenSlugs = new Set();
    if (onlyNewPlugins) {
        stateStore = await Actor.openKeyValueStore(stateStoreName);
        const saved = await stateStore.getValue('SEEN_SLUGS');
        if (Array.isArray(saved)) {
            seenSlugs = new Set(saved);
        }
    }

    const isPayPerEvent = Actor.getChargingManager().isPayPerEvent;
    let pushedCount = 0;
    let chargeLimitReached = false;
    const maxPages = 20;

    for (let page = 1; page <= maxPages; page++) {
        if (isAborting || chargeLimitReached || pushedCount >= maxItems) break;

        const url = buildWpQueryUrl({ search, tag, browse, page, perPage: 50 });
        log.info(`Querying WordPress.org Plugins API (page=${page})`, { url });

        const res = await fetch(url, {
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'gytlabs-wp-plugin-ma-intel/1.0 (+https://apify.com/gytlabs)',
            },
        });

        if (!res.ok) {
            throw new Error(`WordPress.org API returned HTTP ${res.status}`);
        }

        const data = await res.json();
        const plugins = Array.isArray(data?.plugins) ? data.plugins : [];
        if (plugins.length === 0) break;

        for (const raw of plugins) {
            if (isAborting || chargeLimitReached || pushedCount >= maxItems) break;

            const record = normalizePlugin(raw);
            if (!record.slug) continue;
            if (onlyNewPlugins && seenSlugs.has(record.slug)) continue;
            if (!matchesFilters(record, { minActiveInstalls, minDaysSinceUpdate, minMaScore })) continue;

            const isNew = !seenSlugs.has(record.slug);
            // An unpriced run writes data without billing an event.
            const chargeResult = await Actor.pushData({ ...record, isNew }, isPayPerEvent ? 'plugin-result' : undefined);

            if (isPayPerEvent && (chargeResult?.chargedCount === 0
                || (chargeResult?.eventChargeLimitReached && !(chargeResult.chargedCount > 0)))) {
                log.info('Charge rejected or budget exhausted before writing item; stopping cleanly.');
                chargeLimitReached = true;
                break;
            }

            seenSlugs.add(record.slug);
            pushedCount += 1;

            if (chargeResult?.eventChargeLimitReached) {
                log.info('User maxTotalChargeUsd reached; stopping cleanly.');
                chargeLimitReached = true;
                break;
            }
        }

        const totalPages = Number(data?.info?.pages || page);
        if (page >= totalPages) break;
        await sleep(150);
    }

    if (onlyNewPlugins && stateStore) {
        await stateStore.setValue('SEEN_SLUGS', Array.from(seenSlugs).slice(-50000));
    }

    log.info('WordPress.org M&A run completed.', { pushedCount, chargeLimitReached });
} catch (err) {
    log.error('WP Plugin M&A Actor failed', { message: err.message });
    throw err;
} finally {
    await Actor.exit();
}

/**
 * Pure HTTP utilities & M&A scoring logic for the official WordPress.org Plugins API v1.2.
 */

export function buildWpQueryUrl({ search = '', tag = '', browse = 'popular', page = 1, perPage = 50 } = {}) {
    const params = new URLSearchParams({
        action: 'query_plugins',
        'request[page]': String(page),
        'request[per_page]': String(perPage),
        'request[fields][active_installs]': 'true',
        'request[fields][last_updated]': 'true',
        'request[fields][homepage]': 'true',
        'request[fields][rating]': 'true',
        'request[fields][num_ratings]': 'true',
        'request[fields][support_threads]': 'true',
        'request[fields][support_threads_resolved]': 'true',
        'request[fields][tested]': 'true',
        'request[fields][requires_php]': 'true',
        'request[fields][short_description]': 'false',
        'request[fields][description]': 'false',
        'request[fields][sections]': 'false',
        'request[fields][icons]': 'false',
        'request[fields][banners]': 'false',
    });

    const cleanSearch = String(search || '').trim();
    const cleanTag = String(tag || '').trim();

    if (cleanSearch) {
        params.set('request[search]', cleanSearch);
    } else if (cleanTag) {
        params.set('request[tag]', cleanTag);
    } else {
        params.set('request[browse]', browse || 'popular');
    }

    return `https://api.wordpress.org/plugins/info/1.2/?${params.toString()}`;
}

export function stripHtml(str = '') {
    return String(str || '')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#8211;/g, '-')
        .replace(/&#8217;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

export function parseWpDateDaysAgo(lastUpdatedStr, nowMs = Date.now()) {
    if (!lastUpdatedStr) return null;
    // Format is typically "2025-02-10 3:15pm GMT" or ISO
    const isoCandidate = String(lastUpdatedStr).trim().slice(0, 10);
    const ts = Date.parse(isoCandidate);
    if (!Number.isFinite(ts)) return null;
    return Math.max(0, Math.floor((nowMs - ts) / 86400000));
}

export function extractDomain(urlStr = '') {
    if (!urlStr) return '';
    try {
        const host = new URL(urlStr).hostname.replace(/^www\./i, '').toLowerCase();
        if (host === 'wordpress.org' || host.endsWith('.wordpress.org')) return '';
        return host;
    } catch {
        return '';
    }
}

export function computeMaScore({ activeInstalls = 0, daysSinceLastUpdate = null, supportThreads = 0, supportThreadsResolved = 0, ratingPercent = 0, developerDomain = '' }) {
    let score = 0;
    const signals = [];

    // 1. Install base traction (up to 40 pts)
    if (activeInstalls >= 100000) {
        score += 40;
        signals.push('scale-100k-plus');
    } else if (activeInstalls >= 20000) {
        score += 32;
        signals.push('scale-20k-plus');
    } else if (activeInstalls >= 5000) {
        score += 24;
        signals.push('mid-market-5k-plus');
    } else if (activeInstalls >= 1000) {
        score += 14;
    }

    // 2. Maintenance staleness (up to 35 pts)
    if (daysSinceLastUpdate !== null) {
        if (daysSinceLastUpdate >= 730) {
            score += 35;
            signals.push('abandoned-2y-plus');
        } else if (daysSinceLastUpdate >= 365) {
            score += 28;
            signals.push('stale-1y-plus');
        } else if (daysSinceLastUpdate >= 180) {
            score += 18;
            signals.push('slow-maintenance-6m-plus');
        }
    }

    // 3. Unresolved support backlog (up to 15 pts)
    let supportResolutionRate = null;
    if (supportThreads > 0) {
        supportResolutionRate = Number((supportThreadsResolved / supportThreads).toFixed(3));
        if (supportResolutionRate <= 0.25) {
            score += 15;
            signals.push('low-support-resolution');
        } else if (supportResolutionRate <= 0.5) {
            score += 8;
        }
    }

    // 4. Independent developer domain & decent product quality (up to 10 pts)
    if (developerDomain) {
        score += 5;
        signals.push('has-developer-domain');
    }
    if (ratingPercent >= 80) {
        score += 5;
        signals.push('strong-user-rating');
    }

    if (signals.length === 0) signals.push('active-catalog');

    return {
        maScore: Math.min(100, score),
        maSignals: signals,
        supportResolutionRate,
    };
}

export function normalizePlugin(raw, nowMs = Date.now()) {
    const slug = String(raw?.slug || '').trim();
    const activeInstalls = Number(raw?.active_installs || 0);
    const ratingPercent = Number(raw?.rating || 0);
    const numRatings = Number(raw?.num_ratings || 0);
    const supportThreads = Number(raw?.support_threads || 0);
    const supportThreadsResolved = Number(raw?.support_threads_resolved || 0);
    const daysSinceLastUpdate = parseWpDateDaysAgo(raw?.last_updated, nowMs);
    const homepage = String(raw?.homepage || '').trim();
    const developerDomain = extractDomain(homepage);

    const { maScore, maSignals, supportResolutionRate } = computeMaScore({
        activeInstalls,
        daysSinceLastUpdate,
        supportThreads,
        supportThreadsResolved,
        ratingPercent,
        developerDomain,
    });

    const record = {
        slug,
        name: stripHtml(raw?.name || slug),
        version: String(raw?.version || ''),
        activeInstalls,
        ratingPercent,
        numRatings,
        lastUpdated: String(raw?.last_updated || ''),
        supportThreads,
        supportThreadsResolved,
        maScore,
        maSignals,
        authorName: stripHtml(raw?.author || ''),
        homepage,
        developerDomain,
        pluginUrl: `https://wordpress.org/plugins/${encodeURIComponent(slug)}/`,
    };

    if (daysSinceLastUpdate !== null) {
        record.daysSinceLastUpdate = daysSinceLastUpdate;
    }
    if (supportResolutionRate !== null) {
        record.supportResolutionRate = supportResolutionRate;
    }

    return record;
}

export function matchesFilters(record, { minActiveInstalls = 0, minDaysSinceUpdate = 0, minMaScore = 0 } = {}) {
    if (record.activeInstalls < minActiveInstalls) return false;
    if (minDaysSinceUpdate > 0) {
        if (typeof record.daysSinceLastUpdate !== 'number' || record.daysSinceLastUpdate < minDaysSinceUpdate) {
            return false;
        }
    }
    if (record.maScore < minMaScore) return false;
    return true;
}

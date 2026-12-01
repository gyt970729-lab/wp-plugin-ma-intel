# WordPress.org Plugin M&A and Agency Intelligence

Screen public WordPress.org plugins by active installs, maintenance recency, and a heuristic M&A score. The Actor queries the WordPress.org Plugins API and returns plugin records for manual acquisition research or agency due diligence.

[Open in Apify Store](https://apify.com/gytlabs/wp-plugin-ma-intel)

## Quick start: complete input JSON

Paste this object into the Actor's **Input → JSON** view. This is a capped example, not the full default run size.

```json
{
  "search": "woocommerce",
  "tag": "",
  "browse": "popular",
  "minActiveInstalls": 1000,
  "minDaysSinceUpdate": 0,
  "minMaScore": 0,
  "onlyNewPlugins": false,
  "stateStoreName": "wp-plugin-ma-state",
  "maxItems": 3
}
```

Search takes priority over tag; browse is used only if both are blank. To screen for fewer recent updates, set `minDaysSinceUpdate` to a value such as `365`. The example uses no staleness cutoff so it works as a sample of the catalog.

## Real output JSON

This is the WooCommerce row from a successful live test with the input above. Counts and update dates change upstream; this row illustrates the schema, not a recommendation to acquire the plugin.

```json
{
  "slug": "woocommerce",
  "name": "WooCommerce",
  "version": "11.3.1",
  "activeInstalls": 7000000,
  "ratingPercent": 90,
  "numRatings": 4835,
  "lastUpdated": "2026-11-19 5:28pm GMT",
  "supportThreads": 125,
  "supportThreadsResolved": 92,
  "maScore": 50,
  "maSignals": [
    "scale-100k-plus",
    "has-developer-domain",
    "strong-user-rating"
  ],
  "authorName": "Automattic",
  "homepage": "https://woocommerce.com/",
  "developerDomain": "woocommerce.com",
  "pluginUrl": "https://wordpress.org/plugins/woocommerce/",
  "daysSinceLastUpdate": 12,
  "supportResolutionRate": 0.736,
  "isNew": true
}
```

## Connect to Clay

1. In Apify, open this Actor, paste the input above, and run it once. Keep a low result limit and set a spending limit in Run options if needed. You can reuse an existing successful run instead of starting another one.
2. In Clay, connect Apify under **Settings → Connections**. Keep the Apify API token in the connection, not in a table cell or URL.
3. Add an Apify source to the workbook and select **Import data from Apify Actor**. Choose `gytlabs/wp-plugin-ma-intel` and the successful run. Use one import for the dataset rather than launching the same Actor once per row.
4. Map `name`, `activeInstalls`, `daysSinceLastUpdate`, `maScore`, `maSignals`, `developerDomain`, and `pluginUrl`. Deduplicate by `slug`.

See [Clay's Apify integration guide](https://university.clay.com/docs/apify-integration-overview).

## Connect to n8n

1. Add the Apify node and select your Apify credential. Add a Manual Trigger for initial setup; add a Schedule Trigger only when you want recurring runs.
2. Choose **Run an Actor and get dataset**, select `gytlabs/wp-plugin-ma-intel`, and provide the input JSON above. Keep the initial output limit low.
3. Pass the returned rows to **Edit Fields**, your CRM, or a spreadsheet. Upsert using `slug`; handle an empty dataset without creating blank records.
4. For long runs, use an asynchronous Actor run, then fetch its dataset once the run has succeeded. Avoid enabling retry on an ambiguous start request unless your workflow can prevent a duplicate run.

See [Apify's n8n integration guide](https://docs.apify.com/integrations/n8n).

## Use with Apify MCP

Connect an MCP-compatible client to the [Apify MCP server](https://docs.apify.com/mcp). Select or search for `gytlabs/wp-plugin-ma-intel`; a discovery prompt is: “Find a WordPress.org plugin research Actor that filters by install count and maintenance recency.” Review the selected Actor, its input, and its spending limit before running it. Discovering a tool does not run it.

## FAQ

- **What does the score mean?** It combines installs, update recency, support resolution, developer domain, and rating. It is a research heuristic, not a valuation, ownership check, safety rating, or evidence the author is willing to sell.
- **Are installs exact?** No. They are the reported WordPress.org values. `supportResolutionRate` is resolved threads divided by reported threads; it is omitted if the denominator is zero. Missing update timestamps omit `daysSinceLastUpdate`.
- **Why is `developerDomain` blank?** The output does not treat a WordPress.org page or an invalid/missing homepage as an independent developer domain. Verify any returned homepage before using it.
- **Does delta mode detect plugin updates?** No. `onlyNewPlugins` suppresses previously emitted slugs under the same `stateStoreName`. For update tracking, compare dated snapshots instead. The filters and `maxItems` can yield fewer rows than requested.
- **How is it billed?** See the live **Pricing** panel on the Actor's Store page for the current per-result fee and any startup charge. `maxItems` caps output rows, not the entire run cost. Use the platform spending limit to cap charges.

## Local tests

Run `npm test` in the repository. Unit tests do not start an Apify cloud run.

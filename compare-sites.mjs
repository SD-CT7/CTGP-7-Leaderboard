// compare-sites.mjs
// 変更前・変更後のNetlifyサイトを同じ条件で比較する。
// 実行: node compare-sites.mjs
// 必要: npm i -D playwright && npx playwright install chromium
//
// 環境変数:
//   BEFORE_URL=... 変更前URL
//   AFTER_URL=... 変更後URL
//   RUNS=6         各サイト・各通信条件の計測回数（RUN 1は集計から除外）
//   OUT=./results  出力先

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright';

const BEFORE_URL = process.env.BEFORE_URL || 'https://ctgp-7-leaderboard.netlify.app/';
const AFTER_URL = process.env.AFTER_URL || 'https://ctgp-7-leaderboard-newer.netlify.app/';
const RUNS = Math.max(2, Number(process.env.RUNS || 6));
const OUT = path.resolve(process.env.OUT || './results');
const TIMEOUT = Number(process.env.TIMEOUT_MS || 90000);
const VIEWPORT = process.env.VIEWPORT || '1280x800';
const [VW, VH] = VIEWPORT.split('x').map(Number);

const NETWORKS = {
  none: null,
  fast4g: {
    latency: 165,
    downloadThroughput: (9 * 1e6) / 8,
    uploadThroughput: (1.5 * 1e6) / 8
  }
};

const sites = [
  {
    key: 'before',
    label: '変更前(Netlify・旧版)',
    url: BEFORE_URL
  },
  {
    key: 'after',
    label: '変更後(Netlify・新版)',
    url: AFTER_URL
  }
];

const round = (v) =>
  v == null || !Number.isFinite(v) ? null : Math.round(v);

const median = (values) => {
  const a = values.filter(Number.isFinite).sort((x, y) => x - y);

  if (!a.length) return null;

  const m = Math.floor(a.length / 2);

  return a.length % 2
    ? round(a[m])
    : round((a[m - 1] + a[m]) / 2);
};

function category(url, resourceType) {
  if (/supabase\.co\/rest\/v1\//i.test(url)) {
    return 'Supabase REST';
  }

  if (/supabase\.co/i.test(url)) {
    return 'Supabase other';
  }

  if (/googleapis\.com|docs\.google\.com|script\.google\.com/i.test(url)) {
    return 'Google API';
  }

  if (/\.css(?:\?|$)/i.test(url) || resourceType === 'stylesheet') {
    return 'CSS';
  }

  if (/\.m?js(?:\?|$)/i.test(url) || resourceType === 'script') {
    return 'JavaScript';
  }

  if (
    /\.(?:png|jpe?g|webp|gif|svg|ico)(?:\?|$)/i.test(url) ||
    resourceType === 'image'
  ) {
    return 'Image';
  }

  if (resourceType === 'document') {
    return 'HTML';
  }

  return 'Other';
}

async function measure(browser, site, networkName, runNo) {
  const context = await browser.newContext({
    viewport: {
      width: VW,
      height: VH
    },
    serviceWorkers: 'block'
  });

  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  await cdp.send('Network.enable');

  await cdp.send('Network.setCacheDisabled', {
    cacheDisabled: true
  });

  const profile = NETWORKS[networkName];

  if (profile) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: profile.latency,
      downloadThroughput: profile.downloadThroughput,
      uploadThroughput: profile.uploadThroughput,
      connectionType: 'cellular4g'
    });
  }

  const requests = new Map();

  cdp.on('Network.requestWillBeSent', (e) => {
    if (!requests.has(e.requestId)) {
      requests.set(e.requestId, {
        url: e.request.url,
        method: e.request.method,
        type: e.type || 'Other',
        start: e.timestamp,
        status: null,
        bytes: 0,
        failed: null
      });
    } else if (e.redirectResponse) {
      const r = requests.get(e.requestId);

      r.redirects = (r.redirects || 0) + 1;
      r.url = e.request.url;
    }
  });

  cdp.on('Network.responseReceived', (e) => {
    const r = requests.get(e.requestId);

    if (r) {
      r.status = e.response.status;
      r.protocol = e.response.protocol;
      r.fromCache = !!(
        e.response.fromDiskCache ||
        e.response.fromServiceWorker
      );
    }
  });

  cdp.on('Network.loadingFinished', (e) => {
    const r = requests.get(e.requestId);

    if (r) {
      r.end = e.timestamp;
      r.bytes = e.encodedDataLength || 0;
    }
  });

  cdp.on('Network.loadingFailed', (e) => {
    const r = requests.get(e.requestId);

    if (r) {
      r.end = e.timestamp;
      r.failed = e.errorText || 'failed';
    }
  });

  let navigationError = null;
  let loadMs = null;
  let idleMs = null;

  const started = Date.now();

  try {
    await page.goto(site.url, {
      waitUntil: 'load',
      timeout: TIMEOUT
    });

    loadMs = Date.now() - started;

    try {
      await page.waitForLoadState('networkidle', {
        timeout: 30000
      });

      idleMs = Date.now() - started;
    } catch {
      // 常時通信などでnetworkidleにならない場合
    }
  } catch (e) {
    navigationError = String(e?.message || e);
  }

  const pageMetrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];

    const paints = performance.getEntriesByType('paint');

    const fcp = paints.find(
      x => x.name === 'first-contentful-paint'
    );

    const lcpEntries = performance.getEntriesByType(
      'largest-contentful-paint'
    );

    const resources = performance.getEntriesByType('resource');

    return {
      domContentLoaded: nav?.domContentLoadedEventEnd ?? null,
      loadEvent: nav?.loadEventEnd ?? null,
      responseStart: nav?.responseStart ?? null,
      responseEnd: nav?.responseEnd ?? null,

      fcp: fcp?.startTime ?? null,

      lcp: lcpEntries.length
        ? lcpEntries[lcpEntries.length - 1].startTime
        : null,

      resourceCount: resources.length,

      resourceTransferBytes: resources.reduce(
        (s, r) => s + (r.transferSize || 0),
        0
      ),

      resourceDecodedBytes: resources.reduce(
        (s, r) => s + (r.decodedBodySize || 0),
        0
      ),

      title: document.title
    };
  }).catch(() => ({}));

  const requestEntries = [...requests.entries()];

  const firstTs = requestEntries.length
    ? Math.min(...requestEntries.map(([, r]) => r.start))
    : null;

  const reqRows = requestEntries.map(([id, r]) => ({
    id,
    url: r.url,
    method: r.method,
    type: r.type,
    status: r.status,
    bytes: r.bytes || 0,
    failed: r.failed,
    category: category(r.url, r.type),

    startMs: firstTs == null
      ? null
      : round((r.start - firstTs) * 1000),

    endMs: r.end == null || firstTs == null
      ? null
      : round((r.end - firstTs) * 1000),

    durationMs: r.end == null
      ? null
      : round((r.end - r.start) * 1000),

    protocol: r.protocol,
    fromCache: r.fromCache || false
  }));

  const byCategory = {};

  for (const r of reqRows) {
    const c = r.category;

    byCategory[c] ||= {
      count: 0,
      bytes: 0,
      failed: 0,
      maxEndMs: null
    };

    byCategory[c].count++;
    byCategory[c].bytes += r.bytes || 0;

    if (r.failed) {
      byCategory[c].failed++;
    }

    if (r.endMs != null) {
      byCategory[c].maxEndMs = Math.max(
        byCategory[c].maxEndMs || 0,
        r.endMs
      );
    }
  }

  const result = {
    site: site.key,
    siteLabel: site.label,
    url: site.url,
    network: networkName,
    run: runNo,

    navigationError,
    loadMs,
    networkIdleMs: idleMs,

    page: Object.fromEntries(
      Object.entries(pageMetrics).map(([k, v]) => [
        k,
        typeof v === 'number' ? round(v) : v
      ])
    ),

    requestCount: reqRows.length,

    requestBytes: reqRows.reduce(
      (s, r) => s + (r.bytes || 0),
      0
    ),

    failedRequests: reqRows.filter(
      r => r.failed
    ).length,

    byCategory,
    requests: reqRows
  };

  await context.close();

  return result;
}

function summarize(results) {
  const keys = [
    ['page.responseStart', 'HTML応答開始'],
    ['page.responseEnd', 'HTML取得完了'],
    ['page.domContentLoaded', 'DOMContentLoaded'],
    ['page.fcp', 'First Contentful Paint'],
    ['page.lcp', 'Largest Contentful Paint'],
    ['loadMs', 'loadイベント完了'],
    ['networkIdleMs', 'network idle'],
    ['page.resourceTransferBytes', '転送量(Resource Timing)'],
    ['requestBytes', '転送量(CDP)'],
    ['requestCount', 'リクエスト数'],
    ['failedRequests', '失敗リクエスト数']
  ];

  const get = (r, key) =>
    key.split('.').reduce((v, k) => v?.[k], r);

  return keys.map(([key, label]) => ({
    key,
    label,

    before: median(
      results
        .filter(r => r.site === 'before' && r.run > 1)
        .map(r => get(r, key))
    ),

    after: median(
      results
        .filter(r => r.site === 'after' && r.run > 1)
        .map(r => get(r, key))
    )
  }));
}

function formatTxt(meta, results) {
  const lines = [
    '=== CTGP-7 Leaderboard 変更前/変更後 性能比較 ===',

    `日時: ${meta.date}`,
    `変更前: ${meta.beforeUrl}`,
    `変更後: ${meta.afterUrl}`,

    `RUNS: ${meta.runs}`,
    `集計対象: RUN 2〜${meta.runs}（RUN 1はウォームアップ扱いで集計から除外）`,
    `Chromium: ${meta.chromium}`,
    `Node: ${meta.node}`,
    `環境: ${meta.host}`,
    `Viewport: ${meta.viewport}`,

    '',

    '※ 各値はRUN 2以降の同一条件・各サイトの中央値。時間の単位はms。',
    '※ RUN 1はウォームアップ扱いで中央値の計算から除外しています。',
    '※ RUN 1の生データはJSONおよび下記の各RUN詳細に残しています。',
    '※ network idleは通信が一定時間静かになった時点です。',
    '※ アプリ固有のローディング終了時刻ではありません。',

    ''
  ];

  for (const network of Object.keys(NETWORKS)) {
    lines.push(`--- 通信条件: ${network} ---`);

    lines.push(
      '指標'.padEnd(30) +
      '変更前'.padStart(12) +
      '変更後'.padStart(12) +
      '差(後-前)'.padStart(14)
    );

    const subset = results.filter(
      r => r.network === network
    );

    for (const row of summarize(subset)) {
      const diff =
        row.before == null || row.after == null
          ? null
          : row.after - row.before;

      lines.push(
        row.label.padEnd(30) +
        String(row.before ?? '-').padStart(12) +
        String(row.after ?? '-').padStart(12) +
        String(diff == null ? '-' : diff).padStart(14)
      );
    }

    lines.push('');

    for (const siteKey of ['before', 'after']) {
      const siteRuns = subset.filter(
        r => r.site === siteKey
      );

      const label = siteRuns[0]?.siteLabel || siteKey;

      lines.push(
        `${label} / カテゴリ別通信量・件数:`
      );

      for (const r of siteRuns) {
        lines.push(
          `  RUN ${r.run}${r.run === 1 ? ' (集計対象外・ウォームアップ)' : ''}: requests=${r.requestCount}, bytes=${r.requestBytes}, failed=${r.failedRequests}`
        );

        for (const [cat, v] of Object.entries(r.byCategory)) {
          lines.push(
            `    ${cat}: ${v.count}件, ${v.bytes} bytes, failed=${v.failed}`
          );
        }
      }

      lines.push('');
    }
  }

  lines.push(
    '見方: 差(後-前)がマイナスなら変更後の方が速い/少ない、プラスなら変更後の方が遅い/多い。'
  );

  lines.push(
    '注意: 回線変動や外部APIの応答揺れがあるため、中央値と各RUNのばらつきを併せて確認してください。'
  );

  return lines.join('\n') + '\n';
}

fs.mkdirSync(OUT, {
  recursive: true
});

const browser = await chromium.launch({
  args: ['--no-sandbox']
});

const results = [];

const meta = {
  date: new Date().toISOString(),

  beforeUrl: BEFORE_URL,
  afterUrl: AFTER_URL,

  runs: RUNS,
  excludedRuns: [1],
  summaryRuns: Array.from({ length: RUNS - 1 }, (_, i) => i + 2),
  networks: Object.keys(NETWORKS),

  chromium: browser.version(),
  node: process.version,

  host: `${os.platform()} ${os.arch()} cpus=${os.cpus().length}`,

  viewport: VIEWPORT
};

console.log('計測設定:', meta);

for (const network of Object.keys(NETWORKS)) {
  console.log(`\n=== ${network} ===`);

  for (let i = 1; i <= RUNS; i++) {
    // 順番の偏りを減らすため、奇数RUNは変更前→変更後、
    // 偶数RUNは変更後→変更前の順で測定する。

    const order = i % 2
      ? sites
      : [...sites].reverse();

    for (const site of order) {
      console.log(
        `${network} RUN ${i}/${RUNS}: ${site.label}`
      );

      const result = await measure(
        browser,
        site,
        network,
        i
      );

      results.push(result);

      console.log(
        `  FCP=${result.page.fcp}ms ` +
        `load=${result.loadMs}ms ` +
        `idle=${result.networkIdleMs}ms ` +
        `bytes=${result.requestBytes}`
      );
    }
  }
}

await browser.close();

const payload = {
  meta,
  results
};

fs.writeFileSync(
  path.join(OUT, 'comparison.json'),
  JSON.stringify(payload, null, 2)
);

fs.writeFileSync(
  path.join(OUT, 'comparison.txt'),
  formatTxt(meta, results)
);

console.log(
  `\n完了: ${path.join(OUT, 'comparison.txt')} / comparison.json`
);

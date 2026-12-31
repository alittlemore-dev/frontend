import { JSDOM } from 'jsdom';
import { startSsrFixture } from './ssr_mock_app.mjs';

let failure = null;
const fixture = await startSsrFixture();
const { frontendPort, requests, i18nRequests } = fixture;

try {
  await assertDiscoveryEndpoints(frontendPort);
  await assertSiteManifest(frontendPort);
  await assertUnifiedApiDocs(frontendPort);
  await assertBrowserApiProxy(frontendPort);
  await assertUnnamespacedApiIsRejected(frontendPort);
  await assertFixtureCover(frontendPort);
  await assertBrowserAnalyticsProxy(frontendPort);
  await assertLegacyCompetencyRedirects(frontendPort);
  await assertSiteBuildCaseStudyHtml(frontendPort, requests);
  await assertUpdatesHtml(frontendPort, requests);
  await assertPublishedArticleHtml(frontendPort, requests);
  await assertMissingArticleNoindex(frontendPort, requests);
  await assertPublishedMatrixQuestionHtml(frontendPort, requests);
  await assertMissingMatrixQuestionNoindex(frontendPort, requests);
  await assertPrivateHealthcheckClientRendering(frontendPort, requests);
  assertExpected([
    [
      'SSR Russian shared bundle uses i18n service',
      i18nRequests.includes('/api/i18n/bundles/shared/ru'),
    ],
    [
      'SSR English shared bundle uses i18n service',
      i18nRequests.includes('/api/i18n/bundles/shared/en'),
    ],
    [
      'SSR site-build route loads its own bundle',
      i18nRequests.includes('/api/i18n/bundles/how-this-site-is-built/ru'),
    ],
    [
      'SSR articles route loads its own bundle',
      i18nRequests.includes('/api/i18n/bundles/articles/ru'),
    ],
    [
      'SSR matrix route loads its own bundle',
      i18nRequests.includes('/api/i18n/bundles/competency-matrix/ru'),
    ],
  ], i18nRequests.join('\n'), 'dedicated i18n SSR origin');
  console.log(`SSR smoke passed with ${requests.length} backend requests.`);
  console.log(requests.join('\n'));
} catch (error) {
  failure = error;
  console.error(error instanceof Error ? error.message : String(error));
} finally {
  await fixture.close();
}

if (failure !== null) {
  process.exitCode = 1;
}

async function assertPrivateHealthcheckClientRendering(frontendPort, requests) {
  const requestStart = requests.length;
  const response = await fetch(`http://127.0.0.1:${frontendPort}/admin-panel/dashboard?tab=healthcheck`, {
    headers: { Authorization: 'Bearer owner-fixture-session' },
  });
  const html = await response.text();
  assertExpected([
    ['client dashboard status', response.status === 200],
    ['no private backup request during SSR', requests.slice(requestStart).every((entry) => !entry.includes('/api/infra/'))],
    ['no backup metadata in HTML or transfer state', !/retained_sets|last_success_at|delivery_gap_count/.test(html)],
  ], html, 'private Healthcheck client rendering');
}

async function assertSiteManifest(frontendPort) {
  const origin = `http://127.0.0.1:${frontendPort}`;
  const manifestUrls = new Set();
  for (const path of ['/ru/how-this-site-is-built', '/personal-workspace']) {
    const page = await fetch(origin + path);
    const { document } = new JSDOM(await page.text(), { url: page.url }).window;
    const links = document.querySelectorAll('link[rel~="manifest"]');
    assertExpected([
      ['page available', page.ok],
      ['one local manifest', links.length === 1 && new URL(links[0].href).origin === origin],
    ], document.head.innerHTML, path);
    manifestUrls.add(links[0].href);
  }

  const [url] = manifestUrls;
  const response = await fetch(url);
  const manifest = await response.json();
  assertExpected([
    ['shared manifest', manifestUrls.size === 1],
    ['manifest response', response.ok && response.headers.get('content-type')?.startsWith('application/manifest+json')],
    ['manifest revalidation', response.headers.get('cache-control') === 'no-cache'],
    ['site-wide app', manifest.id === '/' && manifest.scope === '/' && manifest.start_url === '/'],
    ['standalone launch', manifest.display === 'standalone'],
    ['app name', manifest.name || manifest.short_name],
  ], JSON.stringify(manifest), 'site web app');

  for (const size of ['192x192', '512x512']) {
    const icon = manifest.icons.find((item) => item.sizes === size);
    assertExpected([['declared icon', icon?.src && icon.type?.startsWith('image/')]], url, size);
    const src = new URL(icon.src, url);
    assertExpected([['local icon', src.origin === origin]], src.href, size);
    const image = await fetch(src);
    await image.body?.cancel();
    assertExpected([
      ['available icon', image.ok && image.headers.get('content-type') === icon.type],
    ], src.href, size);
  }
}

async function assertUnifiedApiDocs(frontendPort) {
  const origin = `http://127.0.0.1:${frontendPort}`;
  const response = await fetch(`${origin}/api/openapi.json`);
  const schema = await response.json();
  assertExpected([
    ['combined OpenAPI status', response.status === 200],
    ['combined OpenAPI title', schema.info?.title === 'alittlemore.dev API'],
    ['combined OpenAPI server', schema.servers?.[0]?.url === '/'],
    ['auth path', Boolean(schema.paths?.['/api/auth/login'])],
    ['competency path', Boolean(schema.paths?.['/api/competency/articles'])],
    ['workspace path', Boolean(schema.paths?.['/api/personal-workspace/resumes'])],
    ['content path', Boolean(schema.paths?.['/api/content/pages'])],
    ['i18n path', Boolean(schema.paths?.['/api/i18n/languages'])],
  ], JSON.stringify(schema), 'unified API schema');
  for (const path of ['/api/docs', '/api/docs/initializer.js', '/api/docs/swagger-ui.css', '/api/docs/swagger-ui-bundle.js']) {
    const asset = await fetch(`${origin}${path}`);
    await asset.body?.cancel();
    assertExpected([[path, asset.status === 200]], `HTTP ${asset.status}`, 'Swagger runtime assets');
  }
}

async function assertDiscoveryEndpoints(frontendPort) {
  const origin = `http://127.0.0.1:${frontendPort}`;
  const robotsResponse = await fetch(`${origin}/robots.txt`);
  const robotsText = await robotsResponse.text();
  const sitemapResponse = await fetch(`${origin}/sitemap.xml`);
  const sitemapText = await sitemapResponse.text();
  const expected = [
    ['robots status 200', robotsResponse.status === 200],
    [
      'robots text content type',
      robotsResponse.headers.get('content-type')?.startsWith('text/plain'),
    ],
    ['robots gzip', robotsResponse.headers.get('content-encoding') === 'gzip'],
    ['robots user agent', robotsText.includes('User-agent: *\n')],
    ['robots sitemap origin', robotsText.includes(`Sitemap: ${origin}/sitemap.xml\n`)],
    ['sitemap status 200', sitemapResponse.status === 200],
    [
      'sitemap xml content type',
      sitemapResponse.headers.get('content-type')?.startsWith('application/xml'),
    ],
    ['sitemap gzip', sitemapResponse.headers.get('content-encoding') === 'gzip'],
    [
      'sitemap urlset',
      sitemapText.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'),
    ],
    ['sitemap canonical route', sitemapText.includes(`${origin}/ru/how-this-site-is-built`)],
    ['sitemap updates route', sitemapText.includes(`${origin}/ru/updates`)],
    [
      'sitemap competency article route',
      sitemapText.includes(`${origin}/ru/competency/articles/typed-articles`),
    ],
    [
      'sitemap competency matrix route',
      sitemapText.includes(
        `${origin}/ru/competency/matrix/questions/python/how-to-write-function`,
      ),
    ],
    ['sitemap excludes legacy article route', !sitemapText.includes(`${origin}/ru/articles/`)],
    [
      'sitemap excludes legacy matrix route',
      !sitemapText.includes(`${origin}/ru/competency-matrix/`),
    ],
    ['sitemap excludes removed about page', !sitemapText.includes('/about-me')],
  ];
  assertExpected(expected, `${robotsText}\n${sitemapText}`, 'LHCI discovery endpoints');
}

async function assertLegacyCompetencyRedirects(frontendPort) {
  const origin = `http://127.0.0.1:${frontendPort}`;
  const cases = [
    ['/ru/articles', '/ru/competency/articles'],
    [
      '/ru/articles/typed-articles?tag=angular',
      '/ru/competency/articles/typed-articles?tag=angular',
    ],
    ['/en/competency-matrix', '/en/competency/matrix'],
  ];

  for (const [legacyPath, canonicalPath] of cases) {
    const response = await fetch(`${origin}${legacyPath}`, { redirect: 'manual' });
    const location = response.headers.get('location');
    assertExpected(
      [
        ['temporary redirect', response.status === 302],
        ['canonical location', location === canonicalPath],
      ],
      `status=${response.status}\nlocation=${location ?? ''}`,
      `legacy redirect ${legacyPath}`,
    );
  }
}

async function assertBrowserApiProxy(frontendPort) {
  const response = await fetch(
    `http://127.0.0.1:${frontendPort}/api/i18n/languages`,
  );
  const contentType = response.headers.get('content-type') ?? '';
  const body = await response.text();
  const expected = [
    ['status 200', response.status === 200],
    ['json content type', contentType.startsWith('application/json')],
    ['language payload', body.includes('"defaultLanguage":"ru"')],
  ];
  assertExpected(expected, body, 'browser API proxy');
}

async function assertUnnamespacedApiIsRejected(frontendPort) {
  const response = await fetch(`http://127.0.0.1:${frontendPort}/api/articles`);
  const expected = [['status 404', response.status === 404]];
  assertExpected(expected, await response.text(), 'unnamespaced browser API rejection');
}

async function assertFixtureCover(frontendPort) {
  const response = await fetch(
    `http://127.0.0.1:${frontendPort}/api/competency/fixtures/article-cover.svg`,
  );
  const contentType = response.headers.get('content-type') ?? '';
  const cacheControl = response.headers.get('cache-control') ?? '';
  const body = await response.text();
  const expected = [
    ['status 200', response.status === 200],
    ['image content type', contentType.startsWith('image/svg+xml')],
    ['immutable cache', cacheControl === 'public, max-age=31536000, immutable'],
    ['16:9 dimensions', body.includes('viewBox="0 0 1600 900"')],
  ];
  assertExpected(expected, body, 'fixture article cover');
}

async function assertBrowserAnalyticsProxy(frontendPort) {
  const cases = [
    {
      path: '/api/competency/articles/detail/typed-articles/analytics/view?language=ru',
      payload: {},
    },
    {
      path: '/api/competency/analytics/visits',
      payload: {
        kind: 'Site',
        targetId: 'articles',
        source: 'Direct',
        event: 'View',
        visitorToken: '00000000-0000-4000-8000-000000000001',
        visitToken: '00000000-0000-4000-8000-000000000002',
      },
    },
  ];
  for (const { path, payload } of cases) {
    const response = await fetch(`http://127.0.0.1:${frontendPort}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await response.text();
    const expected = [
      ['status 204', response.status === 204],
      ['empty body', body.length === 0],
    ];
    assertExpected(expected, body, `browser analytics proxy ${path}`);
  }
}

async function assertSiteBuildCaseStudyHtml(frontendPort, requests) {
  const requestStart = requests.length;
  const response = await fetch(`http://127.0.0.1:${frontendPort}/ru/how-this-site-is-built`);
  const html = await response.text();
  const pageRequests = requests.slice(requestStart);
  const expected = [
    ['status 200', response.status === 200],
    ['title', html.includes('<title>How this site is built</title>')],
    [
      'hero',
      html.includes('Engineering case study of a production-minded portfolio and articles site.'),
    ],
    ['architecture', html.includes('Angular hybrid SSR/CSR and backend-driven i18n.')],
    [
      'source code CTA',
      html.includes('href="https://github.com/alittlemore-dev"'),
    ],
    [
      'canonical',
      html.includes(`href="http://127.0.0.1:${frontendPort}/ru/how-this-site-is-built"`),
    ],
    ['hreflang ru', html.includes('hreflang="ru"')],
    ['hreflang en', html.includes('hreflang="en"')],
    ['content API request',pageRequests.some(entry=>entry.includes('/api/content/pages/how-this-site-is-built'))],
    ['no article API request', pageRequests.every((entry) => !entry.includes('/api/articles/'))],
    ['no noindex on case study', !html.includes('name="robots" content="noindex')],
  ];
  assertExpected(expected, html, 'site-build case study SSR');
}

async function assertUpdatesHtml(frontendPort, requests) {
  const requestStart = requests.length;
  const response = await fetch(`http://127.0.0.1:${frontendPort}/ru/updates`);
  const html = await response.text();
  const pageRequests = requests.slice(requestStart);
  const expected = [
    ['status 200', response.status === 200],
    ['title', html.includes('<title>Updates</title>')],
    ['hero', html.includes('Major changes to the portfolio and articles site')],
    ['month', html.includes('Июль 2026')],
    ['history month', html.includes('Сентябрь 2024')],
    ['milestone', html.includes('Публичный SEO-контур вышел в SSR')],
    ['canonical', html.includes(`href="http://127.0.0.1:${frontendPort}/ru/updates"`)],
    ['hreflang ru', html.includes('hreflang="ru"')],
    ['hreflang en', html.includes('hreflang="en"')],
    ['no article API request', pageRequests.every((entry) => !entry.includes('/api/articles/'))],
    [
      'no matrix API request',
      pageRequests.every((entry) => !entry.includes('/api/competency-matrix/')),
    ],
    ['no noindex on updates', !html.includes('name="robots" content="noindex')],
  ];
  assertExpected(expected, html, 'updates SSR');
}

async function assertPublishedArticleHtml(frontendPort, requests) {
  const requestStart = requests.length;
  const origin = `http://127.0.0.1:${frontendPort}`;
  const response = await fetch(`${origin}/ru/competency/articles/typed-articles`);
  const html = await response.text();
  const pageRequests = requests.slice(requestStart);
  const expected = [
    ['status 200', response.status === 200],
    ['article title', html.includes('<title>SEO Typed articles RU</title>')],
    ['article body', html.includes('Rendered SSR article body')],
    [
      'canonical',
      html.includes(
        `href="http://127.0.0.1:${frontendPort}/ru/competency/articles/typed-articles"`,
      ),
    ],
    ['hreflang ru', html.includes('hreflang="ru"')],
    ['hreflang en', html.includes('hreflang="en"')],
    ['og type article', html.includes('property="og:type" content="article"')],
    [
      'og image',
      html.includes(
        `property="og:image" content="${origin}/api/competency/fixtures/article-cover.svg"`,
      ),
    ],
    ['json-ld', html.includes('"@type":"BlogPosting"')],
    ['json-ld headline', html.includes('"headline":"SEO Typed articles RU"')],
    [
      'wiki link to matrix localized',
      html.includes('href="/ru/competency/matrix/questions/python/how-to-write-function"'),
    ],
    ['article code language', html.includes('class="language-ts"')],
    ['article code syntax token', html.includes('class="token keyword">const</span>')],
    ['no noindex on published article', !html.includes('name="robots" content="noindex')],
    ['no analytics request', pageRequests.every((entry) => !entry.includes('/analytics/'))],
    ['no reaction request', pageRequests.every((entry) => !entry.includes('/reaction'))],
  ];
  assertExpected(expected, html, 'published article SSR');
}

async function assertPublishedMatrixQuestionHtml(frontendPort, requests) {
  const requestStart = requests.length;
  const response = await fetch(
    `http://127.0.0.1:${frontendPort}/ru/competency/matrix/questions/python/how-to-write-function`,
  );
  const html = await response.text();
  const pageRequests = requests.slice(requestStart);
  const expected = [
    ['status 200', response.status === 200],
    ['matrix question title', html.includes('<title>Как написать функцию?</title>')],
    ['matrix question body', html.includes('Rendered SSR matrix answer')],
    [
      'canonical',
      html.includes(
        `href="http://127.0.0.1:${frontendPort}/ru/competency/matrix/questions/python/how-to-write-function"`,
      ),
    ],
    ['hreflang ru', html.includes('hreflang="ru"')],
    ['hreflang en', html.includes('hreflang="en"')],
    ['json-ld faq', html.includes('"@type":"FAQPage"')],
    ['json-ld question', html.includes('"name":"Как написать функцию?"')],
    [
      'wiki link to article localized',
      html.includes('href="/ru/competency/articles/typed-articles"'),
    ],
    ['matrix code language', html.includes('class="language-python"')],
    ['matrix code syntax token', html.includes('class="token keyword">def</span>')],
    ['no noindex on published matrix question', !html.includes('name="robots" content="noindex')],
    [
      'matrix public detail preflight',
      hasRequest(
        pageRequests,
        '/api/competency-matrix/items/public/python/how-to-write-function',
        'language=ru',
      ),
    ],
    ['no analytics request', pageRequests.every((entry) => !entry.includes('/analytics/'))],
    ['no reaction request', pageRequests.every((entry) => !entry.includes('/reaction'))],
  ];
  assertExpected(expected, html, 'published matrix question SSR');
}

async function assertMissingArticleNoindex(frontendPort, requests) {
  const requestStart = requests.length;
  const response = await fetch(
    `http://127.0.0.1:${frontendPort}/ru/competency/articles/missing-article`,
  );
  const html = await response.text();
  const pageRequests = requests.slice(requestStart);
  const expected = [
    ['status 404', response.status === 404],
    ['noindex', html.includes('<meta name="robots" content="noindex, follow">')],
    [
      'canonical',
      html.includes(
        `href="http://127.0.0.1:${frontendPort}/ru/competency/articles/missing-article"`,
      ),
    ],
    [
      'missing detail preflight',
      hasRequest(pageRequests, '/api/articles/detail/missing-article', 'language=ru'),
    ],
    ['no analytics request', pageRequests.every((entry) => !entry.includes('/analytics/'))],
    ['no reaction request', pageRequests.every((entry) => !entry.includes('/reaction'))],
  ];
  assertExpected(expected, html, 'missing article SSR');
}

async function assertMissingMatrixQuestionNoindex(frontendPort, requests) {
  const requestStart = requests.length;
  const response = await fetch(
    `http://127.0.0.1:${frontendPort}/ru/competency/matrix/questions/python/missing-question`,
  );
  const html = await response.text();
  const pageRequests = requests.slice(requestStart);
  const expected = [
    ['status 404', response.status === 404],
    ['noindex', html.includes('<meta name="robots" content="noindex, follow">')],
    [
      'canonical',
      html.includes(
        `href="http://127.0.0.1:${frontendPort}/ru/competency/matrix/questions/python/missing-question"`,
      ),
    ],
    [
      'missing matrix preflight',
      hasRequest(pageRequests, '/api/competency-matrix/items/public/python/missing-question', 'language=ru'),
    ],
    ['no analytics request', pageRequests.every((entry) => !entry.includes('/analytics/'))],
    ['no reaction request', pageRequests.every((entry) => !entry.includes('/reaction'))],
  ];
  assertExpected(expected, html, 'missing matrix question SSR');
}

function hasRequest(requests, pathname, searchPart) {
  return requests.some((entry) => entry.includes(pathname) && entry.includes(searchPart));
}

function assertExpected(expected, html, label) {
  const failures = expected.filter(([, ok]) => !ok).map(([name]) => name);
  if (failures.length > 0) {
    console.error(html.slice(0, 4000));
    throw new Error(`SSR smoke failed for ${label}: ${failures.join(', ')}`);
  }
}

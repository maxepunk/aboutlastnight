/**
 * The suite's `test` and `expect`. Every spec imports them from here, never
 * from @playwright/test directly:
 *
 *   const { test, expect } = require('../utils/fixtures');
 *
 * Opening the real pages on localhost sends a page view to GA4, and the
 * booking widget sends one too. This fixture runs for every test: each page
 * the browser opens (a document whose path ends in .html or /) is fetched,
 * passed through stripAnalytics then replaceWidget, and served stripped.
 * Requests to Google's analytics hosts are aborted as a second guard.
 */

const base = require('@playwright/test');
const { stripAnalytics, replaceWidget } = require('./strip');

const ANALYTICS_HOSTS = ['googletagmanager.com', 'google-analytics.com', 'doubleclick.net'];

const onHost = (hostname, host) => hostname === host || hostname.endsWith('.' + host);

// A local file that fails to load (the test server refused the connection,
// say) leaves the page without a stylesheet or script and every measurement
// wrong, while the page still loads. Any such failure fails the test.
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const HARMLESS_FAILURES = ['net::ERR_ABORTED', 'net::ERR_BLOCKED_BY_CLIENT'];

const test = base.test.extend({
  stripPages: [async ({ context }, use) => {
    const failed = [];
    context.on('requestfailed', (request) => {
      const error = request.failure().errorText;
      if (LOCAL_HOSTS.includes(new URL(request.url()).hostname) && !HARMLESS_FAILURES.includes(error)) {
        failed.push(`${request.url()} ${error}`);
      }
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (ANALYTICS_HOSTS.some((host) => onHost(url.hostname, host))) return route.abort('blockedbyclient');
      const isPage = request.resourceType() === 'document' && (url.pathname.endsWith('.html') || url.pathname.endsWith('/'));
      if (!isPage) return route.fallback();
      const response = await route.fetch();
      const body = replaceWidget(stripAnalytics(await response.text()));
      return route.fulfill({ response, body });
    });
    await use();
    if (failed.length) throw new Error(`Local requests failed, so the page was not whole:\n  ${failed.join('\n  ')}`);
  }, { auto: true }],
});

module.exports = { test, expect: base.expect };

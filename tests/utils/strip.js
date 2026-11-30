/**
 * Strip the analytics tag and the booking widget from a page's HTML.
 *
 * Opening the real pages on localhost sends a page view to GA4, and the
 * booking widget sends one too. tests/utils/fixtures.js passes every page
 * the tests open through these two functions, so a test run sends nothing.
 * They match common() in .superpowers/brainstorm/image-upgrade/build.py, so
 * measurements of the site and of the mock-up compare like with like.
 */

const GTAG_BLOCK = /<!-- Google tag \(gtag\.js\) -->\s*<script async[^>]*><\/script>\s*<script>[\s\S]*?<\/script>/g;

const WIDGET_BLOCK = /<!-- ⚠ DO NOT EDIT: Booking widget scroll guard ⚠ -->[\s\S]*?<div id="otcContainer"[^>]*><\/div>\s*<script>[\s\S]*?<\/script>/g;
const WIDGET_BOX = '<div id="book"></div>\n<div id="otcContainer" style="height:800px;max-width:800px;margin:0 auto"></div>';

/**
 * Remove the GA4 tag from the head. The booking widget's embed script loads
 * GA4 as well, so the widget is replaced too. Throws if anything that talks
 * to Google's tag manager is left.
 */
function stripAnalytics(html) {
  const found = html.match(GTAG_BLOCK) || [];
  if (found.length > 1) throw new Error(`stripAnalytics: expected one Google tag block, found ${found.length}`);
  const out = replaceWidget(html.replace(GTAG_BLOCK, ''));
  if (out.includes('googletagmanager')) {
    throw new Error('stripAnalytics: googletagmanager is still in the page; the tag is not where it is expected');
  }
  return out;
}

/**
 * Replace the booking widget, its scroll guard and the #book anchor with the
 * anchor and an empty 800px box of the same id. Pages without the widget come
 * back unchanged.
 */
function replaceWidget(html) {
  const found = html.match(WIDGET_BLOCK) || [];
  if (found.length === 0) {
    if (html.includes('offthecouch.io')) {
      throw new Error('replaceWidget: the page loads the booking widget but not inside the expected guard and embed block');
    }
    return html;
  }
  if (found.length > 1) throw new Error(`replaceWidget: expected one booking widget, found ${found.length}`);
  return html.replace(WIDGET_BLOCK, WIDGET_BOX);
}

module.exports = { stripAnalytics, replaceWidget, GTAG_BLOCK };

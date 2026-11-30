/**
 * Read index.html as written, not as the live page.
 *
 * The page's own script writes inline styles onto elements at load (every
 * .fade-in-section gets one), so a test that must read an attribute as it
 * is in the file fetches the served markup and parses it instead:
 *
 *   const got = await served(page, (doc, arg) => doc.querySelector(arg).getAttribute('style'), '.night');
 *
 * `fn` runs in the browser with the parsed document; it must not use
 * anything from the test's scope but `arg`. The page must already be open
 * on the test server, so the fetch goes through the suite's fixture.
 */

const served = (page, fn, arg) => page.evaluate(async ({ src, arg }) => {
  const html = await (await fetch('/index.html')).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return new Function('doc', 'arg', `return (${src})(doc, arg);`)(doc, arg);
}, { src: fn.toString(), arg });

module.exports = { served };

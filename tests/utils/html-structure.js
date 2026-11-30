/**
 * A structure check for the site's HTML, standing in for `tidy`.
 *
 * Walks the tags in order with a stack. Every element that is not void must
 * be closed explicitly and in order, and no id may be used twice. Comments
 * are skipped, and the text of <script> and <style> is not parsed.
 * `<x />` closes itself only inside <svg> or <math>, as in HTML.
 *
 * checkStructure(html) returns one message per problem, each with its line
 * number. An empty array means the page is sound.
 */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW_TEXT = new Set(['script', 'style']);
const FOREIGN = new Set(['svg', 'math']);

// A comment, a doctype, or a start or end tag (quoted attribute values may hold ">")
const TOKEN = /<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ID_ATTR = /(?:^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;

function checkStructure(html) {
  const problems = [];
  const lineAt = (index) => html.slice(0, index).split('\n').length;
  const stack = [];   // { name, line }
  const ids = new Map();   // id -> line of first use

  TOKEN.lastIndex = 0;
  let m;
  while ((m = TOKEN.exec(html))) {
    if (m[2] === undefined) continue;   // comment or doctype
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const attrs = m[3];
    const line = lineAt(m.index);

    if (closing) {
      if (VOID.has(name)) { problems.push(`line ${line}: </${name}> closes a void element`); continue; }
      const at = stack.map((e) => e.name).lastIndexOf(name);
      if (at < 0) { problems.push(`line ${line}: </${name}> has no open <${name}>`); continue; }
      if (at !== stack.length - 1) {
        const open = stack.slice(at + 1).map((e) => `<${e.name}> from line ${e.line}`).join(', ');
        problems.push(`line ${line}: </${name}> closes over ${open}, still open`);
      }
      stack.length = at;
      continue;
    }

    const idMatch = attrs.match(ID_ATTR);
    if (idMatch) {
      const id = idMatch[1] ?? idMatch[2] ?? idMatch[3];
      if (ids.has(id)) problems.push(`line ${line}: id "${id}" is already used on line ${ids.get(id)}`);
      else ids.set(id, line);
    }

    if (VOID.has(name)) continue;
    const selfClosing = /\/\s*$/.test(attrs);
    if (selfClosing) {
      if (stack.some((e) => FOREIGN.has(e.name))) continue;
      problems.push(`line ${line}: <${name} /> does not close itself in HTML`);
      continue;
    }

    if (RAW_TEXT.has(name)) {
      const end = html.toLowerCase().indexOf(`</${name}`, TOKEN.lastIndex);
      if (end < 0) { problems.push(`line ${line}: <${name}> is never closed`); break; }
      TOKEN.lastIndex = end;   // the end tag is read as the next token
      stack.push({ name, line });
      continue;
    }

    stack.push({ name, line });
  }

  for (const e of stack) problems.push(`line ${e.line}: <${e.name}> is never closed`);
  return problems;
}

module.exports = { checkStructure };

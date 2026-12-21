// Blog text is stored as a list of blocks, e.g. { type: 'paragraph', spans: [{ text, bold }] }
// or { type: 'bullets', items: [spans, ...] }. These helpers convert between blocks and editor HTML.

const TEXT_TAGS = { paragraph: 'p', heading: 'h2', subheading: 'h3', quote: 'blockquote' };
const LIST_TAGS = { bullets: 'ul', numbers: 'ol' };
const TYPE_BY_TAG = {
  H1: 'heading',
  H2: 'heading',
  H3: 'subheading',
  H4: 'subheading',
  H5: 'subheading',
  H6: 'subheading',
  BLOCKQUOTE: 'quote',
};
const BLOCK_TAGS = new Set([
  ...Object.keys(TYPE_BY_TAG),
  ...['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'PRE', 'FIGURE'],
  ...['TABLE', 'TBODY', 'THEAD', 'TR', 'TD', 'TH'],
]);
const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'TITLE', 'META', 'LINK', 'TEMPLATE', 'IFRAME']);

/** Returns a usable link address, or '' when the text is not one */
export function toLinkHref(value) {
  const href = String(value || '').trim();
  if (/^(https?:\/\/|mailto:|tel:|\/(?![/\\]))/i.test(href)) return href;
  if (/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/.test(href)) return `mailto:${href}`;
  if (/^[^\s:/?#@]+\.[^\s:/?#@]{2,}([/?#]\S*)?$/.test(href)) return `https://${href}`;
  return '';
}

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function spansToHtml(spans) {
  return spans
    .map((span) => {
      let html = escapeHtml(span.text).replace(/\n/g, '<br>');
      if (span.underline) html = `<u>${html}</u>`;
      if (span.italic) html = `<i>${html}</i>`;
      if (span.bold) html = `<b>${html}</b>`;
      return span.href ? `<a href="${escapeHtml(span.href)}">${html}</a>` : html;
    })
    .join('');
}

export function blocksToHtml(blocks) {
  return blocks
    .map((block) => {
      const listTag = LIST_TAGS[block.type];
      if (listTag) {
        return `<${listTag}>${block.items.map((item) => `<li>${spansToHtml(item)}</li>`).join('')}</${listTag}>`;
      }
      const tag = TEXT_TAGS[block.type];
      return `<${tag}>${spansToHtml(block.spans)}</${tag}>`;
    })
    .join('');
}

function marksOf(element, marks) {
  const next = { ...marks };
  const { fontWeight, fontStyle, textDecorationLine } = element.style;
  if (fontWeight) next.bold = fontWeight === 'bold' || Number(fontWeight) >= 600;
  else if (['B', 'STRONG'].includes(element.tagName)) next.bold = true;
  if (fontStyle) next.italic = fontStyle === 'italic';
  else if (['I', 'EM'].includes(element.tagName)) next.italic = true;
  if (element.tagName === 'U' || textDecorationLine.includes('underline')) next.underline = true;
  if (element.tagName === 'A') next.href = toLinkHref(element.getAttribute('href'));
  return next;
}

/** Joins pieces with the same formatting and removes empty space around the text */
function tidySpans(spans, type) {
  const isHeading = type === 'heading' || type === 'subheading';
  const result = [];
  for (const { text, bold, italic, underline, href } of spans) {
    const last = result[result.length - 1];
    const span = { text };
    if (!last) span.text = text.trimStart();
    else if (/\s$/.test(last.text)) span.text = text.replace(/^ +/, '');
    if (!span.text) continue;

    if (bold && !isHeading) span.bold = true; // headings are already bold
    if (italic) span.italic = true;
    if (underline && !href) span.underline = true; // links are already underlined
    if (href) span.href = href;

    const sameFormat = last && ['bold', 'italic', 'underline', 'href'].every((key) => last[key] === span[key]);
    if (sameFormat) last.text += span.text;
    else result.push(span);
  }
  while (result.length) {
    const last = result[result.length - 1];
    last.text = last.text.trimEnd();
    if (last.text) break;
    result.pop();
  }
  return result;
}

/** Reads the editor (or pasted HTML) into clean blocks. Unknown formatting is dropped, its text is kept. */
export function htmlToBlocks(root) {
  const blocks = [];
  let current = null;

  const finish = () => {
    if (current) {
      const spans = tidySpans(current.spans, current.type);
      if (spans.length) blocks.push({ type: current.type, spans });
    }
    current = null;
  };

  const readInline = (node, marks, spans) => {
    if (node.nodeType === Node.TEXT_NODE) {
      spans.push({ ...marks, text: node.nodeValue.replace(/[\s\u00a0]+/g, ' ') });
    } else if (node.nodeType === Node.ELEMENT_NODE && !IGNORED_TAGS.has(node.tagName)) {
      if (node.tagName === 'BR') {
        spans.push({ ...marks, text: '\n' });
      } else if (node.tagName !== 'UL' && node.tagName !== 'OL') {
        // Lists inside a list item are read as items of their own
        const next = marksOf(node, marks);
        node.childNodes.forEach((child) => readInline(child, next, spans));
        if (BLOCK_TAGS.has(node.tagName)) spans.push({ text: ' ' });
      }
    }
  };

  const walk = (parent, marks, type) => {
    parent.childNodes.forEach((node) => {
      const tag = node.tagName;
      if (IGNORED_TAGS.has(tag)) return;
      if (tag === 'UL' || tag === 'OL') {
        finish();
        const items = [...node.querySelectorAll('li')]
          .map((li) => {
            const spans = [];
            li.childNodes.forEach((child) => readInline(child, marks, spans));
            return tidySpans(spans);
          })
          .filter((spans) => spans.length);
        if (items.length) blocks.push({ type: tag === 'UL' ? 'bullets' : 'numbers', items });
      } else if (BLOCK_TAGS.has(tag)) {
        finish();
        walk(node, marksOf(node, marks), TYPE_BY_TAG[tag] || type);
        finish();
      } else if (tag && tag !== 'BR') {
        walk(node, node.style ? marksOf(node, marks) : marks, type);
      } else {
        if (!current) current = { type, spans: [] };
        readInline(node, marks, current.spans);
      }
    });
  };

  walk(root, {}, 'paragraph');
  finish();
  return blocks;
}

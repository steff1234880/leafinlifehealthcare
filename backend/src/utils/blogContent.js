const TEXT_BLOCKS = ['paragraph', 'heading', 'subheading', 'quote'];
const LIST_BLOCKS = ['bullets', 'numbers'];
const SAFE_LINK = /^(https?:\/\/|mailto:|tel:|\/(?![/\\]))/i;

function cleanSpans(spans) {
  if (!Array.isArray(spans)) return [];
  return spans
    .filter((span) => span && typeof span.text === 'string' && span.text)
    .map((span) => {
      const clean = { text: span.text };
      if (span.bold === true) clean.bold = true;
      if (span.italic === true) clean.italic = true;
      if (span.underline === true) clean.underline = true;
      if (typeof span.href === 'string' && SAFE_LINK.test(span.href)) clean.href = span.href;
      return clean;
    });
}

const hasText = (spans) => spans.some((span) => span.text.trim());

/** Keeps only known block types, formatting and safe links from what the editor sent */
export function cleanBlogContent(blocks) {
  if (!Array.isArray(blocks)) return [];
  return blocks.flatMap((block) => {
    if (TEXT_BLOCKS.includes(block?.type)) {
      const spans = cleanSpans(block.spans);
      return hasText(spans) ? [{ type: block.type, spans }] : [];
    }
    if (LIST_BLOCKS.includes(block?.type) && Array.isArray(block.items)) {
      const items = block.items.map(cleanSpans).filter(hasText);
      return items.length ? [{ type: block.type, items }] : [];
    }
    return [];
  });
}

/** "Best Oil: 5 Tips" -> "best-oil-5-tips". Letters of every language are kept. */
export function toBlogSlug(value) {
  return String(value || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .slice(0, 150)
    .replace(/^-+|-+$/g, '');
}

/** Image type from the file's own bytes, or null when it is not a JPG, PNG or WEBP */
export function detectImageType(buffer) {
  if (buffer.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

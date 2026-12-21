// The site's standard title and description, as in index.html
const DEFAULT_TITLE = 'Leaf In Life Healthcare';
const DEFAULT_DESCRIPTION =
  'Leaf In Life is one of the trusted Ayurvedic Medicine Manufacturers in Kerala, offering authentic herbal healthcare products for natural wellness.';

/** Sets the browser title and search description. Call without values to restore the standard ones. */
export function setPageMeta({ title = DEFAULT_TITLE, description = DEFAULT_DESCRIPTION } = {}) {
  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', description);
}

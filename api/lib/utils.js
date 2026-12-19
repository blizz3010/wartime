// Shared utilities for WARTIME API endpoints
// Eliminates duplication of parsing, validation, and fetch logic

export const VALID_THEATERS = ['iran', 'ukraine'];

/**
 * Extract and validate the theater query parameter.
 * Returns the theater string or null if invalid.
 */
export function getTheater(req) {
  const theater = (req.query?.theater || 'iran').toLowerCase();
  return VALID_THEATERS.includes(theater) ? theater : null;
}

/**
 * Strip HTML tags and decode XML/HTML entities.
 * Feeds such as FOX and NPR emit `&apos;`, and some descriptions are
 * double-encoded (`&amp;quot;`, `&amp;apos;`). Ampersands are collapsed
 * first so those forms resolve to the character readers should see.
 */
function decodeXmlChar(raw, codePoint) {
  if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10FFFF) return raw;
  // Drop nulls, surrogates, and non-whitespace controls rather than emitting them.
  if (
    codePoint === 0 ||
    codePoint === 0x7F ||
    codePoint === 0xFFFE ||
    codePoint === 0xFFFF ||
    (codePoint >= 0xD800 && codePoint <= 0xDFFF) ||
    (codePoint < 0x20 && codePoint !== 0x9 && codePoint !== 0xA && codePoint !== 0xD)
  ) {
    return '';
  }
  return String.fromCodePoint(codePoint);
}

export function stripHtml(html) {
  let text = (html || '').replace(/<[^>]*>?/g, '');
  let prev;
  for (let i = 0; i < 3 && text !== prev; i++) {
    prev = text;
    text = text.replace(/&amp;/gi, '&');
  }
  return text
    .replace(/&#x([0-9a-f]+);/gi, (raw, hex) => decodeXmlChar(raw, parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (raw, dec) => decodeXmlChar(raw, parseInt(dec, 10)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'");
}

/**
 * Extract the inner text of the first matching RSS tag.
 * Tag names are matched case-insensitively so feeds that emit
 * `<Title>` or `<PUBDATE>` still parse.
 */
function extractRssTag(block, tagName) {
  const match = block.match(new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i'));
  return match ? match[1] : '';
}

/**
 * Trim a tag value and unwrap a surrounding `<![CDATA[...]]>` block.
 * Feeds often pretty-print CDATA on its own line; stripping tags first
 * would otherwise treat the CDATA markers as HTML and drop the text.
 */
function unwrapRssValue(value) {
  const trimmed = (value || '').trim();
  const cdata = trimmed.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return (cdata ? cdata[1] : trimmed).trim();
}

/**
 * Parse RSS/XML into an array of item objects.
 * @param {string} xml - Raw XML string
 * @param {object} opts
 * @param {string|null} opts.sourceName - Source label to attach to each item
 * @param {number} opts.descLimit - Max characters for description (default 500)
 */
export function parseRSS(xml, { sourceName = null, descLimit = 500 } = {}) {
  const items = [];
  const itemRegex = /<item[\s>]([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = stripHtml(unwrapRssValue(extractRssTag(block, 'title')));
    const link = stripHtml(unwrapRssValue(extractRssTag(block, 'link')));
    const desc = stripHtml(unwrapRssValue(extractRssTag(block, 'description')));
    const pubDate = unwrapRssValue(extractRssTag(block, 'pubDate'));
    if (title.trim()) {
      const item = {
        title,
        link,
        description: desc.slice(0, descLimit),
        pubDate,
      };
      if (sourceName) item.sourceName = sourceName;
      items.push(item);
    }
  }
  return items;
}

/**
 * Fetch with an automatic timeout via AbortSignal.
 */
export function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}

/**
 * Fetch Reddit URLs in two batches with adaptive 429 backoff.
 * @param {Array<{url: string, ...}>} items - Reddit fetch descriptors
 * @param {number} batchSize - Items in first batch (rest go in batch 2)
 * @param {number} timeoutMs - Per-request timeout
 * @returns {Promise<Array<{data: object|null, rateLimited: boolean, ...}>>}
 */
export async function fetchRedditBatched(items, batchSize = 5, timeoutMs = 10000) {
  const doFetch = (item) =>
    fetchWithTimeout(item.url, {
      headers: { 'User-Agent': 'wartime-dashboard/1.0', 'Accept': 'application/json' },
    }, timeoutMs)
      .then(r => {
        if (r.status === 429) return { rateLimited: true };
        return r.ok ? r.json() : null;
      })
      .catch(err => {
        console.error('reddit fetch:', err.message);
        return null;
      })
      .then(data => {
        if (data && data.rateLimited) return { ...item, data: null, rateLimited: true };
        return { ...item, data };
      });

  const batch1 = items.slice(0, batchSize);
  const batch2 = items.slice(batchSize);

  const results1 = await Promise.allSettled(batch1.map(doFetch));
  const had429 = results1.some(r => r.status === 'fulfilled' && r.value?.rateLimited);
  await new Promise(r => setTimeout(r, had429 ? 2000 : 500));
  const results2 = await Promise.allSettled(batch2.map(doFetch));

  return [...results1, ...results2];
}

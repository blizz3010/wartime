import test from 'node:test';
import assert from 'node:assert/strict';

import { parseRSS, stripHtml } from '../api/lib/utils.js';

test('RSS titles decode apostrophes and double-encoded quotes', () => {
  const xml = `
    <rss><channel>
      <item>
        <title>Iran accuses Zelenskyy of &apos;false flag&apos; Kuwait drone strike op to get Trump&apos;s attention</title>
        <link>https://www.example.com/story?at_medium=RSS&amp;at_campaign=rss</link>
        <description>A former Iran nuclear adviser claimed the Kuwait drone attack was a Ukrainian &amp;quot;false flag&amp;quot; staged to get President Donald Trump&amp;apos;s attention.</description>
        <pubDate>Thu, 27 Nov 2026 12:00:00 GMT</pubDate>
      </item>
      <item>
        <title><![CDATA[Voters weigh the country&#039;s &#x2018;nuclear-free&#x2019; policy &#8211; and Iran]]></title>
        <link><![CDATA[https://www.example.com/nuclear]]></link>
        <description><![CDATA[<p>Tehran&#039;s program remains the backdrop.</p>]]></description>
        <pubDate>Fri, 27 Nov 2026 23:09:04 GMT</pubDate>
      </item>
    </channel></rss>`;

  const items = parseRSS(xml, { sourceName: 'FOX' });
  assert.equal(items.length, 2);

  assert.equal(
    items[0].title,
    "Iran accuses Zelenskyy of 'false flag' Kuwait drone strike op to get Trump's attention",
  );
  assert.equal(
    items[0].description,
    'A former Iran nuclear adviser claimed the Kuwait drone attack was a Ukrainian "false flag" staged to get President Donald Trump\'s attention.',
  );
  assert.equal(items[0].link, 'https://www.example.com/story?at_medium=RSS&at_campaign=rss');
  assert.equal(items[0].sourceName, 'FOX');

  assert.equal(
    items[1].title,
    'Voters weigh the country\'s \u2018nuclear-free\u2019 policy \u2013 and Iran',
  );
  assert.equal(items[1].description, 'Tehran\'s program remains the backdrop.');
  assert.equal(items[1].link, 'https://www.example.com/nuclear');
});

test('RSS parser unwraps whitespace-padded CDATA in title, link, and description', () => {
  const xml = `
    <rss><channel>
      <item>
        <title>
          <![CDATA[Breaking headline]]>
        </title>
        <link>
          <![CDATA[https://www.example.com/breaking]]>
        </link>
        <description>
          <![CDATA[<p>Whitespace around CDATA</p>]]>
        </description>
        <pubDate>Sat, 19 Dec 2026 00:00:00 GMT</pubDate>
      </item>
    </channel></rss>`;

  const items = parseRSS(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Breaking headline');
  assert.equal(items[0].link, 'https://www.example.com/breaking');
  assert.equal(items[0].description, 'Whitespace around CDATA');
  assert.equal(items[0].pubDate, 'Sat, 19 Dec 2026 00:00:00 GMT');
});

test('RSS parser matches title, link, description, and pubDate case-insensitively', () => {
  const xml = `
    <rss><channel>
      <item>
        <Title>Uppercase tags</Title>
        <Link>https://www.example.com/case</Link>
        <Description>Case insensitive inner tags</Description>
        <PubDate>Sat, 19 Dec 2026 01:00:00 GMT</PubDate>
      </item>
    </channel></rss>`;

  const items = parseRSS(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Uppercase tags');
  assert.equal(items[0].link, 'https://www.example.com/case');
  assert.equal(items[0].description, 'Case insensitive inner tags');
  assert.equal(items[0].pubDate, 'Sat, 19 Dec 2026 01:00:00 GMT');
});

test('RSS parser skips items whose title is empty after HTML stripping', () => {
  const xml = `
    <rss><channel>
      <item>
        <title><![CDATA[<b></b>]]></title>
        <link>https://www.example.com/empty-cdata</link>
        <description>CDATA title that strips to empty</description>
      </item>
      <item>
        <title><b></b></title>
        <link>https://www.example.com/empty-html</link>
        <description>HTML title that strips to empty</description>
      </item>
      <item>
        <title>Kept headline</title>
        <link>https://www.example.com/kept</link>
        <description>Still emitted</description>
      </item>
    </channel></rss>`;

  const items = parseRSS(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Kept headline');
  assert.equal(items[0].link, 'https://www.example.com/kept');
});

test('stripHtml keeps existing entity decoding and drops unsafe code points', () => {
  assert.equal(stripHtml('AT&amp;T said &quot;go&quot; &lt;now&gt;'), 'AT&T said "go" <now>');
  assert.equal(stripHtml('it&#039;s &#39;fine&#39;'), "it's 'fine'");
  assert.equal(stripHtml('a&nbsp;b'), 'a b');
  assert.equal(stripHtml('bad&#0;byte'), 'badbyte');
  assert.equal(stripHtml('no&#999999999;change'), 'no&#999999999;change');
  assert.equal(stripHtml('Rock &amp;amp; Roll'), 'Rock & Roll');
});

import { isPromotedTweetArticle } from '../src/platform/x/promoted-tweet';

function renderArticle(headerExtra = '', body = '', displayName = 'Nordace'): HTMLElement {
  document.body.innerHTML = `
    <article id="tweet">
      <div class="header">
        <div data-testid="User-Name"><a href="/NordaceOfficial"><span>${displayName}</span></a></div>
        <div class="header-actions">${headerExtra}<button data-testid="caret" aria-label="更多"></button></div>
      </div>
      ${body}
    </article>
  `;
  return document.querySelector<HTMLElement>('#tweet')!;
}

function renderArticleWithLeadingBanner(banner: string): HTMLElement {
  document.body.innerHTML = `
    <article id="tweet"><div><div>
      ${banner}
      <div class="tweet-body">
        <div class="header">
          <div data-testid="User-Name"><a href="/NordaceOfficial"><span>Nordace</span></a></div>
          <div><button data-testid="caret" aria-label="更多"></button></div>
        </div>
        <div data-testid="tweetText">背包介绍</div>
      </div>
    </div></div></article>
  `;
  return document.querySelector<HTMLElement>('#tweet')!;
}

describe('promoted tweet detection', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each(['广告', '廣告', '已推广', '已推廣', 'Ad', 'Promoted', ' ad '])(
    'recognizes an independent %s label beside the more button',
    (label) => {
      const article = renderArticle(`<div><span>${label}</span></div>`, '<div data-testid="tweetText">背包介绍</div>');

      expect(isPromotedTweetArticle(article)).toBe(true);
    },
  );

  it.each(['已推广', '已推廣', 'Promoted'])(
    'recognizes a standalone %s banner immediately before the tweet body',
    (label) => {
      const article = renderArticleWithLeadingBanner(`
        <div><div><div><div><div></div><div><div dir="ltr"><span>${label}</span></div></div></div></div></div>
      `);

      expect(isPromotedTweetArticle(article)).toBe(true);
    },
  );

  it.each([
    '<div data-testid="tweetText"><span>已推广</span></div>',
    '<div><div data-testid="tweetText"><span>已推广</span></div></div>',
    '<div data-testid="quoteTweet"><span>已推广</span></div>',
    '<div><div role="link"><span>已推广</span></div></div>',
    '<article><span>已推广</span></article>',
    '<div><div data-testid="card.wrapper"><span>已推广</span></div></div>',
    '<div><div role="menu"><span>已推广</span></div></div>',
    '<div><a href="/sponsor"><span>已推广</span></a></div>',
    '<div><span aria-hidden="true">已推广</span></div>',
    '<div hidden><span>已推广</span></div>',
    '<div><span>这条内容已推广</span></div>',
  ])('ignores content placed before the header: %s', (banner) => {
    expect(isPromotedTweetArticle(renderArticleWithLeadingBanner(banner))).toBe(false);
  });

  it('requires the promoted banner to be immediately adjacent to the body', () => {
    const article = renderArticleWithLeadingBanner('<div><span>已推广</span></div><div>其他内容</div>');

    expect(isPromotedTweetArticle(article)).toBe(false);
  });

  it('does not use a following label as a leading promoted banner', () => {
    const article = renderArticleWithLeadingBanner('');
    const body = article.querySelector<HTMLElement>('.tweet-body')!;
    body.insertAdjacentHTML('afterend', '<div><span>已推广</span></div>');

    expect(isPromotedTweetArticle(article)).toBe(false);
  });

  it('recognizes an explicit promoted indicator without a text header fallback', () => {
    document.body.innerHTML = '<article><div data-testid="promotedIndicator">未知语言标签</div></article>';

    expect(isPromotedTweetArticle(document.querySelector('article')!)).toBe(true);
  });

  it('keeps recognizing an article hidden by the visibility controller', () => {
    const article = renderArticle('<span>广告</span>');
    article.style.setProperty('display', 'none', 'important');

    expect(isPromotedTweetArticle(article)).toBe(true);
  });

  it.each(['广告', 'Ad', 'Promoted'])('does not classify a display name %s as an ad', (name) => {
    expect(isPromotedTweetArticle(renderArticle('', '', name))).toBe(false);
  });

  it.each([
    '<div data-testid="tweetText">广告</div>',
    '<div data-testid="tweetText"><span>Ad</span></div>',
    '<div data-testid="tweetText">这篇广告介绍很有意思</div>',
    '<div data-testid="card.wrapper"><span>广告</span></div>',
    '<div data-testid="quoteTweet"><span>广告</span></div>',
    '<div role="link"><span>广告</span></div>',
    '<a role="link" href="/quoted/status/1"><span data-testid="promotedIndicator">广告</span></a>',
    '<div role="menu"><div role="menuitem"><span>广告</span></div></div>',
    '<div data-testid="tweetText"><span data-testid="promotedIndicator">广告</span></div>',
  ])('ignores ad wording inside content: %s', (body) => {
    expect(isPromotedTweetArticle(renderArticle('', body))).toBe(false);
  });

  it.each([
    '<div role="menu"><span>广告</span></div>',
    '<div role="menuitem"><span data-testid="promotedIndicator">广告</span></div>',
    '<div hidden><span>广告</span></div>',
    '<span aria-hidden="true">广告</span>',
    '<span>关于广告</span>',
    '<span>Ad choices</span>',
  ])('ignores non-label or hidden header text: %s', (headerExtra) => {
    expect(isPromotedTweetArticle(renderArticle(headerExtra))).toBe(false);
  });

  it('ignores promoted markers and headers inside quoted content', () => {
    const quote = `
      <div role="link">
        <div data-testid="User-Name"><span>引用作者</span></div>
        <span data-testid="promotedIndicator">广告</span>
        <button data-testid="caret"></button>
      </div>
    `;

    expect(isPromotedTweetArticle(renderArticle('', quote))).toBe(false);
  });

  it('does not propagate a nested article ad label to its parent', () => {
    const nestedArticle = `
      <article id="nested">
        <div>
          <div data-testid="User-Name"><span>广告作者</span></div>
          <span data-testid="promotedIndicator">广告</span>
          <button data-testid="caret"></button>
        </div>
      </article>
    `;
    const article = renderArticle('', nestedArticle);

    expect(isPromotedTweetArticle(article)).toBe(false);
    expect(isPromotedTweetArticle(document.querySelector<HTMLElement>('#nested')!)).toBe(true);
  });

  it('does not search the whole article when the header boundary is ambiguous', () => {
    document.body.innerHTML = `
      <article><div>
        <div data-testid="User-Name"><span>普通作者</span></div>
        <div data-testid="tweetText"><span>广告</span></div>
        <button data-testid="caret"></button>
      </div></article>
    `;

    expect(isPromotedTweetArticle(document.querySelector('article')!)).toBe(false);
  });

  it('requires an identity and a more button for the text fallback', () => {
    document.body.innerHTML = '<article><div><span>广告</span><button data-testid="caret"></button></div></article>';
    expect(isPromotedTweetArticle(document.querySelector('article')!)).toBe(false);

    document.body.innerHTML = '<article><div data-testid="User-Name">普通作者</div><span>广告</span></article>';
    expect(isPromotedTweetArticle(document.querySelector('article')!)).toBe(false);
  });

  it('rejects a container that is not an article', () => {
    const article = renderArticle('<span>广告</span>');

    expect(isPromotedTweetArticle(article.parentElement!)).toBe(false);
  });
});

describe('semantic timeline promotion cards', () => {
  const destination = 'https://attio.com/product?twclid=sample';
  const footer = `<a target="_blank" href="${destination}">
    <div class="text-subtext2 line-clamp-1">来自 attio.com 的广告</div></a>`;
  const photo = `<a target="_blank" href="${destination}"><div style="aspect-ratio: 1 / 1">
    <img alt="卡片图像"></div></a>`;
  const slides = '<div><a target="_blank" data-card-slide="true" href="https://attio.com/other"><img></a></div>';
  const collection = `<div role="group">${photo}${slides}${footer}</div>`;
  const mangaUrl = 'https://tonghrenmanga.com/manga?twclid=sample';
  const cardSlide = `<div class="snap-center"><a target="_blank" href="${mangaUrl}"><div style="aspect-ratio: 1 / 1">
    <img src="https://pbs.twimg.com/media/page" alt="卡片图像"></div></a></div>`;
  const carouselFooter = `<a target="_blank" href="${mangaUrl}"><div class="line-clamp-1">来自 tonghrenmanga.com 的广告</div></a>`;
  const carouselSlides = `<div class="group/slides"><div class="snap-x">${cardSlide}${cardSlide}</div>
    <button>下一步</button></div>`;
  const carousel = `<div>${carouselSlides}${carouselFooter}</div>`;
  const wrappedCarousel = `<div><div data-press-control>${carouselSlides}</div>${carouselFooter}</div>`;
  const player = '<div style="aspect-ratio: 16 / 9"><div data-press-control><img alt="视频缩略图"></div></div>';
  const cta = `<a target="_blank" href="${destination}"><div><div>Ad from attio.com</div>
    <span data-slot="xds-button">Learn more</span></div></a>`;
  const videoAction = '<a target="_blank" href="https://example.com/product"><span data-slot="xds-button">了解更多</span></a>';

  function render(attachment: string, timestamp = '') {
    document.body.innerHTML = `<article><div><div><div data-anchor-to-hovered-child>
      <a href="/attio">@attio</a></div>${timestamp}</div>
      <div><button data-slot="xds-menu-trigger">更多</button></div></div>
      <div>${attachment}</div></article>`;
    return document.querySelector('article')!;
  }

  it.each([photo + footer, player + footer, player + cta, player.replace('<div data-press-control><img alt="视频缩略图"></div>', '<video></video>') + cta])(
    'detects the native image or video card independently of playback and footer language', card => {
      expect(isPromotedTweetArticle(render(card))).toBe(true);
    },
  );

  it.each([
    player + videoAction,
    player + videoAction.replace('了解更多', 'Shop now'),
    '<div style="aspect-ratio: 1"><video></video></div>' + videoAction,
    '<div style="aspect-ratio: 1"><img srcset="https://pbs.twimg.com/ext_tw_video_thumb/1/img/cover 2x"></div>' + videoAction,
    ...['了解更多', '瞭解更多', 'Learn more'].map(label =>
      `${player}<a target="_blank" href="https://example.com/product"><div>${label}</div><svg></svg></a>`),
  ])('recognizes a native video promotion without a disclosure or click ID', card => {
    expect(isPromotedTweetArticle(render(card))).toBe(true);
  });

  it.each([
    player,
    videoAction,
    player + '<a target="_blank" href="https://example.com/product">普通视频来源</a>',
    player + videoAction.replace('https://example.com/product', '/attio/status/101'),
    player + videoAction.replace('https://example.com/product', 'https://x.com/attio/status/101'),
    player + videoAction.replace('https://example.com/product', 'mailto:test@example.com'),
    player + videoAction.replace('<span', '<span aria-hidden="true"'),
    player.replace('<div style', '<div hidden style') + videoAction,
    player + '<div>其他内容</div>' + videoAction,
    photo.replace('?twclid=sample', '') + videoAction,
    `<div data-testid="tweetText">${player}${videoAction}</div>`,
    `<div data-slot="embedded-tweet-frame">${player}${videoAction}</div>`,
    `<article>${player}${videoAction}</article>`,
    `<div hidden>${player}${videoAction}</div>`,
  ])('ignores incomplete, unrelated or embedded video promotions', card => {
    expect(isPromotedTweetArticle(render(card))).toBe(false);
  });

  it.each([
    '<span><a href="/attio/status/101">1小时</a></span>',
    '<a href="/attio/status/101">1小时</a>',
    '<time>1小时</time>',
  ])('keeps a timestamped video with the same action visible', time => {
    expect(isPromotedTweetArticle(render(player + videoAction, time))).toBe(false);
  });

  it('recognizes a tracked collection ad with product slides between the cover and footer', () => {
    expect(isPromotedTweetArticle(render(collection))).toBe(true);
  });

  it('recognizes a tracked image carousel with a source footer and no separate cover', () => {
    expect(isPromotedTweetArticle(render(carousel))).toBe(true);
  });

  it('recognizes a tracked image carousel inside a dedicated press control before the footer', () => {
    expect(isPromotedTweetArticle(render(wrappedCarousel))).toBe(true);
  });

  it.each([
    wrappedCarousel.replace('data-press-control', ''),
    wrappedCarousel.replace('data-press-control', 'data-press-control hidden'),
    wrappedCarousel.replace('data-press-control', 'data-press-control data-slot="embedded-tweet-frame"'),
    wrappedCarousel.replace(carouselSlides, `<div>${carouselSlides}</div>`),
    wrappedCarousel.replace(carouselSlides, carouselSlides + '<div>其他内容</div>'),
    wrappedCarousel.replaceAll('?twclid=sample', ''),
    wrappedCarousel.replace(cardSlide, cardSlide.replace('/manga?', '/other?')),
  ])('ignores ambiguous, hidden or unrelated wrapped carousels', card => {
    expect(isPromotedTweetArticle(render(card))).toBe(false);
  });

  it.each([
    `<div role="group">${photo}${slides}${footer.replace('/product?', '/other?')}</div>`,
    `<div role="group">${photo}<div>Unrelated content</div>${footer}</div>`,
    `<div>${photo}${slides}${footer}</div>`,
    collection.replaceAll('?twclid=sample', ''),
    `<div data-slot="embedded-tweet-frame">${collection}</div>`,
    carousel.replace(cardSlide, ''),
    carousel.replace(cardSlide, cardSlide.replace('/manga?', '/other?')),
    carousel.replaceAll('?twclid=sample', ''),
    carousel.replace(carouselFooter, carouselFooter.replace('/manga?', '/other?')),
    carousel.replaceAll('?twclid=sample', '').replace('来自 tonghrenmanga.com 的广告', '自 tonghrenmanga.com'),
    carousel.replaceAll(cardSlide, '<div class="snap-center"><a href="/author/status/123/photo/1"><img></a></div>'),
    `<div data-testid="tweetText">${carousel}</div>`,
    `<div data-slot="embedded-tweet-frame">${carousel}</div>`,
  ])('keeps unrelated or embedded collection links visible', card => {
    expect(isPromotedTweetArticle(render(card))).toBe(false);
  });

  it.each([
    footer,
    photo + footer.replace('?twclid=sample', '?source=twclid=sample'),
    photo + footer.replace('?twclid=sample', '#twclid=sample'),
    `<div data-testid="tweetText">${photo}${footer}</div>`,
    `<div data-slot="embedded-tweet-frame" role="link"><article>${photo}${footer}</article></div>`,
  ])('ignores shared links, ordinary source captions, and quoted promotions', card => {
    expect(isPromotedTweetArticle(render(card))).toBe(false);
  });

  it.each([photo + footer, collection, carousel, wrappedCarousel])('does not classify a timestamped post sharing a tracked card as promoted', card => {
    const time = '<span><a href="/attio/status/101">1小时</a></span>';
    expect(isPromotedTweetArticle(render(card, time))).toBe(false);
  });
});

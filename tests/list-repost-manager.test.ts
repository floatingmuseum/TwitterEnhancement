import { readFileSync } from 'node:fs';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  HiddenRepostDisplayMode,
  ListRepostPreferenceListener,
  ListRepostPreferenceRepository,
  ListRepostPreferences,
} from '../src/features/list-reposts/list-repost-preference';
import {
  createXRepostTimelineManager,
  findXRepostTimelineTarget,
  getXListId,
  isPlainRepostArticle,
} from '../src/platform/x/list-repost-manager';
import { mountXRepostTimelineUi } from '../src/platform/x/mount-list-repost-ui';
import { findRepostAttribution } from '../src/platform/x/repost-attribution';
import { LocalListRepostPreferenceRepository } from '../src/shared/storage/list-repost-preference-repository';
import { FakeExtensionLocalStorage } from './fakes/fake-storage';

it('binds legacy attribution only to the X profile in the social context', () => {
  const article = document.createElement('article');
  article.innerHTML = '<a role="link" href="/Alice"><span data-testid="socialContext">Bob Reposted</span></a><a href="/Bob">Bob</a>';
  expect(findRepostAttribution(article)).toMatchObject({ handle: 'alice', source: 'Bob @alice' });
  article.innerHTML = '<div data-testid="socialContext"><a href="https://twitter.com/Alice">Bob</a> 已转帖</div>';
  expect(findRepostAttribution(article)).toMatchObject({ handle: 'alice', source: 'Bob @alice' });
  for (const href of ['https://example.test/Alice', '/home', '/Bob/status/123']) {
    article.querySelector('a')!.href = href;
    expect(findRepostAttribution(article)?.handle).toBeNull();
  }
  article.innerHTML = '<div data-testid="socialContext">@Alice Reposted</div><a href="/Bob">Bob</a>';
  expect(findRepostAttribution(article)).toMatchObject({ handle: null, source: '@Alice' });
  article.innerHTML = '<div data-testid="quoteTweet"><a href="/Alice"><span data-testid="socialContext">Alice Reposted</span></a></div>';
  expect(findRepostAttribution(article)).toBeNull();
});

it.each([
  ['Reposted', '@alice'],
  ['@Alice Reposted', '@Alice'],
  ['Daily News @Alice 已转帖', 'Daily News @Alice'],
])('uses the available attribution without repeating a username: %s', (text, source) => {
  const article = document.createElement('article');
  article.innerHTML = '<a href="/Alice" data-testid="socialContext"></a>';
  article.firstElementChild!.textContent = text;
  expect(findRepostAttribution(article)).toMatchObject({ handle: 'alice', source });
});

class FakeListRepostPreferenceRepository
  implements ListRepostPreferenceRepository
{
  readonly listeners = new Set<ListRepostPreferenceListener>();

  constructor(
    public showReposts = false,
    public hiddenRepostDisplayMode: HiddenRepostDisplayMode = 'hidden',
    public hideAds = true,
  ) {}

  async getPreferences(): Promise<ListRepostPreferences> {
    return {
      showReposts: this.showReposts,
      allowedReposters: new Set<string>(),
      hiddenRepostDisplayMode: this.hiddenRepostDisplayMode,
      hideAds: this.hideAds,
    };
  }

  async setShowReposts(showReposts: boolean): Promise<void> {
    this.showReposts = showReposts;
    for (const listener of this.listeners) {
      listener({ showReposts });
    }
  }

  setReposterAllowed = vi.fn(async (_handle: string, _allowed: boolean) => {});

  async setHideAds(hideAds: boolean): Promise<void> {
    this.hideAds = hideAds;
    for (const listener of this.listeners) {
      listener({ hideAds });
    }
  }

  async setHiddenRepostDisplayMode(
    hiddenRepostDisplayMode: HiddenRepostDisplayMode,
  ): Promise<void> {
    this.hiddenRepostDisplayMode = hiddenRepostDisplayMode;
    for (const listener of this.listeners) {
      listener({ hiddenRepostDisplayMode });
    }
  }

  subscribe(listener: ListRepostPreferenceListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

function renderListPage() {
  document.body.innerHTML = `
    <main role="main">
      <div data-testid="primaryColumn">
        <section role="region">
          <div class="timeline">
            <div data-testid="cellInnerDiv" class="list-header-cell">
              <div>
                <div class="list-profile">
                  <div>crypto</div>
                  <div><a href="/floatingmuseum">@floatingmuseum</a></div>
                  <div class="stats">
                    <div><a href="/i/lists/1440581055191269380/members">41 成员</a></div>
                    <div><a href="/i/lists/1440581055191269380/followers">0 关注者</a></div>
                  </div>
                  <a href="/i/lists/1440581055191269380/info">编辑列表</a>
                </div>
              </div>
            </div>
            <div data-testid="cellInnerDiv" class="post-cell">
              <article id="plain-repost" style="display: grid">
                <div data-testid="socialContext">alice 已转帖</div>
                <a href="/source/status/123"><time>1小时</time></a>
                <div data-testid="tweetText">被转贴的原文</div>
              </article>
            </div>
            <div data-testid="cellInnerDiv">
              <article id="original"><div data-testid="tweetText">原创内容</div></article>
            </div>
            <div data-testid="cellInnerDiv">
              <article id="quote">
                <div data-testid="tweetText">引用者附言</div>
                <div role="link"><div data-testid="tweetText">被引用内容</div></div>
              </article>
            </div>
          </div>
        </section>
      </div>
    </main>
  `;
}

function renderHomePage() {
  document.body.innerHTML = `
    <main role="main">
      <div data-testid="primaryColumn">
        <nav role="tablist"><button role="tab">为你推荐</button></nav>
        <section role="region">
          <div class="timeline">
            <div data-testid="cellInnerDiv" class="composer">有什么新鲜事？</div>
            <div data-testid="cellInnerDiv" class="post-cell">
              <article id="home-repost">
                <div data-testid="socialContext">alice 已转帖</div>
                <a href="/source/status/321"><time>1小时</time></a>
              </article>
            </div>
          </div>
        </section>
      </div>
    </main>
  `;
}

function renderProfilePage() {
  document.body.innerHTML = `
    <main role="main">
      <div data-testid="primaryColumn">
        <div data-testid="cellInnerDiv" class="profile-header">
          <div data-testid="UserName"><span>Alice</span><span>@alice</span></div>
        </div>
        <div class="profile-tabs">
          <nav role="navigation" aria-label="个人资料时间线">
            <div role="tablist"><button role="tab">帖子</button></div>
          </nav>
        </div>
        <section role="region">
          <div class="timeline">
            <div data-testid="cellInnerDiv" class="post-cell">
              <article id="profile-repost">
                <div data-testid="socialContext">bob Reposted</div>
                <a href="/source/status/456"><time>2小时</time></a>
              </article>
            </div>
            <div data-testid="cellInnerDiv">
              <article id="pinned-post">
                <div data-testid="socialContext">Pinned</div>
                <div data-testid="tweetText">置顶原创内容</div>
              </article>
            </div>
          </div>
        </section>
      </div>
    </main>
  `;
}

function appendPromotedTweet(id = 'promoted-tweet', tweetId = '987'): HTMLElement {
  const timeline = document.querySelector('.timeline');
  if (!timeline) {
    throw new Error('Expected a rendered timeline');
  }

  const cell = document.createElement('div');
  cell.dataset.testid = 'cellInnerDiv';
  const article = document.createElement('article');
  article.id = id;
  article.style.setProperty('display', 'flex', 'important');
  article.innerHTML = `
    <div class="tweet-header">
      <div data-testid="User-Name">
        <a href="/advertiser"><span>Advertiser</span><span>@advertiser</span></a>
      </div>
      <div><span class="ad-label">广告</span><button data-testid="caret">更多</button></div>
    </div>
    <a href="/advertiser/status/${tweetId}"><time>1小时</time></a>
    <div data-testid="tweetText">新品介绍</div>
  `;
  cell.append(article);
  timeline.append(cell);
  return article;
}

describe('X repost timeline manager', () => {
  const listUrl = new URL('https://x.com/i/lists/1440581055191269380');

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    { render: renderListPage, url: listUrl },
    { render: renderProfilePage, url: new URL('https://x.com/alice') },
  ])('applies the same saved handle on $url and keeps promoted posts filtered', async ({ render, url }) => {
    render();
    const marker = document.querySelector<HTMLElement>('[data-testid="socialContext"]')!;
    const attribution = '<a role="link" href="/News"><span data-testid="socialContext">Daily News Reposted</span></a>';
    const repost = marker.closest('article')!;
    marker.outerHTML = attribution;
    const promoted = appendPromotedTweet();
    promoted.insertAdjacentHTML('afterbegin', attribution);
    const repo = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
    await repo.setReposterAllowed('news', true);
    const manager = createXRepostTimelineManager(() => null, repo);
    manager.sync(document, url);
    await vi.waitFor(() => expect(repost.querySelector('[data-te-reposter-switch]')).toBeTruthy());
    const sourceLink = repost.querySelector('a[href="/News"]')!;
    expect(sourceLink.previousElementSibling).toHaveAttribute('data-te-reposter-placement', 'before-source');
    expect(repost.style.display).not.toBe('none');
    expect(promoted.style.display).toBe('none');
    expect(promoted.querySelector('[data-te-reposter-switch]')).toBeNull();
    await repo.setReposterAllowed('news', false);
    expect(repost.style.display).toBe('none');
    manager.destroy();
  });

  it('recognizes list timelines without matching their subpages', () => {
    expect(getXListId(listUrl)).toBe('1440581055191269380');
    expect(getXListId(new URL('https://x.com/alice/lists/42'))).toBe('42');
    expect(getXListId(new URL('https://x.com/i/user/7/list/42'))).toBe('42');
    expect(getXListId(new URL('https://x.com/i/lists/42/members'))).toBeNull();
    expect(getXListId(new URL('https://x.com/home?list=42'))).toBeNull();
  });

  it('places the list control immediately before the first post', () => {
    renderListPage();

    const target = findXRepostTimelineTarget(document, listUrl);

    expect(target?.controlAnchor).toHaveClass('list-profile');
    expect(target?.controlPlacement).toBe('append');
    expect(target?.timeline).toHaveClass('timeline');
    expect(target?.surface).toBe('list');
  });

  it('filters reposts and ads in a semantic list timeline', async () => {
    const user = userEvent.setup();
    document.body.innerHTML = `
      <main><section aria-labelledby="list-title"><h2 id="list-title">列表</h2>
        <div id="urt:list:42"><ul>
          <li data-index="0"><div role="link" data-href="/alice/status/101" style="display:grid">
            <article><div><span><svg data-icon="icon-repost-fill"></svg></span>
            <div><a href="/bob">Bob 已转帖</a></div></div><article>原文</article></article>
          </div></li>
          <li data-index="1"><div role="link" data-href="/ad/status/102">
            <article><span data-testid="promotedIndicator">广告</span></article>
          </div></li>
          <li data-index="2"><div role="link" data-href="/carol/status/103"><article>原创</article></div></li>
        </ul></div></section></main>`;
    const repository = new FakeListRepostPreferenceRepository();
    const manager = createXRepostTimelineManager(
      target => mountXRepostTimelineUi(target, repository), repository,
    );
    const url = new URL('https://x.com/i/lists/42');
    const repost = document.querySelector<HTMLElement>('[data-href="/alice/status/101"]')!;
    const ad = document.querySelector<HTMLElement>('[data-href="/ad/status/102"]')!;
    const original = document.querySelector<HTMLElement>('[data-href="/carol/status/103"]')!;
    const rowStyles = document.createElement('style');
    rowStyles.textContent = readFileSync('public/hidden-timeline-rows.css', 'utf8');
    document.head.append(rowStyles);
    try {
      await act(async () => manager.sync(document, url));
      expect(repost.style.display).toBe('none');
      expect(ad.style.display).toBe('none');
      expect(original.style.display).toBe('');
      expect(getComputedStyle(repost.closest('li')!).minHeight).toBe('1px');
      const host = document.getElementById('urt:list:42')!.previousElementSibling!;
      const toggle = host.shadowRoot!.querySelector<HTMLButtonElement>('[role="switch"]')!;
      expect(toggle).toHaveAccessibleName('显示转贴');
      expect(toggle).toBeEnabled();

      await user.click(toggle);
      expect(repost.style.display).toBe('grid');
      expect(ad.style.display).toBe('none');
      act(() => manager.sync(document, new URL('https://x.com/i/lists/42/members')));
      expect(ad.style.display).toBe('');
      expect(host.isConnected).toBe(false);
    } finally {
      act(() => manager.destroy());
      rowStyles.remove();
    }
  });

  it('targets the visible list and skips virtual rows in overlays and sidebars', () => {
    const list = '<ul><li data-index="3"><div><article>Post</article></div></li></ul>';
    document.body.innerHTML = `<main>
      <section aria-hidden="true">${list}</section><aside>${list}</aside>
      <div role="dialog">${list}</div><section id="active">${list}</section>
    </main>`;
    const timeline = document.querySelector('#active ul');
    expect(findXRepostTimelineTarget(document, listUrl)).toMatchObject({
      surface: 'list', controlAnchor: timeline, controlPlacement: 'before', timeline,
    });
    expect(findXRepostTimelineTarget(document, new URL('https://x.com/explore'))).toBeNull();
  });

  it('filters both conversation ad formats while retaining the focused post and ordinary replies', async () => {
    const url = new URL('https://x.com/_author/status/101');
    const destination = 'https://ads.x.com/leadform/example?twclid=sample';
    const header = (name: string, label = '') => `<div><div><div data-anchor-to-hovered-child>
      <a href="/${name}">@${name}</a></div></div><div>${label}<button data-slot="xds-menu-trigger">更多</button></div></div>`;
    const frame = (id: string, body: string) => `<div role="link" data-href="/reply/status/${id}" style="display:grid!important">
      <article>${body}</article><div></div></div>`;
    const card = frame('202', header('sponsor') + `<div><a target="_blank" href="${destination}"><div style="aspect-ratio:1"></div></a>
      <a target="_blank" href="${destination}">来自 x.com 的广告</a></div>`);
    const label = frame('303', header('other', '<a href="/other">广告</a>'));
    const reply = frame('404', '<div data-testid="socialContext">Alice 已转帖</div><div data-testid="tweetText">广告</div>');
    document.body.innerHTML = `<main><section aria-labelledby="conversation"><h2 id="conversation">对话</h2>
      <div class="max-w-[var(--x-timeline-max-width,600px)]"><ul>
        <li data-index="0"><div><article id="focus"><span data-testid="promotedIndicator">广告</span>
          <a href="/_author/status/101"><time>今天</time></a></article></div></li>
        <li data-index="12"><div>${card}</div></li>
        <li data-index="22"><div>${label}${reply}</div></li>
      </ul></div></section></main>`;
    const rowStyles = document.createElement('style');
    rowStyles.textContent = readFileSync('public/hidden-timeline-rows.css', 'utf8');
    document.head.append(rowStyles);
    const repository = new FakeListRepostPreferenceRepository(false, 'divider');
    const mount = vi.fn();
    const manager = createXRepostTimelineManager(mount, repository);
    const [cardFrame, labelFrame, replyFrame] = document.querySelectorAll<HTMLElement>('[data-href]');
    try {
      manager.sync(document, url);
      expect(cardFrame).toHaveAttribute('data-te-fully-hidden');
      expect(labelFrame).toHaveAttribute('data-te-fully-hidden');
      expect(getComputedStyle(cardFrame!.closest('li')!).minHeight).toBe('1px');
      expect(getComputedStyle(replyFrame!.closest('li')!).minHeight).not.toBe('1px');
      expect(replyFrame!.style.display).toBe('grid');
      expect(document.querySelector('#focus')!.parentElement!.style.display).toBe('');
      expect(document.querySelector('[data-twitter-enhancement-repost-placeholder]')).toBeNull();
      expect(mount).not.toHaveBeenCalled();

      await repository.setHideAds(false);
      expect(cardFrame!.style.display).toBe('grid');
      expect(labelFrame!.style.getPropertyPriority('display')).toBe('important');
      await repository.setHideAds(true);
      expect(cardFrame).toHaveAttribute('data-te-fully-hidden');
      labelFrame!.querySelector('article')!.textContent = '普通回复';
      manager.sync(document, url);
      expect(labelFrame!.style.display).toBe('grid');
      manager.sync(document, new URL('https://x.com/reply/status/202'));
      expect(cardFrame!.style.display).toBe('grid');
    } finally {
      manager.destroy();
      rowStyles.remove();
    }
  });

  it('filters newly loaded legacy conversation ads and restores their styles on route exit', async () => {
    document.body.innerHTML = `<main><div data-testid="primaryColumn"><section aria-labelledby="thread">
      <h2 id="thread">Conversation</h2><div class="timeline"></div></section></div></main>`;
    const focus = appendPromotedTweet('focus', '101');
    const url = new URL('https://x.com/i/web/status/101');
    const mount = vi.fn();
    const manager = createXRepostTimelineManager(mount, new FakeListRepostPreferenceRepository());
    try {
      await Promise.resolve();
      manager.sync(document, url);
      const lateAd = appendPromotedTweet('late', '909');
      manager.sync(document, url);
      expect(focus.style.display).toBe('flex');
      expect(lateAd.style.display).toBe('none');
      expect(mount).not.toHaveBeenCalled();
      manager.sync(document, new URL('https://x.com/advertiser/status/101/photo/1'));
      expect(lateAd.style.display).toBe('flex');
      expect(lateAd.style.getPropertyPriority('display')).toBe('important');
    } finally {
      manager.destroy();
    }
  });

  it('recognizes home feeds and only the main posts tab on profile pages', () => {
    renderHomePage();
    expect(
      findXRepostTimelineTarget(document, new URL('https://x.com/home'))?.surface,
    ).toBe('home');

    renderProfilePage();
    expect(
      findXRepostTimelineTarget(document, new URL('https://x.com/alice'))?.surface,
    ).toBe('profile');
    expect(
      findXRepostTimelineTarget(document, new URL('https://x.com/alice'))
        ?.controlAnchor,
    ).toHaveAttribute('role', 'region');
    expect(
      findXRepostTimelineTarget(document, new URL('https://x.com/alice'))
        ?.controlPlacement,
    ).toBe('before');
    expect(
      findXRepostTimelineTarget(
        document,
        new URL('https://x.com/alice/with_replies'),
      ),
    ).toBeNull();
    expect(
      findXRepostTimelineTarget(document, new URL('https://x.com/bob')),
    ).toBeNull();
  });

  it('filters home and profile reposts without hiding pinned profile posts', () => {
    const repository = new FakeListRepostPreferenceRepository(false);
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );

    renderHomePage();
    manager.sync(document, new URL('https://x.com/home'));
    expect(document.querySelector<HTMLElement>('#home-repost')?.style.display).toBe(
      'none',
    );

    renderProfilePage();
    manager.sync(document, new URL('https://x.com/alice'));
    const profileRepost = document.querySelector<HTMLElement>('#profile-repost');
    const pinnedPost = document.querySelector<HTMLElement>('#pinned-post');
    expect(profileRepost?.style.display).toBe('none');
    expect(pinnedPost?.style.display).toBe('');
    expect(isPlainRepostArticle(pinnedPost as HTMLElement)).toBe(false);

    manager.destroy();
  });

  it('hides only plain reposts and restores their prior display style', async () => {
    renderListPage();
    const repository = new FakeListRepostPreferenceRepository(false);
    const destroy = vi.fn();
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy }),
      repository,
    );

    manager.sync(document, listUrl);

    const plainRepost = document.querySelector<HTMLElement>('#plain-repost');
    const original = document.querySelector<HTMLElement>('#original');
    const quote = document.querySelector<HTMLElement>('#quote');
    expect(plainRepost?.style.getPropertyValue('display')).toBe('none');
    expect(plainRepost?.style.getPropertyPriority('display')).toBe('important');
    expect(plainRepost).toHaveAttribute('data-twitter-enhancement-hidden-plain-repost');
    expect(original?.style.display).toBe('');
    expect(quote?.style.display).toBe('');

    await repository.setShowReposts(true);

    expect(plainRepost?.style.getPropertyValue('display')).toBe('grid');
    expect(plainRepost).not.toHaveAttribute(
      'data-twitter-enhancement-hidden-plain-repost',
    );

    manager.destroy();
  });

  it('filters newly loaded reposts and restores them after SPA navigation', () => {
    renderListPage();
    const repository = new FakeListRepostPreferenceRepository(false);
    const destroy = vi.fn();
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy }),
      repository,
    );
    manager.sync(document, listUrl);

    const timeline = document.querySelector<HTMLElement>('.timeline');
    timeline?.insertAdjacentHTML(
      'beforeend',
      '<div data-testid="cellInnerDiv"><article id="lazy-repost"><div data-testid="socialContext">bob Reposted</div></article></div>',
    );
    manager.sync(document, listUrl);

    const lazyRepost = document.querySelector<HTMLElement>('#lazy-repost');
    expect(lazyRepost?.style.display).toBe('none');

    manager.sync(document, new URL('https://x.com/explore'));

    expect(document.querySelector<HTMLElement>('#plain-repost')?.style.display).toBe('grid');
    expect(lazyRepost?.style.display).toBe('');
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('keeps filtering when X virtualizes the list header out of the DOM', () => {
    renderListPage();
    const repository = new FakeListRepostPreferenceRepository(false);
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    manager.sync(document, listUrl);

    document.querySelector('.list-header-cell')?.remove();
    manager.sync(document, listUrl);

    expect(document.querySelector<HTMLElement>('#plain-repost')?.style.display).toBe(
      'none',
    );
  });

  it('filters without mounting when a scroll-restored list has no profile header', () => {
    renderListPage();
    document.querySelector('.list-header-cell')?.remove();
    const repository = new FakeListRepostPreferenceRepository(false);
    const mount = vi.fn(() => ({ updateAppearance: vi.fn(), destroy: vi.fn() }));
    const manager = createXRepostTimelineManager(mount, repository);

    manager.sync(document, listUrl);

    expect(document.querySelector<HTMLElement>('#plain-repost')?.style.display).toBe(
      'none',
    );
    expect(mount).not.toHaveBeenCalled();
  });

  it('renders a hover divider that temporarily expands one repost until refresh', async () => {
    renderListPage();
    const repository = new FakeListRepostPreferenceRepository(false, 'divider');
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, listUrl);

    const placeholder = document.querySelector<HTMLElement>(
      '[data-twitter-enhancement-repost-placeholder="divider"]',
    );
    const revealButton = placeholder?.shadowRoot?.querySelector('button');
    expect(revealButton).toHaveAccessibleName(
      '一条来自 alice 的转贴已被收起，点击可还原',
    );
    expect(document.querySelector<HTMLElement>('#plain-repost')?.style.display).toBe(
      'none',
    );

    revealButton?.click();
    manager.sync(document, listUrl);

    expect(document.querySelector<HTMLElement>('#plain-repost')?.style.display).toBe(
      'grid',
    );
    expect(placeholder?.isConnected).toBe(false);

    manager.destroy();
    const refreshedManager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    refreshedManager.sync(document, listUrl);

    expect(document.querySelector<HTMLElement>('#plain-repost')?.style.display).toBe(
      'none',
    );
    expect(
      document.querySelector(
        '[data-twitter-enhancement-repost-placeholder="divider"]',
      ),
    ).toBeInTheDocument();
    refreshedManager.destroy();
  });

  it('keeps the repost source visible in social-context mode', async () => {
    renderListPage();
    const repository = new FakeListRepostPreferenceRepository(
      false,
      'social-context',
    );
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, listUrl);

    const placeholder = document.querySelector<HTMLElement>(
      '[data-twitter-enhancement-repost-placeholder="social-context"]',
    );
    expect(
      placeholder?.shadowRoot?.querySelector('.te-repost-placeholder__label'),
    ).toHaveTextContent('一条来自 alice 的转贴已被收起，点击可还原');
    expect(
      placeholder?.shadowRoot?.querySelector('button'),
    ).toHaveClass('te-repost-placeholder--context');
    expect(document.querySelector<HTMLElement>('#plain-repost')?.style.display).toBe(
      'none',
    );

    manager.destroy();
  });

  it('refreshes placeholder copy when X reuses an article node', async () => {
    renderListPage();
    const repository = new FakeListRepostPreferenceRepository(
      false,
      'social-context',
    );
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, listUrl);

    const article = document.querySelector<HTMLElement>('#plain-repost');
    const socialContext = article?.querySelector<HTMLElement>(
      '[data-testid="socialContext"]',
    );
    const statusLink = article?.querySelector<HTMLAnchorElement>('a[href]');
    if (socialContext) {
      socialContext.textContent = 'bob 已转帖';
    }
    statusLink?.setAttribute('href', '/source/status/124');

    manager.sync(document, listUrl);

    const placeholder = document.querySelector<HTMLElement>(
      '[data-twitter-enhancement-repost-placeholder="social-context"]',
    );
    expect(
      placeholder?.shadowRoot?.querySelector('.te-repost-placeholder__label'),
    ).toHaveTextContent('一条来自 bob 的转贴已被收起，点击可还原');
    expect(placeholder?.shadowRoot?.querySelector('button')).toHaveAccessibleName(
      '一条来自 bob 的转贴已被收起，点击可还原',
    );

    manager.destroy();
  });

  it.each([
    { render: renderHomePage, url: 'https://x.com/home', mode: 'hidden' },
    {
      render: renderListPage,
      url: 'https://x.com/i/lists/1440581055191269380',
      mode: 'divider',
    },
    {
      render: renderProfilePage,
      url: 'https://x.com/alice',
      mode: 'social-context',
    },
  ] as const)('hides ads without a placeholder regardless of $mode mode on $url', async ({ render, url, mode }) => {
    render();
    const article = appendPromotedTweet();
    const repository = new FakeListRepostPreferenceRepository(false, mode);
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, new URL(url));

    expect(article.style.getPropertyValue('display')).toBe('none');
    expect(article.style.getPropertyPriority('display')).toBe('important');
    expect(article).toHaveAttribute('data-twitter-enhancement-hidden-promoted-tweet', 'hidden');
    expect(article).not.toHaveAttribute('data-twitter-enhancement-hidden-plain-repost');
    expect(article.parentElement?.querySelector('[data-twitter-enhancement-repost-placeholder]'))
      .toBeNull();
    manager.destroy();
  });

  it.each([
    { showReposts: false, hideAds: true },
    { showReposts: true, hideAds: true },
    { showReposts: false, hideAds: false },
    { showReposts: true, hideAds: false },
  ])('applies independent stored preferences $showReposts / $hideAds', async ({ showReposts, hideAds }) => {
    renderHomePage();
    const article = appendPromotedTweet();
    const repository = new FakeListRepostPreferenceRepository(showReposts, 'divider', hideAds);
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, new URL('https://x.com/home'));

    expect(article.style.display).toBe(hideAds ? 'none' : 'flex');
    expect(document.querySelector<HTMLElement>('#home-repost')?.style.display)
      .toBe(showReposts ? '' : 'none');
    expect(article.parentElement?.querySelector('[data-twitter-enhancement-repost-placeholder]'))
      .toBeNull();
    manager.destroy();
  });

  it('keeps live ad and repost preference changes independent', async () => {
    renderHomePage();
    const article = appendPromotedTweet();
    const repost = document.querySelector<HTMLElement>('#home-repost')!;
    const repository = new FakeListRepostPreferenceRepository(false, 'divider');
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, new URL('https://x.com/home'));
    const repostPlaceholder = repost.previousElementSibling;

    await repository.setHideAds(false);
    expect(article.style.getPropertyValue('display')).toBe('flex');
    expect(article.style.getPropertyPriority('display')).toBe('important');
    expect(article).not.toHaveAttribute('data-twitter-enhancement-hidden-promoted-tweet');
    expect(repost.style.display).toBe('none');
    expect(repost.previousElementSibling).toBe(repostPlaceholder);

    await repository.setHideAds(true);
    await repository.setShowReposts(true);
    expect(repost.style.display).toBe('');
    expect(repostPlaceholder?.isConnected).toBe(false);
    expect(article.style.display).toBe('none');
    const newAd = appendPromotedTweet('new-ad', '988');
    manager.sync(document, new URL('https://x.com/home'));
    expect(newAd.style.display).toBe('none');

    await repository.setShowReposts(false);
    await repository.setHiddenRepostDisplayMode('social-context');
    expect(repost.previousElementSibling).toHaveAttribute(
      'data-twitter-enhancement-repost-placeholder', 'social-context',
    );
    expect(article.style.display).toBe('none');
    expect(article.parentElement?.querySelector('[data-twitter-enhancement-repost-placeholder]'))
      .toBeNull();
    manager.destroy();
  });

  it('merges an early ad setting change without losing stored repost preferences', async () => {
    renderHomePage();
    const article = appendPromotedTweet();
    const repository = new FakeListRepostPreferenceRepository();
    let resolvePreferences: ((value: ListRepostPreferences) => void) | undefined;
    vi.spyOn(repository, 'getPreferences').mockImplementation(() => new Promise((resolve) => {
      resolvePreferences = resolve;
    }));
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    manager.sync(document, new URL('https://x.com/home'));
    await repository.setHideAds(false);
    resolvePreferences?.({ showReposts: true, hiddenRepostDisplayMode: 'social-context', hideAds: true, allowedReposters: new Set() });
    await Promise.resolve();

    expect(article.style.display).toBe('flex');
    const repost = document.querySelector<HTMLElement>('#home-repost')!;
    expect(repost.style.display).toBe('');
    await repository.setShowReposts(false);
    expect(repost.previousElementSibling).toHaveAttribute(
      'data-twitter-enhancement-repost-placeholder', 'social-context',
    );
    expect(article.style.display).toBe('flex');
    manager.destroy();
  });

  it('never temporarily expands an ad when the same tweet was expanded as a repost', async () => {
    renderHomePage();
    const ad = appendPromotedTweet('ad-of-reposted-tweet', '321');
    const repost = document.querySelector<HTMLElement>('#home-repost')!;
    const repository = new FakeListRepostPreferenceRepository(false, 'divider');
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, new URL('https://x.com/home'));

    repost.previousElementSibling?.shadowRoot?.querySelector('button')?.click();
    manager.sync(document, new URL('https://x.com/home'));
    expect(repost.style.display).toBe('');
    expect(ad.style.display).toBe('none');
    expect(ad.parentElement?.querySelector('[data-twitter-enhancement-repost-placeholder]'))
      .toBeNull();

    await repository.setHideAds(false);
    expect(ad.style.display).toBe('flex');
    await repository.setHideAds(true);
    expect(ad.style.display).toBe('none');
    expect(repost.style.display).toBe('');
    manager.destroy();
  });

  it('filters newly loaded ads and restores an article recycled into an ordinary tweet', async () => {
    renderListPage();
    const repository = new FakeListRepostPreferenceRepository(false, 'social-context');
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, listUrl);

    const article = appendPromotedTweet();
    manager.sync(document, listUrl);
    expect(article.style.display).toBe('none');
    expect(article.parentElement?.querySelector('[data-twitter-enhancement-repost-placeholder]'))
      .toBeNull();

    article.querySelector('.ad-label')?.remove();
    article.querySelector('a[href*="/status/"]')?.setAttribute('href', '/advertiser/status/989');
    manager.sync(document, listUrl);

    expect(article.style.getPropertyValue('display')).toBe('flex');
    expect(article.style.getPropertyPriority('display')).toBe('important');
    expect(article).not.toHaveAttribute('data-twitter-enhancement-hidden-promoted-tweet');
    manager.destroy();
  });

  it('keeps expansion scoped to a repost instead of its quoted tweet', async () => {
    renderListPage();
    const firstRepost = appendPromotedTweet('first-quote-repost', '987');
    const secondRepost = appendPromotedTweet('second-quote-repost', '988');
    for (const article of [firstRepost, secondRepost]) {
      article.querySelector('.ad-label')?.remove();
      article.insertAdjacentHTML('afterbegin', '<div data-testid="socialContext">alice 已转帖</div>');
      const statusLink = article.querySelector('a[href*="/status/"]');
      const href = statusLink?.getAttribute('href');
      statusLink?.remove();
      article.insertAdjacentHTML('beforeend', `
        <div role="link">
          <a role="link" href="/source/status/123"><time>昨天</time></a>
          <div data-testid="tweetText">引用内容</div>
        </div>
        <div role="group"><a role="link" href="${href}/analytics">查看分析</a></div>
      `);
    }
    const repository = new FakeListRepostPreferenceRepository(false, 'divider');
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, listUrl);

    firstRepost.previousElementSibling?.shadowRoot?.querySelector('button')?.click();
    manager.sync(document, listUrl);
    expect(firstRepost.style.display).toBe('flex');
    expect(secondRepost.style.display).toBe('none');
    expect(document.querySelector<HTMLElement>('#plain-repost')?.style.display).toBe('none');

    const replacement = firstRepost.cloneNode(true) as HTMLElement;
    firstRepost.replaceWith(replacement);
    manager.sync(document, listUrl);
    expect(replacement.style.display).toBe('flex');
    manager.destroy();
  });

  it('removes the repost placeholder when an article becomes an ad', async () => {
    renderHomePage();
    const article = appendPromotedTweet();
    const repository = new FakeListRepostPreferenceRepository(false, 'social-context');
    const manager = createXRepostTimelineManager(
      () => ({ updateAppearance: vi.fn(), destroy: vi.fn() }),
      repository,
    );
    await Promise.resolve();
    manager.sync(document, new URL('https://x.com/home'));
    const adContents = article.innerHTML;
    article.innerHTML = '<div data-testid="socialContext">alice 已转帖</div>';
    manager.sync(document, new URL('https://x.com/home'));

    expect(article).not.toHaveAttribute('data-twitter-enhancement-hidden-promoted-tweet');
    expect(article).toHaveAttribute('data-twitter-enhancement-hidden-plain-repost');
    const repostPlaceholder = article.previousElementSibling;
    expect(repostPlaceholder?.shadowRoot?.querySelector('button')).toHaveAccessibleName(
      '一条来自 alice 的转贴已被收起，点击可还原',
    );

    article.innerHTML = adContents;
    manager.sync(document, new URL('https://x.com/home'));

    expect(repostPlaceholder?.isConnected).toBe(false);
    expect(article).not.toHaveAttribute('data-twitter-enhancement-hidden-plain-repost');
    expect(article).toHaveAttribute('data-twitter-enhancement-hidden-promoted-tweet');
    expect(article.parentElement?.querySelectorAll('[data-twitter-enhancement-repost-placeholder]'))
      .toHaveLength(0);
    manager.destroy();
    expect(article.style.getPropertyValue('display')).toBe('flex');
    expect(article.style.getPropertyPriority('display')).toBe('important');
  });

  it.each(['route exit', 'destroy'] as const)(
    'restores ad display and priority on %s',
    async (cleanup) => {
      renderProfilePage();
      const article = appendPromotedTweet();
      const repository = new FakeListRepostPreferenceRepository(false, 'social-context');
      const destroy = vi.fn();
      const manager = createXRepostTimelineManager(
        () => ({ updateAppearance: vi.fn(), destroy }),
        repository,
      );
      await Promise.resolve();
      manager.sync(document, new URL('https://x.com/alice'));
      expect(article.style.display).toBe('none');
      expect(article.parentElement?.querySelector('[data-twitter-enhancement-repost-placeholder]'))
        .toBeNull();

      if (cleanup === 'route exit') {
        manager.sync(document, new URL('https://x.com/alice/status/654'));
      } else {
        manager.destroy();
      }

      expect(article.style.getPropertyValue('display')).toBe('flex');
      expect(article.style.getPropertyPriority('display')).toBe('important');
      expect(article).not.toHaveAttribute('data-twitter-enhancement-hidden-promoted-tweet');
      expect(destroy).toHaveBeenCalledOnce();
      manager.destroy();
    },
  );
});

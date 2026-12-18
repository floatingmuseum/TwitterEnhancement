import { readFileSync } from 'node:fs';
import { findXNoteSurfaceTargets } from '../src/platform/x/dom-adapter';
import { findXImageDownloadTargets } from '../src/platform/x/image-download-manager';
import { createXInterfaceLayoutManager } from '../src/platform/x/interface-layout-manager';
import type { InterfaceLayoutListener, InterfaceLayoutPreference } from '../src/features/interface-modules/interface-layout-preference';
import { findXInterfaceModuleTargets } from '../src/platform/x/interface-module-manager';
import { createXRepostTimelineManager, findXRepostTimelineTarget } from '../src/platform/x/list-repost-manager';
import { isPromotedTweetArticle } from '../src/platform/x/promoted-tweet';
import { findXVideoDownloadTargets } from '../src/platform/x/video-download-manager';
import { LocalInterfaceLayoutPreferenceRepository } from '../src/shared/storage/interface-layout-preference-repository';
import { LocalListRepostPreferenceRepository } from '../src/shared/storage/list-repost-preference-repository';
import { FakeExtensionLocalStorage } from './fakes/fake-storage';

const home = new URL('https://x.com/home');

function authorRow(name: string, id: number) {
  return `<div><div data-anchor-to-hovered-child>
    <a href="/${name}"><img alt="@${name}"></a><a href="/${name}">${name}</a>
    <a href="/${name}">@${name}</a></div><span><a href="/${name}/status/${id}">1分钟</a></span></div>`;
}

// The new home uses absolutely positioned list items. A repost has an extra
// outer article for its attribution; a quote has a separate status link frame.
beforeEach(() => {
  document.body.innerHTML = `
    <div id="page" style="max-width: 1280px; margin-inline: auto"><div id="page-row"><div id="rail"><div data-rail-overflow><nav aria-label="主要">
      <a href="/home">主页</a></nav><a id="sidebar-compose-post" href="/compose/post">帖子</a>
    </div></div>
    <div id="columns" style="display:grid"><main style="margin-inline: auto; width: 100%; max-width: 600px"><section aria-labelledby="feed-title"><h2 id="feed-title">你的主页时间线</h2>
      <div id="urt:home:following:latest"><ul>
      <li data-index="0"><div role="link" data-href="/Alice/status/101"><article>
        ${authorRow('Alice', 101)}<div>#ad</div>
        <div data-press-control><img src="https://pbs.twimg.com/amplify_video_thumb/111/img/cover"></div>
        <div data-slot="embedded-tweet-frame" role="link" data-href="/Bob/status/202">
          <article>${authorRow('Bob', 202)}<a data-engagement-action="media" href="/Bob/status/202/photo/1">
            <img src="https://pbs.twimg.com/media/photo?format=jpg&amp;name=small"></a></article>
        </div>
        <div role="group" id="actions"><div data-engagement-action="reply"><a href="/compose/post?in_reply_to=101">回复</a></div></div>
      </article></div></li>
      <li data-index="1"><div role="link" id="repost" data-href="/Carol/status/303" style="display:grid">
        <article><div><span><svg data-icon="icon-repost-fill"></svg></span><div><a href="/source">Source 已转帖</a></div></div>
        <article>${authorRow('Carol', 303)}</article></article>
      </div></li></ul></div>
    </section></main><aside>
      <form role="search"><input data-testid="SearchBox_Search_Input"></form>
      <div role="complementary" id="premium"><a href="/i/premium_sign_up?offer=1">订阅</a></div>
      <section id="trends"><h2>有什么新鲜事</h2><section aria-labelledby="trend-title"><h2 id="trend-title">当前趋势</h2></section><a href="/explore">显示更多</a></section>
      <section id="sports"><h2>NBA</h2></section>
      <section id="follow"><h2>推荐关注</h2><a href="/i/connect_people?user_id=1">显示更多</a></section>
    </aside></div></div></div>`;
});

it('mounts before the home feed and collapses only the repost frame in its virtual row', async () => {
  const repository = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  const mount = vi.fn(() => ({ updateAppearance: vi.fn(), destroy: vi.fn() }));
  const manager = createXRepostTimelineManager(mount, repository);
  await repository.setHiddenRepostDisplayMode('social-context');
  manager.sync(document, home);
  expect(mount).toHaveBeenCalledWith(expect.objectContaining({
    controlAnchor: document.querySelector('main section'), controlPlacement: 'before',
  }));
  const frame = document.querySelector<HTMLElement>('#repost')!;
  expect(frame.style.display).toBe('none');
  const button = frame.previousElementSibling?.shadowRoot?.querySelector('button');
  expect(button).toHaveTextContent('Source @source 的转贴已收起 · 仅展开这条');
  button?.click();
  manager.sync(document, home);
  expect(frame.style.display).toBe('grid');
  expect(document.querySelectorAll('[data-twitter-enhancement-repost-placeholder]')).toHaveLength(0);
  expect(findXRepostTimelineTarget(document, new URL('https://x.com/explore'))).toBeNull();
  manager.destroy();
});

it('binds timestamp notes to the main, quoted and reposted authors', () => {
  const notes = findXNoteSurfaceTargets(document, home);
  expect(notes.map(n => [n.handle, n.anchor.getAttribute('href'), n.displayName])).toEqual([
    ['alice', '/Alice/status/101', 'Alice'], ['bob', '/Bob/status/202', 'Bob'],
    ['carol', '/Carol/status/303', 'Carol'],
  ]);
});

it.each(['divider', 'social-context'] as const)('isolates the collapsed %s bottom edge from page border resets', async mode => {
  const repo = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  await repo.setHiddenRepostDisplayMode(mode);
  const manager = createXRepostTimelineManager(() => null, repo);
  const frame = document.querySelector<HTMLElement>('#repost')!;
  try {
    manager.sync(document, home);
    await vi.waitFor(() => expect(frame.previousElementSibling?.shadowRoot).toBeTruthy());
    const root = frame.previousElementSibling!.shadowRoot!;
    const edge = root.querySelector('.te-repost-placeholder__bottom-edge');
    expect(edge?.parentNode).toBe(root);
    expect(edge).toHaveAttribute('aria-hidden', 'true');
    root.querySelector('button')!.click();
    expect(edge?.isConnected).toBe(false);
    expect(frame).toBeVisible();
  } finally {
    manager.destroy();
  }
});

it.each(['divider', 'social-context'] as const)('replaces the bordered article frame with a single %s placeholder', async mode => {
  const repo = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  await repo.setHiddenRepostDisplayMode(mode);
  const manager = createXRepostTimelineManager(() => null, repo);
  const frame = document.querySelector<HTMLElement>('#repost')!;
  frame.setAttribute('role', 'article');
  frame.style.cssText = 'display:grid !important; padding:12px 16px; border-bottom:1px solid';
  frame.insertAdjacentHTML('afterbegin', '<a aria-hidden="true" tabindex="-1" href="/Carol/status/303"></a>');
  try {
    manager.sync(document, home);
    await vi.waitFor(() => expect(frame.previousElementSibling?.shadowRoot).toBeTruthy());
    expect(frame).not.toBeVisible();
    const root = frame.previousElementSibling!.shadowRoot!;
    expect(root.querySelectorAll('.te-repost-placeholder__bottom-edge')).toHaveLength(1);
    root.querySelector('button')!.click();
    expect(frame.style.display).toBe('grid');
    expect(frame.style.getPropertyPriority('display')).toBe('important');
    expect(frame.style.borderBottomWidth).toBe('1px');
    expect(frame.previousElementSibling).toBeNull();
  } finally {
    manager.destroy();
  }
});

it.each(['divider', 'social-context'] as const)('allows and revokes the reposter in %s mode', async mode => {
  const repo = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  await repo.setHiddenRepostDisplayMode(mode);
  const manager = createXRepostTimelineManager(() => null, repo);
  const frame = document.querySelector<HTMLElement>('#repost')!;
  const sourceLink = frame.querySelector<HTMLAnchorElement>('a[href="/source"]')!;
  sourceLink.parentElement!.style.cssText = 'display:flex;flex-direction:column';
  sourceLink.innerHTML = '<span style="font-size:15px;color:rgb(88, 98, 108)">まきこちゃん「<img alt="😊">」</span> 已转帖';
  const placeholder = () => frame.previousElementSibling?.shadowRoot;
  const toggle = (root: ParentNode | null | undefined) =>
    root?.querySelector('[data-te-reposter-switch]')?.shadowRoot?.querySelector<HTMLButtonElement>('[role="switch"]');
  manager.sync(document, home);
  await vi.waitFor(() => expect(toggle(placeholder())).toBeTruthy());
  const reveal = placeholder()?.querySelector('button');
  const label = 'まきこちゃん「😊」 @source 的转贴已收起 · 仅展开这条';
  expect(reveal?.textContent).toBe(label);
  expect(reveal).toHaveAccessibleName(label);
  expect(reveal).toHaveAttribute('title', label);
  // One-off expansion neither adds a user nor survives enabling then revoking that user.
  reveal?.click();
  manager.sync(document, home);
  expect(frame.style.display).toBe('grid');
  expect(sourceLink).toBeVisible();
  const row = frame.querySelector('article > div')!;
  const control = row.lastElementChild as HTMLElement;
  expect(control).toHaveAttribute('data-te-reposter-placement', 'row');
  expect(control.style.fontSize).toBe('15px');
  expect(control.style.color).toBe('rgb(88, 98, 108)');
  sourceLink.firstElementChild!.setAttribute('style', 'font-size:16px;color:rgb(165, 175, 185)');
  manager.sync(document, home);
  expect(row.lastElementChild).toBe(control);
  expect(control.style.fontSize).toBe('16px');
  expect(control.style.color).toBe('rgb(165, 175, 185)');
  expect(sourceLink.querySelector('img')).toHaveAttribute('alt', '😊');
  expect((await repo.getPreferences()).allowedReposters.size).toBe(0);
  toggle(frame)?.click();
  expect(toggle(frame)).toHaveAttribute('aria-checked', 'true');
  expect((await repo.getPreferences()).allowedReposters).toEqual(new Set(['source']));
  toggle(frame)?.click();
  expect(frame.style.display).toBe('none');
  expect(toggle(placeholder())).toHaveAttribute('aria-checked', 'false');
  expect(placeholder()?.querySelector('[data-te-reposter-switch]')).not.toHaveAttribute('data-te-reposter-placement');
  toggle(placeholder())?.click();
  expect(frame.style.display).toBe('grid');
  manager.destroy();
  expect(frame.querySelector('[data-te-reposter-switch]')).toBeNull();
});

it.each(['divider', 'social-context'] as const)('uses the native attribution typography across expansion in %s mode', async mode => {
  const repo = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  await repo.setHiddenRepostDisplayMode(mode);
  const frame = document.querySelector<HTMLElement>('#repost')!;
  const source = frame.querySelector<HTMLAnchorElement>('a[href="/source"]')!;
  source.innerHTML = '<span>Peter Steinberger 已转贴</span>';
  const name = source.firstElementChild as HTMLElement;
  name.style.cssText = 'font: italic 700 17px/23px Georgia; letter-spacing: 0.4px; color: rgb(113, 118, 123)';
  const manager = createXRepostTimelineManager(() => null, repo);
  manager.sync(document, home);
  const collapsed = () => frame.previousElementSibling as HTMLElement | null;
  const expectSourceStyle = (host: HTMLElement | null) => {
    const native = getComputedStyle(name);
    for (const key of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'color'] as const) {
      expect(host?.style[key]).toBe(native[key]);
    }
  };
  await vi.waitFor(() => expectSourceStyle(collapsed()));
  await repo.setShowReposts(true);
  expectSourceStyle(frame.querySelector('[data-te-reposter-switch]'));
  await repo.setShowReposts(false);
  name.style.color = 'rgb(83, 100, 113)';
  name.style.fontSize = '19px';
  manager.sync(document, home);
  expectSourceStyle(collapsed());
  manager.destroy();
});

it('keeps the expanded switch at the row end when the page resets element margins', async () => {
  const repo = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  await repo.setHiddenRepostDisplayMode('social-context');
  await repo.setShowReposts(true);
  const manager = createXRepostTimelineManager(() => null, repo);
  const style = document.head.appendChild(document.createElement('style'));
  style.textContent = readFileSync('entrypoints/twitter.content/repost-attribution.css', 'utf8') +
    '\n* { margin: 0; padding: 0 }';
  const post = document.querySelector<HTMLElement>('#repost > article')!;
  post.style.cssText = 'display: grid; justify-items: start';
  try {
    manager.sync(document, home);
    const row = post.firstElementChild!;
    await vi.waitFor(() => expect(row.lastElementChild).toHaveAttribute('data-te-reposter-placement', 'row'));
    expect(getComputedStyle(row.lastElementChild!).marginInline).toBe('auto 0');
    expect(getComputedStyle(row).justifySelf).toBe('stretch');
  } finally {
    manager.destroy();
    style.remove();
  }
});

it('positions the collapsed label, icon and switch using the expanded row and remeasures on a width change', async () => {
  const repo = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  await repo.setHiddenRepostDisplayMode('social-context');
  const manager = createXRepostTimelineManager(() => null, repo);
  const frame = document.querySelector<HTMLElement>('#repost')!;
  const row = frame.querySelector<HTMLElement>('article > div')!;
  const rect = (x: number, y: number, width: number, height: number) => new DOMRect(x, y, width, height);
  try {
    manager.sync(document, home);
    await vi.waitFor(() => expect(frame.previousElementSibling?.shadowRoot).toBeTruthy());
    const host = frame.previousElementSibling as HTMLElement;
    const label = host.shadowRoot!.querySelector<HTMLElement>('.te-repost-placeholder__label')!;
    const switchHost = host.shadowRoot!.querySelector<HTMLElement>('[data-te-reposter-switch]')!;
    const toggle = switchHost.shadowRoot!.querySelector('button')!;
    let width = 600;
    Object.defineProperty(host, 'clientWidth', { get: () => width });
    vi.spyOn(host, 'getBoundingClientRect').mockImplementation(() => rect(40, 100, width, 34));
    vi.spyOn(frame, 'getBoundingClientRect').mockImplementation(() => rect(40, 134, width, 300));
    const measureRow = vi.spyOn(row, 'getBoundingClientRect').mockImplementation(() => {
      expect(frame.style.display).toBe('grid');
      expect(row).toContainElement(switchHost);
      return rect(56, 142, width - 36, 20);
    });
    vi.spyOn(row.querySelector('svg')!, 'getBoundingClientRect').mockReturnValue(rect(56, 144, 16, 16));
    vi.spyOn(toggle, 'getBoundingClientRect').mockImplementation(() => rect(40 + width - 90, 142, 70, 20));
    vi.spyOn(label, 'getBoundingClientRect').mockReturnValue(rect(60, 102, 160, 20));
    const createRange = document.createRange.bind(document);
    vi.spyOn(document, 'createRange').mockImplementation(() => {
      const range = createRange();
      range.getBoundingClientRect = () => range.startContainer === label.firstChild
        ? rect(60, 104, 8, 16) : rect(80, 146, 8, 16);
      return range;
    });
    frame.querySelector('article')!.style.paddingBottom = '9px';
    frame.style.borderBottom = '1px solid rgb(51, 51, 51)';
    manager.sync(document, home);
    const offset = (name: string) => host.style.getPropertyValue(`--te-row-${name}`);
    expect(host).toHaveAttribute('data-te-aligned');
    expect(['icon-left', 'icon-top', 'icon-width', 'icon-height', 'text-left', 'text-top',
      'text-right', 'switch-right', 'switch-top', 'height'].map(offset)).toEqual([
      '16px', '10px', '16px', '16px', '40px', '10px', '98px', '20px', '8px', '38px',
    ]);
    expect(frame.style.display).toBe('none');
    manager.sync(document, home);
    expect(measureRow).toHaveBeenCalledTimes(1);
    width = 320;
    manager.sync(document, home);
    expect(measureRow).toHaveBeenCalledTimes(2);
    expect(offset('switch-right')).toBe('20px');
    expect(host.shadowRoot!.querySelector('[data-te-reposter-switch]')?.shadowRoot?.querySelector('button')).toBe(toggle);
  } finally {
    manager.destroy();
    vi.restoreAllMocks();
  }
});

it('offers only removal on allowed reposts in fully hidden mode, including when showing all', async () => {
  const repo = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXRepostTimelineManager(() => null, repo);
  const frame = document.querySelector<HTMLElement>('#repost')!;
  manager.sync(document, home);
  await repo.setReposterAllowed('Carol', true);
  expect(frame.style.display).toBe('none');
  expect(frame.previousElementSibling).toBeNull();
  await repo.setShowReposts(true);
  expect(frame.style.display).toBe('grid');
  expect(frame.querySelector('[data-te-reposter-switch]')).toBeNull();
  await repo.setReposterAllowed('SOURCE', true);
  const control = frame.querySelector('[data-te-reposter-switch]')!;
  expect(control.shadowRoot?.querySelector('button')).toHaveAccessibleName('始终显示 @source 的转贴');
  await repo.setShowReposts(false);
  expect(frame.style.display).toBe('grid');
  const link = frame.querySelector<HTMLAnchorElement>('a[href="/source"]')!;
  link.href = '/SomeoneElse';
  control.shadowRoot?.querySelector('button')?.click();
  expect((await repo.getPreferences()).allowedReposters.has('source')).toBe(true);
  manager.sync(document, home);
  expect(frame.style.display).toBe('none');
  expect(control.isConnected).toBe(false);
  link.href = '/source';
  manager.sync(document, home);
  frame.querySelector('[data-te-reposter-switch]')?.shadowRoot?.querySelector('button')?.click();
  expect(frame.style.display).toBe('none');
  expect(frame.previousElementSibling).toBeNull();
  manager.destroy();
});

it('restores a recycled post frame and moves the control when home feeds switch', () => {
  const unmount = vi.fn();
  const mount = vi.fn(() => ({ updateAppearance: vi.fn(), destroy: unmount }));
  const repository = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXRepostTimelineManager(mount, repository);
  manager.sync(document, home);
  const frame = document.querySelector<HTMLElement>('#repost')!;
  expect(frame.style.display).toBe('none');
  frame.setAttribute('data-href', '/Other/status/404');
  frame.innerHTML = `<article>${authorRow('Other', 404)}</article>`;
  manager.sync(document, home);
  expect(frame.style.display).toBe('grid');
  const section = document.querySelector('main section')!;
  section.outerHTML = '<section aria-labelledby="for-you"><h2 id="for-you">为你推荐</h2><div id="urt:home:for-you"><ul></ul></div></section>';
  manager.sync(document, home);
  expect(unmount).toHaveBeenCalledOnce();
  expect(mount).toHaveBeenLastCalledWith(expect.objectContaining({ controlAnchor: document.querySelector('main section') }));
  manager.destroy();
});

it('finds the author preview in an open portal and skips unrelated popups', () => {
  document.body.insertAdjacentHTML('beforeend', `<div data-base-ui-portal>
    <div data-open data-base-ui-focusable><a href="/Alice"><img alt="@Alice"></a>
      <a href="/Alice">Alice</a><span><a href="/Alice">@Alice</a></span>
      <a href="/Alice/following">正在关注</a></div>
    <div data-open data-base-ui-focusable><a href="/Other">@Other</a></div>
  </div>`);
  expect(findXNoteSurfaceTargets(document, home).filter(n => n.surface === 'hover-card'))
    .toMatchObject([{ handle: 'alice', displayName: 'Alice' }]);
});

it('collapses a temporarily expanded repost when another home tab reuses the anonymous list', async () => {
  const list = document.querySelector('main ul')!;
  list.parentElement!.removeAttribute('id');
  document.querySelector('main')!.insertAdjacentHTML('afterbegin', `<div role="tablist">
    <button role="tab" data-pinned-timeline="following" aria-selected="true">正在关注</button>
    <button role="tab" aria-selected="false">NBA</button></div>`);
  const repository = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXRepostTimelineManager(() => null, repository);
  try {
    await repository.setHiddenRepostDisplayMode('social-context');
    manager.sync(document, home);
    const frame = document.querySelector<HTMLElement>('#repost')!;
    frame.previousElementSibling!.shadowRoot!.querySelector('button')!.click();
    expect(frame.style.display).toBe('grid');
    const tabs = document.querySelectorAll('[role=tab]');
    tabs[0]!.setAttribute('aria-selected', 'false');
    tabs[1]!.setAttribute('aria-selected', 'true');
    manager.sync(document, home);
    expect(frame.style.display).toBe('none');
  } finally {
    manager.destroy();
  }
});

it('recognizes a standalone ad label in the semantic header, ignoring usernames, hashtags and body labels', () => {
  const article = document.querySelector('article')!;
  article.innerHTML = `<div>${authorRow('Ad', 101)}<div id="tools"><button data-slot="xds-menu-trigger">更多</button></div></div>
    <div><span>广告</span><a href="/hashtag/ad">#ad</a></div>`;
  expect(isPromotedTweetArticle(article)).toBe(false);
  article.querySelector('#tools')?.insertAdjacentHTML('afterbegin', '<span>广告</span>');
  expect(isPromotedTweetArticle(article)).toBe(true);
});

it.each([true, false])('keeps ad and repost filtering independent with a feed ID present: %s', async (hasId) => {
  if (!hasId) document.querySelector('main ul')!.parentElement!.removeAttribute('id');
  const repository = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXRepostTimelineManager(() => null, repository);
  await repository.setHiddenRepostDisplayMode('social-context');
  const repost = document.querySelector<HTMLElement>('#repost')!;
  const adRow = document.createElement('li');
  adRow.dataset.index = '2';
  adRow.innerHTML = `<div role="link" data-href="/Sponsor/status/404" style="display:flex!important">
    <article><div><div><div data-anchor-to-hovered-child><a href="/Sponsor">Sponsor</a></div></div>
    <div><a href="/Sponsor">广告</a><button data-slot="xds-menu-trigger">更多</button></div></div></article></div>`;
  repost.parentElement!.after(adRow);
  const frame = adRow.firstElementChild as HTMLElement;
  manager.sync(document, home);
  expect(frame).toHaveAttribute('data-te-fully-hidden');
  expect(frame.style.display).toBe('none');
  expect(repost).not.toHaveAttribute('data-te-fully-hidden');
  repost.previousElementSibling!.shadowRoot!.querySelector('button')!.click();
  expect(repost.style.display).toBe('grid');
  expect(frame).toHaveAttribute('data-te-fully-hidden');
  await repository.setHideAds(false);
  expect(frame).not.toHaveAttribute('data-te-fully-hidden');
  expect(frame.style.display).toBe('flex');
  expect(frame.style.getPropertyPriority('display')).toBe('important');
  await repository.setHideAds(true);
  frame.querySelector('article')!.innerHTML = authorRow('Next', 405);
  manager.sync(document, home);
  expect(frame).not.toHaveAttribute('data-te-fully-hidden');
  expect(frame.style.display).toBe('flex');
  manager.destroy();
});

it('only accepts an advertiser profile disclosure beside the menu of the owning article', () => {
  const article = document.querySelector('article')!;
  article.innerHTML = `<div><div><div data-anchor-to-hovered-child><a href="/Ad">Ad</a></div></div>
    <div><a id="label" href="/other">广告</a><button data-slot="xds-menu-trigger">更多</button></div></div>
    <a href="/Ad">广告</a><article><div data-testid="promotedIndicator"></div></article>`;
  expect(isPromotedTweetArticle(article)).toBe(false);
  const label = article.querySelector('#label')!;
  label.setAttribute('href', '/Ad');
  label.setAttribute('aria-hidden', 'true');
  expect(isPromotedTweetArticle(article)).toBe(false);
  label.removeAttribute('aria-hidden');
  expect(isPromotedTweetArticle(article)).toBe(true);
});

it('releases the virtual row when a fully hidden repost gains a divider or is unmounted', async () => {
  const frame = document.querySelector<HTMLElement>('#repost')!;
  const repository = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXRepostTimelineManager(() => null, repository);
  manager.sync(document, home);
  expect(frame).toHaveAttribute('data-te-fully-hidden');
  await repository.setHiddenRepostDisplayMode('divider');
  expect(frame).not.toHaveAttribute('data-te-fully-hidden');
  expect(frame.previousElementSibling).toHaveAttribute('data-twitter-enhancement-repost-placeholder', 'divider');
  await repository.setHiddenRepostDisplayMode('hidden');
  expect(frame).toHaveAttribute('data-te-fully-hidden');
  manager.destroy();
  expect(frame).not.toHaveAttribute('data-te-fully-hidden');
  expect(frame.style.display).toBe('grid');
});

it('finds the native video poster and quoted original photo before playback', () => {
  expect(findXVideoDownloadTargets()).toMatchObject([{
    anchor: document.querySelector('#actions'), handle: 'alice', tweetId: '101',
    identities: [{ family: 'amplify_video', id: '111' }],
  }]);
  expect(findXImageDownloadTargets()).toMatchObject([{ handle: 'bob', tweetId: '202', photoIndex: 1 }]);
});

it('resolves a quoted video against its own tweet and never mixes it with the main video', () => {
  const quote = document.querySelector('[data-slot="embedded-tweet-frame"] article')!;
  quote.insertAdjacentHTML('beforeend', '<img src="https://pbs.twimg.com/ext_tw_video_thumb/222/img/cover">');
  expect(findXVideoDownloadTargets()).toMatchObject([{
    tweetId: '101', identities: [{ family: 'amplify_video', id: '111' }],
  }]);
  document.querySelector('[data-press-control]')?.remove();
  expect(findXVideoDownloadTargets()).toMatchObject([{
    tweetId: '202', handle: 'bob', identities: [{ family: 'ext_tw_video', id: '222' }],
  }]);
});

it('identifies each right sidebar card without selecting its enclosing aside or the sports card', () => {
  expect(findXInterfaceModuleTargets().map(t => [t.module, t.element.id || t.element.tagName])).toEqual([
    ['sidebarSearch', 'FORM'], ['premiumSubscription', 'premium'], ['trends', 'trends'], ['followRecommendations', 'follow'],
  ]);
});

// The ad footer is a separate link. An article preview links to a status and
// its cover uses the same image CDN as an ordinary photo.
const semanticVideoAd = `
  <div id="video-ad"><div style="aspect-ratio: 1 / 1"><button><img src="https://pbs.twimg.com/amplify_video_thumb/40/img/poster"></button></div>
    <a target="_blank" href="https://example.com/game"><span data-slot="xds-button">了解更多</span></a></div>`;
const semanticCards = `
  <p id="post-text">Post text</p>
  ${semanticVideoAd}
  <div id="image-ad"><a target="_blank" href="https://example.com/server"><div style="aspect-ratio: 1 / 1"><img src="https://pbs.twimg.com/media/server"></div></a>
    <a target="_blank" href="https://example.com/server">来自 example.com 的广告</a></div>
  <div data-slot="embedded-tweet-frame" role="link" data-href="/Bob/status/202"><article><header>Bob</header>
    <div><a id="article-card" class="group/article-card" href="/Bob/status/202"><div><img src="https://pbs.twimg.com/media/cover"></div><h2>文章标题</h2></a></div>
  </article></div>`;

const storeUrl = 'https://store.steampowered.com/app/123/?twclid=sample';
const storeSlide = `<div class="snap-center" data-card-slide="true">
  <a target="_blank" href="${storeUrl}"><div style="aspect-ratio: 1.7785 / 1"><img alt="卡片图像"></div></a></div>`;
const semanticCarouselAd = `<div data-press-control>
  <div data-press-control><div class="group/slides"><div><div class="snap-x snap-mandatory">
    ${storeSlide.repeat(4)}
  </div></div><div><button data-slot="xds-button">下一步</button></div></div></div>
  <a target="_blank" href="${storeUrl}"><div class="line-clamp-1">来自 steampowered.com 的广告</div></a>
</div>`;

it.each([
  { author: 'Apple', card: semanticVideoAd },
  { author: 'rogueducknet', card: semanticCarouselAd },
])('hides the $author ad as its card loads and restores the frame when ad filtering is off', async ({ author, card }) => {
  const repository = new LocalListRepostPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXRepostTimelineManager(() => null, repository);
  const row = document.createElement('li');
  row.dataset.index = '2';
  row.innerHTML = `<div role="article" data-href="/${author}/status/404" style="display:grid!important">
    <article><div><div><div data-anchor-to-hovered-child><a href="/${author}">@${author}</a></div></div>
      <div><button data-slot="xds-menu-trigger">更多</button></div></div></article></div>`;
  document.querySelector('main ul')!.append(row);
  const frame = row.firstElementChild as HTMLElement;
  try {
    manager.sync(document, home);
    expect(frame.style.display).toBe('grid');
    frame.querySelector('article')!.insertAdjacentHTML('beforeend', card);
    manager.sync(document, home);
    expect(frame).toHaveAttribute('data-te-fully-hidden');
    expect(frame.style.display).toBe('none');
    expect(row.querySelector('[data-twitter-enhancement-repost-placeholder]')).toBeNull();
    await repository.setHideAds(false);
    expect(frame.style.display).toBe('grid');
    expect(frame.style.getPropertyPriority('display')).toBe('important');
    await repository.setHideAds(true);
    expect(frame.style.display).toBe('none');
  } finally {
    manager.destroy();
  }
  expect(frame.style.display).toBe('grid');
});

const semanticCarousel = `
  <div id="carousel-spacer" style="height: 0; padding-bottom: calc(74.8503% - 2.994px)">
    <div class="absolute"><div class="group/carousel"><div><div class="snap-x">
      <div class="slide" style="aspect-ratio: 0.8 / 1"><a data-engagement-action="media" href="/Alice/status/101/photo/1"><img src="https://pbs.twimg.com/media/one"></a></div>
      <div class="slide" style="aspect-ratio: 0.8 / 1"><a data-engagement-action="media" href="/Alice/status/101/photo/2"><img src="https://pbs.twimg.com/media/two"></a></div>
      <div class="slide" style="aspect-ratio: 0.8 / 1"><div data-press-control><video></video></div></div>
    </div></div></div></div>
  </div>`;

it('caps complete semantic ad and article cards when loaded into a wide home feed', async () => {
  const main = document.querySelector('main')!;
  const post = main.querySelector('article')!;
  vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 800));
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  await repository.setPreference('rightSidebarVisible', false);
  post.innerHTML = semanticCards;
  const cards = Array.from(post.querySelectorAll<HTMLElement>('#video-ad, #image-ad, #article-card'));
  for (const card of cards) {
    vi.spyOn(card, 'getBoundingClientRect').mockImplementation(() =>
      new DOMRect(0, 0, main.style.width === '600px' ? 518 : 1351, 300));
  }
  const poster = post.querySelector<HTMLImageElement>('#video-ad img')!;
  poster.removeAttribute('src');
  manager.sync();
  for (const card of cards) expect(card.style.maxWidth).toBe('min(100%, 518px)');
  poster.src = 'https://pbs.twimg.com/amplify_video_thumb/40/img/poster';
  manager.sync();
  post.querySelector('#video-ad button')!.outerHTML = '<div><video></video></div>';
  manager.sync();
  expect(post.querySelector('#video-ad')).toHaveStyle({ maxWidth: 'min(100%, 518px)' });
  for (const element of post.querySelectorAll<HTMLElement>('#post-text, header, h2, video, [data-slot="embedded-tweet-frame"]')) {
    expect(element.style.maxWidth).toBe('');
  }
  for (const part of ['cover', 'body']) {
    post.setAttribute('data-article-part', part);
    manager.sync();
    for (const card of cards) expect(card.style.maxWidth).toBe('');
    post.removeAttribute('data-article-part');
    manager.sync();
    for (const card of cards) expect(card.style.maxWidth).toBe('min(100%, 518px)');
  }
  manager.destroy();
});

it.each(['1.8 / 1', '1 / 1'])('caps the entire %s GIF frame before and during playback', async (ratio) => {
  const main = document.querySelector('main')!;
  const post = main.querySelector('article')!;
  post.innerHTML = `<p>Reply</p><div id="attachment" style="aspect-ratio: ${ratio}">
    <div class="w-full" style="aspect-ratio: ${ratio}"><div>
      <img src="https://pbs.twimg.com/tweet_video_thumb/poster.jpg"><button>GIF</button>
    </div></div></div><div role="group">Reply actions</div>`;
  const frame = post.querySelector<HTMLElement>('#attachment')!;
  const inner = frame.firstElementChild as HTMLElement;
  vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 800));
  for (const element of [frame, inner]) {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 518, 518 / parseFloat(ratio)));
  }
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  try {
    await repository.setPreference('rightSidebarVisible', false);
    expect(frame.style.maxWidth).toBe('min(100%, 518px)');
    inner.querySelector('img')!.replaceWith(document.createElement('video'));
    manager.sync();
    expect(frame.style.maxWidth).toBe('min(100%, 518px)');
    expect(inner.style.maxWidth).toBe('');
    await repository.setPreference('rightSidebarVisible', true);
    expect(frame.style.maxWidth).toBe('');
    expect(frame.style.aspectRatio).toBe(ratio);
  } finally {
    manager.destroy();
  }
});

it('caps the focused GIF through a display-contents wrapper without narrowing the following quote', async () => {
  const main = document.querySelector('main')!;
  main.querySelector('section')!.innerHTML = `
    <style>.contents { display: contents }</style>
    <div class="max-w-[var(--x-timeline-max-width,600px)]"><ul><li data-index="0"><div><article>
      <div id="attachment" style="aspect-ratio:1"><div class="contents">
        <div id="inner" style="aspect-ratio:1 / 1"><div>
          <img src="https://pbs.twimg.com/tweet_video_thumb/poster.jpg"><button>GIF</button>
        </div></div>
      </div></div>
      <div data-slot="embedded-tweet-frame" role="link" data-href="/Bob/status/202"><article>Quote</article></div>
    </article></div></li></ul></div>`;
  const frame = main.querySelector<HTMLElement>('#attachment')!;
  const inner = main.querySelector<HTMLElement>('#inner')!;
  const quote = main.querySelector<HTMLElement>('[data-slot="embedded-tweet-frame"]')!;
  vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 800));
  for (const element of [frame, inner]) {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 566, 566));
  }
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  try {
    await repository.setPreference('rightSidebarVisible', false);
    expect(frame.style.maxWidth).toBe('min(100%, 566px)');
    inner.querySelector('img')!.replaceWith(document.createElement('video'));
    manager.sync();
    expect(frame.style.maxWidth).toBe('min(100%, 566px)');
    expect(inner.style.maxWidth).toBe('');
    expect(quote.style.maxWidth).toBe('');

    const wrapper = inner.parentElement!;
    wrapper.style.display = 'block';
    manager.sync();
    expect(frame.style.maxWidth).toBe('');
    expect(inner.style.maxWidth).toBe('min(100%, 566px)');

    // A wrapper that also owns the quoted post is no longer just the GIF.
    wrapper.style.removeProperty('display');
    inner.after(quote);
    manager.sync();
    expect(frame.style.maxWidth).toBe('');
    expect(inner.style.maxWidth).toBe('min(100%, 566px)');
  } finally {
    manager.destroy();
  }
});

it('caps the native height of a semantic carousel while letting the strip and slides use the available space', async () => {
  const main = document.querySelector('main')!;
  const post = main.querySelector('article')!;
  post.innerHTML = semanticCarousel;
  const spacer = post.querySelector<HTMLElement>('#carousel-spacer')!;
  const original = spacer.style.cssText;
  vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 800));
  vi.spyOn(spacer, 'getBoundingClientRect').mockImplementation(() =>
    new DOMRect(0, 0, 518, main.style.width === '600px' ? 385 : 1008));
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  await repository.setPreference('leftNavigationExpanded', false);
  expect(spacer.style.paddingBottom).toContain('385px');
  expect(spacer.style.maxWidth).toBe('none');
  for (const slide of spacer.querySelectorAll<HTMLElement>('.slide')) expect(slide.style.maxWidth).toBe('');
  manager.sync();
  await repository.setPreference('leftNavigationExpanded', true);
  expect(spacer.style.cssText).toBe(original);
  manager.destroy();
});

it('fills the centered grid track for each collapsed sidebar combination and restores native sizing', async () => {
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  vi.spyOn(document.body, 'clientWidth', 'get').mockReturnValue(1585);
  const page = document.querySelector<HTMLElement>('#page')!;
  const columns = document.querySelector<HTMLElement>('#columns')!;
  const main = columns.querySelector('main')!;
  function expectExpandedMain() {
    expect(main.style.width).toBe('100%');
    expect(main.style.maxWidth).toBe('none');
    expect(main.style.marginInline).toBe('auto');
  }
  manager.sync();
  expect(main.style.maxWidth).toBe('600px');
  expect(page.style.minWidth).toBe('');
  await repository.setPreference('leftNavigationExpanded', false);
  expectExpandedMain();
  expect(page.style.minWidth).toBe('calc(100% - 152.5px)');
  expect(page.style.marginInlineStart).toBe('0px');
  expect(page.style.marginInlineEnd).toBe('auto');
  expect(columns.style.gridTemplateColumns).toContain('152.5px');
  await repository.setPreference('rightSidebarVisible', false);
  expectExpandedMain();
  expect(page.style.minWidth).toBe('100%');
  expect(document.documentElement).toHaveAttribute('data-te-left-navigation-collapsed');
  expect(columns.style.gridTemplateColumns).toBe('minmax(0, 1fr) 80px');
  expect(document.querySelector('[data-twitter-enhancement-left-layout-control]')?.shadowRoot?.querySelector('button')).toHaveAccessibleName('展开左侧导航');
  const rightControl = document.querySelector<HTMLElement>('[data-twitter-enhancement-right-layout-control]')!;
  expect(rightControl.parentElement).toBe(document.body);
  expect(rightControl.style.position).toBe('fixed');
  expect(rightControl.shadowRoot?.querySelector('button')).toHaveAccessibleName('显示右侧栏');
  await repository.setPreference('leftNavigationExpanded', true);
  expectExpandedMain();
  expect(page.style.minWidth).toBe('calc(100% - 152.5px)');
  expect(page.style.marginInlineStart).toBe('auto');
  expect(page.style.marginInlineEnd).toBe('0px');
  await repository.setPreference('rightSidebarVisible', true);
  expect(page.style.minWidth).toBe('');
  expect(page.style.marginInline).toBe('auto');
  expect(document.documentElement).not.toHaveAttribute('data-te-left-navigation-collapsed');
  expect(columns.style.gridTemplateColumns).toBe('');
  expect(main.style.maxWidth).toBe('600px');
  expect(main.style.getPropertyPriority('width')).toBe('');
  await repository.setPreference('rightSidebarVisible', false);
  manager.destroy();
  expect(main.style.width).toBe('100%');
  expect(main.style.maxWidth).toBe('600px');
  expect(columns.style.gridTemplateColumns).toBe('');
  expect(page.style.minWidth).toBe('');
});

it('uses the saved wide start while storage is pending and merges changes received during that read', async () => {
  const read = Promise.withResolvers<InterfaceLayoutPreference>();
  const subscribe = vi.fn((_listener: InterfaceLayoutListener) => () => {});
  const manager = createXInterfaceLayoutManager({
    getPreference: () => read.promise, setPreference: vi.fn(), subscribe,
  });
  const html = document.documentElement;
  const main = document.querySelector('main')!;
  const sidebar = document.querySelector('aside')!;
  try {
    html.setAttribute('data-te-initial-wide-layout', '');
    manager.sync();
    expect(html).toHaveAttribute('data-te-left-navigation-collapsed');
    expect(main.style.maxWidth).toBe('none');
    expect(sidebar.style.width).toBe('0px');
    expect(html).not.toHaveAttribute('data-te-initial-wide-layout');

    subscribe.mock.calls[0]![0]({ leftNavigationExpanded: true });
    read.resolve({ leftNavigationExpanded: false, rightSidebarVisible: true });
    await read.promise;
    expect(html).not.toHaveAttribute('data-te-left-navigation-collapsed');
    expect(sidebar.style.width).toBe('');
    // A stale registration cannot override settings that have already loaded.
    html.setAttribute('data-te-initial-wide-layout', '');
    manager.sync();
    expect(html).not.toHaveAttribute('data-te-left-navigation-collapsed');
  } finally {
    manager.destroy();
  }
});

it('waits for the native grid stylesheet before measuring first-frame media', async () => {
  const grid = document.getElementById('columns')!;
  grid.style.display = 'block';
  const main = grid.querySelector('main')!;
  const post = main.querySelector('article')!;
  post.innerHTML = semanticCards;
  const card = document.getElementById('article-card')!;
  vi.spyOn(main, 'getBoundingClientRect').mockImplementation(() =>
    new DOMRect(0, 0, grid.style.display === 'grid' ? 600 : 1443, 800));
  const measure = vi.spyOn(card, 'getBoundingClientRect').mockImplementation(() =>
    new DOMRect(0, 0, main.style.width === '600px' ? 518 : 1409, 300));
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  try {
    await repository.setPreference('rightSidebarVisible', false);
    expect(measure).not.toHaveBeenCalled();
    grid.style.display = 'grid';
    manager.sync();
    expect(main.style.maxWidth).toBe('none');
    expect(card.style.maxWidth).toBe('min(100%, 518px)');
  } finally {
    manager.destroy();
  }
});

it('keeps a replacement rail collapsed before the next scan and releases it on expand or destroy', async () => {
  const stylesheet = document.createElement('style');
  stylesheet.textContent = '#rail { --x-sidebar-open: 1; }';
  document.head.append(stylesheet);
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  await repository.setPreference('leftNavigationExpanded', false);
  const manager = createXInterfaceLayoutManager(repository);
  const root = document.documentElement;
  const currentRailState = () => getComputedStyle(document.getElementById('rail')!).getPropertyValue('--x-sidebar-open').trim();
  try {
    await vi.waitFor(() => expect(root).toHaveAttribute('data-te-left-navigation-collapsed'));
    expect(currentRailState()).toBe('0');
    const row = document.getElementById('page-row')!;
    document.getElementById('rail')!.remove();
    manager.sync();
    row.insertAdjacentHTML('afterbegin', '<div id="rail"><div data-rail-overflow></div></div>');
    expect(currentRailState()).toBe('0');
    manager.sync();
    expect(document.getElementById('page')!.style.minWidth).not.toBe('');
    const overflow = row.querySelector('[data-rail-overflow]')!;
    overflow.innerHTML = '<nav><a href="/home">主页</a></nav>';
    manager.sync();
    expect(overflow.querySelector('[data-twitter-enhancement-left-layout-control]')?.shadowRoot?.querySelector('button')).toHaveAccessibleName('展开左侧导航');
    await repository.setPreference('leftNavigationExpanded', true);
    expect(currentRailState()).toBe('1');
    await repository.setPreference('leftNavigationExpanded', false);
  } finally {
    manager.destroy();
    stylesheet.remove();
  }
  expect(root).not.toHaveAttribute('data-te-left-navigation-collapsed');
});

it('widens the replacement timeline on navigation between bookmarks, likes, profiles and conversations', async () => {
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  const section = document.querySelector('main section')!;
  let previous = section.querySelector<HTMLElement>('[id^="urt:"]')!;
  await repository.setPreference('rightSidebarVisible', false);
  try {
    for (const id of ['urt:bookmarks', 'urt:likes:123', 'urt:profile:Alice', 'urt:conversation:101']) {
      section.innerHTML = `<div style="display:contents"><div id="${id}" style="max-width:600px!important"><ul>
        <li data-index="0"><div><article>Post<div id="urt:embedded"><ul></ul></div></article></div></li>
        <li data-index="1"><div role="link" data-href="/Bob/status/202"><article>Reply</article></div></li>
      </ul></div></div>`;
      manager.sync();
      const feed = document.getElementById(id)!;
      expect(feed.style.maxWidth).toBe('none');
      expect(feed.style.width).toBe('100%');
      expect(document.getElementById('urt:embedded')!.style.width).toBe('');
      expect(previous).not.toHaveAttribute('data-twitter-enhancement-layout');
      previous = feed;
    }
    await repository.setPreference('rightSidebarVisible', true);
    expect(previous.style.maxWidth).toBe('600px');
    expect(previous.style.getPropertyPriority('max-width')).toBe('important');
    expect(previous.style.width).toBe('');
  } finally {
    manager.destroy();
  }
});

it.each(['aria-hidden', 'inert'])('keeps the feed wide while a photo menu makes the page %s', async (attribute) => {
  const page = document.getElementById('page')!;
  const feed = page.querySelector<HTMLElement>('main section ul')!.parentElement!;
  feed.style.maxWidth = '600px';
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const layout = createXInterfaceLayoutManager(repository);
  try {
    await repository.setPreference('rightSidebarVisible', false);
    expect(feed.style.maxWidth).toBe('none');

    page.setAttribute(attribute, attribute === 'aria-hidden' ? 'true' : '');
    page.insertAdjacentHTML('afterend', '<div role="menu"><button role="menuitem">复制照片链接</button></div>');
    layout.sync();
    expect(feed.style.maxWidth).toBe('none');
    expect(findXRepostTimelineTarget(document, home)).toBeNull();

    document.querySelector('[role="menu"]')!.remove();
    page.removeAttribute(attribute);
    layout.sync();
    expect(feed.style.maxWidth).toBe('none');
    expect(findXRepostTimelineTarget(document, home)?.timeline).toBe(feed.firstElementChild);
    await repository.setPreference('rightSidebarVisible', true);
    expect(feed.style.maxWidth).toBe('600px');
  } finally {
    layout.destroy();
  }
});

it('widens the capped home feed outside the virtual list positioner while rows are recycled', async () => {
  const section = document.querySelector('main section')!;
  section.innerHTML = `<div class="w-full mx-auto max-w-[var(--x-timeline-max-width,600px)]" style="max-width:600px!important">
    <div style="overflow-anchor:none;position:relative"><ul>
      <li data-index="0"><div role="article" data-href="/Alice/status/101"><article>Post</article></div></li>
    </ul></div></div>`;
  const list = section.querySelector('ul')!;
  const positioner = list.parentElement!;
  const wrapper = positioner.parentElement!;
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const layout = createXInterfaceLayoutManager(repository);
  try {
    await repository.setPreference('rightSidebarVisible', false);
    expect(wrapper.style.maxWidth).toBe('none');
    expect(wrapper.style.width).toBe('100%');
    expect(positioner.style.width).toBe('');
    expect(positioner.style.position).toBe('relative');

    list.replaceChildren();
    layout.sync();
    expect(wrapper.style.maxWidth).toBe('none');
    expect(findXRepostTimelineTarget(document, home)?.timeline).toBe(list);
    await repository.setPreference('rightSidebarVisible', true);
    expect(wrapper.style.maxWidth).toBe('600px');
    expect(wrapper.style.getPropertyPriority('max-width')).toBe('important');
    expect(wrapper.style.width).toBe('');
  } finally {
    layout.destroy();
  }
});

it('widens the active anonymous feed without resizing a quoted list, sidebar or hidden feed', async () => {
  const section = document.querySelector('main section')!;
  const wrapper = section.querySelector<HTMLElement>('ul')!.parentElement!;
  wrapper.removeAttribute('id');
  wrapper.style.setProperty('max-width', '600px', 'important');
  const decoy = '<section aria-labelledby="other"><div class="max-w-[var(--x-timeline-max-width,600px)]"><ul></ul></div></section>';
  section.insertAdjacentHTML('beforebegin', `<aside>${decoy}</aside><div aria-hidden="true">${decoy}</div>`);
  section.insertAdjacentHTML('beforebegin', `<div class="max-w-[var(--x-timeline-max-width,600px)]">
    <section aria-labelledby="other"><div><ul></ul></div></section></div>`);
  section.querySelector('article')!.insertAdjacentHTML('beforeend', decoy);
  expect(findXRepostTimelineTarget(document, home)?.timeline).toBe(wrapper.firstElementChild);
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const layout = createXInterfaceLayoutManager(repository);
  try {
    await repository.setPreference('rightSidebarVisible', false);
    expect(wrapper.style.maxWidth).toBe('none');
    expect(document.querySelectorAll('[data-twitter-enhancement-layout="right-timeline-content"]')).toHaveLength(1);
    await repository.setPreference('rightSidebarVisible', true);
    expect(wrapper.style.maxWidth).toBe('600px');
    expect(wrapper.style.getPropertyPriority('max-width')).toBe('important');
  } finally {
    layout.destroy();
  }
});

it('binds profile controls to the matching header and limits filtering to the posts route', () => {
  const section = document.querySelector('main section')!;
  const list = section.querySelector('ul')!;
  list.parentElement!.removeAttribute('id');
  const header = '<div id="identity"><span><h1>Alice <img alt="🌙"></h1></span><span><span>@Alice</span></span></div>';
  section.querySelector('article')!.insertAdjacentHTML('afterbegin', header.replace('id="identity"', ''));
  const profile = new URL('https://x.com/Alice');
  const profileNote = (url: URL) => findXNoteSurfaceTargets(document, url).find(t => t.surface === 'profile');
  expect(profileNote(profile)).toBeUndefined();
  expect(findXRepostTimelineTarget(document, profile)).toBeNull();
  section.insertAdjacentHTML('beforebegin', header);
  expect(profileNote(profile)).toMatchObject({ anchor: document.querySelector('#identity'), handle: 'alice', displayName: 'Alice 🌙' });
  expect(findXRepostTimelineTarget(document, profile)).toMatchObject({ timeline: list, controlAnchor: section, surface: 'profile' });
  const replies = new URL('https://x.com/Alice/with_replies');
  expect(profileNote(replies)?.handle).toBe('alice');
  for (const url of [replies, new URL('https://x.com/Bob'), new URL('https://x.com/explore')]) {
    expect(findXRepostTimelineTarget(document, url)).toBeNull();
  }
  expect(profileNote(new URL('https://x.com/Bob'))).toBeUndefined();
});

it('limits the focused post video without narrowing its author, text or metadata', async () => {
  const main = document.querySelector('main')!;
  main.querySelector('section')!.innerHTML = `<div id="urt:conversation:101"><ul><li data-index="0">
    <div><article><div><div id="post-body"><header>Alice</header><p>Post</p>
      <div><div id="attachment" style="aspect-ratio:4 / 3">
        <div data-press-control style="aspect-ratio:4 / 3"><video></video></div>
      </div></div><time>Today</time></div><div role="group"><button>Reply</button></div></div></article></div>
  </li></ul></div>`;
  const attachment = document.getElementById('attachment')!;
  const body = document.getElementById('post-body')!;
  vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 800));
  for (const element of [body, attachment]) {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 566, 400));
  }
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  try {
    await repository.setPreference('rightSidebarVisible', false);
    expect(attachment.style.maxWidth).toBe('min(100%, 566px)');
    expect(body.style.maxWidth).toBe('');
  } finally {
    manager.destroy();
  }
});

it('uses the current desktop cap on resize and releases the page when X switches to mobile', async () => {
  const repository = new LocalInterfaceLayoutPreferenceRepository(new FakeExtensionLocalStorage());
  const manager = createXInterfaceLayoutManager(repository);
  const viewport = vi.spyOn(document.body, 'clientWidth', 'get').mockReturnValue(1585);
  const page = document.querySelector<HTMLElement>('#page')!;
  const columns = document.querySelector<HTMLElement>('#columns')!;
  const sidebar = columns.querySelector('aside')!;
  manager.sync();
  await repository.setPreference('leftNavigationExpanded', false);
  viewport.mockReturnValue(1100);
  page.style.maxWidth = '1024px';
  manager.sync();
  expect(page.style.minWidth).toBe('calc(100% - 38px)');
  expect(columns.style.gridTemplateColumns).toContain('38px');
  sidebar.style.display = 'none';
  manager.sync();
  expect(page.style.minWidth).toBe('');
  expect(page.style.maxWidth).toBe('1024px');
  expect(columns.style.gridTemplateColumns).toBe('');
  expect(document.querySelector('[data-twitter-enhancement-right-layout-control]')).toBeNull();
  manager.destroy();
});

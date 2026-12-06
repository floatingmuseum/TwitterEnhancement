import repostPlaceholderStyles from '../../../entrypoints/twitter.content/repost-placeholder.css?inline';
import {
  DEFAULT_LIST_REPOST_PREFERENCES,
  type HiddenRepostDisplayMode,
  watchRepostPreferences,
  type ListRepostPreferenceRepository,
  type ListRepostPreferences,
} from '../../features/list-reposts/list-repost-preference';
import { isPromotedTweetArticle } from './promoted-tweet';
import { findProfileTarget } from './dom-adapter';
import {
  findConversationTimeline, findSectionTimelineLists, findVirtualTimelineList,
  getConversationTweetId, getXListId, timelineFeedId,
} from './virtual-timeline';
import { frameIdentity, POST_FRAME_SELECTOR } from './post-frame';
import { isDarkXPage } from './theme';
import { applyRepostAttributionStyle, findRepostAttribution, type RepostAttribution } from './repost-attribution';
import { createReposterSwitch, placeReposterSwitch } from './reposter-switch';
import { alignRepostPlaceholder } from './repost-placeholder-layout';

export type XRepostTimelineSurface = 'home' | 'list' | 'profile' | 'conversation';
export type XRepostTimelineControlPlacement = 'append' | 'before';

export interface XRepostTimelineTarget {
  controlAnchor: HTMLElement | null;
  controlPlacement: XRepostTimelineControlPlacement;
  timeline: HTMLElement;
  routeKey: string;
  surface: XRepostTimelineSurface;
}

export interface MountedXRepostTimelineControl {
  updateAppearance(): void;
  isConnected?(): boolean;
  destroy(): void;
}

export type MountXRepostTimelineControl = (
  target: XRepostTimelineTarget,
) => MountedXRepostTimelineControl | null;

interface InlineDisplayState {
  value: string;
  priority: string;
}

interface HiddenArticleState extends InlineDisplayState {
  container: HTMLElement;
  mode: HiddenRepostDisplayMode;
  kind: HiddenArticleKind;
  placeholderHost: HTMLElement | null;
}

type HiddenArticleKind = 'plain-repost' | 'promoted-tweet';

const PROFILE_HANDLE_PATTERN = /^[a-z0-9_]{1,15}$/i;

export { getXListId };

function linkTargetsListSubroute(
  link: HTMLAnchorElement,
  listId: string,
  subroute: 'members' | 'followers',
): boolean {
  try {
    const pathname = new URL(link.getAttribute('href') ?? '', 'https://x.com').pathname;
    return (
      pathname.endsWith(`/lists/${listId}/${subroute}`) ||
      pathname.endsWith(`/list/${listId}/${subroute}`)
    );
  } catch {
    return false;
  }
}

function lowestCommonAncestor(
  left: HTMLElement,
  right: HTMLElement,
): HTMLElement | null {
  const rightAncestors = new Set<HTMLElement>();
  let cursor: HTMLElement | null = right;
  while (cursor) {
    rightAncestors.add(cursor);
    cursor = cursor.parentElement;
  }

  cursor = left;
  while (cursor) {
    if (rightAncestors.has(cursor)) {
      return cursor;
    }
    cursor = cursor.parentElement;
  }

  return null;
}

function findXListHeaderControlAnchor(
  primaryColumn: HTMLElement,
  listId: string,
): HTMLElement | null {
  const links = Array.from(primaryColumn.querySelectorAll<HTMLAnchorElement>('a[href]'));
  const membersLink = links.find((link) =>
    linkTargetsListSubroute(link, listId, 'members'),
  );
  const followersLink = links.find((link) =>
    linkTargetsListSubroute(link, listId, 'followers'),
  );
  if (!membersLink || !followersLink) {
    return null;
  }

  return lowestCommonAncestor(membersLink, followersLink)?.parentElement ?? null;
}

interface XRepostTimelineRoute {
  key: string;
  surface: XRepostTimelineSurface;
  focusedTweetId?: string;
}

function getXRepostTimelineRoute(url: URL): XRepostTimelineRoute | null {
  if (/^\/home\/?$/i.test(url.pathname)) {
    return { key: 'home', surface: 'home' };
  }

  const listId = getXListId(url);
  if (listId) {
    return { key: `list:${listId}`, surface: 'list' };
  }

  const focusedTweetId = getConversationTweetId(url);
  if (focusedTweetId) {
    return { key: `conversation:${focusedTweetId}`, surface: 'conversation', focusedTweetId };
  }

  const segments = url.pathname.split('/').filter(Boolean);
  const profileHandle = segments.length === 1 ? segments[0] : undefined;
  if (profileHandle && PROFILE_HANDLE_PATTERN.test(profileHandle)) {
    return {
      key: `profile:${profileHandle.toLowerCase()}`,
      surface: 'profile',
    };
  }

  return null;
}

export function findXRepostTimelineTarget(
  root: ParentNode = document,
  url: URL = new URL(window.location.href),
): XRepostTimelineTarget | null {
  const route = getXRepostTimelineRoute(url);
  if (!route) {
    return null;
  }

  if (route.surface === 'conversation') {
    const timeline = findConversationTimeline(root);
    return timeline && {
      timeline, surface: route.surface, routeKey: route.key,
      controlAnchor: null, controlPlacement: 'before',
    };
  }

  let virtualList: HTMLElement | null;
  if (route.surface === 'profile') {
    const profile = findProfileTarget(root, url);
    if (!profile) return null;
    const main = profile.anchor.closest('main, [data-testid="primaryColumn"]');
    virtualList = main
      ? findSectionTimelineLists(main).find(list => list.closest('section[aria-labelledby]')) ?? null
      : null;
  } else {
    virtualList = findVirtualTimelineList(root, url);
  }
  if (virtualList) {
    const feed = virtualList.parentElement;
    const listAnchor = feed?.matches('[id^="urt:"]') ? feed : virtualList;
    return {
      controlAnchor: route.surface === 'list' ? listAnchor : virtualList.closest('section[aria-labelledby]'),
      controlPlacement: 'before',
      timeline: virtualList,
      routeKey: route.key,
      surface: route.surface,
    };
  }

  const primaryColumn = root.querySelector<HTMLElement>('[data-testid="primaryColumn"]');
  if (!primaryColumn) {
    return null;
  }

  const article = primaryColumn.querySelector<HTMLElement>('article');
  const articleCell = article?.closest<HTMLElement>('[data-testid="cellInnerDiv"]');
  const timeline = articleCell?.parentElement;

  if (!articleCell || !timeline) {
    return null;
  }

  const listId = route.surface === 'list' ? getXListId(url) : null;
  const timelineRegion = timeline.closest<HTMLElement>('[role="region"]');
  const controlAnchor = listId
    ? findXListHeaderControlAnchor(primaryColumn, listId)
    : timelineRegion;
  const controlPlacement: XRepostTimelineControlPlacement = listId
    ? 'append'
    : 'before';

  return {
    controlAnchor,
    controlPlacement,
    timeline,
    routeKey: route.key,
    surface: route.surface,
  };
}

export function isPlainRepostArticle(article: HTMLElement): boolean {
  return findRepostAttribution(article) !== null;
}

function shouldHidePromotedTweet(
  article: HTMLElement,
  focusedTweetId?: string,
): boolean {
  if (focusedTweetId) {
    // On the semantic detail page the focused post has no clickable frame.
    // Legacy replies carry their own status permalink inside the article.
    const id = article.closest('li[data-index]')
      ? frameIdentity(article.parentElement)?.tweetId
      : extractTweetId(article);
    return !!id && id !== focusedTweetId;
  }
  return true;
}

class TimelineArticleVisibilityController {
  private readonly hiddenArticles = new Map<HTMLElement, HiddenArticleState>();
  private readonly expansions = new Map<string, { ids: Set<string>; articles: WeakSet<HTMLElement> }>();
  private readonly switches = new Map<HTMLElement, { host: HTMLElement; handle: string; allowed: boolean }>();

  private readonly layouts = new WeakMap<Element, {
    width: number; viewport: number; marker: HTMLElement; source: string; typography: string;
  }>();
  private readonly layoutObserver: ResizeObserver | undefined;
  private layoutFrame?: number;

  constructor(private readonly repository: ListRepostPreferenceRepository, syncVisibility: () => void) {
    if (typeof ResizeObserver !== 'undefined') {
      this.layoutObserver = new ResizeObserver(entries => {
        if (this.layoutFrame !== undefined) return;
        const widthChanged = entries.some(({ target, contentRect }) => contentRect.width > 0 &&
          Math.round(contentRect.width) !== this.layouts.get(target)?.width);
        if (widthChanged) {
          // Measuring can change the placeholder height. Write outside the observer's delivery cycle.
          this.layoutFrame = requestAnimationFrame(() => {
            this.layoutFrame = undefined;
            syncVisibility();
          });
        }
      });
    }
  }

  sync(timeline: HTMLElement, preferences: ListRepostPreferences, focusedTweetId?: string): void {
    for (const handle of this.expansions.keys()) {
      if (preferences.allowedReposters.has(handle)) this.expansions.delete(handle);
    }
    for (const article of this.hiddenArticles.keys()) {
      if (!timeline.contains(article) || article.parentElement?.closest('article')) this.restore(article);
    }
    for (const article of this.switches.keys()) {
      if (!timeline.contains(article) || article.parentElement?.closest('article')) this.removeSwitch(article);
    }

    for (const article of timeline.querySelectorAll<HTMLElement>('article')) {
      if (article.parentElement?.closest('article')) continue;
      const promoted = isPromotedTweetArticle(article);
      if (promoted || focusedTweetId) {
        this.removeSwitch(article);
        if (promoted && preferences.hideAds && shouldHidePromotedTweet(article, focusedTweetId)) {
          this.hide(article, 'hidden', 'promoted-tweet');
        } else {
          this.restore(article);
        }
        continue;
      }

      const attribution = findRepostAttribution(article);
      const handle = attribution?.handle;
      const allowed = !!handle && preferences.allowedReposters.has(handle);
      let revealButton: HTMLElement | null = null;
      const mode = preferences.hiddenRepostDisplayMode;
      if (attribution && !preferences.showReposts && !allowed && !this.isTemporarilyExpanded(article, handle)) {
        const label = handle
          ? `${attribution.source} 的转贴已收起 · 仅展开这条`
          : `一条来自 ${attribution.source} 的转贴已被收起，点击可还原`;
        const placeholder = this.hide(article, mode, 'plain-repost', label, attribution);
        if (placeholder) {
          revealButton = placeholder.shadowRoot?.querySelector('button') ?? null;
        }
      } else {
        this.restore(article);
      }
      if (attribution && handle && (allowed || mode !== 'hidden')) {
        this.syncSwitch(article, attribution, handle, allowed, revealButton);
      } else {
        this.removeSwitch(article);
      }
    }
  }

  restoreAll(): void {
    if (this.layoutFrame !== undefined) {
      cancelAnimationFrame(this.layoutFrame);
      this.layoutFrame = undefined;
    }
    for (const article of this.switches.keys()) this.removeSwitch(article);
    for (const article of [...this.hiddenArticles.keys()]) {
      this.restore(article);
    }
  }

  resetSession(): void {
    this.restoreAll();
    this.expansions.clear();
  }

  private removeSwitch(article: HTMLElement): void {
    this.switches.get(article)?.host.remove();
    this.switches.delete(article);
  }

  private syncSwitch(
    article: HTMLElement, attribution: RepostAttribution, handle: string, allowed: boolean,
    revealButton: HTMLElement | null,
  ): void {
    let control = this.switches.get(article);
    if (!control || control.handle !== handle || control.allowed !== allowed) {
      this.removeSwitch(article);
      control = { host: createReposterSwitch(article, handle, allowed, this.repository), handle, allowed };
      this.switches.set(article, control);
    }
    placeReposterSwitch(control.host, article, attribution, revealButton);
    control.host.dataset.teTheme = isDarkXPage() ? 'dark' : 'light';
  }

  private hide(
    article: HTMLElement,
    mode: HiddenRepostDisplayMode,
    kind: HiddenArticleKind,
    label?: string,
    attribution?: RepostAttribution,
  ): HTMLElement | null {
    let state = this.hiddenArticles.get(article);
    const frame = article.parentElement;
    const isVirtualRowWrapper = frame?.parentElement?.matches('li[data-index]') &&
      frame.childElementCount === 1 && frame.tagName === 'DIV';
    const container = frame && (isVirtualRowWrapper || (frame.matches(POST_FRAME_SELECTOR) && frameIdentity(frame)))
      ? frame : article;
    if (state && state.container !== container) {
      this.restore(article);
      state = undefined;
    }
    if (!state) {
      state = {
        container,
        value: container.style.getPropertyValue('display'),
        priority: container.style.getPropertyPriority('display'),
        mode,
        kind,
        placeholderHost: null,
      };
      this.hiddenArticles.set(article, state);
    }

    if (state.mode !== mode || state.kind !== kind) {
      this.removePlaceholder(state.placeholderHost);
      state.placeholderHost = null;
      state.mode = mode;
      state.kind = kind;
    }

    if (mode !== 'hidden' && (!state.placeholderHost || state.placeholderHost.nextElementSibling !== container)) {
      this.removePlaceholder(state.placeholderHost);
      state.placeholderHost = this.createPlaceholder(article, container, mode);
    }
    if (state.placeholderHost) {
      state.placeholderHost.dataset.teTheme = isDarkXPage() ? 'dark' : 'light';
      if (label) this.updatePlaceholderLabel(state.placeholderHost, label);
      if (attribution) this.syncPlaceholderLayout(state.placeholderHost, article, state, attribution);
    }

    delete article.dataset.twitterEnhancementHiddenPlainRepost;
    delete article.dataset.twitterEnhancementHiddenPromotedTweet;
    if (kind === 'promoted-tweet') {
      article.dataset.twitterEnhancementHiddenPromotedTweet = mode;
    } else {
      article.dataset.twitterEnhancementHiddenPlainRepost = mode;
    }
    container.style.setProperty('display', 'none', 'important');
    container.toggleAttribute('data-te-fully-hidden', mode === 'hidden');
    return state.placeholderHost;
  }

  private syncPlaceholderLayout(
    host: HTMLElement, article: HTMLElement, state: HiddenArticleState, attribution: RepostAttribution,
  ): void {
    applyRepostAttributionStyle(host, attribution.marker);
    const width = host.clientWidth;
    const viewport = window.innerWidth;
    const typography = host.style.font + ' ' + host.style.letterSpacing;
    const cached = this.layouts.get(host);
    if (!width || (cached?.width === width && cached.viewport === viewport && cached.marker === attribution.marker &&
      cached.source === attribution.source && cached.typography === typography)) return;

    // Measure with the switch at its expanded position, including on the first
    // visit when the default fully-hidden preference may already have run.
    const { container } = state;
    container.style.setProperty('display', state.value, state.priority);
    container.removeAttribute('data-te-fully-hidden');
    let switchHost: HTMLElement | undefined;
    if (attribution.handle) {
      this.syncSwitch(article, attribution, attribution.handle, false, null);
      switchHost = this.switches.get(article)?.host;
    }
    const aligned = alignRepostPlaceholder(host, container, article, attribution, switchHost);
    host.toggleAttribute('data-te-aligned', aligned);
    this.layouts.set(host, { width, viewport, marker: attribution.marker, source: attribution.source, typography });
  }

  private createPlaceholder(
    article: HTMLElement,
    container: HTMLElement,
    mode: Exclude<HiddenRepostDisplayMode, 'hidden'>,
  ): HTMLElement | null {
    if (!article.parentElement) {
      return null;
    }

    const host = document.createElement('div');
    host.dataset.twitterEnhancementRepostPlaceholder = mode;
    host.dataset.teTheme = isDarkXPage() ? 'dark' : 'light';
    const shadowRoot = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = repostPlaceholderStyles;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `te-repost-placeholder te-repost-placeholder--${
      mode === 'divider' ? 'divider' : 'context'
    }`;

    const content = document.createElement('span');
    content.className = 'te-repost-placeholder__content';
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('class', 'te-repost-placeholder__icon');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const iconPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    iconPath.setAttribute(
      'd',
      'M4.75 3.79 9.353 8.09 8.33 9.186 5.5 6.546V15A2.5 2.5 0 0 0 8 17.5h3V19H8a4 4 0 0 1-4-4V6.546L1.169 9.186.147 8.09 4.75 3.79Zm14.5 16.42-4.603-4.3 1.022-1.096 2.831 2.64V9A2.5 2.5 0 0 0 16 6.5h-3V5h3a4 4 0 0 1 4 4v8.454l2.831-2.64 1.022 1.096-4.603 4.3Z',
    );
    icon.append(iconPath);
    const labelElement = document.createElement('span');
    labelElement.className = 'te-repost-placeholder__label';
    content.append(icon, labelElement);
    button.append(content);
    const bottomEdge = document.createElement('span');
    bottomEdge.className = 'te-repost-placeholder__bottom-edge';
    bottomEdge.setAttribute('aria-hidden', 'true');
    shadowRoot.append(style, button, bottomEdge);

    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const handle = findRepostAttribution(article)?.handle ?? '';
      let group = this.expansions.get(handle);
      if (!group) {
        group = { ids: new Set(), articles: new WeakSet() };
        this.expansions.set(handle, group);
      }
      const id = extractTweetId(article);
      if (id) group.ids.add(id);
      else group.articles.add(article);
      this.restore(article);
    });

    container.insertAdjacentElement('beforebegin', host);
    this.layoutObserver?.observe(host);
    return host;
  }

  private removePlaceholder(host: HTMLElement | null): void {
    if (!host) return;
    this.layoutObserver?.unobserve(host);
    host.remove();
  }

  private updatePlaceholderLabel(
    host: HTMLElement,
    label: string,
  ): void {
    const button = host.shadowRoot?.querySelector<HTMLButtonElement>('button');
    const labelElement = host.shadowRoot?.querySelector<HTMLElement>(
      '.te-repost-placeholder__label',
    );
    if (button && button.title !== label) {
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    if (labelElement && labelElement.textContent !== label) {
      labelElement.textContent = label;
    }
  }

  private isTemporarilyExpanded(article: HTMLElement, handle?: string | null): boolean {
    const group = this.expansions.get(handle ?? '');
    if (!group) return false;
    const tweetId = extractTweetId(article);
    return tweetId
      ? group.ids.has(tweetId)
      : group.articles.has(article);
  }

  private restore(article: HTMLElement): void {
    const previous = this.hiddenArticles.get(article);
    if (!previous) {
      return;
    }

    this.removePlaceholder(previous.placeholderHost);
    previous.container.removeAttribute('data-te-fully-hidden');
    previous.container.style.removeProperty('display');
    if (previous.value) {
      previous.container.style.setProperty('display', previous.value, previous.priority);
    }
    delete article.dataset.twitterEnhancementHiddenPlainRepost;
    delete article.dataset.twitterEnhancementHiddenPromotedTweet;
    this.hiddenArticles.delete(article);
  }
}

function extractTweetId(article: HTMLElement): string | null {
  const framed = frameIdentity(article.closest(POST_FRAME_SELECTOR));
  if (framed) return framed.tweetId;
  for (const link of article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')) {
    if (link.closest('article') !== article) {
      continue;
    }
    const contentContainer = link.parentElement?.closest(
      '[data-testid="tweetText"], [data-testid="quoteTweet"], [data-testid="card.wrapper"], [role="link"]',
    );
    if (contentContainer && article.contains(contentContainer)) {
      continue;
    }
    try {
      const match = new URL(link.getAttribute('href') ?? '', 'https://x.com').pathname.match(
        /^\/[a-z0-9_]+\/status\/(\d+)/i,
      );
      if (match?.[1]) {
        return match[1];
      }
    } catch {
      // Keep looking for another canonical status link.
    }
  }
  return null;
}

export interface XRepostTimelineManager {
  sync(root?: ParentNode, url?: URL): void;
  destroy(): void;
}

export function createXRepostTimelineManager(
  mount: MountXRepostTimelineControl,
  repository: ListRepostPreferenceRepository,
): XRepostTimelineManager {
  const visibility = new TimelineArticleVisibilityController(repository, syncVisibility);
  let currentTimeline: HTMLElement | null = null;
  let currentFeedId: string | undefined;
  let currentRoute: XRepostTimelineRoute | null = null;
  let mounted: MountedXRepostTimelineControl | null = null;
  let preferences: ListRepostPreferences = {
    ...DEFAULT_LIST_REPOST_PREFERENCES,
  };

  function syncVisibility() {
    if (currentTimeline) {
      visibility.sync(currentTimeline, preferences, currentRoute?.focusedTweetId);
    }
  }

  const unsubscribe = watchRepostPreferences(repository, next => {
    preferences = next;
    syncVisibility();
  });

  function sync(
    root: ParentNode = document,
    url: URL = new URL(window.location.href),
  ) {
    const route = getXRepostTimelineRoute(url);
    if (!route) {
      mounted?.destroy();
      mounted = null;
      currentTimeline = null;
      currentRoute = null;
      visibility.resetSession();
      return;
    }

    if (currentRoute && currentRoute.key !== route.key) {
      mounted?.destroy();
      mounted = null;
      currentTimeline = null;
      visibility.resetSession();
    }
    currentRoute = route;

    const target = findXRepostTimelineTarget(root, url);
    if (target) {
      const feedId = target.surface === 'home' ? timelineFeedId(target.timeline) : undefined;
      const timelineChanged =
        currentTimeline !== null && (currentTimeline !== target.timeline || currentFeedId !== feedId);
      if (timelineChanged) {
        mounted?.destroy();
        mounted = null;
        visibility.resetSession();
      }

      if (mounted?.isConnected?.() === false) {
        mounted?.destroy();
        mounted = null;
      }

      if (!mounted && target.controlAnchor) {
        mounted = mount(target);
      } else if (mounted) {
        mounted.updateAppearance();
      }

      currentTimeline = target.timeline;
      currentFeedId = feedId;
      syncVisibility();
      return;
    }

    if (mounted?.isConnected?.() === false) {
      mounted?.destroy();
      mounted = null;
    }

    if (currentTimeline && !currentTimeline.isConnected) {
      currentTimeline = null;
      visibility.restoreAll();
    }

    syncVisibility();
  }

  function destroy() {
    unsubscribe();
    mounted?.destroy();
    mounted = null;
    currentTimeline = null;
    currentRoute = null;
    visibility.resetSession();
  }

  return { sync, destroy };
}

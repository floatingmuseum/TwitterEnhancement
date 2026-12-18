import { POST_FRAME_SELECTOR } from './post-frame';

const TIMELINE_WIDTH_WRAPPER = '[class*="--x-timeline-max-width"]';
export const TIMELINE_WRAPPER = `:is([id^="urt:"], ${TIMELINE_WIDTH_WRAPPER})`;
const NON_FEED_ANCESTOR = 'article, li, aside, nav, dialog, [role="dialog"], [hidden]';
const INACTIVE_ANCESTOR = '[inert], [aria-hidden="true"]';
const OUTSIDE_FEED = `${NON_FEED_ANCESTOR}, ${INACTIVE_ANCESTOR}`;
const LIST_ROUTE_PATTERNS = [
  /^\/i\/lists\/(\d+)\/?$/,
  /^\/[a-z0-9_]+\/lists\/(\d+)\/?$/i,
  /^\/i\/user\/\d+\/list\/(\d+)\/?$/,
];

export function getXListId(url: Pick<URL, 'pathname'>): string | null {
  for (const pattern of LIST_ROUTE_PATTERNS) {
    const match = pattern.exec(url.pathname);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function getConversationTweetId(url: Pick<URL, 'pathname'>): string | undefined {
  return /^\/(?:[a-z0-9_]{1,15}|i\/web)\/status\/(\d+)\/?$/i.exec(url.pathname)?.[1];
}

export function findConversationTimeline(root: ParentNode): HTMLElement | null {
  const main = root.querySelector('main');
  if (!main) return null;
  const list = findSectionTimelineLists(main).find(list => list.closest('section[aria-labelledby]'));
  if (list) return list;
  const cells = main.querySelectorAll<HTMLElement>(
    '[data-testid="primaryColumn"] section[aria-labelledby] [data-testid="cellInnerDiv"]',
  );
  return Array.from(cells).find(cell => !cell.closest(OUTSIDE_FEED))?.parentElement ?? null;
}

// X can insert a positioning container between the width cap and the virtual list.
export function findTimelineWidthWrapper(list: Element): HTMLElement | null {
  const wrapper = list.parentElement?.closest<HTMLElement>(TIMELINE_WIDTH_WRAPPER);
  return wrapper && list.closest('section')?.contains(wrapper) ? wrapper : null;
}

export function findSectionTimelineLists(root: ParentNode, purpose: 'interaction' | 'layout' = 'interaction'): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('section ul')).filter(list => {
    if (list.closest(NON_FEED_ANCESTOR)) return false;
    // A photo menu makes the whole column inactive while it is still visible.
    // An inactive tab inside that column is still excluded from layout.
    const inactive = list.closest(INACTIVE_ANCESTOR);
    if (inactive && (purpose === 'interaction' || !inactive.contains(root))) return false;
    // Both wrapper variants identify an empty list while X recycles its rows.
    if (list.parentElement?.matches('[id^="urt:"]') || findTimelineWidthWrapper(list)) return true;
    return list.closest('section[aria-labelledby]') !== null &&
      list.querySelector(`:scope > li[data-index] > ${POST_FRAME_SELECTOR} > article`) !== null;
  });
}

export function findVirtualTimelineList(root: ParentNode, url: Pick<URL, 'pathname'>): HTMLElement | null {
  function visibleList(selector: string) {
    return Array.from(root.querySelectorAll<HTMLElement>(selector)).find(list => !list.closest(OUTSIDE_FEED));
  }
  const isHome = /^\/home\/?$/i.test(url.pathname);
  const id = getXListId(url);
  if (!isHome && !id) return null;
  const named = isHome
    ? 'main section[aria-labelledby] [id^="urt:home:"] > ul'
    : `main [id="urt:list:${id}"] > ul`;
  const sectionList = visibleList(named) ?? findSectionTimelineLists(root).find(list =>
    list.closest('main section[aria-labelledby]') && !list.parentElement?.id.startsWith('urt:'),
  );
  if (sectionList || isHome) return sectionList ?? null;
  return visibleList('main ul:has(> li[data-index] article)') ?? null;
}

// Home tabs share /home, including pinned lists. Keep state tied to the
// selected feed when the host reuses its anonymous UL or rebuilds it on Back.
export function timelineFeedId(list: Element | null | undefined): string | undefined {
  const id = list?.closest('[id^="urt:"]')?.id;
  if (!list || id) return id;
  const tabList = list.closest('main')?.querySelector('[data-pinned-timeline]')?.closest('[role="tablist"]');
  const selected = tabList?.querySelector('[role="tab"][aria-selected="true"]');
  const tab = selected?.getAttribute('data-pinned-timeline') || selected?.textContent?.trim();
  return tab ? `home-tab:${tab}` : undefined;
}

export function hasNewTimelinePosts(records: MutationRecord[]): boolean {
  let list: HTMLElement | null | undefined;
  function belongsToTimeline(element: Element) {
    const row = element.closest('li[data-index]');
    if (!row?.parentElement) return false;
    if (list === undefined) {
      list = getConversationTweetId(location)
        ? findConversationTimeline(document) : findVirtualTimelineList(document, location);
    }
    return row.parentElement === list;
  }
  return records.some(({ attributeName, target, addedNodes }) => {
    if (attributeName === 'data-href') {
      return target instanceof Element && target.matches(POST_FRAME_SELECTOR) && belongsToTimeline(target);
    }
    // Extension controls inserted inside an existing article do not remount the post.
    return Array.from(addedNodes).some(node => {
      if (!(node instanceof Element)) return false;
      if (node.matches('article')) return belongsToTimeline(node);
      return Array.from(node.querySelectorAll('article')).some(belongsToTimeline);
    });
  });
}

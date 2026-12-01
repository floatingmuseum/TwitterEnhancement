import { identityText, tweetLinkHandle } from './dom-adapter';

export interface RepostAttribution {
  anchor: HTMLElement;
  marker: HTMLElement;
  handle: string | null;
  source: string;
}

export function firstAttributionText(marker: HTMLElement): Node | null {
  const walker = document.createTreeWalker(marker, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim() && node.parentElement instanceof HTMLElement) return node;
  }
  return null;
}

export function applyRepostAttributionStyle(host: HTMLElement, marker: HTMLElement): void {
  const style = getComputedStyle(firstAttributionText(marker)?.parentElement ?? marker);
  for (const key of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'color'] as const) {
    if (host.style[key] !== style[key]) host.style[key] = style[key];
  }
}

export function findRepostAttribution(article: HTMLElement): RepostAttribution | null {
  if (!article.matches('article')) return null;
  let marker = article.querySelector<HTMLElement>('[data-testid="socialContext"]');
  const embedded = marker?.closest('[data-testid="quoteTweet"], [data-testid="tweetText"], [role="link"]:not(a), a[href*="/status/"]');
  if (!marker || marker.closest('article') !== article || (embedded && article.contains(embedded))) {
    // The semantic layout places the attribution above the original author's nested article.
    const row = article.firstElementChild;
    if (!row?.querySelector(':scope > span [data-icon="icon-repost-fill"]')) return null;
    marker = row.querySelector(':scope > div > a[href]');
  }
  if (!marker) return null;
  const text = identityText(marker).trim();
  if (!/(?:\bReposted\b|(?:已)?转(?:帖|贴)(?:了)?)/iu.test(text)) return null;
  const link = marker.closest<HTMLAnchorElement>('a[href]') ?? marker.querySelector<HTMLAnchorElement>('a[href]');
  const handle = link && article.contains(link) ? tweetLinkHandle(link, 'profile') : null;
  const name = text.replace(/\s*(?:Reposted|(?:已)?转(?:帖|贴)(?:了)?)\s*$/iu, '').trim();
  const username = handle ? `@${handle}` : '';
  let source = name || username || '某用户';
  if (name && username && name.split(/\s+/).at(-1)?.toLowerCase() !== username) {
    source = `${name} ${username}`;
  }
  return {
    anchor: link && !marker.contains(link) ? link : marker,
    marker,
    handle,
    source,
  };
}

import styles from '../../../entrypoints/twitter.content/repost-placeholder.css?inline';
import type { ListRepostPreferenceRepository } from '../../features/list-reposts/list-repost-preference';
import { applyRepostAttributionStyle, findRepostAttribution, type RepostAttribution } from './repost-attribution';

// Walk only through the attribution wrappers and its leading repost icon.
// The first ancestor shared with the post body must keep its native layout.
export function attributionRow(article: HTMLElement, anchor: HTMLElement): HTMLElement | null {
  let branch = anchor;
  while (branch.parentElement && branch.parentElement !== article) {
    const parent = branch.parentElement;
    const siblings = Array.from(parent.children).filter(el => el !== branch && !el.hasAttribute('data-te-reposter-switch'));
    if (siblings.length) {
      const icon = branch.previousElementSibling;
      if (siblings.length !== 1 || !icon || !(icon.matches('svg') || icon.querySelector('svg')) || icon.textContent?.trim()) break;
    }
    branch = parent;
  }
  return branch !== anchor ? branch : null;
}

export function placeReposterSwitch(
  host: HTMLElement,
  article: HTMLElement,
  attribution: RepostAttribution,
  revealButton: HTMLElement | null,
): void {
  if (revealButton) {
    if (host.hasAttribute('data-te-reposter-placement')) {
      delete host.dataset.teReposterPlacement;
      host.removeAttribute('style');
    }
    if (revealButton.nextElementSibling !== host) revealButton.after(host);
    return;
  }

  const { anchor, marker } = attribution;
  const row = attributionRow(article, anchor);
  if (row) {
    if (host.dataset.teReposterPlacement !== 'row') host.dataset.teReposterPlacement = 'row';
    if (row.lastElementChild !== host) row.append(host);
  } else {
    // Some legacy posts place the source link directly beside the post body.
    if (host.dataset.teReposterPlacement !== 'before-source') host.dataset.teReposterPlacement = 'before-source';
    if (anchor.previousElementSibling !== host) anchor.before(host);
    const parentStyle = getComputedStyle(anchor.parentElement!);
    const stacked = parentStyle.display.includes('grid') ||
      (parentStyle.display.includes('flex') && parentStyle.flexDirection === 'column');
    const gap = stacked && parentStyle.rowGap !== 'normal' ? parentStyle.rowGap : '0px';
    if (host.style.getPropertyValue('--te-source-gap') !== gap) host.style.setProperty('--te-source-gap', gap);
  }
  applyRepostAttributionStyle(host, marker);
}

export function createReposterSwitch(
  article: HTMLElement,
  handle: string,
  allowed: boolean,
  repository: ListRepostPreferenceRepository,
): HTMLElement {
  const host = document.createElement('span');
  host.dataset.teReposterSwitch = handle;
  const root = host.attachShadow({ mode: 'open' });
  const sheet = document.createElement('style');
  sheet.textContent = styles;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'te-reposter-switch';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', String(allowed));
  button.title = `始终显示 @${handle} 的转贴`;
  button.setAttribute('aria-label', button.title);
  button.textContent = '始终显示';
  const error = document.createElement('span');
  error.setAttribute('role', 'alert');
  button.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    if (button.disabled || !host.isConnected || findRepostAttribution(article)?.handle !== handle) return;
    button.disabled = true;
    error.textContent = '';
    try {
      await repository.setReposterAllowed(handle, !allowed);
    } catch {
      error.textContent = '保存失败，请重试';
    } finally {
      button.disabled = false;
    }
  });
  root.append(sheet, button, error);
  return host;
}

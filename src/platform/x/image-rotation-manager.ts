import { parseTwitterOriginalImage } from '../../features/image-download/image-download';
import { parseXMediaRoute } from '../../features/media-navigation/media-navigation';
import { mostVisibleMedia } from './media-viewer';
import './image-rotation.css';

const PHOTO = 'img:is([src*="pbs.twimg.com/media/"], [srcset*="pbs.twimg.com/media/"])';
const SLIDE = '[data-testid="swipe-to-dismiss"]';
const DIALOG = 'dialog[open], [role="dialog"], [aria-modal="true"]';
const EXCLUDED = 'article, aside, [hidden], [inert], [aria-hidden="true"], [data-closed], dialog:not([open]), [data-testid="attachments"], [data-testid="videoPlayer"], [data-testid="card.wrapper"]';
const PANE_BOUNDARY = `article, aside, header, footer, nav, [role="toolbar"], button, [role="button"], video, ${PHOTO}`;

function findPhotoPane(image: HTMLImageElement, viewer: HTMLElement) {
  const slide = image.closest<HTMLElement>(SLIDE);
  if (slide) return slide;

  // Keep the photo in its own column or slide when the viewer also shows replies or controls.
  const wrapper = image.closest('picture')?.parentElement ?? image.parentElement;
  if (!wrapper || !viewer.contains(wrapper)) return null;
  let pane: HTMLElement = wrapper;
  while (pane !== viewer && pane.parentElement) {
    const parent: HTMLElement = pane.parentElement;
    const hasOtherContent = Array.from(parent.children).some(sibling =>
      sibling !== pane && !sibling.matches('.te-photo-rotation') &&
      (sibling.matches(PANE_BOUNDARY) || sibling.querySelector(PANE_BOUNDARY)),
    );
    if (hasOtherContent) break;
    pane = parent;
  }
  return pane;
}

function findViewerPhoto(root: ParentNode, url: URL) {
  const route = parseXMediaRoute(url);
  if (route?.kind === 'video') return null;
  const photoRoute = route?.kind === 'photo';
  const visiblePhoto = (selector: string) => mostVisibleMedia(
    Array.from(root.querySelectorAll<HTMLImageElement>(selector)).filter(image =>
      !image.hidden && !image.parentElement?.closest(EXCLUDED) &&
      image.checkVisibility?.({ visibilityProperty: true }) !== false &&
      !image.closest('a[data-engagement-action="media"], [role="listitem"] a[href*="/photo/"]'),
    ),
  );
  const image = visiblePhoto(`:is(${DIALOG}, ${SLIDE}) ${PHOTO}`) ?? (photoRoute ? visiblePhoto(PHOTO) : null);
  if (!image) return null;
  let viewer = image.closest<HTMLElement>(`${SLIDE}, ${DIALOG}`);
  if (!viewer && photoRoute) {
    // Standalone photo routes can render a fullscreen layer without a dialog role.
    for (let parent = image.parentElement; parent; parent = parent.parentElement) {
      if (parent.matches('main, [role="main"], [data-base-ui-portal], body') || getComputedStyle(parent).position === 'fixed') {
        viewer = parent;
        break;
      }
    }
  }
  if (!viewer || (!photoRoute && !viewer.matches(SLIDE) && viewer.querySelector('[contenteditable="true"], textarea'))) return null;
  const pane = findPhotoPane(image, viewer);
  const src = image.srcset ? image.currentSrc || image.src : image.src;
  return pane && src ? { pane, image, src } : null;
}

function mountRotation(pane: HTMLElement, image: HTMLImageElement, src: string) {
  const layer = document.createElement('div');
  layer.className = 'te-photo-rotation';
  const photo = document.createElement('div');
  photo.className = 'te-photo-rotation__photo';
  photo.setAttribute('aria-hidden', 'true');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'te-photo-rotation__button';
  button.title = '顺时针旋转 90°';
  button.setAttribute('aria-label', button.title);
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 4v6h-6M20 10a8 8 0 1 0 0 5"/></svg>';
  layer.append(photo, button);
  if (['', 'static'].includes(getComputedStyle(pane).position)) pane.dataset.tePhotoPane = '';
  pane.append(layer);

  let turns = 0;
  function render() {
    image.toggleAttribute('data-te-rotated-source', turns !== 0);
    layer.dataset.turns = String(turns);
    photo.style.backgroundImage = turns ? `url(${JSON.stringify(src)})` : '';
  }
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick']) {
    button.addEventListener(type, event => event.stopPropagation(), options);
  }
  for (const type of ['keydown', 'keyup'] as const) {
    button.addEventListener(type, event => {
      if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
    }, options);
  }
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    turns = (turns + 1) % 4;
    render();
  }, options);

  return {
    layer,
    updateSource(next: string) {
      if (src === next) return;
      // Responsive images may switch CDN sizes while the same photo is rotated.
      const previousId = parseTwitterOriginalImage(src)?.id;
      if (!previousId || previousId !== parseTwitterOriginalImage(next)?.id) turns = 0;
      src = next;
      render();
    },
    destroy() {
      listeners.abort();
      layer.remove();
      delete image.dataset.teRotatedSource;
      delete pane.dataset.tePhotoPane;
    },
  };
}

export function createXImageRotationManager() {
  let current: {
    pane: HTMLElement;
    image: HTMLImageElement;
    path: string;
    mounted: ReturnType<typeof mountRotation>;
  } | null = null;

  function destroy() {
    current?.mounted.destroy();
    current = null;
  }

  function sync(root: ParentNode = document, url = new URL(location.href)) {
    const target = findViewerPhoto(root, url);
    if (current && target && current.image === target.image && current.pane === target.pane &&
        current.path === url.pathname && current.mounted.layer.parentElement === target.pane) {
      current.mounted.updateSource(target.src);
      return;
    }
    destroy();
    if (target) {
      const { pane, image, src } = target;
      current = { pane, image, path: url.pathname, mounted: mountRotation(pane, image, src) };
    }
  }
  return { sync, destroy };
}

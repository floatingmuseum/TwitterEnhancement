import { firstAttributionText, type RepostAttribution } from './repost-attribution';
import { attributionRow } from './reposter-switch';

function firstGlyphRect(text: Node): DOMRect {
  const range = document.createRange();
  const start = Math.max(0, text.textContent?.search(/\S/) ?? 0);
  range.setStart(text, start);
  range.setEnd(text, Math.min(start + 1, text.textContent?.length ?? 0));
  return range.getBoundingClientRect();
}

// Read the actual expanded layout. Offsets are relative to the post, so scrolling
// a virtual list does not invalidate them. Keep only the attribution band's height.
export function alignRepostPlaceholder(
  host: HTMLElement, container: HTMLElement, article: HTMLElement,
  attribution: RepostAttribution, switchHost?: HTMLElement,
): boolean {
  const row = attributionRow(article, attribution.anchor) ?? attribution.anchor;
  const rowBox = row.getBoundingClientRect();
  const text = firstAttributionText(attribution.marker);
  const label = host.shadowRoot?.querySelector<HTMLElement>('.te-repost-placeholder__label');
  if (!rowBox.height || !text || !label?.firstChild) return false;

  const hostBox = host.getBoundingClientRect();
  const containerBox = container.getBoundingClientRect();
  const glyph = firstGlyphRect(text);
  const labelInset = firstGlyphRect(label.firstChild).top - label.getBoundingClientRect().top;
  const iconElement = row.querySelector('svg[data-icon="icon-repost-fill"]') ?? row.querySelector('svg');
  const icon = iconElement?.getBoundingClientRect();
  const toggle = switchHost?.shadowRoot?.querySelector('button')?.getBoundingClientRect();
  const marginTop = parseFloat(getComputedStyle(container).marginTop) || 0;
  const originY = containerBox.top - marginTop;
  let height = rowBox.bottom - originY;
  for (let node: HTMLElement | null = row; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    height += parseFloat(style.marginBottom) || 0;
    if (node !== row) {
      height += (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0);
    }
    if (node === container) break;
  }
  const values = {
    height,
    'text-left': glyph.left - hostBox.left,
    'text-top': glyph.top - originY - labelInset,
    'text-right': hostBox.right - (toggle ? toggle.left - 8 : rowBox.right),
    'icon-left': icon ? icon.left - hostBox.left : 0,
    'icon-top': icon ? icon.top - originY : 0,
    'icon-width': icon?.width ?? 0,
    'icon-height': icon?.height ?? 0,
    'switch-right': hostBox.right - (toggle?.right ?? rowBox.right),
    'switch-top': (toggle?.top ?? rowBox.top) - originY,
  };
  for (const [name, px] of Object.entries(values)) {
    host.style.setProperty(`--te-row-${name}`, `${px}px`);
  }
  return true;
}

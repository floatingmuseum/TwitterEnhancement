import { createXImageRotationManager } from '../src/platform/x/image-rotation-manager';

const photo = '<img src="https://pbs.twimg.com/media/One.jpg" alt="照片">';
const url = (path: string) => new URL(path, 'https://x.com');
const first = url('/alice/status/12/photo/1');
const button = () => document.querySelector<HTMLButtonElement>('.te-photo-rotation__button');

describe('photo viewer rotation', () => {
  let manager: ReturnType<typeof createXImageRotationManager>;
  beforeEach(() => {
    document.body.innerHTML = '';
    manager = createXImageRotationManager();
  });
  afterEach(() => manager.destroy());

  it('rotates clockwise through four orientations and keeps native click handlers idle', () => {
    document.body.innerHTML = `<div role="dialog"><div data-testid="swipe-to-dismiss">
      <div role="img"><div style="background-image: url(https://pbs.twimg.com/media/One.jpg)"></div>${photo}</div>
    </div></div>`;
    const nativeClick = vi.fn();
    document.querySelector('[role="dialog"]')!.addEventListener('click', nativeClick);
    manager.sync(document, first);
    const control = button()!;
    const layer = control.parentElement!;
    const image = document.querySelector('img')!;
    expect(control).toHaveAccessibleName('顺时针旋转 90°');
    for (const turns of [1, 2, 3, 0]) {
      control.click();
      manager.sync(document, first);
      expect(button()).toBe(control);
      expect(layer.dataset.turns).toBe(String(turns));
      expect(image.hasAttribute('data-te-rotated-source')).toBe(turns !== 0);
    }
    expect(nativeClick).not.toHaveBeenCalled();
    expect(image.src).toBe('https://pbs.twimg.com/media/One.jpg');
  });

  it('uses the photo pane independently of the replies and repairs a removed control', () => {
    document.body.innerHTML = `<dialog open><section id="pane"><div>${photo}</div></section>
      <aside><article>${photo}</article></aside></dialog>`;
    manager.sync(document, first);
    const pane = document.querySelector('#pane')!;
    expect(button()?.parentElement?.parentElement).toBe(pane);
    const originalButton = button()!;
    originalButton.click();
    manager.sync(document, first);
    expect(button()).toBe(originalButton);
    expect(pane.querySelector('img')).toHaveAttribute('data-te-rotated-source');
    expect(document.querySelector('aside img')).not.toHaveAttribute('data-te-rotated-source');
    originalButton.parentElement!.remove();
    manager.sync(document, first);
    expect(button()).not.toBe(originalButton);
    expect(pane.querySelector('img')).not.toHaveAttribute('data-te-rotated-source');
  });

  it('selects the onscreen carousel photo when adjacent slides are preloaded', () => {
    document.body.innerHTML = `<div role="dialog"><div data-testid="swipe-to-dismiss">${photo}</div>
      <div data-testid="swipe-to-dismiss">${photo}</div></div>`;
    const [previous, active] = document.querySelectorAll('img');
    vi.spyOn(previous!, 'getBoundingClientRect').mockReturnValue(new DOMRect(-600, 0, 600, 400));
    vi.spyOn(active!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 400));
    manager.sync(document, url('/alice/status/12/photo/2'));
    button()!.click();
    expect(active).toHaveAttribute('data-te-rotated-source');
    expect(previous).not.toHaveAttribute('data-te-rotated-source');
    expect(document.querySelectorAll('.te-photo-rotation')).toHaveLength(1);
  });

  it('keeps the rotation and focused control when a responsive image changes resolution', () => {
    document.body.innerHTML = `<dialog open>${photo}</dialog>`;
    const image = document.querySelector('img')!;
    image.srcset = 'https://pbs.twimg.com/media/One?format=jpg&name=small 480w, https://pbs.twimg.com/media/One?format=jpg&name=large 1200w';
    let size = 'small';
    Object.defineProperty(image, 'currentSrc', { get: () => `https://pbs.twimg.com/media/One?format=jpg&name=${size}` });
    manager.sync(document, first);
    button()!.focus();
    button()!.click();
    size = 'large';
    manager.sync(document, first);
    expect(button()).toHaveFocus();
    expect(button()!.parentElement).toHaveAttribute('data-turns', '1');
    expect(document.querySelector<HTMLElement>('.te-photo-rotation__photo')!.style.backgroundImage).toContain('name=large');
  });

  it('resets on recycled images, photo navigation, close and shutdown', () => {
    document.body.innerHTML = `<main style="position:fixed">${photo}</main>`;
    const image = document.querySelector('img')!;
    manager.sync(document, first);
    button()!.click();
    image.src = 'https://pbs.twimg.com/media/Two.jpg';
    manager.sync(document, first);
    expect(image).not.toHaveAttribute('data-te-rotated-source');
    button()!.click();
    expect(document.querySelector<HTMLElement>('.te-photo-rotation__photo')!.style.backgroundImage).toContain('Two.jpg');
    manager.sync(document, url('/alice/status/12/photo/2'));
    expect(image).not.toHaveAttribute('data-te-rotated-source');
    button()!.click();
    manager.sync(document, url('/home'));
    expect(button()).toBeNull();
    expect(image).not.toHaveAttribute('data-te-rotated-source');
    manager.sync(document, first);
    button()!.click();
    manager.destroy();
    expect(button()).toBeNull();
    expect(image).not.toHaveAttribute('data-te-rotated-source');
    expect(document.querySelector('main')!.style.position).toBe('fixed');
  });

  it('recognizes a photo modal that opens in place on the timeline', () => {
    document.body.innerHTML = `<article>${photo}</article><dialog open>${photo}</dialog>`;
    manager.sync(document, url('/home'));
    button()!.click();
    expect(document.querySelector('article img')).not.toHaveAttribute('data-te-rotated-source');
    expect(document.querySelector('dialog img')).toHaveAttribute('data-te-rotated-source');
    document.querySelector('dialog')!.open = false;
    manager.sync(document, url('/home'));
    expect(button()).toBeNull();
    expect(document.querySelector('[data-te-photo-pane], [data-te-rotated-source]')).toBeNull();
  });

  it.each(['/home', '/alice/status/12/photo/1', '/alice/status/12/video/1'])(
    'skips thumbnails, video covers, replies and closed viewers on %s', path => {
      document.body.innerHTML = `<main><article>${photo}</article>
        <div role="listitem"><a href="/alice/status/12/photo/1">${photo}</a></div></main>
        <dialog>${photo}</dialog><div role="dialog" aria-hidden="true">${photo}</div>
        <div role="dialog"><video></video><img src="https://pbs.twimg.com/ext_tw_video_thumb/thumb.jpg">
          <aside><article>${photo}</article></aside></div>`;
      manager.sync(document, url(path));
      expect(button()).toBeNull();
    },
  );
});

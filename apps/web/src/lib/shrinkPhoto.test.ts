import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_UPLOAD_BYTES, shrinkPhoto } from './shrinkPhoto';

const photo = (bytes: number, name = 'IMG_1234.jpg', type = 'image/jpeg') =>
  new File([new Uint8Array(bytes)], name, { type });

function fakeCanvas(blobSizes: number[]) {
  const drawn: { width: number; height: number }[] = [];
  const sizes = [...blobSizes];
  const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    if (tag !== 'canvas') throw new Error(`unexpected ${tag}`);
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => context,
      toBlob: (done: (blob: Blob | null) => void, type: string) => {
        drawn.push({ width: canvas.width, height: canvas.height });
        done(new Blob([new Uint8Array(sizes.shift() ?? 0)], { type }));
      },
    };
    return canvas;
  }) as typeof document.createElement);
  return drawn;
}

describe('making large photos smaller before upload', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sends photos under the limit unchanged', async () => {
    const small = photo(1024);
    expect(await shrinkPhoto(small)).toBe(small);
  });

  it('shrinks a large camera photo to at most 2560 pixels as a JPEG under the limit', async () => {
    const close = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 8160, height: 6120, close }),
    );
    const drawn = fakeCanvas([2 * 1024 * 1024]);

    const result = await shrinkPhoto(photo(12 * 1024 * 1024));

    expect(drawn[0]).toEqual({ width: 2560, height: 1920 });
    expect(result.type).toBe('image/jpeg');
    expect(result.name).toBe('IMG_1234.jpg');
    expect(result.size).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
    expect(close).toHaveBeenCalled();
  });

  it('tries smaller sizes until the photo fits', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 4000, height: 3000, close: vi.fn() }),
    );
    const drawn = fakeCanvas([6 * 1024 * 1024, 4 * 1024 * 1024]);

    const result = await shrinkPhoto(photo(9 * 1024 * 1024, 'scan.png', 'image/png'));

    expect(drawn.map((d) => d.width)).toEqual([2560, 2048]);
    expect(result.name).toBe('scan.jpg');
    expect(result.size).toBe(4 * 1024 * 1024);
  });

  it('returns the original when the browser cannot read the photo', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('cannot decode')));
    const large = photo(7 * 1024 * 1024);
    expect(await shrinkPhoto(large)).toBe(large);
  });
});

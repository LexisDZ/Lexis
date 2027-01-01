/** The learner's own icons: cut to a small square on the device, kept with the records, and sent nowhere. */
import { emptyExtension } from './learning-extension';
import { isIconPicture, type IconPlace } from './icons';
import { localTransaction, readLocalState } from './local-store';

export async function loadIcons(): Promise<Record<string, string>> { return (await readLocalState()).extension?.icons ?? {}; }
/** Without a picture the place gets its usual icon back. */
export function saveIcon(place: IconPlace, picture?: string): Promise<Record<string, string>> {
  if (picture !== undefined && !isIconPicture(picture)) throw Error('这张图片用不了，换一张试试。');
  return localTransaction(true, (state) => {
    const extension = state.extension ?? emptyExtension(), { [place]: _old, ...others } = extension.icons ?? {};
    const icons = picture ? { ...others, [place]: picture } : others;
    state.extension = { ...extension, icons };
    return icons;
  });
}
export function clearIcons(): Promise<void> { return localTransaction(true, (state) => { if (state.extension) { const { icons: _gone, ...rest } = state.extension; state.extension = rest; } }); }

/** The middle square of a picture, `size` points a side. See-through parts stay so. */
export async function squareOf(file: Blob, size: number): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw Error('打不开这张图片，换一张试试。'); }
  const side = Math.min(bitmap.width, bitmap.height), canvas = document.createElement('canvas');
  if (!side) throw Error('打不开这张图片，换一张试试。');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas;
}
export async function iconOf(file: Blob): Promise<string> {
  const canvas = await squareOf(file, 144);
  // Not every browser writes WebP; then it hands back a PNG, which for a photo may be too large.
  for (const data of [canvas.toDataURL('image/webp', .86), canvas.toDataURL('image/jpeg', .84)]) if (isIconPicture(data)) return data;
  throw Error('这张图片太复杂了，换一张试试。');
}
/**
 * For the phone's home screen: the launcher cuts its own shape out of the middle two thirds, so the picture goes there
 * and a larger, blurred copy of it fills the rest.
 */
export async function launcherPicture(file: Blob): Promise<string> {
  const picture = await squareOf(file, 288), canvas = document.createElement('canvas');
  canvas.width = canvas.height = 432;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, 432, 432);
  context.filter = 'blur(18px)';
  context.drawImage(picture, -30, -30, 492, 492);
  context.filter = 'none';
  context.drawImage(picture, 72, 72);
  return canvas.toDataURL('image/png').split(',')[1];
}

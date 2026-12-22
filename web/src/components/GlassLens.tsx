'use client';
import { useEffect, useState } from 'react';

/** In CSS px: how far in from the rim the glass is curved, how far the rim shifts what lies behind it, and how frosted the flat middle is. */
const BEZEL = 16, SHIFT = 13, FROST = 8;

/**
 * Bends the backdrop at the edge of the tab bar, as a thick piece of glass would. CSS can only blur, so an SVG
 * filter moves each pixel by what this map says: red is the horizontal shift, green the vertical, 128 is none.
 * The rim samples from further inside, following the profile of a quarter circle. Blue says how close the rim is:
 * there the glass is clear, while the middle, which carries the labels, is frosted.
 */
function lensMap(width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const image = context.createImageData(width, height);
  const radius = Math.min(width, height) / 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const px = x + .5 - width / 2, py = y + .5 - height / 2;
    const qx = Math.abs(px) - (width / 2 - radius), qy = Math.abs(py) - (height / 2 - radius);
    const cornerX = Math.max(qx, 0), cornerY = Math.max(qy, 0), corner = Math.hypot(cornerX, cornerY);
    const depth = radius - corner - Math.min(Math.max(qx, qy), 0);
    const rim = Math.min(1, Math.max(0, 1 - depth / BEZEL));
    const bend = 1 - Math.sqrt(1 - rim * rim);
    const nx = corner ? cornerX / corner * Math.sign(px) : qx > qy ? Math.sign(px) : 0;
    const ny = corner ? cornerY / corner * Math.sign(py) : qx > qy ? 0 : Math.sign(py);
    const at = (y * width + x) * 4;
    image.data[at] = 128 - nx * bend * 127;
    image.data[at + 1] = 128 - ny * bend * 127;
    image.data[at + 2] = Math.min(1, rim * 1.6) * 255;
    image.data[at + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/** Only Chromium (which includes the Android WebView) applies an SVG filter to the backdrop; others keep the plain blur. */
const canBend = () => /Chrome\//.test(navigator.userAgent) && CSS.supports('backdrop-filter', 'url(#lexis-lens) saturate(180%)');

/** `active` says the target is on the page now; it comes and goes with the screens that carry the tab bar. */
export function GlassLens({ target, active }: { target: string; active: boolean }) {
  const [lens, setLens] = useState<{ width: number; height: number; map: string } | null>(null);
  useEffect(() => {
    if (!active || !canBend()) return;
    const measure = () => {
      const box = document.querySelector<HTMLElement>(target);
      const width = box?.offsetWidth ?? 0, height = box?.offsetHeight ?? 0;
      if (!width || !height) return;
      setLens((now) => now?.width === width && now.height === height ? now : { width, height, map: lensMap(width, height) });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [target, active]);
  useEffect(() => {
    if (!lens?.map) return;
    document.documentElement.dataset.lens = 'on';
    return () => { delete document.documentElement.dataset.lens; };
  }, [lens]);
  if (!lens?.map) return null;
  const { width, height, map } = lens;
  return <svg className="sr-only" aria-hidden="true">
    <filter id="lexis-lens" x="0" y="0" width={width} height={height} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
      <feImage href={map} x="0" y="0" width={width} height={height} preserveAspectRatio="none" result="map" />
      <feGaussianBlur in="SourceGraphic" stdDeviation={FROST} edgeMode="duplicate" result="frosted" />
      <feGaussianBlur in="SourceGraphic" stdDeviation=".6" result="clear" />
      <feDisplacementMap in="clear" in2="map" scale={SHIFT * 2} xChannelSelector="R" yChannelSelector="G" result="bent" />
      <feColorMatrix in="map" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="rim" />
      <feComposite in="bent" in2="rim" operator="in" result="edge" />
      <feMerge><feMergeNode in="frosted" /><feMergeNode in="edge" /></feMerge>
    </filter>
  </svg>;
}

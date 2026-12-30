import { createLoader } from 'ol/source/wms.js';

export const missingMapSource = 'Map source is not registered.';
export const mapLoadError = 'Map background could not be loaded.';

/** @param {import('./types').MapSource} source @param {AbortSignal} [signal] */
export function createMapImageLoader(source, signal) {
  return createLoader({
    url: source.url,
    projection: 'EPSG:3857',
    ratio: 1,
    hidpi: false,
    crossOrigin: 'anonymous',
    params: { VERSION: '1.3.0', FORMAT: 'image/png', LAYERS: source.layers, STYLES: source.styles ?? '' },
    async load(image, url) {
      signal?.throwIfAborted();
      const stop = () => image.removeAttribute('src');
      signal?.addEventListener('abort', stop, { once: true });
      try {
        image.src = url;
        await image.decode();
        return image;
      } catch (error) {
        signal?.throwIfAborted();
        throw new Error(mapLoadError, { cause: error });
      } finally {
        signal?.removeEventListener('abort', stop);
      }
    },
  });
}

/** @param {import('./types').MapSource} source
 * @param {import('./types').MapExtent} extent
 * @param {number} pixelWidth
 * @param {AbortSignal} [signal]
 * @returns {Promise<HTMLImageElement>}
 */
export async function loadMapBackground(source, extent, pixelWidth, signal) {
  const load = createMapImageLoader(source, signal);
  const result = await load(extent, (extent[2] - extent[0]) / pixelWidth, 1);
  return /** @type {HTMLImageElement} */ (result.image);
}

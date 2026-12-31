const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 20_000_000;
const signature = [137, 80, 78, 71, 13, 10, 26, 10];
export const MAX_ATTACHMENTS = 4;

/** @param {Blob} blob */
export async function photoMime(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  if (signature.every((value, i) => bytes[i] === value)) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
}

/** @param {File} file */
export async function validatePhoto(file) {
  if (file.size > MAX_BYTES) throw new Error('Photos must be 8 MB or smaller.');
  const mime = await photoMime(file);
  if (!mime) throw new Error('Attach a valid PNG or JPEG photo.');
  const blob = file.type === mime ? file : new File([file], file.name, { type: mime });
  const image = await createImageBitmap(blob).catch(() => { throw new Error('This photo could not be opened.'); });
  try {
    if (!image.width || !image.height || image.width * image.height > MAX_PIXELS) throw new Error('Photos must be at most 20 megapixels.');
    return { blob, width: image.width, height: image.height };
  } finally {
    image.close();
  }
}

/** @returns {import('./types').PhotoStore} */
export function createSessionPhotoStore() {
  const photos = new Map();
  return {
    async get(id) { return photos.get(id); },
    async putMany(items) { for (const { id, blob } of items) photos.set(id, blob); },
    async removeMany(ids) { for (const id of ids) photos.delete(id); },
  };
}

let database;
function openDatabase() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('ppt-agent-assets', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('photos');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Photo storage is unavailable.'));
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); database = undefined; };
      resolve(request.result);
    };
  }).catch(error => { database = undefined; throw error; });
}

/** @param {string} scope @returns {import('./types').PhotoStore} */
export function createIndexedPhotoStore(scope) {
  async function transact(mode, work) {
    const db = await openDatabase();
    const transaction = db.transaction('photos', mode);
    return new Promise((resolve, reject) => {
      transaction.onabort = () => reject(transaction.error ?? new Error('Photo storage transaction failed.'));
      const request = work(transaction.objectStore('photos'));
      transaction.oncomplete = () => resolve(request?.result);
    });
  }
  return {
    get(id) { return transact('readonly', store => store.get([scope, id])); },
    putMany(items) { return transact('readwrite', store => { for (const { id, blob } of items) store.put(blob, [scope, id]); }); },
    removeMany(ids) { return transact('readwrite', store => { for (const id of ids) store.delete([scope, id]); }); },
  };
}

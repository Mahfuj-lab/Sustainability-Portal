export type FileRestSet = (collectionId: string, docId: string, data: any) => Promise<any>;
export type FileRestGet = (path: string) => Promise<any>;

export interface PersistedFileMetadata {
  fileId: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
  chunkCount: number;
  extractedText?: string;
}

const DB_NAME = 'portal_files_db';
const STORE_NAME = 'files';
export const CLOUD_FILE_CHUNK_SIZE = 700 * 1024;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const openFileDb = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  if (!('indexedDB' in window)) {
    reject(new Error('IndexedDB is unavailable in this browser.'));
    return;
  }
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error('Could not open the local file cache.'));
});

export const cacheFileBlob = async (fileId: string, blob: Blob): Promise<void> => {
  const db = await openFileDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(blob, fileId);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('Could not cache the file locally.'));
    });
  } finally {
    db.close();
  }
};

export const getCachedFileBlob = async (fileId: string): Promise<Blob | null> => {
  const db = await openFileDb();
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(fileId);
      request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => reject(request.error || new Error('Could not read the local file cache.'));
    });
  } finally {
    db.close();
  }
};

export const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => {
  const response = await fetch(dataUrl);
  if (!response.ok) throw new Error('Could not decode the selected file.');
  return response.blob();
};

export const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the file.'));
  reader.onerror = () => reject(reader.error || new Error('Could not read the file.'));
  reader.readAsDataURL(blob);
});

export const saveFileBlob = async (
  fileId: string,
  file: File,
  restSet: FileRestSet,
  extractedText = '',
): Promise<PersistedFileMetadata> => {
  if (file.size > MAX_FILE_SIZE) throw new Error('Files must be 10 MB or smaller.');
  const dataUrl = await blobToDataUrl(file);
  return saveFileDataUrl(fileId, dataUrl, restSet, file.name, file.type, file.size, extractedText);
};

export const saveFileDataUrl = async (
  fileId: string,
  dataUrl: string,
  restSet: FileRestSet,
  fileName: string,
  mimeType: string,
  size: number,
  extractedText = '',
): Promise<PersistedFileMetadata> => {
  if (size > MAX_FILE_SIZE) throw new Error('Files must be 10 MB or smaller.');
  const chunkCount = Math.ceil(dataUrl.length / CLOUD_FILE_CHUNK_SIZE);
  const uploadedAt = new Date().toISOString();
  for (let index = 0; index < chunkCount; index += 1) {
    await restSet('portal_file_blobs', `${fileId}_chunk_${index}`, {
      fileId,
      index,
      chunkCount,
      content: dataUrl.slice(index * CLOUD_FILE_CHUNK_SIZE, (index + 1) * CLOUD_FILE_CHUNK_SIZE),
    });
  }
  try {
    await cacheFileBlob(fileId, await dataUrlToBlob(dataUrl));
  } catch (error) {
    console.warn('The file was saved to cloud storage but could not be cached locally.', error);
  }
  return {
    fileId,
    fileName,
    mimeType: mimeType || 'application/octet-stream',
    size,
    uploadedAt,
    chunkCount,
    ...(extractedText ? { extractedText } : {}),
  };
};

export const loadFileBlob = async (
  metadata: Pick<PersistedFileMetadata, 'fileId' | 'chunkCount' | 'mimeType'>,
  restGet?: FileRestGet,
): Promise<Blob> => {
  const cached = await getCachedFileBlob(metadata.fileId);
  if (cached) return cached;
  if (!restGet) throw new Error('Cloud file storage is unavailable.');
  const chunks = await Promise.all(Array.from({ length: metadata.chunkCount }, (_, index) =>
    restGet(`portal_file_blobs/${metadata.fileId}_chunk_${index}`)));
  const contents = chunks.map(chunk => chunk?.content);
  if (contents.some(content => typeof content !== 'string')) throw new Error('The saved file is incomplete.');
  const blob = await dataUrlToBlob((contents as string[]).join(''));
  try {
    await cacheFileBlob(metadata.fileId, blob);
  } catch (error) {
    console.warn('The downloaded file could not be cached locally.', error);
  }
  return blob;
};

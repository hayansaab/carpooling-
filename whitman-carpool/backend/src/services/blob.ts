// The one public Blob store this app writes to, worked out the same way @vercel/blob
// picks its store. Read lazily, since env is loaded after imports run.
function storeHost(): string | null {
  if (process.env.BLOB_PUBLIC_HOST) return process.env.BLOB_PUBLIC_HOST.toLowerCase();
  let storeId = process.env.BLOB_STORE_ID?.replace(/^store_/, '');
  if (!storeId) storeId = (process.env.BLOB_READ_WRITE_TOKEN ?? '').split('_')[3];
  return storeId ? `${storeId.toLowerCase()}.public.blob.vercel-storage.com` : null;
}

// True only for a file in our own store under `prefix`. Any Vercel Blob store shares the
// same parent domain, so checking the domain alone would accept anyone's uploads.
export function isOwnBlobUrl(url: string, prefix: string): boolean {
  const host = storeHost();
  if (!host) {
    console.error('Blob store host is unknown; set BLOB_PUBLIC_HOST');
    return false;
  }
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === host && u.pathname.startsWith(prefix) && !u.search && !u.hash;
  } catch {
    return false;
  }
}

// Called after each upload so a wrong store host shows up in the logs straight away.
export function checkUploadedUrl(url: string, prefix: string) {
  if (!isOwnBlobUrl(url, prefix)) {
    console.error(`Uploaded photo ${url} doesn't match the expected Blob store; set BLOB_PUBLIC_HOST`);
  }
}

// Bersihkan token sesi lama dari localStorage jika sebelumnya pernah tersimpan
if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem('erapor_auth_token');
  } catch {
    // ignore storage errors
  }
}

const DEFAULT_HEADERS: Record<string, string> = {
  'X-Requested-With': 'erapor-spa',
};

function buildHeaders(extra?: HeadersInit, isJson = false): Headers {
  const headers = new Headers(extra || {});
  for (const [k, v] of Object.entries(DEFAULT_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  if (isJson && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return headers;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  const text = await res.text().catch(() => '');
  if (!text) return fallback;
  try {
    const parsed = JSON.parse(text) as { error?: unknown };
    if (typeof parsed?.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }
  } catch {
    // ignore non-JSON body
  }
  return fallback;
}

function resolveDownloadFilename(res: Response, fallback: string): string {
  const cd = res.headers.get('Content-Disposition') || '';
  const utfMatch = cd.match(/filename\*=UTF-8''([^;]+)/i);
  const plainMatch = cd.match(/filename="?([^";]+)"?/i);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1]);
    } catch {
      return utfMatch[1];
    }
  }
  if (plainMatch?.[1]) return plainMatch[1];
  return fallback;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(blobUrl);
  }, 10000);
}

let unauthorizedHandler: ((message: string) => void) | null = null;

export function setUnauthorizedHandler(handler: ((message: string) => void) | null): void {
  unauthorizedHandler = handler;
}

export function isUnauthorizedError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'status' in err &&
      Number((err as { status?: unknown }).status) === 401
  );
}

function shouldNotifyUnauthorized(url: string): boolean {
  const pathOnly = url.split('?')[0];
  return pathOnly !== '/api/auth/login' && pathOnly !== '/api/auth/me' && pathOnly !== '/api/auth/logout';
}

export async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers = buildHeaders(options.headers, !isFormData);

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers, credentials: 'include' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi ke server terputus.';
    throw new Error(`Koneksi gagal (${msg}). Pastikan server aktif dan coba lagi.`);
  }

  const text = await res.text();
  const contentType = res.headers.get('content-type') || '';
  let data: unknown = null;
  let parsedOk = false;
  if (text) {
    try {
      data = JSON.parse(text);
      parsedOk = true;
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null) || `Permintaan gagal (${res.status})`;
    if (res.status === 401 && shouldNotifyUnauthorized(url) && unauthorizedHandler) {
      unauthorizedHandler(errMsg);
    }
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  if (text && !parsedOk && contentType.toLowerCase().includes('text/html')) {
    throw new Error(
      'Server mengembalikan halaman HTML bukan data JSON. Jika menjalankan mode produksi (npm start), jalankan "npm run build" terlebih dahulu lalu restart server.'
    );
  }

  return data as T;
}

export async function downloadAuthenticatedPdf(fileId: string, filename: string, keep = false): Promise<void> {
  const url = `/api/pdf/download/${encodeURIComponent(fileId)}?name=${encodeURIComponent(filename)}${keep ? '&keep=1' : ''}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: buildHeaders(), credentials: 'include' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi terputus';
    throw new Error(`Gagal mengunduh PDF (${msg}). Silakan coba lagi atau gunakan tombol Cetak via Browser.`);
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Gagal mengunduh file PDF.'));
  }
  triggerBlobDownload(await res.blob(), filename);
}

export async function downloadAuthenticatedZip(fileId: string, filename: string): Promise<void> {
  const url = `/api/transkrip/download-zip/${encodeURIComponent(fileId)}?name=${encodeURIComponent(filename)}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: buildHeaders(), credentials: 'include' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi terputus';
    throw new Error(`Gagal mengunduh ZIP (${msg}). Silakan coba lagi.`);
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Gagal mengunduh file ZIP.'));
  }
  triggerBlobDownload(await res.blob(), filename);
}

export async function downloadWithAuth(url: string, fallbackFilename: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, { headers: buildHeaders(), credentials: 'include' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi terputus';
    throw new Error(`Gagal mengunduh file (${msg}).`);
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Gagal mengunduh file (${res.status}).`));
  }
  triggerBlobDownload(await res.blob(), resolveDownloadFilename(res, fallbackFilename));
}

export async function uploadWithAuth<T>(
  url: string,
  file: File,
  extraFields?: Record<string, string>
): Promise<T> {
  const fd = new FormData();
  fd.append('file', file);
  if (extraFields) {
    for (const [k, v] of Object.entries(extraFields)) {
      if (v !== undefined && v !== null) {
        fd.append(k, v);
      }
    }
  }
  return apiRequest<T>(url, { method: 'POST', body: fd });
}

export async function postDownloadWithAuth(
  url: string,
  body: unknown,
  fallbackFilename: string
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: buildHeaders(undefined, true),
      credentials: 'include',
      body: JSON.stringify(body),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi terputus';
    throw new Error(`Gagal mengunduh file (${msg}).`);
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Gagal mengunduh file (${res.status}).`));
  }
  triggerBlobDownload(await res.blob(), resolveDownloadFilename(res, fallbackFilename));
}

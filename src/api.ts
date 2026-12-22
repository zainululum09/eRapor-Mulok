const AUTH_TOKEN_KEY = 'erapor_auth_token';

function readStoredToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(AUTH_TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

let authToken: string | null = readStoredToken();

export function setAuthToken(token: string | null): void {
  authToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(AUTH_TOKEN_KEY, token);
      } else {
        window.localStorage.removeItem(AUTH_TOKEN_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi ke server terputus.';
    throw new Error(`Koneksi gagal (${msg}). Pastikan server aktif dan coba lagi.`);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null) || `Permintaan gagal (${res.status})`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return data as T;
}

export async function downloadAuthenticatedPdf(fileId: string, filename: string, keep = false): Promise<void> {
  const headers = new Headers();
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const url = `/api/pdf/download/${encodeURIComponent(fileId)}?name=${encodeURIComponent(filename)}${keep ? '&keep=1' : ''}`;
  let res: Response;
  try {
    res = await fetch(url, { headers });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi terputus';
    throw new Error(`Gagal mengunduh PDF (${msg}). Silakan coba lagi atau gunakan tombol Cetak via Browser.`);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let errMsg = 'Gagal mengunduh file PDF.';
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error) errMsg = parsed.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const blob = await res.blob();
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

export async function downloadAuthenticatedZip(fileId: string, filename: string): Promise<void> {
  const headers = new Headers();
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const url = `/api/transkrip/download-zip/${encodeURIComponent(fileId)}?name=${encodeURIComponent(filename)}`;
  let res: Response;
  try {
    res = await fetch(url, { headers });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi terputus';
    throw new Error(`Gagal mengunduh ZIP (${msg}). Silakan coba lagi.`);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let errMsg = 'Gagal mengunduh file ZIP.';
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error) errMsg = parsed.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const blob = await res.blob();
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

export async function downloadWithAuth(url: string, fallbackFilename: string): Promise<void> {
  const headers = new Headers();
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  let res: Response;
  try {
    res = await fetch(url, { headers });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi terputus';
    throw new Error(`Gagal mengunduh file (${msg}).`);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let errMsg = `Gagal mengunduh file (${res.status}).`;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error) errMsg = parsed.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  let filename = fallbackFilename;
  const cd = res.headers.get('Content-Disposition') || '';
  const utfMatch = cd.match(/filename\*=UTF-8''([^;]+)/i);
  const plainMatch = cd.match(/filename="?([^";]+)"?/i);
  if (utfMatch?.[1]) {
    try {
      filename = decodeURIComponent(utfMatch[1]);
    } catch {
      filename = utfMatch[1];
    }
  } else if (plainMatch?.[1]) {
    filename = plainMatch[1];
  }

  const blob = await res.blob();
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
  const headers = new Headers();
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi terputus';
    throw new Error(`Gagal mengunduh file (${msg}).`);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let errMsg = `Gagal mengunduh file (${res.status}).`;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error) errMsg = parsed.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  let filename = fallbackFilename;
  const cd = res.headers.get('Content-Disposition') || '';
  const utfMatch = cd.match(/filename\*=UTF-8''([^;]+)/i);
  const plainMatch = cd.match(/filename="?([^";]+)"?/i);
  if (utfMatch?.[1]) {
    try {
      filename = decodeURIComponent(utfMatch[1]);
    } catch {
      filename = utfMatch[1];
    }
  } else if (plainMatch?.[1]) {
    filename = plainMatch[1];
  }

  const blob = await res.blob();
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

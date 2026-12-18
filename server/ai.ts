import { GoogleGenAI } from '@google/genai';

export class GeminiServiceError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
  }
}

export const GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';

let cachedClient: { apiKey: string; client: GoogleGenAI } | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      503,
      'GEMINI_API_KEY belum dikonfigurasi pada Secrets server (Settings > Secrets atau file .env lokal).'
    );
  }
  if (!cachedClient || cachedClient.apiKey !== apiKey) {
    cachedClient = {
      apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      }),
    };
  }
  return cachedClient.client;
}

export function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const obj = interaction as {
    output_text?: unknown;
    steps?: Array<{
      type?: unknown;
      content?: Array<{ type?: unknown; text?: unknown }>;
    }>;
  };

  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }

  if (Array.isArray(obj.steps)) {
    const parts: string[] = [];
    for (const step of obj.steps) {
      if (step && step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block && block.type === 'text' && typeof block.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
    return parts.join('').trim();
  }

  return '';
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

export function parseGeminiJson<T>(rawText: string, expectedType: 'array' | 'object'): T {
  const cleaned = stripCodeFences(rawText);
  if (!cleaned) {
    throw new GeminiServiceError(502, 'Gemini mengembalikan respons kosong. Silakan coba lagi.');
  }

  const tryParse = (candidate: string): unknown => {
    try {
      return JSON.parse(candidate);
    } catch {
      return undefined;
    }
  };

  let parsed = tryParse(cleaned);

  if (parsed === undefined) {
    const startChar = expectedType === 'array' ? '[' : '{';
    const endChar = expectedType === 'array' ? ']' : '}';
    const firstIdx = cleaned.indexOf(startChar);
    const lastIdx = cleaned.lastIndexOf(endChar);
    if (firstIdx !== -1 && lastIdx > firstIdx) {
      parsed = tryParse(cleaned.slice(firstIdx, lastIdx + 1));
    }
  }

  if (parsed === undefined) {
    const altStart = cleaned.indexOf(expectedType === 'array' ? '{' : '[');
    const altEnd = cleaned.lastIndexOf(expectedType === 'array' ? '}' : ']');
    if (altStart !== -1 && altEnd > altStart) {
      parsed = tryParse(cleaned.slice(altStart, altEnd + 1));
    }
  }

  if (parsed === undefined) {
    throw new GeminiServiceError(502, 'Format respons Gemini tidak valid (bukan JSON). Silakan coba lagi.');
  }

  if (expectedType === 'array') {
    if (Array.isArray(parsed)) {
      return parsed as T;
    }
    if (parsed && typeof parsed === 'object') {
      for (const val of Object.values(parsed as Record<string, unknown>)) {
        if (Array.isArray(val)) {
          return val as T;
        }
      }
    }
    throw new GeminiServiceError(502, 'Format daftar respons Gemini tidak sesuai. Silakan coba lagi.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new GeminiServiceError(502, 'Format objek respons Gemini tidak sesuai. Silakan coba lagi.');
  }

  return parsed as T;
}

function getUpstreamErrorDetails(err: unknown): { status: number; message: string; retryable: boolean } {
  if (err instanceof GeminiServiceError) {
    return {
      status: err.statusCode,
      message: err.message,
      retryable: err.statusCode === 502 || err.statusCode === 503 || err.statusCode === 429,
    };
  }

  const rawMsg = err instanceof Error ? err.message : String(err || 'Kesalahan tidak diketahui');
  const anyErr = err as { status?: number; statusCode?: number; code?: string | number } | null;
  const numericStatus = Number(anyErr?.status || anyErr?.statusCode || 0);
  const lower = rawMsg.toLowerCase();

  if (
    numericStatus === 400 &&
    (lower.includes('api_key_invalid') || lower.includes('api key') || lower.includes('invalid argument'))
  ) {
    return {
      status: 400,
      message: 'API key Gemini tidak valid atau permintaan ditolak. Periksa GEMINI_API_KEY di Settings > Secrets atau .env.',
      retryable: false,
    };
  }

  if (numericStatus === 403 || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      message: 'Akses Gemini ditolak (API key tidak valid/terbatas). Periksa GEMINI_API_KEY di Settings > Secrets atau .env.',
      retryable: false,
    };
  }

  if (numericStatus === 404 || lower.includes('not_found')) {
    return {
      status: 502,
      message: `Model atau endpoint Gemini tidak ditemukan (${GEMINI_TEXT_MODEL}).`,
      retryable: false,
    };
  }

  if (numericStatus === 429 || lower.includes('resource_exhausted') || lower.includes('rate limit') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Batas kuota/rate limit Gemini API tercapai (429). Tunggu beberapa saat atau gunakan kunci API berbayar di Settings > Secrets.',
      retryable: true,
    };
  }

  if (
    numericStatus >= 500 ||
    lower.includes('fetch failed') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('socket') ||
    lower.includes('network') ||
    lower.includes('timeout')
  ) {
    return {
      status: 502,
      message: `Koneksi ke layanan Gemini gagal atau terputus (${rawMsg}). Periksa koneksi internet server.`,
      retryable: true,
    };
  }

  return {
    status: numericStatus >= 400 && numericStatus < 600 ? numericStatus : 502,
    message: rawMsg || 'Gagal memproses permintaan Gemini.',
    retryable: numericStatus === 0,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runGeminiWithRetry<T>(
  label: string,
  operation: (ai: GoogleGenAI) => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  const ai = getGeminiClient();
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation(ai);
    } catch (err) {
      lastError = err;
      const info = getUpstreamErrorDetails(err);
      console.error(`[GEMINI:${label}] Attempt ${attempt}/${maxAttempts} failed (${info.status}):`, info.message);
      if (!info.retryable || attempt >= maxAttempts) {
        throw new GeminiServiceError(info.status, info.message);
      }
      const delayMs = 700 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
      await sleep(delayMs);
    }
  }

  const fallback = getUpstreamErrorDetails(lastError);
  throw new GeminiServiceError(fallback.status, fallback.message);
}

export function getGeminiHttpError(err: unknown, defaultMessage: string): { status: number; message: string } {
  const info = getUpstreamErrorDetails(err);
  return {
    status: info.status || 502,
    message: info.message || defaultMessage,
  };
}

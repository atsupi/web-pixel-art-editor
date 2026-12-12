import type { EncodingFormat, PixelArtData } from '../utils/encoder';

export interface StoredExample extends PixelArtData {
  id: string;
  created_at: string;
}

export class PixelArtApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'PixelArtApiError';
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEncodingFormat(value: unknown): value is EncodingFormat {
  return value === 'hex' || value === 'base64';
}

function isPixelArtData(value: unknown): value is PixelArtData {
  if (!isRecord(value)) return false;

  return (
    typeof value.name === 'string' &&
    typeof value.comment === 'string' &&
    value.width === 32 &&
    value.height === 32 &&
    Array.isArray(value.palette) &&
    value.palette.length === 16 &&
    value.palette.every((color) => typeof color === 'string') &&
    isEncodingFormat(value.encoding) &&
    typeof value.data === 'string'
  );
}

function isStoredExample(value: unknown): value is StoredExample {
  if (!isPixelArtData(value) || !isRecord(value)) return false;
  return typeof value.id === 'string' && typeof value.created_at === 'string';
}

async function parseJsonUnknown(res: Response): Promise<unknown> {
  return res.json();
}

async function extractErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await res.json();
    if (isRecord(body) && typeof body.detail === 'string' && body.detail.trim().length > 0) {
      return body.detail;
    }
  } catch {
    // JSON以外のエラーボディは無視してフォールバックメッセージを使う
  }
  return fallback;
}

export async function generatePixelArt(
  prompt: string,
  fewShotCount = 4,
): Promise<PixelArtData> {
  const res = await fetch('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, few_shot_count: fewShotCount }),
  });

  if (!res.ok) {
    const message = await extractErrorMessage(res, `Generate failed (${res.status})`);
    throw new PixelArtApiError(message, res.status);
  }

  const data = await parseJsonUnknown(res);
  if (!isPixelArtData(data)) {
    throw new PixelArtApiError('Invalid PixelArtData response from server', res.status);
  }
  return data;
}

export async function fetchExamples(): Promise<StoredExample[]> {
  const res = await fetch('/api/examples');
  if (!res.ok) {
    throw new PixelArtApiError(`Failed to fetch examples (${res.status})`, res.status);
  }

  const data = await parseJsonUnknown(res);
  if (!Array.isArray(data) || !data.every(isStoredExample)) {
    throw new PixelArtApiError('Invalid StoredExample[] response from server', res.status);
  }
  return data;
}

export async function saveExample(payload: PixelArtData): Promise<StoredExample> {
  const res = await fetch('/api/examples', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const message = await extractErrorMessage(res, `Save failed (${res.status})`);
    throw new PixelArtApiError(message, res.status);
  }

  const data = await parseJsonUnknown(res);
  if (!isStoredExample(data)) {
    throw new PixelArtApiError('Invalid StoredExample response from server', res.status);
  }
  return data;
}

export async function deleteExample(id: string): Promise<void> {
  const res = await fetch(`/api/examples/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) {
    const message = await extractErrorMessage(res, `Delete failed (${res.status})`);
    throw new PixelArtApiError(message, res.status);
  }
}

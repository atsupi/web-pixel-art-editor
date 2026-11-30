// src/api/pixelArtApi.ts
import type { PixelArtData } from '../utils/encoder';

export interface StoredExample extends PixelArtData {
  id: string;
  created_at: string;
}

export async function generatePixelArt(
  prompt: string,
  fewShotCount = 4
): Promise<PixelArtData> {
  const res = await fetch('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, few_shot_count: fewShotCount }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Generate failed (${res.status})`);
  }
  return res.json();
}

export async function fetchExamples(): Promise<StoredExample[]> {
  const res = await fetch('/api/examples');
  if (!res.ok) throw new Error(`Failed to fetch examples (${res.status})`);
  return res.json();
}

export async function saveExample(payload: PixelArtData): Promise<StoredExample> {
  const res = await fetch('/api/examples', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Save failed (${res.status})`);
  }
  return res.json();
}

export async function deleteExample(id: string): Promise<void> {
  const res = await fetch(`/api/examples/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Delete failed (${res.status})`);
}
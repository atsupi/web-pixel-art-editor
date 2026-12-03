// src/components/PixelThumbnail.tsx
import { useEffect, useRef } from 'react';
import { decodePixels, type EncodingFormat } from '../utils/encoder';

interface PixelThumbnailProps {
  data: string;
  encoding: EncodingFormat;
  palette: string[];
  size?: number;
}

export function PixelThumbnail({
  data,
  encoding,
  palette,
  size = 64,
}: PixelThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    try {
      const pixels = decodePixels(data, encoding);
      for (let i = 0; i < 1024; i++) {
        const x = i % 32;
        const y = Math.floor(i / 32);
        ctx.fillStyle = palette[pixels[i]] || '#000000';
        ctx.fillRect(x, y, 1, 1);
      }
    } catch {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 32, 32);
    }
  }, [data, encoding, palette]);

  return (
    <canvas
      ref={canvasRef}
      width={32}
      height={32}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        imageRendering: 'pixelated',
        border: '1px solid #444',
        display: 'block',
        flexShrink: 0,
      }}
    />
  );
}
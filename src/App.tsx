// src/App.tsx
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  DEFAULT_PALETTE,
  type EncodingFormat,
  type PixelArtData,
  encodePixels,
  decodePixels,
} from './utils/encoder';
import { usePixelHistory } from './hooks/usePixelHistory';

export function App() {
  const { pixels, canUndo, canRedo, commit, undo, redo } = usePixelHistory(
    Array(1024).fill(0)
  );

  // ドラッグ中のリアルタイム描画用バッファ（nullのときは確定済みの pixels を表示）
  const [draftPixels, setDraftPixels] = useState<number[] | null>(null);
  const draftPixelsRef = useRef<number[] | null>(null);
  const isDrawingRef = useRef<boolean>(false);

  const [palette, setPalette] = useState<string[]>(DEFAULT_PALETTE);
  const [selectedColor, setSelectedColor] = useState<number>(8); // 初期選択: 赤
  const [name, setName] = useState<string>('untitled_sprite');
  const [comment, setComment] = useState<string>('');
  const [encoding, setEncoding] = useState<EncodingFormat>('hex');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const displayPixels = draftPixels ?? pixels;

  const startStroke = (index: number) => {
    isDrawingRef.current = true;
    const next = [...pixels];
    next[index] = selectedColor;
    draftPixelsRef.current = next;
    setDraftPixels(next);
  };

  const continueStroke = (index: number) => {
    if (!isDrawingRef.current || !draftPixelsRef.current) return;
    if (draftPixelsRef.current[index] === selectedColor) return;

    const next = [...draftPixelsRef.current];
    next[index] = selectedColor;
    draftPixelsRef.current = next;
    setDraftPixels(next);
  };

  const finishStroke = useCallback(() => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    const finalDraft = draftPixelsRef.current;
    draftPixelsRef.current = null;
    setDraftPixels(null);

    if (finalDraft) {
      commit(finalDraft);
    }
  }, [commit]);

  useEffect(() => {
    window.addEventListener('mouseup', finishStroke);
    return () => {
      window.removeEventListener('mouseup', finishStroke);
    };
  }, [finishStroke]);

  // Phase 3: キーボードショートカット (Ctrl+Z / Cmd+Z / Ctrl+Y / Ctrl+Shift+Z)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Name / Comment などのテキスト入力中はブラウザ標準のテキストUndo/Redoを優先する
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        (document.activeElement as HTMLElement)?.isContentEditable
      ) {
        // ただしラジオボタンやカラーピッカー等（テキスト入力以外）の場合はキャンバスUndoを許可
        if (activeTag === 'input') {
          const inputType = (document.activeElement as HTMLInputElement).type;
          if (['text', 'search', 'url', 'email', 'password', 'number'].includes(inputType)) {
            return;
          }
        } else {
          return;
        }
      }

      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;

      const key = e.key.toLowerCase();

      // Redo: Ctrl+Y または Ctrl+Shift+Z / Cmd+Shift+Z
      if (key === 'y' || (key === 'z' && e.shiftKey)) {
        if (canRedo && !isDrawingRef.current) {
          e.preventDefault();
          redo();
        }
        return;
      }

      // Undo: Ctrl+Z / Cmd+Z (Shiftなし)
      if (key === 'z' && !e.shiftKey) {
        if (canUndo && !isDrawingRef.current) {
          e.preventDefault();
          undo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [canUndo, canRedo, undo, redo]);

  const handlePaletteColorChange = (index: number, newHex: string) => {
    setPalette((prev) => {
      const next = [...prev];
      next[index] = newHex.toUpperCase();
      return next;
    });
  };

  const handleExportJson = () => {
    const payload: PixelArtData = {
      name: name.trim() || 'untitled',
      comment,
      width: 32,
      height: 32,
      palette,
      encoding,
      data: encodePixels(pixels, encoding),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${payload.name}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string) as PixelArtData;
        if (parsed.width !== 32 || parsed.height !== 32 || !Array.isArray(parsed.palette)) {
          throw new Error('Invalid format');
        }
        const decodedPixels = decodePixels(parsed.data, parsed.encoding);
        setName(parsed.name || '');
        setComment(parsed.comment || '');
        setPalette(parsed.palette);
        setEncoding(parsed.encoding);
        commit(decodedPixels);
      } catch (err) {
        console.error('JSONの読み込みエラー:', err);
        alert('JSONファイルの読み込みに失敗しました。フォーマットを確認してください。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClear = () => {
    commit(Array(1024).fill(0));
  };

  return (
    <div style={{ fontFamily: 'sans-serif', maxWidth: '800px', margin: '20px auto', padding: '0 16px' }}>
      <h1>32x32 Pixel Art Editor</h1>

      <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
        {/* 32x32 キャンバス */}
        <div
          role="grid"
          aria-label="Pixel Canvas"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(32, 14px)',
            gridTemplateRows: 'repeat(32, 14px)',
            border: '2px solid #333',
            userSelect: 'none',
            cursor: 'crosshair',
          }}
        >
          {displayPixels.map((colorIdx, idx) => (
            <div
              key={idx}
              data-testid={`pixel-${idx}`}
              onMouseDown={() => startStroke(idx)}
              onMouseEnter={() => continueStroke(idx)}
              style={{
                width: '14px',
                height: '14px',
                backgroundColor: palette[colorIdx],
                boxSizing: 'border-box',
                border: '0.5px solid rgba(128,128,128,0.15)',
              }}
            />
          ))}
        </div>

        {/* コントロールパネル */}
        <div style={{ flex: 1, minWidth: '260px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* 16色パレット */}
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '8px' }}>
              16-Color Palette (Index: {selectedColor})
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '6px' }}>
              {palette.map((hex, idx) => (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <button
                    type="button"
                    aria-label={`Select color ${idx}`}
                    onClick={() => setSelectedColor(idx)}
                    style={{
                      width: '28px',
                      height: '28px',
                      backgroundColor: hex,
                      border: selectedColor === idx ? '3px solid #000' : '1px solid #ccc',
                      outline: selectedColor === idx ? '2px solid #fff' : 'none',
                      cursor: 'pointer',
                    }}
                  />
                  <input
                    type="color"
                    value={hex}
                    onChange={(e) => handlePaletteColorChange(idx, e.target.value)}
                    style={{ width: '28px', height: '14px', padding: 0, border: 'none', marginTop: '2px' }}
                    title={`Edit color ${idx}`}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* メタデータ入力 */}
          <div>
            <label htmlFor="sprite-name" style={{ display: 'block', fontWeight: 'bold' }}>Name</label>
            <input
              id="sprite-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ width: '100%', padding: '6px', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label htmlFor="sprite-comment" style={{ display: 'block', fontWeight: 'bold' }}>Comment</label>
            <textarea
              id="sprite-comment"
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              style={{ width: '100%', padding: '6px', boxSizing: 'border-box' }}
            />
          </div>

          {/* エンコード形式選択 */}
          <div>
            <span style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px' }}>Pixel Encoding</span>
            <label style={{ marginRight: '16px' }}>
              <input
                type="radio"
                name="encoding"
                value="hex"
                checked={encoding === 'hex'}
                onChange={() => setEncoding('hex')}
              />
              Hex (1024 chars)
            </label>
            <label>
              <input
                type="radio"
                name="encoding"
                value="base64"
                checked={encoding === 'base64'}
                onChange={() => setEncoding('base64')}
              />
              Base64 (684 chars)
            </label>
          </div>

          {/* 履歴操作ボタン（ショートカット表記付き） */}
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              style={{ padding: '6px 12px', flex: 1 }}
            >
              Undo (Ctrl+Z)
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              style={{ padding: '6px 12px', flex: 1 }}
            >
              Redo (Ctrl+Y)
            </button>
          </div>

          {/* アクションボタン */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" onClick={handleExportJson} style={{ padding: '8px 16px', fontWeight: 'bold' }}>
              Export JSON
            </button>
            <button type="button" onClick={() => fileInputRef.current?.click()} style={{ padding: '8px 16px' }}>
              Import JSON
            </button>
            <button
              type="button"
              onClick={handleClear}
              style={{ padding: '8px 16px', marginLeft: 'auto' }}
            >
              Clear
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleImportJson}
              style={{ display: 'none' }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
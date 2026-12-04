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
import {
  generatePixelArt,
  fetchExamples,
  saveExample,
  deleteExample,
  type StoredExample,
} from './api/pixelArtApi';
import { PixelThumbnail } from './components/PixelThumbnail';

export function App() {
  const { pixels, canUndo, canRedo, commit, undo, redo } = usePixelHistory(
    Array(1024).fill(0)
  );

  const [draftPixels, setDraftPixels] = useState<number[] | null>(null);
  const draftPixelsRef = useRef<number[] | null>(null);
  const isDrawingRef = useRef<boolean>(false);

  const [palette, setPalette] = useState<string[]>(DEFAULT_PALETTE);
  const [selectedColor, setSelectedColor] = useState<number>(8);
  const [name, setName] = useState<string>('untitled_sprite');
  const [comment, setComment] = useState<string>('');
  const [encoding, setEncoding] = useState<EncodingFormat>('base64');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // AI生成・Few-Shot連携用ステート
  const [prompt, setPrompt] = useState<string>('');
  const [fewShotCount, setFewShotCount] = useState<number>(4);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isSavingExample, setIsSavingExample] = useState<boolean>(false);
  const [examples, setExamples] = useState<StoredExample[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);

  const displayPixels = draftPixels ?? pixels;

  // 初回マウント時の Few-Shot 一覧取得
  useEffect(() => {
    let isCancelled = false;

    fetchExamples()
      .then((list) => {
        if (!isCancelled) {
          setExamples(list);
        }
      })
      .catch(() => {
        // バックエンド未起動時もローカルエディタ単体で動作するよう無視
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  // 登録後の再取得用ヘルパー（イベントハンドラから呼び出し）
  const reloadExamples = useCallback(async () => {
    try {
      const list = await fetchExamples();
      setExamples(list);
    } catch {
      // 無視
    }
  }, []);
  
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
    return () => window.removeEventListener('mouseup', finishStroke);
  }, [finishStroke]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        (document.activeElement as HTMLElement)?.isContentEditable
      ) {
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
      if (key === 'y' || (key === 'z' && e.shiftKey)) {
        if (canRedo && !isDrawingRef.current) {
          e.preventDefault();
          redo();
        }
        return;
      }
      if (key === 'z' && !e.shiftKey) {
        if (canUndo && !isDrawingRef.current) {
          e.preventDefault();
          undo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canUndo, canRedo, undo, redo]);

  // AI生成実行ハンドラ
  const handleAiGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isGenerating) return;

    setIsGenerating(true);
    setApiError(null);
    try {
      const generated = await generatePixelArt(prompt.trim(), fewShotCount);
      const decodedPixels = decodePixels(generated.data, generated.encoding);
      setName(generated.name);
      setComment('');
      setPalette(generated.palette);
      setEncoding('base64');
      commit(decodedPixels); // Undo履歴に積むため生成前の盤面にも戻せる
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'AI生成に失敗しました');
    } finally {
      setIsGenerating(false);
    }
  };

  // 現在の盤面＋コメントをFew-Shot成功例として登録
  const handleSaveAsFewShot = async () => {
    if (isSavingExample) return;
    setIsSavingExample(true);
    setApiError(null);
    try {
      const payload: PixelArtData = {
        name: name.trim() || 'untitled',
        comment: comment.trim(),
        width: 32,
        height: 32,
        palette,
        encoding: 'base64', // Few-Shot用は常にBase64(684文字)で統一
        data: encodePixels(pixels, 'base64'),
      };
      await saveExample(payload);
      await reloadExamples();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Few-Shot登録に失敗しました');
    } finally {
      setIsSavingExample(false);
    }
  };

  // ストック一覧からキャンバスへ読み込み（再編集・ベース流用用）
  const handleLoadExampleToCanvas = (ex: StoredExample) => {
    const decoded = decodePixels(ex.data, ex.encoding);
    setName(ex.name);
    setComment(ex.comment);
    setPalette(ex.palette);
    setEncoding(ex.encoding);
    commit(decoded);
  };

  const handleDeleteExample = async (id: string) => {
    try {
      await deleteExample(id);
      setExamples((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setApiError(err instanceof Error ? err.message : '削除に失敗しました');
    }
  };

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
      } catch {
        alert('JSONファイルの読み込みに失敗しました。フォーマットを確認してください。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div style={{ fontFamily: 'sans-serif', maxWidth: '960px', margin: '20px auto', padding: '0 16px' }}>
      <h1>32x32 Pixel Art Editor &amp; Few-Shot Generator</h1>

      {/* AI生成プロンプトバー */}
      <form
        onSubmit={handleAiGenerate}
        style={{
          display: 'flex',
          gap: '8px',
          alignItems: 'center',
          padding: '12px',
          backgroundColor: '#f4f6f8',
          borderRadius: '6px',
          marginBottom: '20px',
          flexWrap: 'wrap',
        }}
      >
        <input
          type="text"
          aria-label="AI Generation Prompt"
          placeholder="生成したいドット絵を入力 (例: 青いスライム、炎の剣)"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={isGenerating}
          style={{ flex: 1, minWidth: '240px', padding: '8px' }}
        />
        <label style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}>
          Few-Shot件数:
          <select
            value={fewShotCount}
            onChange={(e) => setFewShotCount(Number(e.target.value))}
            disabled={isGenerating}
            style={{ padding: '6px' }}
          >
            {[0, 2, 3, 4, 5, 8].map((n) => (
              <option key={n} value={n}>{n}件</option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={isGenerating || !prompt.trim()}
          style={{ padding: '8px 16px', fontWeight: 'bold', cursor: 'pointer' }}
        >
          {isGenerating ? '生成中...' : 'AIで生成'}
        </button>
      </form>

      {apiError && (
        <div
          role="alert"
          style={{
            padding: '8px 12px',
            marginBottom: '16px',
            backgroundColor: '#fee2e2',
            color: '#991b1b',
            borderRadius: '4px',
          }}
        >
          {apiError}
        </div>
      )}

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
        <div style={{ flex: 1, minWidth: '280px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* 16色パレット */}
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '6px' }}>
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
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ width: '100%', padding: '6px', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label htmlFor="sprite-comment" style={{ display: 'block', fontWeight: 'bold' }}>
              Comment / Few-Shot 評価ポイント ({comment.length}/150)
            </label>
            <textarea
              id="sprite-comment"
              rows={2}
              maxLength={150}
              placeholder="例: 輪郭線がくっきりしていて、左上のハイライト表現が良い"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              style={{ width: '100%', padding: '6px', boxSizing: 'border-box' }}
            />
          </div>

          {/* Few-Shot 成功例登録ボタン */}
          <button
            type="button"
            onClick={handleSaveAsFewShot}
            disabled={isSavingExample}
            style={{
              padding: '10px 16px',
              backgroundColor: '#0f766e',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              fontWeight: 'bold',
              cursor: 'pointer',
            }}
          >
            {isSavingExample ? '登録中...' : '★ 成功例として Few-Shot に登録'}
          </button>

          {/* Undo / Redo */}
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" onClick={undo} disabled={!canUndo} style={{ padding: '6px 12px', flex: 1 }}>
              Undo (Ctrl+Z)
            </button>
            <button type="button" onClick={redo} disabled={!canRedo} style={{ padding: '6px 12px', flex: 1 }}>
              Redo (Ctrl+Y)
            </button>
          </div>

          {/* エンコード形式 & ローカルJSON入出力 */}
          <div>
            <span style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px' }}>Local JSON Encoding</span>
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

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" onClick={handleExportJson} style={{ padding: '6px 12px' }}>
              Export JSON
            </button>
            <button type="button" onClick={() => fileInputRef.current?.click()} style={{ padding: '6px 12px' }}>
              Import JSON
            </button>
            <button
              type="button"
              onClick={() => commit(Array(1024).fill(0))}
              style={{ padding: '6px 12px', marginLeft: 'auto' }}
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

      {/* 登録済み Few-Shot ストック一覧 */}
      <section style={{ marginTop: '32px', borderTop: '1px solid #ddd', paddingTop: '16px' }}>
        <h2 style={{ fontSize: '18px', marginBottom: '12px' }}>
          登録済み Few-Shot 成功例ストック ({examples.length} / 100件)
        </h2>
        {examples.length === 0 ? (
          <p style={{ color: '#666', fontSize: '14px' }}>
            まだ成功例がありません。ドット絵を作成・生成し、コメントを添えて「★ 成功例として Few-Shot に登録」を押すと次回の生成に反映されます。
          </p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: '12px',
            }}
          >
            {examples.map((ex) => (
              <div
                key={ex.id}
                style={{
                  display: 'flex',
                  gap: '10px',
                  padding: '10px',
                  border: '1px solid #ccc',
                  borderRadius: '6px',
                  alignItems: 'center',
                }}
              >
                <PixelThumbnail data={ex.data} encoding={ex.encoding} palette={ex.palette} size={64} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 'bold', fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {ex.name}
                  </div>
                  <div style={{ fontSize: '12px', color: '#555', marginTop: '4px', wordBreak: 'break-word' }}>
                    {ex.comment || '（コメントなし）'}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                    <button
                      type="button"
                      onClick={() => handleLoadExampleToCanvas(ex)}
                      style={{ fontSize: '11px', padding: '2px 8px' }}
                    >
                      キャンバスに読込
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteExample(ex.id)}
                      style={{ fontSize: '11px', padding: '2px 8px', color: '#b91c1c' }}
                    >
                      削除
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default App;
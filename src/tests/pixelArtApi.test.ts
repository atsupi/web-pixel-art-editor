import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteExample,
  fetchExamples,
  generatePixelArt,
  PixelArtApiError,
  saveExample,
  type StoredExample,
} from '../api/pixelArtApi';
import type { PixelArtData } from '../utils/encoder';

const SAMPLE_PALETTE = Array.from({ length: 16 }, (_, i) =>
  `#${i.toString(16).padStart(2, '0')}1122`,
);

const SAMPLE_ART: PixelArtData = {
  name: 'blue_slime',
  comment: '青いスライム',
  width: 32,
  height: 32,
  palette: SAMPLE_PALETTE,
  encoding: 'base64',
  data: 'A'.repeat(684),
};

const SAMPLE_STORED: StoredExample = {
  ...SAMPLE_ART,
  id: 'ex-001',
  created_at: '2026-12-12T00:00:00Z',
};

describe('pixelArtApi client', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  describe('generatePixelArt', () => {
    it('プロンプトとデフォルトfewShotCount(4)をPOSTし、検証済みのPixelArtDataを返すこと', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => SAMPLE_ART,
      });

      const result = await generatePixelArt('青いスライム');

      expect(fetchMock).toHaveBeenCalledWith('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: '青いスライム', few_shot_count: 4 }),
      });
      expect(result).toEqual(SAMPLE_ART);
    });

    it('502エラー時にdetailメッセージを抽出したPixelArtApiErrorをスローすること', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => ({ detail: 'OpenAI API timeout' }),
      });

      await expect(generatePixelArt('炎の剣', 2)).rejects.toMatchObject({
        name: 'PixelArtApiError',
        status: 502,
        message: 'OpenAI API timeout',
      });
    });

    it('エラーレスポンスが不正JSONでもフォールバックメッセージで例外をスローすること', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => {
          throw new SyntaxError('Unexpected token');
        },
      });

      await expect(generatePixelArt('ポーション')).rejects.toThrow('Generate failed (500)');
    });

    it('200 OKでもスキーマ不正なレスポンスなら型ガードで弾くこと', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ name: 'broken', width: 16 }),
      });

      await expect(generatePixelArt('盾')).rejects.toThrow(
        'Invalid PixelArtData response from server',
      );
    });
  });

  describe('fetchExamples', () => {
    it('保存済み成功例の配列を検証して返すこと', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [SAMPLE_STORED],
      });

      const list = await fetchExamples();
      expect(list).toHaveLength(1);
      expect(list[0]?.id).toBe('ex-001');
    });

    it('配列内の要素がStoredExample形式を満たさない場合に例外をスローすること', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ ...SAMPLE_ART }], // id, created_at 欠落
      });

      await expect(fetchExamples()).rejects.toThrow(
        'Invalid StoredExample[] response from server',
      );
    });

    it('HTTPエラー時にPixelArtApiErrorをスローすること', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 503,
      });

      await expect(fetchExamples()).rejects.toBeInstanceOf(PixelArtApiError);
    });
  });

  describe('saveExample & deleteExample', () => {
    it('saveExample で成功例を登録し、StoredExampleを返すこと', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => SAMPLE_STORED,
      });

      const saved = await saveExample(SAMPLE_ART);
      expect(saved).toEqual(SAMPLE_STORED);
    });

    it('deleteExample でIDをURIエンコードしてDELETEリクエストを送ること', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 204,
      });

      await expect(deleteExample('id/with slash')).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledWith('/api/examples/id%2Fwith%20slash', {
        method: 'DELETE',
      });
    });

    it('deleteExample で404エラー時に例外をスローすること', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ detail: 'Example not found' }),
      });

      await expect(deleteExample('missing')).rejects.toThrow('Example not found');
    });
  });
});

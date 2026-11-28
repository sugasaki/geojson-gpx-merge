import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GeojsonUploader from '@/components/GeojsonUploader';
import DownloadButton from '@/components/DownloadButton';
import { useGeojsonStore } from '@/store/geojsonStore';

function json(lat: number) {
  return JSON.stringify({ type: 'FeatureCollection', features: [{
    type: 'Feature', properties: {}, geometry: {
      type: 'LineString', coordinates: [[139, lat], [140, lat + 0.1]],
    },
  }] });
}

function file(name: string, text: () => Promise<string>): File {
  return Object.assign(new File([], name), { text: vi.fn(text) });
}

function deferred() {
  let resolve!: (text: string) => void;
  const promise = new Promise<string>(done => { resolve = done; });
  return { promise, resolve };
}

describe('GeojsonUploader', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => window.setTimeout(() => callback(performance.now()), 0));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id));
    useGeojsonStore.getState().setSources([]);
    useGeojsonStore.getState().setIsLoading(false);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(<><GeojsonUploader /><DownloadButton /></>); });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    useGeojsonStore.getState().setSources([]);
    useGeojsonStore.getState().setIsLoading(false);
    vi.unstubAllGlobals();
  });

  async function upload(files: File[]) {
    const input = host.querySelector('input[type=file]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  }

  async function until(condition: () => boolean) {
    const deadline = Date.now() + 2000;
    while (!condition() && Date.now() < deadline) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
    }
    expect(condition()).toBe(true);
  }

  const finished = () => !useGeojsonStore.getState().isLoading;

  it('読み込み中の進捗とファイル名を表示し、完了まで追加・削除・出力を止める', async () => {
    await upload([file('seed.geojson', async () => json(30))]);
    await until(finished);
    const first = deferred();
    const second = deferred();
    const firstFile = file('first.geojson', () => first.promise);
    const secondFile = file('second.geojson', () => second.promise);
    await upload([firstFile, secondFile]);
    await until(() => vi.mocked(firstFile.text).mock.calls.length === 1);
    expect(host.querySelector('[role=status]')?.textContent).toContain('1 / 2');
    expect(host.querySelector('[role=status]')?.textContent).toContain('first.geojson');
    expect(host.querySelector<HTMLInputElement>('input[type=file]')?.disabled).toBe(true);
    expect(Array.from(host.querySelectorAll('button')).every(button => button.disabled)).toBe(true);
    expect(useGeojsonStore.getState().sources).toHaveLength(1);
    const ignored = file('ignored.geojson', async () => json(90));
    await upload([ignored]);
    expect(ignored.text).not.toHaveBeenCalled();

    await act(async () => { first.resolve(json(31)); });
    await until(() => vi.mocked(secondFile.text).mock.calls.length === 1);
    expect(host.querySelector('[role=status]')?.textContent).toContain('2 / 2');
    expect(host.querySelector('[role=status]')?.textContent).toContain('second.geojson');
    await act(async () => { second.resolve(json(32)); });
    await until(finished);
    expect(host.querySelector('[role=status]')).toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[type=file]')?.disabled).toBe(false);
    expect(Array.from(host.querySelectorAll('button')).every(button => !button.disabled)).toBe(true);
    expect(useGeojsonStore.getState().mergedGeojson?.features.map(f => f.geometry.coordinates[0][1]))
      .toEqual([30, 31, 32]);
  });

  it('読取エラーや不正形式が混ざっていても有効ファイルを読み込み、再操作できる', async () => {
    await upload([
      file('unreadable.geojson', async () => { throw new Error('読取エラー'); }),
      file('invalid.gpx', async () => '<gpx><broken>'),
      file('valid.geojson', async () => json(35)),
    ]);
    await until(finished);
    expect(host.querySelector('[role=status]')).toBeNull();
    expect(host.querySelector('[role=alert]')?.textContent).toContain('unreadable.geojson');
    expect(host.querySelector('[role=alert]')?.textContent).toContain('invalid.gpx');
    expect(host.querySelector('[role=alert]')?.textContent).not.toContain('valid.geojson:');
    expect(useGeojsonStore.getState().sources).toHaveLength(1);
    await upload([file('valid.geojson', async () => json(36))]);
    await until(finished);
    expect(useGeojsonStore.getState().sources).toHaveLength(2);
    expect(host.querySelector('[role=alert]')).toBeNull();
  });

  it('追加分が全て失敗しても既存のデータを保持しローディングを解除する', async () => {
    await upload([file('seed.geojson', async () => json(35))]);
    await until(finished);
    await upload([file('broken.geojson', async () => 'invalid json')]);
    await until(finished);
    expect(useGeojsonStore.getState().sources).toHaveLength(1);
    expect(host.querySelector('[role=status]')).toBeNull();
    expect(host.querySelector('[role=alert]')?.textContent).toContain('broken.geojson');
    expect(Array.from(host.querySelectorAll('button')).every(button => !button.disabled)).toBe(true);
  });
});

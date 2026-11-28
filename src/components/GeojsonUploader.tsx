import React, { useRef, useState } from 'react';
import { useGeojsonStore, type GeoDataSource } from '@/store/geojsonStore';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { fileToGeojson } from '@/utils/fileToGeojson';

type FileItem = GeoDataSource & {
  id: string;
  name: string;
};

type LoadingProgress = { current: number; total: number; fileName: string; updating?: boolean };

// 状態変更を描画してから、XML/JSONの解析や地図・グラフの更新を始める。
function yieldToBrowser(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

// アップロード用アイコンSVG
const UploadIcon = () => (
  <svg className="w-12 h-12 text-blue-400 mx-auto mb-2" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 48 48">
    <path strokeLinecap="round" strokeLinejoin="round" d="M24 34V14m0 0l-8 8m8-8l8 8" />
    <rect x="8" y="34" width="32" height="6" rx="3" fill="currentColor" opacity=".2" />
  </svg>
);

export default function GeojsonUploader() {
  const setSources = useGeojsonStore((s) => s.setSources);
  const isLoading = useGeojsonStore((s) => s.isLoading);
  const setIsLoading = useGeojsonStore((s) => s.setIsLoading);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);
  const nextId = useRef(0);
  const [dragActive, setDragActive] = useState(false);
  const [fileItems, setFileItems] = useState<FileItem[]>([]);
  const [progress, setProgress] = useState<LoadingProgress | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const updateStore = (items: FileItem[]) => {
    setSources(items);
  };

  // ファイル追加
  const handleFilesProcess = async (files: File[]) => {
    if (files.length === 0 || processingRef.current) return;
    processingRef.current = true;
    setIsLoading(true);
    setDragActive(false);
    setErrors([]);
    const newItems: FileItem[] = [];
    const failures: string[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setProgress({ current: i + 1, total: files.length, fileName: file.name });
        await yieldToBrowser();
        try {
          const rawText = await file.text();
          const isGpx = file.name.toLowerCase().endsWith('.gpx') || file.type === 'application/gpx+xml';
          const geojson = await fileToGeojson(file, rawText);
          if (!geojson || !Array.isArray(geojson.features)) {
            throw new Error('対応した形式のGPXまたはGeoJSONではありません。');
          }
          newItems.push({
            id: String(nextId.current++), name: file.name, geojson,
            ...(isGpx ? { rawGpxText: rawText } : {}),
          });
        } catch (error) {
          failures.push(`${file.name}: ${error instanceof Error ? error.message : '読み込みに失敗しました。'}`);
        }
      }
      setErrors(failures);
      if (newItems.length > 0) {
        setProgress({ current: files.length, total: files.length, fileName: '', updating: true });
        await yieldToBrowser();
        const mergedList = [...fileItems, ...newItems];
        setFileItems(mergedList);
        updateStore(mergedList);
        await yieldToBrowser();
      }
    } finally {
      processingRef.current = false;
      setIsLoading(false);
      setProgress(null);
    }
  };

  // ファイル削除
  const removeItem = (idx: number) => {
    if (processingRef.current) return;
    const updated = fileItems.filter((_, i) => i !== idx);
    setFileItems(updated);
    updateStore(updated);
  };

  // input change
  const handleFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files ?? []);
    e.currentTarget.value = '';
    void handleFilesProcess(files);
  };

  // ドラッグ＆ドロップイベント（アップロード用）
  const handleDrag = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (processingRef.current) return;
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (processingRef.current) return;
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFilesProcess(Array.from(e.dataTransfer.files));
    }
  };

  const handleAreaClick = () => {
    if (processingRef.current) return;
    fileInputRef.current?.click();
  };

  // すべて削除（確認なし）
  const clearAll = () => {
    if (processingRef.current) return;
    setFileItems([]);
    setSources([]);
    setErrors([]);
  };

  // 並び替え（DnD）
  const onDragEnd = (result: DropResult) => {
    if (processingRef.current || !result.destination) return;
    const updated = Array.from(fileItems);
    const [removed] = updated.splice(result.source.index, 1);
    updated.splice(result.destination.index, 0, removed);
    setFileItems(updated);
    updateStore(updated);
  };

  return (
    <div className="w-full max-w-md">
      <div
        className={`border-2 border-dashed rounded-lg transition-all duration-200 ${dragActive ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-gray-100'} ${isLoading ? 'cursor-wait opacity-60' : 'cursor-pointer'} mb-4 flex flex-col items-center justify-center min-h-[140px] md:min-h-[180px] px-4 py-8`}
        aria-disabled={isLoading}
        onClick={handleAreaClick}
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        style={{ userSelect: 'none' }}
      >
        <UploadIcon />
        <div className="text-lg font-semibold text-gray-700 mb-1">ファイルをここにドラッグ＆ドロップ</div>
        <div className="text-sm text-gray-500">またはクリックして選択</div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".geojson,.gpx,application/geo+json,application/json,application/gpx+xml"
          multiple
          disabled={isLoading}
          className="hidden"
          onChange={handleFiles}
        />
      </div>
      {progress && (
        <div role="status" aria-live="polite" aria-atomic="true" className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-blue-900">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
            <span className="font-semibold">
              {progress.updating ? '地図とグラフを更新しています…' : `ファイルを読み込んでいます（${progress.current} / ${progress.total}）`}
            </span>
          </div>
          {!progress.updating && <p className="mt-2 truncate text-sm" title={progress.fileName}>{progress.fileName}</p>}
          <progress className="mt-3 h-2 w-full accent-blue-600" aria-label="ファイルの読み込み進捗" value={progress.updating ? progress.total : progress.current - 1} max={progress.total} />
        </div>
      )}
      {errors.length > 0 && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-semibold">読み込めなかったファイルがあります。</p>
          <ul className="mt-1 list-inside list-disc break-words">
            {errors.map((error, index) => <li key={index}>{error}</li>)}
          </ul>
        </div>
      )}
      {/* すべて削除ボタン */}
      <div className="flex justify-end mb-2">
        <button
          className="px-3 py-1 text-xs bg-red-500 text-white rounded shadow disabled:opacity-50"
          onClick={clearAll}
          disabled={fileItems.length === 0 || isLoading}
        >
          すべて削除
        </button>
      </div>
      {/* ファイルリストとドラッグ並び替えUI */}
      {fileItems.length > 0 && (
        <DragDropContext onDragEnd={onDragEnd}>
          <Droppable droppableId="geojson-list">
            {(provided) => (
              <ul
                className="mt-4 space-y-2"
                {...provided.droppableProps}
                ref={provided.innerRef}
              >
                {fileItems.map((item, idx) => (
                  <Draggable key={item.id} draggableId={item.id} index={idx} isDragDisabled={isLoading}>
                    {(prov, snapshot) => (
                      <li
                        ref={prov.innerRef}
                        {...prov.draggableProps}
                        {...prov.dragHandleProps}
                        className={`flex items-center gap-2 bg-gray-100 px-3 py-2 rounded shadow-sm border ${snapshot.isDragging ? 'border-blue-400' : 'border-transparent'}`}
                      >
                        <span className="flex-1 truncate cursor-move">{idx + 1}. {item.name}</span>
                        <button
                          className="px-2 py-1 text-xs bg-red-400 text-white rounded"
                          onClick={() => removeItem(idx)}
                          title="削除"
                          disabled={isLoading}
                        >✕</button>
                      </li>
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
              </ul>
            )}
          </Droppable>
        </DragDropContext>
      )}
    </div>
  );
}

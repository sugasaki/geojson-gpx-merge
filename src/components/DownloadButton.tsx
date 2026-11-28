import { useGeojsonStore } from '@/store/geojsonStore';
import { downloadGeoData } from '@/utils/download';

export default function DownloadButton() {
  const mergedGeojson = useGeojsonStore((s) => s.mergedGeojson);
  const sources = useGeojsonStore((s) => s.sources);
  const isLoading = useGeojsonStore((s) => s.isLoading);

  const handleDownload = (ext: 'geojson' | 'gpx') => {
    if (!mergedGeojson || isLoading) return;
    try {
      downloadGeoData(mergedGeojson, ext, sources);
    } catch (error) {
      alert(`ダウンロードに失敗しました: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <div className="flex gap-2">
      <button
        className="px-4 py-2 bg-blue-600 text-white rounded shadow disabled:opacity-50"
        onClick={() => handleDownload('geojson')}
        disabled={!mergedGeojson || isLoading}
      >
        GeoJSONダウンロード
      </button>
      <button
        className="px-4 py-2 bg-green-600 text-white rounded shadow disabled:opacity-50"
        onClick={() => handleDownload('gpx')}
        disabled={!mergedGeojson || isLoading}
      >
        GPXダウンロード
      </button>
    </div>
  );
}

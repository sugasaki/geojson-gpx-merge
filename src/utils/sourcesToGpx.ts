import type { GeoDataSource } from '@/store/geojsonStore';
import { geojsonToGpx, type GpxExportResult } from '@/utils/geojsonToGpx';
import { mergeGpxTexts } from '@/utils/gpxMerge';

/** 一覧の順序を保ち、GPXの点情報を保持しながら混在する入力を1本に連結する。 */
export function sourcesToGpx(sources: GeoDataSource[]): GpxExportResult {
  const skippedTypes = new Set<string>();
  const texts = sources.map(source => {
    if (source.rawGpxText !== undefined) return source.rawGpxText;
    const result = geojsonToGpx(source.geojson);
    for (const type of result.skippedTypes) skippedTypes.add(type);
    return result.gpx;
  });
  return { gpx: mergeGpxTexts(texts), skippedTypes: [...skippedTypes] };
}

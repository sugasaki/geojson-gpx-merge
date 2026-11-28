import { describe, it, expect } from 'vitest';
import type { GeoDataSource, GeoJSON } from '@/store/geojsonStore';
import { sourcesToGpx } from '@/utils/sourcesToGpx';
import { gpxToGeojson } from '@/utils/gpxToGeojson';

const line = (start: number): GeoJSON => ({ type: 'FeatureCollection', features: [{
  type: 'Feature', properties: {}, geometry: {
    type: 'LineString', coordinates: [[139, start, 10], [140, start + 1, 20]],
  },
}] });

const rawGpxText = `<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:ext="urn:test" version="1.1">
  <wpt lat="35" lon="139"><name>GPXのCP</name></wpt>
  <trk><trkseg><trkpt lat="35" lon="139"><ele>123</ele><time>2026-11-28T00:00:00Z</time>
    <extensions><ext:value>42</ext:value></extensions></trkpt><trkpt lat="36" lon="140"/></trkseg></trk>
  <extensions><ext:courseId>course-123</ext:courseId></extensions>
</gpx>`;

async function gpxSource(): Promise<GeoDataSource> {
  return { rawGpxText, geojson: (await gpxToGeojson(rawGpxText))! };
}

function parse(text: string) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  return doc;
}

describe('sourcesToGpx', () => {
  it('GeoJSON→GPX→GeoJSONの順に混在する全てのラインを重複なく1本にまとめる', async () => {
    const multi: GeoJSON = { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: {}, geometry: {
        type: 'MultiLineString', coordinates: [[[141, 37, 30], [142, 38, 40]], [[143, 39], [144, 40]]],
      } },
      { type: 'Feature', properties: { name: 'GeoJSONのCP' }, geometry: { type: 'Point', coordinates: [141, 37] } },
    ] };
    const result = sourcesToGpx([{ geojson: line(33) }, await gpxSource(), { geojson: multi }]);
    const doc = parse(result.gpx);
    expect(result.skippedTypes).toEqual([]);
    expect(doc.querySelectorAll('trk')).toHaveLength(1);
    expect(doc.querySelectorAll('trkseg')).toHaveLength(1);
    expect(doc.querySelectorAll('rte')).toHaveLength(0);
    expect(Array.from(doc.querySelectorAll('trkpt')).map(p => p.getAttribute('lat')))
      .toEqual(['33', '34', '35', '36', '37', '38', '39', '40']);
    expect(Array.from(doc.querySelectorAll('wpt name')).map(p => p.textContent))
      .toEqual(['GPXのCP', 'GeoJSONのCP']);
    expect(doc.querySelectorAll('trkpt')[2].querySelector('ele')?.textContent).toBe('123');
    expect(doc.querySelector('trkpt time')?.textContent).toBe('2026-11-28T00:00:00Z');
    expect(doc.getElementsByTagNameNS('urn:test', 'value')[0]?.textContent).toBe('42');
    expect(doc.getElementsByTagNameNS('urn:test', 'courseId')[0]?.textContent).toBe('course-123');
    const roundtrip = await gpxToGeojson(result.gpx);
    expect(roundtrip?.features.filter(f => f.geometry.type === 'LineString')).toHaveLength(1);
    expect(roundtrip?.features.find(f => f.geometry.type === 'LineString')?.geometry.coordinates).toHaveLength(8);
  });

  it('一覧の並べ替えと削除を出力に反映する', async () => {
    const gpx = await gpxSource();
    const first = { geojson: line(33) };
    const last = { geojson: line(37) };
    const latitudes = (sources: GeoDataSource[]) => Array.from(parse(sourcesToGpx(sources).gpx).querySelectorAll('trkpt'))
      .map(p => p.getAttribute('lat'));
    expect(latitudes([last, gpx, first])).toEqual(['37', '38', '35', '36', '33', '34']);
    expect(latitudes([last, first])).toEqual(['37', '38', '33', '34']);
  });

  it('混在していても未対応geometryをまとめて報告する', async () => {
    const polygons: GeoJSON = { type: 'FeatureCollection', features: [1, 2].map(() => ({
      type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [0, 0]]] },
    })) };
    const result = sourcesToGpx([await gpxSource(), { geojson: polygons }]);
    expect(result.skippedTypes).toEqual(['Polygon']);
    expect(parse(result.gpx).querySelectorAll('trkpt')).toHaveLength(2);
  });

  it('GPXがgpxxを別の名前空間に使用していてもGeoJSONのGarmin拡張と混在できる', async () => {
    const raw = rawGpxText.replaceAll('xmlns:ext="urn:test"', 'xmlns:gpxx="urn:custom"').replaceAll('ext:', 'gpxx:');
    const point: GeoJSON = { type: 'FeatureCollection', features: [{
      type: 'Feature', geometry: { type: 'Point', coordinates: [139, 35] },
      properties: { _extensionsXml: '<gpxx:WaypointExtension><gpxx:DisplayMode>SymbolAndName</gpxx:DisplayMode></gpxx:WaypointExtension>' },
    }] };
    const doc = parse(sourcesToGpx([
      { rawGpxText: raw, geojson: (await gpxToGeojson(raw))! }, { geojson: line(37) }, { geojson: point },
    ]).gpx);
    expect(doc.querySelectorAll('trkpt')).toHaveLength(4);
    expect(doc.getElementsByTagNameNS('urn:custom', 'value')[0]?.textContent).toBe('42');
    expect(doc.getElementsByTagNameNS('http://www.garmin.com/xmlschemas/GpxExtensions/v3', 'DisplayMode')[0]?.textContent)
      .toBe('SymbolAndName');
  });
});

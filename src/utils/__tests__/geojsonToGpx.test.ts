import { describe, it, expect } from 'vitest';
import { geojsonToGpx } from '@/utils/geojsonToGpx';
import { GeoJSON } from '@/store/geojsonStore';
import { gpxToGeojson } from '@/utils/gpxToGeojson';

describe('geojsonToGpx', () => {
  it('LineStringをtrkとして出力する', () => {
    const fc: GeoJSON = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: [[139.0, 35.0, 100], [140.0, 36.0, 200]] },
        properties: {},
      }],
    };
    const { gpx, skippedTypes } = geojsonToGpx(fc);
    expect(skippedTypes).toEqual([]);
    expect(gpx).toContain('<trk>');
    expect(gpx).toContain('<trkseg>');
    expect(gpx).toContain('lat="35"');
    expect(gpx).toContain('lon="139"');
    expect(gpx).toContain('<ele>100</ele>');
  });

  it('Pointをwptとして出力する', () => {
    const fc: GeoJSON = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [139.5, 35.5, 50] },
        properties: { name: 'テスト地点', type: 'Food' },
      }],
    };
    const { gpx } = geojsonToGpx(fc);
    expect(gpx).toContain('<wpt');
    expect(gpx).toContain('<name>テスト地点</name>');
    expect(gpx).toContain('<type>Food</type>');
    expect(gpx).toContain('<ele>50</ele>');
  });

  it('複数FeatureとMultiLineStringを点の順番どおり1本のLineStringにする', async () => {
    const fc: GeoJSON = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: {
          type: 'LineString', coordinates: [[139, 35, 100], [140, 36, 200]],
        } },
        { type: 'Feature', properties: { name: 'CP' }, geometry: {
          type: 'Point', coordinates: [140, 36, 200],
        } },
        { type: 'Feature', properties: {}, geometry: {
          type: 'MultiLineString', coordinates: [[], [[141, 37]], [[142, 38, 400], [143, 39, 500]]],
        } },
      ],
    };
    const { gpx } = geojsonToGpx(fc);
    const doc = new DOMParser().parseFromString(gpx, 'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.querySelectorAll('trk')).toHaveLength(1);
    expect(doc.querySelectorAll('trkseg')).toHaveLength(1);
    expect(doc.querySelectorAll('trkpt')).toHaveLength(5);
    expect(doc.querySelectorAll('wpt')).toHaveLength(1);
    const roundtrip = await gpxToGeojson(gpx);
    const line = roundtrip?.features.find(f => f.geometry.type === 'LineString');
    expect(line?.geometry.coordinates).toEqual([
      [139, 35, 100], [140, 36, 200], [141, 37], [142, 38, 400], [143, 39, 500],
    ]);
  });

  it('空のラインから空のトラック区間を作らない', () => {
    const { gpx } = geojsonToGpx({ type: 'FeatureCollection', features: [
      { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } },
    ] });
    expect(gpx).not.toContain('<trk>');
    expect(gpx).not.toContain('<trkseg>');
  });

  it('XMLの特殊文字をエスケープする', () => {
    const fc: GeoJSON = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [0, 0] },
        properties: { name: 'A & B <C>' },
      }],
    };
    const { gpx } = geojsonToGpx(fc);
    expect(gpx).toContain('A &amp; B &lt;C&gt;');
  });

  it('未対応のgeometry typeをskippedTypesで報告する', () => {
    const fc: GeoJSON = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
        properties: {},
      }],
    };
    const { skippedTypes } = geojsonToGpx(fc);
    expect(skippedTypes).toContain('Polygon');
  });

  it('nameが文字列でない場合は出力しない', () => {
    const fc: GeoJSON = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [0, 0] },
        properties: { name: 123 },
      }],
    };
    const { gpx } = geojsonToGpx(fc);
    expect(gpx).not.toContain('<name>');
  });
});

import { describe, it, expect } from 'vitest';
import { mergeGpxTexts } from '@/utils/gpxMerge';
import { gpxToGeojson } from '@/utils/gpxToGeojson';

function parseGpx(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  return doc;
}

const gpx1 = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TestApp"
     xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3">
  <metadata><name>File1</name></metadata>
  <trk>
    <trkseg>
      <trkpt lat="35.0" lon="139.0"><ele>100</ele></trkpt>
      <trkpt lat="35.1" lon="139.1"><ele>200</ele></trkpt>
    </trkseg>
  </trk>
  <wpt lat="35.5" lon="139.5">
    <name>WP1</name>
    <extensions>
      <gpxx:WaypointExtension>
        <gpxx:DisplayMode>SymbolAndName</gpxx:DisplayMode>
      </gpxx:WaypointExtension>
    </extensions>
  </wpt>
</gpx>`;

const gpx2 = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TestApp2"
     xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>File2</name></metadata>
  <trk>
    <trkseg>
      <trkpt lat="36.0" lon="140.0"><ele>300</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

describe('mergeGpxTexts', () => {
  it('空配列では空文字を返す', () => {
    expect(mergeGpxTexts([])).toBe('');
  });

  it('1つのGPXでも点情報とウェイポイントを保持して出力する', () => {
    const doc = parseGpx(mergeGpxTexts([gpx1]));
    expect(doc.querySelectorAll('trkseg')).toHaveLength(1);
    expect(doc.querySelectorAll('trkpt')).toHaveLength(2);
    expect(doc.querySelector('wpt name')?.textContent).toBe('WP1');
  });

  it('複数GPXをマージできる', () => {
    const result = mergeGpxTexts([gpx1, gpx2]);
    expect(result).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(result).toContain('<gpx');
    expect(result).toContain('</gpx>');
  });

  it('最初のGPXのcreatorを使用する', () => {
    const result = mergeGpxTexts([gpx1, gpx2]);
    expect(result).toContain('creator="TestApp"');
    expect(result).not.toContain('creator="TestApp2"');
  });

  it('最初のGPXのmetadataのみ保持する', () => {
    const result = mergeGpxTexts([gpx1, gpx2]);
    expect(result).toContain('File1');
    expect(result).not.toContain('File2');
  });

  it('全ファイルのwptを保持する', () => {
    const result = mergeGpxTexts([gpx1, gpx2]);
    expect(result).toContain('<wpt');
    expect(result).toContain('WP1');
  });

  it('extensionsが冗長なnamespace宣言なしで保持される', () => {
    const result = mergeGpxTexts([gpx1, gpx2]);
    expect(result).toContain('gpxx:WaypointExtension');
    expect(result).toContain('gpxx:DisplayMode');
    // ルート要素にxmlns:gpxxが宣言されているので子要素には不要
    expect(result).toContain('xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3"');
    // 子要素内に冗長なxmlns:gpxx宣言がないことを確認
    const rootDecl = result.indexOf('xmlns:gpxx=');
    const secondDecl = result.indexOf('xmlns:gpxx=', rootDecl + 1);
    expect(secondDecl).toBe(-1);
  });

  it('最初のtrkのメタデータ（name等）が保持される', () => {
    const gpxWithTrkMeta = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Test"
     xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>Track1</name>
    <type>hiking</type>
    <trkseg>
      <trkpt lat="35.0" lon="139.0"><ele>100</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;
    const gpxWithTrkMeta2 = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Test2"
     xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>Track2</name>
    <trkseg>
      <trkpt lat="36.0" lon="140.0"><ele>200</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;
    const result = mergeGpxTexts([gpxWithTrkMeta, gpxWithTrkMeta2]);
    // 最初のtrkのメタデータが保持される
    expect(result).toContain('Track1');
    expect(result).toContain('hiking');
    // 2番目のtrkのメタデータは含まれない
    expect(result).not.toContain('Track2');
  });

  it('ルート要素のその他属性（xsi:schemaLocation等）が保持される', () => {
    const gpxWithSchema = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Test"
     xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
     xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <trk>
    <trkseg>
      <trkpt lat="35.0" lon="139.0"><ele>100</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;
    const result = mergeGpxTexts([gpxWithSchema, gpx2]);
    expect(result).toContain('xsi:schemaLocation=');
    expect(result).toContain('xmlns:xsi=');
  });

  it('全ファイルのtrksegが1つのtrksegに点の順番を保ってまとめられる', () => {
    const result = mergeGpxTexts([gpx1, gpx2]);
    const trkMatches = result.match(/<trk>/g);
    expect(trkMatches).toHaveLength(1);
    const trksegMatches = result.match(/<trkseg>/g);
    expect(trksegMatches).toHaveLength(1);
    const doc = parseGpx(result);
    expect(Array.from(doc.querySelectorAll('trkpt')).map(p => p.getAttribute('lat')))
      .toEqual(['35.0', '35.1', '36.0']);
  });

  it('単独GPX内の複数ルート・トラック区間を順番どおり1本にし、地図でもLineStringになる', async () => {
    const input = `<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="Test">
      <rte><rtept lat="35" lon="139"><ele>100</ele></rtept></rte>
      <trk><trkseg><trkpt lat="36" lon="140"/></trkseg>
        <trkseg><trkpt lat="37" lon="141"/></trkseg></trk>
      <rte><rtept lat="38" lon="142"/></rte>
      <trk><trkseg><trkpt lat="39" lon="143"/></trkseg></trk>
    </gpx>`;
    const output = mergeGpxTexts([input]);
    const doc = parseGpx(output);
    expect(doc.querySelectorAll('rte, rtept')).toHaveLength(0);
    expect(doc.querySelectorAll('trk')).toHaveLength(1);
    expect(doc.querySelectorAll('trkseg')).toHaveLength(1);
    expect(Array.from(doc.querySelectorAll('trkpt')).map(p => p.getAttribute('lat')))
      .toEqual(['35', '36', '37', '38', '39']);
    const fc = await gpxToGeojson(output);
    expect(fc?.features).toHaveLength(1);
    expect(fc?.features[0].geometry.type).toBe('LineString');
    expect(fc?.features[0].geometry.coordinates).toHaveLength(5);
  });

  it('ルートだけのファイルも1本にし、標高・時刻・拡張情報・メタデータを保持する', () => {
    const input = `<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:ext="urn:test" version="1.1" creator="Test">
      <rte><name>Route</name><rtept lat="35" lon="139"><ele>123</ele>
        <time>2026-11-28T00:00:00Z</time><extensions><ext:value>42</ext:value></extensions>
      </rtept></rte>
    </gpx>`;
    const doc = parseGpx(mergeGpxTexts([input, input]));
    expect(doc.querySelectorAll('rte')).toHaveLength(0);
    expect(doc.querySelectorAll('trkseg')).toHaveLength(1);
    expect(doc.querySelectorAll('trkpt')).toHaveLength(2);
    expect(doc.querySelector('trk > name')?.textContent).toBe('Route');
    for (const point of Array.from(doc.querySelectorAll('trkpt'))) {
      expect(point.querySelector('ele')?.textContent).toBe('123');
      expect(point.querySelector('time')?.textContent).toBe('2026-11-28T00:00:00Z');
      expect(point.getElementsByTagNameNS('urn:test', 'value')[0]?.textContent).toBe('42');
    }
  });

  it('区間のextensionsは点列の後ろにまとめ、全ての点を同じ区間に入れる', () => {
    const input = `<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:ext="urn:test" version="1.1">
      <trk><trkseg><trkpt lat="35" lon="139"><extensions><ext:point>1</ext:point></extensions></trkpt>
        <extensions><ext:segment>A</ext:segment></extensions></trkseg>
        <trkseg><trkpt lat="36" lon="140"/><extensions><ext:segment>B</ext:segment></extensions></trkseg>
      </trk></gpx>`;
    const doc = parseGpx(mergeGpxTexts([input]));
    expect(Array.from(doc.querySelector('trkseg')!.children).map(e => e.localName))
      .toEqual(['trkpt', 'trkpt', 'extensions']);
    expect(doc.getElementsByTagNameNS('urn:test', 'segment')).toHaveLength(2);
    expect(doc.getElementsByTagNameNS('urn:test', 'point')).toHaveLength(1);
  });

  it('ウェイポイントだけなら空のトラックを追加しない', () => {
    const doc = parseGpx(mergeGpxTexts([
      '<gpx xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="35" lon="139"/></gpx>',
    ]));
    expect(doc.querySelectorAll('wpt')).toHaveLength(1);
    expect(doc.querySelectorAll('trk')).toHaveLength(0);
  });

  it('単独GPXの再出力でもgpx直下のextensionsを失わない', () => {
    const input = `<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:ext="urn:test" version="1.1">
      <trk><trkseg><trkpt lat="35" lon="139"/></trkseg></trk>
      <extensions><ext:courseId>course-123</ext:courseId></extensions>
    </gpx>`;
    const doc = parseGpx(mergeGpxTexts([input]));
    const extensions = doc.querySelector('gpx > extensions');
    expect(extensions?.getElementsByTagNameNS('urn:test', 'courseId')[0]?.textContent)
      .toBe('course-123');
    expect(doc.documentElement.lastElementChild).toBe(extensions);
  });

  it('メタデータのないトラックに名前つきルートを連結しても名前を保持する', () => {
    const doc = parseGpx(mergeGpxTexts([
      '<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="35" lon="139"/></trkseg></trk></gpx>',
      '<gpx xmlns="http://www.topografix.com/GPX/1/1"><rte><name>Route</name><rtept lat="36" lon="140"/></rte></gpx>',
    ]));
    expect(doc.querySelector('trk > name')?.textContent).toBe('Route');
    expect(doc.querySelectorAll('trkseg')).toHaveLength(1);
    expect(doc.querySelectorAll('trkpt')).toHaveLength(2);
  });

  it('namespaceプレフィックスが衝突する場合エラーを投げる', () => {
    const gpxA = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="A"
     xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:ext="http://example.com/ext/v1">
  <trk><trkseg><trkpt lat="35" lon="139"/></trkseg></trk>
</gpx>`;
    const gpxB = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="B"
     xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:ext="http://example.com/ext/v2">
  <trk><trkseg><trkpt lat="36" lon="140"/></trkseg></trk>
</gpx>`;
    expect(() => mergeGpxTexts([gpxA, gpxB])).toThrow('namespace prefix conflict');
  });

  it('namespace URIのXML特殊文字をエスケープして再読み込みできる', () => {
    const input = `<gpx xmlns="http://www.topografix.com/GPX/1/1"
      xmlns:ext="https://example.org/?a=1&amp;b=2" version="1.1">
      <trk><trkseg><trkpt lat="35" lon="139"><extensions><ext:value>42</ext:value></extensions></trkpt>
        <trkpt lat="35.01" lon="139.01"/></trkseg></trk>
    </gpx>`;
    const output = mergeGpxTexts([input]);
    const doc = parseGpx(output);
    expect(doc.getElementsByTagNameNS('https://example.org/?a=1&b=2', 'value')[0]?.textContent)
      .toBe('42');
    expect(output.match(/xmlns:ext=/g)).toHaveLength(1);
  });

  it('creator属性のXML特殊文字がエスケープされる', () => {
    const gpxSpecial = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="App &amp; Co"
     xmlns="http://www.topografix.com/GPX/1/1">
  <trk><trkseg><trkpt lat="35" lon="139"/></trkseg></trk>
</gpx>`;
    const result = mergeGpxTexts([gpxSpecial, gpx2]);
    expect(result).toContain('creator="App &amp; Co"');
  });
});

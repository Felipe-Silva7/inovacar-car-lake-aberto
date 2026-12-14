import type { MultiPolygon, Polygon, Position } from 'geojson';

export type Perimeter = Polygon | MultiPolygon;

export function writeWkb(geometry: Perimeter) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const polygonLength = (rings: Position[][]) => 9 + rings.reduce((size, ring) => size + 4 + ring.length * 16, 0);
  const view = new DataView(new ArrayBuffer(polygons.reduce((size, polygon) => size + polygonLength(polygon), geometry.type === 'Polygon' ? 0 : 9)));
  let offset = 0;
  function header(type: number, count: number) {
    view.setUint8(offset++, 1);
    view.setUint32(offset, type, true); offset += 4;
    view.setUint32(offset, count, true); offset += 4;
  }
  if (geometry.type === 'MultiPolygon') header(6, polygons.length);
  for (const rings of polygons) {
    header(3, rings.length);
    for (const ring of rings) {
      view.setUint32(offset, ring.length, true); offset += 4;
      for (const [x, y] of ring) {
        view.setFloat64(offset, x, true); offset += 8;
        view.setFloat64(offset, y, true); offset += 8;
      }
    }
  }
  return Array.from(new Uint8Array(view.buffer), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function readWkb(value: string | Uint8Array): Perimeter {
  const bytes = typeof value === 'string' ? Uint8Array.from(value.match(/.{2}/g) ?? [], pair => Number.parseInt(pair, 16)) : value;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  function read(): Perimeter {
    const littleEndian = view.getUint8(offset++) === 1;
    const uint = () => { const value = view.getUint32(offset, littleEndian); offset += 4; return value; };
    const double = () => { const value = view.getFloat64(offset, littleEndian); offset += 8; return value; };
    const encodedType = uint();
    const dimensions = Math.floor(encodedType / 1000);
    const type = encodedType % 1000;
    const count = uint();
    if (dimensions > 3 || count > Math.floor((view.byteLength - offset) / 4)) throw new Error('Geometria WKB inválida.');
    if (type === 3) return { type: 'Polygon', coordinates: Array.from({ length: count }, () => {
      const points = uint();
      const extraBytes = dimensions === 3 ? 16 : dimensions === 0 ? 0 : 8;
      if (points > Math.floor((view.byteLength - offset) / (16 + extraBytes))) throw new Error('Geometria WKB inválida.');
      return Array.from({ length: points }, () => {
        const position = [double(), double()];
        offset += extraBytes;
        return position;
      });
    }) };
    if (type === 6) return { type: 'MultiPolygon', coordinates: Array.from({ length: count }, () => {
      const polygon = read();
      if (polygon.type !== 'Polygon') throw new Error('Geometria WKB inválida.');
      return polygon.coordinates;
    }) };
    throw new Error('Geometria WKB não suportada. Use polígonos ou multipolígonos.');
  }
  return read();
}

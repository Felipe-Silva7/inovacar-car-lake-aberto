import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import proj4, { type Converter } from 'proj4';
import type { Position } from 'geojson';
import type { InputFeature } from './importSicar';
import { readWkb, type Perimeter } from './wkb';

const quoteIdentifier = (value: string) => '"' + value.replaceAll('"', '""') + '"';
let runtime: ReturnType<typeof initSqlJs> | undefined;

function polygonFromGeoPackage(bytes: Uint8Array, srsId: number, transform: Converter): Perimeter | null {
  if (bytes.length < 8 || bytes[0] !== 0x47 || bytes[1] !== 0x50 || bytes[2] !== 0) return null;
  const flags = bytes[3];
  if (flags & 0b11110000) return null; // Extension, empty geometry, or reserved bits.
  const envelopeSize = [0, 32, 48, 48, 64][(flags >> 1) & 7];
  if (envelopeSize === undefined || bytes.length <= 8 + envelopeSize) return null;
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getInt32(4, (flags & 1) !== 0) !== srsId) return null;
  try {
    const geometry = readWkb(bytes.subarray(8 + envelopeSize));
    const convertRings = (rings: Position[][]) => rings.map(ring => ring.map(([x, y]) => transform.forward([x, y])));
    return geometry.type === 'Polygon' ? { type: 'Polygon', coordinates: convertRings(geometry.coordinates) } :
      { type: 'MultiPolygon', coordinates: geometry.coordinates.map(convertRings) };
  } catch {
    return null;
  }
}

export async function readGeoPackage(bytes: Uint8Array, maxRecords: number): Promise<InputFeature[]> {
  if (new TextDecoder().decode(bytes.subarray(0, 16)) !== 'SQLite format 3\0') throw new Error('O arquivo não é um GeoPackage SQLite válido.');
  runtime ??= initSqlJs({ locateFile: () => wasmUrl }).catch(error => { runtime = undefined; throw error; });
  const SQL = await runtime;
  const db = new SQL.Database(bytes);
  try {
    db.run('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF;');
    const candidates = db.exec(`SELECT gc.table_name, gc.column_name, gc.srs_id, s.definition, s.organization, s.organization_coordsys_id
      FROM gpkg_geometry_columns gc
      JOIN gpkg_contents c ON c.table_name = gc.table_name AND c.data_type = 'features'
      JOIN gpkg_spatial_ref_sys s ON s.srs_id = gc.srs_id
      JOIN sqlite_master m ON m.name = gc.table_name AND m.type = 'table' AND UPPER(m.sql) NOT LIKE 'CREATE VIRTUAL%'
      WHERE UPPER(gc.geometry_type_name) IN ('POLYGON', 'MULTIPOLYGON', 'GEOMETRY')`)[0]?.values ?? [];
    const preferred = candidates.filter(([name]) => /area[_ -]?imovel|perimetro|sicar[_ -]?imoveis/i.test(String(name).normalize('NFD').replace(/\p{Diacritic}/gu, '')));
    const layers = preferred.length ? preferred : candidates;
    if (layers.length !== 1) throw new Error('O GeoPackage deve identificar uma camada de perímetros. Se houver várias candidatas, exporte apenas a camada de imóveis.');
    const [table, geometryName, srs, definition, authority, code] = layers[0];
    let transform: Converter;
    try {
      const epsg = `EPSG:${code}`;
      const hasDefinition = String(authority).toUpperCase() === 'EPSG' && proj4.defs(epsg);
      transform = proj4(hasDefinition ? epsg : String(definition), 'EPSG:4326');
    } catch {
      throw new Error('O sistema de coordenadas da camada do GeoPackage não é reconhecido.');
    }
    const statement = db.prepare(`SELECT * FROM ${quoteIdentifier(String(table))} LIMIT ${maxRecords + 1}`);
    const features: InputFeature[] = [];
    try {
      while (statement.step()) {
        const properties = statement.getAsObject();
        const geometry = properties[String(geometryName)];
        delete properties[String(geometryName)];
        features.push({ type: 'Feature', properties, geometry: geometry instanceof Uint8Array ? polygonFromGeoPackage(geometry, Number(srs), transform) : null });
      }
      return features;
    } finally {
      statement.free();
    }
  } catch (error) {
    if (error instanceof Error && /no such table: gpkg_/i.test(error.message)) throw new Error('O arquivo SQLite está sem as tabelas obrigatórias de um GeoPackage.');
    throw error;
  } finally {
    db.close();
  }
}

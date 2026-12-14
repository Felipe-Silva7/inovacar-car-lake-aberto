import { readWkb } from './wkb';
import type { Manifest, Partition, QuerySettings, RecordRow } from './data';
import { cityPartition, dataUrl } from './data';

export type QueryResult = { rows: RecordRow[]; ms: number; fetched: number; partition: Partition };
type Connection = import('@duckdb/duckdb-wasm').AsyncDuckDBConnection;
type Database = import('@duckdb/duckdb-wasm').AsyncDuckDB;
let runtime: Promise<{ db: Database; connection: Connection }> | undefined;

export function getRuntime() {
  runtime ??= (async () => {
    const [duckdb, wasm, script] = await Promise.all([
      import('@duckdb/duckdb-wasm'),
      import('@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url'),
      import('@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url'),
    ]);
    const worker = new Worker(script.default);
    try {
      const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
      await db.instantiate(wasm.default);
      const connection = await db.connect();
      await connection.query('SET enable_geoparquet_conversion = false');
      return { db, connection };
    } catch (error) {
      worker.terminate();
      throw error;
    }
  })().catch(error => { runtime = undefined; throw error; });
  return runtime;
}
const revisions = new Map<string, Promise<number>>();

export function querySql(settings: QuerySettings, partition: Partition) {
  const fields = settings.columns.map(field => field === 'geometry' ? 'hex(geometry) AS geometry' : field);
  return `SELECT\n    ${fields.join(',\n    ')}\nFROM read_parquet(\n    '${partition.path}', hive_partitioning = false\n)\nWHERE area_ha ${settings.strict ? '>' : '>='} ${settings.min};`;
}

export async function executeQuery(settings: QuerySettings, manifest: Manifest): Promise<QueryResult> {
  const partition = cityPartition(manifest, settings.city);
  if (!partition || !settings.columns.length || !Number.isFinite(settings.min) || settings.min < 0) {
    throw new Error('Selecione um município e ao menos uma coluna. Informe uma área mínima válida.');
  }
  const { db, connection } = await getRuntime();
  const existing = revisions.get(partition.path);
  const register = existing ?? (async () => {
    const response = await fetch(dataUrl(partition.path, manifest));
    if (!response.ok) throw new Error(`Partição indisponível (${response.status}).`);
    const buffer = new Uint8Array(await response.arrayBuffer());
    await db.registerFileBuffer(partition.path, buffer);
    return buffer.byteLength;
  })().catch(error => { revisions.delete(partition.path); throw error; });
  revisions.set(partition.path, register);
  const downloaded = await register;
  const start = performance.now();
  const result = await connection.query(querySql(settings, partition));
  const ms = performance.now() - start;
  const rows = result.toArray().map(row => {
    const item = row.toJSON() as RecordRow;
    if (typeof item.geometry === 'string') item.geometry = readWkb(item.geometry);
    return item;
  });
  return { rows, ms, fetched: existing ? 0 : downloaded, partition };
}

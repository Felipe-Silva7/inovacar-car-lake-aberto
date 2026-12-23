import { tableFromArrays } from "apache-arrow";
import area from "@turf/area";
import { unzipSync } from "fflate";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import GeometryFactory from "jsts/org/locationtech/jts/geom/GeometryFactory.js";
import GeoJSONReader from "jsts/org/locationtech/jts/io/GeoJSONReader.js";
import IsValidOp from "jsts/org/locationtech/jts/operation/valid/IsValidOp.js";
import proj4 from "proj4";
import { parseShp, parseDbf } from "shpjs";
import {
  attachLocalFiles,
  LOTS_PATH,
  MANIFEST_PATH,
  type Lot,
  type Manifest,
  type Partition,
  type Property,
  type RecordRow,
} from "./data";
import { getRuntime } from "./queryEngine";
import { writeWkb, type Perimeter } from "./wkb";

const MiB = 1024 ** 2;
const IMPORT_LIMIT_MIB = 40;
const MAX_RECORDS = 25_000;
export type InputFeature = Feature<Geometry | null, RecordRow | null>;
const decoder = new TextDecoder();
const geometryReader = new GeoJSONReader(new GeometryFactory());
const arrayBuffer = (bytes: Uint8Array) => Uint8Array.from(bytes).buffer;
const slug = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "") || "municipio";

async function readZip(buffer: ArrayBuffer) {
  let total = 0;
  const files = unzipSync(new Uint8Array(buffer), {
    filter: (entry) => {
      if (
        !/\.(shp|dbf|prj|cpg|cst|gpkg)$/i.test(entry.name) ||
        entry.name.startsWith("__MACOSX/")
      )
        return false;
      total += entry.originalSize;
      if (total > 120 * MiB)
        throw new Error(
          "O ZIP excede 120 MiB descompactado. Use um recorte municipal menor.",
        );
      return true;
    },
  });
  const entries = new Map(
    Object.entries(files).map(([name, value]) => [name.toLowerCase(), value]),
  );
  const shapes = [...entries.keys()].filter((name) => name.endsWith(".shp"));
  const packages = [...entries].filter(([name]) => name.endsWith(".gpkg"));
  if (!shapes.length && packages.length === 1) {
    const { readGeoPackage } = await import("./geoPackage");
    return {
      features: await readGeoPackage(packages[0][1], MAX_RECORDS),
      format: "GeoPackage ZIP",
    };
  }
  const layers =
    shapes.length <= 1
      ? shapes
      : shapes.filter((name) =>
          /(^|\/)(area[_-]?imovel|sicar[_-]imoveis)([_.-]|$)/i.test(name),
        );
  if (!layers.length)
    throw new Error(
      "O ZIP deve conter a camada de perímetros dos imóveis (.shp, .dbf e .prj).",
    );
  const features = layers.flatMap<InputFeature>((name) => {
    const base = name.slice(0, -4);
    const dbf = entries.get(`${base}.dbf`);
    const prj = entries.get(`${base}.prj`);
    if (!dbf || !prj)
      throw new Error(
        "Inclua os arquivos .dbf e .prj correspondentes ao .shp no ZIP original.",
      );
    const projection = decoder.decode(prj).trim();
    try {
      const [x, y] = proj4(projection, "EPSG:4326").forward([0, 0]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error();
    } catch {
      throw new Error(
        "O sistema de coordenadas do arquivo .prj não é reconhecido.",
      );
    }
    const encoding =
      entries.get(`${base}.cpg`) ??
      entries.get(`${base}.cst`) ??
      new Uint8Array();
    const geometries = parseShp(arrayBuffer(entries.get(name)!), projection);
    const properties = parseDbf(arrayBuffer(dbf), arrayBuffer(encoding));
    if (geometries.length !== properties.length)
      throw new Error(
        "O .shp e o .dbf têm quantidades diferentes de registros.",
      );
    return geometries.map((geometry, index) => ({
      type: "Feature",
      geometry,
      properties: properties[index] ?? {},
    }));
  });
  return { features, format: "Shapefile ZIP" };
}

function readGeoJson(buffer: ArrayBuffer): InputFeature[] {
  const content = JSON.parse(decoder.decode(buffer)) as FeatureCollection & {
    crs?: unknown;
  };
  if (content?.type !== "FeatureCollection" || !Array.isArray(content.features))
    throw new Error("Envie um GeoJSON do tipo FeatureCollection.");
  if (content.crs && !/4326|CRS84/i.test(JSON.stringify(content.crs)))
    throw new Error("Exporte o GeoJSON em WGS 84.");
  return content.features;
}

function bounds(geometry: Perimeter): [number, number, number, number] {
  const box: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];
  const rings =
    geometry.type === "Polygon"
      ? geometry.coordinates
      : geometry.coordinates.flat();
  for (const ring of rings)
    for (const [x, y] of ring) {
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        Math.abs(x) > 180 ||
        Math.abs(y) > 90
      )
        return [NaN, NaN, NaN, NaN];
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
  return box;
}

function validAreaHa(geometry: Perimeter) {
  try {
    if (
      !bounds(geometry).every(Number.isFinite) ||
      !IsValidOp.isValid(geometryReader.read(geometry))
    )
      return 0;
    return area(geometry) / 10_000;
  } catch {
    return 0;
  }
}

const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
function normalize(features: InputFeature[], version: string) {
  const stats = {
    duplicados: 0,
    invalidos: 0,
    ausentes_tratados: 0,
    campos_invalidos: 0,
  };
  const groups = new Map<string, Lot[]>();
  const ids = new Set<string>();
  let first: Manifest["amostra_entrada"] | undefined;
  for (const item of features) {
    const raw = Object.fromEntries(
      Object.entries(item?.properties ?? {}).map(([key, value]) => [
        key.toLowerCase(),
        value,
      ]),
    );
    const id = text(
      raw.cod_imovel ?? raw.codigo_car ?? raw.id_car,
    ).toUpperCase();
    const uf = (text(raw.uf ?? raw.estado) || id.slice(0, 2)).toUpperCase();
    const city = text(
      raw.municipio ??
        raw.nome_municipio ??
        raw.nom_munici ??
        raw.cod_munici ??
        raw.cod_municipio_ibge,
    );
    if (!id || !/^[A-Z]{2}$/.test(uf) || !city) {
      stats.campos_invalidos++;
      continue;
    }
    if (ids.has(id)) {
      stats.duplicados++;
      continue;
    }
    const geometry = item?.geometry;
    if (
      !geometry ||
      (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon")
    ) {
      stats.invalidos++;
      continue;
    }
    const measured = validAreaHa(geometry);
    if (!Number.isFinite(measured) || measured <= 0) {
      stats.invalidos++;
      continue;
    }
    const declared = text(raw.area ?? raw.num_area ?? raw.area_ha).replace(
      ",",
      ".",
    );
    const validArea =
      declared !== "" &&
      Number.isFinite(Number(declared)) &&
      Number(declared) > 0;
    const category = text(raw.tipo_imove ?? raw.tipo_imovel ?? raw.categoria);
    if (!validArea || !category) stats.ausentes_tratados++;
    const lot: Lot = {
      type: "Feature",
      geometry,
      properties: {
        codigo_car: id,
        uf,
        municipio: city,
        area_ha: validArea ? Number(declared) : Number(measured.toFixed(2)),
        categoria: category || "não informada",
        versao: version,
      },
    };
    ids.add(id);
    const group = groups.get(city) ?? [];
    group.push(lot);
    groups.set(city, group);
    first ??= {
      type: "Feature",
      geometry,
      properties: {
        codigo_origem: id,
        uf,
        municipio: city,
        area_declarada: declared || null,
        tipo_imovel: category || null,
      },
    };
  }
  const lots = [...groups.values()].flat();
  if (!lots.length || !first)
    throw new Error(
      "Nenhum perímetro válido. Confira se a camada contém código do imóvel, município, UF e geometria.",
    );
  if (new Set(lots.map((lot) => lot.properties.uf)).size !== 1)
    throw new Error("Use um arquivo de perímetros de uma única UF por vez.");
  return { stats, groups, lots, first };
}

const jsonBlob = (value: unknown) =>
  new Blob([JSON.stringify(value)], { type: "application/json" });
const fields = [
  "codigo_car",
  "uf",
  "municipio",
  "area_ha",
  "categoria",
  "versao",
] as const satisfies readonly (keyof Property)[];

async function writePartition(lots: Lot[], path: string, key: string) {
  const { db, connection } = await getRuntime();
  const boxes = lots.map((lot) => bounds(lot.geometry));
  const bbox = boxes.reduce(
    (a, b) =>
      [
        Math.min(a[0], b[0]),
        Math.min(a[1], b[1]),
        Math.max(a[2], b[2]),
        Math.max(a[3], b[3]),
      ] as typeof a,
  );
  const geo: Partition["geo"] = {
    version: "1.1.0",
    primary_column: "geometry",
    columns: {
      geometry: {
        encoding: "WKB",
        geometry_types: [...new Set(lots.map((lot) => lot.geometry.type))],
        bbox,
        covering: {
          bbox: {
            xmin: ["bbox", "xmin"],
            ymin: ["bbox", "ymin"],
            xmax: ["bbox", "xmax"],
            ymax: ["bbox", "ymax"],
          },
        },
      },
    },
  };
  const data = tableFromArrays({
    codigo_car: lots.map((lot) => lot.properties.codigo_car),
    uf: lots.map((lot) => lot.properties.uf),
    municipio: lots.map((lot) => lot.properties.municipio),
    area_ha: lots.map((lot) => lot.properties.area_ha),
    categoria: lots.map((lot) => lot.properties.categoria),
    versao: lots.map((lot) => lot.properties.versao),
    wkb: lots.map((lot) => writeWkb(lot.geometry)),
    xmin: boxes.map((box) => box[0]),
    ymin: boxes.map((box) => box[1]),
    xmax: boxes.map((box) => box[2]),
    ymax: boxes.map((box) => box[3]),
  });
  const table = `entrada_${key}`;
  const temporary = `${table}.parquet`;
  try {
    await connection.insertArrowTable(data, { name: table });
    await connection.query(
      `COPY (SELECT ${fields.join(", ")}, unhex(wkb) AS geometry, struct_pack(xmin := xmin, ymin := ymin, xmax := xmax, ymax := ymax) AS bbox FROM ${table}) TO '${temporary}' (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 2048, KV_METADATA {geo: '${JSON.stringify(geo)}'})`,
    );
    const chunks = await connection.query(
      `SELECT row_group_id, row_group_num_rows, path_in_schema, total_compressed_size FROM parquet_metadata('${temporary}')`,
    );
    const groups = new Map<number, Partition["grupos"][number]>();
    for (const row of chunks.toArray()) {
      const id = Number(row.row_group_id);
      const group = groups.get(id) ?? {
        registros: Number(row.row_group_num_rows),
        colunas: [],
      };
      group.colunas.push({
        nome: String(row.path_in_schema),
        bytes_comprimidos: Number(row.total_compressed_size),
      });
      groups.set(id, group);
    }
    const bytes = Uint8Array.from(await db.copyFileToBuffer(temporary));
    const sha = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const partition: Partition = {
      municipio: lots[0].properties.municipio,
      slug: key,
      path,
      sha256: Array.from(sha, (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join(""),
      bytes: bytes.byteLength,
      registros: lots.length,
      compressao: "ZSTD",
      geo,
      grupos: [...groups.values()],
      esquema: [
        ...fields.map((nome) => ({
          nome,
          tipo: nome === "area_ha" ? "double" : "string",
        })),
        { nome: "geometry", tipo: "binary (WKB)" },
        { nome: "bbox", tipo: "struct (xmin, ymin, xmax, ymax)" },
      ],
      previa: lots.slice(0, 5).map((lot) => lot.properties),
    };
    return {
      partition,
      blob: new Blob([bytes], { type: "application/vnd.apache.parquet" }),
    };
  } finally {
    await connection.query(`DROP TABLE IF EXISTS ${table}`);
    await db.dropFile(temporary).catch(() => undefined);
  }
}

export async function importSicar(file: File): Promise<Manifest> {
  if (file.size > IMPORT_LIMIT_MIB * MiB)
    throw new Error(
      `Use um ZIP, GPKG ou GeoJSON de até ${IMPORT_LIMIT_MIB} MiB. Prefira um recorte municipal.`,
    );
  const name = file.name.toLowerCase();
  const bytes = await file.arrayBuffer();
  let imported: { features: InputFeature[]; format: string };
  if (name.endsWith(".zip")) {
    imported = await readZip(bytes);
  } else if (name.endsWith(".gpkg")) {
    const { readGeoPackage } = await import("./geoPackage");
    imported = {
      features: await readGeoPackage(new Uint8Array(bytes), MAX_RECORDS),
      format: "GeoPackage",
    };
  } else if (/\.(geojson|json)$/.test(name)) {
    imported = { features: readGeoJson(bytes), format: "GeoJSON" };
  } else {
    throw new Error("Escolha um Shapefile ZIP, GeoPackage (.gpkg) ou GeoJSON.");
  }
  const { features, format } = imported;
  if (features.length > MAX_RECORDS)
    throw new Error(
      "A importação local aceita até 25.000 registros por arquivo.",
    );
  const now = new Date().toISOString();
  const version = now.slice(0, 10);
  const { stats, groups, lots, first } = normalize(features, version);
  const unique = crypto.randomUUID().replaceAll("-", "");
  const inputPath = `raw/car/${file.name.split(/[\\/]/).at(-1)}`;
  const files = new Map<string, Blob>([
    [inputPath, file],
    [LOTS_PATH, jsonBlob({ type: "FeatureCollection", features: lots })],
  ]);
  const partitions: Partition[] = [];
  for (const [city, group] of groups) {
    const index = partitions.length + 1;
    const path = `processed/car/importacao=${unique}/versao=${version}/uf=${group[0].properties.uf}/municipio=${slug(city)}-${index}/imoveis.parquet`;
    const { partition, blob } = await writePartition(
      group,
      path,
      `${unique}_${index}`,
    );
    partitions.push(partition);
    files.set(path, blob);
  }
  const manifest: Manifest = {
    versao: version,
    atualizado_em: now,
    origem: { arquivo: file.name, formato: format },
    recebidos: features.length,
    publicados: lots.length,
    normalizacao: stats,
    particoes: partitions,
    sem_cobertura: [...groups.keys()],
    amostra_entrada: first,
    entradas: [
      { path: inputPath, bytes: file.size, registros: features.length },
    ],
  };
  files.set(MANIFEST_PATH, jsonBlob(manifest));
  attachLocalFiles(manifest, files);
  return manifest;
}

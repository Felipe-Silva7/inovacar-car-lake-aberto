import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import intersect from '@turf/intersect';
import area from '@turf/area';
import type { Perimeter } from './wkb';

export const COLUMNS = ['codigo_car', 'uf', 'municipio', 'area_ha', 'categoria', 'versao', 'geometry'] as const;
export type Column = typeof COLUMNS[number];
export const CORE_COLUMNS: Column[] = ['codigo_car', 'municipio', 'area_ha'];
export type QuerySettings = { city: string; min: number; columns: Column[]; strict: boolean };
export const DEFAULT_QUERY: QuerySettings = { city: '', min: 100, columns: CORE_COLUMNS, strict: false };
export const SCENARIO_QUERY: QuerySettings = { ...DEFAULT_QUERY, strict: true };
export type Property = { codigo_car: string; uf: string; municipio: string; area_ha: number; categoria: string; versao: string };
export type Lot = Feature<Perimeter, Property>;
export type LayerProperties = { id: string; municipio: string; tipo: string; fonte: string; versao: string };
export type Layer = Feature<Polygon, LayerProperties>;
export type RecordRow = Record<string, unknown>;
export type Partition = {
  municipio: string; slug: string; path: string; sha256: string; bytes: number; registros: number; compressao: string;
  esquema: { nome: string; tipo: string }[];
  geo: { version: string; primary_column: string; columns: { geometry: { encoding: string; geometry_types: string[]; bbox: number[]; crs?: unknown; covering?: unknown } } };
  grupos: { registros: number; colunas: { nome: string; bytes_comprimidos: number }[] }[];
  previa: Property[];
};
export type Manifest = {
  versao: string; atualizado_em: string; recebidos: number; publicados: number;
  normalizacao: { duplicados: number; invalidos: number; ausentes_tratados: number; campos_invalidos?: number };
  origem: { arquivo: string; formato: string };
  particoes: Partition[]; sem_cobertura: string[]; amostra_entrada: Feature<Perimeter, RecordRow>;
  entradas: { path: string; bytes: number; registros: number }[];
};
export const MANIFEST_PATH = 'published/manifest.json';
export const LOTS_PATH = 'published/imoveis.geojson';
const localUrls = new WeakMap<Manifest, Map<string, string>>();
export function attachLocalFiles(manifest: Manifest, files: Map<string, Blob>) {
  localUrls.set(manifest, new Map(Array.from(files, ([path, blob]) => [path, URL.createObjectURL(blob)])));
}
export function releaseLocalFiles(manifest: Manifest) {
  localUrls.get(manifest)?.forEach(url => URL.revokeObjectURL(url));
  localUrls.delete(manifest);
}
export function dataUrl(path: string, manifest: Manifest) {
  const url = localUrls.get(manifest)?.get(path);
  if (!url) throw new Error(`Arquivo indisponível no snapshot atual: ${path}.`);
  return url;
}
export async function loadData<T>(path: string, manifest: Manifest): Promise<T> {
  const response = await fetch(dataUrl(path, manifest));
  if (!response.ok) throw new Error(`Falha ao abrir ${path} (${response.status}).`);
  return response.json() as Promise<T>;
}
type SpatialAssets = { lots: FeatureCollection<Perimeter, Property>; layers: FeatureCollection<Polygon, LayerProperties> };
const spatialAssets = new WeakMap<Manifest, Promise<SpatialAssets>>();
export function loadSpatial(manifest: Manifest): Promise<SpatialAssets> {
  let current = spatialAssets.get(manifest);
  if (!current) {
    current = loadData<SpatialAssets['lots']>(LOTS_PATH, manifest)
      .then(lots => ({ lots, layers: { type: 'FeatureCollection' as const, features: [] } }))
      .catch(error => { spatialAssets.delete(manifest); throw error; });
    spatialAssets.set(manifest, current);
  }
  return current;
}

export type Evidence = {
  tipo: 'sobreposicao_ambiental'; fonte: string; camada: string; identificador_camada: string; area_intersecao_ha: number;
  versao_dados: string; geometria: Polygon | MultiPolygon;
};
export type Assessment = {
  codigo_car: string; resultado: 'sem_alertas_nas_regras_avaliadas' | 'alerta_identificado' | 'dados_insuficientes';
  regras_avaliadas: string[]; evidencias: Evidence[]; motivo?: string;
};
export const RULES = ['interseção de área com camada ambiental'];
export const OUTCOMES = {
  sem_alertas_nas_regras_avaliadas: 'Sem alertas nas regras avaliadas',
  alerta_identificado: 'Alerta identificado',
  dados_insuficientes: 'Dados insuficientes',
};
export function assess(code: string, lot: Lot | undefined, layers: Layer[], manifest: Manifest): Assessment {
  if (!lot || manifest.sem_cobertura.includes(lot.properties.municipio)) {
    return { codigo_car: code, resultado: 'dados_insuficientes', regras_avaliadas: [], evidencias: [],
      motivo: lot ? 'Município sem cobertura ambiental no arquivo importado.' : 'Identificador ausente no arquivo importado.' };
  }
  const evidencias = layers.filter(layer => layer.properties.municipio === lot.properties.municipio).flatMap(layer => {
    const result = intersect({ type: 'FeatureCollection', features: [lot, layer] });
    if (!result) return [];
    const hectares = area(result) / 10_000;
    return hectares <= 0 ? [] : [{
      tipo: 'sobreposicao_ambiental' as const, fonte: layer.properties.fonte, camada: layer.properties.tipo,
      identificador_camada: layer.properties.id, area_intersecao_ha: Math.round(hectares * 100) / 100,
      versao_dados: layer.properties.versao, geometria: result.geometry,
    }];
  });
  return { codigo_car: code, resultado: evidencias.length ? 'alerta_identificado' : 'sem_alertas_nas_regras_avaliadas',
    regras_avaliadas: RULES, evidencias };
}

export function formatBytes(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KiB`;
}
export const formatNumber = (value: number) => value.toLocaleString('pt-BR');
export const jsonBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
export const json = (value: unknown) => JSON.stringify(value, null, 2);
export function downloadJson(value: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([json(value)], { type: 'application/geo+json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
export const cityPartition = (manifest: Manifest, city: string) => manifest.particoes.find(part => part.municipio === city);

import { type Assessment, type Manifest } from './data';

export function getStepArtifacts(manifest: Manifest, spatial: Assessment | null = null, spatialError = '', requests = 0) {
  const first = manifest.particoes[0];
  const available = manifest.particoes.map(part => ({ municipio: part.municipio, arquivo: part.path, sha256: part.sha256, bytes: part.bytes }));
  const input = {
    sources: manifest.amostra_entrada, ingest: manifest.entradas, normalize: manifest.amostra_entrada,
    parquet: { registros: manifest.publicados, exemplo: first.previa[0] }, spatial: { imovel: first.previa[0], camadas: 'sem cobertura' },
    publish: { arquivos: available }, cdn: { solicitacao: first.path }, api: { endpoint: '/v1/imoveis', uf: first.previa[0].uf, municipio: first.municipio },
    bank: { imoveis: first.previa.slice(0, 3).map(lot => lot.codigo_car) }, portal: { municipio: first.municipio },
    research: { municipio: first.municipio, area_ha: '> 100', colunas: ['codigo_car', 'municipio', 'area_ha'] },
  };
  const output = {
    sources: { entradas: manifest.entradas }, ingest: { recebidos: manifest.recebidos, validacao: 'arquivo local processado', registros_rejeitados_na_normalizacao: manifest.normalizacao },
    normalize: { exemplo: first.previa[0], controles: manifest.normalizacao },
    parquet: { coluna_geometria: first.geo.primary_column, bbox: first.geo.columns.geometry.bbox, grupo_inicial: first.grupos[0], formato: `GeoParquet ${first.geo.version}` },
    spatial: spatial ?? { situacao: spatialError || 'Abra a etapa de cruzamento para calcular a evidência de exemplo.' }, publish: { versao: manifest.versao, arquivos: available },
    cdn: { simulado: true, atendidas: requests, hits: Math.max(0, requests - 1), misses: Math.min(1, requests), particao: first.municipio },
    api: { contrato: `GET /v1/imoveis?uf=${first.previa[0].uf}&municipio=${encodeURIComponent(first.municipio)}`, sql_equivalente: 'SELECT codigo_car, municipio, area_ha FROM imoveis WHERE uf = ? AND municipio = ?', amostra: first.previa[0] },
    bank: { destino: 'API Playground', versao: manifest.versao }, portal: { amostra: first.previa[0] }, research: { particao: first.path },
  };
  return { input, output };
}

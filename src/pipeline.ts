import { useEffect, useState } from 'react';
import { Radio, Import, SlidersHorizontal, Layers3, ScanLine, UploadCloud, Globe2, Braces, Landmark, Building2, FlaskConical } from 'lucide-react';
import type { Manifest } from './data';
import { formatNumber } from './data';

export const PIPELINE_VERSION = '0.1.0';
export const STEPS = [
  { id: 'sources', number: '01', title: 'Fontes de dados', subtitle: 'Arquivo local', icon: Radio, family: 'source', description: 'Recebe um GeoPackage, Shapefile ZIP ou GeoJSON com os perímetros fornecidos pelo usuário.' },
  { id: 'ingest', number: '02', title: 'Ingestão', subtitle: 'GPKG · ZIP · GeoJSON', icon: Import, family: 'process', description: 'Recepção e validação estrutural dos arquivos locais de entrada.' },
  { id: 'normalize', number: '03', title: 'Normalização', subtitle: 'Atributos · CRS · qualidade', icon: SlidersHorizontal, family: 'process', description: 'Padronização de atributos, geometria e referência espacial. Registros duplicados e geometrias inválidas são descartados na importação.' },
  { id: 'parquet', number: '04', title: 'GeoParquet', subtitle: 'Colunar · ZSTD · WKB', icon: Layers3, family: 'storage', description: 'Formato de armazenamento colunar com geometrias WKB. O snapshot é particionado por município e versionado na publicação.' },
  { id: 'spatial', number: '05', title: 'Cruzamento espacial', subtitle: 'Turf.js · interseção', icon: ScanLine, family: 'process', description: 'Consulta da cobertura ambiental dos perímetros. Sobreposições dependem de camadas ambientais.' },
  { id: 'publish', number: '06', title: 'Publicação', subtitle: 'Manifesto · snapshot', icon: UploadCloud, family: 'storage', description: 'Um manifesto identifica os arquivos, partições e checksums da versão publicada.' },
  { id: 'cdn', number: '07A', title: 'CDN estática', subtitle: 'Partições · cache', icon: Globe2, family: 'distribution', description: 'Distribuição conceitual de objetos estáticos. O cache pode ser demonstrado no navegador.' },
  { id: 'api', number: '07B', title: 'API dinâmica', subtitle: 'Consultas · evidências', icon: Braces, family: 'distribution', description: 'O contrato de API é executado localmente com os dados do arquivo importado.' },
  { id: 'bank', number: '08A', title: 'Instituição financeira', subtitle: 'Pré-conformidade em lote', icon: Landmark, family: 'consumer', description: 'Consulta as evidências de sobreposição para apoiar a triagem socioambiental.' },
  { id: 'portal', number: '08B', title: 'Portal governamental', subtitle: 'Perímetros e atributos', icon: Building2, family: 'consumer', description: 'Consulta perímetros e atributos do snapshot publicado em um explorador geográfico.' },
  { id: 'research', number: '08C', title: 'Pesquisador', subtitle: 'Download seletivo', icon: FlaskConical, family: 'consumer', description: 'Seleciona a partição, os atributos e o filtro que interessam à pesquisa.' },
] as const;
export type Step = typeof STEPS[number];
export type StepId = Step['id'];
export const GROUPS: StepId[][] = [['sources'], ['ingest'], ['normalize'], ['parquet'], ['spatial'], ['publish'], ['cdn', 'api'], ['bank', 'portal', 'research']];
export type Scenario = 'full' | 'A' | 'B' | 'C';
export type ExecutionState = 'ready' | 'running' | 'paused' | 'done';
export type Entry = { time: string; level: 'INFO' | 'OK' | 'AVISO'; node?: StepId; message: string };
type Run = { state: ExecutionState; stage: number; logs: Entry[]; scenario: Scenario };
const ready = (): Run => ({ state: 'ready', stage: -1, logs: [], scenario: 'full' });
export const STATE_LABELS: Record<ExecutionState, string> = { ready: 'Pronto', running: 'Em execução', paused: 'Pausado', done: 'Concluído' };
export const LAST_STAGE = (scenario: Scenario) => scenario === 'A' ? 5 : GROUPS.length - 1;
export const stamp = (message: string, level: Entry['level'] = 'INFO', node?: StepId): Entry =>
  ({ time: new Date().toLocaleTimeString('pt-BR', { hour12: false }), message, level, node });

function messages(manifest: Manifest): Record<StepId, string> {
  return {
    sources: `Arquivo local recebido: ${manifest.origem.arquivo}.`,
    ingest: `${formatNumber(manifest.recebidos)} registros de imóveis na entrada ${manifest.origem.formato}.`,
    normalize: `${manifest.normalizacao.duplicados} duplicatas, ${manifest.normalizacao.invalidos} geometrias inválidas e ${manifest.normalizacao.campos_invalidos ?? 0} registros sem campos mínimos excluídos.`,
    parquet: `${manifest.particoes.length} arquivos GeoParquet materializados · ZSTD, WKB e metadados geoespaciais.`,
    spatial: 'O arquivo contém perímetros. A avaliação ambiental está sem cobertura.',
    publish: `Manifesto ${manifest.versao} disponível · ${formatNumber(manifest.publicados)} imóveis no snapshot.`,
    cdn: 'Distribuição estática demonstrada. O comportamento de cache é simulado.',
    api: 'Contrato da API disponível no Playground. As operações são locais.',
    bank: 'Consumidor disponível · pré-conformidade em lote.',
    portal: 'Consumidor disponível · perímetros do arquivo importado.',
    research: 'Consumidor disponível · leitura seletiva via DuckDB-Wasm.',
  };
}
function begin(scenario: Scenario, manual: boolean, manifest: Manifest | null): Run {
  return { scenario, stage: manual ? -1 : 0, state: manual ? 'paused' : 'running',
    logs: [stamp(manifest ? 'Dados importados. Exibindo as etapas e os artefatos gerados.' : 'Selecione um arquivo de entrada.'), ...(!manual ? [stamp('Etapa em exibição.', 'INFO', 'sources')] : [])] };
}
function move(run: Run, manifest: Manifest, manual: boolean): Run {
  const stage = run.stage + 1;
  const detail = messages(manifest);
  const logs = [...run.logs, ...(GROUPS[run.stage] ?? []).map(node => stamp(detail[node], 'OK', node))];
  if (stage > LAST_STAGE(run.scenario)) return { ...run, stage, state: 'done', logs: [...logs, stamp('Sequência de demonstração concluída.', 'OK')] };
  return { ...run, stage, state: manual ? 'paused' : 'running', logs: [...logs, ...GROUPS[stage].map(node => stamp('Etapa em exibição.', 'INFO', node))] };
}
export function usePipeline(manifest: Manifest | null) {
  const [run, setRun] = useState(ready);
  useEffect(() => {
    if (run.state !== 'running' || !manifest) return;
    const timeout = setTimeout(() => setRun(value => value === run ? move(value, manifest, false) : value), 820);
    return () => clearTimeout(timeout);
  }, [run, manifest]);
  return {
    ...run,
    start: (scenario: Scenario = 'full', snapshot = manifest) => setRun(begin(scenario, false, snapshot)),
    next: () => { if (manifest) setRun(value => move(value.state === 'ready' || value.state === 'done' ? begin('full', true, manifest) : value, manifest, true)); },
    pause: () => setRun(value => value.state === 'running' ? { ...value, state: 'paused', logs: [...value.logs, stamp('Reprodução pausada.')] } : value),
    resume: () => setRun(value => value.state === 'paused' ? { ...value, state: 'running', logs: [...value.logs, stamp('Reprodução retomada.')] } : value),
    reset: () => setRun(ready()),
  };
}
export type Pipeline = ReturnType<typeof usePipeline>;

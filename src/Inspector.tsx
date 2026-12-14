import { useState } from 'react';
import { ArrowUpRight, Database, FileText, PanelRightClose, Terminal, Upload } from 'lucide-react';
import { dataUrl, formatBytes, formatNumber, MANIFEST_PATH, type Assessment, type Manifest } from './data';
import { getStepArtifacts } from './pipelineArtifacts';
import { STEPS, type Entry, type StepId } from './pipeline';
import { Code, ParquetLayout, Stats, Tabs } from './ui';

const INSPECTOR_TABS = ['Visão geral', 'Entrada', 'Saída', 'Configuração', 'Logs'] as const;
export const SOURCE_LIST = [
  ['Sicar', 'Perímetros e atributos rurais', 'GeoPackage / GeoJSON / Shapefile'],
  ['Ibama', 'Áreas embargadas', 'Shapefile'],
  ['INPE', 'Desmatamento', 'Shapefile / GeoJSON'],
  ['Funai', 'Terras indígenas', 'Shapefile'],
  ['ICMBio', 'Unidades de conservação', 'Shapefile'],
];

export function ExecutionLogs({ logs, empty = 'Execute o workflow para acompanhar os eventos.', detailed = false }: { logs: Entry[]; empty?: string; detailed?: boolean }) {
  return logs.length ? <div className="log-list">{logs.map((entry, index) => <div className="log-line" key={index}>
    <time>{entry.time}</time><span className={`log-${entry.level.toLowerCase()}`}>{entry.level}</span>
    {detailed && <span className="log-node">{STEPS.find(step => step.id === entry.node)?.title ?? 'Workflow'}</span>}
    <span>{entry.message}</span>
  </div>)}</div> : <div className="empty-logs"><Terminal size={16} />{empty}</div>;
}

export type Source = { file: File | null; busy: boolean; error: string; locked: boolean; choose: (file: File | null) => void };
function SourceInput({ source, manifest }: { source: Source; manifest?: Manifest }) {
  return <div className="source-input">
    <h3>Arquivo de entrada</h3>
    <label className="btn source-picker">
      <Upload size={14} /> Selecionar arquivo
      <input type="file" aria-label="Arquivo de entrada" accept=".zip,.gpkg,.geojson,.json" disabled={source.locked || source.busy} onChange={event => {
        const file = event.currentTarget.files?.[0];
        if (file) source.choose(file);
        event.currentTarget.value = '';
      }} />
    </label>
    {source.file ? <p className="micro file-label"><FileText size={13} /> {source.file.name} · {formatBytes(source.file.size)}</p> :
      manifest?.origem && <p className="micro file-label"><FileText size={13} /> {manifest.origem.arquivo}</p>}
    <p className="micro">{source.file ? 'Clique em Executar workflow para validar e converter.' : 'GeoPackage (.gpkg), Shapefile ZIP com .shp, .dbf e .prj ou GeoJSON em WGS 84. Até 40 MiB.'}</p>
    {source.file && !source.busy && <button className="text-btn" onClick={() => source.choose(null)}>Remover seleção</button>}
    {source.busy && <p className="micro" role="status">Validando a entrada e gravando as partições GeoParquet.</p>}
    {source.error && <p className="notice" role="alert">{source.error}</p>}
  </div>;
}
function InspectorHeading({ id, close }: { id: StepId; close: () => void }) {
  const step = STEPS.find(item => item.id === id)!;
  const Icon = step.icon;
  return <>
    <div className="region-head"><span><Database size={14} /> Inspetor do nó</span><button className="icon-btn" onClick={close} title="Recolher inspetor" aria-label="Recolher inspetor"><PanelRightClose size={16} /></button></div>
    <div className="inspector-identity"><div className={`inspector-icon ${step.family}`}><Icon size={23} strokeWidth={1.7} /></div><div><div className="eyebrow">ETAPA {step.number}</div><h2>{step.title}</h2></div></div>
  </>;
}

export function EmptyInspector({ id, close, source }: { id: StepId; close: () => void; source: Source }) {
  const step = STEPS.find(item => item.id === id)!;
  return <aside className="inspector" aria-label="Inspetor do nó">
    <InspectorHeading id={id} close={close} />
    <div className="inspector-body">
      <p className="inspector-description">{step.description}</p>
      <SourceInput source={source} />
    </div>
  </aside>;
}
type ActionTarget = 'lake' | 'query' | 'api' | 'map';
export function Inspector({ id, manifest, logs, close, go, requests, onRequest, spatial, spatialError, source }: {
  id: StepId; manifest: Manifest; logs: Entry[]; close: () => void; go: (page: ActionTarget, id?: StepId) => void;
  requests: number; onRequest: () => void; spatial: Assessment | null; spatialError: string; source?: Source;
}) {
  const step = STEPS.find(item => item.id === id)!;
  const [tab, setTab] = useState<typeof INSPECTOR_TABS[number]>('Visão geral');
  const first = manifest.particoes[0];
  const config = {
    sources: { integracoes: 'candidatas', versao_importada: manifest.versao },
    ingest: { entradas: ['GeoPackage', 'GeoJSON', 'Shapefile ZIP'], validacao: 'estrutura e inventário do snapshot' },
    normalize: { geometria: 'validar', crs_destino: 'EPSG:4326', duplicata: 'codigo_car', ausente: 'não informada', area: 'Área declarada ou área calculada em hectares' },
    parquet: { organizacao: 'versao/uf/municipio', encoding: first.geo.columns.geometry.encoding, compressao: first.compressao, geo: first.geo },
    spatial: { motor: 'Turf.js', regra: 'área de interseção positiva', cobertura_ausente: manifest.sem_cobertura },
    publish: { chave: 'versao', integridade: 'SHA-256', manifesto: MANIFEST_PATH },
    cdn: { ambiente: 'simulação conceitual', chave_cache: first.path, cache: 'memória da demonstração' },
    api: { ambiente: 'execução local', operacoes: ['GET /v1/imoveis', 'GET /v1/imoveis/{codigo_car}', 'POST /v1/pre-conformidade/lote'], versao: manifest.versao },
    bank: { operacao: 'POST /v1/pre-conformidade/lote', finalidade: 'apoio à decisão' },
    portal: { operacao: 'GET /v1/imoveis', versao: manifest.versao },
    research: { motor: 'DuckDB-Wasm', fonte: first.path },
  };
  const { input, output } = getStepArtifacts(manifest, spatial, spatialError, requests);
  const destinations: Partial<Record<StepId, [ActionTarget, string]>> = {
    parquet: ['query', 'Abrir Query Lab'], spatial: ['map', 'Ver perímetro no mapa'], publish: ['lake', 'Abrir manifesto'],
    api: ['api', 'Abrir API Playground'], bank: ['api', 'Abrir pré-conformidade'], portal: ['map', 'Abrir explorador'],
    research: ['query', 'Abrir consulta seletiva'],
  };
  const destination = destinations[id];
  const documentation: Record<StepId, [string, string | number][]> = {
    sources: [['Situação', 'Arquivo local importado'], ['Versão da importação', manifest.versao], ['Registros de imóveis', formatNumber(manifest.recebidos)]],
    ingest: [['Arquivos recebidos', manifest.entradas.length], ['Registros de imóveis', formatNumber(manifest.recebidos)], ['Versão', manifest.versao], ['Formato', manifest.origem.formato]],
    normalize: [['Sistema de coordenadas', 'EPSG:4326'], ['Duplicatas removidas', manifest.normalizacao.duplicados], ['Geometrias inválidas', manifest.normalizacao.invalidos], ['Campos ausentes tratados', manifest.normalizacao.ausentes_tratados]],
    parquet: [['Compressão', first.compressao], ['Geometria', first.geo.columns.geometry.encoding], ['Partições', manifest.particoes.length], ['GeoParquet', first.geo.version]],
    spatial: [['Amostra', first.previa[0].codigo_car], ['Versão da camada', 'Sem cobertura'], ['Área calculada', spatial && spatial.resultado !== 'dados_insuficientes' ? `${formatNumber(spatial.evidencias.reduce((total, value) => total + value.area_intersecao_ha, 0))} ha` : '—']],
    publish: [['Versão', manifest.versao], ['Publicação', manifest.atualizado_em.slice(0, 10)], ['Arquivos GeoParquet', manifest.particoes.length]],
    cdn: [['Requisições simuladas', requests], ['Cache hit', Math.max(0, requests - 1)], ['Cache miss', Math.min(requests, 1)]],
    api: [['Ambiente', 'Navegador'], ['Operações', 3], ['Versão', manifest.versao]],
    bank: [['Canal', 'API dinâmica'], ['Operação', 'Pré-conformidade']],
    portal: [['Canais', 'CDN e API'], ['Operação', 'Perímetros e atributos']],
    research: [['Canal', 'Distribuição estática'], ['Operação', 'Leitura seletiva']],
  };
  return <aside className="inspector" aria-label="Inspetor do nó">
    <InspectorHeading id={id} close={close} />
    <Tabs items={INSPECTOR_TABS} value={tab} onChange={setTab} />
    <div className="inspector-body">
      {tab === 'Visão geral' && <>
        <p className="inspector-description">{step.description}</p>
        {source && (id === 'sources' || id === 'ingest') && <SourceInput source={source} manifest={manifest} />}
        <Stats items={documentation[id]} />
        {id === 'parquet' && <><h3>Estrutura do arquivo</h3><p className="micro file-label"><FileText size={13} /> {first.municipio} / imoveis.parquet</p><ParquetLayout compact partition={first} /></>}
        {id === 'sources' && <div className="inspector-files">{SOURCE_LIST.map(([name, description, format]) => <div key={name}><strong>{name}</strong><small>{description} · {format}</small></div>)}</div>}
        {id === 'normalize' && <><h3>Antes</h3><Code value={manifest.amostra_entrada.properties} /><h3>Depois</h3><Code value={first.previa[0]} /></>}
        {id === 'ingest' && <div className="inspector-files">{manifest.entradas.map(file => <div key={file.path}><strong>{file.path.split('/').at(-1)}</strong><small>{formatNumber(file.registros)} registros · {formatBytes(file.bytes)}</small></div>)}</div>}
        {id === 'spatial' && <><p className="notice">Arquivo de perímetros sem camadas ambientais. A avaliação tem dados insuficientes.</p>{spatialError && <p className="notice">{spatialError}</p>}{spatial?.evidencias.map(item => <div className="notice" key={item.identificador_camada}>{item.camada} · {item.identificador_camada} · {formatNumber(item.area_intersecao_ha)} ha</div>)}</>}
        {id === 'cdn' && <><p className="micro">{first.municipio} / imoveis.parquet</p><button className="btn" onClick={onRequest}>Simular requisição</button></>}
        {id === 'publish' && <a className="btn" href={dataUrl(MANIFEST_PATH, manifest)} download="manifest.json"><FileText size={14} /> Baixar manifesto</a>}
        {destination && <button className="btn inspector-link" onClick={() => go(destination[0], id)}>{destination[1]} <ArrowUpRight size={14} /></button>}
      </>}
      {tab === 'Entrada' && <>{source && (id === 'sources' || id === 'ingest') && <SourceInput source={source} manifest={manifest} />}<Code value={input[id]} /></>}
      {tab === 'Saída' && <Code value={output[id]} />}
      {tab === 'Configuração' && <Code value={config[id]} />}
      {tab === 'Logs' && <ExecutionLogs logs={logs.filter(entry => entry.node === id)} empty="Nenhum evento registrado para esta etapa." />}
    </div>
  </aside>;
}

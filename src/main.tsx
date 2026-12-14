import { createRoot } from 'react-dom/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity, ArrowDown, ArrowLeft, ArrowRight, Box, Braces, ChevronDown, ChevronRight, CircleHelp,
  Database, FlaskConical, GitBranch, Layers3, Map, Maximize, MonitorPlay, PanelBottomClose, PanelBottomOpen,
  Upload, PanelLeftClose, PanelLeftOpen, PanelRightOpen, Pause, Play, RotateCcw, SkipForward, Terminal, X,
} from 'lucide-react';
import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import { Workflow } from './Workflow';
import { EmptyInspector, ExecutionLogs, Inspector } from './Inspector';
import { DataLake } from './DataLake';
import { QueryLab, type QueryView } from './QueryLab';
import { Explorer } from './MapView';
import { ApiPlayground } from './ApiPlayground';
import { Benchmark } from './Benchmark';
import { Architecture } from './Architecture';
import { assess, DEFAULT_QUERY, errorText, loadSpatial, releaseLocalFiles, SCENARIO_QUERY, type Assessment, type Manifest, type QuerySettings } from './data';
import { usePipeline, GROUPS, LAST_STAGE, PIPELINE_VERSION, STATE_LABELS, type StepId } from './pipeline';
import { getStepArtifacts } from './pipelineArtifacts';
import { executeQuery, querySql } from './queryEngine';
import { Code, Panel, Screen, Tabs } from './ui';
import './secondary.css';
import './styles.css';

const MENU = [
  ['workflow', 'Workflow', GitBranch], ['lake', 'Data Lake', Database], ['query', 'Query Lab', Terminal],
  ['api', 'API Playground', Braces], ['map', 'Explorador geográfico', Map], ['benchmark', 'Benchmark', Activity],
  ['logs', 'Logs de execução', Terminal], ['architecture', 'Arquitetura', Box],
] as const;
type Page = typeof MENU[number][0];
const SLIDES = [
  ['architecture', 'O problema', 'Transferências integrais e processamento repetido. Um snapshot pode alimentar vários consumidores.'],
  ['workflow', 'Arquivo de entrada', 'Abra o arquivo de perímetros do Sicar que você importou.'],
  ['workflow', 'Da ingestão à publicação', 'Acompanhe a recepção, a normalização e a publicação do snapshot GeoParquet.'],
  ['workflow', 'Por dentro do GeoParquet', 'Observe row groups, compressão, geometrias WKB e os metadados de uma partição.'],
  ['query', 'Consulta seletiva', 'Consulte a primeira partição importada, com área superior a 100 ha e três atributos.'],
  ['api', 'Pré-conformidade em lote', 'Envie códigos do arquivo importado. A avaliação informa quando faltam camadas ambientais.'],
  ['map', 'Perímetros importados', 'Veja o perímetro de um imóvel do arquivo e a situação da cobertura ambiental.'],
  ['benchmark', 'Comparação de operações', 'Compare insumos físicos, resultado filtrado e tempo local, com as métricas de rede identificadas como indisponíveis.'],
  ['workflow', 'Um snapshot, três consumidores', 'Instituições financeiras, portais e pesquisadores reutilizam a versão publicada.'],
] as const;
const CONSOLE_TABS = ['Eventos', 'SQL', 'Entrada', 'Saída'] as const;

function App() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const importLock = useRef(false);
  const [page, setPage] = useState<Page>('workflow');
  const [selected, setSelected] = useState<StepId>('sources');
  const [left, setLeft] = useState(() => window.innerWidth > 760);
  const [right, setRight] = useState(() => window.innerWidth > 1050);
  const [bottom, setBottom] = useState(true);
  const [cacheRequests, setCacheRequests] = useState(0);
  const [spatial, setSpatial] = useState<Assessment | null>(null);
  const [spatialError, setSpatialError] = useState('');
  const [consoleTab, setConsoleTab] = useState<typeof CONSOLE_TABS[number]>('Eventos');
  const [settings, setSettings] = useState<QuerySettings>(DEFAULT_QUERY);
  const [queryView, setQueryView] = useState<QueryView>({ result: null, pending: false, error: '' });
  const [lakeInitial, setLakeInitial] = useState<'parquet' | 'manifest'>('parquet');
  const [apiInitial, setApiInitial] = useState<'list' | 'detail' | 'batch'>('list');
  const [apiAuto, setApiAuto] = useState(false);
  const [benchmarkAuto, setBenchmarkAuto] = useState(false);
  const [initialLot, setInitialLot] = useState('');
  const [presentation, setPresentation] = useState<number | null>(null);
  const [screenMessage, setScreenMessage] = useState('');
  const [isFull, setIsFull] = useState(false);
  const [renderKey, setRenderKey] = useState(0);
  const latestQuery = useRef(0);
  const prePresentationInspector = useRef(right);
  const consoleBody = useRef<HTMLDivElement>(null);
  const pipeline = usePipeline(manifest);

  useEffect(() => () => { if (manifest) releaseLocalFiles(manifest); }, [manifest]);
  useEffect(() => {
    const handle = () => setIsFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handle);
    return () => document.removeEventListener('fullscreenchange', handle);
  }, []);
  useEffect(() => {
    const stage = Math.min(pipeline.stage, LAST_STAGE(pipeline.scenario));
    const step = GROUPS[stage]?.[0];
    if (step) setSelected(step);
  }, [pipeline.stage, pipeline.scenario]);

  useEffect(() => {
    if (consoleBody.current) consoleBody.current.scrollTop = consoleTab === 'Eventos' ? consoleBody.current.scrollHeight : 0;
  }, [consoleTab, pipeline.logs]);

  useEffect(() => {
    if (!manifest || selected !== 'spatial' || spatial) return;
    let active = true;
    void loadSpatial(manifest).then(({ lots, layers }) => {
      if (active) {
        const sample = lots.features[0];
        if (sample) setSpatial(assess(sample.properties.codigo_car, sample, layers.features, manifest));
        setSpatialError('');
      }
    }).catch(problem => { if (active) setSpatialError(errorText(problem)); });
    return () => { active = false; };
  }, [manifest, selected, spatial]);

  function changeSettings(value: QuerySettings) {
    latestQuery.current++;
    setSettings(value);
    setQueryView({ result: null, pending: false, error: '' });
  }
  const runQuery = useCallback(async (value: QuerySettings) => {
    if (!manifest) return;
    const token = ++latestQuery.current;
    setQueryView({ result: null, pending: true, error: '' });
    try {
      const result = await executeQuery(value, manifest);
      if (token === latestQuery.current) setQueryView({ result, pending: false, error: '' });
    } catch (problem) {
      if (token === latestQuery.current) setQueryView({ result: null, pending: false, error: errorText(problem) });
    }
  }, [manifest]);
  function navigate(destination: Page, source?: StepId) {
    setPage(destination);
    setRenderKey(value => value + 1);
    if (destination === 'lake') setLakeInitial(source === 'publish' ? 'manifest' : 'parquet');
    if (destination === 'api') { setApiInitial(source === 'bank' ? 'batch' : 'list'); setApiAuto(false); }
    if (destination === 'map') setInitialLot(source === 'spatial' ? manifest?.particoes[0].previa[0]?.codigo_car ?? '' : '');
    if (destination === 'benchmark') setBenchmarkAuto(false);
    if (window.innerWidth <= 760) setLeft(false);
  }
  const scenarioB = () => {
    const selection = { ...SCENARIO_QUERY, city: manifest?.particoes[0].municipio ?? SCENARIO_QUERY.city };
    changeSettings(selection); navigate('query'); void runQuery(selection);
  };
  function scenarioC() { navigate('api', 'bank'); setApiAuto(true); }
  function selectNode(id: StepId) { setSelected(id); setRight(true); }
  async function executeWorkflow(scenario: 'full' | 'A' = 'full') {
    if (importLock.current) return;
    navigate('workflow');
    if (!sourceFile) { if (manifest) pipeline.start(scenario); return; }
    importLock.current = true;
    setImportBusy(true);
    setImportError('');
    selectNode('sources');
    try {
      const { importSicar } = await import('./importSicar');
      const imported = await importSicar(sourceFile);
      setManifest(imported);
      setSourceFile(null);
      setSpatial(null);
      setSpatialError('');
      setCacheRequests(0);
      changeSettings({ ...DEFAULT_QUERY, city: imported.particoes[0].municipio, min: 0 });
      pipeline.start(scenario, imported);
    } catch (problem) {
      setImportError(errorText(problem));
    } finally {
      importLock.current = false;
      setImportBusy(false);
    }
  }
  function selectSource(file: File | null) {
    setSourceFile(file);
    setImportError('');
  }
  function reset() {
    pipeline.reset();
    setManifest(null);
    selectSource(null);
    setSpatial(null);
    setSpatialError('');
    setCacheRequests(0);
    changeSettings(DEFAULT_QUERY);
    selectNode('sources');
    setScreenMessage('');
    navigate('workflow');
    if (presentation !== null) { setPresentation(null); }
  }
  async function fullscreen() {
    setScreenMessage('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setScreenMessage('A tela cheia não está disponível neste navegador ou contexto.');
    }
  }
  function slide(index: number) {
    if (index < 0 || index >= SLIDES.length) return;
    if (presentation === null) prePresentationInspector.current = right;
    setPresentation(index);
    navigate(SLIDES[index][0]);
    if (index !== 2 && pipeline.state === 'running') pipeline.pause();
    if (index === 1) { pipeline.reset(); selectNode('sources'); }
    if (index === 2) { setRight(false); pipeline.start('A'); }
    if (index === 3) selectNode('parquet');
    if (index === 4) scenarioB();
    if (index === 5) scenarioC();
    if (index === 6) setInitialLot(manifest?.particoes[0].previa[0].codigo_car ?? '');
    if (index === 7) setBenchmarkAuto(true);
    if (index === 8) selectNode('research');
  }
  function leavePresentation() {
    setPresentation(null);
    setRight(prePresentationInspector.current);
    navigate('workflow');
  }
  useEffect(() => {
    if (presentation === null) return;
    function keyboard(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, select, textarea, [contenteditable="true"]')) return;
      if (['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp', 'Home'].includes(event.key)) {
        event.preventDefault();
        slide(event.key === 'Home' ? 0 : presentation! + (['ArrowRight', 'PageDown'].includes(event.key) ? 1 : -1));
      }
      if (event.key === 'Escape' && !document.fullscreenElement) leavePresentation();
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });

  const inPresentation = presentation !== null;
  const showInspector = right;
  const showConsole = bottom && !inPresentation;
  const artifacts = manifest ? getStepArtifacts(manifest, spatial, spatialError, cacheRequests) : null;
  const input = { file: sourceFile, busy: importBusy, error: importError, choose: selectSource, locked: pipeline.state === 'running' || pipeline.state === 'paused' };
  const selectedPartition = manifest?.particoes.find(part => part.municipio === settings.city);

  function secondary() {
    if (page === 'architecture') return <Architecture workflow={() => navigate('workflow')} />;
    if (page === 'logs') return <Screen title="Logs de execução" description="Eventos do pipeline na sessão atual." action={<button className="btn" onClick={() => navigate('workflow')}>Voltar ao workflow <ArrowRight size={14} /></button>}><Panel title="Eventos do pipeline" action={<span className="pill">{pipeline.logs.length} eventos</span>}><ExecutionLogs logs={pipeline.logs} detailed /></Panel></Screen>;
    const data = manifest;
    if (!data) return <Screen title={MENU.find(([id]) => id === page)?.[1] ?? 'Dados'} description="Importe um arquivo do CAR para abrir esta área.">
      <button className="btn primary" onClick={() => { navigate('workflow'); selectNode('sources'); }}><Upload size={14} /> Abrir entrada do workflow</button>
    </Screen>;
    switch (page) {
      case 'lake': return <DataLake key={renderKey} manifest={data} initial={lakeInitial} />;
      case 'query': return <QueryLab manifest={data} settings={settings} change={changeSettings} view={queryView} execute={() => void runQuery(settings)} benchmark={() => navigate('benchmark')} />;
      case 'api': return <ApiPlayground key={renderKey} manifest={data} initial={apiInitial} auto={apiAuto} />;
      case 'map': return <Explorer key={renderKey} manifest={data} initialLot={initialLot} />;
      case 'benchmark': return <Benchmark key={renderKey} manifest={data} auto={benchmarkAuto} />;
      default: return null;
    }
  }
  return <div className={`app-shell ${inPresentation ? 'presentation' : ''}`}>
    <header className="topbar">
      <button className="brand" onClick={() => inPresentation ? leavePresentation() : navigate('workflow')} title="Abrir workflow"><div className="brand-mark"><Layers3 size={23} strokeWidth={1.8} /></div><div><strong>CAR Lake Aberto</strong><span>Infraestrutura geoespacial</span></div></button>
      <div className="top-context"><span><span className="environment-dot" /> {manifest ? 'Arquivo local · sessão atual' : 'Nenhum arquivo importado'}</span><code>v{PIPELINE_VERSION}</code></div>
      <div className="top-actions">
        <span className={`run-badge run-${pipeline.state}`}><i /> {STATE_LABELS[pipeline.state]}</span>
        <button className="btn primary" disabled={(!manifest && !sourceFile) || importBusy || pipeline.state === 'running' || pipeline.state === 'paused'} onClick={() => void executeWorkflow()}><Play size={15} fill="currentColor" /> <span>{importBusy ? 'Importando…' : 'Executar workflow'}</span></button>
        <button className="btn" title="Reiniciar e limpar a sessão" disabled={importBusy} onClick={reset}><RotateCcw size={15} /> <span>Reiniciar</span></button>
        <button className="btn presentation-button" disabled={importBusy || !manifest} title={inPresentation ? 'Sair da apresentação' : 'Modo apresentação'} onClick={() => inPresentation ? leavePresentation() : slide(0)}>{inPresentation ? <X size={16} /> : <MonitorPlay size={16} />} <span>{inPresentation ? 'Sair da apresentação' : 'Modo apresentação'}</span></button>
      </div>
    </header>
    <div className="app-body">
      {!inPresentation && <aside className={`sidebar ${left ? '' : 'collapsed'}`} aria-label="Navegação principal">
        <div className="sidebar-region"><span>ESPAÇO DE TRABALHO</span><button className="icon-btn" aria-label={left ? 'Recolher menu' : 'Expandir menu'} title={left ? 'Recolher menu' : 'Expandir menu'} onClick={() => setLeft(value => !value)}>{left ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}</button></div>
        <nav>{MENU.map(([id, label, Icon], index) => <button key={id} className={`nav-item ${page === id ? 'current' : ''} ${index === 6 ? 'nav-divider' : ''}`} title={label} aria-label={label} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={17} strokeWidth={1.7} /><span>{label}</span>{page === id && <ChevronRight className="nav-chevron" size={14} />}</button>)}</nav>
        <div className="sidebar-foot"><div className="sidebar-foot-icon"><FlaskConical size={16} /></div><div><strong>InovaCAR · Ciclo 1</strong><span>Desafio 3 · Protótipo acadêmico</span></div></div>
      </aside>}
      <main className={`workspace ${page === 'workflow' ? 'workflow-workspace' : ''}`}>
        {inPresentation && <div className="present-strip">
          <div className="present-summary"><div className="eyebrow">APRESENTAÇÃO · {String(presentation + 1).padStart(2, '0')} / {SLIDES.length}</div><h1>{SLIDES[presentation][1]}</h1><p>{SLIDES[presentation][2]}</p></div>
          <div className="present-controls">
            <button className="btn" aria-label="Etapa anterior" disabled={presentation === 0} onClick={() => slide(presentation - 1)}><ArrowLeft size={16} /></button>
            <button className="btn" aria-label="Próxima etapa" disabled={presentation === SLIDES.length - 1} onClick={() => slide(presentation + 1)}>Avançar <ArrowRight size={16} /></button>
            <button className="btn" aria-label={isFull ? 'Sair da tela cheia' : 'Tela cheia'} onClick={() => void fullscreen()}><Maximize size={16} /></button>
          </div>
        </div>}
        {screenMessage && <div className="notice screen-notice" role="status">{screenMessage}</div>}
        {page === 'workflow' ? <>
          {!inPresentation && <div className="workspace-head">
            <div className="breadcrumb"><span>Infraestrutura</span><ChevronRight size={12} /><span>Workflow</span></div>
            <div className="workspace-title"><div><h1>Workflow de dados</h1><p>Da ingestão à publicação e ao consumo de dados geoespaciais.</p></div><div className="workspace-snapshot"><Database size={15} /><span>Snapshot</span><code>{manifest?.versao ?? 'Aguardando arquivo'}</code></div></div>
          </div>}
          <div className="workflow-body">
            <div className="flow-main">
              <div className="canvas-toolbar">
                <div className="scenario-tools"><span className="toolbar-label">Cenários</span>
                  <button className={`btn small ${pipeline.scenario === 'A' ? 'scenario-current' : ''}`} disabled={(!manifest && !sourceFile) || importBusy || pipeline.state === 'running' || pipeline.state === 'paused'} onClick={() => void executeWorkflow('A')}><span className="scenario-index">A</span> Publicação</button>
                  <button className="btn small" disabled={!manifest} onClick={scenarioB}><span className="scenario-index">B</span> Consulta seletiva</button>
                  <button className="btn small" disabled={!manifest} onClick={scenarioC}><span className="scenario-index">C</span> Pré-conformidade</button>
                  {!inPresentation && <button className="btn small" disabled={importBusy} onClick={() => selectNode('sources')}><Upload size={13} /> Entrada do workflow</button>}
                </div>
                <div className="playback-tools">
                  <button className="icon-btn" disabled={!manifest || importBusy || !!sourceFile} aria-label="Executar uma etapa" title="Executar uma etapa" onClick={pipeline.next}><SkipForward size={16} /></button>
                  {pipeline.state === 'paused' ?
                    <button className="icon-btn" aria-label="Continuar" title="Continuar" onClick={pipeline.resume}><Play size={15} /></button> :
                    <button className="icon-btn" disabled={pipeline.state !== 'running'} aria-label="Pausar" title="Pausar" onClick={pipeline.pause}><Pause size={16} /></button>}
                  {!showInspector && <button className="icon-btn" aria-label="Expandir inspetor" title="Expandir inspetor" onClick={() => setRight(true)}><PanelRightOpen size={17} /></button>}
                  {!showConsole && !inPresentation && <button className="icon-btn" aria-label="Expandir console" title="Expandir console" onClick={() => setBottom(true)}><PanelBottomOpen size={17} /></button>}
                </div>
              </div>
              <Workflow pipeline={pipeline} selected={selected} onSelect={selectNode} fullscreen={() => void fullscreen()} />
              <div className="canvas-status"><span><span className="environment-dot" /> 11 nós <span className="status-divider" /> 11 conexões</span><span><CircleHelp size={13} /> Sequência demonstrativa</span></div>
            </div>
            {showInspector && (manifest ?
              <Inspector key={selected} id={selected} manifest={manifest} logs={pipeline.logs} close={() => setRight(false)} go={navigate} requests={cacheRequests} onRequest={() => setCacheRequests(count => count + 1)} spatial={spatial} spatialError={spatialError} source={inPresentation ? undefined : input} /> :
              <EmptyInspector id={selected} close={() => setRight(false)} source={input} />)}
          </div>
          {showConsole && <section className="console" aria-label="Console técnico">
            <div className="region-head"><span><Terminal size={15} /> Console técnico</span><div><span className="console-count">{pipeline.logs.length} eventos</span><button className="icon-btn" aria-label="Recolher console" title="Recolher console" onClick={() => setBottom(false)}><PanelBottomClose size={16} /></button></div></div>
            <Tabs items={CONSOLE_TABS} value={consoleTab} onChange={setConsoleTab} />
            <div className="console-body" ref={consoleBody}>
              {consoleTab === 'Eventos' && <ExecutionLogs logs={pipeline.logs} detailed />}
              {consoleTab === 'SQL' && selectedPartition && settings.columns.length > 0 && Number.isFinite(settings.min) && <Code value={querySql(settings, selectedPartition)} />}
              {consoleTab === 'Entrada' && (artifacts ? <Code value={artifacts.input[selected]} /> : <div className="empty-logs">{sourceFile?.name ?? 'Nenhum arquivo selecionado.'}</div>)}
              {consoleTab === 'Saída' && artifacts && <Code value={artifacts.output[selected]} />}
            </div>
          </section>}
        </> : <div className="scroll-space">{secondary()}</div>}
      </main>
    </div>
    {inPresentation && <footer className="present-footer"><span>← → Navegar pelas etapas</span><span><ArrowDown size={13} /> InovaCAR · Ciclo 1, Desafio 3</span><button className="text-btn" onClick={() => slide(0)}>Voltar ao início <ChevronDown size={13} /></button></footer>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);

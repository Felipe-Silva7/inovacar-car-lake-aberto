import { useState } from 'react';
import { ArrowRight, Database, Layers3, Play } from 'lucide-react';
import { COLUMNS, cityPartition, formatBytes, formatNumber, jsonBytes, type Manifest, type QuerySettings } from './data';
import { querySql, type QueryResult } from './queryEngine';
import { QueryMap } from './MapView';
import { Code, DataTable, Panel, ParquetLayout, Screen, SqlEditor, Stats, Tabs } from './ui';

export type QueryView = { result: QueryResult | null; pending: boolean; error: string };
export function QueryLab({ manifest, settings, change, view, execute, benchmark }: {
  manifest: Manifest; settings: QuerySettings; change: (settings: QuerySettings) => void; view: QueryView; execute: () => void; benchmark: () => void;
}) {
  const [tab, setTab] = useState<'Tabela' | 'JSON' | 'Mapa'>('Tabela');
  const { result, pending, error } = view;
  const partition = cityPartition(manifest, settings.city) ?? manifest.particoes[0];
  const uf = partition.previa[0].uf;
  return <Screen title="Query Lab" description="Explore projeção de colunas e seleção de partições em arquivos GeoParquet com DuckDB-Wasm." action={<button className="btn" onClick={benchmark}>Comparar estratégias <ArrowRight size={14} /></button>}>
    <div className="screen-grid query-grid">
      <div className="stack">
        <Panel title="Parâmetros da consulta" action={<span className="pill">{uf}</span>}><div className="panel-body stack">
          <div className="form-grid">
            <label className="field"><span className="field-label">Estado</span><select value={uf} onChange={() => undefined}><option value={uf}>{uf === 'PI' ? 'Piauí (PI)' : uf}</option></select></label>
            <label className="field"><span className="field-label">Município</span><select aria-label="Município" value={settings.city} onChange={event => change({ ...settings, city: event.target.value })}>{manifest.particoes.map(part => <option key={part.slug}>{part.municipio}</option>)}</select></label>
            <label className="field"><span className="field-label">Área mínima (ha)</span><input type="number" min="0" step="any" value={Number.isNaN(settings.min) ? '' : settings.min} onChange={event => change({ ...settings, min: event.target.valueAsNumber })} /></label>
            <label className="field"><span className="field-label">Operador</span><select value={settings.strict ? '>' : '>='} onChange={event => change({ ...settings, strict: event.target.value === '>' })}><option value=">=">Maior ou igual</option><option value=">">Maior que</option></select></label>
          </div>
          <div><p className="field-label">Colunas da resposta</p><div className="option-list query-options">{COLUMNS.map(column => <label className="option" key={column}><input type="checkbox" checked={settings.columns.includes(column)} onChange={event => change({ ...settings, columns: COLUMNS.filter(item => item === column ? event.target.checked : settings.columns.includes(item)) })} /><code>{column}</code></label>)}</div></div>
        </div></Panel>
        <Panel title="Projeção colunar" action={<Layers3 size={15} />}><div className={`panel-body ${result ? 'projection-result' : ''}`}><ParquetLayout partition={partition} selected={settings.columns} /><p className="micro">No filtro, o motor precisa de <code>area_ha</code> mesmo quando a coluna não é devolvida.</p></div></Panel>
      </div>
      <div className="stack">
        <Panel title="Consulta GeoParquet" action={<button className="btn primary small" disabled={pending || !settings.columns.length || !Number.isFinite(settings.min) || settings.min < 0} onClick={execute}><Play size={14} /> {pending ? 'Consultando…' : 'Executar consulta'}</button>}>
          <div className="panel-body"><SqlEditor value={settings.columns.length && Number.isFinite(settings.min) ? querySql(settings, partition) : '-- Selecione colunas e informe uma área válida.'} />
            <p className="micro">GeoParquet armazena os dados. O DuckDB executa a consulta no navegador.</p>
            <p className="micro">O navegador carrega a partição inteira antes da projeção. Leituras físicas por coluna e transferências de rede não são rastreadas.</p>
            {error && <p className="notice" role="alert">{error}</p>}
          </div>
        </Panel>
        <Panel title="Seleção de partições" action={<span className="pill">1 selecionada / {manifest.particoes.length}</span>}><div className="panel-body">
          <div className={`partition-grid ${pending ? 'query-scanning' : result ? 'query-read' : ''}`}>{manifest.particoes.map(part => <div key={part.slug} className={`partition ${part.slug === partition.slug ? 'is-active' : 'is-read'}`}><Database size={13} />{part.municipio}</div>)}</div>
          <Stats items={[[ 'Colunas solicitadas', settings.columns.join(', ') || 'Nenhuma'], ['Fora da projeção', [...COLUMNS.filter(column => !settings.columns.includes(column)), 'bbox'].join(', ')]]} />
        </div></Panel>
        <Panel title="Resultado" action={result && <span className="pill">{formatNumber(result.rows.length)} registros</span>}>
          <Tabs items={['Tabela', 'JSON', 'Mapa'] as const} value={tab} onChange={setTab} />
          {result ? <><div className="data-summary">{result.partition.municipio} · {formatNumber(result.ms)} ms na consulta · {formatBytes(jsonBytes(result.rows))} no JSON compacto</div>
            {tab === 'Tabela' && <DataTable rows={result.rows} columns={settings.columns} />}
            {tab === 'JSON' && <div className="panel-body"><Code value={result.rows} /></div>}
            {tab === 'Mapa' && <div className="panel-body"><QueryMap rows={result.rows} /></div>}
          </> : <div className="empty" role="status">{pending ? 'Consultando a partição selecionada.' : 'Execute a consulta para visualizar os resultados.'}</div>}
        </Panel>
      </div>
    </div>
  </Screen>;
}

import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import type { FeatureCollection, Polygon } from 'geojson';
import { dataUrl, errorText, formatBytes, formatNumber, jsonBytes, LOTS_PATH, SCENARIO_QUERY, type Manifest, type Property } from './data';
import { executeQuery } from './queryEngine';
import { Panel, Screen, Stats } from './ui';

type Measurement = { physical: number; size: number; records: number; ms: number; response: number };
type Comparison = { full: Measurement; selective: Measurement; fetched: number };
const metrics = [
  ['Tamanho físico dos arquivos de entrada', 'physical', formatBytes],
  ['Registros na entrada', 'size', formatNumber],
  ['Registros retornados', 'records', formatNumber],
  ['Volume da resposta filtrada (JSON)', 'response', formatBytes],
  ['Tempo de processamento local', 'ms', (value: number) => `${formatNumber(value)} ms`],
] as const;

async function measure(manifest: Manifest): Promise<Comparison> {
  const settings = { ...SCENARIO_QUERY, city: manifest.particoes[0].municipio };
  const response = await fetch(dataUrl(LOTS_PATH, manifest));
  if (!response.ok) throw new Error('Snapshot GeoJSON indisponível.');
  const buffer = await response.arrayBuffer();
  const start = performance.now();
  const snapshot = JSON.parse(new TextDecoder().decode(buffer)) as FeatureCollection<Polygon, Property>;
  const local = snapshot.features.filter(item => item.properties.municipio === settings.city && item.properties.area_ha > settings.min)
    .map(({ properties: { codigo_car, municipio, area_ha } }) => ({ codigo_car, municipio, area_ha }));
  const fullMs = performance.now() - start;
  const selective = await executeQuery(settings, manifest);
  if (local.length !== selective.rows.length || jsonBytes(local) !== jsonBytes(selective.rows)) throw new Error('Os resultados das abordagens divergem.');
  return {
    full: { physical: buffer.byteLength, size: snapshot.features.length, records: local.length, ms: fullMs, response: jsonBytes(local) },
    selective: { physical: selective.partition.bytes, size: selective.partition.registros, records: selective.rows.length, ms: selective.ms, response: jsonBytes(selective.rows) },
    fetched: selective.fetched,
  };
}

export function Benchmark({ manifest, auto }: { manifest: Manifest; auto: boolean }) {
  const [result, setResult] = useState<Comparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function compare() {
    setBusy(true); setProblem('');
    try { setResult(await measure(manifest)); }
    catch (error) { setProblem(errorText(error)); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (auto) void compare(); }, [auto]);
  return <Screen title="Benchmark" description={`Cenário B · ${manifest.particoes[0].municipio}, área superior a 100 ha, três atributos e nenhuma geometria na resposta.`} action={<button className="btn primary" disabled={busy} onClick={() => void compare()}><Play size={14} /> {busy ? 'Medindo…' : 'Executar comparação'}</button>}>
    <div className="screen-grid benchmark-grid">
      <Panel title="Transferência completa × consulta seletiva"><div className="panel-body">
        <div className="bench-legend"><span><i /> GeoJSON integral + filtro local</span><span><i /> GeoParquet municipal + SQL</span></div>
        {problem && <p className="notice" role="alert">{problem}</p>}
        {result ? <>
          {metrics.map(([name, key, formatter]) => {
            const max = Math.max(result.full[key], result.selective[key], Number.EPSILON);
            return <div className="bench-metric" key={key}><h3>{name}</h3>{(['full', 'selective'] as const).map(side => <div className="bench-bar-row" key={side}><div className="bench-track"><div className={side} style={{ width: `${result[side][key] / max * 100}%` }} /></div><strong>{formatter(result[side][key])}</strong></div>)}</div>;
          })}
          <div className="bench-metric"><h3>Partições selecionadas</h3><p className="micro">GeoJSON integral: arquivo único sem partições. GeoParquet: 1 de {manifest.particoes.length} partições.</p><div className="bench-track"><div className="selective" style={{ width: `${100 / manifest.particoes.length}%` }} /></div></div>
        </> : <div className="empty" role="status">{busy ? 'Executando as duas abordagens.' : 'Execute a comparação para medir o cenário atual.'}</div>}
      </div></Panel>
      <div className="stack">
        <Panel title="Como interpretar"><div className="panel-body">
          <p>As duas estratégias devolvem a mesma projeção. O ganho observado no tamanho da entrada depende do recorte e do formato.</p>
          <Stats items={[
            ['Bytes internos lidos pelo DuckDB', 'Indisponível'], ['Bytes transferidos pela rede', 'Indisponível'],
            ['Partição carregada pelo navegador', result ? result.fetched ? formatBytes(result.fetched) : 'Já registrada na sessão' : '—'],
          ]} />
          <p className="micro">O tempo local ignora rede e inicialização do motor. No GeoJSON, inclui decodificação, parse e projeção. No DuckDB, mede a execução da consulta com a partição já registrada. Cache, compressão HTTP e leituras físicas exigem instrumentação própria.</p>
        </div></Panel>
        <Panel title="Hipóteses da pesquisa"><div className="panel-body"><ul className="plain-list">
          <li>Redução de 90% dos bytes em determinados fluxos de distribuição.</li>
          <li>Processamento de mil imóveis em segundos.</li>
          <li>Redução de 80% do volume em determinadas consultas filtradas.</li>
        </ul><p className="micro">Metas a verificar com dados oficiais e instrumentação de produção.</p></div></Panel>
      </div>
    </div>
  </Screen>;
}

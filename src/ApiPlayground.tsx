import { useEffect, useState } from 'react';
import { Braces, Play } from 'lucide-react';
import { assess, errorText, formatNumber, json, loadSpatial, OUTCOMES, type Assessment, type Lot, type Manifest } from './data';
import { MapSurface } from './MapView';
import { Code, DataTable, Panel, Screen, Stats, Tabs } from './ui';

type Operation = 'list' | 'detail' | 'batch';
const OPERATIONS = {
  list: ['GET', '/v1/imoveis', 'Listar imóveis'],
  detail: ['GET', '/v1/imoveis/{codigo_car}', 'Consultar imóvel'],
  batch: ['POST', '/v1/pre-conformidade/lote', 'Pré-conformidade em lote'],
} as const;
type Response = { records: object[]; lots: Lot[]; assessments?: Assessment[]; ms: number };

export function ApiPlayground({ manifest, initial, auto }: { manifest: Manifest; initial: Operation; auto: boolean }) {
  const first = manifest.particoes[0];
  const uf = first.previa[0].uf;
  const [operation, setOperation] = useState(initial);
  const [city, setCity] = useState(first.municipio);
  const [areaMinimum, setAreaMinimum] = useState('');
  const [areaOperator, setAreaOperator] = useState<'gte' | 'gt'>('gte');
  const [code, setCode] = useState(first.previa[0].codigo_car);
  const [batch, setBatch] = useState(() => json({ imoveis: manifest.particoes.flatMap(partition => partition.previa).slice(0, 3).map(lot => lot.codigo_car) }));
  const lotSizes = [...new Set([3, 10, 100, 1000].map(count => Math.min(count, manifest.publicados)))];
  const [size, setSize] = useState(lotSizes[0]);
  const [response, setResponse] = useState<Response | null>(null);
  const [tab, setTab] = useState<'JSON' | 'Registros' | 'Mapa' | 'SQL equivalente'>('JSON');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const [method, endpoint] = OPERATIONS[operation];
  const areaInput = areaMinimum.trim();
  const hasAreaFilter = areaInput !== '';
  const minArea = /^\d+(?:[.,]\d+)?$/.test(areaInput) ? Number(areaInput.replace(',', '.')) : NaN;
  const validAreaFilter = Number.isFinite(minArea);
  const queryParameters = new URLSearchParams({ uf, municipio: city });
  if (hasAreaFilter && validAreaFilter) {
    queryParameters.set('area_min_ha', String(minArea));
    queryParameters.set('area_operador', areaOperator);
  }
  const resolved = operation === 'list' ? `${endpoint}?${queryParameters}` :
    operation === 'detail' ? `/v1/imoveis/${encodeURIComponent(code.trim().toUpperCase())}` : endpoint;

  function clearResponse() {
    setResponse(null);
    setProblem('');
  }

  async function fillBatch(count: number) {
    clearResponse();
    setPending(true);
    try {
      const { lots } = await loadSpatial(manifest);
      setBatch(json({ imoveis: lots.features.slice(0, count).map(lot => lot.properties.codigo_car) }));
      setSize(count);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setPending(false);
    }
  }

  async function send() {
    clearResponse();
    if (operation === 'list' && hasAreaFilter && !validAreaFilter) {
      setProblem('Informe uma área mínima válida em hectares, maior ou igual a zero.');
      return;
    }
    setPending(true);
    try {
      let codes: string[] = [];
      if (operation === 'batch') {
        const parsed = JSON.parse(batch) as { imoveis?: unknown };
        if (!Array.isArray(parsed?.imoveis) || parsed.imoveis.length < 1 || parsed.imoveis.length > 1200 ||
          parsed.imoveis.some(id => typeof id !== 'string' || !id.trim())) {
          throw new Error('O corpo deve conter de 1 a 1.200 identificadores em imoveis.');
        }
        codes = parsed.imoveis.map(id => id.trim().toUpperCase());
      }
      if (operation === 'detail' && !code.trim()) throw new Error('Informe um identificador de imóvel.');
      const { lots, layers } = await loadSpatial(manifest);
      const start = performance.now();
      const inventory = new Map(lots.features.map(lot => [lot.properties.codigo_car, lot]));
      let assessments: Assessment[] | undefined;
      let records: object[];
      let matchingLots: Lot[];
      if (operation === 'batch') {
        assessments = codes.map(id => assess(id, inventory.get(id), layers.features, manifest));
        records = assessments;
        matchingLots = [...new Set(codes)].flatMap(id => {
          const lot = inventory.get(id);
          return lot ? [lot] : [];
        });
      } else if (operation === 'detail') {
        const found = inventory.get(code.trim().toUpperCase());
        if (!found) throw new Error('Identificador ausente no arquivo importado.');
        matchingLots = [found];
        records = [{ ...found.properties, geometry: found.geometry }];
      } else {
        matchingLots = lots.features.filter(({ properties: record }) =>
          record.uf === uf && record.municipio === city &&
          (!hasAreaFilter || (areaOperator === 'gt' ? record.area_ha > minArea : record.area_ha >= minArea)),
        );
        records = matchingLots.map(lot => lot.properties);
      }
      setResponse({ records, lots: matchingLots, assessments, ms: performance.now() - start });
    } catch (error) {
      setProblem(error instanceof SyntaxError ? 'O corpo da requisição precisa ser um JSON válido.' : errorText(error));
    } finally {
      setPending(false);
    }
  }
  useEffect(() => { if (auto) void send(); }, [auto]);

  const areaCondition = hasAreaFilter && validAreaFilter ? `\n  AND area_ha ${areaOperator === 'gt' ? '>' : '>='} ${minArea}` : '';
  const sql = operation === 'list' ? `SELECT codigo_car, uf, municipio, area_ha, categoria, versao\nFROM imoveis\nWHERE uf = '${uf}' AND municipio = '${city.replaceAll("'", "''")}'${areaCondition};` :
    operation === 'detail' ? `SELECT * FROM imoveis\nWHERE codigo_car = '${code.trim().toUpperCase().replaceAll("'", "''")}';` :
      'SELECT i.codigo_car, c.id, ST_Intersection(i.geometry, c.geometry) AS evidencia\nFROM imoveis i JOIN camadas c ON i.municipio = c.municipio\nWHERE i.codigo_car IN (/* identificadores do lote */)\n  AND ST_Intersects(i.geometry, c.geometry);';

  return <Screen title="API Playground" description="Contratos demonstrativos para consumo do snapshot. As operações rodam no navegador e a pré-conformidade apoia a decisão.">
    <div className="screen-grid api-grid">
      <Panel title="Requisição" action={<span className="pill"><Braces size={13} /> Execução local</span>}>
        <div className="panel-body stack">
          <label className="field"><span className="field-label">Operação</span><select value={operation} onChange={event => { setOperation(event.target.value as Operation); clearResponse(); }} disabled={pending}>{Object.entries(OPERATIONS).map(([key, [verb, path, title]]) => <option key={key} value={key}>{verb} {path} · {title}</option>)}</select></label>
          <div className="endpoint"><strong>{method}</strong><code>{resolved}</code></div>
          {operation === 'list' && <div className="form-grid">
            <label className="field"><span className="field-label">uf</span><input value={uf} readOnly /></label>
            <label className="field"><span className="field-label">Município</span><select value={city} disabled={pending} onChange={event => { setCity(event.target.value); clearResponse(); }}>{manifest.particoes.map(partition => <option key={partition.slug}>{partition.municipio}</option>)}</select></label>
            <label className="field"><span className="field-label">Área mínima (ha)</span><input value={areaMinimum} inputMode="decimal" placeholder="Qualquer área" disabled={pending}
              aria-invalid={hasAreaFilter && !validAreaFilter} onChange={event => { setAreaMinimum(event.target.value); clearResponse(); }} /></label>
            <label className="field"><span className="field-label">Operador da área</span><select value={areaOperator} disabled={pending || !hasAreaFilter} onChange={event => { setAreaOperator(event.target.value === 'gt' ? 'gt' : 'gte'); clearResponse(); }}>
              <option value="gte">Maior ou igual</option><option value="gt">Maior que</option>
            </select></label>
          </div>}
          {operation === 'detail' && <label className="field"><span className="field-label">codigo_car</span><input value={code} disabled={pending} onChange={event => { setCode(event.target.value); clearResponse(); }} /></label>}
          {operation === 'batch' && <>
            <label className="field"><span className="field-label">Preencher com imóveis importados</span><select value={size} disabled={pending} onChange={event => void fillBatch(Number(event.target.value))}>{lotSizes.map(count => <option key={count} value={count}>{formatNumber(count)} imóveis</option>)}</select></label>
            <label className="field"><span className="field-label">Corpo da requisição (JSON)</span><textarea className="json-input" spellCheck={false} value={batch} disabled={pending} onChange={event => { setBatch(event.target.value); clearResponse(); }} /></label>
            <p className="micro">Arquivo de perímetros importado sem camadas ambientais.</p>
          </>}
          <div><button className="btn primary" disabled={pending} onClick={() => void send()}><Play size={14} /> {pending ? 'Executando…' : 'Enviar requisição'}</button></div>
        </div>
      </Panel>
      <Panel title="Resposta" action={response && <span className="pill">{formatNumber(response.records.length)} registros</span>}>
        <Tabs items={['JSON', 'Registros', 'Mapa', 'SQL equivalente'] as const} value={tab} onChange={setTab} />
        <div className="panel-body">
          {problem && <p className="notice" role="alert">{problem}</p>}
          {tab === 'SQL equivalente' ? <><p className="micro">Referência conceitual. O Playground usa os artefatos do snapshot e Turf.js para as regras espaciais.</p><Code value={operation === 'list' && hasAreaFilter && !validAreaFilter ? '-- Informe uma área mínima válida para montar a consulta.' : sql} /></> :
            response ? <><Stats items={[[ 'Versão dos dados', manifest.versao], ['Processamento local', `${formatNumber(response.ms)} ms`],
              ...(response.assessments ? Object.entries(OUTCOMES).map(([outcome, label]) => [label, formatNumber(response.assessments!.filter(row => row.resultado === outcome).length)] as [string, string]) : [])]} />
              {tab === 'JSON' ? <Code value={{ versao_dados: manifest.versao, registros: response.records.length, dados: response.records }} /> : tab === 'Mapa' ? (response.lots.length ? <MapSurface lots={response.lots} /> : <div className="empty">Nenhum perímetro encontrado para esta requisição.</div>) :
                <DataTable rows={response.assessments?.map(row => ({ codigo_car: row.codigo_car, resultado: OUTCOMES[row.resultado], evidencias: row.evidencias.length })) ?? response.records} />}
            </> : !problem && <div className="empty" role="status">{pending ? 'Executando operação local.' : 'Envie uma requisição para visualizar a resposta.'}</div>}
        </div>
      </Panel>
    </div>
  </Screen>;
}

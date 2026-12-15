import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import type { Feature, Geometry } from 'geojson';
import { ArrowRight, Download, Grid2X2, Layers3, LocateFixed, Search } from 'lucide-react';
import { assess, downloadJson, errorText, formatNumber, loadSpatial, OUTCOMES, type Manifest } from './data';
import { aggregateHeatCells, HEAT_CELL_METERS, HEAT_NO_COVERAGE, HEAT_SCALE, heatStyle, type HeatCell } from './spatialGrid';
import { Panel, Screen, Stats } from './ui';
import 'leaflet/dist/leaflet.css';
import './heatmap.css';

const EMPTY: Feature[] = [];
type SurfaceProps = {
  lots: Feature[]; layers?: Feature[]; intersections?: Feature[]; selected?: string; online?: boolean;
  cells?: HeatCell[]; selectedCell?: string; onSelectCell?: (id: string) => void;
  onSelect?: (id: string) => void; onTileError?: () => void;
};

export function MapSurface({ lots, layers = EMPTY, intersections = EMPTY, selected, online = false, cells, selectedCell, onSelect, onSelectCell, onTileError }: SurfaceProps) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const viewGroup = useRef<L.GeoJSON | null>(null);
  const select = useRef(onSelect);
  const tileError = useRef(onTileError);
  const selectCell = useRef(onSelectCell);
  const heatMode = cells !== undefined;
  useEffect(() => { select.current = onSelect; tileError.current = onTileError; selectCell.current = onSelectCell; }, [onSelect, onTileError, onSelectCell]);

  useEffect(() => {
    if (!host.current) return;
    const current = L.map(host.current, { attributionControl: true, zoomSnap: 0.25, minZoom: 4, maxZoom: 19, scrollWheelZoom: false, zoomAnimation: false, inertia: false });
    current.attributionControl.setPrefix(false);
    current.setView([-4.27, -41.78], 12);
    map.current = current;
    for (const [pane, z] of [['ambiental', 410], ['imoveis', 420], ['intersecoes', 430]] as const) {
      current.createPane(pane).style.zIndex = String(z);
    }
    current.getPane('intersecoes')!.style.pointerEvents = 'none';
    const observer = new ResizeObserver(() => { if (map.current === current) current.invalidateSize({ pan: false }); });
    observer.observe(host.current);
    return () => { observer.disconnect(); map.current = null; current.remove(); };
  }, []);
  useEffect(() => {
    if (!online || !map.current) return;
    const base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });
    base.on('tileerror', () => tileError.current?.());
    base.addTo(map.current);
    return () => { base.remove(); };
  }, [online]);
  useEffect(() => {
    const current = map.current;
    if (!current) return;
    const layer = cells ? L.geoJSON(cells, {
      pane: 'imoveis',
      style: feature => heatStyle(feature as HeatCell | undefined),
      onEachFeature: (feature, shape) => {
        const cell = feature as HeatCell;
        const count = cell.properties.imoveis_com_sobreposicao;
        const label = document.createElement('span');
        label.textContent = `${cell.properties.celula} · ${count === null ? 'sem cobertura' : `${formatNumber(count)} com sobreposição`}`;
        shape.bindTooltip(label);
        shape.on('click', () => selectCell.current?.(cell.id));
        shape.on('add', () => {
          if (!(shape instanceof L.Path)) return;
          const path = shape.getElement();
          if (!(path instanceof SVGElement)) return;
          path.setAttribute('tabindex', '0');
          path.setAttribute('role', 'button');
          path.setAttribute('aria-label', label.textContent ?? cell.properties.celula);
          path.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              selectCell.current?.(cell.id);
            }
          });
        });
      },
    }).addTo(current) : L.geoJSON(lots, {
      pane: 'imoveis', style: { color: '#266a4e', weight: 1.3, fillColor: '#82b79a', fillOpacity: .34 },
      onEachFeature: (feature, shape) => {
        const id = feature.properties?.codigo_car;
        if (typeof id === 'string') {
          const label = document.createElement('span');
          label.textContent = id;
          shape.bindTooltip(label);
          shape.on('click', () => select.current?.(id));
        }
      },
    }).addTo(current);
    viewGroup.current = layer;
    if (layer.getBounds().isValid()) current.fitBounds(layer.getBounds(), { padding: [24, 24], maxZoom: 16, animate: false });
    return () => { layer.remove(); viewGroup.current = null; };
  }, [lots, cells]);
  useEffect(() => {
    if (heatMode) {
      viewGroup.current?.setStyle(feature => heatStyle(feature as HeatCell | undefined, selectedCell));
      return;
    }
    viewGroup.current?.setStyle(feature => feature?.properties?.codigo_car === selected && selected ?
      { color: '#123c2b', weight: 3, fillColor: '#62a77c', fillOpacity: .52 } : { color: '#266a4e', weight: 1.3, fillColor: '#82b79a', fillOpacity: .34 });
  }, [lots, cells, heatMode, selected, selectedCell]);
  useEffect(() => {
    if (!map.current) return;
    const layer = L.geoJSON(layers, { pane: 'ambiental', interactive: false,
      style: feature => feature?.properties?.id?.startsWith('EMB') ? { color: '#9b5818', weight: 2, dashArray: '5 4', fillColor: '#eda748', fillOpacity: .25 } :
        { color: '#8f6955', weight: 2, dashArray: '5 4', fillColor: '#d6a996', fillOpacity: .32 },
    }).addTo(map.current);
    return () => { layer.remove(); };
  }, [layers]);
  useEffect(() => {
    if (!map.current) return;
    const layer = L.geoJSON(intersections, { pane: 'intersecoes', interactive: false, style: { color: '#a75112', weight: 2.5, fillColor: '#ec9c24', fillOpacity: .76 } }).addTo(map.current);
    return () => { layer.remove(); };
  }, [intersections]);

  return <div className="map-host"><div className="map-shell" ref={host} aria-label={heatMode ? 'Mapa de calor de imóveis com sobreposição' : 'Mapa interativo de perímetros'} />
    <div className="map-actions"><button className="btn" aria-label={heatMode ? 'Enquadrar grade' : 'Enquadrar perímetros'} title={heatMode ? 'Enquadrar grade' : 'Enquadrar perímetros'} onClick={() => {
      const bounds = viewGroup.current?.getBounds();
      if (bounds?.isValid()) map.current?.fitBounds(bounds, { padding: [24, 24], maxZoom: 16, animate: false });
    }}><LocateFixed size={16} /></button></div>
    {!online && <div className="map-schematic">Mapa esquemático · coordenadas WGS 84</div>}
  </div>;
}

export function Explorer({ manifest, initialLot }: { manifest: Manifest; initialLot: string }) {
  const [city, setCity] = useState(manifest.particoes[0].municipio);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'heat' | 'evidence'>(initialLot ? 'evidence' : 'heat');
  const [selected, setSelected] = useState(initialLot);
  const [selectedCell, setSelectedCell] = useState('');
  const [assets, setAssets] = useState<Awaited<ReturnType<typeof loadSpatial>> | null>(null);
  const [message, setMessage] = useState('');
  const [online, setOnline] = useState(false);
  const [baseError, setBaseError] = useState(false);
  const [embargo, setEmbargo] = useState(true);
  const [clearing, setClearing] = useState(true);
  const [evidence, setEvidence] = useState(true);
  useEffect(() => {
    let active = true;
    void loadSpatial(manifest).then(data => { if (active) setAssets(data); }).catch(error => { if (active) setMessage(errorText(error)); });
    return () => { active = false; };
  }, [manifest]);

  const lots = useMemo(() => assets?.lots.features.filter(lot => lot.properties.municipio === city) ?? [], [assets, city]);
  const layers = useMemo(() => assets?.layers.features.filter(layer => layer.properties.municipio === city) ?? [], [assets, city]);
  const visibleLayers = useMemo(() => layers.filter(layer => layer.properties.id.startsWith('EMB') ? embargo : clearing), [layers, embargo, clearing]);
  const cells = useMemo(() => aggregateHeatCells(lots, layers, city, manifest), [city, lots, layers, manifest]);
  const cell = cells.find(item => item.id === selectedCell);
  const covered = !manifest.sem_cobertura.includes(city);
  const matches = cells.reduce((sum, item) => sum + (item.properties.imoveis_com_sobreposicao ?? 0), 0);

  const lot = lots.find(item => item.properties.codigo_car === selected);
  const assessment = useMemo(() => lot ? assess(selected, lot, layers, manifest) : null, [lot, selected, layers, manifest]);
  const intersectionShapes = useMemo(() => assessment && evidence ? assessment.evidencias.map(item => ({
    type: 'Feature' as const, geometry: item.geometria, properties: { fonte: item.fonte },
  })) : EMPTY, [assessment, evidence]);
  const cities = manifest.particoes.filter(part => part.municipio.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .includes(search.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '')));
  const heatMode = mode === 'heat';

  function exportView() {
    if (heatMode) {
      downloadJson({ type: 'FeatureCollection', features: cells }, `car-lake-calor-${city}.geojson`);
    } else {
      downloadJson({ type: 'FeatureCollection', features: lot ? [lot, ...intersectionShapes] : lots }, `car-lake-${city}.geojson`);
    }
  }

  return <Screen title="Explorador geográfico" description={`Arquivo em uso: ${manifest.origem.arquivo}. A grade representa os imóveis importados. Células cinza indicam falta de cobertura ambiental.`} action={<button className="btn" disabled={!lots.length} onClick={exportView}><Download size={15} /> Exportar GeoJSON</button>}>
    <div className="screen-grid map-grid">
      <Panel title={`${heatMode ? 'Mapa de calor' : 'Perímetros'} · ${city}`}>
        <div className="panel-body stack">
          <div className="map-maptoolbar">
            <div className="map-mode-switch" role="group" aria-label="Visualização geográfica">
              <button className="btn" aria-pressed={heatMode} onClick={() => setMode('heat')}><Grid2X2 size={14} /> Mapa de calor</button>
              <button className="btn" aria-pressed={!heatMode} onClick={() => setMode('evidence')}><Layers3 size={14} /> Ver perímetros</button>
            </div>
            <button className="btn small" onClick={() => { setBaseError(false); setOnline(value => !value); }}><Layers3 size={14} /> {online ? 'Mapa esquemático' : 'Ativar OpenStreetMap'}</button>
          </div>
          <MapSurface lots={lots} cells={heatMode ? cells : undefined} selectedCell={selectedCell} onSelectCell={setSelectedCell}
            layers={heatMode ? EMPTY : visibleLayers} intersections={heatMode ? EMPTY : intersectionShapes} selected={selected}
            online={online} onSelect={setSelected} onTileError={() => { setOnline(false); setBaseError(true); }} />
          {baseError && <p className="notice" role="status">Mapa base indisponível. A visualização esquemática permanece ativa.</p>}
          {message && <p className="notice" role="alert">{message}</p>}
          {heatMode ? <div className="map-heat-legend" aria-label="Legenda do mapa de calor">
            <div className="map-heat-legend-title">Imóveis com sobreposição por célula</div>
            <div className="map-heat-legend-items">
              {HEAT_SCALE.map(band => <span key={band.label}><i style={{ backgroundColor: band.color }} />{band.label}</span>)}
              <span><i className="heat-no-coverage" style={{ backgroundColor: HEAT_NO_COVERAGE }} />Sem cobertura</span>
            </div>
            <p className="micro">Grade de {formatNumber(HEAT_CELL_METERS / 1000)} km em Web Mercator. Cada imóvel conta uma vez, na célula que contém o centro da sua caixa delimitadora.</p>
          </div> : <div className="map-key"><span><i /> Imóveis importados</span>{layers.length > 0 && <><span><i /> Camadas ambientais</span><span><i /> Interseção selecionada</span></>}</div>}
        </div>
      </Panel>
      <div className="stack">
        <Panel title={heatMode ? 'Área de consulta' : 'Filtro e camadas'}><div className="panel-body stack">
          <label className="field"><span className="field-label"><Search size={13} /> Buscar município</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder={'Pesquisar no arquivo local'} /></label>
          <label className="field"><span className="field-label">Município</span><select aria-label="Município" value={cities.some(part => part.municipio === city) ? city : ''} onChange={event => { setCity(event.target.value); setSelected(''); setSelectedCell(''); }}><option value="" disabled>{cities.length ? 'Selecione o município' : 'Sem municípios encontrados'}</option>{cities.map(part => <option key={part.slug}>{part.municipio}</option>)}</select></label>
          {heatMode ? <>
            {assets && <Stats items={[[ 'Imóveis na grade', formatNumber(lots.length)], ['Imóveis com sobreposição', covered ? formatNumber(matches) : 'Sem cobertura']]} />}
            {layers.length > 0 && <p className="micro">Regras avaliadas: interseção com as camadas ambientais carregadas.</p>}
          </> : layers.length > 0 ? <div className="option-list">{([['Áreas embargadas', embargo, setEmbargo], ['Desmatamento', clearing, setClearing], ['Evidências de interseção', evidence, setEvidence]] as const).map(([label, value, setter]) => <label className="option" key={label}><input type="checkbox" checked={value} onChange={event => setter(event.target.checked)} />{label}</label>)}</div> : <p className="micro">O arquivo de perímetros está sem camadas ambientais.</p>}
        </div></Panel>
        {heatMode ? <Panel title="Detalhes da célula"><div className="panel-body cell-results">
          <label className="field"><span className="field-label">Célula da grade</span><select aria-label="Célula da grade" disabled={!cells.length} value={selectedCell} onChange={event => setSelectedCell(event.target.value)}><option value="">Selecione uma célula no mapa</option>{cells.map(item => <option key={item.id} value={item.id}>{item.properties.celula}</option>)}</select></label>
          {cell && <>
            <Stats items={[[ 'Imóveis na célula', formatNumber(cell.properties.imoveis_na_celula)],
              ['Com sobreposição', cell.properties.imoveis_com_sobreposicao === null ? 'Sem cobertura' : formatNumber(cell.properties.imoveis_com_sobreposicao)]]} />
            {cell.properties.imoveis_com_sobreposicao === null ? <p className="notice">Dados insuficientes para avaliar as sobreposições nesta célula.</p> :
              cell.properties.identificadores_com_sobreposicao.length ? <>
                <div className="cell-results-title">Abrir evidência do imóvel</div>
                <div className="cell-results-list">{cell.properties.identificadores_com_sobreposicao.map(id => <button className="cell-lot" key={id} onClick={() => { setSelected(id); setEvidence(true); setMode('evidence'); }}><code>{id}</code><ArrowRight size={14} /></button>)}</div>
              </> : <p className="micro">Nenhum imóvel com sobreposição nas regras avaliadas nesta célula.</p>}
          </>}
        </div></Panel> : <Panel title="Imóvel selecionado"><div className="panel-body">
          <label className="field"><span className="field-label">Código do imóvel</span><select value={selected} onChange={event => setSelected(event.target.value)}><option value="">Selecione um perímetro</option>{lots.map(item => <option key={item.properties.codigo_car}>{item.properties.codigo_car}</option>)}</select></label>
          {lot && assessment && <><Stats items={[[ 'Área', `${formatNumber(lot.properties.area_ha)} ha`], ['Município', lot.properties.municipio], ['Versão', lot.properties.versao]]} />
          <p className="notice">{OUTCOMES[assessment.resultado]}{assessment.motivo ? ` · ${assessment.motivo}` : ''}</p>
          {assessment.evidencias.map(item => <p className="micro" key={item.identificador_camada}>{item.camada} · {formatNumber(item.area_intersecao_ha)} ha · {item.fonte} · {item.versao_dados}</p>)}</>}
        </div></Panel>}
      </div>
    </div>
  </Screen>;
}

export function QueryMap({ rows }: { rows: Record<string, unknown>[] }) {
  const features: Feature[] = rows.flatMap(row => row.geometry ? [{ type: 'Feature', geometry: row.geometry as Geometry, properties: row }] : []);
  return features.length ? <MapSurface lots={features} /> : <div className="empty">A consulta atual não retornou geometrias.</div>;
}

import L from 'leaflet';
import type { Feature, Polygon } from 'geojson';
import { assess, type Layer, type Lot, type Manifest } from './data';

export const HEAT_CELL_METERS = 2500;
export const HEAT_SCALE = [
  { label: '0', max: 0, color: '#edf1e8' },
  { label: '1', max: 1, color: '#bad9b9' },
  { label: '2 a 3', max: 3, color: '#7ab38e' },
  { label: '4 ou mais', max: Infinity, color: '#2d7856' },
];
export const HEAT_NO_COVERAGE = '#b8bdb9';

type CellProperties = {
  celula: string;
  municipio: string;
  versao: string;
  imoveis_na_celula: number;
  imoveis_com_sobreposicao: number | null;
  identificadores_com_sobreposicao: string[];
};

export type HeatCell = Feature<Polygon, CellProperties> & { id: string };

const projection = L.CRS.EPSG3857;

function locate(lot: Lot) {
  const geometry = lot.geometry;
  const exterior = geometry.type === 'Polygon' ? geometry.coordinates[0] : geometry.coordinates.flatMap(rings => rings[0]);
  const bounds = L.latLngBounds(exterior.map(([longitude, latitude]) => L.latLng(latitude, longitude)));
  const point = projection.project(bounds.getCenter());
  return { column: Math.floor(point.x / HEAT_CELL_METERS), row: Math.floor(point.y / HEAT_CELL_METERS) };
}

function cellPolygon(column: number, row: number): Polygon {
  const corner = (x: number, y: number) => {
    const point = projection.unproject(L.point(x * HEAT_CELL_METERS, y * HEAT_CELL_METERS));
    return [point.lng, point.lat];
  };
  return { type: 'Polygon', coordinates: [[
    corner(column, row), corner(column + 1, row), corner(column + 1, row + 1),
    corner(column, row + 1), corner(column, row),
  ]] };
}

export function aggregateHeatCells(lots: Lot[], layers: Layer[], city: string, manifest: Manifest): HeatCell[] {
  const covered = !manifest.sem_cobertura.includes(city);
  const cells = new Map<string, { column: number; row: number; lots: number; matches: string[] }>();
  for (const lot of lots) {
    const { column, row } = locate(lot);
    const key = `${column}:${row}`;
    const cell = cells.get(key) ?? { column, row, lots: 0, matches: [] };
    cells.set(key, cell);
    cell.lots++;
    const id = lot.properties.codigo_car;
    if (covered && assess(id, lot, layers, manifest).resultado === 'alerta_identificado') cell.matches.push(id);
  }

  return Array.from(cells.entries()).sort(([, a], [, b]) => b.row - a.row || a.column - b.column).map(([id, cell], index) => ({
    type: 'Feature',
    id,
    geometry: cellPolygon(cell.column, cell.row),
    properties: {
      celula: `Célula ${String(index + 1).padStart(2, '0')}`,
      municipio: city,
      versao: manifest.versao,
      imoveis_na_celula: cell.lots,
      imoveis_com_sobreposicao: covered ? cell.matches.length : null,
      identificadores_com_sobreposicao: cell.matches,
    },
  }));
}

export function heatStyle(cell: HeatCell | undefined, selected?: string): L.PathOptions {
  const count = cell?.properties.imoveis_com_sobreposicao ?? null;
  const fillColor = count === null ? HEAT_NO_COVERAGE : HEAT_SCALE.find(band => count <= band.max)?.color;
  const active = cell && cell.id === selected;
  return {
    className: 'map-cell-path',
    color: active ? '#173e2c' : count === null ? '#686f69' : '#50705d',
    weight: active ? 3 : 1,
    dashArray: count === null ? '4 3' : undefined,
    fillColor,
    fillOpacity: .85,
  };
}

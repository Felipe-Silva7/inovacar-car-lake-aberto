import { readFile } from 'node:fs/promises';
import initSqlJs from 'sql.js';
import { writeWkb, type Perimeter } from '../src/wkb';
import type { HeatCell } from '../src/spatialGrid';
import { expect, test, type Page } from '@playwright/test';

const go = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();

const source = {
  name: 'recorte.geojson',
  mimeType: 'application/geo+json',
  buffer: Buffer.from(JSON.stringify({
    type: 'FeatureCollection',
    features: [80.5, 100, 101, 150, 65].map((area, index) => {
      const x = -41.8 + index * 0.01;
      const y = index === 4 ? -2.91 : -4.27;
      return { type: 'Feature', properties: {
        cod_imovel: `PI-TESTE-00${index + 1}`, municipio: index === 4 ? 'Parnaíba' : 'Piripiri', uf: 'PI', area,
      }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 0.005, y], [x + 0.005, y + 0.005], [x, y + 0.005], [x, y]]] } };
    }),
  })),
};

async function importSource(page: Page, run = 'Executar workflow') {
  await page.getByRole('button', { name: 'Entrada do workflow', exact: true }).click();
  await page.getByLabel('Arquivo de entrada', { exact: true }).setInputFiles(source);
  await page.getByRole('button', { name: run, exact: true }).click();
  await expect(page.getByText('Arquivo local · sessão atual')).toBeVisible({ timeout: 20000 });
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  (page as Page & { demoErrors: string[] }).demoErrors = errors;
  await page.goto('/');
  await expect(page.getByText('Nenhum arquivo importado', { exact: true })).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect((page as Page & { demoErrors: string[] }).demoErrors).toEqual([]);
});

test('inicia sem dados e só libera a execução após selecionar um arquivo', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Fontes de dados', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Executar workflow', exact: true })).toBeDisabled();
  await go(page, 'API Playground');
  await expect(page.getByText('Importe um arquivo do CAR para abrir esta área.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar requisição' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir entrada do workflow' }).click();
  await page.getByLabel('Arquivo de entrada', { exact: true }).setInputFiles(source);
  await expect(page.getByRole('button', { name: 'Executar workflow', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Remover seleção', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Executar workflow', exact: true })).toBeDisabled();
});

test('reproduz, pausa, inspeciona e reinicia o workflow', async ({ page }) => {
  await expect(page.locator('.react-flow__node')).toHaveCount(11);
  await page.getByRole('button', { name: 'Aproximar', exact: true }).click();
  await page.getByRole('button', { name: 'Afastar', exact: true }).click();
  await page.getByRole('button', { name: 'Centralizar workflow' }).click();
  await importSource(page);
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await expect(page.locator('.run-paused')).toHaveText('Pausado');
  await page.getByRole('button', { name: 'Executar uma etapa' }).click();
  await expect(page.getByRole('heading', { name: 'Ingestão', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.locator('.run-done')).toHaveText('Concluído', { timeout: 12000 });
  await page.locator('.react-flow__node').filter({ hasText: 'CDN estática' }).click();
  await page.getByRole('button', { name: 'Simular requisição' }).dblclick();
  await expect(page.getByRole('complementary', { name: 'Inspetor do nó' }).getByText('Cache hit')).toBeVisible();
  await page.getByRole('button', { name: 'Recolher inspetor' }).click();
  await page.getByRole('button', { name: 'Expandir inspetor' }).click();
  await page.getByRole('button', { name: 'Recolher console' }).click();
  await page.getByRole('button', { name: 'Expandir console' }).click();
  await go(page, 'Logs de execução');
  await expect(page.getByText('Sequência de demonstração concluída.')).toBeVisible();
  await page.getByRole('button', { name: 'Reiniciar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workflow de dados' })).toBeVisible();
  await expect(page.locator('.run-ready')).toBeVisible();
  await importSource(page, 'A Publicação');
  await expect(page.locator('.run-done')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('[data-id=publish] .node-complete')).toBeVisible();
  await expect(page.locator('[data-id=cdn] .node-idle')).toBeVisible();
});

test('consulta arquivos importados, muda projeção, filtra e compara', async ({ page }) => {
  await importSource(page);
  await page.getByRole('button', { name: 'B Consulta seletiva' }).click();
  await expect(page.getByRole('cell', { name: 'PI-TESTE-003', exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.partition.is-active')).toHaveText('Piripiri');
  await expect(page.getByRole('columnheader', { name: 'geometry' })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'geometry' }).check();
  await page.getByRole('button', { name: 'Executar consulta' }).click();
  await expect(page.getByRole('columnheader', { name: 'geometry' })).toBeVisible();
  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  await expect(page.locator('.leaflet-overlay-pane svg, .leaflet-imoveis-pane svg').first()).toBeVisible();
  await page.getByLabel('Município', { exact: true }).selectOption('Parnaíba');
  await page.getByLabel('Área mínima (ha)').fill('9999');
  await page.getByRole('button', { name: 'Tabela', exact: true }).click();
  await page.getByRole('button', { name: 'Executar consulta' }).click();
  await expect(page.getByText('Nenhum registro encontrado.')).toBeVisible();
  await expect(page.locator('.partition.is-active')).toHaveText('Parnaíba');
  await page.getByRole('button', { name: 'Comparar estratégias' }).click();
  await page.getByRole('button', { name: 'Executar comparação' }).click();
  await expect(page.getByText('Volume da resposta filtrada (JSON)')).toBeVisible();
  await expect(page.getByText('Bytes transferidos pela rede')).toBeVisible();
});

test('navega pelo armazenamento, baixa arquivos e executa operações locais', async ({ page }) => {
  await importSource(page);
  await go(page, 'Data Lake');
  await expect(page.getByText('GeoParquet 1.1.0')).toBeVisible();
  await page.getByRole('button', { name: 'Metadados', exact: true }).click();
  await expect(page.getByText(/bytes_comprimidos/)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Baixar arquivo' }).click();
  expect((await download).suggestedFilename()).toBe('imoveis.parquet');
  await page.getByRole('button', { name: 'raw', exact: true }).click();
  await page.getByRole('button', { name: 'car', exact: true, expanded: false }).click();
  await page.getByRole('button', { name: 'recorte.geojson' }).click();
  await expect(page.getByText('GeoJSON', { exact: true })).toBeVisible();

  await go(page, 'API Playground');
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  await expect(page.getByText('4 registros', { exact: true })).toBeVisible();
  await page.getByLabel('Operação').selectOption('detail');
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  await expect(page.locator('.code-block')).toContainText('PI-TESTE-001');
  await page.getByLabel('Operação').selectOption('batch');
  await page.getByLabel('Corpo da requisição (JSON)').fill('{');
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  await expect(page.getByRole('alert')).toContainText('JSON válido');
  await page.getByLabel('Preencher com imóveis importados').selectOption('5');
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  await expect(page.getByText('5 registros', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Registros', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Dados insuficientes', exact: true })).toHaveCount(5);
});

test('exporta a grade real com ausência de cobertura ambiental', async ({ page }) => {
  await importSource(page);
  await go(page, 'Explorador geográfico');
  await expect(page.getByRole('heading', { name: 'Mapa de calor · Piripiri' })).toBeVisible();
  await expect(page.getByLabel('Legenda do mapa de calor')).toContainText('Imóveis com sobreposição por célula');
  await page.getByRole('button', { name: /Célula \d+ · sem cobertura/ }).first().press('Enter');
  await expect(page.getByText('Dados insuficientes para avaliar as sobreposições nesta célula.')).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar GeoJSON' }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('car-lake-calor-Piripiri.geojson');
  const { features } = JSON.parse(await readFile(await file.path(), 'utf8')) as { features: HeatCell[] };
  expect(features.reduce((sum, feature) => sum + feature.properties.imoveis_na_celula, 0)).toBe(4);
  expect(features.every(feature => feature.properties.imoveis_com_sobreposicao === null)).toBe(true);
});

test('opera mapa esquemático e percorre apresentação com tela cheia', async ({ page }) => {
  await importSource(page);
  await go(page, 'Explorador geográfico');
  await expect(page.getByText('Mapa esquemático · coordenadas WGS 84')).toBeVisible();
  await page.getByRole('button', { name: 'Ver perímetros', exact: true }).click();
  await page.getByLabel('Código do imóvel').selectOption('PI-TESTE-001');
  await expect(page.getByText(/Dados insuficientes · Município sem cobertura/)).toBeVisible();
  const geojson = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar GeoJSON' }).click();
  expect((await geojson).suggestedFilename()).toBe('car-lake-Piripiri.geojson');
  await page.getByLabel('Buscar município').fill('Parnaiba');
  await page.getByLabel('Município', { exact: true }).selectOption('Parnaíba');
  await expect(page.getByRole('heading', { name: 'Perímetros · Parnaíba' })).toBeVisible();

  await page.getByRole('button', { name: 'Modo apresentação' }).click();
  await expect(page.getByRole('heading', { name: 'O problema' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Arquivo de entrada', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Tela cheia', exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await page.getByRole('button', { name: 'Sair da tela cheia' }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Da ingestão à publicação' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Por dentro do GeoParquet' })).toBeVisible();
  await page.getByRole('button', { name: 'Sair da apresentação' }).click();
  await expect(page.getByRole('heading', { name: 'Workflow de dados' })).toBeVisible();
});

test('preserva perímetros válidos com vértices repetidos na importação de GeoPackage', async ({ page }) => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`PRAGMA application_id = 1196444487;
    CREATE TABLE gpkg_contents (table_name TEXT, data_type TEXT);
    CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, srs_id INTEGER, geometry_type_name TEXT);
    CREATE TABLE gpkg_spatial_ref_sys (srs_id INTEGER, definition TEXT, organization TEXT, organization_coordsys_id INTEGER);
    INSERT INTO gpkg_contents VALUES ('area_imovel', 'features');
    INSERT INTO gpkg_geometry_columns VALUES ('area_imovel', 'geom', 4326, 'MULTIPOLYGON');
    INSERT INTO gpkg_spatial_ref_sys VALUES (4326, 'unused registered CRS', 'EPSG', 4326);
    CREATE TABLE area_imovel (cod_imovel TEXT, uf TEXT, municipio TEXT, area DOUBLE, geom BLOB);`);
  const ring = [[-41.80, -4.27], [-41.79, -4.27], [-41.79, -4.27], [-41.79, -4.26], [-41.80, -4.26], [-41.80, -4.27]];
  const crossingRing = [[-41.80, -4.27], [-41.78, -4.25], [-41.80, -4.25], [-41.79, -4.27], [-41.80, -4.27]];
  const geometry: Perimeter = { type: 'MultiPolygon', coordinates: [[ring]] };
  const insert = (code: string, perimeter: Perimeter) => {
    const binary = Buffer.from(writeWkb(perimeter), 'hex');
    const gpkgGeometry = Buffer.concat([Buffer.from([0x47, 0x50, 0, 1, 0xe6, 0x10, 0, 0]), binary]);
    db.run('INSERT INTO area_imovel VALUES (?, ?, ?, ?, ?)', [code, 'PI', 'Piripiri', 132, gpkgGeometry]);
  };
  insert('PI-TESTE-001', geometry);
  insert('PI-TESTE-001', geometry);
  insert('PI-TESTE-002', { type: 'MultiPolygon', coordinates: [[crossingRing]] });
  const file = Buffer.from(db.export());
  db.close();

  await page.getByRole('button', { name: 'Entrada do workflow', exact: true }).click();
  await page.getByLabel('Arquivo de entrada', { exact: true }).setInputFiles({ name: 'piripiri.gpkg', mimeType: 'application/geopackage+sqlite3', buffer: file });
  await page.getByRole('button', { name: 'Executar workflow', exact: true }).click();
  await expect(page.getByText('Arquivo local · sessão atual')).toBeVisible({ timeout: 20000 });

  await go(page, 'Data Lake');
  await expect(page.getByText('MultiPolygon', { exact: true })).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Baixar arquivo' }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('imoveis.parquet');
  expect((await readFile(await download.path())).subarray(0, 4).toString()).toBe('PAR1');

  await go(page, 'Query Lab');
  await page.getByRole('checkbox', { name: 'geometry', exact: true }).check();
  await page.getByRole('button', { name: 'Executar consulta', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'PI-TESTE-001', exact: true })).toHaveCount(1);
  await expect(page.getByRole('cell', { name: 'MultiPolygon', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'JSON', exact: true }).click();
  expect(JSON.parse(await page.locator('.code-block').innerText())).toEqual([
    { codigo_car: 'PI-TESTE-001', municipio: 'Piripiri', area_ha: 132, geometry },
  ]);

  await go(page, 'Explorador geográfico');
  await expect(page.getByRole('button', { name: /Célula \d+ · sem cobertura/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Reiniciar', exact: true }).click();
  await expect(page.getByText('Nenhum arquivo importado', { exact: true })).toBeVisible();
  await go(page, 'Data Lake');
  await expect(page.getByText('Importe um arquivo do CAR para abrir esta área.')).toBeVisible();
});

test('filtra a listagem da API por área em hectares', async ({ page }) => {
  await importSource(page);
  await go(page, 'API Playground');
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  await expect(page.getByText('4 registros', { exact: true })).toBeVisible();
  const response = async () => JSON.parse(await page.locator('.code-block').innerText()) as {
    registros: number; dados: { municipio: string; codigo_car: string; area_ha: number }[];
  };
  const original = await response();
  const threshold = original.dados[0].area_ha;
  const area = page.getByLabel('Área mínima (ha)');
  await area.fill(String(threshold).replace('.', ','));
  await expect(page.locator('.endpoint')).toContainText(`area_min_ha=${threshold}&area_operador=gte`);
  await page.getByRole('button', { name: 'SQL equivalente' }).click();
  await expect(page.locator('.code-block')).toContainText(`AND area_ha >= ${threshold}`);
  await page.getByRole('button', { name: 'JSON', exact: true }).click();
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  const inclusive = original.dados.filter(row => row.area_ha >= threshold);
  await expect(page.getByText(`${inclusive.length} registros`, { exact: true })).toBeVisible();
  expect((await response()).dados).toEqual(inclusive);

  await page.getByLabel('Operador da área').selectOption('gt');
  await expect(page.locator('.endpoint')).toContainText('area_operador=gt');
  await page.getByRole('button', { name: 'SQL equivalente' }).click();
  await expect(page.locator('.code-block')).toContainText(`AND area_ha > ${threshold}`);
  await page.getByRole('button', { name: 'JSON', exact: true }).click();
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  const exclusive = original.dados.filter(row => row.area_ha > threshold);
  await expect(page.getByText(`${exclusive.length} registros`, { exact: true })).toBeVisible();
  expect((await response()).dados).toEqual(exclusive);
  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  await expect(page.locator('.leaflet-imoveis-pane path')).toHaveCount(exclusive.length);
  await page.getByRole('button', { name: 'JSON', exact: true }).click();

  await area.fill('9999');
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  await expect(page.getByText('0 registros', { exact: true })).toBeVisible();
  expect((await response()).dados).toEqual([]);

  await area.fill('-10');
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  await expect(page.getByRole('alert')).toContainText('Informe uma área mínima válida');
  await area.clear();
  await expect(page.locator('.endpoint')).not.toContainText('area_min_ha');
  await page.getByRole('button', { name: 'Enviar requisição' }).click();
  await expect(page.getByText('4 registros', { exact: true })).toBeVisible();
});

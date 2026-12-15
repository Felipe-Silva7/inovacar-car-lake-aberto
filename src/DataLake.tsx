import { useState } from 'react';
import { ChevronDown, ChevronRight, Download, File, FileJson, Folder, FolderOpen } from 'lucide-react';
import { dataUrl, formatBytes, formatNumber, loadData, LOTS_PATH, MANIFEST_PATH, type Manifest, type Partition } from './data';
import { Code, DataTable, Panel, ParquetLayout, Screen, Stats, Tabs } from './ui';

type ObjectFile = { path: string; bytes?: number; records?: number; partition?: Partition };
type FolderModel = { label: string; key: string; folders: Map<string, FolderModel>; files: ObjectFile[] };
function buildTree(files: ObjectFile[]) {
  const root: FolderModel = { label: 'car-lake', key: '', folders: new Map(), files: [] };
  for (const file of files) {
    let parent = root;
    for (const label of file.path.split('/').slice(0, -1)) {
      if (!parent.folders.has(label)) {
        parent.folders.set(label, { label, key: parent.key ? `${parent.key}/${label}` : label, folders: new Map(), files: [] });
      }
      parent = parent.folders.get(label)!;
    }
    parent.files.push(file);
  }
  return root;
}

type TreeProps = { folder: FolderModel; level: number; open: Set<string>; toggle: (key: string) => void; current: string; select: (path: string) => void };
function Tree({ folder, level, open, toggle, current, select }: TreeProps) {
  const expanded = open.has(folder.key);
  return <>
    <button className="folder-row" style={{ paddingInlineStart: 10 + level * 14 }} aria-expanded={expanded} onClick={() => toggle(folder.key)}>
      {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{expanded ? <FolderOpen size={14} /> : <Folder size={14} />}{folder.label}
    </button>
    {expanded && <>{[...folder.folders.values()].map(child => <Tree key={child.key} folder={child} level={level + 1} open={open} toggle={toggle} current={current} select={select} />)}
      {folder.files.map(file => <button key={file.path} style={{ paddingInlineStart: 25 + (level + 1) * 14 }} className={`folder-row ${current === file.path ? 'is-active' : ''}`} onClick={() => select(file.path)}>
        {file.path.endsWith('.parquet') ? <File size={14} /> : <FileJson size={14} />}{file.path.split('/').at(-1)}
      </button>)}</>}
  </>;
}

export function DataLake({ manifest, initial }: { manifest: Manifest; initial: 'parquet' | 'manifest' }) {
  const first = manifest.particoes[0].path;
  const [selected, select] = useState(initial === 'manifest' ? MANIFEST_PATH : first);
  const [tab, setTab] = useState<'Detalhes' | 'Prévia' | 'Metadados'>('Detalhes');
  const [open, setOpen] = useState(() => new Set(['', 'published', ...first.split('/').slice(0, -1).map((_, index) => first.split('/').slice(0, index + 1).join('/'))]));
  const [preview, setPreview] = useState<{ path: string; value: unknown }>();
  const files: ObjectFile[] = [
    ...manifest.entradas.map(item => ({ path: item.path, bytes: item.bytes, records: item.registros })),
    ...manifest.particoes.map(part => ({ path: part.path, bytes: part.bytes, records: part.registros, partition: part })),
    { path: MANIFEST_PATH }, { path: LOTS_PATH, records: manifest.publicados },
  ];
  const file = files.find(item => item.path === selected)!;
  const part = file.partition;
  const changeFile = (path: string) => { select(path); setTab('Detalhes'); };
  async function loadPreview() {
    setPreview(undefined);
    try {
      const content = await loadData<{ features?: unknown[] }>(file.path, manifest);
      setPreview({ path: file.path, value: content.features ? { type: 'FeatureCollection', features: content.features.slice(0, 5) } : content });
    } catch {
      setPreview({ path: file.path, value: 'Arquivo indisponível.' });
    }
  }
  return <Screen title="Data Lake" description="Explore as entradas brutas, as partições processadas e o manifesto do snapshot publicado.">
    <div className="screen-grid explorer-grid">
      <Panel title="Armazenamento de objetos" action={<span className="pill">{files.length} arquivos</span>}><div className="panel-body folder-tree">
        <Tree folder={buildTree(files)} level={0} open={open} current={selected} select={changeFile} toggle={key => setOpen(value => {
          const updated = new Set(value); if (updated.has(key)) updated.delete(key); else updated.add(key); return updated;
        })} />
      </div></Panel>
      <Panel title={file.path.split('/').at(-1)!} action={<a className="btn small" href={dataUrl(file.path, manifest)} download={file.path.split('/').at(-1)}><Download size={14} /> Baixar arquivo</a>}>
        <div className="object-path">{file.path}</div>
        <Tabs items={['Detalhes', 'Prévia', 'Metadados'] as const} value={tab} onChange={setTab} />
        <div className="panel-body stack">
          {tab === 'Detalhes' && <>
            <Stats items={[[ 'Formato', part ? `GeoParquet ${part.geo.version}` : file.path.startsWith('raw/') && manifest.origem ? manifest.origem.formato : file.path.endsWith('.zip') ? 'Shapefile ZIP' : file.path.endsWith('.geojson') ? 'GeoJSON' : 'JSON'],
              ['Tamanho físico', file.bytes === undefined ? '—' : `${formatBytes(file.bytes)} · ${formatNumber(file.bytes)} bytes`],
              ['Registros', file.records === undefined ? '—' : formatNumber(file.records)], ['Versão', manifest.versao],
              ...(part ? [['Compressão', part.compressao], ['Geometria', part.geo.columns.geometry.geometry_types.join(', ')], ['Sistema de referência', 'EPSG:4326'], ['Município', part.municipio]] as [string, string][] : [])]} />
            {part && <><h3>Esquema de colunas</h3><DataTable rows={part.esquema} /><ParquetLayout partition={part} /></>}
            {file.path === MANIFEST_PATH && <DataTable rows={manifest.particoes.map(item => ({ particao: item.municipio, registros: item.registros, bytes: item.bytes }))} />}
          </>}
          {tab === 'Prévia' && (part ? <><p className="micro">Cinco registros extraídos no momento da geração do arquivo.</p><DataTable rows={part.previa} /></> :
            /\.(zip|gpkg)$/i.test(file.path) ? <p className="micro">Baixe o arquivo ou abra o GeoParquet processado para inspecionar a prévia.</p> : <><button className="btn" onClick={() => void loadPreview()}>Carregar prévia</button>{preview?.path === file.path && <Code value={preview.value} />}</>)}
          {tab === 'Metadados' && <Code value={part ? { geo: part.geo, sha256: part.sha256, row_groups: part.grupos } : { arquivo: file.path, versao: manifest.versao, bytes: file.bytes }} />}
        </div>
      </Panel>
    </div>
  </Screen>;
}

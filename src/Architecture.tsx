import { ArrowRight, Braces, Database, ExternalLink, GitBranch, HardDriveDownload, Layers3, ScanLine } from 'lucide-react';
import { Panel, Screen } from './ui';

const layers = [
  [HardDriveDownload, 'Entradas', 'Arquivos do usuário em GeoPackage, Shapefile ZIP ou GeoJSON de perímetros.'],
  [GitBranch, 'Preparação', 'O navegador valida geometrias, uniformiza atributos e grava a coleção processada com DuckDB-Wasm.'],
  [Database, 'Armazenamento', 'GeoParquet 1.1, compressão ZSTD, row groups, WKB, bounding boxes e manifesto com SHA-256.'],
  [ScanLine, 'Evidência', 'Turf.js calcula sobreposições e áreas com as camadas ambientais da mesma versão.'],
  [Layers3, 'Distribuição', 'Objetos estáticos por partição. O Query Lab usa DuckDB-Wasm para filtragem diretamente no navegador.'],
  [Braces, 'Consumo', 'Contrato de API local, explorador geográfico e cenários para instituições, portais e pesquisa.'],
] as const;
const sources = [
  ['Sicar · Consulta Pública', 'https://consulta.car.gov.br/'],
  ['Ibama · Áreas embargadas', 'https://www.gov.br/ibama/pt-br/servicos/consultas/autuacoes-e-embargos/areas-embargadas'],
  ['INPE · TerraBrasilis', 'https://terrabrasilis.dpi.inpe.br/'],
  ['Funai · Dados geoespaciais', 'https://www.gov.br/funai/pt-br/atuacao/terras-indigenas/geoprocessamento-e-mapas'],
  ['ICMBio · Dados geoespaciais', 'https://www.gov.br/icmbio/pt-br/dados-icmbio/dados_geoespaciais'],
] as const;
export function Architecture({ workflow }: { workflow: () => void }) {
  return <Screen title="Arquitetura" description="Camada complementar de infraestrutura para organização, distribuição e reutilização de dados geoespaciais." action={<button className="btn" onClick={workflow}>Abrir workflow <ArrowRight size={14} /></button>}>
    <div className="architecture-grid">
      <Panel title="Fluxo de dados"><div className="panel-body architecture-layers">{layers.map(([Icon, title, caption]) => <div key={title}><span className="architecture-icon"><Icon size={18} /></span><div><h3>{title}</h3><p>{caption}</p></div></div>)}</div></Panel>
      <div className="stack">
        <Panel title="Publicar uma vez. Reutilizar muitas vezes."><div className="panel-body">
          <p>Extrair bases inteiras e repetir cruzamentos em instituições diferentes consome capacidade de distribuição e processamento. Um snapshot versionado pode alimentar usos diversos, com recortes por município e contratos de consulta.</p>
          <p>O protótipo acadêmico do InovaCAR · Ciclo 1, Desafio 3 foi concebido para complementar serviços oficiais do CAR. A sequência do workflow e o comportamento de cache são demonstrativos. A importação de arquivos e a consulta SQL são executáveis. O cruzamento requer cobertura ambiental.</p>
        </div></Panel>
        <Panel title="Integrações candidatas"><div className="panel-body architecture-links">
          {sources.map(([title, href]) => <a href={href} target="_blank" rel="noreferrer" key={href}>{title}<ExternalLink size={14} /></a>)}
        </div></Panel>
      </div>
    </div>
  </Screen>;
}

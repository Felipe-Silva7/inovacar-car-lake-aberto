# CAR Lake Aberto

Protótipo acadêmico do InovaCAR, Ciclo 1, Desafio 3. Uma camada complementar para organizar, processar, distribuir e reutilizar dados geoespaciais do Cadastro Ambiental Rural.

**Publicar uma vez. Reutilizar muitas vezes.**

## Executar

Use Node.js 22.12 ou superior e npm. O aplicativo começa sem dados. Importe o arquivo de perímetros que você baixou do CAR.

```sh
npm ci
npm run dev
```

Abra o endereço mostrado pelo Vite. Para apresentar com a versão de produção e sem depender de serviços externos, prepare a instalação com antecedência e mantenha o servidor local em execução. O Explorador abre no mapa de calor, com base esquemática disponível offline. O OpenStreetMap pode ser habilitado quando houver conexão.

```sh
npm run build
npm run preview
```

O DuckDB-Wasm é servido junto com a aplicação e carregado na primeira importação. Essa primeira abertura inclui a inicialização do motor. As fontes tipográficas também são servidas pelo mesmo endereço. Os arquivos importados ficam no navegador.

## Roteiro de dois minutos

Importe o recorte que você pretende apresentar e abra **Modo apresentação**. Use **→** e **←** para navegar, **Home** para voltar ao início e o ícone de tela cheia para ampliar.

| Tempo | Etapa | O que demonstrar |
| --- | --- | --- |
| 0:00–0:12 | O problema | Transferir bases inteiras e repetir cruzamentos cria trabalho duplicado entre instituições. |
| 0:12–0:23 | Fontes | Mostre o arquivo importado e sua origem. |
| 0:23–0:43 | Publicação e GeoParquet | Avance para executar o cenário A. Na etapa seguinte, mostre partições, ZSTD, WKB e row groups. |
| 0:43–1:02 | Consulta seletiva | Avance para executar o cenário B. Destaque a primeira partição, `area_ha > 100` e a projeção sem `geometry`. |
| 1:02–1:20 | API | Avance para executar o cenário C com os primeiros imóveis importados. Mostre a versão dos dados e a situação da cobertura ambiental. |
| 1:20–1:35 | Perímetros | Observe um imóvel do arquivo e a situação da cobertura no mapa. |
| 1:35–1:52 | Comparação | Compare arquivo integral e partição. A resposta filtrada é a mesma e a medição de rede está indisponível. |
| 1:52–2:00 | Consumidores | Aponte as saídas para instituição financeira, portal e pesquisador. |

## O que funciona

| Área | Implementação |
| --- | --- |
| Workflow | Canvas React Flow, navegação por nós, inspetor, console, pausa, avanço manual, reinício, zoom e tela cheia. Exibe as etapas a partir do snapshot gerado durante a importação da sessão. |
| Ingestão e normalização | Importação de GeoPackage, Shapefile ZIP ou GeoJSON no navegador. O processo valida geometrias, remove duplicatas, padroniza atributos e preserva a área declarada quando válida. |
| GeoParquet | Arquivos por município com compressão ZSTD, WKB, bbox e metadados GeoParquet 1.1. O manifesto registra hashes, esquema e tamanhos dos chunks. |
| Query Lab | SQL gerado pelos filtros, colorido no CodeMirror, e executado via DuckDB-Wasm. Com geometria, a consulta devolve WKB em hexadecimal e o navegador decodifica os polígonos para GeoJSON. O esquema da leitura ilustra a projeção lógica. |
| Explorador | Mapa de calor por célula, consulta de perímetros e cobertura ambiental. Leaflet, base esquemática offline, OSM opcional e exportação GeoJSON. |
| API Playground | Os três contratos executam operações em memória a partir do snapshot. A listagem aceita `area_min_ha` com `area_operador=gt` (maior que) ou `gte` (maior ou igual). O POST aceita até 1.200 IDs e informa a ausência de cobertura quando são carregados somente perímetros. A duração relata processamento local. |
| Benchmark | Mede tamanhos dos arquivos, volume do JSON retornado, contagens e tempo de processamento local do cenário B. A seleção de partições é inspecionável. |
| Publicação e CDN | Downloads e manifesto do arquivo importado funcionam na sessão local. A operação de publicação é uma reprodução do snapshot. Cache hit/miss da CDN é simulado e identificado no inspetor. |

A API é executada localmente no navegador. As visualizações e consultas usam os registros da importação ativa. Perímetros sem camadas ambientais aparecem com cobertura indisponível.

No mapa de calor, cada imóvel entra na célula de 2,5 km projetados em Web Mercator que contém o centro da sua caixa delimitadora. A cor representa a contagem de imóveis com ao menos uma sobreposição, pelas mesmas regras do Playground. As células sem cobertura são marcadas em cinza e exportadas com contagem de sobreposições nula.

O benchmark compara um GeoJSON processado integral com uma partição GeoParquet. O navegador carrega a partição inteira no motor, que seleciona a projeção pedida. Os bytes físicos internos e os bytes efetivamente transferidos pela rede permanecem indisponíveis. As metas de 90% de redução em fluxos de distribuição, mil imóveis em segundos e 80% de redução em determinadas consultas são hipóteses para avaliação futura.

## Carregar um arquivo local no workflow

1. Abra **Workflow → Entrada do workflow** ou clique em **Fontes de dados**.
2. No inspetor, clique em **Selecionar arquivo**. Escolha o `.gpkg`, o ZIP original do Shapefile (com arquivos `.shp`, `.dbf` e `.prj`) ou um GeoJSON em WGS 84.
3. Clique em **Executar workflow**. O navegador valida os perímetros, normaliza os campos do Sicar e gera as partições GeoParquet. O Query Lab, o Data Lake e o Explorador passam a usar o arquivo local processado.
4. Baixe as partições ou o manifesto no **Data Lake**. Use **Reiniciar** para limpar os dados da sessão e selecionar outro arquivo.

A importação funciona na sessão do navegador, com limite de 40 MiB e 25.000 registros por arquivo, de uma UF por vez. Use um recorte municipal para arquivos maiores. Em GeoPackage com várias camadas candidatas, exporte só a camada de perímetros. A normalização preserva a área declarada quando válida e calcula a área quando ausente. O snapshot local usa a data de importação como versão. Evidências ambientais ficam sem cobertura para o arquivo importado.

## Gerador de dados para testes isolados

Use Python 3.13 e as versões em [scripts/requirements.txt](scripts/requirements.txt). O diretório de destino é `demo-data/`, fora dos arquivos servidos pelo aplicativo.

```sh
python3.13 -m venv .venv
source .venv/bin/activate
pip install -r scripts/requirements.txt
python scripts/gerar_dados.py
```

O gerador cria 1.202 registros brutos e publica 1.200 imóveis. Gera o manifesto com SHA-256, tamanhos físicos, BBoxes, esquemas, metadados, prévias e estatísticas. O build da aplicação inclui apenas código e recursos estáticos de interface. Os arquivos em `demo-data/` ficam fora da distribuição.

```text
src/
  main.tsx                  navegação e modo apresentação
  Workflow.tsx              canvas React Flow
  pipeline.ts               sequência de execução e eventos
  Inspector.tsx             inspeção técnica
  data.ts                   modelo do snapshot e evidências Turf.js
  queryEngine.ts            DuckDB-Wasm e decodificação WKB de polígonos
  DataLake.tsx              armazenamento de objetos
  QueryLab.tsx              filtros e resultados
  ApiPlayground.tsx         contratos locais
  MapView.tsx               explorações do mapa
  Benchmark.tsx             medições locais
scripts/gerar_dados.py      geração do conjunto sintético
tests/demo.spec.ts          testes de apresentação e funcionalidades
```

## Publicar na web

- Faça o build com `npm ci && npm run build` e publique o conteúdo de `dist/`. Use a predefinição **Vite** e a pasta de saída **dist** no Vercel. Hospede o arquivo `.wasm` na mesma origem com MIME `application/wasm`. [Guia de deploy estático do Vite](https://vite.dev/guide/static-deploy.html)
- No GitHub Pages, habilite o deploy via GitHub Actions e use o fluxo do guia do Vite com `dist/` como artefato. O projeto usa `base: './'` para poder ser servido na raiz ou em um subdiretório. [Configuração de GitHub Pages](https://vite.dev/guide/static-deploy.html#github-pages)
- Valide o primeiro uso do Query Lab na hospedagem escolhida. O bundle Wasm MVP tem cerca de 41 MB sem compressão HTTP e é solicitado sob demanda. Para Netlify, prefira build integrado ao repositório. O upload manual pode falhar com arquivos grandes. [Limites de deploy do Netlify](https://docs.netlify.com/resources/troubleshooting/error-reference/)

## Integração futura com fontes públicas

| Fonte candidata | Uso |
| --- | --- |
| [Consulta Pública do Sicar](https://consulta.car.gov.br/) | Perímetros e atributos públicos de imóveis. |
| [Ibama · Áreas embargadas](https://www.gov.br/ibama/pt-br/servicos/consultas/autuacoes-e-embargos/areas-embargadas) | Polígonos e informações de embargos. |
| [INPE · TerraBrasilis](https://terrabrasilis.dpi.inpe.br/) | Camadas de monitoramento de supressão de vegetação, com produto e edição registrados. |
| [Funai · Dados geoespaciais](https://www.gov.br/funai/pt-br/atuacao/terras-indigenas/geoprocessamento-e-mapas) | Camadas territoriais com data de referência. |
| [ICMBio · Dados geoespaciais](https://www.gov.br/icmbio/pt-br/dados-icmbio/dados_geoespaciais) | Limites de unidades de conservação e camadas temáticas públicas. |

1. Confirme as condições de reutilização, a cobertura, os campos públicos e os meios de acesso de cada conjunto. Preserve fonte, data de referência, data de obtenção, versão, formato, CRS e checksum no manifesto de origem.
2. Implemente adaptadores de leitura por fonte. Arquive os insumos em `raw/` e registre a contagem, o mapeamento de campos, as invalidações e os registros fora de cobertura.
3. Normalize códigos municipais, geometrias e CRS. Calcule áreas em uma projeção adequada e preserve as geometrias recebidas para auditoria. Publique apenas os campos autorizados.
4. Grave em partições versionadas, valide o esquema e os metadados e publique o manifesto após verificar a integridade das partições. [Especificação GeoParquet 1.1](https://geoparquet.org/releases/v1.1.0/)
5. Para uma API futura, fixe a versão de cada operação. Exponha geometrias de evidência, regra, fonte, cobertura e data de referência. Teste em amostras verificadas e documente a interpretação de cada resultado.
6. Instrumente GET/Range HTTP em distribuição real e registre, separadamente, leituras do motor, bytes de rede, tamanho da resposta e tempos com cache quente e frio.

## Testes

```sh
npx playwright install chromium
npm run test:e2e
```

Use `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` para validar com o Chrome instalado. Os testes abrem o build de produção com viewport 1920 × 1080 e verificam erros do console.

# CAR Lake Aberto · InovaCAR, Desafio 3

[Executar o protótipo web e consultar o roteiro de demonstração](PROTOTIPO.md)

> **O Sicar publica uma vez, e milhões consultam sem tocar nele.**

Proposta da equipe para o **Desafio 3 do InovaCAR (Ciclo 1)**: ampliar o acesso aos dados do Cadastro Ambiental Rural (CAR) de forma interoperável, rápida, transparente e segura, sem sobrecarregar o Sicar.

## O problema

O Sicar foi feito para **cadastrar**, mas hoje também funciona como servidor de arquivos. Quem precisa de uma região, ou de um único imóvel, acaba baixando a base inteira:

- centenas de milhares de requisições por mês, base de vários terabytes e picos de bancos consultando ao mesmo tempo na liberação de crédito rural;
- download manual, município por município, com captcha em cada um, e formatos/colunas que mudam e quebram rotinas;
- robôs já quebram o captcha e baixam o país inteiro: o captcha não reduz a carga, só a empurra para scripts;
- apenas 11% dos cadastros tiveram a análise concluída.

O desafio espera três resultados: **acesso mais simples**, **menos carga no Sicar** e **crédito sustentável analisado mais rápido**.

## A proposta

Uma camada aberta de dados que se acopla ao Sicar, sem substituí-lo:

```
┌─────────────────────────────┐
│ 1. Sicar                    │  continua cadastrando; só emite as mudanças (deltas)
└──────────────┬──────────────┘
               ▼
┌─────────────────────────────┐
│ 2. Cópia versionada (lake)  │  cruzamentos já calculados (APP, RL, sobreposições)
└──────────────┬──────────────┘
               ▼
┌─────────────────────────────┐
│ 3. Arquivos estáticos + CDN │  absorve quase todo o acesso; leitura só dos bytes
│                             │  da região pedida, sem passar por API
└──────────────┬──────────────┘
               ▼
┌─────────────────────────────┐
│ 4. APIs finas               │  Atestado de Conformidade e demais consultas pontuais
└─────────────────────────────┘
```

Dado pessoal (nome, CPF) fica **fora** da camada pública, num nível restrito com login gov.br e registro de acesso (LGPD).

### Três soluções do núcleo

| | Solução | O que entrega |
| --- | --- | --- |
| **S1** | Distribuição em CDN | Tira a leitura pública do Sicar: arquivos estáticos, consultáveis por região. |
| **S2** | **Atestado de Conformidade em lote** (carro-chefe) | As regras do Manual de Crédito Rural, por API e **antes** do registro: o banco envia mil códigos do CAR e recebe, em segundos, o resultado assinado de cada imóvel, com polígono, área e data da base de cada alerta. |
| **S3** | Filtros e explorador no navegador | Filtrar antes de baixar e explorar os dados sem instalar nada. |

### O que já existe e como nos encaixamos

- **Portal novo do MGI**: filtra só até o município. Pode ler direto da nossa camada.
- **"Tô em dia?"**: confere conformidade para crédito, mas só para o produtor logado.
- **Banco Central**: bloqueia no registro da operação (R$ 6,2 bi barrados em seis meses), depois que o banco já fez a análise.
- **CAR em GeoParquet**: cópia existente só do perímetro, atualizada à mão. Usamos no benchmark e entregamos o resto: APP, RL, cruzamentos, deltas e origem oficial.

## Como vamos provar

Duas métricas:

1. **bytes baixados por pergunta respondida**;
2. **consultas que deixam de tocar o Sicar**.

Três consultas típicas (fiscal, banco e pesquisador) medidas em três fluxos: shapefile antigo, portal novo do MGI e a nossa camada, em escala nacional (8,4 milhões de imóveis). O script do benchmark será público.

> As metas ainda são da equipe: **nada foi medido até agora**.

## Próximos passos

- [ ] Protótipo do núcleo, com o Atestado em lote à frente, usando dados públicos reais de um estado
- [ ] Benchmark em escala nacional
- [ ] Inscrição na Plataforma Desafios até **22/01**, com vídeo do protótipo e vídeo do pitch
- [ ] Na aceleração: dicionário de dados e painel do ciclo de vida

## Conteúdo do repositório

| Arquivo | Descrição |
| --- | --- |
| [`Roteiro do pitch - Desafio 3.md`](Roteiro%20do%20pitch%20-%20Desafio%203.md) | Roteiro do pitch de 5 minutos (11 slides, 3 apresentadores) e respostas para perguntas prováveis |
| [`Briefing dos Desafios - InovaCAR - Ciclo 1.pdf`](Briefing%20dos%20Desafios%20-%20InovaCAR%20-%20Ciclo%201.pdf) | Briefing oficial dos desafios do ciclo |
| [`InovaCAR - Ciclo 1 - Cronograma da Fase 1.pdf`](InovaCAR%20-%20Ciclo%201%20-%20Cronograma%20da%20Fase%201.pdf) | Cronograma oficial da Fase 1 |
| [`InovaCAR_Edital.pdf`](InovaCAR_Edital.pdf) | Edital do InovaCAR |
| [`InovaCAR_Manual do Participante.pdf`](InovaCAR_Manual%20do%20Participante.pdf) | Manual do participante |

O código do protótipo e do benchmark entrará neste repositório nas próximas etapas.

## Equipe

- [Antonio Felipe](https://github.com/Felipe-Silva7)
- [Carlos Eduardo](https://github.com/cadu-farias)
- [Luan Paixão](https://github.com/Luanhotlinebr)

# Fernando Carvalho

Fernando representa pesquisadores, fiscais e técnicos de monitoramento ambiental que consultam o Cadastro Ambiental Rural (CAR). A referência é a seção "Quem Sente esse Problema" do Desafio 3 do InovaCAR, nas páginas 11 e 12 do PDF. [Briefing oficial](https://repositorio.enap.gov.br/server/api/core/bitstreams/61b61be7-bdfd-4ab6-b982-3c6661319b30/content#page=11)

Para orientar o piloto, vamos imaginar Fernando como um técnico de monitoramento ambiental de 38 anos. A idade e a ocupação específica são hipóteses da equipe. Esta ficha é uma proto-persona e será revisada após conversas com pessoas que usam o CAR no trabalho.

## Como trabalha

Fernando consulta dados para apoiar fiscalizações, acompanhar mudanças ambientais e embasar estudos. Usa sistemas institucionais, ferramentas técnicas e publicações para conferir as informações. Precisa obter os dados a tempo da análise e entender o que cada campo significa.

Uma consulta a um imóvel ou município pode exigir o download de uma base inteira. A instabilidade do sistema atrasa a coleta. Quando a origem, a data ou os campos estão mal documentados, Fernando precisa investigar a base antes de usar o resultado.

## O que o piloto precisa permitir

Como Fernando, quero localizar um imóvel ou recortar uma região, filtrar antes de baixar e conferir a origem dos dados para usar o resultado em uma análise que outra pessoa consiga reproduzir.

- Selecionar um município e aplicar um filtro antes da exportação. O arquivo deve conter os mesmos registros vistos na consulta.
- Localizar um imóvel pelo código do CAR e consultar os atributos disponíveis.
- Encontrar a fonte, a versão e a data de referência do conjunto, além da descrição dos campos consultados.
- Ver quando a cobertura ambiental está indisponível e distinguir esse caso de uma consulta com cobertura sem sobreposição.

A consulta municipal da [issue #5](https://github.com/Felipe-Silva7/inovacar-car-lake-aberto/issues/5) é o primeiro cenário para testar esse fluxo. A [issue #7](https://github.com/Felipe-Silva7/inovacar-car-lake-aberto/issues/7) cobre o dicionário e a procedência dos dados.

## O que confirmar com usuários

Peça que uma pessoa que trabalha com o CAR mostre uma consulta recente. Registre quais filtros usou, como conferiu a origem dos dados e em que formato precisou exportar. Repita a tarefa no piloto e ajuste a ficha e as prioridades com base no que observar.

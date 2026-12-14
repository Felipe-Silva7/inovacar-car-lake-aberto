# Roteiro do pitch: CAR Lake Aberto (InovaCAR, Desafio 3)

Duração total: 5 minutos · 11 slides · 3 apresentadores

| Quem | Slides | Tempo |
| --- | --- | --- |
| Antônio Felipe | 1 a 4: abertura, problema, escala e como é na prática | 0:00–1:40 |
| Carlos Eduardo | 5 a 7: o que já existe, a ideia central e as três soluções | 1:40–3:20 |
| Luan Paixão | 8 a 11: como vamos provar, organização da equipe, próximos passos e fechamento | 3:20–5:00 |

O texto completo também está nas notas do apresentador de cada slide.

---

## Antônio Felipe (0:00–1:40)

**Slide 1 · Capa (0:00–0:15)**
> Bom dia, professor e turma. Eu sou o Antônio Felipe e, com o Carlos Eduardo e o Luan Paixão, vou apresentar o CAR Lake Aberto: a nossa solução para o Desafio 3 do InovaCAR, que é ampliar o acesso aos dados do Cadastro Ambiental Rural, o CAR.

**Slide 2 · O problema (0:15–0:50)**
> O CAR é o registro ambiental dos imóveis rurais do país, e o sistema que guarda esse cadastro é o Sicar. Só que o Sicar foi feito para cadastrar e hoje também virou servidor de arquivos: quem precisa de uma região, ou de um único imóvel, acaba baixando a base inteira. Isso sobrecarrega os servidores, e quem não é técnico não tem uma interface simples. Por isso o desafio pergunta: como entregar esses dados de forma interoperável, rápida, transparente e segura, sem comprometer o Sicar? E espera três resultados: acesso mais simples, menos carga no Sicar e crédito sustentável analisado mais rápido.

**Slide 3 · A escala (0:50–1:15)**
> E a escala é grande: centenas de milhares de requisições por mês, uma base de vários terabytes e picos de bancos consultando ao mesmo tempo na hora de liberar crédito rural. E um dado mostra a urgência: só 11% dos cadastros tiveram a análise concluída.

**Slide 4 · Como é na prática (1:15–1:40)**
> Na prática, o acesso é manual e pesado. Uma equipe do BNDES teve que baixar município por município, resolvendo um captcha em cada um. O formato e as colunas mudam de tempos em tempos e quebram as rotinas de quem usa os dados. E já existem robôs que quebram o captcha e baixam o país inteiro. Ou seja, o captcha não reduz a carga: só empurra o download para scripts. Agora o Carlos Eduardo mostra o que a gente propõe.

---

## Carlos Eduardo (1:40–3:20)

**Slide 5 · Cada peça já existe (1:40–2:10)**
> Antes de propor, a gente conferiu o que já existe, e descobriu que cada peça já está em algum lugar. O portal novo do MGI filtra só até o município. O “Tô em dia?” confere a conformidade para o crédito, mas só para o produtor logado. O Banco Central bloqueia no registro da operação: foram R$ 6,2 bilhões barrados em seis meses, depois que o banco já tinha feito a análise. E já existe uma cópia do CAR em GeoParquet, mas só com o perímetro. O que ninguém fez foi juntar isso numa camada aberta. É esse o nosso papel: servir dados e verificações a tudo isso, sem tocar no Sicar.

**Slide 6 · A solução e a arquitetura (2:10–2:45)** (aponte o diagrama de cima para baixo e pare na camada 3, em verde)
> A nossa ideia cabe numa frase: o Sicar publica uma vez, e milhões consultam sem tocar nele. Na arquitetura, o Sicar só emite as mudanças. Elas vão para uma cópia versionada, onde os cruzamentos já ficam calculados. E a camada 3, de arquivos estáticos numa CDN, é o coração: ela absorve quase todo o acesso, e bancos, pesquisadores ou o próprio portal do MGI leem direto, só os bytes da região que pediram, sem passar por API. As APIs finas, como o Atestado, cuidam do resto. Isso responde a pergunta do desafio: interoperável, rápido, transparente e seguro, porque dado pessoal fica fora da camada pública.

**Slide 7 · Três soluções, com o Atestado à frente (2:45–3:20)**
> Em cima dessa base, três soluções formam o núcleo. O carro-chefe é a S2, o Atestado de Conformidade em lote: as mesmas regras do Manual de Crédito Rural, por API e antes do registro. O banco manda mil códigos do CAR e recebe, em segundos, o resultado de cada imóvel, assinado, e cada alerta mostra o polígono, a área e a data da base, para dar para conferir ou contestar. A S1 tira a leitura pública do Sicar com a distribuição na CDN, e a S3 traz filtros antes do download e um explorador que roda no navegador. Cada uma tem uma meta de medição, e o Luan explica como vamos provar.

---

## Luan Paixão (3:20–5:00)

**Slide 8 · Como vamos provar (3:20–3:50)**
> Proposta sem número não convence. Por isso vamos acompanhar duas métricas: quantos bytes são baixados por pergunta respondida e quantas consultas deixam de tocar o Sicar. Vamos pegar três consultas típicas, de um fiscal, de um banco e de um pesquisador, e medir em três fluxos: o shapefile antigo, o portal novo do MGI e a nossa camada, em escala nacional, com 8,4 milhões de imóveis. Comparar com o portal novo, e não só com o pior caso, é o que torna a prova forte. E o script vai ficar público. Vale dizer: as metas ainda são nossas, nada foi medido até agora.

**Slide 9 · Como trabalhamos (3:50–4:20)**
> Para chegar até aqui, a gente se organizou. Criamos um servidor no Discord para conversar e reunir as informações e os documentos. No dia 6 fizemos a primeira reunião, com as anotações feitas pelo Gemini e as tarefas divididas. No dia 13 fechamos as pendências, revisamos os números nas fontes oficiais e definimos a solução, juntando o que cada um pesquisou. E o repositório no GitHub já está criado.

**Slide 10 · Próximos passos (4:20–4:45)**
> Agora vem o protótipo do núcleo, com o Atestado em lote à frente, usando dados públicos reais; depois o benchmark em escala nacional; e a inscrição na Plataforma Desafios até 22 de janeiro, com o vídeo do protótipo e o vídeo do pitch. Dicionário de dados e painel do ciclo de vida ficam para a aceleração.

**Slide 11 · Fechamento (4:45–5:00)** (Luan, ou os três juntos)
> Então fica a nossa frase: o Sicar publica uma vez, e milhões consultam sem tocar nele. Somos Antônio Felipe, Carlos Eduardo e Luan Paixão. Obrigado!

---

## Dicas para o ensaio

- O texto tem cerca de 800 palavras: dá 5 minutos num ritmo firme. Cronometrem uma passada completa.
- Se passar do tempo, cortem primeiro: a última frase do slide 2 (os três resultados, que já estão na tela), a frase da cópia em GeoParquet no slide 5, a última frase do slide 6 (o slide mostra os quatro pilares) e a frase do script público no slide 8.
- As passagens de vez já estão no texto: o Felipe chama o Carlos no fim do slide 4, e o Carlos chama o Luan no fim do slide 7.
- Perguntas prováveis e respostas curtas:
  - *Por que não usar só o portal novo do MGI?* Ele para no município e não abre consulta pontual para bancos; a gente cobre exatamente o que ele promete e ainda não entrega, e o próprio portal pode ler da nossa camada.
  - *O Atestado não repete o “Tô em dia?” ou o Banco Central?* Usa as mesmas regras, de propósito. A diferença é o que eles não dão: checagem em lote, por API, antes do registro e com a evidência de cada alerta.
  - *Já não existe o CAR em GeoParquet?* Existe uma cópia só do perímetro, atualizada à mão. A gente usa ela no benchmark e entrega o resto: APP, RL, cruzamentos, deltas e origem oficial.
  - *Isso substitui o Sicar?* Não. É um módulo que se acopla a ele: o Sicar continua cadastrando, só deixa de servir arquivos.
  - *E a LGPD?* A camada pública não tem nome nem CPF; dado pessoal fica num nível restrito, com login gov.br e registro de acesso.
  - *Cadê o protótipo?* É a próxima etapa: vai rodar com dados públicos reais de um estado, e o benchmark vai medir as metas.

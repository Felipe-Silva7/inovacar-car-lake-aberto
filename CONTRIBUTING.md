# Como contribuir com o CAR Lake Aberto

## Abra uma issue

Procure uma issue existente sobre o assunto antes de abrir outra. Use o formulário **Relato de bug** para descrever uma falha reproduzível. Use **Nova demanda** para propor uma entrega, explicar quem se beneficia e definir como verificar o resultado.

Se a issue envolver dados do CAR, informe a fonte, a data de referência ou a versão e o recorte utilizado. Em problemas de importação, indique também o formato do arquivo.

## Crie uma branch para a mudança

Parta da `main` atualizada e use um nome curto com hífens, como `fix/corrigir-validacao-geometrica`, `feat/exportar-consulta` ou `docs/padronizar-contribuicoes`. Se você contribui de um fork, envie a branch ao fork e abra o PR para a `main` do repositório oficial.

## Escreva commits semânticos

Use o mesmo formato no assunto do commit e no título do PR. Escreva a descrição em português, com um verbo no presente e uma mudança concreta. O escopo é opcional, como `fix(ingestao): preserva perímetros válidos com vértices repetidos`.

```text
tipo: descrição
tipo(escopo): descrição
```

| Tipo | Quando usar | Exemplo |
| --- | --- | --- |
| `feat` | Nova funcionalidade | `feat: exporta o resultado do Query Lab` |
| `fix` | Correção de comportamento | `fix: preserva perímetros válidos com vértices repetidos` |
| `docs` | Mudança em documentação | `docs: descreve a origem dos dados de Piripiri` |
| `style` | Formatação sem mudança de comportamento | `style: uniformiza a indentação do importador` |
| `refactor` | Reorganização sem mudança de comportamento | `refactor: separa a leitura do GeoPackage da normalização` |
| `test` | Mudança dedicada a testes | `test: cobre importação com geometria auto-intersectante` |
| `chore` | Manutenção do projeto | `chore: atualiza dependências de desenvolvimento` |

Agrupe a correção e seu teste de regressão no mesmo `fix:` quando fizerem parte da mesma entrega. Use o corpo do commit quando for preciso explicar a motivação ou uma decisão técnica. Para mudanças incompatíveis, use `!` após o tipo ou escopo e descreva o impacto no rodapé `BREAKING CHANGE:`. [Especificação Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/)

## Abra um pull request

1. Abra o PR para `main` e preencha o template. Descreva a mudança e como reproduzir ou conferir o resultado.
2. Use `Closes #123` na descrição quando o PR resolver a issue inteira. Para uma entrega parcial, referencie `#123`.
3. Registre as verificações executadas. Para mudanças no aplicativo, consulte os comandos de build e testes no [guia do protótipo](PROTOTIPO.md). Para alterações com dados reais, indique a fonte, a versão ou data de referência e o recorte.
4. Confira o título e os commits no checklist do PR e peça a revisão de outra pessoa da equipe.

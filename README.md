# Laboratório econômico (lab-city-egine)

Laboratório da economia do jogo de cidade: um motor de simulação em JavaScript puro, guiado por um catálogo JSON editável, e uma página para rodar e ajustar a simulação no navegador. A ideia é uma economia realista e equilibrada, com caos emergente e sem regras duras: famílias, empresas, bancos, prefeitura e o mundo de fora trocando bens e dinheiro todo dia.

## Arquivos

- `engine.js`: o motor. `simular(catalogo, { dias, aquecimento, auditoria })` devolve o histórico diário. Com `auditoria`, registra também os fluxos de cada bem (`H.aud`) e a razão do dinheiro (`H.razao`): por dia, os fluxos com o mundo de fora e o resíduo sem origem.
- `catalogo.json`: bens, receitas, tipos de empresa e serviço, população, políticas, eventos, secretarias, comércio exterior e regras.
- `index.html`: a página do laboratório, com o motor e o catálogo embutidos (precisa ser um arquivo só para ser publicada).
- `scripts/montar.py`: embute `engine.js` e `catalogo.json` no `index.html`. Rode depois de mudar qualquer um dos dois.
- `testes/`: a suíte (ver abaixo).

## Testes

```sh
node testes/rodar.js                          # suíte principal (alguns minutos)
node testes/estabilidade.js padrao 1800       # 12 sementes, marcos nos dias 200, 400, 700 e 1.800
node testes/estabilidade.js juros 1800        # cenário de juros altos
node testes/estabilidade.js falta 700         # cenário de falta de trabalhadores
node testes/moradia.js padrao                 # moradia e incorporação em 400 dias
node testes/auditoria-bens.js 1000            # fluxos de cada bem
node testes/conservacao.js 1800 padrao        # nenhum dinheiro aparece ou some sem origem
node testes/fomento.js                        # cidade sem política × jogador fomentando indústrias
```

Qualquer teste aceita ajustes no catálogo no formato `caminho=valor`, por exemplo `regras.limiarBemEstar=0.7`. Com `DETALHE=1`, `estabilidade.js` mostra cada semente.

## Como trabalhamos

Cada mudança de modelo é discutida antes de ser implementada. Depois de implementar, a suíte roda em 12 sementes e nos três cenários, e os desvios de calibragem são relatados. O que falta fazer está nas [issues](https://github.com/soumfilipe/lab-city-egine/issues).

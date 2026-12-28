# 🔥 Arkhron — Survival & Rest — Foundry VTT

[Português (Brasil)](README.md) · [English](README-EN.md) · [Español](README-ES.md) · [Русский](README-RU.md) · [Deutsch](README-DE.md) · [Français](README-FR.md) · [Italiano](README-IT.md)

Acompanhe provisões, condições do acampamento, estresse e embriaguez durante os descansos de D&D5e.

## ✨ Por que usar?

Faça o consumo de recursos entrar no fluxo do descanso e use as regras de sobrevivência que combinam com sua mesa.

## 🎯 Principais recursos

- 🏕️ **Painel de descanso** — Selecione provisões antes de concluir o descanso nativo.
- 🍞 **Catálogo de provisões** — Consulte 29 itens de comida e bebida e um cantil reutilizável, com compêndios por idioma.
- 📊 **Estresse e embriaguez** — Acompanhe as barras na ficha, com efeitos configuráveis por estágio.
- 🌧️ **Condições do acampamento** — O mestre pode escolher ambiente seguro, exposto ou hostil.
- 👥 **Descanso do grupo** — O mestre conduz o descanso longo de todos com um estoque de provisões coletivo, como no descanso longo de Baldur's Gate 3.
- 🔥 **Tela do acampamento** — Cada jogador arrasta seu personagem até uma atividade, com aliados, ataques e realocação.
- 🏕️ **Fase de acampamento** — Clima, abrigo, cozinha, vigília e pedidos, em um painel de descanso em passos.
- ⚙️ **Regras opcionais** — Ative alimentação, bebida, estresse e embriaguez conforme a sua mesa.

## ⚙️ Compatibilidade

| Requisito | Versão |
| --- | --- |
| Foundry VTT | 13 até V14 (faixa declarada no manifesto) |
| Arkhron — Survival & Rest | 0.13.0 |
| D&D5e | 5.0.4 ou superior |
| [Arkhron Hub](https://github.com/DMArkhron/Arkhron-Hub) | Opcional, 0.7.0 ou superior |

## 📦 Instalação

1. Na tela inicial do Foundry, abra **Módulos Adicionais → Instalar Módulo**.
2. Cole o endereço abaixo no campo **Manifest URL**.
3. Clique em **Instalar** e aguarde o download.
4. Abra o mundo e ative o **Arkhron — Survival & Rest** em **Gerenciar Módulos**.

```text
https://raw.githubusercontent.com/DMArkhron/Arkhron-DnD5e-Survival-Rest/main/module.json
```

### Instalação manual

1. Baixe o [ZIP da v0.13.0](https://github.com/DMArkhron/Arkhron-DnD5e-Survival-Rest/releases/download/v0.13.0/arkhron-survival-v0.13.0.zip).
2. Com o Foundry fechado, extraia o conteúdo para `Data/modules/arkhron-survival`.
3. Confira se o manifesto está em `Data/modules/arkhron-survival/module.json`.
4. Abra o Foundry e ative o módulo no mundo.

## 🎮 Primeiros passos

- Na aba **Compêndios**, abra **Arkhron - Survival & Rest** e escolha o idioma para acessar as provisões e o guia de regras.
- Como mestre, abra **Configurar sobrevivência** nas configurações do módulo.
- Abra **Importar catálogo**, selecione o idioma e escolha onde adicionar as provisões. Coloque os itens desejados nas fichas.
- Abra o descanso pelo Hub ou pela ficha, selecione as provisões e conclua pelo diálogo nativo.

Por padrão, o descanso curto reduz a embriaguez em 3 e o longo em 9 antes de contabilizar a bebida escolhida. O descanso curto não debita provisões por padrão. Consulte os guias nos compêndios e as [Basic Rules 2024](https://www.dndbeyond.com/sources/dnd/br-2024/equipment) para os preços de referência. Testes: `node --test tests/*.test.mjs`.

## Gritty Realism

Em **Configurar sobrevivência → Geral**, ative **Gritty Realism** para usar 1 dia no descanso curto e 7 dias no longo. O mestre pode avançar o relógio pela opção nativa de descanso. O módulo resolve o consumo e a recuperação uma vez por descanso.

## Integração com Harvesting & Herbs

Itens de outros módulos podem fornecer dados em `flags["arkhron-survival"].provision`.
`kind` aceita `food`, `water` e `alcohol`. `expiresAt` é opcional e usa segundos do tempo do mundo. Um item vencido fica fora das opções de descanso e continua no inventário.

A API em `game.modules.get("arkhron-survival").api` disponibiliza `getStress(actor)` e `relieveStress(actor, amount = 1)`. A redução usa o personagem controlado pelo usuário, requer a regra de estresse ativa e retorna `{ before, after }` ou `null`.

Após concluir um descanso pelo painel com consumo de itens, o cliente que iniciou o descanso emite `arkhron-survival.provisionsConsumed` com o ator e `{ food, water, type }`. Cada provisão inclui os campos extras da flag. `food` ou `water` é `null` quando nenhum item daquele tipo foi consumido.

## 👥 Descanso do grupo (regra opcional)

Ativado por padrão em **Configurar sobrevivência → Geral**. No **descanso longo**, somente o mestre abre o painel; os jogadores recebem um aviso se tentarem abri-lo. Todos os personagens de jogador entram na lista de participantes (o mestre pode desmarcar quem ficou de fora) e as provisões de todos formam **um único estoque**. Comida e bebida têm cada uma um **medidor de porções** (por exemplo, 3 / 4), como no descanso longo de Baldur's Gate 3. O mestre enche o medidor combinando **quantos tipos quiser**, com os botões − e +, ou usa **Seleção automática**, que gasta primeiro o que é mais simples. Cada participante consome **uma porção**: primeiro de um tipo escolhido que ele carrega, depois de quem tem sobra. As exceções (não precisa comer ou beber) continuam individuais, na etapa Provisões. Ao confirmar, cada personagem faz o descanso longo nativo (sem a janela individual), com estresse, acampamento, embriaguez e exaustão calculados por pessoa. O descanso pode ser feito com o medidor incompleto: o painel mostra quem ficou sem porção, e essa pessoa passa fome ou sede. O descanso curto continua individual. Desative a regra para voltar ao painel individual por personagem.

O cliente do mestre emite `arkhron-survival.groupRestCompleted` com a lista de atores e `{ food, water, type }`, em que `food` e `water` são listas de `{ name, quantity }`; `arkhron-survival.provisionsConsumed` agora traz `group: true` nesses descansos.

## 🔥 Tela do acampamento

No descanso longo do grupo, com o **Acampamento** ativado, uma cena abre para todos os conectados. Cada jogador arrasta o próprio personagem até uma atividade (ou clica nele e depois no lugar) e rola o teste na tela. Depois do teste, só o mestre move o personagem.

| Atividade | Teste | Efeito |
|---|---|---|
| Montando a barraca | Sobrevivência CD 10 / 12 / 15 | Abrigo improvisado, ou completo com tenda e lenha |
| Cozinhando | Utensílios de cozinheiro, ou Sobrevivência | 10 a 14: −1 de estresse; 15 ou mais: −2. Exige fogo |
| Caçando / Coletando | Sobrevivência CD 10 / 12 / 15 | 1 porção de comida, e mais 1 a cada 5 acima da CD |
| Histórias na fogueira | Atuação CD 12 | −1 de estresse para quem está na fogueira, se alguém passar |
| Craftando | Nenhum | Abre o Crafting & Forging, se estiver ativo |
| Guardas | Nenhum | Cada guarda cobre um turno de vigia |
| Descanso / Dormindo | Nenhum | −1 de estresse para quem dorme |
| Escondendo o acampamento | Furtividade CD 10 / 12 / 15 | −1 de estresse para todos em ambiente exposto ou hostil |

As CDs com três valores seguem o ambiente: seguro, exposto e hostil. Os tetos de redução e aumento de estresse continuam valendo.

O mestre define quantas atividades cada personagem faz (1 a 3), traz aliados (pela lista ou arrastando um ator do mundo para a tela), ataca o acampamento, realoca e segue para as provisões. No ataque, a tela reabre para todos, as atividades param e os guardas podem rolar Percepção. É preciso haver um mestre conectado.

## 🏕️ Acampamento (regra opcional)

Em **Configurar sobrevivência → Acampamento**, ative a fase de acampamento. Ela aparece como um passo do painel de descanso longo e só vale quando o estresse está ativo. O mestre registra clima (ameno 0, desconfortável +1, severo +2), abrigo (improvisado reduz o clima em 1; completo, com tenda e lenha, reduz em 2 e dá conforto −1, exceto a quem vigia), cozinha (com fogo, teste de 10–14 dá −1 e 15 ou mais dá −2 a quem comeu), vigília (quatro turnos; sem vigia +1, ou +2 em ambiente hostil) e pedidos de companheiros (atendido −1, recusado +1, até dois). Cada regra pode ser desligada e as somas têm teto de −3 e +3 por descanso, ajustável. O módulo registra os resultados informados pela mesa e não rola dados. Jogadores veem o resumo; só o mestre edita.

O cliente que iniciou o descanso emite `arkhron-survival.campResolved` com o ator e `{ camp, lines, delta, type }`. A API também oferece `getCamp()`.

## 🔄 Atualizações

Use **Atualizar** em **Módulos Adicionais** na tela inicial do Foundry. Confira a compatibilidade do manifesto e consulte as [releases](https://github.com/DMArkhron/Arkhron-DnD5e-Survival-Rest/releases) quando houver notas da versão.

## 🐛 Problemas e sugestões

Abra uma [**Issue**](https://github.com/DMArkhron/Arkhron-DnD5e-Survival-Rest/issues) e inclua, quando possível:

- As versões do Foundry, do sistema de jogo e do módulo.
- Os passos para reproduzir o problema.
- Uma captura de tela ou mensagem relevante.
- Os outros módulos ativos no mundo.

## 👤 Créditos

**Desenvolvido por DM Arkhron** como módulo independente para o Foundry VTT.

## Licença

[Licença Arkhron de uso e distribuição gratuita v1.0](LICENSE)

Uso em mesas pagas e comissionadas é permitido. A venda de cópias e a cobrança pelo acesso ao módulo ou sistema exigem autorização. Os termos se aplicam aos materiais autorais de DM Arkhron. As licenças de terceiros e os termos das versões já distribuídas continuam aplicáveis.

[Português (Brasil)](LICENSE) · [English](LICENSES/Arkhron.en.md) · [Español](LICENSES/Arkhron.es.md) · [Русский](LICENSES/Arkhron.ru.md) · [Deutsch](LICENSES/Arkhron.de.md) · [Français](LICENSES/Arkhron.fr.md) · [Italiano](LICENSES/Arkhron.it.md)

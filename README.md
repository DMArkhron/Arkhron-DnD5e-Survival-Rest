# 🔥 Arkhron — Survival & Rest — Foundry VTT

Acompanhe provisões, condições do acampamento, estresse e embriaguez durante os descansos de D&D5e.

## ✨ Por que usar?

Faça o consumo de recursos entrar no fluxo do descanso e use as regras de sobrevivência que combinam com sua mesa.

## 🎯 Principais recursos

- 🏕️ **Painel de descanso** — Selecione provisões antes de concluir o descanso nativo.
- 🍞 **Catálogo de provisões** — Consulte 29 itens de comida e bebida e um cantil reutilizável, com compêndios por idioma.
- 📊 **Estresse e embriaguez** — Acompanhe as barras na ficha, com efeitos configuráveis por estágio.
- 🌧️ **Condições do acampamento** — O mestre pode escolher ambiente seguro, exposto ou hostil.
- ⚙️ **Regras opcionais** — Ative alimentação, bebida, estresse e embriaguez conforme a sua mesa.

## ⚙️ Compatibilidade

| Requisito | Versão |
| --- | --- |
| Foundry VTT | V13 a partir da build 347 e V14, com validação em cliente pendente |
| Arkhron — Survival & Rest | 0.9.0 |
| D&D5e | 5.3.0 ou superior |
| [Arkhron Hub](https://github.com/DMArkhron/Arkhron-Hub) | Opcional, 0.7.0 ou superior |

## 📦 Instalação

1. Na tela inicial do Foundry, abra **Módulos Adicionais → Instalar Módulo**.
2. Cole o endereço abaixo no campo **Manifest URL**.
3. Clique em **Instalar** e aguarde o download.
4. Abra o mundo e ative o **Arkhron — Survival & Rest** em **Gerenciar Módulos**.

```text
https://raw.githubusercontent.com/DMArkhron/Arkhron-Survival-Rest/main/module.json
```

### Instalação manual

1. Baixe o [ZIP da versão 0.9.0](https://github.com/DMArkhron/Arkhron-Survival-Rest/releases/download/v0.9.0/arkhron-survival-v0.9.0.zip).
2. Com o Foundry fechado, extraia o conteúdo para `Data/modules/arkhron-survival`.
3. Confira se o manifesto está em `Data/modules/arkhron-survival/module.json`.
4. Abra o Foundry e ative o módulo no mundo.

## 🎮 Primeiros passos

- Como mestre, abra **Configurar sobrevivência** nas configurações do módulo.
- Abra **Importar catálogo**, selecione o idioma e escolha onde adicionar as provisões. Coloque os itens desejados nas fichas.
- Abra o descanso pelo Hub ou pela ficha, selecione as provisões e conclua pelo diálogo nativo.

Por padrão, o descanso curto reduz a embriaguez em 3 e o longo em 9 antes de contabilizar a bebida escolhida. O descanso curto não debita provisões por padrão. Consulte os guias nos compêndios e as [Basic Rules 2024](https://www.dndbeyond.com/sources/dnd/br-2024/equipment) para os preços de referência. Testes: `node --test tests/*.test.mjs`.

## 🔄 Atualizações

Use **Atualizar** em **Módulos Adicionais** na tela inicial do Foundry. Confira a compatibilidade do manifesto e consulte as [releases](https://github.com/DMArkhron/Arkhron-Survival-Rest/releases) quando houver notas da versão.

## 🐛 Problemas e sugestões

Abra uma [**Issue**](https://github.com/DMArkhron/Arkhron-Survival-Rest/issues) e inclua, quando possível:

- As versões do Foundry, do sistema de jogo e do módulo.
- Os passos para reproduzir o problema.
- Uma captura de tela ou mensagem relevante.
- Os outros módulos ativos no mundo.

## 👤 Créditos

**Desenvolvido por DM Arkhron** como módulo independente para o Foundry VTT.

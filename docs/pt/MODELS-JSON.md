# Manual de configuração do `models.json`

Aplica-se a: Yaori (nome provisório), AkaneChat (nome anterior) v0.9.101.2

## 0. Antes de começar: use as telas

> **As configurações básicas podem ser feitas nas telas do produto (1.1). Recomendamos configurar por lá.**
>
> **Uma configuração errada em `models.json` pode impedir o produto de iniciar, com um erro (por exemplo, aquele personagem não inicia).**

Este documento descreve o que pode ser definido em `config\models.json`, quais valores o Yaori aceita, quais parâmetros são realmente enviados para cada provedor e modelo, e como o fallback e as chaves de API são resolvidos.

> Importante: um valor que o `models.json` aceita não é necessariamente um valor que a API aceita. As configurações comuns são um superconjunto de vários provedores, por isso verifique sempre os limites de cada provedor e modelo.

## 1. Onde fica o arquivo e quando as mudanças passam a valer

**Cada personagem** tem o seu (não é uma configuração do Akane Chat).

| Arquivo | Papel |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | o que aquele personagem realmente usa |
| `independent-character-source\config\models.json` (IC-Source) | o modelo para personagens novos; o "Modelo de IA padrão" do Akane Chat também é escolhido a partir dele |

- O personagem o lê ao iniciar. Depois de editar, **reinicie aquele personagem** (`stop-all.cmd` → `start-all.cmd` também funciona).
- Para mudar todos os personagens da mesma forma, edite o IC-Source e todos os personagens.
- O arquivo é verificado de forma rigorosa. Um campo desconhecido ou um valor fora do intervalo impede aquele personagem de iniciar (o erro aparece em `console.txt` e em "Erros recentes").
- A ferramenta de atualização (deploy) mescla o `models.json` da versão mantendo os valores instalados e os modelos que você adicionou.
  - A lista `models`: para um modelo que a versão também traz, os seus valores e as chaves que você adicionou a esse modelo (por exemplo `temperature`) são mantidos como estão, e só as chaves novas na versão são adicionadas; nada é removido nem substituído. Os modelos que você adicionou são mantidos. Os modelos novos na versão são adicionados (novos modelos de IA aparecem com frequência, por isso cada versão traz um `models.json` com os novos modelos).
  - Tudo exceto a lista `models` (`disabledProviders`, os Embeddings etc.): as chaves que a versão não tem mais são removidas, e as chaves novas são adicionadas. Não há reparo depois da mesclagem nem reescrita de valores fornecidos que mudaram. Se restarem provedores, campos ou modelos que a versão não suporta mais, a atualização para antes de substituir os programas e mostra o motivo (nada é alterado); corrija o `models.json` e atualize de novo.

### 1.1 Editar em uma tela

Editar à mão pode impedir um personagem de iniciar, por isso as configurações do Akane Chat podem editá-lo.

- **[Configurações avançadas]** ao lado de "Modelo de IA padrão": edita a entrada do modelo de IA padrão no IC-Source (o modelo para personagens novos). "Configurações de todos os personagens" também passa essas configurações a todos os personagens, usadas **a partir do próximo início** de cada um.
- Editáveis: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Só são oferecidos os valores que o modelo permite (as regras de 5. a 8.) e que são realmente enviados.** Só se salva quando o arquivo inteiro passa pela mesma verificação do início de um personagem (caso contrário, o motivo é mostrado e o arquivo não é alterado).
- **[Configurações avançadas]** em "Editar" do personagem no Akane Chat: edita a entrada do modelo selecionado no `models.json` do próprio personagem. O próprio personagem a salva, e ela é usada **a partir do próximo início** (enquanto está em execução, ele não grava o `models.json`; as configurações aguardam em `character-pending-model-entry.json` na pasta dele — vários modelos podem aguardar, verificados e aplicados juntos no próximo início).
- **[Configurações avançadas] do modelo Aux**: o botão à direita do modelo Aux na caixa de diálogo também edita a entrada desse modelo Aux. Modelos que não podem ser o modelo de IA de um personagem (`selectable: false`) podem ser escolhidos como modelo Aux. "Configurações de todos os personagens" do modelo de IA padrão distribui junto as configurações do modelo Aux.
- **[Configurações avançadas]** no editor do Heaven's Door: o mesmo que "Editar" do personagem no Akane Chat (para um personagem transformado em livro, o salvamento vai para o pedido aplicado no próximo início dele; o Heaven's Door não grava o `models.json`).
- **[Configurações avançadas]** em Adicionar personagem: começa das configurações do modelo (IC-Source); as configurações salvas são guardadas pela tela e vão junto com a criação (colocadas como pedido do novo personagem, aplicado no primeiro início dele). O `models.json` do modelo não muda.

## 2. Estrutura geral

```json
{
  "version": 1,
  "disabledProviders": [],
  "embeddingModels": [
    { "id": "openai-3-small", "label": "OpenAI text-embedding-3-small", "provider": "openai", "model": "text-embedding-3-small", "size": 1536 }
  ],
  "models": [
    {
      "id": "fugu",
      "label": "Sakana Fugu",
      "provider": "sakana",
      "apiModel": "fugu",
      "auxModel": "fugu",
      "apiKeyEnv": "SAKANA_API_KEY",
      "fallback": ["gpt-5.6-sol", "claude-opus-4-8"],
      "selectable": true,
      "maxTokens": 8192,
      "contextWindowTokens": 1000000,
      "idleTimeoutSeconds": 300,
      "reasoning": { "effort": "high" }
    }
  ]
}
```

| Campo | Tipo | Significado |
|---|---|---|
| `version` | number | só `1` |
| `disabledProviders` | string[] | provedores desativados por inteiro (opcional) |
| `embeddingModels` | object[] | a lista de modelos de Embedding (obrigatório; → 9.) |
| `imageModels` | object[] | a lista de modelos de geração de imagens (opcional; → 18.) |
| `models` | object[] | os modelos usados para conversar |

## 3. `disabledProviders`

São aceitos estes onze valores (`local` é o LLM local, `router` o roteador compatível com OpenAI).

```text
anthropic
google
sakana
openai
meta
xai
mistral
deepseek
moonshot
local
router
```

Exemplo:

```json
"disabledProviders": ["sakana", "xai"]
```

Os modelos de um provedor desativado:

- não são oferecidos como modelo de IA de um personagem nem como "Modelo de IA padrão" do Akane Chat;
- ficam fora do fallback da conversa e da cognição interna (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...);
- são pulados antes de qualquer requisição, então não há espera.

As definições dos modelos em si permanecem.

## 4. Campos do modelo

Só estes 25 campos são aceitos. Qualquer outro campo (inclusive `thinkingLevel`) é um erro.

| Campo | Obrigatório | Tipo / intervalo | Padrão |
|---|---|---|---|
| `id` | sim | 1–80 letras, dígitos, `.` `_` `-`; único | — |
| `label` | sim | 1–120 caracteres | — |
| `provider` | sim | um dos oito de 3. | — |
| `apiModel` | sim | 1–160 caracteres | — |
| `auxModel` | sim | o `id` de um modelo do mesmo provedor | — |
| `deliberationModel` | não | o `id` de um modelo do mesmo provedor (o modelo que escreve a resposta depois do conselho interior; um só nível; → 4.5; os modelos de IA incluídos da OpenAI, Anthropic, Meta, xAI e DeepSeek indicam o modelo de topo do seu fabricante) | o próprio modelo de IA |
| `apiKeyEnv` | sim, exceto Sakana e local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (também é chamado sem ela) |
| `fallback` | sim | array de `id`s de modelos (pode ser vazio) | — |
| `selectable` | não | true / false | true |
| `defaultCharacterModel` | não | true / false | nenhum |
| `maxTokens` | não | inteiro 512–131072 | 8192 |
| `contextWindowTokens` | não | inteiro 2048–2000000 | 65536 para o orçamento |
| `vision` | não | só `true`. O modelo vê imagens: os PNGs mais recentes do USER são passados a ele (para um modelo de qualquer provedor; você verifica se o modelo lida com imagens e o escreve; ligado nos modelos incluídos que leem imagens (todos os modelos Sakana e Muse Spark 1.2 e 1.3 inclusive), alternado por "Ver imagens" nas [Configurações avançadas]) | nenhum (não vê) |
| `visionLimits` | não | a maior imagem passada ("visionLimits" abaixo); não usado enquanto `vision` estiver desligado | nenhum (a imagem vai como está; o decodificador também não tem limite) |
| `idleTimeoutSeconds` | não | inteiro de 1 ou mais, sem limite superior | 900 |
| `temperature` | não | número 0–2 | nenhum |
| `reasoning` | não | `{ "enabled": bool, "effort": … }` | nenhum |
| `verbosity` | não | low / medium / high (só GPT 6 Sol) | nenhum |
| `embedding` | não | array de `id`s de `embeddingModels` (→ 9.; os modelos OpenAI e Google AI fornecidos indicam o de 1536 do seu fabricante ao lado de `auxModel`; os outros o omitem, e o padrão depende das chaves e dos servidores locais registrados) | o padrão (9.) |
| `baseUrl` | só local, não | a URL /v1 de um servidor compatível com OpenAI (→ 7.15) | nenhum (não registrado) |
| `searchUrl` | só local, não | a URL do SearXNG para a busca na web (→ 7.15) | nenhum (com a chave de API "Brave Search" busca com ela; senão, sem busca) |
| `imageModel` | não | um `id` de `imageModels` (o modelo de imagem do conjunto deste modelo de IA; os modelos de IA OpenAI, Google e xAI fornecidos indicam o primeiro do seu fabricante, ao lado de `auxModel`) | o primeiro de `imageModels` com o mesmo `provider` (local: o primeiro servidor de imagens local; nenhum: não desenha) |
| `pricing` | não | o preço mostrado nas listas suspensas ("pricing" abaixo). Sem ele, aparece "Preço desconhecido" |
| `capabilities` | não | o que o modelo aceita (níveis de raciocínio, raciocínio ligado ou não, `temperature`, `verbosity`); se escrito, é usado no lugar da tabela própria do produto (→ 7.19) | nenhum (a tabela do produto) |
| `imageFallback` | não | um array de `id`s de `imageModels` (os modelos de imagem tentados de cima para baixo quando o modelo de imagem não consegue desenhar; cada `id` uma vez; um array vazio é sem fallback; um de nuvem sem a sua chave de API, ou um local sem a sua URL, é ignorado; um servidor de imagens local removido sai do array) | a ordem padrão: todos os servidores de imagens locais (na ordem de `imageModels`), depois o primeiro (mais recente) de `imageModels` de OpenAI, Google, xAI e Meta |
| `custom` | não | `true` (nada mais). Um modelo de IA personalizado salvo com outro nome em [Configurações avançadas]; o seu `label` não é o de outro modelo de IA; pode ser excluído | nenhum |

### 4.1 `id`

O ID de modelo próprio do Yaori. É usado pelo `model` do cartão de personagem, por `fallback`, `auxModel`, pelo "Modelo de IA padrão", pelos logs e pelo AI Model Activity.

`id` não é o nome do modelo enviado à API: `"id": "namazu"` com `"apiModel": "sakana-namazu"` está correto. O mesmo `apiModel` pode ser registrado sob vários `id`s (o mesmo Fugu como `fugu` para a chave de API da assinatura e `fugu-payg` para a chave de API de pagamento por uso, por exemplo).

Ao mudar um `id`, mude também o `model` dos cartões de personagem e o `fallback` e o `auxModel` dos outros modelos que se referem a ele.

### 4.2 `label`

O nome mostrado nas telas e nos logs. Não afeta a API. Vários modelos podem ter o mesmo nome.

### 4.3 `provider`

Qual mecanismo de API é usado. Não é só um rótulo: decide o endpoint, o formato da requisição, o nome padrão da chave de API, como o raciocínio é enviado e como funciona a busca na web.

Por isso, o `models.json` sozinho não consegue adicionar um provedor desconhecido nem um endpoint (URL) arbitrário.

| provider | Endpoint |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` ao buscar na web) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (um LLM local; a URL é o `baseUrl` da entrada; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (um roteador compatível com OpenAI; a URL é o `baseUrl` da entrada (o do roteador), a chave é a daquele roteador (o primeiro `ROUTER_API_KEY`, o segundo `ROUTER_2_API_KEY` …: o `apiKeyEnv` da entrada); a janela "Roteador compatível com OpenAI" de "Chaves de API / configurações de LLM local" grava um modelo de IA personalizado para cada modelo marcado; sem `searchUrl`) |

### 4.4 `apiModel`

O ID de modelo realmente enviado à API do provedor.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

Um ID oficial de modelo errado dá `404 Model not found` ou algo parecido, mesmo com uma chave de API correta. Ao adicionar um modelo, confira o ID real do modelo na API na lista de modelos do provedor.

### 4.5 `auxModel`

O `id` do modelo Aux para a cognição interna leve. Estas tarefas usam o `auxModel`, não o modelo de IA:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- Tem de ser um modelo **do mesmo provedor** (caso contrário, erro). Um modelo pode indicar a si mesmo.
- Só um nível é seguido (o `auxModel` de um `auxModel` não é usado).
- A rota do modelo Aux é o `fallback` do próprio modelo Aux.

### 4.6 `apiKeyEnv`

A variável de ambiente que este modelo prefere para a sua chave de API. Primeiro uma letra maiúscula, depois letras maiúsculas, dígitos e `_` (2–80 caracteres).

| provider | Variável padrão |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (assinatura) / `NAMAZU_API_KEY` (pagamento por uso) |
| `router` | `ROUTER_API_KEY` (as entradas que a janela grava o indicam em `apiKeyEnv`; as dos roteadores seguintes são `ROUTER_2_API_KEY` …, e a chave do modelo de um roteador é procurada só por esse nome: a chave de outro roteador nunca é usada) |

As chaves de API digitadas em "Chaves de API" no menu do Akane Chat são gravadas no `.env` do IC-Source e de todos os personagens. A Sakana tem duas entradas: assinatura (`SAKANA_API_KEY`) e pagamento por uso (`NAMAZU_API_KEY`).

A **ordem de busca** é a de "Configurar as chaves de API" no Guia do usuário (só estes quatro passos): 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_o nome padrão → 4. o nome padrão (cada nome uma vez). Para um personagem com o ID `chara-1` (o ID é passado para maiúsculas e `-` vira `_`):

Quando `apiKeyEnv` difere do nome padrão (por exemplo `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

Quando `apiKeyEnv` é o próprio nome padrão, ou é omitido (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**A chave de API de pagamento por uso da Sakana é separada**: com `"provider": "sakana"` e `"apiKeyEnv": "NAMAZU_API_KEY"`, o nome padrão também é `NAMAZU_API_KEY`, então só `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` são buscados, e a `SAKANA_API_KEY` da assinatura **nunca** é usada (assim nada é cobrado no outro contrato). Para qualquer outro `apiKeyEnv` da Sakana, o nome padrão é `SAKANA_API_KEY`.

Só a Sakana pode omitir `apiKeyEnv` (`SAKANA_API_KEY`). Omiti-lo para outro provedor é um erro igualmente no personagem, no "Modelo de IA padrão" do Akane Chat, no Heaven's Door e em Adicionar personagem (o nome não é deduzido do provedor). Um valor vazio e `PASTE_KEY_HERE` não são tratados como chaves.

Um modelo sem chave de API utilizável não envia requisição e passa imediatamente ao próximo fallback.

### 4.7 `fallback`

Os modelos usados no lugar quando o primeiro não pode ser usado, em ordem de preferência.

**O fallback tem um só nível.** Se o `fallback` de A tem B e o de B tem C, um personagem que usa A nunca chega a C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Todo ID tem de existir em `models`.
- Um ID escrito mais de uma vez é tentado tantas vezes quantas estiver escrito, na ordem escrita (as repetições não são unidas). Escrever várias vezes seguidas um modelo que falha com frequência faz com que seja tentado algumas vezes antes de passar adiante (o Gemini pode falhar três vezes e responder na quarta ou quinta tentativa).
- Um modelo do qual o serviço de IA não permite nenhum uso gratuito com a sua chave de API vai para o fim da ordem por cerca de uma hora. Se for o primeiro modelo e o `auxModel` dele estiver em `fallback`, o `auxModel` é tentado primeiro.
- Modelos com `selectable: false` podem ser destinos de fallback.
- Os modelos de `disabledProviders` são removidos antes do envio.
- Escrever o próprio primeiro modelo faz com que seja tentado de novo dentro da rota (na prática, uma nova tentativa).

Os principais motivos para passar adiante:

- sem chave de API
- falha de rede; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- o limite de tempo sem dados (`idleTimeoutSeconds`)
- uma resposta quebrada ou vazia (antes, até três novas tentativas com o mesmo modelo; uma para o Gemini)

Um bloqueio pela política de segurança de um provedor (HTTP 451 e semelhantes) não é contornado com outro modelo na conversa. Só o processamento interno que nunca vira fala, como a geração de memória, passa ao próximo modelo.

### 4.8 `selectable`

Se o modelo é oferecido como modelo de IA de um personagem (“Adicionar personagem”, Heaven's Door, o editor do Akane Chat) e como "Modelo de IA padrão". Omitido significa `true`.

As listas suspensas seguem a ordem de `models` (não os nomes). O models.json fornecido está na ordem da lista (por fabricante, os mais novos e mais altos primeiro), com as entradas não oferecidas ao lado das suas parentes. Um modelo de IA personalizado feito em [Configurações avançadas] vem logo depois daquele de que foi feito (o primeiro não personalizado com o mesmo `provider`, `apiModel` e `apiKeyEnv`), na ordem em que foi feito. `fugu-ultra` (Sakana Fugu Ultra) também é oferecido.

`false` não desativa o modelo: ele ainda pode ser destino de fallback, `auxModel` e o modelo dos personagens que já o usam.

Um modelo é oferecido quando tudo isto vale:

1. `selectable` não é `false`
2. o seu provedor não está em `disabledProviders`
3. aquele personagem (ou o IC-Source) tem uma chave de API utilizável para ele

### 4.9 `defaultCharacterModel` (novo)

Marca o modelo de IA inicial dos personagens novos.

- Quando a configuração "Modelo de IA padrão" do Akane Chat está escolhida e é utilizável, esse é o modelo inicial.
- Caso contrário, entre os modelos utilizáveis é escolhido o provedor que vem primeiro no `models.json`, e o seu primeiro modelo com `defaultCharacterModel: true` (ou, se não houver, o seu primeiro modelo) é o modelo inicial.

Vários modelos podem ter `true` (a ordem deles decide).

As marcas fornecidas: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), para a Sakana Fugu Max (`fugu-max`, assinatura) e Fugu Max (`fugu-max-payg`, pagamento por uso), XAI Grok 4.7 (`grok-4.7`): uma por chave de API. Adicionar um personagem escolhe entre os modelos da primeira chave encontrada (só com a chave de pagamento por uso da Sakana: Fugu Max). Uma atualização não muda as marcas de um models.json instalado.

### 4.10 `maxTokens`

O máximo de tokens de saída de uma geração. Inteiro 512–131072, padrão 8192. Para um modelo com `contextWindowTokens`, é recusado um valor que, somado a 1024, chegue a `contextWindowTokens` (não sobraria espaço para a entrada).

Não é a janela de contexto. Um valor acima do limite real do provedor não pode ultrapassar esse limite.

Valores fornecidos (por provedor, porque os modelos que contam o raciocínio na saída podem ser cortados no meio da resposta com 8192):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

Os valores no seu próprio `models.json` ficam como estão (os dados dos usuários da 0.8 só mudam pela ferramenta de migração).

### 4.11 `contextWindowTokens`

A janela de contexto do modelo, usada para decidir quanta entrada (cartão de personagem, Active Context, Recent Episodic, LongMemory, conhecimento, conversa) o Yaori coloca. Não é enviada à API. Inteiro 2048–2000000.

- Se omitido, são supostos **65536** tokens para o orçamento.
- O orçamento de entrada é o menor entre "80% do limite" e "limite − limite de saída − 1024" do menor modelo da rota.
- Por isso, um valor maior que o real pode estourar a entrada em um modelo de fallback. Acima do orçamento de entrada o personagem continua falando, sem erro: o cartão de personagem, as regras, a Acquired Identity, a pessoa com quem se fala e a mensagem mais recente são sempre passados inteiros, a conversa e as memórias até onde couberem, e uma memória que não cabe é deixada de fora inteira, um registro de cada vez ("A fala do personagem com um LLM local" no guia do usuário). Um valor pequeno demais deixa menos espaço para as memórias.

### 4.12 `idleTimeoutSeconds`

Quantos segundos esperar enquanto nada chega da API. Inteiro de 1 ou mais, sem limite superior, padrão 900 (um valor maior que os 2147483 s de um temporizador espera esse tempo). O valor fornecido é 900 s (Sakana Fugu Ultra 1800 s). O dinheiro e a energia de uma chamada abandonada são desperdiçados, por isso não o deixe curto demais.

Ele recomeça sempre que chegam dados, então é **o limite de silêncio**, não o limite da requisição inteira. Modelos que pensam por muito tempo estouram o tempo facilmente quando ele é curto demais.

Para um modelo de IA local (`provider` `local`), o tempo que uma requisição espera na fila do balanceador de carga não é contado, e um servidor que parou ou não pode ser alcançado encerra a chamada sem esperar esse tempo todo (quando nada chega por 15 s, o servidor é consultado, e três consultas seguidas sem resposta em 5 s a encerram; cerca de 40 s no mínimo). O limite próprio de 10 minutos do balanceador de carga não se aplica à chamada de um personagem, então um valor maior que 600 s é usado como definido.

## 5. `temperature`

```json
"temperature": 1
```

Pode-se escrever um número de 0 a 2, mas **poder ser escrito e ser enviado são coisas diferentes.**

| Provedor / modelo | `temperature` |
|---|---|
| Meta (Muse Spark) | enviado |
| GPT 6 Sol | enviado só quando o raciocínio está efetivamente desligado (`effort: none`) |
| GPT 6.1 Sol | erro |
| Outros OpenAI | não enviado |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | erro |
| Outros Anthropic | não enviado |
| Grok 4.3, Grok 4.7 | erro |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | erro |
| Sakana | não enviado |
| Gemini | não enviado |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

Ambos são opcionais. `"reasoning": {}` é o mesmo que omitir `reasoning` (nada especificado).

- `enabled`: true / false
- `effort`: um dos sete valores `none` `minimal` `low` `medium` `high` `xhigh` `max`

**Nem todo modelo aceita os sete.** Veja 7.

## 7. Raciocínio por modelo

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (não `minimal`)
- `enabled: false` é enviado como `effort: none`. `enabled: true` sem `effort` é `medium`. Sem `reasoning`, vale o padrão do provedor (medium).
- `{ "enabled": false, "effort": "high" }` e `{ "enabled": true, "effort": "none" }` são erros.
- `temperature` só é enviado com `effort: none`.
- `verbosity` só funciona para este modelo (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (não `none` nem `minimal`)
- `enabled: false` e `temperature` são erros.

### 7.3 Outros OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) e GPT 6 Astra só aceitam `effort` `low` `medium` `high` `xhigh` `max` (`none` e `minimal` são erros); `temperature` e `enabled` são erros.

Os sete valores podem ser escritos, mas só `effort` é enviado, como `"reasoning": { "effort": "..." }`. `enabled` não é usado. Se o modelo aceita o valor depende do modelo.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- O raciocínio está sempre ligado. `enabled: false` e `temperature` são erros.
- `enabled: true` é enviado como o adaptive thinking da Anthropic, e `effort` como `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` é um erro.
- Com `enabled: false`, é usado o raciocínio `between_tools`, e só `low` `medium` `high` são permitidos (`xhigh` e `max` são erros).

### 7.6 Outros Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` é enviado como `thinking.type` (true: `adaptive`, false: `disabled`) e `effort` como `output_config.effort`. Uma combinação que o modelo não suporta pode ser recusada pelo provedor. O seguinte é verificado ao iniciar, conforme as especificações oficiais:

- Claude Fable 5.2 (fornecido), Fable 5.1, Fable 5: o adaptive thinking está sempre ligado, então `enabled: false` é um erro. `effort` é `low` `medium` `high` `xhigh` `max`. `temperature` é um erro.
- Claude Opus 5: `enabled: false` é um erro com `effort` `xhigh` ou `max` (a API retorna 400 para essa combinação).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): não está no `models.json` fornecido (a sua aposentadoria oficial é em 2026-10-15 ou depois). Se você o escrever no seu próprio `models.json`, as verificações são: um modelo de extended thinking manual (`thinking.type: "enabled"` com `budget_tokens`), não adaptativo, e sem `output_config.effort`. Não há orçamento de raciocínio implementado, então `enabled: true` e `effort` são erros (`enabled: false` ou omitido). A sua janela de contexto é de 200K.
- A entrada leve do Claude Opus 4.8 `claude-opus-4-8-aux` (o `auxModel` do Claude 4.x no lugar do Claude Haiku 4.5): o mesmo `apiModel` do `claude-opus-4-8` comum, `selectable: false` (não oferecido como modelo de um personagem; a exclusão é o `selectable` do `models.json`, não código), `maxTokens` 8192 e `"reasoning": { "enabled": false, "effort": "low" }` (raciocínio desligado, o menor esforço). É o `auxModel` de `claude-opus-4-8` e `claude-opus-4-7` e o primeiro `fallback` de `claude-haiku-5-5`. É cobrado como o Opus 4.8 ($5 / $25 por MTok), então o trabalho interno custa mais do que no Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: só `high` `xhigh` `max` (oficial: `high` e `xhigh`; `max` é aceito e tratado como `xhigh`; todo Fugu é verificado da mesma forma)
- Só `"reasoning": { "effort": "..." }` é enviado. Não há `enabled`; escrevê-lo é um erro.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- O raciocínio está ligado por padrão. É alternado com `enabled` (true / false), enviado como `"chat_template_kwargs": { "thinking": true|false }`. `effort` não está na especificação oficial, então escrevê-lo é um erro.
- `max_output_tokens` (`maxTokens`) inclui os tokens de raciocínio (o padrão oficial é 65.536). O `maxTokens` fornecido é 32768 (4.10).
- A janela de contexto é de 256K (o `contextWindowTokens` fornecido é 256000).
- Conversas continuadas: a especificação oficial diz que a API não guarda estado e que o `output` da resposta anterior (inclusive o `namazu_encrypted_content` de uma busca na web executada) é acrescentado sem alteração ao `input` da próxima requisição. Para a fala (o enunciado e a reescrita do rascunho; não SpeechIntent nem a geração de memória), o personagem guarda na memória o último `output` concluído do chat e o coloca na frente do `input` da próxima requisição de fala. Só a resposta mais recente por chat é guardada, só para o mesmo `apiModel` e só enquanto o processo do personagem estiver em execução (nada é gravado em arquivo; o primeiro enunciado depois de reiniciar começa sem ela). Uma requisição que falha descarta a saída guardada, e a próxima requisição começa limpa. No máximo 64 chats são guardados (o mais antigo é descartado primeiro) e uma entrada tem no máximo 2 MiB (acima disso, é registrada no log e não é reenviada). O Fugu e os outros provedores não são afetados.

### 7.9 Gemini

É enviado como `thinkingConfig.thinkingLevel`; os valores aceitos são por modelo (os níveis de raciocínio oficiais):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

O Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) não está no `models.json` fornecido (as listas de fallback indicam o Gemini 3.5 Flash-Lite; o seu encerramento oficial é em 2027-05-07 ou depois). Se você o escrever no seu próprio `models.json`, valem as verificações acima.

Qualquer outro valor (`none`, `xhigh`, `max`, ou `minimal` onde não é suportado) é um erro ao iniciar. Sem `effort`, nenhum `thinkingConfig` é enviado e vale o nível padrão do modelo. `enabled` não é usado.

Não existe o campo `thinkingLevel` (é um erro). Use `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Normalmente Chat Completions, com `effort` enviado como `reasoning_effort`.
- Ao buscar na web, Responses, com `"reasoning": { "effort": "..." }`. Então `none` não é permitido, e `max` só com o Muse Spark 1.3.
- `temperature` é enviado nos dois. `enabled` não é usado.

`medium` é válido, mas o Yaori chama o modelo várias vezes em um turno (SpeechIntent e fala, ...), então a espera se acumula. Se respostas rápidas importam, comece com `"reasoning": {}` (nada especificado) e experimente `low` e assim por diante quando necessário.

### 7.11 xAI (Grok 4.3, Grok 4.7; um novo provedor)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` e `temperature` são erros.
- Só `"reasoning": { "effort": "..." }` é enviado.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (fornecido: `low`)
- O adaptive thinking está ligado por padrão. `enabled: false` e `temperature` são erros.
- O raciocínio conta no limite de saída, então `maxTokens` é 32768.
- É o `auxModel` do Claude 5 e posteriores (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). Quando não pode ser usado, o seu próprio `fallback` vai para `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: só `low` `medium` `high` (enviado como `thinkingLevel`)
- A API ignora `temperature`, então escrevê-lo é um erro. `enabled` não é usado.
- Fornecido com `maxTokens` 32768 (o raciocínio conta na saída, então 8192 poderia cortar uma resposta complexa).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) é igual, com `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) é como o Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) é igual, com `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (sem `none`; `max` também ao buscar na web)
- O suporte a `temperature` não está confirmado, então escrevê-lo é um erro.
- Fornecido com `"reasoning": {}` (deixado ao modelo). Custa cerca de quatro vezes o Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) é igual (`effort` de `minimal` a `max`, sem `none`, `temperature` um erro). Sem um esforço, a API pensa em `max`, por isso é fornecido com `"effort": "low"`. O Aux (`auxModel`) dos modelos Meta é o Muse Ember (cerca de um décimo do preço do Muse Spark).

### 7.15 Um LLM local (`provider: local`)

- o modelo de fala também em um LLM local, e a busca na web também com um LLM local. Um servidor que responde como o Chat Completions da OpenAI (Ollama, o servidor do llama.cpp, vLLM e semelhantes) se torna o modelo de IA de um personagem.
- `baseUrl`: a URL /v1 do servidor (um modelo incluído em uma GPU, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). Sem ela, o modelo não é registrado e é pulado sem chamada (como um modelo sem a sua chave de API). "Editar" do personagem e o modelo de IA padrão das configurações do Akane Chat o mostram com "(URL não definida)": escolha-o e então digite a URL em [Configurações avançadas].
- `searchUrl`: a URL do SearXNG para a busca na web (`http://<address of that PC>:8888`). Um LLM local recebe a ferramenta de busca `web_search` quando tem onde buscar; quando a chama, o personagem busca e devolve os resultados (por padrão até 4 buscas por resposta, o que "Pesquisas por fala" em "Cognição / Memória" do personagem muda para 1 a 20; quando mais resultados não caberiam no contexto do modelo (`contextWindowTokens`), as buscas param ali e ele responde com o que encontrou; os 5 primeiros; as fontes depois da resposta). Onde busca: o SearXNG de `searchUrl`, ou, sem ele, a API do Brave Search com a chave de API "Brave Search (busca na web)" do personagem (`BRAVE_SEARCH_API_KEY`). Sem nenhum dos dois, não há busca. `setup-searxng` instala o SearXNG (com o formato json ligado).
- `apiKeyEnv`: opcional, só para um servidor que pede uma chave (sem ele, `LOCAL_LLM_API_KEY` é procurada, e também é chamado sem ela).
- `reasoning`: só `enabled`. `false` desliga o raciocínio (são enviados `reasoning_effort: "none"` e `chat_template_kwargs.enable_thinking: false`). `effort` é um erro. `temperature` de 0 a 2; `verbosity` é um erro.
- Dois são fornecidos (ambos não registrados): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) e `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Cada um é o seu próprio modelo Aux, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, e o `fallback` tem todos os provedores, como os outros modelos (um sem a sua chave é pulado; remova o fallback em [Configurações avançadas] para mantê-lo fora da nuvem).
- Dois do Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) e o seu Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). Cada [Configurações avançadas] recebe a sua URL. Várias GPUs são usadas pela única URL do balanceador (quando "Adicionar modelos de IA locais" o configurou em várias GPUs; `…:11434/v1`), então os dois recebem a mesma URL (uma diferente só quando o Aux roda em um servidor próprio).
- Dois do Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) e o seu Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). Para uma GPU de 11 a 12 GB. Usados como o Gemma 4 12B (com `--multi-gpu`, a única URL do balanceador para os dois).
- Para instalá-lo neste PC (ou em outro PC da LAN), use "Adicionar modelos de IA locais" na página de Configurações do Yaori: um modelo incluído em uma GPU roda no llama-server do llama.cpp (porta 8096, comprimento de contexto 32768); um modelo em todas as GPUs e um candidato não incluído rodam no Ollama, que mantém o comprimento de contexto (porta 11434, `OLLAMA_CONTEXT_LENGTH`, padrão 32768). Para outro modelo, adicione uma entrada com o nome desse modelo em `apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Os modelos da Mistral AI. São chamados em `https://api.mistral.ai/v1/chat/completions`, com a chave da linha Mistral AI de “Chaves de API” (`MISTRAL_API_KEY`). A Mistral é uma empresa francesa; a conversa vai para os servidores da Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (incluído: `medium`). Só se envia `reasoning_effort`.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (incluído: `none`). Só se envia `reasoning_effort`.
- `enabled` e `temperature` são erros.
- Lê imagens (`vision: true`). Pesquisa na Web só quando o personagem tem uma chave da API do Brave Search, com a mesma ferramenta (`web_search`) de um LLM local.
- Vêm dois incluídos: `mistral-large-4` (o seu modelo Aux é `mistral-small-4`, `contextWindowTokens` 1048576) e `mistral-small-4` (`apiModel: mistral-small-2603`; o seu próprio modelo Aux, `contextWindowTokens` 256000); ambos com `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- Os modelos da DeepSeek. São chamados em `https://api.deepseek.com/chat/completions`, com a chave da linha DeepSeek de “Chaves de API” (`DEEPSEEK_API_KEY`). A DeepSeek é uma empresa chinesa; a conversa vai para os servidores da DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) e DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (incluído: `high`; `none` não raciocina). Só se envia `reasoning_effort`.
- `enabled` e `temperature` são erros.
- O Flash lê imagens (`vision: true`); o Pro só texto. Pesquisa na Web só quando o personagem tem uma chave da API do Brave Search, com a mesma ferramenta (`web_search`) de um LLM local.
- Vêm dois incluídos: `deepseek-v4-pro` (modelo Aux `deepseek-flash`) e `deepseek-flash` (o seu próprio modelo Aux), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Os modelos Kimi da Moonshot AI. São chamados em `https://api.moonshot.ai/v1/chat/completions`, com a chave da linha Moonshot AI Kimi de “Chaves de API” (`MOONSHOT_API_KEY`). A Moonshot AI é uma empresa chinesa; a conversa vai para os servidores da Moonshot AI.
- O Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) sempre raciocina. `effort`: `low` `high` `max` (incluído: `high`). Só se envia `reasoning_effort`.
- O Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) também sempre raciocina. `effort`: `low` `medium` `high` `xhigh` `max` (incluído: `high`). Esse intervalo está escrito nas `capabilities` da sua entrada (7.19).
- `enabled` e `temperature` são erros.
- Ambos leem imagens (`vision: true`). Pesquisa na web só quando o personagem tem uma chave de API do Brave Search, com a mesma ferramenta (`web_search`) de um LLM local.
- Dois são incluídos: `kimi-k3.1-pro` e `kimi-k3.2-flash` (cada um o próprio modelo Aux), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 O que a entrada de um modelo declara aceitar (`capabilities`)

- Para um modelo novo que as tabelas do produto (7.1 a 7.18) não nomeiam, a entrada dele pode declarar em `capabilities` o que aceita. Para um modelo que as declara, os Detalhes oferecem esses valores no lugar da tabela do produto, e a verificação ao iniciar e as solicitações se atêm a eles (um valor fora deles é um erro). O Kimi K3.2 Flash incluído (7.18) também escreve seu intervalo assim.
- Escreve-se como `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. Os quatro são escritos. `effortsWhenDisabled` e `effortsWhenEnabled` (parte de `efforts`) são opcionais: os níveis com o raciocínio desligado ou ligado.
- Só se pode declarar o que a solicitação do provedor envia: `reasoningEnabled` para `anthropic` e `sakana`, `temperature: true` para `meta`; `verbosity` fica vazio (`[]`) para todos os provedores. `efforts` pode ser declarado para todos. `local` e `router` não aceitam nenhum (um erro).
- `capabilities` com outra forma (um campo ou nível desconhecido, um valor escrito duas vezes, uma configuração que não pode ser declarada) são um erro ao iniciar.
- Uma atualização dá a um modelo que o produto traz as `capabilities` do produto (removidas quando a entrada do produto não tem, como `pricing`). Um modelo que você adicionou mantém as suas.

## 8. `verbosity`

```json
"verbosity": "medium"
```

Um de `low` `medium` `high`, **só para o GPT 6 Sol**. Em qualquer outro modelo é um erro ao iniciar. É enviado como `"text": { "verbosity": "..." }` da OpenAI Responses API.

## 9. Modelos de Embedding (`embeddingModels` e o `embedding` de cada modelo)

Os modelos de Embedding usados para lembrar as memórias de longo prazo e a memória de pesquisa. Eles são listados em `embeddingModels`, e **cada modelo de IA indica os que usa com `embedding`** (um atributo do modelo de IA, como o seu modelo Aux). Um personagem usa os do seu modelo de IA e não os muda enquanto um modelo de fallback responde. Um indicado (marcado) é usado aconteça o que acontecer; um não indicado nunca é usado (principalmente por causa da cobrança). Não existem as seções `longMemory` e `semanticKnowledge` em `settings.json` (com elas o personagem não inicia).

```json
"embeddingModels": [
  { "id": "openai-3-small", "label": "OpenAI text-embedding-3-small", "provider": "openai", "model": "text-embedding-3-small", "size": 1536 },
  { "id": "gemini-1536", "label": "Google gemini-embedding-2", "provider": "google", "model": "gemini-embedding-2", "size": 3072, "dimensions": 1536 },
  { "id": "qwen3-embedding-0.6b", "label": "Qwen3-Embedding 0.6B", "provider": "openai-compatible", "model": "qwen3-embedding:0.6b", "size": 1024, "baseUrl": "http://127.0.0.1:11434/v1" }
],
"models": [
  { "id": "claude-opus-5-5", "...": "...", "embedding": ["gemini-1536", "qwen3-embedding-0.6b"] }
]
```

| Campo | Significado |
|---|---|
| `id` | Obrigatório. 1-80 letras, dígitos, `.`, `_`, `-`; distinto na lista |
| `label` | Obrigatório. O nome mostrado (1-120 caracteres) |
| `provider` | Obrigatório. `openai` / `google` / `openai-compatible` (um servidor compatível com OpenAI, como um LLM local) / `sparse` (um servidor de embeddings esparsos, a chave por palavras-chave; o servidor responde a POST `/embed_sparse`; sem `size` nem `dimensions`) / `router` (um modelo de Embedding do roteador compatível com OpenAI: `baseUrl` é a URL do roteador, `apiKeyEnv` é `ROUTER_API_KEY`; gravado pela janela do roteador; o personagem consulta `<baseUrl>/embeddings` como consulta um servidor compatível com OpenAI; não é um servidor local, então o padrão local não o escolhe) |
| `model` | Obrigatório. 1-160 caracteres |
| `size` | Opcional. As dimensões que o modelo produz (mostradas; inteiro 1-65536) |
| `dimensions` | As dimensões pedidas (inteiro 1-65536). Obrigatório para o Google Gemini; enviado para os da OpenAI, locais e do roteador só quando escrito |
| `baseUrl` | A URL até `/v1` (http ou https). O padrão de openai é `https://api.openai.com/v1`. Um local fica "registrado" (utilizável) assim que é escrito. Não para google. Obrigatório para `router` (a URL do roteador) |
| `apiKeyEnv` | Padrão `OPENAI_API_KEY` para openai, `GEMINI_API_KEY` para google e `ROUTER_API_KEY` para router (a janela do roteador grava o nome da chave daquele roteador: `ROUTER_2_API_KEY` …). Opcional para os locais |
| `pricing` | Opcional. Dólares americanos por 1M tokens (`usdPer1MTokens`, saída 0; "pricing" abaixo), para o custo no CSV de uso do AI Model Activity |
| `recallFloor` | Opcional. O limite mínimo de lembrança (0 a 1): memórias e conhecimento com pelo menos essa similaridade por este modelo são os seus candidatos (a partir da metade dele quando nenhum o alcança). Quando não escrito: 0.22 para os densos (`openai`, `google`, `openai-compatible`, `router`), 0 para `sparse` (uma pontuação esparsa é a soma dos produtos dos pesos dos tokens em comum, não uma similaridade, então qualquer coisa acima de 0 é candidata). Os modelos dão similaridades de formas diferentes, por isso cada um tem o seu. Também pode ser mudado na tela ao lado das dimensões |
| `dense` | Opcional. Só para um modelo `sparse` (um booleano). Quando `true`, o seu servidor é consultado pelo vetor denso na mesma requisição; ele é guardado na mesma linha que os pesos, e a lembrança junta a lista dos pesos e a lista dos vetores densos por posição. Uma mudança refaz as memórias e o conhecimento. `false` fica como escrito (uma atualização só adiciona o que não está escrito). Na tela: "Usar também o vetor denso (dense)" em [Configurações avançadas] |
| `denseRecallFloor` | Opcional. Só para um modelo `sparse` (0 a 1). O limite mínimo da lista densa; 0.22 quando omitido |
| `vision` | Opcional. Só para um modelo `google` ou `openai-compatible` (true ou false). Com `true`, o modelo também cria vetores das imagens de que o Character se lembra (os PNG colados nos seus chats); ficam no mesmo espaço que as palavras, por isso uma imagem pode ser encontrada pelo que mostra. Só palavras se omitido |
| `visionLimits` | Opcional, só com `vision` `true`. A maior imagem entregue ao modelo (escrita como em «visionLimits» abaixo; um modelo Google só fica sujeito a `maxBytes`). Uma imagem maior é reduzida por inteiro, mantendo a sua forma, antes de ser enviada. Os dois do Google incluídos têm `maxBytes` 14000000, os dois Qwen3-VL-Embedding `patchSide` 32 e `maxPatches` 1800 (a maior imagem do modelo) |
| `inputFormat` | Opcional. Só para um modelo `openai-compatible`. `qwen3-vl-embedding`: cada texto e cada imagem é enviado escrito na forma própria do Qwen3-VL-Embedding (o seu modelo de chat com a instrução "Represent the user's input."), porque o llama-server do llama.cpp passa ao modelo o que recebe tal como está. Uma imagem vai como um objeto de partes com o PNG como URL de dados (`{"content": [...]}`), um vetor cada. Sem ele, um texto é enviado tal como está |

A lista fornecida (`embeddingModels`) oferece estes modelos para escolher: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. Primeiro estes: OpenAI `text-embedding-3-small` (1536) e `text-embedding-3-large` (3072), Google `gemini-embedding-2` com 1536 e 3072 dimensões, e os locais Qwen3-Embedding 0.6B (1024), 4B (2560) e 8B (4096) (nomes de modelo do Ollama; não utilizáveis até que `baseUrl` seja escrito. Para rodá-los com o Ollama neste PC, configure-os em "Embedding" de "Adicionar modelos de IA locais" na página de Configurações (ele instala o Ollama, baixa o modelo, verifica a URL `http://127.0.0.1:11434/v1` e a define). Com o Ollama em outro PC da LAN: "Permitir que o Yaori de outros PCs use (abrir para a LAN)" na janela daquele PC, [Verificar a conexão] com o endereço dele em [Servidor local / outro PC] de "Adicionar modelos de IA locais" no PC do Yaori, e `baseUrl` é `http://<that PC's address>:11434/v1`). Pode-se adicionar qualquer número de LLMs locais. As dimensões de um modelo local (`dimensions`) também podem ser digitadas na tela. O limite mínimo (`recallFloor`) é fornecido como 0.22 para todos eles. Além disso, há `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (a chave por palavras-chave; utilizável assim que o `baseUrl` do servidor que você preparar for escrito; o BGE-M3 em "Embedding" de "Adicionar modelos de IA locais" instala um neste PC (essa tela executa `setup-bge-m3-sparse`); nunca é um padrão, só é usado quando marcado; também é fornecido com `"dense": true, "denseRecallFloor": 0.22`, usando os pesos esparsos do BGE-M3 e o seu vetor denso do mesmo cálculo (o ColBERT não é usado); o `recallFloor` de um modelo `sparse` é 0 quando não escrito). As entradas locais do Qwen3-VL-Embedding, 2B (`qwen3-vl-embedding-2b`, 2048) e 8B (`qwen3-vl-embedding-8b`, 4096) (limiar 0,22), vêm com `"vision": true` e `"inputFormat": "qwen3-vl-embedding"` (imagens e palavras num mesmo espaço). Funcionam no llama-server do llama.cpp, não no Ollama, e só podem ser usadas depois de escrito o `baseUrl`: "Embedding de imagens (Qwen3-VL-Embedding)" em "Embedding" de "Adicionar modelos de IA locais" instala um neste PC (descarrega o llama.cpp (a versão: “Versão para GPU e versão para CPU” no guia do usuário) e o GGUF e a parte de visão do modelo, cerca de 2,7 GB para 2B e 9,2 GB para 8B, inicia o servidor em `http://127.0.0.1:8095/v1`, que a partir daí o start-all inicia, e configura-o).

**O `embedding` de cada modelo de IA**: um array de IDs da lista (cada um uma vez). Com vários, cada um faz os seus próprios vetores e a lembrança busca com todos ao mesmo tempo (encontrado por qualquer um, é lembrado; o tempo e o custo crescem com o número). Os resultados dos modelos (cada um cortado pelo seu próprio limite mínimo) e os da busca por palavras-chave (BM25) são juntados por posição (RRF), não por similaridade. `[]` não usa nenhum (só busca de texto). **Sem ele, o padrão**:

1. o modelo da mesma empresa com 1536 dimensões (modelos de IA OpenAI: `openai-3-small`; modelos de IA Google: `gemini-1536`; um modelo de IA do roteador: o modelo de Embedding do roteador que se sabe ter 1536 dimensões (`dimensions`, ou senão `size`, é 1536; o primeiro da lista))
2. senão, um LLM local registrado (uma entrada local com `baseUrl`; o primeiro da lista)
3. senão, o de 1536 dimensões de uma empresa cuja chave de API está registrada (OpenAI, depois Google)

O padrão não é salvo, mas decidido no momento do uso. Enquanto não houver nenhum, só a busca de texto é usada, e uma chave salva depois é usada imediatamente. Anthropic, Sakana, xAI e Meta não têm modelo de Embedding aqui (o padrão delas é o 2 ou o 3).

Os vetores são guardados por tipo, modelo e dimensões pedidas: outro modelo deixa os vetores anteriores, e voltar não refaz nada. Depois de uma mudança, os vetores dos novos modelos são feitos aos poucos. Normalmente os modelos são escolhidos no final das [Configurações avançadas] em "Editar" do personagem no Akane Chat ("Modelo de Embedding": "Usar o padrão", ou, desmarcado, as caixas de seleção da lista e o registro de LLMs locais).

**Falhas de Embedding**: quando o embedding falha embora uma chave de API esteja definida (chave inválida, limites, uma indisponibilidade do serviço), `[ERROR] [Embedding] ...` é registrado no log (só os últimos 4 caracteres da chave; a mesma falha no máximo uma vez por hora). Enquanto isso, a busca de memória continua com a busca de texto. Nunca muda para outro modelo. Um modelo que não responde em 5 minutos é abandonado e tratado como falha.

## 10. Tabela rápida por provedor

| Provedor / modelo | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | só quando desligado | usado | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | erro | false é um erro | low/medium/high/xhigh/max | erro |
| Outros OpenAI | não enviado | não usado | depende da API | erro |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | erro | false é um erro | low/medium/high/xhigh/max | erro |
| Claude Sonnet 5.5 | erro | usado | low/medium/high/xhigh/max (low/medium/high quando false) | erro |
| Claude Fable 5.2, Fable 5.1, Fable 5 | erro | false é um erro | low/medium/high/xhigh/max | erro |
| Claude Opus 5 | erro | false não com xhigh/max | low/medium/high/xhigh/max | erro |
| Claude Haiku 4.5 (não está no models.json fornecido) | não enviado | true é um erro | erro (sem effort) | erro |
| Outros Anthropic | não enviado | enviado como thinking.type | depende da API | erro |
| Fugu (todos os modelos) | não enviado | erro | high/xhigh/max | erro |
| Namazu | não enviado | chat_template_kwargs.thinking | erro (sem effort) | erro |
| Gemini | não enviado (Gemini 4: erro) | erro | por modelo (7.9; omitido: o padrão) | erro |
| Meta (Muse Spark) | enviado | não usado | depende da API (Responses: sem none, max só no 1.3) | erro |
| Grok 4.3 | erro | erro | none/low/medium/high/xhigh | erro |
| Grok 4.7 | erro | erro | low/medium/high/xhigh | erro |
| Mistral Large 4 | erro | erro | low/medium/high | erro |
| Mistral Small 4 | erro | erro | none/high | erro |
| DeepSeek V4 Pro | erro | erro | none/low/high/max | erro |
| DeepSeek V4.1 Flash | erro | erro | none/low/high/max | erro |
| Kimi K3.1 Pro | erro | erro | low/high/max | erro |
| Kimi K3.2 Flash | erro | erro | low/medium/high/xhigh/max | erro |
| Claude Haiku 5.5 | erro | false é um erro | low/medium/high/xhigh/max | erro |
| Gemini 4 Carbon | erro | erro | low/medium/high | erro |
| Muse Wonder, Muse Ember | erro | erro | de minimal a max (sem none) | erro |
| Gemini 4 Hydrogen | erro | erro | low/medium/high/xhigh | erro |
| Gemini 4 Neon | erro | erro | low/medium/high/xhigh | erro |
| Gemini Helium | erro | erro | minimal/low/medium/high/xhigh | erro |

## 11. Modelos de exemplo

### 11.1 Um modelo de conversa sem raciocínio

```json
{
  "id": "example-chat",
  "label": "Example Chat Model",
  "provider": "meta",
  "apiModel": "example-model",
  "auxModel": "example-chat",
  "apiKeyEnv": "META_API_KEY",
  "fallback": ["fugu"],
  "selectable": true,
  "maxTokens": 8192,
  "contextWindowTokens": 1048576,
  "idleTimeoutSeconds": 300,
  "temperature": 1,
  "reasoning": {}
}
```

### 11.2 Um modelo com raciocínio

```json
{
  "id": "example-reasoning",
  "label": "Example Reasoning Model",
  "provider": "openai",
  "apiModel": "example-api-model",
  "auxModel": "gpt-6-luna",
  "apiKeyEnv": "OPENAI_API_KEY",
  "fallback": ["fugu"],
  "selectable": true,
  "maxTokens": 8192,
  "contextWindowTokens": 1000000,
  "idleTimeoutSeconds": 300,
  "reasoning": { "effort": "high" }
}
```

Use só valores de `effort` que o modelo aceita.

## 12. Adicionar um modelo novo

1. Escolha o provedor (um dos oito de 3.).
2. Confira o ID oficial do modelo na API na lista de modelos do provedor.
3. Escolha um `id` único para o Yaori.
4. Escreva o ID oficial da API em `apiModel`.
5. Escreva o modelo Aux, um modelo leve do mesmo provedor (ou o próprio modelo), em `auxModel`.
6. Escolha a variável da chave de API (com o nome padrão, é usada a chave de API digitada em "Chaves de API" no Akane Chat).
7. Defina `maxTokens` como a saída máxima do modelo e `contextWindowTokens` como a sua janela de contexto real.
8. Confira quais valores de raciocínio ele aceita. Para a conversa do dia a dia, não o aumente mais do que o necessário.
9. Liste explicitamente os modelos de `fallback`.
10. `selectable: true` só quando os personagens devem poder escolhê-lo; `defaultCharacterModel: true` para torná-lo o modelo inicial dos personagens novos.
11. Coloque a mesma definição no `config\models.json` dos personagens que o usam e do IC-Source.
12. Reinicie esses personagens e verifique se há erros em `console.txt` e em "Erros recentes".
13. No AI Model Activity, verifique o modelo realmente usado, os fallbacks e os tempos de resposta.

## 13. Erros comuns

### 13.1 Achar que `id` e `apiModel` são a mesma coisa

Não são. `id` é o nome próprio do Yaori; `apiModel` é o nome oficial da API.

### 13.2 Escrever a janela de contexto em `maxTokens`

Não. `maxTokens` é o limite de saída; `contextWindowTokens` é o limite de entrada e saída juntas.

### 13.3 Esperar que o fallback de um fallback seja usado

Não é. O fallback é só o nível único escrito no primeiro modelo. `auxModel` também tem um só nível.

### 13.4 Escrever um modelo de outro provedor em `auxModel`

Isso é um erro. `auxModel` tem de ser um modelo do mesmo provedor.

### 13.5 Esperar que `selectable: false` desative um modelo

Não desativa. Só o tira das opções; ele ainda pode ser destino de fallback ou `auxModel`. Para pará-lo por completo, use `disabledProviders`.

### 13.6 Esperar que os sete valores de `reasoning.effort` funcionem em todo lugar

Não funcionam. Os valores comuns são um superconjunto; confira os limites de cada modelo em 7.

### 13.7 Esperar que `none` desligue o raciocínio do Gemini

Não desliga. `none` não pode ser escrito para o Gemini: o personagem não inicia com ele. Veja em 7.9 os valores que podem ser escritos.

### 13.8 Editar só o `models.json` do IC-Source

Os personagens existentes não mudam. Um personagem usa o `config\models.json` da sua própria pasta.

### 13.9 Escrever `thinkingLevel` ou `together`

Nenhum dos dois é aceito; ambos são erros ao iniciar. A ferramenta de atualização não os repara; remova-os à mão.

## 14. O que o `models.json` não define

- o modelo de IA que um personagem usa (o `model` do cartão de personagem, escolhido em “Adicionar personagem”, no Heaven's Door ou no editor do Akane Chat)
- o "Modelo de IA padrão" (uma configuração do Akane Chat, guardada como `defaultModel` em `config\settings.json`; usado no lugar quando o próprio modelo de IA de um personagem não tem chave de API ou é de um provedor desativado)
- ligar/desligar a busca na web (uma configuração do cartão de personagem)
- configurações de cognição, como o número de itens do Active Context, e humano / prosthetic / android (cartão de personagem)
- a URL da API de conversa, ou um provedor desconhecido

## 15. Como pensar nele na prática

O `models.json` não é só uma lista de modelos, mas a **tabela de roteamento de modelos** de cada personagem. Os seis campos que mais importam:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

Para um modelo novo, confira primeiro que a conversa comum funciona com o raciocínio vazio e só depois aumente o raciocínio quando necessário; assim é mais fácil isolar os problemas.

Para a conversa do dia a dia, o raciocínio mais alto nem sempre é o melhor. Um turno chama modelos várias vezes (SpeechIntent → fala, ...), então o tempo de raciocínio de cada chamada se acumula ao longo da conversa. As tarefas internas leves vão para o `auxModel`, por isso um modelo rápido é uma boa escolha ali.

## 16. Referência de valores

```text
TOP LEVEL
  version: 1
  disabledProviders: anthropic | google | sakana | openai | meta | xai | mistral | deepseek | moonshot | local
  embeddingModels[]:
    id: [A-Za-z0-9._-]{1,80} (distinct)
    label: 1..120 chars
    provider: openai | openai-compatible | google | sparse | router (sparse: no size or dimensions)
    model: 1..160 chars
    size: integer 1..65536 (shown)
    dimensions: integer 1..65536 (google: required)
    apiKeyEnv: [A-Z][A-Z0-9_]{1,79}
    baseUrl: http(s) URL (google: not allowed; openai-compatible: registered when written; router: required, the router's URL)
    recallFloor: number 0..1 (absent: 0.22 for dense, 0 for sparse)
    dense: boolean (sparse only)
    denseRecallFloor: number 0..1 (sparse only; absent: 0.22)
    vision: boolean (google, openai-compatible)
    visionLimits: { maxSide?, patchSide?, maxPatches?, maxBytes? } (with vision true)
    inputFormat: qwen3-vl-embedding (openai-compatible only)

MODEL
  id: [A-Za-z0-9._-]{1,80}
  label: 1..120 chars
  provider: anthropic | google | sakana | openai | meta | xai | mistral | deepseek | moonshot | local
  apiModel: 1..160 chars
  auxModel: model id, same provider, one level
  deliberationModel: model id, same provider, one level (absent: the model itself)
  apiKeyEnv: [A-Z][A-Z0-9_]{1,79} (required except sakana and local)
  baseUrl: http(s) URL, local only (absent: not registered)
  searchUrl: http(s) URL, local only (absent: the Brave Search API key if any, else no Web search)
  imageModel: imageModels id (absent: the first image model of the same provider; none when it has none)
  custom: true (a custom AI model; its label unique)
  fallback: model ids, one level only
  selectable: true | false (default true)
  defaultCharacterModel: true | false
  maxTokens: integer 512..131072 (default 8192)
  contextWindowTokens: integer 2048..2000000 (absent: 65536 for budgeting)
  idleTimeoutSeconds: integer >= 1 (default 900)
  temperature: number 0..2, provider/model dependent
  reasoning.enabled: true | false, provider/model dependent
  reasoning.effort: none | minimal | low | medium | high | xhigh | max, provider/model dependent
  verbosity: low | medium | high, gpt-6-sol only
  capabilities: { reasoningEnabled[], efforts[], effortsWhenDisabled?, effortsWhenEnabled?, temperature, verbosity[] } (7.19; not local or router)
  embedding: ids of embeddingModels (absent: the default; []: none)
```

## 17. Por fim

"Pode ser definido", neste manual, distingue três níveis:

1. **O Yaori o aceita no `models.json`?** (a verificação ao iniciar)
2. **O Yaori realmente o coloca na requisição à API?** (como é feito o envio para cada provedor)
3. **O provedor / modelo aceita o valor?** (a especificação da própria API)

Ao adicionar ou mudar modelos, manter esses três separados facilita isolar erros de configuração.

## 18. Modelos de geração de imagens (`imageModels`)

Os modelos de geração de imagens aos quais um personagem pode pedir uma imagem dentro do seu enunciado ("Imagens PNG" no Guia do usuário). Uma lista separada dos modelos de conversa (`models`), e **opcional**. O models.json fornecido tem 23 entradas de OpenAI, Google, xAI e Meta (a tabela abaixo). Um personagem escolhe uma delas como o seu "Modelo de imagem" no editor do Heaven's Door ou na criação do Gold Experience, nas [Configurações avançadas] do modelo de IA (a linha depois do modelo de Embedding) (o `imageModel` do cartão; com "(nenhum)" ele não faz imagens). O padrão de um personagem novo é a **primeira** entrada desta lista cujo `provider` é o `provider` do seu modelo de IA (a lista fornecida tem os mais recentes primeiro; ao adicionar entradas, ponha primeiro a que você quer como padrão). Sem nenhuma entrada desse `provider` (Anthropic, Sakana), ou sem nenhuma oferecida por falta de chave, nada é escolhido. Um modelo de imagem escolhido nas [Configurações avançadas] das configurações do Akane Chat vai para `defaultImageModel` em `config/settings.json` do IC-Source, e os personagens novos começam com ele (também distribuído por "Configurações de todos os personagens"). Um ID escolhido que não está nesta lista é um erro ao iniciar daquele personagem.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Campo | Obrigatório | Tipo / intervalo | Padrão |
|---|---|---|---|
| `id` | sim | letras, dígitos, `.` `_` `-`, 1–80 caracteres, único (espaço de nomes próprio, separado do `id` dos modelos de conversa) | — |
| `label` | sim | 1–120 caracteres (o nome mostrado na tela) | — |
| `provider` | sim | `openai` / `google` / `xai` / `meta` / `local` / `router` (um modelo de imagem do roteador compatível com OpenAI; gravado pela janela do roteador) | — |
| `model` | sim | 1–160 caracteres; o nome do modelo enviado ao serviço | — |
| `apiKeyEnv` | não | `^[A-Z][A-Z0-9_]{1,79}$`; para local, é enviado como token Bearer só quando escrito | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local nenhum |
| `baseUrl` | obrigatório para local e router, não permitido para google | a URL `/v1` compatível com OpenAI (http ou https; uma `/` final é removida) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | não | `WIDTHxHEIGHT` (cada um 64–2048, por ex. `1024x1024`; dentro da área de `bestSize` quando definido, cada um 64–4096) | `1024x1024` |
| `bestSize` | não (só `local`) | `WIDTHxHEIGHT` (cada um 64–4096): o tamanho em que o seu modelo é melhor (o que o servidor de imagens informa em `/health`, preenchido por "Verificar a conexão" na tela de configurações; pode ser escrito à mão). O maior tamanho desenhado; as telas de configurações não oferecem maiores | nenhum (cada lado até 2048) |
| `promptStyle` | não | `danbooru-tags` (ele lê tags Danbooru em inglês) ou `tags-and-text` (tags e frases); o personagem escreve a descrição da imagem assim (para os modelos do catálogo do servidor de imagens, "Verificar a conexão" o preenche) | (nenhum: frases) |
| `comment` | não | Quando usar o modelo ("para imagens em estilo anime", "para fotografias" e semelhantes). Uma linha, no máximo 200 caracteres. Quando um personagem desenha, ele escolhe por isto entre o modelo de imagem e os fallbacks de imagem do seu modelo de IA (escrito nas [Configurações avançadas] do modelo de imagem) | (nenhum: escolhido pelo nome do modelo) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | não | inteiro de 1 ou mais, sem limite superior; a espera mais longa por uma imagem | 1800 (local: 7200) |
| `pricing` | não | dólares americanos por 1M tokens (`usdPer1MTokens`: texto na entrada, imagem na saída; "pricing" abaixo), para o custo no CSV de uso do AI Model Activity (nenhum para a xAI e Meta, cobrada por imagem) | nenhum (sem custo) |
| `referenceStrength` | não (só `local`) | acima de 0, no máximo 1: quanto uma imagem de referência desenhada por cima é redesenhada (o `strength` do servidor de imagens; não para um modelo de nuvem) | nenhum (o 0.7 próprio do servidor de imagens) |
| `drawing` | não (só `local`) | como ele desenha (a parte do servidor de imagens nas [Configurações avançadas] do modelo de IA): `steps` (1–150), `cfgScale` (0–30), `seed` (um número inteiro, 0 ou mais; ausente: uma imagem diferente a cada vez), `negativePrompt` (de qualquer comprimento). Cada um é opcional; ausente: o do próprio servidor de imagens. [🎨] de um chat os muda para uma imagem | nenhum |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Nome | provider | Nome do modelo enviado |
|---|---|---|---|
| `gpt-image-2.6-sunburst` | OpenAI GPT Image 2.6 Sunburst (qualidade) | openai | `gpt-image-2.6-sunburst` |
| `gpt-image-2.6-sunburst-moderation-low` | OpenAI GPT Image 2.6 Sunburst (quality, moderation low) | openai | `gpt-image-2.6-sunburst` |
| `gpt-image-2.6-flare` | OpenAI GPT Image 2.6 Flare (rápido) | openai | `gpt-image-2.6-flare` |
| `gpt-image-2.6-flare-moderation-low` | OpenAI GPT Image 2.6 Flare (fast, moderation low) | openai | `gpt-image-2.6-flare` |
| `gpt-image-2.5-sunburst` | OpenAI GPT Image 2.5 Sunburst | openai | `gpt-image-2.5-sunburst` |
| `gpt-image-2.5-sunburst-moderation-low` | OpenAI GPT Image 2.5 Sunburst (moderation low) | openai | `gpt-image-2.5-sunburst` |
| `gpt-image-2.5-flare` | OpenAI GPT Image 2.5 Flare | openai | `gpt-image-2.5-flare` |
| `gpt-image-2.5-flare-moderation-low` | OpenAI GPT Image 2.5 Flare (moderation low) | openai | `gpt-image-2.5-flare` |
| `gpt-image-2` | OpenAI GPT Image 2 | openai | `gpt-image-2` |
| `gpt-image-2-moderation-low` | OpenAI GPT Image 2 (moderation low) | openai | `gpt-image-2` |
| `gpt-image-1.5` | OpenAI GPT Image 1.5 | openai | `gpt-image-1.5` |
| `gpt-image-1.5-moderation-low` | OpenAI GPT Image 1.5 (moderation low) | openai | `gpt-image-1.5` |
| `gpt-image-1-mini` | OpenAI GPT Image 1 mini (baixo custo) | openai | `gpt-image-1-mini` |
| `gpt-image-1-mini-moderation-low` | OpenAI GPT Image 1 mini (low cost, moderation low) | openai | `gpt-image-1-mini` |
| `chatgpt-image-latest` | OpenAI ChatGPT Image (mais recente) | openai | `chatgpt-image-latest` |
| `gemini-nano-banana-3` | Google Nano Banana 3 (o mais novo) | google | `gemini-nano-banana-3` |
| `gemini-nano-banana-2.1` | Google Nano Banana 2.1 | google | `gemini-nano-banana-2.1` |
| `gemini-3.1-flash-image` | Google Nano Banana 2 (Gemini 3.1 Flash Image) | google | `gemini-3.1-flash-image` |
| `gemini-3.1-flash-lite-image` | Google Nano Banana 2 Lite (o mais rápido e mais barato) | google | `gemini-3.1-flash-lite-image` |
| `gemini-3-pro-image` | Google Nano Banana Pro (Gemini 3 Pro Image) | google | `gemini-3-pro-image` |
| `gemini-2.5-flash-image` | Google Nano Banana (Gemini 2.5 Flash Image, legado) | google | `gemini-2.5-flash-image` |
| `grok-imagine-image-2.0` | xAI Grok Imagine Image 2.0 | xai | `grok-imagine-image-2.0` |
| `muse-image-2.0` | Meta Muse Image 2 | meta | `muse-image-2.0` |

Todos têm `size` `1024x1024` e `timeoutSeconds` 1800. Como nos modelos de conversa, **só são oferecidas as entradas cuja chave de API está no `.env` (ou no ambiente)** (um provedor em `disabledProviders` não é; um local precisa do seu `baseUrl`).

Como é chamado (`src/image-generation.ts`):
- `openai` e `local`: `POST {baseUrl}/images/generations` (o formato da Images API da OpenAI: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; um local recebe junto `response_format: "b64_json"`). O `data[0].b64_json` da resposta é tomado como o PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: a Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, cabeçalho `x-goog-api-key`). O `output_image.data` da resposta é tomado como o PNG. `size` é enviado como uma proporção (a mais próxima de 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 e assim por diante) e uma resolução (`1K` até um lado maior de 1024, `2K` acima disso).
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). A xAI responde com um JPEG, que o próprio produto decodifica em um PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: `POST {baseUrl}/images/generations` da OpenAI (`/images/edits` com imagens de referência) no `baseUrl` da entrada, a URL do roteador, com a chave daquele roteador (o `apiKeyEnv` da entrada; `ROUTER_API_KEY` do primeiro roteador). Um dos modelos de imagem GPT da OpenAI (um nome com `gpt-image` ou `chatgpt-image`, também depois de um prefixo como em `openai/gpt-image-2`) recebe `output_format: "png"`, qualquer outro modelo `response_format: "b64_json"` (pedido para responder em base64; uma imagem respondida como link não é lida). Sem `bestSize`, `referenceStrength` nem `drawing`. Verificado e salvo na janela do roteador (Guia do usuário, "Roteador compatível com OpenAI").
- Imagens de referência (as passadas a um personagem especializado em gerar imagens e as que um personagem passa; até 3, PNG ou JPEG): `openai` e `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` com `size` `auto`, `local` sem `size`: o servidor de imagens desenha no formato da primeira imagem). `google`: depois do texto de `input`, `{ type: "image", mime_type, data }` por imagem, sem `aspect_ratio` (o formato da primeira imagem). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` para uma, `images` para mais; sem `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- Uma resposta que não é nem PNG nem JPEG, um JPEG que não pode ser lido, uma espera além de `timeoutSeconds` (para um servidor de imagens local, quando nada progrediu por esse tempo; a espera na fila dele não é contada e uma imagem cujos passos continuam não é cortada; um servidor que parou ou não pode ser alcançado encerra a chamada sem esperar esse tempo todo) e um erro HTTP são falha daquela imagem (o enunciado é dito sem ela e o log do processo recebe `image.failed`; nenhum outro modelo é tentado). A chave de API é lida do `.env` na mesma ordem que para os modelos de conversa (`apiKeyEnv`).
- Um PNG gerado leva uma nota de que um modelo de imagem o fez (tEXt `Software` e `Comment`).

A configuração de um servidor de imagens local é descrita em "Preparar os servidores locais" no Guia do usuário ("Adicionar modelos de IA locais"). Um servidor já configurado é registrado no Yaori, como os outros LLMs locais, nas **[Configurações avançadas] do modelo de IA** (as [Configurações avançadas] das configurações gravam este arquivo do IC-Source; "Editar" de um personagem e o Heaven's Door gravam um pedido aplicado no próximo início daquele personagem). Abaixo do modelo de Embedding, em "Servidor de imagens (local)": digite a URL (`http://<server>:8070/v1`) e pressione Verificar a conexão, que preenche o nome do modelo (o tamanho é digitado, até o tamanho em que o modelo é melhor, `bestSize`). Escrever uma entrada `local` neste arquivo à mão também funciona. A URL do servidor de imagens de um PC com o balanceador de carga é `http://<server>:11434/yaori-images/v1` (pelo balanceador de carga); [Verificar a conexão] em "Adicionar modelos de IA locais" informa a que serve para o PC.

## pricing

`pricing` é do produto (o usuário não o edita). Uma atualização define o `pricing` de uma entrada de mesmo ID de um models.json instalado como o do produto (o resto da entrada continua sendo do usuário). Uma lista de preços fornecida termina com um período com preço e sem fim (uma promoção sozinha não deixa preço quando termina; um teste vigia isso). Um preço cujos períodos terminaram todos mostra o seu último preço nas listas suspensas.

O preço mostrado nas listas suspensas de modelos de IA. Escreva um ou os dois (qualquer outro nome impede o início).

- `usdPer1MTokens`: pagamento por uso, dólares americanos por 1M tokens. Um array de períodos (1 a 8). Cada período tem `input` e `output` (números de 0 ou mais; os dois ou nenhum) e `until` (quando o período termina; ISO 8601). Só o último período não tem `until`. É mostrado o primeiro período que inclui o agora. Um período sem `input` e `output` não mostra preço (por ex. uma promoção cobrada pelo preço do modelo subjacente).
- `subscriptionUsdPerMonth`: uma tarifa fixa (assinatura), a faixa mensal `[least, most]` (dólares americanos, least ≤ most).
- `usdPerImage` (um modelo de imagem): o preço por imagem, `[least, most]` dólares americanos (conforme a qualidade; por ex. xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

Exemplo: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Uma lista suspensa mostra "nome - Entrada $x / Saída $y" (pagamento por uso) ou "nome - Mensal $a – $b" (uma tarifa fixa); um modelo sem preço mostra "nome - Preço desconhecido", e os de um roteador e os locais só o nome (os dois contratos da Sakana: "nome - Pagamento por uso", "nome - Assinatura mensal"). `imageModels` e `embeddingModels` também aceitam `pricing` (só `usdPer1MTokens`): não mostrado nas listas suspensas, usado para `paygCostUsd` no CSV de uso do AI Model Activity (o modelo de uma tarifa fixa é cobrado como o modelo de pagamento por uso do mesmo fabricante e nome).

## visionLimits

A maior imagem passada a um modelo que vê imagens (`vision: true`). Uma imagem maior é reduzida por inteiro, mantendo a sua forma (nunca recortada; pela média de área, então linhas finas e letras pequenas permanecem). Uma imagem dentro dos limites é passada como os bytes que foram enviados. Escreva um ou mais.

- `maxSide`: o lado mais longo (pixels, 64 a 65535).
- `patchSide` e `maxPatches`: o máximo de quadrados de `patchSide` pixels que cobrem a imagem (⌈largura/patchSide⌉ × ⌈altura/patchSide⌉). Escritos juntos (1 a 1024, 1 a 10000000).
- `maxBytes`: o máximo de bytes do arquivo PNG (65536 a 1000000000). Onde um fabricante limita o texto base64, escreva 3/4 dele.

Valores incluídos (conferidos na documentação de cada fabricante em 2026-11-14): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 e Sonnet 4.6, de resolução padrão, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.

# Manual de configuración de `models.json`

Se aplica a: Yaori (nombre provisional), antes AkaneChat, v0.9.104.3

## 0. Antes de empezar: use las pantallas

> **La configuración básica se puede hacer en las pantallas del producto (1.1). Recomendamos configurarlo allí.**
>
> **Un valor incorrecto en `models.json` puede hacer que el producto no se inicie por un error (por ejemplo, ese personaje no se inicia).**

Este documento describe qué se puede configurar en `config\models.json`, qué valores acepta Yaori, qué parámetros se envían realmente a cada proveedor y modelo, y cómo se resuelven el respaldo (fallback) y las claves de API.

> Importante: que `models.json` acepte un valor no significa que la API lo acepte. Los ajustes comunes son un superconjunto de varios proveedores, así que compruebe siempre los límites de cada proveedor y modelo.

## 1. Dónde está el archivo y cuándo se aplican los cambios

**Cada personaje** tiene el suyo (no es un ajuste de Akane Chat).

| Archivo | Función |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | lo que ese personaje usa realmente |
| `independent-character-source\config\models.json` (IC-Source) | la plantilla de los personajes nuevos; el "Modelo de IA predeterminado" de Akane Chat también se elige de aquí |

- El personaje lo lee al iniciarse. Después de editarlo, **reinicie ese personaje** (también sirve `stop-all.cmd` → `start-all.cmd`).
- Para cambiar todos los personajes por igual, edite IC-Source y cada uno de los personajes.
- El archivo se comprueba de forma estricta. Un campo desconocido o un valor fuera de rango impide que ese personaje se inicie (el error aparece en `console.txt` y en "Errores recientes").
- La herramienta de actualización (deploy) combina el `models.json` de la versión con el suyo, conservando los valores instalados y los modelos que usted añadió.
  - La lista `models`: para un modelo que la versión también incluye, sus valores y las claves que usted añadió a ese modelo (por ejemplo `temperature`) se conservan tal cual, y solo se añaden las claves nuevas de la versión; no se quita ni se sustituye nada. Los modelos que usted añadió se conservan. Los modelos nuevos de la versión se añaden (aparecen modelos de IA nuevos con frecuencia, así que cada versión incluye un `models.json` con los modelos nuevos).
  - Todo lo que no es la lista `models` (`disabledProviders`, los embeddings, etc.): las claves que la versión ya no tiene se quitan y las nuevas se añaden. Después de combinar no hay reparación ni se reescriben los valores incluidos que cambiaron. Si quedan proveedores, campos o modelos que la versión ya no admite, la actualización se detiene antes de reemplazar los programas y muestra el motivo (no se cambia nada); corrija `models.json` y vuelva a actualizar.

### 1.1 Editar en pantalla

Editarlo a mano puede impedir que un personaje se inicie, por eso la configuración de Akane Chat puede editarlo.

- **Configuración avanzada** junto a "Modelo de IA predeterminado": edita la entrada del modelo de IA predeterminado en IC-Source (la plantilla de los personajes nuevos). "Aplicar a todos los personajes" entrega además estos ajustes a todos los personajes, que los usan **a partir de su siguiente inicio**.
- Se puede editar: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Solo se ofrecen los valores que el modelo admite (las reglas de 5. a 8.) y que realmente se envían.** Solo se guarda cuando el archivo entero pasa la misma comprobación que el inicio de un personaje (si no, se muestra el motivo y el archivo no cambia).
- **Configuración avanzada** en "Editar" del personaje en Akane Chat: edita la entrada del modelo seleccionado en el `models.json` propio de ese personaje. El propio personaje la guarda, y se usa **a partir de su siguiente inicio** (mientras está en marcha no escribe `models.json`; los ajustes esperan en `character-pending-model-entry.json` de su carpeta; pueden esperar varios modelos, que se comprueban y aplican juntos en el siguiente inicio).
- **Configuración avanzada del modelo Aux**: el botón a la derecha del modelo Aux del cuadro de diálogo edita también la entrada de ese modelo Aux. Los modelos que no pueden ser el modelo de IA de un personaje (`selectable: false`) se pueden elegir como modelo Aux. "Aplicar a todos los personajes" del modelo de IA predeterminado reparte con él los ajustes del modelo Aux.
- **Configuración avanzada** en el editor de Heaven's Door: igual que "Editar" del personaje en Akane Chat (para un personaje convertido en libro, lo guardado va a la solicitud que se aplica en su siguiente inicio; Heaven's Door no escribe `models.json`).
- **Configuración avanzada** en Añadir personaje: parte de los ajustes de la plantilla (IC-Source); los ajustes guardados los conserva la pantalla y van con la creación (se colocan como solicitud del personaje nuevo y se aplican en su primer inicio). El `models.json` de la plantilla no cambia.

## 2. Estructura general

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
| `version` | número | solo `1` |
| `disabledProviders` | string[] | proveedores desactivados por completo (opcional) |
| `embeddingModels` | object[] | la lista de modelos de Embedding (obligatorio; → 9.) |
| `imageModels` | object[] | la lista de modelos de generación de imágenes (opcional; → 18.) |
| `models` | object[] | los modelos usados para conversar |

## 3. `disabledProviders`

Se aceptan estos once valores (`local` es el LLM local, `router` el enrutador compatible con OpenAI).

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

Ejemplo:

```json
"disabledProviders": ["sakana", "xai"]
```

Los modelos de un proveedor desactivado:

- no se ofrecen como modelo de IA de un personaje ni como "Modelo de IA predeterminado" de Akane Chat;
- se excluyen del respaldo de la conversación y de la cognición interna (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...);
- se omiten antes de cualquier solicitud, así que no hay espera.

Las definiciones de los modelos se mantienen.

## 4. Campos del modelo

Solo se aceptan estos 25 campos. Cualquier otro campo (incluido `thinkingLevel`) es un error.

| Campo | Obligatorio | Tipo / rango | Predeterminado |
|---|---|---|---|
| `id` | sí | 1–80 letras, dígitos, `.` `_` `-`; único | — |
| `label` | sí | 1–120 caracteres | — |
| `provider` | sí | uno de los ocho de 3. | — |
| `apiModel` | sí | 1–160 caracteres | — |
| `auxModel` | sí | el `id` de un modelo del mismo proveedor | — |
| `deliberationModel` | no | el `id` de un modelo del mismo proveedor (el modelo que escribe la respuesta tras el consejo interior; un solo nivel; → 4.5; los modelos de IA incluidos de OpenAI, Anthropic, Meta, xAI y DeepSeek indican el modelo superior de su fabricante) | el propio modelo de IA |
| `apiKeyEnv` | sí, salvo Sakana y local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (también se llama sin ella) |
| `fallback` | sí | array de `id` de modelos (puede estar vacío) | — |
| `selectable` | no | true / false | true |
| `defaultCharacterModel` | no | true / false | ninguno |
| `maxTokens` | no | entero 512–131072 | 8192 |
| `contextWindowTokens` | no | entero 2048–2000000 | 65536 para el presupuesto |
| `vision` | no | solo `true`. El modelo ve imágenes: se le dan los PNG más recientes del USER (para un modelo de cualquier proveedor; usted comprueba si el modelo maneja imágenes y lo escribe; activado en los modelos incluidos que leen imágenes (todos los de Sakana y Muse Spark 1.2 y 1.3 incluidos), se cambia con "Ver imágenes (vision)" en la Configuración avanzada) | ninguno (no ve) |
| `visionLimits` | no | la imagen más grande que se da ("visionLimits" más abajo); no se usa mientras `vision` está desactivado | ninguno (la imagen va tal cual; el decodificador tampoco tiene límite) |
| `idleTimeoutSeconds` | no | entero de 1 o más, sin límite superior | 900 |
| `temperature` | no | número 0–2 | ninguno |
| `reasoning` | no | `{ "enabled": bool, "effort": … }` | ninguno |
| `verbosity` | no | low / medium / high (solo GPT 6 Sol) | ninguno |
| `embedding` | no | array de `id` de `embeddingModels` (→ 9.; los modelos de OpenAI y Google AI incluidos nombran el de 1536 de su fabricante junto a `auxModel`; los demás lo omiten, y su predeterminado depende de las claves y de los servidores locales registrados) | el predeterminado (9.) |
| `baseUrl` | solo local, no | la URL /v1 de un servidor compatible con OpenAI (→ 7.15) | ninguno (no registrado) |
| `searchUrl` | solo local, no | la URL de SearXNG para la búsqueda web (→ 7.15) | ninguno (con la clave de API "Brave Search" busca con ella; si no, no hay búsqueda) |
| `imageModel` | no | un `id` de `imageModels` (el modelo de imagen del conjunto de este modelo de IA; los modelos de IA de OpenAI, Google y xAI incluidos nombran el primero de su fabricante, junto a `auxModel`) | el primero de `imageModels` con el mismo `provider` (local: el primer servidor de imágenes local; ninguno: no dibuja) |
| `pricing` | no | el precio que se muestra en las listas desplegables ("pricing" más abajo). Sin él se muestra "Precio desconocido" |
| `capabilities` | no | lo que acepta el modelo (niveles de razonamiento, razonamiento activado o no, `temperature`, `verbosity`); si se escribe, se usa en lugar de la tabla propia del producto (→ 7.19) | ninguno (la tabla del producto) |
| `imageFallback` | no | un array de `id` de `imageModels` (los modelos de imagen que se prueban de arriba abajo cuando el modelo de imagen no puede dibujar; cada `id` una vez; un array vacío significa sin respaldo; uno en la nube sin su clave de API, o uno local sin su URL, se omite; quitar un servidor de imágenes local lo deja fuera del array) | el orden predeterminado: todos los servidores de imágenes locales (en el orden de `imageModels`) y después el primero (el más reciente) de `imageModels` de OpenAI, Google, xAI y Meta |
| `custom` | no | `true` (nada más). Un modelo de IA personalizado guardado con otro nombre en la Configuración avanzada; su `label` no es el de otro modelo de IA; se puede borrar | ninguno |

### 4.1 `id`

El ID de modelo propio de Yaori. Lo usan el `model` de la tarjeta de personaje, `fallback`, `auxModel`, el "Modelo de IA predeterminado", los registros y AI Model Activity.

`id` no es el nombre de modelo que se envía a la API: `"id": "namazu"` con `"apiModel": "sakana-namazu"` es válido. El mismo `apiModel` puede registrarse con varios `id` (por ejemplo, el mismo Fugu como `fugu` para la clave de API de suscripción y `fugu-payg` para la clave de API de pago por uso).

Si cambia un `id`, cambie también el `model` de las tarjetas de personaje y los `fallback` y `auxModel` de los demás modelos que lo mencionan.

### 4.2 `label`

El nombre que se muestra en las pantallas y en los registros. No afecta a la API. Varios modelos pueden compartir etiqueta.

### 4.3 `provider`

Qué mecanismo de API se usa. No es solo una etiqueta: decide el endpoint, el formato de la solicitud, el nombre estándar de la clave de API, cómo se envía el razonamiento y cómo funciona la búsqueda web.

Por eso `models.json` por sí solo no puede añadir un proveedor desconocido ni un endpoint (URL) cualquiera.

| provider | Endpoint |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` al buscar en la web) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (un LLM local; la URL es el `baseUrl` de la entrada; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (un enrutador compatible con OpenAI; la URL es el `baseUrl` de la entrada (el del enrutador), la clave la de ese enrutador (el primero `ROUTER_API_KEY`, el segundo `ROUTER_2_API_KEY` …: el `apiKeyEnv` de la entrada); la ventana "Enrutador compatible con OpenAI" de "Claves de API / configuración del LLM local" escribe un modelo de IA personalizado por cada modelo marcado; sin `searchUrl`) |

### 4.4 `apiModel`

El ID de modelo que se envía realmente a la API del proveedor.

```text
id       = nombre propio de Yaori
apiModel = el nombre real del modelo que se envía a la API
```

Un ID de modelo oficial incorrecto da `404 Model not found` o algo parecido aunque la clave de API sea correcta. Al añadir un modelo, compruebe el ID real del modelo de la API en la lista de modelos del proveedor.

### 4.5 `auxModel`

El `id` del modelo Aux para la cognición interna ligera. Estas tareas usan el `auxModel`, no el modelo de IA:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- Debe ser un modelo **del mismo proveedor** (si no, es un error). Un modelo puede nombrarse a sí mismo.
- Solo se sigue un nivel (no se usa el `auxModel` del propio `auxModel`).
- La ruta del modelo Aux es el `fallback` propio del modelo Aux.

### 4.6 `apiKeyEnv`

La variable de entorno que este modelo prefiere para su clave de API. Primero una letra mayúscula y después letras mayúsculas, dígitos y `_` (2–80 caracteres).

| provider | Variable estándar |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (suscripción) / `NAMAZU_API_KEY` (pago por uso) |
| `router` | `ROUTER_API_KEY` (las entradas que escribe la ventana lo nombran en `apiKeyEnv`; las de los enrutadores siguientes son `ROUTER_2_API_KEY` …, y la clave de un modelo de un enrutador se busca solo con ese nombre: nunca se usa la clave de otro enrutador) |

Las claves de API escritas en "Claves de API" del menú de Akane Chat se escriben en el `.env` de IC-Source y de cada personaje. Sakana tiene dos entradas: suscripción (`SAKANA_API_KEY`) y pago por uso (`NAMAZU_API_KEY`).

El **orden de búsqueda** es el de "Configuración de las claves de API" de la Guía de uso (solo estos cuatro pasos): 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_el nombre estándar → 4. el nombre estándar (cada nombre una vez). Para un personaje con el ID `chara-1` (el ID se pasa a mayúsculas y `-` se convierte en `_`):

Cuando `apiKeyEnv` es distinto del nombre estándar (por ejemplo `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

Cuando `apiKeyEnv` es el propio nombre estándar, o se omite (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**La clave de API de pago por uso de Sakana es independiente**: con `"provider": "sakana"` y `"apiKeyEnv": "NAMAZU_API_KEY"`, el nombre estándar también es `NAMAZU_API_KEY`, así que solo se buscan `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY`, y la `SAKANA_API_KEY` de suscripción **nunca** se usa (así no se cobra nada al otro contrato). Para cualquier otro `apiKeyEnv` de Sakana, el nombre estándar es `SAKANA_API_KEY`.

Solo Sakana puede omitir `apiKeyEnv` (`SAKANA_API_KEY`). Omitirlo en otro proveedor es un error en el personaje, en el "Modelo de IA predeterminado" de Akane Chat, en Heaven's Door y en Añadir personaje por igual (el nombre no se deduce del proveedor). Un valor vacío y `PASTE_KEY_HERE` no se consideran claves.

Un modelo sin clave de API utilizable no envía ninguna solicitud y pasa de inmediato al siguiente respaldo.

### 4.7 `fallback`

Los modelos que se usan en su lugar cuando el primero no se puede usar, por orden de preferencia.

**El respaldo tiene un solo nivel.** Si el `fallback` de A tiene B y el de B tiene C, un personaje que usa A nunca llega a C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Cada ID debe existir en `models`.
- Un ID escrito más de una vez se prueba tantas veces como aparece, en el orden escrito (las repeticiones no se unen). Escribir varias veces seguidas un modelo que falla a menudo lo prueba unas cuantas veces antes de pasar al siguiente (Gemini puede fallar tres veces y responder al cuarto o quinto intento).
- Un modelo del que el servicio de IA no permite ningún uso gratuito con su clave de API pasa al final del orden durante más o menos una hora. Si es el primer modelo y su `auxModel` está en `fallback`, se prueba primero el `auxModel`.
- Los modelos con `selectable: false` pueden ser destinos del respaldo.
- Los modelos de `disabledProviders` se quitan antes de enviar.
- Escribir el propio primer modelo lo vuelve a probar dentro de la ruta (en la práctica, un reintento).

Los motivos principales para pasar al siguiente:

- no hay clave de API
- fallo de red; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- el límite de tiempo sin datos (`idleTimeoutSeconds`)
- una respuesta rota o vacía (primero se reintenta hasta tres veces con el mismo modelo; una vez con Gemini)

Un bloqueo por la política de seguridad de un proveedor (HTTP 451 y similares) no se esquiva con otro modelo en la conversación. Solo el procesamiento interno que nunca se convierte en habla, como la generación de recuerdos, pasa al siguiente modelo.

### 4.8 `selectable`

Si el modelo se ofrece como modelo de IA de un personaje ("Añadir personaje", Heaven's Door, el editor de Akane Chat) y como "Modelo de IA predeterminado". Si se omite, es `true`.

Las listas desplegables siguen el orden de `models` (no el de los nombres). El models.json incluido está en ese orden (por fabricante, los más nuevos y potentes primero), y las entradas que no se ofrecen junto a las de su familia. Un modelo de IA personalizado creado en la Configuración avanzada va justo después de aquel del que se creó (el primero no personalizado con el mismo `provider`, `apiModel` y `apiKeyEnv`), en el orden de creación. También se ofrece `fugu-ultra` (Sakana Fugu Ultra).

`false` no desactiva el modelo: puede seguir siendo destino de respaldo, un `auxModel` y el modelo de los personajes que ya lo usan.

Un modelo se ofrece cuando se cumple todo esto:

1. `selectable` no es `false`
2. su proveedor no está en `disabledProviders`
3. ese personaje (o IC-Source) tiene una clave de API utilizable para él

### 4.9 `defaultCharacterModel` (nuevo)

Marca el modelo de IA inicial de los personajes nuevos.

- Cuando el ajuste "Modelo de IA predeterminado" de Akane Chat está elegido y se puede usar, ese es el modelo inicial.
- Si no, entre los modelos utilizables se elige el proveedor que aparece primero en `models.json`, y su primer modelo con `defaultCharacterModel: true` (o, si no hay, su primer modelo) es el modelo inicial.

Varios modelos pueden tener `true` (decide su orden).

Las marcas incluidas: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), para Sakana Fugu Max (`fugu-max`, suscripción) y Fugu Max (`fugu-max-payg`, pago por uso), XAI Grok 4.7 (`grok-4.7`): una por clave de API. Al añadir un personaje se elige entre los modelos de la primera clave encontrada (con solo la clave de pago por uso de Sakana: Fugu Max). Una actualización no cambia las marcas de un models.json instalado.

### 4.10 `maxTokens`

El máximo de tokens de salida de una generación. Entero 512–131072, predeterminado 8192. En un modelo con `contextWindowTokens`, se rechaza un valor que, sumándole 1024, alcance `contextWindowTokens` (no quedaría sitio para la entrada).

No es la ventana de contexto. Un valor por encima del límite real del proveedor no puede superar ese límite.

Valores incluidos (por proveedor, porque los modelos que cuentan el pensamiento en la salida pueden cortarse a mitad de respuesta con 8192):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 y 4.7: 16384; la entrada ligera de AuxModel claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

Los valores de su propio `models.json` se quedan como están (los datos de los usuarios de 0.8 solo cambian mediante la herramienta de migración).

### 4.11 `contextWindowTokens`

La ventana de contexto del modelo, que se usa para decidir cuánta entrada (tarjeta de personaje, Active Context, Recent Episodic, LongMemory, conocimientos, conversación) mete Yaori. No se envía a la API. Entero 2048–2000000.

- Si se omite, se suponen **65536** tokens para el presupuesto.
- El presupuesto de entrada es el menor entre "el 80 % del límite" y "límite − límite de salida − 1024" del modelo más pequeño de la ruta.
- Por eso un valor mayor que el real puede desbordar la entrada en un modelo de respaldo. Si se supera el presupuesto de entrada, el personaje sigue hablando sin error: la tarjeta de personaje, las reglas, la Identidad adquirida, la persona a quien se habla y el último mensaje se dan siempre completos; la conversación y los recuerdos, hasta donde quepan; y un recuerdo que no cabe se deja fuera entero, registro a registro ("El habla del personaje con un LLM local" en la Guía de uso). Un valor demasiado pequeño deja menos sitio para los recuerdos.

### 4.12 `idleTimeoutSeconds`

Cuántos segundos se espera mientras no llega nada de la API. Entero de 1 o más, sin límite superior, predeterminado 900 (un valor mayor que los 2147483 s de un temporizador espera ese tiempo). El valor incluido es 900 s (Sakana Fugu Ultra 1800 s). El dinero y la energía de una llamada abandonada se desperdician, así que no lo haga demasiado corto.

Se reinicia cada vez que llegan datos, así que es **el límite del silencio**, no el de toda la solicitud. Los modelos que piensan mucho tiempo agotan el tiempo con facilidad si es demasiado corto.

Para un modelo de IA local (`provider` `local`) no se cuenta el tiempo que una solicitud espera en la cola del balanceador de carga, y un servidor que se ha detenido o no se puede alcanzar termina la llamada sin esperar tanto (cuando no llega nada durante 15 s se pregunta al servidor, y tres preguntas seguidas sin respuesta en 5 s la terminan; unos 40 s como mínimo). El límite propio de 10 minutos del balanceador de carga no se aplica a la llamada de un personaje, así que un valor mayor que 600 s se usa tal como está.

## 5. `temperature`

```json
"temperature": 1
```

Se puede escribir un número de 0 a 2, pero **poder escribirlo y que se envíe son cosas distintas.**

| Proveedor / modelo | `temperature` |
|---|---|
| Meta (Muse Spark) | se envía |
| GPT 6 Sol | solo se envía cuando el razonamiento está desactivado en la práctica (`effort: none`) |
| GPT 6.1 Sol | error |
| Otros de OpenAI | no se envía |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | error |
| Otros de Anthropic | no se envía |
| Grok 4.3, Grok 4.7 | error |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | error |
| Sakana | no se envía |
| Gemini | no se envía |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

Ambos son opcionales. `"reasoning": {}` equivale a omitir `reasoning` (nada especificado).

- `enabled`: true / false
- `effort`: uno de los siete valores `none` `minimal` `low` `medium` `high` `xhigh` `max`

**No todos los modelos aceptan los siete.** Véase 7.

## 7. Razonamiento por modelo

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (no `minimal`)
- `enabled: false` se envía como `effort: none`. `enabled: true` sin `effort` es `medium`. Sin `reasoning`, se aplica el predeterminado del proveedor (medium).
- `{ "enabled": false, "effort": "high" }` y `{ "enabled": true, "effort": "none" }` son errores.
- `temperature` solo se envía con `effort: none`.
- `verbosity` solo funciona en este modelo (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (no `none` ni `minimal`)
- `enabled: false` y `temperature` son errores.

### 7.3 Otros de OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) y GPT 6 Astra solo aceptan `effort` `low` `medium` `high` `xhigh` `max` (`none` y `minimal` son errores); `temperature` y `enabled` son errores.

Se pueden escribir los siete valores, pero solo se envía `effort`, como `"reasoning": { "effort": "..." }`. `enabled` no se usa. Que el modelo acepte el valor depende del modelo.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- El pensamiento está siempre activado. `enabled: false` y `temperature` son errores.
- `enabled: true` se envía como el pensamiento adaptativo de Anthropic, y `effort` como `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` es un error.
- Con `enabled: false` se usa el pensamiento `between_tools`, y solo se permiten `low` `medium` `high` (`xhigh` y `max` son errores).

### 7.6 Otros de Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` se envía como `thinking.type` (true: `adaptive`, false: `disabled`) y `effort` como `output_config.effort`. El proveedor puede rechazar una combinación que el modelo no admite. Al iniciarse se comprueba lo siguiente, según las especificaciones oficiales:

- Claude Fable 5.2 (incluido), Fable 5.1, Fable 5: el pensamiento adaptativo está siempre activado, así que `enabled: false` es un error. `effort` es `low` `medium` `high` `xhigh` `max`. `temperature` es un error.
- Claude Opus 5: `enabled: false` es un error con `effort` `xhigh` o `max` (la API devuelve 400 para esa combinación).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): no está en el `models.json` incluido (su retirada oficial es el 2026-10-15 o después). Si lo escribe en su propio `models.json`, se comprueba así: un modelo de pensamiento extendido manual (`thinking.type: "enabled"` con `budget_tokens`), no adaptativo y sin `output_config.effort`. No hay presupuesto de pensamiento implementado, así que `enabled: true` y `effort` son errores (`enabled: false` u omitido). Su ventana de contexto es de 200K.
- La entrada ligera de Claude Opus 4.8 `claude-opus-4-8-aux` (el `auxModel` de Claude 4.x en lugar de Claude Haiku 4.5): el mismo `apiModel` que el `claude-opus-4-8` normal, `selectable: false` (no se ofrece como modelo de un personaje; la exclusión es `selectable` en `models.json`, no código), `maxTokens` 8192 y `"reasoning": { "enabled": false, "effort": "low" }` (pensamiento desactivado, el esfuerzo más bajo). Es el `auxModel` de `claude-opus-4-8` y `claude-opus-4-7` y el primer `fallback` de `claude-haiku-5-5`. Tiene el precio de Opus 4.8 ($5 / $25 por MTok), así que el trabajo interno cuesta más que con Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: solo `high` `xhigh` `max` (oficiales: `high` y `xhigh`; `max` se acepta y se trata como `xhigh`; todos los Fugu se comprueban igual)
- Solo se envía `"reasoning": { "effort": "..." }`. No hay `enabled`; escribirlo es un error.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- El pensamiento está activado de forma predeterminada. Se cambia con `enabled` (true / false), que se envía como `"chat_template_kwargs": { "thinking": true|false }`. `effort` no está en la especificación oficial, así que escribirlo es un error.
- `max_output_tokens` (`maxTokens`) incluye los tokens de pensamiento (el predeterminado oficial es 65 536). El `maxTokens` incluido es 32768 (4.10).
- La ventana de contexto es de 256K (el `contextWindowTokens` incluido es 256000).
- Conversaciones continuadas: la especificación oficial dice que la API no guarda estado y que el `output` de la respuesta anterior (incluido el `namazu_encrypted_content` de una búsqueda web ejecutada) se añade sin cambios al `input` de la siguiente solicitud. Para el habla (la intervención y la reescritura del borrador; no SpeechIntent ni la generación de recuerdos), el personaje guarda en memoria el último `output` completado del chat y lo pone delante del `input` de la siguiente solicitud de habla. Solo se guarda la última respuesta de cada chat, solo para el mismo `apiModel` y solo mientras el proceso del personaje está en marcha (no se escribe nada en un archivo; la primera intervención después de un reinicio empieza sin ella). Una solicitud fallida descarta la salida guardada y la siguiente solicitud empieza limpia. Se guardan como máximo 64 chats (primero se descarta el más antiguo) y una entrada ocupa como máximo 2 MiB (por encima se registra y no se reproduce). No afecta a Fugu ni a los demás proveedores.

### 7.9 Gemini

Se envía como `thinkingConfig.thinkingLevel`; los valores aceptados dependen del modelo (los niveles de pensamiento oficiales):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
los demás 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) no está en el `models.json` incluido (las listas de respaldo nombran Gemini 3.5 Flash-Lite; su cierre oficial es el 2027-05-07 o después). Si lo escribe en su propio `models.json`, se aplican las comprobaciones de arriba.

Cualquier otro valor (`none`, `xhigh`, `max`, o `minimal` donde no se admite) es un error al iniciarse. Sin `effort` no se envía `thinkingConfig` y se aplica el nivel predeterminado del modelo. `enabled` no se usa.

No existe el campo `thinkingLevel` (es un error). Use `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Normalmente Chat Completions, con `effort` enviado como `reasoning_effort`.
- Al buscar en la web, Responses, con `"reasoning": { "effort": "..." }`. Entonces no se permite `none`, y `max` solo con Muse Spark 1.3.
- `temperature` se envía en ambos casos. `enabled` no se usa.

`medium` es válido, pero Yaori llama al modelo varias veces en un turno (SpeechIntent y el habla, ...), así que las esperas se suman. Si importan las respuestas rápidas, empiece con `"reasoning": {}` (nada especificado) y pruebe `low`, etc., cuando haga falta.

### 7.11 xAI (Grok 4.3, Grok 4.7; un proveedor nuevo)

- `effort` de Grok 4.3 (`apiModel: grok-4.3`): `none` `low` `medium` `high` `xhigh`
- `effort` de Grok 4.7 (`apiModel: grok-4.7`): `low` `medium` `high` `xhigh`
- `enabled` y `temperature` son errores.
- Solo se envía `"reasoning": { "effort": "..." }`.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (incluido: `low`)
- El pensamiento adaptativo está activado de forma predeterminada. `enabled: false` y `temperature` son errores.
- El pensamiento cuenta para el límite de salida, así que `maxTokens` es 32768.
- Es el `auxModel` de Claude 5 y posteriores (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). Cuando no se puede usar, su propio `fallback` va a `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: solo `low` `medium` `high` (enviado como `thinkingLevel`)
- La API ignora `temperature`, así que escribirlo es un error. `enabled` no se usa.
- Se incluye con `maxTokens` 32768 (el pensamiento cuenta para la salida, así que 8192 podría cortar una respuesta compleja).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) es igual, con `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) es como Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) es igual, con `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (sin `none`; `max` también al buscar en la web)
- No está confirmado que admita `temperature`, así que escribirlo es un error.
- Se incluye con `"reasoning": {}` (a criterio del modelo). Cuesta unas cuatro veces lo que Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) es igual (`effort` de `minimal` a `max`, sin `none`, `temperature` es un error). Sin esfuerzo, la API piensa en `max`, así que se incluye con `"effort": "low"`. El modelo Aux (`auxModel`) de los modelos de Meta es Muse Ember (aproximadamente una décima parte del precio de Muse Spark).

### 7.15 Un LLM local (`provider: local`)

- el modelo de habla también con un LLM local, y la búsqueda web también con un LLM local. Un servidor que responde como Chat Completions de OpenAI (Ollama, el servidor de llama.cpp, vLLM y similares) se convierte en el modelo de IA de un personaje.
- `baseUrl`: la URL /v1 del servidor (un modelo incluido en una GPU, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). Sin ella, el modelo no está registrado y se omite sin llamarlo (como un modelo sin su clave de API). "Editar" del personaje y el modelo de IA predeterminado de la configuración de Akane Chat lo muestran con "(URL sin configurar)": elíjalo y escriba la URL en [Configuración avanzada].
- `searchUrl`: la URL del SearXNG para la búsqueda web (`http://<address of that PC>:8888`). Un LLM local recibe la herramienta de búsqueda `web_search` cuando tiene dónde buscar; cuando la llama, el personaje busca y devuelve los resultados (por defecto hasta 4 búsquedas por respuesta, que "Búsquedas por intervención" en "Cognición / Memoria" del personaje cambia de 1 a 20; cuando más resultados ya no cabrían en el contexto del modelo (`contextWindowTokens`), las búsquedas se detienen ahí y responde con lo encontrado; los 5 primeros; las fuentes después de la respuesta). Dónde busca: el SearXNG de `searchUrl` o, sin él, la API de Brave Search con la clave de API "Brave Search (búsqueda web)" del personaje (`BRAVE_SEARCH_API_KEY`). Sin ninguno de los dos no hay búsqueda. `setup-searxng` instala SearXNG (con el formato json activado).
- `apiKeyEnv`: opcional, solo para un servidor que pide una clave (sin él se busca `LOCAL_LLM_API_KEY`, y también se llama sin ella).
- `reasoning`: solo `enabled`. `false` desactiva el pensamiento (se envían `reasoning_effort: "none"` y `chat_template_kwargs.enable_thinking: false`). `effort` es un error. `temperature` de 0 a 2; `verbosity` es un error.
- Se incluyen dos (ambos sin registrar): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) y `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Cada uno es su propio modelo Aux, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, y `fallback` tiene todos los proveedores, como los demás modelos (uno sin su clave se omite; quite el respaldo en [Configuración avanzada] para no salir a la nube).
- Dos de Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) y su Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). Cada [Configuración avanzada] recibe su URL. Varias GPU se usan a través de la única URL del balanceador (cuando "Añadir modelos de IA locales" lo configuró en varias GPU; `…:11434/v1`), así que ambos reciben la misma URL (una distinta solo cuando el Aux funciona en un servidor propio).
- Dos de Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) y su Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). Para una GPU de 11 a 12 GB. Se usan como Gemma 4 12B (con `--multi-gpu`, la única URL del balanceador para ambos).
- Para instalarlo en este PC (u otro PC de la LAN), use "Añadir modelos de IA locales" de la página de configuración de Yaori: un modelo incluido en una GPU funciona en el llama-server de llama.cpp (puerto 8096, longitud de contexto 32768); un modelo en todas las GPU y un candidato no incluido funcionan en Ollama, que fija la longitud de contexto (puerto 11434, `OLLAMA_CONTEXT_LENGTH`, predeterminado 32768). Para otro modelo, añada una entrada con el nombre de ese modelo en `apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Los modelos de Mistral AI. Se llaman en `https://api.mistral.ai/v1/chat/completions`, con la clave de la fila Mistral AI de «Claves de API» (`MISTRAL_API_KEY`). Mistral es una empresa francesa; la conversación va a los servidores de Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (incluido: `medium`). Solo se envía `reasoning_effort`.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (incluido: `none`). Solo se envía `reasoning_effort`.
- `enabled` y `temperature` son errores.
- Lee imágenes (`vision: true`). Búsqueda web solo cuando el personaje tiene una clave de la API de Brave Search, con la misma herramienta (`web_search`) que un LLM local.
- Se incluyen dos: `mistral-large-4` (su modelo Aux es `mistral-small-4`, `contextWindowTokens` 1048576) y `mistral-small-4` (`apiModel: mistral-small-2603`; su propio modelo Aux, `contextWindowTokens` 256000); ambos con `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- Los modelos de DeepSeek. Se llaman en `https://api.deepseek.com/chat/completions`, con la clave de la fila DeepSeek de «Claves de API» (`DEEPSEEK_API_KEY`). DeepSeek es una empresa china; la conversación va a los servidores de DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) y DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (incluido: `high`; `none` no razona). Solo se envía `reasoning_effort`.
- `enabled` y `temperature` son errores.
- Flash lee imágenes (`vision: true`); Pro solo texto. Búsqueda web solo cuando el personaje tiene una clave de la API de Brave Search, con la misma herramienta (`web_search`) que un LLM local.
- Se incluyen dos: `deepseek-v4-pro` (su modelo Aux es `deepseek-flash`) y `deepseek-flash` (su propio modelo Aux), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Los modelos Kimi de Moonshot AI. Se llaman en `https://api.moonshot.ai/v1/chat/completions`, con la clave de la fila Moonshot AI Kimi de «Claves de API» (`MOONSHOT_API_KEY`). Moonshot AI es una empresa china; la conversación va a los servidores de Moonshot AI.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) siempre razona. `effort`: `low` `high` `max` (incluido: `high`). Solo se envía `reasoning_effort`.
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) también razona siempre. `effort`: `low` `medium` `high` `xhigh` `max` (incluido: `high`). Este rango está escrito en las `capabilities` de su entrada (7.19).
- `enabled` y `temperature` son errores.
- Ambos leen imágenes (`vision: true`). Búsqueda web solo cuando el personaje tiene una clave de API de Brave Search, con la misma herramienta (`web_search`) que un LLM local.
- Se incluyen dos: `kimi-k3.1-pro` y `kimi-k3.2-flash` (cada uno su propio modelo Aux), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 Lo que la entrada de un modelo declara que acepta (`capabilities`)

- Para un modelo nuevo que las tablas del producto (7.1 a 7.18) no nombran, su entrada puede declarar en `capabilities` lo que acepta. Para un modelo que las declara, los Detalles ofrecen estos valores en lugar de la tabla del producto, y la comprobación de inicio y las solicitudes se ajustan a ellos (un valor fuera de ellos es un error). El Kimi K3.2 Flash incluido (7.18) también escribe así su rango.
- Se escribe como `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. Se escriben los cuatro. `effortsWhenDisabled` y `effortsWhenEnabled` (parte de `efforts`) son opcionales: los niveles con el razonamiento desactivado o activado.
- Solo se puede declarar lo que envía la solicitud del proveedor: `reasoningEnabled` para `anthropic` y `sakana`, `temperature: true` para `meta`; `verbosity` está vacío (`[]`) para todos los proveedores. `efforts` se puede declarar para todos. `local` y `router` no aceptan ninguno (un error).
- Unas `capabilities` con otra forma (un campo o nivel desconocido, un valor escrito dos veces, un ajuste que no se puede declarar) son un error de inicio.
- Una actualización da a un modelo que incluye el producto las `capabilities` del producto (se quitan si la entrada del producto no tiene, como `pricing`). Un modelo que usted añadió conserva las suyas.

## 8. `verbosity`

```json
"verbosity": "medium"
```

Uno de `low` `medium` `high`, **solo para GPT 6 Sol**. En cualquier otro modelo es un error al iniciarse. Se envía como `"text": { "verbosity": "..." }` de la API Responses de OpenAI.

## 9. Modelos de Embedding (`embeddingModels` y el `embedding` de cada modelo)

Los modelos de Embedding que se usan para recordar los recuerdos a largo plazo y la memoria de investigación. Se enumeran en `embeddingModels`, y **cada modelo de IA nombra los que usa con `embedding`** (un atributo del modelo de IA, como su modelo Aux). Un personaje usa los de su modelo de IA y no los cambia mientras responde un modelo de respaldo. Uno nombrado (marcado) se usa pase lo que pase; uno no nombrado nunca se usa (sobre todo por la facturación). No hay secciones `longMemory` ni `semanticKnowledge` en `settings.json` (con ellas el personaje no se inicia).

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
| `id` | Obligatorio. 1-80 letras, dígitos, `.`, `_`, `-`; distinto dentro de la lista |
| `label` | Obligatorio. El nombre que se muestra (1-120 caracteres) |
| `provider` | Obligatorio. `openai` / `google` / `openai-compatible` (un servidor compatible con OpenAI, como un LLM local) / `sparse` (un servidor de embeddings dispersos, la clave por palabras clave; el servidor responde a POST `/embed_sparse`; sin `size` ni `dimensions`) / `router` (un modelo de Embedding del enrutador compatible con OpenAI: `baseUrl` es la URL del enrutador, `apiKeyEnv` es `ROUTER_API_KEY`; lo escribe la ventana del enrutador; el personaje consulta `<baseUrl>/embeddings` igual que a un servidor compatible con OpenAI; no es un servidor local, así que el predeterminado local no lo elige) |
| `model` | Obligatorio. 1-160 caracteres |
| `size` | Opcional. Las dimensiones que genera el modelo (se muestran; entero 1-65536) |
| `dimensions` | Las dimensiones que se piden (entero 1-65536). Obligatorio para Google Gemini; para OpenAI, local y router solo se envía cuando está escrito |
| `baseUrl` | La URL hasta `/v1` (http o https). El predeterminado de openai es `https://api.openai.com/v1`. Uno local queda "registrado" (utilizable) en cuanto se escribe. No para google. Obligatorio para `router` (la URL del enrutador) |
| `apiKeyEnv` | Predeterminado `OPENAI_API_KEY` para openai, `GEMINI_API_KEY` para google y `ROUTER_API_KEY` para router (la ventana del enrutador escribe el nombre de la clave de ese enrutador: `ROUTER_2_API_KEY` …). Opcional para los locales |
| `pricing` | Opcional. Dólares estadounidenses por 1M de tokens (`usdPer1MTokens`, salida 0; "pricing" más abajo), para el coste en el CSV de uso de AI Model Activity |
| `recallFloor` | Opcional. El umbral de recuerdo (de 0 a 1): los recuerdos y conocimientos con al menos esta similitud según este modelo son sus candidatos (desde la mitad si ninguno lo alcanza). Si no se escribe: 0.22 para los densos (`openai`, `google`, `openai-compatible`, `router`), 0 para `sparse` (una puntuación dispersa es la suma de los productos de los pesos de los tokens compartidos, no una similitud, así que cualquier valor por encima de 0 es candidato). Los modelos dan las similitudes de forma distinta, así que cada uno tiene el suyo. También se puede cambiar en la pantalla junto a las dimensiones |
| `dense` | Opcional. Solo para un modelo `sparse` (un booleano). Con `true`, a su servidor se le pide el vector denso en la misma solicitud; se guarda en la misma fila que los pesos, y el recuerdo junta por rango la lista de los pesos y la de los vectores densos. Un cambio vuelve a generar los recuerdos y conocimientos. `false` se queda como está escrito (una actualización solo añade lo que no está escrito). En la pantalla: "Usar también el vector denso (dense)" en la Configuración avanzada |
| `denseRecallFloor` | Opcional. Solo para un modelo `sparse` (de 0 a 1). El umbral de la lista densa; 0.22 si se omite |
| `vision` | Opcional. Solo un modelo `google` u `openai-compatible` (true o false). Con `true`, el modelo también crea vectores de las imágenes que el Character recuerda (los PNG pegados en sus chats); están en el mismo espacio que las palabras, así que una imagen se puede encontrar por lo que muestra. Solo palabras si se omite |
| `visionLimits` | Opcional, solo con `vision` `true`. La imagen más grande que recibe el modelo (escrita como en «visionLimits» más abajo; a un modelo de Google solo se le aplica `maxBytes`). Una imagen más grande se reduce entera, conservando su forma, antes de enviarla. Los dos de Google incluidos tienen `maxBytes` 14000000, los dos Qwen3-VL-Embedding `patchSide` 32 y `maxPatches` 1800 (la imagen más grande del modelo) |
| `inputFormat` | Opcional. Solo un modelo `openai-compatible`. `qwen3-vl-embedding`: cada texto y cada imagen se envía escrito en la forma propia de Qwen3-VL-Embedding (su plantilla de chat con la instrucción "Represent the user's input."), porque llama-server de llama.cpp da al modelo lo que recibe tal cual. Una imagen va como un objeto de partes con el PNG como URL de datos (`{"content": [...]}`), un vector cada una. Sin él, un texto se envía tal cual |

La lista incluida (`embeddingModels`) ofrece estos modelos para elegir: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. Primero estos: OpenAI `text-embedding-3-small` (1536) y `text-embedding-3-large` (3072), Google `gemini-embedding-2` con 1536 y 3072 dimensiones, y los locales Qwen3-Embedding 0.6B (1024), 4B (2560) y 8B (4096) (nombres de modelo de Ollama; no se pueden usar hasta escribir `baseUrl`. Para ejecutarlos con Ollama en este PC, configúrelos en "Embedding" de "Añadir modelos de IA locales" en la página de configuración (instala Ollama, descarga el modelo, comprueba la URL `http://127.0.0.1:11434/v1` y la configura). Con Ollama en otro PC de la LAN: "Usar desde otros PC de la LAN." en la ventana de ese PC, [Comprobar la conexión] con su dirección en [Servidor local / otro PC] de "Añadir modelos de IA locales" en el PC de Yaori, y `baseUrl` es `http://<that PC's address>:11434/v1`). Se pueden añadir tantos LLM locales como se quiera. Las dimensiones de un modelo local (`dimensions`) también se pueden escribir en la pantalla. El umbral (`recallFloor`) se incluye como 0.22 en todos ellos. Además está `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (la clave por palabras clave; se puede usar en cuanto se escribe el `baseUrl` del servidor que usted prepare; BGE-M3 en "Embedding" de "Añadir modelos de IA locales" instala uno en este PC (esa pantalla ejecuta `setup-bge-m3-sparse`); nunca es predeterminado, solo se usa si se marca; se incluye también con `"dense": true, "denseRecallFloor": 0.22`, usando los pesos dispersos de BGE-M3 y su vector denso del mismo cálculo (no se usa ColBERT); el `recallFloor` de un modelo `sparse` es 0 si no se escribe). Las entradas locales de Qwen3-VL-Embedding, 2B (`qwen3-vl-embedding-2b`, 2048) y 8B (`qwen3-vl-embedding-8b`, 4096) (umbral 0,22), se incluyen con `"vision": true` e `"inputFormat": "qwen3-vl-embedding"` (imágenes y palabras en un mismo espacio). Funcionan con llama-server de llama.cpp, no con Ollama, y no se pueden usar hasta escribir `baseUrl`: "Embedding de imágenes (Qwen3-VL-Embedding)" en "Embedding" de "Añadir modelos de IA locales" instala uno en este PC (descarga llama.cpp (la versión: "Versión para GPU y versión para CPU" en la guía del usuario) y el GGUF y la parte de visión del modelo, unos 2,7 GB para 2B y 9,2 GB para 8B, inicia el servidor en `http://127.0.0.1:8095/v1`, que desde entonces inicia start-all, y lo configura).

**El `embedding` de cada modelo de IA**: un array de ID de la lista (cada uno una vez). Con varios, cada uno genera sus propios vectores y el recuerdo busca con todos a la vez (lo que encuentre cualquiera se recuerda; el tiempo y el coste crecen con el número). Los resultados de los modelos (cada uno recortado por su propio umbral) y los de la búsqueda por palabras clave (BM25) se juntan por rango (RRF), no por similitud. `[]` no usa ninguno (solo búsqueda de texto). **Sin él, el predeterminado**:

1. el modelo de 1536 dimensiones de la misma empresa (modelos de IA de OpenAI: `openai-3-small`; modelos de IA de Google: `gemini-1536`; un modelo de IA del enrutador: el modelo de Embedding del enrutador que se sabe que tiene 1536 dimensiones (`dimensions`, o si no `size`, es 1536; el primero de la lista))
2. si no, un LLM local registrado (una entrada local con `baseUrl`; el primero de la lista)
3. si no, el de 1536 dimensiones de una empresa cuya clave de API está registrada (OpenAI y después Google)

El predeterminado no se guarda, sino que se decide al usarlo. Mientras no hay ninguno, se usa solo la búsqueda de texto, y una clave guardada más tarde se usa de inmediato. Anthropic, Sakana, xAI y Meta no tienen modelo de Embedding aquí (su predeterminado es el 2 o el 3).

Los vectores se guardan por tipo, modelo y dimensiones pedidas: otro modelo deja los vectores anteriores, y volver atrás no genera nada de nuevo. Después de un cambio, los vectores de los modelos nuevos se generan por turnos. Normalmente los modelos se eligen al final de la Configuración avanzada de "Editar" del personaje en Akane Chat ("Modelo de Embedding": "Usar el predeterminado", o, desmarcado, las casillas de la lista y el registro de LLM locales).

**Fallos de Embedding**: cuando el embedding falla aunque haya una clave de API configurada (clave no válida, límites, una caída del servicio), se registra `[ERROR] [Embedding] ...` (solo los 4 últimos caracteres de la clave; el mismo fallo como máximo una vez por hora). Mientras tanto, la búsqueda de recuerdos continúa con la búsqueda de texto. Nunca cambia a otro modelo. Un modelo que no responde en 5 minutos se abandona y se trata como un fallo.

## 10. Tabla rápida por proveedor

| Proveedor / modelo | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | solo cuando está desactivado | se usa | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | error | false es un error | low/medium/high/xhigh/max | error |
| Otros de OpenAI | no se envía | no se usa | depende de la API | error |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | error | false es un error | low/medium/high/xhigh/max | error |
| Claude Sonnet 5.5 | error | se usa | low/medium/high/xhigh/max (low/medium/high con false) | error |
| Claude Fable 5.2, Fable 5.1, Fable 5 | error | false es un error | low/medium/high/xhigh/max | error |
| Claude Opus 5 | error | false no con xhigh/max | low/medium/high/xhigh/max | error |
| Claude Haiku 4.5 (no está en el models.json incluido) | no se envía | true es un error | error (sin effort) | error |
| Otros de Anthropic | no se envía | se envía como thinking.type | depende de la API | error |
| Fugu (todos los modelos) | no se envía | error | high/xhigh/max | error |
| Namazu | no se envía | chat_template_kwargs.thinking | error (sin effort) | error |
| Gemini | no se envía (Gemini 4: error) | error | según el modelo (7.9; omitido: el predeterminado) | error |
| Meta (Muse Spark) | se envía | no se usa | depende de la API (Responses: sin none, max solo 1.3) | error |
| Grok 4.3 | error | error | none/low/medium/high/xhigh | error |
| Grok 4.7 | error | error | low/medium/high/xhigh | error |
| Mistral Large 4 | error | error | low/medium/high | error |
| Mistral Small 4 | error | error | none/high | error |
| DeepSeek V4 Pro | error | error | none/low/high/max | error |
| DeepSeek V4.1 Flash | error | error | none/low/high/max | error |
| Kimi K3.1 Pro | error | error | low/high/max | error |
| Kimi K3.2 Flash | error | error | low/medium/high/xhigh/max | error |
| Claude Haiku 5.5 | error | false es un error | low/medium/high/xhigh/max | error |
| Gemini 4 Carbon | error | error | low/medium/high | error |
| Muse Wonder, Muse Ember | error | error | de minimal a max (sin none) | error |
| Gemini 4 Hydrogen | error | error | low/medium/high/xhigh | error |
| Gemini 4 Neon | error | error | low/medium/high/xhigh | error |
| Gemini Helium | error | error | minimal/low/medium/high/xhigh | error |

## 11. Plantillas

### 11.1 Un modelo de conversación sin razonamiento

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

### 11.2 Un modelo con razonamiento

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

Use solo valores de `effort` que el modelo acepte.

## 12. Añadir un modelo nuevo

1. Elija el proveedor (uno de los ocho de 3.).
2. Compruebe el ID oficial del modelo de la API en la lista de modelos del proveedor.
3. Elija un `id` único para Yaori.
4. Escriba el ID oficial de la API en `apiModel`.
5. Escriba en `auxModel` el modelo Aux, un modelo ligero del mismo proveedor (o el propio modelo).
6. Elija la variable de la clave de API (con el nombre estándar se usa la clave de API escrita en "Claves de API" de Akane Chat).
7. Ponga en `maxTokens` la salida máxima del modelo y en `contextWindowTokens` su ventana de contexto real.
8. Compruebe qué valores de razonamiento acepta. Para la conversación diaria, no lo suba más de lo necesario.
9. Enumere explícitamente los modelos de `fallback`.
10. `selectable: true` solo cuando los personajes deban poder elegirlo; `defaultCharacterModel: true` para que sea el modelo inicial de los personajes nuevos.
11. Ponga la misma definición en el `config\models.json` de los personajes que lo usan y de IC-Source.
12. Reinicie esos personajes y busque errores en `console.txt` y en "Errores recientes".
13. En AI Model Activity, compruebe el modelo que se usa realmente, los respaldos y los tiempos de respuesta.

## 13. Errores frecuentes

### 13.1 Pensar que `id` y `apiModel` son lo mismo

No lo son. `id` es el nombre propio de Yaori; `apiModel` es el nombre oficial de la API.

### 13.2 Escribir la ventana de contexto en `maxTokens`

No. `maxTokens` es el límite de salida; `contextWindowTokens` es el límite de entrada y salida juntas.

### 13.3 Esperar que se use el respaldo de un respaldo

No se usa. El respaldo es solo el único nivel escrito en el primer modelo. `auxModel` también tiene un solo nivel.

### 13.4 Escribir un modelo de otro proveedor en `auxModel`

Es un error. `auxModel` debe ser un modelo del mismo proveedor.

### 13.5 Esperar que `selectable: false` desactive un modelo

No lo hace. Solo lo quita de las opciones; puede seguir siendo destino de respaldo o un `auxModel`. Para detenerlo por completo, use `disabledProviders`.

### 13.6 Esperar que los siete valores de `reasoning.effort` funcionen en todas partes

No funcionan. Los valores comunes son un superconjunto; compruebe los límites de cada modelo en 7.

### 13.7 Esperar que `none` desactive el pensamiento de Gemini

No lo hace. `none` no se puede escribir para Gemini: con él, el personaje no se inicia. Véase 7.9 para los valores que se pueden escribir.

### 13.8 Editar solo el `models.json` de IC-Source

Los personajes existentes no cambian. Un personaje usa el `config\models.json` de su propia carpeta.

### 13.9 Escribir `thinkingLevel` o `together`

No se acepta ninguno de los dos; ambos son errores al iniciarse. La herramienta de actualización no los repara; quítelos a mano.

## 14. Lo que `models.json` no configura

- el modelo de IA que usa un personaje (el `model` de la tarjeta de personaje, elegido en "Añadir personaje", Heaven's Door o el editor de Akane Chat)
- el "Modelo de IA predeterminado" (un ajuste de Akane Chat, guardado como `defaultModel` en `config\settings.json`; se usa en su lugar cuando el propio modelo de IA de un personaje no tiene clave de API o su proveedor está desactivado)
- la búsqueda web activada o desactivada (un ajuste de la tarjeta de personaje)
- los ajustes de cognición, como el número de elementos de Active Context, y humano / prótesis / androide (tarjeta de personaje)
- la URL de la API de conversación, o un proveedor desconocido

## 15. Cómo planteárselo en la práctica

`models.json` no es solo una lista de modelos, sino la **tabla de enrutamiento de modelos** de cada personaje. Los seis campos más importantes:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

Con un modelo nuevo, compruebe primero que la conversación normal funciona con el razonamiento vacío y suba el razonamiento solo cuando haga falta; así es más fácil aislar los problemas.

Para la conversación diaria, el razonamiento más alto no siempre es el mejor. Un turno llama a los modelos varias veces (SpeechIntent → habla, ...), así que el tiempo de pensamiento de cada llamada se acumula a lo largo de la conversación. Las tareas internas ligeras van al `auxModel`, así que ahí conviene un modelo rápido.

## 16. Referencia de valores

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

## 17. Para terminar

"Se puede configurar" en este manual distingue tres niveles:

1. **¿Lo acepta Yaori en `models.json`?** (la comprobación al iniciarse)
2. **¿Lo pone Yaori realmente en la solicitud a la API?** (cómo se envía a cada proveedor)
3. **¿Acepta el valor el proveedor / modelo?** (la especificación propia de la API)

Al añadir o cambiar modelos, mantener separados estos tres niveles facilita aislar los errores de configuración.

## 18. Modelos de generación de imágenes (`imageModels`)

Los modelos de generación de imágenes a los que un personaje puede pedir una imagen desde su intervención ("Imágenes PNG" de la Guía de uso). Es una lista separada de los modelos de conversación (`models`) y es **opcional**. El models.json incluido tiene 23 entradas de OpenAI, Google, xAI y Meta (la tabla de abajo). Un personaje elige una de ellas como su "Modelo de imagen" en el editor de Heaven's Door o al crearlo en "Añadir personaje" (Gold Experience), en la Configuración avanzada del modelo de IA (la fila siguiente al modelo de Embedding) (el `imageModel` de la tarjeta; con "(ninguno)" no hace imágenes). El predeterminado de un personaje nuevo es la **primera** entrada de esta lista cuyo `provider` es el `provider` de su modelo de IA (la lista incluida va de la más nueva a la más antigua; si añade entradas, ponga primero la que quiera como predeterminada). Si no hay ninguna entrada de ese `provider` (Anthropic, Sakana), o no se ofrece ninguna por falta de clave, no se elige nada. Un modelo de imagen elegido en la Configuración avanzada de la configuración de Akane Chat va a `defaultImageModel` del `config/settings.json` de IC-Source, y los personajes nuevos empiezan con él (también se reparte con "Aplicar a todos los personajes"). Un ID elegido que no está en esta lista es un error al iniciarse ese personaje.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Campo | Obligatorio | Tipo / rango | Predeterminado |
|---|---|---|---|
| `id` | sí | letras, dígitos, `.` `_` `-`, 1–80 caracteres, único (su propio espacio de nombres, aparte del `id` de los modelos de conversación) | — |
| `label` | sí | 1–120 caracteres (el nombre que se muestra en pantalla) | — |
| `provider` | sí | `openai` / `google` / `xai` / `meta` / `local` / `router` (un modelo de imagen del enrutador compatible con OpenAI; lo escribe la ventana del enrutador) | — |
| `model` | sí | 1–160 caracteres; el nombre de modelo que se envía al servicio | — |
| `apiKeyEnv` | no | `^[A-Z][A-Z0-9_]{1,79}$`; para local se envía como token Bearer solo cuando está escrito | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local ninguno |
| `baseUrl` | obligatorio para local y router, no permitido para google | la URL `/v1` compatible con OpenAI (http o https; se quita la `/` final) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | no | `WIDTHxHEIGHT` (cada uno 64–2048, p. ej. `1024x1024`; dentro del área de `bestSize` cuando está configurado, cada uno 64–4096) | `1024x1024` |
| `bestSize` | no (solo `local`) | `WIDTHxHEIGHT` (cada uno 64–4096): el tamaño en que mejor trabaja su modelo (lo que el servidor de imágenes dice en `/health`, rellenado por "Comprobar la conexión" en la pantalla de configuración; se puede escribir a mano). El tamaño más grande que se dibuja; las pantallas de configuración no ofrecen tamaños mayores | ninguno (cada lado hasta 2048) |
| `promptStyle` | no | `danbooru-tags` (lee etiquetas Danbooru en inglés) o `tags-and-text` (etiquetas y frases); el personaje escribe así la descripción de la imagen (para los modelos del catálogo del servidor de imágenes lo rellena "Comprobar la conexión") | (ninguno: frases) |
| `comment` | no | Cuándo usar el modelo ("para imágenes de estilo anime", "para fotografías" y similares). Una línea, como máximo 200 caracteres. Cuando un personaje dibuja, elige por esto entre el modelo de imagen y los respaldos de imagen de su modelo de IA (se escribe en la [Configuración avanzada] del modelo de imagen) | (ninguno: se elige por el nombre del modelo) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | no | entero de 1 o más, sin límite superior; la espera máxima para una imagen | 1800 (local: 7200) |
| `pricing` | no | dólares estadounidenses por 1M de tokens (`usdPer1MTokens`: texto de entrada, imagen de salida; "pricing" más abajo), para el coste en el CSV de uso de AI Model Activity (ninguno para xAI y Meta, que cobra por imagen) | ninguno (sin coste) |
| `referenceStrength` | no (solo `local`) | mayor que 0, como máximo 1: cuánto se vuelve a dibujar una imagen de referencia usada como boceto (el `strength` del servidor de imágenes; no para un modelo en la nube) | ninguno (el 0.7 propio del servidor de imágenes) |
| `drawing` | no (solo `local`) | cómo dibuja (la parte del servidor de imágenes en la [Configuración avanzada] del modelo de IA): `steps` (1–150), `cfgScale` (0–30), `seed` (un número entero, 0 o más; si falta, una imagen distinta cada vez), `negativePrompt` (de cualquier longitud). Cada uno es opcional; si falta, el propio del servidor de imágenes. [🎨] de un chat los cambia para una imagen | ninguno |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Etiqueta | provider | Nombre de modelo enviado |
|---|---|---|---|
| `gpt-image-2.6-sunburst` | OpenAI GPT Image 2.6 Sunburst (quality) | openai | `gpt-image-2.6-sunburst` |
| `gpt-image-2.6-sunburst-moderation-low` | OpenAI GPT Image 2.6 Sunburst (quality, moderation low) | openai | `gpt-image-2.6-sunburst` |
| `gpt-image-2.6-flare` | OpenAI GPT Image 2.6 Flare (fast) | openai | `gpt-image-2.6-flare` |
| `gpt-image-2.6-flare-moderation-low` | OpenAI GPT Image 2.6 Flare (fast, moderation low) | openai | `gpt-image-2.6-flare` |
| `gpt-image-2.5-sunburst` | OpenAI GPT Image 2.5 Sunburst | openai | `gpt-image-2.5-sunburst` |
| `gpt-image-2.5-sunburst-moderation-low` | OpenAI GPT Image 2.5 Sunburst (moderation low) | openai | `gpt-image-2.5-sunburst` |
| `gpt-image-2.5-flare` | OpenAI GPT Image 2.5 Flare | openai | `gpt-image-2.5-flare` |
| `gpt-image-2.5-flare-moderation-low` | OpenAI GPT Image 2.5 Flare (moderation low) | openai | `gpt-image-2.5-flare` |
| `gpt-image-2` | OpenAI GPT Image 2 | openai | `gpt-image-2` |
| `gpt-image-2-moderation-low` | OpenAI GPT Image 2 (moderation low) | openai | `gpt-image-2` |
| `gpt-image-1.5` | OpenAI GPT Image 1.5 | openai | `gpt-image-1.5` |
| `gpt-image-1.5-moderation-low` | OpenAI GPT Image 1.5 (moderation low) | openai | `gpt-image-1.5` |
| `gpt-image-1-mini` | OpenAI GPT Image 1 mini (low cost) | openai | `gpt-image-1-mini` |
| `gpt-image-1-mini-moderation-low` | OpenAI GPT Image 1 mini (low cost, moderation low) | openai | `gpt-image-1-mini` |
| `chatgpt-image-latest` | OpenAI ChatGPT Image (latest) | openai | `chatgpt-image-latest` |
| `gemini-nano-banana-3` | Google Nano Banana 3 (newest) | google | `gemini-nano-banana-3` |
| `gemini-nano-banana-2.1` | Google Nano Banana 2.1 | google | `gemini-nano-banana-2.1` |
| `gemini-3.1-flash-image` | Google Nano Banana 2 (Gemini 3.1 Flash Image) | google | `gemini-3.1-flash-image` |
| `gemini-3.1-flash-lite-image` | Google Nano Banana 2 Lite (fastest, cheapest) | google | `gemini-3.1-flash-lite-image` |
| `gemini-3-pro-image` | Google Nano Banana Pro (Gemini 3 Pro Image) | google | `gemini-3-pro-image` |
| `gemini-2.5-flash-image` | Google Nano Banana (Gemini 2.5 Flash Image, legacy) | google | `gemini-2.5-flash-image` |
| `grok-imagine-image-2.0` | xAI Grok Imagine Image 2.0 | xai | `grok-imagine-image-2.0` |
| `muse-image-2.0` | Meta Muse Image 2 | meta | `muse-image-2.0` |

Todos tienen `size` `1024x1024` y `timeoutSeconds` 1800. Igual que con los modelos de conversación, **solo se ofrecen las entradas cuya clave de API está en `.env` (o en el entorno)** (no se ofrece un proveedor de `disabledProviders`; uno local necesita su `baseUrl`).

Cómo se llama (`src/image-generation.ts`):
- `openai` y `local`: `POST {baseUrl}/images/generations` (la forma de la API Images de OpenAI: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; uno local recibe además `response_format: "b64_json"`). El `data[0].b64_json` de la respuesta se toma como el PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: la API Interactions (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, cabecera `x-goog-api-key`). El `output_image.data` de la respuesta se toma como el PNG. `size` se envía como relación de aspecto (la más cercana entre 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4, etc.) y una resolución (`1K` hasta un lado largo de 1024, `2K` por encima).
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI responde con un JPEG, que el producto decodifica por sí mismo a PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: `POST {baseUrl}/images/generations` de OpenAI (`/images/edits` con imágenes de referencia) en el `baseUrl` de la entrada, la URL del enrutador, con la clave de ese enrutador (el `apiKeyEnv` de la entrada; `ROUTER_API_KEY` para el primer enrutador). Uno de los modelos de imagen GPT de OpenAI (un nombre con `gpt-image` o `chatgpt-image`, también tras un prefijo como en `openai/gpt-image-2`) recibe `output_format: "png"`, cualquier otro modelo `response_format: "b64_json"` (se le pide responder en base64; una imagen respondida como enlace no se lee). Sin `bestSize`, `referenceStrength` ni `drawing`. Se comprueba y guarda en la ventana del enrutador (Guía de uso, "Enrutador compatible con OpenAI").
- Imágenes de referencia (las que se dan a un personaje de generación de imágenes y las que da un personaje; hasta 3, PNG o JPEG): `openai` y `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` con `size` `auto`, `local` sin `size`: el servidor de imágenes dibuja con la forma de la primera imagen). `google`: después del texto de `input`, `{ type: "image", mime_type, data }` por imagen, sin `aspect_ratio` (la forma de la primera imagen). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` para una, `images` para más; sin `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- Una respuesta que no es ni PNG ni JPEG, un JPEG que no se puede leer, una espera que supera `timeoutSeconds` (para un servidor de imágenes local, cuando nada ha avanzado durante ese tiempo; la espera en su cola no cuenta y una imagen cuyos pasos siguen avanzando no se corta; un servidor que se ha detenido o no se puede alcanzar termina la llamada sin esperar tanto) y un error HTTP son el fallo de esa imagen (la intervención se dice sin ella y el registro del proceso recibe `image.failed`; no se prueba ningún otro modelo). La clave de API se lee de `.env` en el mismo orden que para los modelos de conversación (`apiKeyEnv`).
- Un PNG generado lleva una nota de que lo hizo un modelo de imagen (tEXt `Software` y `Comment`).

La preparación de un servidor de imágenes local se describe en "Preparación de los servidores locales" de la Guía de uso ("Añadir modelos de IA locales"). Un servidor ya preparado se registra en Yaori, igual que los demás LLM locales, en **la Configuración avanzada del modelo de IA** (la Configuración avanzada de la configuración escribe este archivo de IC-Source; "Editar" de un personaje y Heaven's Door escriben una solicitud que se aplica en el siguiente inicio de ese personaje). Bajo el modelo de Embedding, "Servidor de imágenes (local)": escriba la URL (`http://<server>:8070/v1`) y pulse "Comprobar la conexión", que rellena el nombre del modelo (el tamaño se escribe, hasta el tamaño en que mejor trabaja el modelo, `bestSize`). También funciona escribir a mano una entrada `local` en este archivo. La URL del servidor de imágenes de un PC con el balanceador de carga es `http://<server>:11434/yaori-images/v1` (a través del balanceador de carga); [Comprobar la conexión] de "Añadir modelos de IA locales" escribe la que corresponde al PC.

## pricing

`pricing` es del producto (el usuario no lo edita). Una actualización pone el `pricing` de una entrada con el mismo ID de un models.json instalado al del producto (el resto de la entrada sigue siendo del usuario). Una lista de precios incluida termina con un periodo con precio sin fin (una promoción sola no deja precio cuando termina; un test lo vigila). Un precio cuyos periodos han terminado todos muestra su último precio en las listas desplegables.

El precio que se muestra en las listas desplegables de modelos de IA. Escriba uno o ambos (cualquier otro nombre impide el inicio).

- `usdPer1MTokens`: pago por uso, dólares estadounidenses por 1M de tokens. Un array de periodos (de 1 a 8). Cada periodo tiene `input` y `output` (números de 0 o más; ambos o ninguno) y `until` (cuándo termina el periodo; ISO 8601). Solo el último periodo no tiene `until`. Se muestra el primer periodo que incluye el momento actual. Un periodo sin `input` ni `output` no muestra precio (p. ej., una promoción que se cobra al precio del modelo subyacente).
- `subscriptionUsdPerMonth`: una tarifa plana (suscripción), el rango mensual `[least, most]` (dólares estadounidenses, least ≤ most).
- `usdPerImage` (un modelo de imagen): el precio por imagen, `[least, most]` dólares estadounidenses (según la calidad; p. ej., xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

Ejemplo: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Una lista desplegable muestra "nombre - Entrada $x / Salida $y" (pago por uso) o "nombre - Mensual $a – $b" (tarifa plana); un modelo sin precio muestra "nombre - Precio desconocido", y los de un router y los locales solo el nombre (los dos contratos de Sakana: "nombre - Pago por uso", "nombre - Suscripción mensual"). `imageModels` y `embeddingModels` también aceptan `pricing` (solo `usdPer1MTokens`): no se muestra en las listas desplegables, se usa para `paygCostUsd` en el CSV de uso de AI Model Activity (el modelo de una tarifa plana tiene el precio del modelo de pago por uso del mismo fabricante y nombre).

## visionLimits

La imagen más grande que se da a un modelo que ve imágenes (`vision: true`). Una imagen mayor se reduce entera, conservando su forma (nunca se recorta; por el promedio de área, así que las líneas finas y las letras pequeñas se mantienen). Una imagen dentro de los límites se da con los mismos bytes que se enviaron. Escriba uno o más.

- `maxSide`: el lado más largo (píxeles, de 64 a 65535).
- `patchSide` y `maxPatches`: el máximo de cuadrados de `patchSide` píxeles que cubren la imagen (⌈ancho/patchSide⌉ × ⌈alto/patchSide⌉). Se escriben juntos (de 1 a 1024, de 1 a 10000000).
- `maxBytes`: el máximo de bytes del archivo PNG (de 65536 a 1000000000). Si un fabricante limita el texto base64, escriba 3/4 de ese límite.

Valores incluidos (comprobados en la documentación de cada fabricante el 2026-11-14): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 y Sonnet 4.6, de resolución estándar, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.

# Manuel de configuration de `models.json`

Version concernée : Yaori (nom provisoire), anciennement AkaneChat, v0.9.104.4

## 0. Avant de commencer : utilisez les écrans

> **Les réglages de base se font depuis les écrans du produit (1.1). Nous recommandons de les régler depuis ces écrans.**
>
> **Un réglage erroné dans `models.json` peut empêcher le produit de démarrer, avec une erreur (par exemple, ce personnage ne démarre pas).**

Ce document décrit ce que l'on peut définir dans `config\models.json`, quelles valeurs Yaori accepte, quels paramètres sont réellement envoyés à chaque fournisseur et modèle, et comment le repli (fallback) et les clés API sont résolus.

> Important : une valeur acceptée par `models.json` n'est pas forcément acceptée par l'API. Les paramètres communs sont un sur-ensemble de plusieurs fournisseurs ; vérifiez donc toujours les limites de chaque fournisseur et de chaque modèle.

## 1. Emplacement du fichier et prise en compte des modifications

**Chaque personnage** a le sien (ce n'est pas un paramètre d'Akane Chat).

| Fichier | Rôle |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | ce que ce personnage utilise réellement |
| `independent-character-source\config\models.json` (IC-Source) | le modèle de départ des nouveaux personnages ; le « Modèle d'IA par défaut » d'Akane Chat est aussi choisi dans ce fichier |

- Le personnage le lit à son démarrage. Après une modification, **redémarrez ce personnage** (`stop-all.cmd` → `start-all.cmd` convient aussi).
- Pour modifier tous les personnages de la même façon, modifiez IC-Source et chacun des personnages.
- Le fichier est vérifié strictement. Un champ inconnu ou une valeur hors plage empêche ce personnage de démarrer (l'erreur figure dans `console.txt` et dans « Erreurs récentes »).
- L'outil de mise à jour (deploy) fusionne le `models.json` de la version en conservant vos valeurs installées et les modèles que vous avez ajoutés.
  - La liste `models` : pour un modèle que la version fournit aussi, vos valeurs et les clés que vous avez ajoutées à ce modèle (par exemple `temperature`) sont conservées telles quelles, et seules les clés nouvelles de la version sont ajoutées ; rien n'est supprimé ni remplacé. Les modèles que vous avez ajoutés sont conservés. Les modèles nouveaux de la version sont ajoutés (de nouveaux modèles d'IA apparaissent souvent ; chaque version fournit donc un `models.json` avec les nouveaux modèles).
  - Tout ce qui n'est pas la liste `models` (`disabledProviders`, les embeddings, etc.) : les clés que la version n'a plus sont supprimées, les nouvelles sont ajoutées. Il n'y a ni réparation après la fusion ni réécriture des valeurs fournies qui ont changé. S'il reste des fournisseurs, des champs ou des modèles que la version ne prend plus en charge, la mise à jour s'arrête avant de remplacer les programmes et affiche la cause (rien n'est modifié) ; corrigez `models.json`, puis relancez la mise à jour.

### 1.1 Modifier depuis un écran

Une modification à la main peut empêcher un personnage de démarrer ; les paramètres d'Akane Chat permettent donc de le modifier.

- **Paramètres détaillés** à côté de « Modèle d'IA par défaut » : modifie l'entrée du modèle d'IA par défaut dans IC-Source (le modèle de départ des nouveaux personnages). « Appliquer à tous les personnages » transmet aussi ces paramètres à tous les personnages, qui les utilisent **à partir de leur prochain démarrage**.
- Modifiables : `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Seules les valeurs que le modèle autorise (les règles de 5. à 8.) et qui sont réellement envoyées sont proposées.** L'enregistrement n'a lieu que si le fichier entier passe la même vérification qu'au démarrage d'un personnage (sinon le motif est affiché et le fichier n'est pas modifié).
- **Paramètres détaillés** dans « Modifier » du personnage d'Akane Chat : modifie l'entrée du modèle sélectionné dans le `models.json` propre à ce personnage. Le personnage l'enregistre lui-même, et elle est utilisée **à partir de son prochain démarrage** (pendant qu'il fonctionne, il n'écrit pas `models.json` ; les paramètres attendent dans `character-pending-model-entry.json` de son dossier — plusieurs modèles peuvent attendre, vérifiés et appliqués ensemble au prochain démarrage).
- **Paramètres détaillés du modèle Aux** : le bouton à droite du modèle Aux de la boîte de dialogue modifie aussi l'entrée de ce modèle Aux. Les modèles qui ne peuvent pas être le modèle d'IA d'un personnage (`selectable: false`) peuvent être choisis comme modèle Aux. « Appliquer à tous les personnages » du modèle d'IA par défaut distribue avec lui les paramètres du modèle Aux.
- **Paramètres détaillés** dans l'éditeur de Heaven's Door : comme « Modifier » du personnage d'Akane Chat (pour un personnage transformé en livre, un enregistrement va dans la demande appliquée à son prochain démarrage ; Heaven's Door n'écrit pas `models.json`).
- **Paramètres détaillés** dans « Ajouter un personnage » : part des paramètres du modèle de départ (IC-Source) ; les paramètres enregistrés sont conservés par l'écran et accompagnent la création (placés comme demande du nouveau personnage, appliqués à son premier démarrage). Le `models.json` du modèle de départ ne change pas.

## 2. Structure générale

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

| Champ | Type | Signification |
|---|---|---|
| `version` | nombre | `1` uniquement |
| `disabledProviders` | string[] | fournisseurs désactivés dans leur ensemble (facultatif) |
| `embeddingModels` | object[] | la liste des modèles d'embedding (obligatoire ; → 9.) |
| `imageModels` | object[] | la liste des modèles de génération d'images (facultatif ; → 18.) |
| `models` | object[] | les modèles utilisés pour la conversation |

## 3. `disabledProviders`

Ces onze valeurs sont acceptées (`local` est le LLM local, `router` le routeur compatible OpenAI).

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

Exemple :

```json
"disabledProviders": ["sakana", "xai"]
```

Les modèles d'un fournisseur désactivé :

- ne sont pas proposés comme modèle d'IA d'un personnage ni comme « Modèle d'IA par défaut » d'Akane Chat ;
- sont exclus du repli de la conversation et de la cognition interne (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...) ;
- sont ignorés avant toute requête, il n'y a donc pas d'attente.

Les définitions des modèles elles-mêmes restent.

## 4. Champs d'un modèle

Seuls ces 25 champs sont acceptés. Tout autre champ (y compris `thinkingLevel`) est une erreur.

| Champ | Obligatoire | Type / plage | Par défaut |
|---|---|---|---|
| `id` | oui | 1 à 80 lettres, chiffres, `.` `_` `-` ; unique | — |
| `label` | oui | 1 à 120 caractères | — |
| `provider` | oui | l'un des huit de 3. | — |
| `apiModel` | oui | 1 à 160 caractères | — |
| `auxModel` | oui | l'`id` d'un modèle du même fournisseur | — |
| `deliberationModel` | non | l'`id` d'un modèle du même fournisseur (le modèle qui écrit la réponse après le conseil intérieur ; un seul niveau ; → 4.5 ; les modèles d'IA fournis d'OpenAI, Anthropic, Meta, xAI et DeepSeek indiquent le modèle haut de gamme de leur fabricant) | le modèle d'IA lui-même |
| `apiKeyEnv` | oui, sauf Sakana et local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana : `SAKANA_API_KEY` ; local : `LOCAL_LLM_API_KEY` (appelé aussi sans clé) |
| `fallback` | oui | tableau d'`id` de modèles (peut être vide) | — |
| `selectable` | non | true / false | true |
| `defaultCharacterModel` | non | true / false | aucun |
| `maxTokens` | non | entier 512 à 131072 | 8192 |
| `contextWindowTokens` | non | entier 2048 à 2000000 | 65536 pour le budget |
| `vision` | non | `true` uniquement. Le modèle voit les images : les PNG les plus récents du USER lui sont donnés (pour un modèle de n'importe quel fournisseur ; c'est vous qui vérifiez si le modèle gère les images et qui l'écrivez ; activé pour les modèles fournis qui lisent les images (tous les modèles Sakana ainsi que Muse Spark 1.2 et 1.3), et basculé par « Voir les images (vision) » dans les Paramètres détaillés) | aucun (il ne voit pas) |
| `visionLimits` | non | la plus grande image donnée (« visionLimits » ci-dessous) ; inutilisé tant que `vision` est désactivé | aucun (l'image part telle quelle ; le décodeur n'a pas de limite non plus) |
| `idleTimeoutSeconds` | non | entier de 1 ou plus, sans limite supérieure | 900 |
| `temperature` | non | nombre 0 à 2 | aucun |
| `reasoning` | non | `{ "enabled": bool, "effort": … }` | aucun |
| `verbosity` | non | low / medium / high (GPT 6 Sol uniquement) | aucun |
| `embedding` | non | tableau d'`id` de `embeddingModels` (→ 9. ; les modèles OpenAI et Google AI fournis nomment celui à 1536 de leur éditeur à côté de `auxModel` ; les autres l'omettent, leur valeur par défaut dépendant des clés et des serveurs locaux enregistrés) | la valeur par défaut (9.) |
| `baseUrl` | local uniquement, non | l'URL /v1 d'un serveur compatible OpenAI (→ 7.15) | aucun (non enregistré) |
| `searchUrl` | local uniquement, non | l'URL de SearXNG pour la recherche Web (→ 7.15) | aucun (avec la clé API « Brave Search », il cherche avec elle ; sinon pas de recherche) |
| `imageModel` | non | un `id` de `imageModels` (le modèle d'image de l'ensemble de ce modèle d'IA ; les modèles d'IA OpenAI, Google et xAI fournis nomment le premier de leur éditeur, à côté de `auxModel`) | le premier de `imageModels` ayant le même `provider` (local : le premier serveur d'images local ; aucun : il ne dessine pas) |
| `pricing` | non | le prix affiché dans les listes déroulantes (« pricing » ci-dessous). Sans lui, « Prix inconnu » est affiché |
| `capabilities` | non | ce que le modèle accepte (niveaux de réflexion, réflexion activée ou non, `temperature`, `verbosity`) ; s’il est écrit, il remplace la table propre du produit (→ 7.19) | aucun (la table du produit) |
| `imageFallback` | non | un tableau d'`id` de `imageModels` (les modèles d'image essayés de haut en bas quand le modèle d'image ne peut pas dessiner ; chaque `id` une seule fois ; un tableau vide signifie aucun repli ; un modèle cloud sans sa clé API, un modèle local sans son URL, est ignoré ; un serveur d'images local supprimé sort du tableau) | l'ordre par défaut : tous les serveurs d'images locaux (dans l'ordre de `imageModels`), puis le premier (le plus récent) de `imageModels` d'OpenAI, Google, xAI et Meta |
| `custom` | non | `true` (rien d'autre). Un modèle d'IA personnalisé enregistré sous un autre nom dans les Paramètres détaillés ; son `label` n'est pas celui d'un autre modèle d'IA ; il peut être supprimé | aucun |

### 4.1 `id`

L'ID de modèle propre à Yaori. Il est utilisé par le `model` de la fiche de personnage, `fallback`, `auxModel`, le « Modèle d'IA par défaut », les journaux et AI Model Activity.

`id` n'est pas le nom de modèle envoyé à l'API : `"id": "namazu"` avec `"apiModel": "sakana-namazu"` convient. Le même `apiModel` peut être enregistré sous plusieurs `id` (par exemple le même Fugu comme `fugu` pour la clé API d'abonnement et `fugu-payg` pour la clé API à l'usage).

Si vous changez un `id`, changez aussi le `model` des fiches de personnage ainsi que les `fallback` et `auxModel` des autres modèles qui y font référence.

### 4.2 `label`

Le nom affiché dans les écrans et les journaux. Il n'a aucun effet sur l'API. Plusieurs modèles peuvent partager un libellé.

### 4.3 `provider`

Le mécanisme d'API utilisé. Ce n'est pas qu'un libellé : il détermine le point de terminaison, le format de la requête, le nom standard de la clé API, la manière d'envoyer le raisonnement et le fonctionnement de la recherche Web.

C'est pourquoi `models.json` seul ne peut pas ajouter un fournisseur inconnu ni un point de terminaison (URL) quelconque.

| provider | Point de terminaison |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` lors d'une recherche Web) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (un LLM local ; l'URL est le `baseUrl` de l'entrée ; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (un routeur compatible OpenAI ; l'URL est le `baseUrl` de l'entrée (celle du routeur), la clé celle de ce routeur (le premier `ROUTER_API_KEY`, le deuxième `ROUTER_2_API_KEY` … : l'`apiKeyEnv` de l'entrée) ; la fenêtre « Routeur compatible OpenAI » de « Clés API / paramètres du LLM local » écrit un modèle d'IA personnalisé pour chaque modèle coché ; pas de `searchUrl`) |

### 4.4 `apiModel`

L'ID de modèle réellement envoyé à l'API du fournisseur.

```text
id       = le nom propre à Yaori
apiModel = le vrai nom du modèle envoyé à l'API
```

Un ID de modèle officiel erroné donne `404 Model not found` ou une erreur semblable, même avec une clé API correcte. Quand vous ajoutez un modèle, vérifiez le véritable ID de modèle de l'API dans la liste des modèles du fournisseur.

### 4.5 `auxModel`

L'`id` du modèle Aux pour la cognition interne légère. Ces tâches utilisent l'`auxModel`, et non le modèle d'IA :

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- Ce doit être un modèle **du même fournisseur** (sinon c'est une erreur). Un modèle peut se nommer lui-même.
- Un seul niveau est suivi (l'`auxModel` d'un `auxModel` n'est pas utilisé).
- La route du modèle Aux est le `fallback` propre au modèle Aux.

### 4.6 `apiKeyEnv`

La variable d'environnement que ce modèle privilégie pour sa clé API. Une lettre majuscule d'abord, puis des lettres majuscules, des chiffres et `_` (2 à 80 caractères).

| provider | Variable standard |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (abonnement) / `NAMAZU_API_KEY` (à l'usage) |
| `router` | `ROUTER_API_KEY` (les entrées écrites par la fenêtre le nomment dans `apiKeyEnv` ; celles des routeurs suivants sont `ROUTER_2_API_KEY` …, et la clé d'un modèle d'un routeur n'est cherchée que sous ce nom : la clé d'un autre routeur n'est jamais utilisée) |

Les clés API saisies dans « Clés API » du menu d'Akane Chat sont écrites dans le `.env` d'IC-Source et de chaque personnage. Sakana a deux entrées : abonnement (`SAKANA_API_KEY`) et à l'usage (`NAMAZU_API_KEY`).

L'**ordre de recherche** est celui de « Définir les clés API » du guide d'utilisation (uniquement ces quatre étapes) : 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_le nom standard → 4. le nom standard (chaque nom une seule fois). Pour un personnage dont l'ID est `chara-1` (l'ID est mis en majuscules et `-` devient `_`) :

Quand `apiKeyEnv` diffère du nom standard (par exemple `MY_OPENAI_KEY`) :

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

Quand `apiKeyEnv` est le nom standard lui-même, ou qu'il est omis (Sakana) :

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**La clé API à l'usage de Sakana est distincte** : avec `"provider": "sakana"` et `"apiKeyEnv": "NAMAZU_API_KEY"`, le nom standard est aussi `NAMAZU_API_KEY` ; seuls `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` sont donc cherchés, et la `SAKANA_API_KEY` d'abonnement n'est **jamais** utilisée (ainsi rien n'est facturé sur l'autre contrat). Pour tout autre `apiKeyEnv` de Sakana, le nom standard est `SAKANA_API_KEY`.

Seul Sakana peut omettre `apiKeyEnv` (`SAKANA_API_KEY`). L'omettre pour un autre fournisseur est une erreur, aussi bien dans le personnage que dans le « Modèle d'IA par défaut » d'Akane Chat, dans Heaven's Door et dans « Ajouter un personnage » (le nom n'est pas déduit du fournisseur). Une valeur vide et `PASTE_KEY_HERE` ne sont pas considérées comme des clés.

Un modèle sans clé API utilisable n'envoie aucune requête et passe aussitôt au repli suivant.

### 4.7 `fallback`

Les modèles utilisés à la place quand le premier ne peut pas l'être, par ordre de préférence.

**Le repli n'a qu'un seul niveau.** Si le `fallback` de A contient B et celui de B contient C, un personnage qui utilise A n'atteint jamais C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Chaque ID doit exister dans `models`.
- Un ID écrit plusieurs fois est essayé autant de fois qu'il est écrit, dans l'ordre écrit (les répétitions ne sont pas fusionnées). Écrire plusieurs fois de suite un modèle qui échoue souvent permet de l'essayer quelques fois avant de passer au suivant (Gemini peut échouer trois fois et répondre au quatrième ou cinquième essai).
- Un modèle dont le service d'IA ne permet aucune utilisation gratuite avec votre clé API passe à la fin de l'ordre pendant environ une heure. Si c'est le premier modèle et que son `auxModel` figure dans `fallback`, l'`auxModel` est essayé d'abord.
- Les modèles avec `selectable: false` peuvent être des cibles de repli.
- Les modèles de `disabledProviders` sont retirés avant l'envoi.
- Écrire le premier modèle lui-même le réessaie au sein de la route (en pratique, une nouvelle tentative).

Les principales raisons de passer au suivant :

- pas de clé API
- panne réseau ; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- le délai sans données (`idleTimeoutSeconds`)
- une réponse cassée ou vide (d'abord réessayée jusqu'à trois fois avec le même modèle ; une fois pour Gemini)

Un blocage par la politique de sécurité d'un fournisseur (HTTP 451 et similaires) n'est pas contourné avec un autre modèle dans la conversation. Seul le traitement interne qui ne devient jamais de la parole, comme la génération de souvenirs, passe au modèle suivant.

### 4.8 `selectable`

Indique si le modèle est proposé comme modèle d'IA d'un personnage (« Ajouter un personnage », Heaven's Door, l'éditeur d'Akane Chat) et comme « Modèle d'IA par défaut ». Omis, il vaut `true`.

Les listes déroulantes suivent l'ordre de `models` (pas celui des noms). Le models.json fourni est rangé dans cet ordre (par éditeur, du plus récent et du plus puissant au moins), les entrées non proposées à côté de leurs semblables. Un modèle d'IA personnalisé créé dans les Paramètres détaillés vient juste après celui dont il a été créé (le premier non personnalisé ayant les mêmes `provider`, `apiModel` et `apiKeyEnv`), dans l'ordre de création. `fugu-ultra` (Sakana Fugu Ultra) est aussi proposé.

`false` ne désactive pas le modèle : il peut toujours être une cible de repli, un `auxModel` et le modèle des personnages qui l'utilisent déjà.

Un modèle est proposé quand toutes ces conditions sont remplies :

1. `selectable` n'est pas `false`
2. son fournisseur n'est pas dans `disabledProviders`
3. ce personnage (ou IC-Source) a une clé API utilisable pour lui

### 4.9 `defaultCharacterModel` (nouveau)

Marque le modèle d'IA initial des nouveaux personnages.

- Quand le paramètre « Modèle d'IA par défaut » d'Akane Chat est choisi et utilisable, c'est lui le modèle initial.
- Sinon, parmi les modèles utilisables, le fournisseur qui vient en premier dans `models.json` est choisi, et son premier modèle avec `defaultCharacterModel: true` (ou à défaut son premier modèle) est le modèle initial.

Plusieurs modèles peuvent avoir `true` (leur ordre décide).

Les marques fournies : ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), pour Sakana Fugu Max (`fugu-max`, abonnement) et Fugu Max (`fugu-max-payg`, à l'usage), XAI Grok 4.7 (`grok-4.7`) : une par clé API. L'ajout d'un personnage choisit parmi les modèles de la première clé trouvée (avec la seule clé à l'usage de Sakana : Fugu Max). Une mise à jour ne change pas les marques d'un models.json installé.

### 4.10 `maxTokens`

Le nombre maximal de tokens de sortie d'une génération. Entier 512 à 131072, 8192 par défaut. Pour un modèle avec `contextWindowTokens`, une valeur qui, augmentée de 1024, atteint `contextWindowTokens` est refusée (il ne resterait aucune place pour l'entrée).

Ce n'est pas la fenêtre de contexte. Une valeur supérieure à la limite réelle du fournisseur ne peut pas dépasser cette limite.

Valeurs fournies (par fournisseur, car les modèles qui comptent la réflexion dans la sortie peuvent être coupés en pleine réponse à 8192) :

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 et 4.7 : 16384 ; l'entrée AuxModel légère claude-opus-4-8-aux : 8192)
Meta, xAI: 16384
```

Les valeurs de votre propre `models.json` restent telles quelles (les données des utilisateurs de 0.8 ne changent que par l'outil de migration).

### 4.11 `contextWindowTokens`

La fenêtre de contexte du modèle, qui sert à décider quelle quantité d'entrée (fiche de personnage, Active Context, Recent Episodic, LongMemory, connaissances, conversation) Yaori y place. Elle n'est pas envoyée à l'API. Entier 2048 à 2000000.

- Omis, **65536** tokens sont supposés pour le budget.
- Le budget d'entrée est la plus petite des deux valeurs « 80 % de la limite » et « limite − limite de sortie − 1024 » du plus petit modèle de la route.
- Une valeur plus grande que la réelle peut donc faire déborder l'entrée sur un modèle de repli. Au-delà du budget d'entrée, le personnage parle quand même, sans erreur : la fiche de personnage, les règles, l'identité acquise, la personne à qui l'on parle et le dernier message sont toujours donnés en entier, la conversation et les souvenirs autant qu'il en tient, et un souvenir qui ne tient pas est laissé de côté en entier, un enregistrement à la fois (« Faire parler un personnage avec un LLM local » dans le guide d'utilisation). Une valeur trop petite laisse moins de place aux souvenirs.

### 4.12 `idleTimeoutSeconds`

Le nombre de secondes d'attente tant que rien n'arrive de l'API. Entier de 1 ou plus, sans limite supérieure, 900 par défaut (une valeur supérieure aux 2147483 s d'un minuteur attend aussi longtemps). La valeur fournie est 900 s (Sakana Fugu Ultra 1800 s). L'argent et l'énergie d'un appel abandonné sont perdus ; ne la rendez donc pas trop courte.

Il repart à zéro chaque fois que des données arrivent : c'est donc **la limite du silence**, et non celle de la requête entière. Les modèles qui réfléchissent longtemps dépassent facilement le délai s'il est trop court.

Pour un modèle d'IA local (`provider` `local`), le temps qu'une requête attend dans la file de l'équilibreur de charge n'est pas compté, et un serveur arrêté ou injoignable termine l'appel sans attendre aussi longtemps (quand rien n'arrive pendant 15 s, le serveur est interrogé, et trois questions de suite sans réponse sous 5 s y mettent fin ; environ 40 s au minimum). La limite propre de 10 minutes de l'équilibreur de charge ne s'applique pas à l'appel d'un personnage ; une valeur supérieure à 600 s est donc utilisée telle quelle.

## 5. `temperature`

```json
"temperature": 1
```

On peut écrire un nombre de 0 à 2, mais **pouvoir l'écrire et qu'il soit envoyé sont deux choses différentes.**

| Fournisseur / modèle | `temperature` |
|---|---|
| Meta (Muse Spark) | envoyé |
| GPT 6 Sol | envoyé uniquement quand le raisonnement est effectivement désactivé (`effort: none`) |
| GPT 6.1 Sol | erreur |
| Autres OpenAI | non envoyé |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | erreur |
| Autres Anthropic | non envoyé |
| Grok 4.3, Grok 4.7 | erreur |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | erreur |
| Sakana | non envoyé |
| Gemini | non envoyé |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

Les deux sont facultatifs. `"reasoning": {}` revient à omettre `reasoning` (rien de spécifié).

- `enabled` : true / false
- `effort` : l'une des sept valeurs `none` `minimal` `low` `medium` `high` `xhigh` `max`

**Tous les modèles n'acceptent pas les sept.** Voir 7.

## 7. Raisonnement par modèle

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort` : `none` `low` `medium` `high` `xhigh` `max` (pas `minimal`)
- `enabled: false` est envoyé comme `effort: none`. `enabled: true` sans `effort` vaut `medium`. Sans `reasoning`, la valeur par défaut du fournisseur (medium) s'applique.
- `{ "enabled": false, "effort": "high" }` et `{ "enabled": true, "effort": "none" }` sont des erreurs.
- `temperature` n'est envoyé qu'avec `effort: none`.
- `verbosity` ne fonctionne que pour ce modèle (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort` : `low` `medium` `high` `xhigh` `max` (ni `none` ni `minimal`)
- `enabled: false` et `temperature` sont des erreurs.

### 7.3 Autres OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) et GPT 6 Astra n'acceptent que `effort` `low` `medium` `high` `xhigh` `max` (`none` et `minimal` sont des erreurs) ; `temperature` et `enabled` sont des erreurs.

Les sept valeurs peuvent être écrites, mais seul `effort` est envoyé, sous la forme `"reasoning": { "effort": "..." }`. `enabled` n'est pas utilisé. L'acceptation de la valeur dépend du modèle.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort` : `low` `medium` `high` `xhigh` `max`
- La réflexion est toujours activée. `enabled: false` et `temperature` sont des erreurs.
- `enabled: true` est envoyé comme la réflexion adaptative d'Anthropic, et `effort` comme `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort` : `low` `medium` `high` `xhigh` `max`
- `temperature` est une erreur.
- Avec `enabled: false`, la réflexion `between_tools` est utilisée, et seuls `low` `medium` `high` sont autorisés (`xhigh` et `max` sont des erreurs).

### 7.6 Autres Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` est envoyé comme `thinking.type` (true : `adaptive`, false : `disabled`) et `effort` comme `output_config.effort`. Le fournisseur peut refuser une combinaison que le modèle ne prend pas en charge. Les points suivants sont vérifiés au démarrage, d'après les spécifications officielles :

- Claude Fable 5.2 (fourni), Fable 5.1, Fable 5 : la réflexion adaptative est toujours activée, donc `enabled: false` est une erreur. `effort` vaut `low` `medium` `high` `xhigh` `max`. `temperature` est une erreur.
- Claude Opus 5 : `enabled: false` est une erreur avec `effort` `xhigh` ou `max` (l'API renvoie 400 pour cette combinaison).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`) : absent du `models.json` fourni (son retrait officiel a lieu le 2026-10-15 ou après). Si vous l'écrivez dans votre propre `models.json`, les vérifications sont : un modèle de réflexion étendue manuelle (`thinking.type: "enabled"` avec `budget_tokens`), non adaptatif et sans `output_config.effort`. Aucun budget de réflexion n'est implémenté, donc `enabled: true` et `effort` sont des erreurs (`enabled: false` ou omis). Sa fenêtre de contexte est de 200K.
- L'entrée légère de Claude Opus 4.8 `claude-opus-4-8-aux` (l'`auxModel` de Claude 4.x à la place de Claude Haiku 4.5) : le même `apiModel` que le `claude-opus-4-8` ordinaire, `selectable: false` (non proposé comme modèle d'un personnage ; l'exclusion tient à `selectable` dans `models.json`, pas au code), `maxTokens` 8192 et `"reasoning": { "enabled": false, "effort": "low" }` (réflexion désactivée, effort le plus bas). C'est l'`auxModel` de `claude-opus-4-8` et de `claude-opus-4-7` et le premier `fallback` de `claude-haiku-5-5`. Il est facturé comme Opus 4.8 (5 $ / 25 $ par MTok) ; le travail interne coûte donc plus qu'avec Haiku 4.5 (1 $ / 5 $).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort` : `high` `xhigh` `max` uniquement (officiellement : `high` et `xhigh` ; `max` est accepté et traité comme `xhigh` ; tous les Fugu sont vérifiés de la même façon)
- Seul `"reasoning": { "effort": "..." }` est envoyé. Il n'y a pas d'`enabled` ; l'écrire est une erreur.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- La réflexion est activée par défaut. Elle se bascule avec `enabled` (true / false), envoyé sous la forme `"chat_template_kwargs": { "thinking": true|false }`. `effort` ne figure pas dans la spécification officielle ; l'écrire est donc une erreur.
- `max_output_tokens` (`maxTokens`) inclut les tokens de réflexion (la valeur officielle par défaut est 65 536). Le `maxTokens` fourni est 32768 (4.10).
- La fenêtre de contexte est de 256K (le `contextWindowTokens` fourni est 256000).
- Conversations suivies : la spécification officielle indique que l'API est sans état et que l'`output` de la réponse précédente (y compris le `namazu_encrypted_content` d'une recherche Web effectuée) est ajouté sans modification à l'`input` de la requête suivante. Pour la parole (l'intervention et la réécriture du brouillon ; ni SpeechIntent ni la génération de souvenirs), le personnage garde en mémoire le dernier `output` terminé de la discussion et le place devant l'`input` de la requête de parole suivante. Seule la dernière réponse de chaque discussion est gardée, seulement pour le même `apiModel` et seulement tant que le processus du personnage fonctionne (rien n'est écrit dans un fichier ; la première intervention après un redémarrage commence sans elle). Une requête échouée abandonne la sortie gardée, et la requête suivante repart de zéro. Au plus 64 discussions sont gardées (la plus ancienne est abandonnée en premier) et une entrée fait au plus 2 Mio (au-delà, c'est journalisé et non rejoué). Fugu et les autres fournisseurs ne sont pas concernés.

### 7.9 Gemini

Il est envoyé comme `thinkingConfig.thinkingLevel` ; les valeurs acceptées dépendent du modèle (les niveaux de réflexion officiels) :

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
les autres 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) est absent du `models.json` fourni (les listes de repli nomment Gemini 3.5 Flash-Lite ; son arrêt officiel a lieu le 2027-05-07 ou après). Si vous l'écrivez dans votre propre `models.json`, les vérifications ci-dessus s'appliquent.

Toute autre valeur (`none`, `xhigh`, `max`, ou `minimal` là où il n'est pas pris en charge) est une erreur au démarrage. Sans `effort`, aucun `thinkingConfig` n'est envoyé et le niveau par défaut du modèle s'applique. `enabled` n'est pas utilisé.

Il n'existe pas de champ `thinkingLevel` (c'est une erreur). Utilisez `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Normalement Chat Completions, avec `effort` envoyé comme `reasoning_effort`.
- Lors d'une recherche Web, Responses, avec `"reasoning": { "effort": "..." }`. Dans ce cas `none` n'est pas autorisé, et `max` seulement avec Muse Spark 1.3.
- `temperature` est envoyé dans les deux cas. `enabled` n'est pas utilisé.

`medium` est valide, mais Yaori appelle le modèle plusieurs fois dans un même tour (SpeechIntent et la parole, ...), donc les attentes s'additionnent. Si la rapidité des réponses compte, commencez par `"reasoning": {}` (rien de spécifié) et essayez `low`, etc., au besoin.

### 7.11 xAI (Grok 4.3, Grok 4.7 ; un nouveau fournisseur)

- `effort` de Grok 4.3 (`apiModel: grok-4.3`) : `none` `low` `medium` `high` `xhigh`
- `effort` de Grok 4.7 (`apiModel: grok-4.7`) : `low` `medium` `high` `xhigh`
- `enabled` et `temperature` sont des erreurs.
- Seul `"reasoning": { "effort": "..." }` est envoyé.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort` : `low` `medium` `high` `xhigh` `max` (fourni : `low`)
- La réflexion adaptative est activée par défaut. `enabled: false` et `temperature` sont des erreurs.
- La réflexion compte dans la limite de sortie, donc `maxTokens` vaut 32768.
- C'est l'`auxModel` de Claude 5 et ultérieurs (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). Quand il ne peut pas être utilisé, son propre `fallback` passe à `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort` : `low` `medium` `high` uniquement (envoyé comme `thinkingLevel`)
- L'API ignore `temperature` ; l'écrire est donc une erreur. `enabled` n'est pas utilisé.
- Fourni avec `maxTokens` 32768 (la réflexion compte dans la sortie ; 8192 pourrait donc couper court une réponse complexe).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) est identique, avec `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) est comme Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) est identique, avec `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort` : `minimal` `low` `medium` `high` `xhigh` `max` (pas de `none` ; `max` aussi lors d'une recherche Web)
- La prise en charge de `temperature` n'est pas confirmée ; l'écrire est donc une erreur.
- Fourni avec `"reasoning": {}` (laissé au modèle). Il coûte environ quatre fois Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) est identique (`effort` de `minimal` à `max`, pas de `none`, `temperature` est une erreur). Sans effort, l'API réfléchit en `max` ; il est donc fourni avec `"effort": "low"`. Le modèle Aux (`auxModel`) des modèles Meta est Muse Ember (environ un dixième du prix de Muse Spark).

### 7.15 Un LLM local (`provider: local`)

- le modèle de parole peut aussi être un LLM local, et la recherche Web aussi passer par un LLM local. Un serveur qui répond comme le Chat Completions d'OpenAI (Ollama, le serveur de llama.cpp, vLLM, etc.) devient le modèle d'IA d'un personnage.
- `baseUrl` : l'URL /v1 du serveur (un modèle fourni sur un seul GPU, llama-server : `http://<address of that PC>:8096/v1` ; Ollama : `http://<address of that PC>:11434/v1`). Sans elle, le modèle n'est pas enregistré et il est ignoré sans appel (comme un modèle sans sa clé API). « Modifier » du personnage et le modèle d'IA par défaut des paramètres d'Akane Chat l'affichent avec « (URL non définie) » : choisissez-le, puis saisissez l'URL dans [Paramètres détaillés].
- `searchUrl` : l'URL du SearXNG pour la recherche Web (`http://<address of that PC>:8888`). Un LLM local reçoit l'outil de recherche `web_search` quand il a de quoi chercher ; quand il l'appelle, le personnage effectue la recherche et renvoie les résultats (par défaut jusqu'à 4 recherches par réponse, que « Recherches par prise de parole » dans « Cognition / mémoire » du personnage change de 1 à 20 ; quand d'autres résultats ne tiendraient plus dans le contexte du modèle (`contextWindowTokens`), les recherches s'arrêtent là et il répond avec ce qu'il a trouvé ; les 5 premiers résultats ; les sources après la réponse). Où il cherche : le SearXNG de `searchUrl` ou, à défaut, l'API Brave Search avec la clé API « Brave Search (recherche Web) » du personnage (`BRAVE_SEARCH_API_KEY`). Sans l'un ni l'autre, pas de recherche. `setup-searxng` installe SearXNG (avec le format json activé).
- `apiKeyEnv` : facultatif, uniquement pour un serveur qui demande une clé (sans lui, `LOCAL_LLM_API_KEY` est cherché, et l'appel a lieu aussi sans clé).
- `reasoning` : `enabled` uniquement. `false` désactive la réflexion (`reasoning_effort: "none"` et `chat_template_kwargs.enable_thinking: false` sont envoyés). `effort` est une erreur. `temperature` de 0 à 2 ; `verbosity` est une erreur.
- Deux sont fournis (tous deux non enregistrés) : `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) et `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Chacun est son propre modèle Aux, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, et `fallback` contient tous les fournisseurs, comme les autres modèles (un modèle sans sa clé est ignoré ; supprimez le repli dans [Paramètres détaillés] pour rester hors du cloud).
- Deux pour Gemma 4 12B : `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) et son Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). Chaque [Paramètres détaillés] reçoit son URL. Plusieurs GPU sont utilisés via l'URL unique de l'équilibreur (quand « Ajouter des modèles d'IA locaux » l'a installé sur plusieurs GPU ; `…:11434/v1`) ; les deux reçoivent donc la même URL (une autre seulement quand l'Aux tourne sur son propre serveur).
- Deux pour Qwen3.5 9B : `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) et son Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). Pour un GPU de 11 à 12 Go. Utilisés comme Gemma 4 12B (avec `--multi-gpu`, l'URL unique de l'équilibreur pour les deux).
- Pour l'installer sur ce PC (ou un autre PC du LAN), utilisez « Ajouter des modèles d'IA locaux » de la page des paramètres de Yaori : un modèle fourni sur un seul GPU tourne sur le llama-server de llama.cpp (port 8096, longueur de contexte 32768) ; un modèle sur tous les GPU et un candidat non fourni tournent sur Ollama, qui fixe la longueur de contexte (port 11434, `OLLAMA_CONTEXT_LENGTH`, 32768 par défaut). Pour un autre modèle, ajoutez une entrée avec le nom de ce modèle dans `apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Les modèles de Mistral AI. Ils sont appelés à `https://api.mistral.ai/v1/chat/completions`, avec la clé de la ligne Mistral AI de « Clés API » (`MISTRAL_API_KEY`). Mistral est une entreprise française ; la conversation va aux serveurs de Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort` : `low` `medium` `high` (fourni : `medium`). Seul `reasoning_effort` est envoyé.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort` : `none` `high` (fourni : `none`). Seul `reasoning_effort` est envoyé.
- `enabled` et `temperature` sont des erreurs.
- Il lit les images (`vision: true`). Recherche Web seulement quand le personnage a une clé de l'API Brave Search, avec le même outil (`web_search`) qu'un LLM local.
- Deux sont fournis : `mistral-large-4` (son modèle Aux est `mistral-small-4`, `contextWindowTokens` 1048576) et `mistral-small-4` (`apiModel: mistral-small-2603` ; son propre modèle Aux, `contextWindowTokens` 256000) ; tous deux `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- Les modèles de DeepSeek. Ils sont appelés à `https://api.deepseek.com/chat/completions`, avec la clé de la ligne DeepSeek de « Clés API » (`DEEPSEEK_API_KEY`). DeepSeek est une entreprise chinoise ; la conversation va aux serveurs de DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) et DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort` : `none` `low` `high` `max` (fourni : `high` ; `none` ne raisonne pas). Seul `reasoning_effort` est envoyé.
- `enabled` et `temperature` sont des erreurs.
- Flash lit les images (`vision: true`) ; Pro seulement le texte. Recherche Web seulement quand le personnage a une clé de l'API Brave Search, avec le même outil (`web_search`) qu'un LLM local.
- Deux sont fournis : `deepseek-v4-pro` (son modèle Aux est `deepseek-flash`) et `deepseek-flash` (son propre modèle Aux), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Les modèles Kimi de Moonshot AI. Ils sont appelés à `https://api.moonshot.ai/v1/chat/completions`, avec la clé de la ligne Moonshot AI Kimi de « Clés API » (`MOONSHOT_API_KEY`). Moonshot AI est une entreprise chinoise ; la conversation va aux serveurs de Moonshot AI.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) raisonne toujours. `effort` : `low` `high` `max` (fourni : `high`). Seul `reasoning_effort` est envoyé.
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) raisonne lui aussi toujours. `effort` : `low` `medium` `high` `xhigh` `max` (fourni : `high`). Cette plage est écrite dans les `capabilities` de son entrée (7.19).
- `enabled` et `temperature` sont des erreurs.
- Les deux lisent les images (`vision: true`). Recherche web seulement si le personnage a une clé API Brave Search, avec le même outil (`web_search`) qu'un LLM local.
- Deux sont fournis : `kimi-k3.1-pro` et `kimi-k3.2-flash` (chacun son propre modèle Aux), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 Ce que l’entrée d’un modèle déclare accepter (`capabilities`)

- Pour un nouveau modèle que les tables du produit (7.1 à 7.18) ne nomment pas, son entrée peut déclarer dans `capabilities` ce qu’il accepte. Pour un modèle qui les déclare, les Détails proposent ces valeurs à la place de la table du produit, et la vérification au démarrage et les requêtes s’y tiennent (une valeur hors de celles-ci est une erreur). Le Kimi K3.2 Flash fourni (7.18) écrit lui aussi sa plage ainsi.
- Écrit ainsi : `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. Les quatre sont écrits. `effortsWhenDisabled` et `effortsWhenEnabled` (une partie de `efforts`) sont facultatifs : les niveaux avec la réflexion désactivée ou activée.
- Seul ce que la requête du fournisseur envoie peut être déclaré : `reasoningEnabled` pour `anthropic` et `sakana`, `temperature: true` pour `meta` ; `verbosity` est vide (`[]`) pour tous les fournisseurs. `efforts` peut être déclaré pour tous. `local` et `router` n’en acceptent aucun (une erreur).
- Des `capabilities` d’une autre forme (un champ ou un niveau inconnu, une valeur écrite deux fois, un réglage qui ne peut pas être déclaré) sont une erreur au démarrage.
- Une mise à jour donne à un modèle fourni par le produit les `capabilities` du produit (retirées si l’entrée du produit n’en a pas, comme `pricing`). Un modèle que vous avez ajouté garde les siennes.

## 8. `verbosity`

```json
"verbosity": "medium"
```

L'une des valeurs `low` `medium` `high`, **pour GPT 6 Sol uniquement**. Sur tout autre modèle, c'est une erreur au démarrage. Elle est envoyée comme `"text": { "verbosity": "..." }` de l'API Responses d'OpenAI.

## 9. Modèles d'embedding (`embeddingModels` et l'`embedding` de chaque modèle)

Les modèles d'embedding servant à rappeler les souvenirs à long terme et la mémoire de recherche. Ils sont listés dans `embeddingModels`, et **chaque modèle d'IA nomme ceux qu'il utilise avec `embedding`** (un attribut du modèle d'IA, comme son modèle Aux). Un personnage utilise ceux de son modèle d'IA et n'en change pas pendant qu'un modèle de repli répond. Un modèle nommé (coché) est utilisé quoi qu'il arrive ; un modèle non nommé n'est jamais utilisé (surtout pour la facturation). Il n'y a pas de sections `longMemory` et `semanticKnowledge` dans `settings.json` (avec elles, le personnage ne démarre pas).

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

| Champ | Signification |
|---|---|
| `id` | Obligatoire. 1 à 80 lettres, chiffres, `.`, `_`, `-` ; distinct dans la liste |
| `label` | Obligatoire. Le nom affiché (1 à 120 caractères) |
| `provider` | Obligatoire. `openai` / `google` / `openai-compatible` (un serveur compatible OpenAI, comme un LLM local) / `sparse` (un serveur d'embeddings creux, la clé par mots-clés ; le serveur répond à POST `/embed_sparse` ; ni `size` ni `dimensions`) / `router` (un modèle d'embedding du routeur compatible OpenAI : `baseUrl` est l'URL du routeur, `apiKeyEnv` est `ROUTER_API_KEY` ; écrit par la fenêtre du routeur ; le personnage interroge `<baseUrl>/embeddings` comme il interroge un serveur compatible OpenAI ; ce n'est pas un serveur local, la valeur par défaut locale ne le choisit donc pas) |
| `model` | Obligatoire. 1 à 160 caractères |
| `size` | Facultatif. Les dimensions que produit le modèle (affichées ; entier 1 à 65536) |
| `dimensions` | Les dimensions demandées (entier 1 à 65536). Obligatoire pour Google Gemini ; pour OpenAI, local et router, envoyé seulement s'il est écrit |
| `baseUrl` | L'URL jusqu'à `/v1` (http ou https). Par défaut pour openai : `https://api.openai.com/v1`. Un modèle local est « enregistré » (utilisable) dès qu'elle est écrite. Pas pour google. Obligatoire pour `router` (l'URL du routeur) |
| `apiKeyEnv` | Par défaut `OPENAI_API_KEY` pour openai, `GEMINI_API_KEY` pour google et `ROUTER_API_KEY` pour router (la fenêtre du routeur écrit le nom de la clé de ce routeur : `ROUTER_2_API_KEY` …). Facultatif pour les modèles locaux |
| `pricing` | Facultatif. Dollars US par million de tokens (`usdPer1MTokens`, sortie 0 ; « pricing » ci-dessous), pour le coût dans le CSV d'utilisation d'AI Model Activity |
| `recallFloor` | Facultatif. Le seuil de rappel (0 à 1) : les souvenirs et connaissances ayant au moins cette similarité selon ce modèle sont ses candidats (à partir de la moitié si aucun ne l'atteint). S'il n'est pas écrit : 0.22 pour les denses (`openai`, `google`, `openai-compatible`, `router`), 0 pour `sparse` (un score creux est la somme des produits des poids des tokens communs, pas une similarité ; tout ce qui dépasse 0 est donc candidat). Les modèles donnent des similarités différentes ; chacun a donc le sien. Il peut aussi être modifié à l'écran à côté des dimensions |
| `dense` | Facultatif. Pour un modèle `sparse` uniquement (un booléen). Avec `true`, son serveur est aussi interrogé sur le vecteur dense dans la même requête ; celui-ci est stocké dans la même ligne que les poids, et le rappel fusionne par rang la liste des poids et celle des vecteurs denses. Un changement régénère les souvenirs et les connaissances. `false` reste tel qu'il est écrit (une mise à jour n'ajoute que ce qui n'est pas écrit). À l'écran : « Utiliser aussi le vecteur dense » dans les Paramètres détaillés |
| `denseRecallFloor` | Facultatif. Pour un modèle `sparse` uniquement (0 à 1). Le seuil de la liste dense ; 0.22 s'il est omis |
| `vision` | Facultatif. Pour un modèle `google` ou `openai-compatible` uniquement (true ou false). Avec `true`, le modèle crée aussi des vecteurs des images dont le Character se souvient (les PNG collés dans ses chats) ; ils sont dans le même espace que les mots, de sorte qu'une image peut être retrouvée par ce qu'elle montre. Mots seulement s'il est omis |
| `visionLimits` | Facultatif, seulement avec `vision` `true`. La plus grande image donnée au modèle (écrite comme sous « visionLimits » plus bas ; un modèle Google n'est tenu qu'à `maxBytes`). Une image plus grande est réduite en entier, en gardant sa forme, avant d'être envoyée. Les deux de Google fournis ont `maxBytes` 14000000, les deux Qwen3-VL-Embedding `patchSide` 32 et `maxPatches` 1800 (la plus grande image du modèle) |
| `inputFormat` | Facultatif. Pour un modèle `openai-compatible` uniquement. `qwen3-vl-embedding` : chaque texte et chaque image est envoyé écrit dans la forme propre à Qwen3-VL-Embedding (son modèle de chat avec l'instruction "Represent the user's input."), car llama-server de llama.cpp donne au modèle ce qu'il reçoit tel quel. Une image part comme un objet de parties avec le PNG en URL de données (`{"content": [...]}`), un vecteur chacune. Sans lui, un texte est envoyé tel quel |

La liste fournie (`embeddingModels`) propose ces modèles au choix : OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. D'abord ceux-ci : OpenAI `text-embedding-3-small` (1536) et `text-embedding-3-large` (3072), Google `gemini-embedding-2` en 1536 et 3072 dimensions, et les locaux Qwen3-Embedding 0.6B (1024), 4B (2560) et 8B (4096) (noms de modèles d'Ollama ; inutilisables tant que `baseUrl` n'est pas écrit. Pour les faire tourner avec Ollama sur ce PC, installez-les sous « Embedding » dans « Ajouter des modèles d'IA locaux » de la page des paramètres (cela installe Ollama, télécharge le modèle, vérifie l'URL `http://127.0.0.1:11434/v1` et la définit). Avec Ollama sur un autre PC du LAN : « Utiliser depuis d'autres PC du LAN. » dans la fenêtre de ce PC, [Vérifier la connexion] avec son adresse sous [Serveur local / autre PC] de « Ajouter des modèles d'IA locaux » sur le PC de Yaori, et `baseUrl` vaut `http://<that PC's address>:11434/v1`). On peut ajouter autant de LLM locaux que l'on veut. Les dimensions d'un modèle local (`dimensions`) peuvent aussi être saisies à l'écran. Le seuil (`recallFloor`) est fourni à 0.22 pour chacun d'eux. S'y ajoute `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (la clé par mots-clés ; utilisable dès que le `baseUrl` du serveur que vous préparez est écrit ; BGE-M3 sous « Embedding » dans « Ajouter des modèles d'IA locaux » en installe un sur ce PC (cet écran exécute `setup-bge-m3-sparse`) ; jamais par défaut, utilisé seulement s'il est coché ; il est aussi fourni avec `"dense": true, "denseRecallFloor": 0.22`, utilisant les poids creux de BGE-M3 et son vecteur dense issus du même calcul (ColBERT n'est pas utilisé) ; le `recallFloor` d'un modèle `sparse` vaut 0 s'il n'est pas écrit). Les entrées locales Qwen3-VL-Embedding, 2B (`qwen3-vl-embedding-2b`, 2048) et 8B (`qwen3-vl-embedding-8b`, 4096) (seuil 0,22), sont fournies avec `"vision": true` et `"inputFormat": "qwen3-vl-embedding"` (images et mots dans un même espace). Elles tournent sur llama-server de llama.cpp, pas sur Ollama, et ne sont utilisables qu'une fois `baseUrl` écrit : « Embedding des images (Qwen3-VL-Embedding) » sous « Embedding » dans « Ajouter des modèles d'IA locaux » en installe un sur ce PC (il télécharge llama.cpp (la version : « Version GPU et version CPU » dans le guide de l'utilisateur) ainsi que le GGUF et la partie vision du modèle, environ 2,7 Go pour 2B et 9,2 Go pour 8B, démarre le serveur à `http://127.0.0.1:8095/v1`, que start-all démarre ensuite, et le règle).

**L'`embedding` de chaque modèle d'IA** : un tableau d'ID de la liste (chacun une seule fois). Avec plusieurs, chacun produit ses propres vecteurs et le rappel cherche avec tous à la fois (ce que l'un d'eux trouve est rappelé ; le temps et le coût augmentent avec leur nombre). Les résultats des modèles (chacun coupé par son propre seuil) et ceux de la recherche par mots-clés (BM25) sont fusionnés par rang (RRF), pas par similarité. `[]` n'en utilise aucun (recherche textuelle seule). **Sans lui, la valeur par défaut** :

1. le modèle à 1536 dimensions de la même société (modèles d'IA OpenAI : `openai-3-small` ; modèles d'IA Google : `gemini-1536` ; un modèle d'IA du routeur : le modèle d'embedding du routeur dont on sait qu'il a 1536 dimensions (`dimensions`, sinon `size`, vaut 1536 ; le premier de la liste))
2. sinon un LLM local enregistré (une entrée locale avec `baseUrl` ; le premier de la liste)
3. sinon celui à 1536 dimensions d'une société dont la clé API est enregistrée (OpenAI, puis Google)

La valeur par défaut n'est pas enregistrée mais décidée à l'utilisation. Tant qu'il n'y en a aucune, seule la recherche textuelle est utilisée, et une clé enregistrée plus tard est utilisée aussitôt. Anthropic, Sakana, xAI et Meta n'ont pas de modèle d'embedding ici (leur valeur par défaut est le 2 ou le 3).

Les vecteurs sont conservés par type, modèle et dimensions demandées : un autre modèle laisse les vecteurs précédents, et revenir en arrière ne régénère rien. Après un changement, les vecteurs des nouveaux modèles sont produits à tour de rôle. Habituellement, les modèles se choisissent en bas des Paramètres détaillés de « Modifier » du personnage d'Akane Chat (« Modèle d'embedding » : « Utiliser le modèle par défaut » ou, décoché, les cases de la liste et l'enregistrement des LLM locaux).

**Échecs d'embedding** : quand l'embedding échoue alors qu'une clé API est définie (clé invalide, limites, panne du service), `[ERROR] [Embedding] ...` est journalisé (seulement les 4 derniers caractères de la clé ; le même échec au plus une fois par heure). Pendant ce temps, la recherche de souvenirs continue avec la recherche textuelle. Il ne bascule jamais vers un autre modèle. Un modèle qui ne répond pas en 5 minutes est abandonné et traité comme un échec.

## 10. Tableau récapitulatif par fournisseur

| Fournisseur / modèle | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | seulement si désactivé | utilisé | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | erreur | false est une erreur | low/medium/high/xhigh/max | erreur |
| Autres OpenAI | non envoyé | non utilisé | dépend de l'API | erreur |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | erreur | false est une erreur | low/medium/high/xhigh/max | erreur |
| Claude Sonnet 5.5 | erreur | utilisé | low/medium/high/xhigh/max (low/medium/high avec false) | erreur |
| Claude Fable 5.2, Fable 5.1, Fable 5 | erreur | false est une erreur | low/medium/high/xhigh/max | erreur |
| Claude Opus 5 | erreur | false pas avec xhigh/max | low/medium/high/xhigh/max | erreur |
| Claude Haiku 4.5 (absent du models.json fourni) | non envoyé | true est une erreur | erreur (pas d'effort) | erreur |
| Autres Anthropic | non envoyé | envoyé comme thinking.type | dépend de l'API | erreur |
| Fugu (tous les modèles) | non envoyé | erreur | high/xhigh/max | erreur |
| Namazu | non envoyé | chat_template_kwargs.thinking | erreur (pas d'effort) | erreur |
| Gemini | non envoyé (Gemini 4 : erreur) | erreur | selon le modèle (7.9 ; omis : la valeur par défaut) | erreur |
| Meta (Muse Spark) | envoyé | non utilisé | dépend de l'API (Responses : pas de none, max seulement 1.3) | erreur |
| Grok 4.3 | erreur | erreur | none/low/medium/high/xhigh | erreur |
| Grok 4.7 | erreur | erreur | low/medium/high/xhigh | erreur |
| Mistral Large 4 | erreur | erreur | low/medium/high | erreur |
| Mistral Small 4 | erreur | erreur | none/high | erreur |
| DeepSeek V4 Pro | erreur | erreur | none/low/high/max | erreur |
| DeepSeek V4.1 Flash | erreur | erreur | none/low/high/max | erreur |
| Kimi K3.1 Pro | erreur | erreur | low/high/max | erreur |
| Kimi K3.2 Flash | erreur | erreur | low/medium/high/xhigh/max | erreur |
| Claude Haiku 5.5 | erreur | false est une erreur | low/medium/high/xhigh/max | erreur |
| Gemini 4 Carbon | erreur | erreur | low/medium/high | erreur |
| Muse Wonder, Muse Ember | erreur | erreur | de minimal à max (pas de none) | erreur |
| Gemini 4 Hydrogen | erreur | erreur | low/medium/high/xhigh | erreur |
| Gemini 4 Neon | erreur | erreur | low/medium/high/xhigh | erreur |
| Gemini Helium | erreur | erreur | minimal/low/medium/high/xhigh | erreur |

## 11. Modèles d'entrée

### 11.1 Un modèle de conversation sans raisonnement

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

### 11.2 Un modèle avec raisonnement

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

N'utilisez que des valeurs d'`effort` acceptées par le modèle.

## 12. Ajouter un nouveau modèle

1. Choisissez le fournisseur (l'un des huit de 3.).
2. Vérifiez l'ID officiel du modèle de l'API dans la liste des modèles du fournisseur.
3. Choisissez un `id` unique pour Yaori.
4. Écrivez l'ID officiel de l'API dans `apiModel`.
5. Écrivez dans `auxModel` le modèle Aux, un modèle léger du même fournisseur (ou le modèle lui-même).
6. Choisissez la variable de la clé API (avec le nom standard, la clé API saisie dans « Clés API » d'Akane Chat est utilisée).
7. Réglez `maxTokens` sur la sortie maximale du modèle et `contextWindowTokens` sur sa fenêtre de contexte réelle.
8. Vérifiez quelles valeurs de raisonnement il accepte. Pour la conversation courante, ne l'augmentez pas plus que nécessaire.
9. Listez explicitement les modèles de `fallback`.
10. `selectable: true` uniquement si les personnages doivent pouvoir le choisir ; `defaultCharacterModel: true` pour en faire le modèle initial des nouveaux personnages.
11. Mettez la même définition dans le `config\models.json` des personnages qui l'utilisent et dans celui d'IC-Source.
12. Redémarrez ces personnages et cherchez d'éventuelles erreurs dans `console.txt` et « Erreurs récentes ».
13. Dans AI Model Activity, vérifiez le modèle réellement utilisé, les replis et les temps de réponse.

## 13. Erreurs fréquentes

### 13.1 Croire que `id` et `apiModel` sont identiques

Ils ne le sont pas. `id` est le nom propre à Yaori ; `apiModel` est le nom officiel de l'API.

### 13.2 Écrire la fenêtre de contexte dans `maxTokens`

Non. `maxTokens` est la limite de sortie ; `contextWindowTokens` est la limite de l'entrée et de la sortie ensemble.

### 13.3 S'attendre à ce que le repli d'un repli soit utilisé

Il ne l'est pas. Le repli n'est que le seul niveau écrit dans le premier modèle. `auxModel` n'a lui aussi qu'un niveau.

### 13.4 Écrire un modèle d'un autre fournisseur dans `auxModel`

C'est une erreur. `auxModel` doit être un modèle du même fournisseur.

### 13.5 S'attendre à ce que `selectable: false` désactive un modèle

Ce n'est pas le cas. Cela le retire seulement des choix ; il peut toujours être une cible de repli ou un `auxModel`. Pour l'arrêter complètement, utilisez `disabledProviders`.

### 13.6 S'attendre à ce que les sept valeurs de `reasoning.effort` fonctionnent partout

Ce n'est pas le cas. Les valeurs communes sont un sur-ensemble ; vérifiez les limites de chaque modèle en 7.

### 13.7 S'attendre à ce que `none` désactive la réflexion de Gemini

Ce n'est pas le cas. `none` ne peut pas être écrit pour Gemini : le personnage ne démarre pas avec. Voir 7.9 pour les valeurs que l'on peut écrire.

### 13.8 Modifier uniquement le `models.json` d'IC-Source

Les personnages existants ne changent pas. Un personnage utilise le `config\models.json` de son propre dossier.

### 13.9 Écrire `thinkingLevel` ou `together`

Aucun des deux n'est accepté ; ce sont des erreurs au démarrage. L'outil de mise à jour ne les répare pas ; supprimez-les à la main.

## 14. Ce que `models.json` ne définit pas

- le modèle d'IA qu'utilise un personnage (le `model` de la fiche de personnage, choisi dans « Ajouter un personnage », Heaven's Door ou l'éditeur d'Akane Chat)
- le « Modèle d'IA par défaut » (un paramètre d'Akane Chat, enregistré comme `defaultModel` dans `config\settings.json` ; utilisé à la place quand le modèle d'IA propre d'un personnage n'a pas de clé API ou que son fournisseur est désactivé)
- l'activation ou non de la recherche Web (un paramètre de la fiche de personnage)
- les paramètres de cognition, comme le nombre d'éléments d'Active Context, et humain / prothèse / androïde (fiche de personnage)
- l'URL de l'API de conversation, ou un fournisseur inconnu

## 15. Comment l'aborder en pratique

`models.json` n'est pas qu'une liste de modèles, c'est la **table de routage des modèles** de chaque personnage. Les six champs les plus importants :

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

Pour un nouveau modèle, vérifiez d'abord que la conversation ordinaire fonctionne avec un raisonnement vide, puis n'augmentez le raisonnement qu'au besoin ; les problèmes sont ainsi plus faciles à isoler.

Pour la conversation courante, le raisonnement le plus élevé n'est pas toujours le meilleur. Un tour appelle les modèles plusieurs fois (SpeechIntent → parole, ...), si bien que le temps de réflexion de chaque appel s'accumule au fil de la conversation. Les tâches internes légères vont à l'`auxModel` ; un modèle rapide y est donc un bon choix.

## 16. Référence des valeurs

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

## 17. Pour finir

« Peut être défini » distingue dans ce manuel trois niveaux :

1. **Yaori l'accepte-t-il dans `models.json` ?** (la vérification au démarrage)
2. **Yaori le met-il réellement dans la requête à l'API ?** (la manière d'envoyer à chaque fournisseur)
3. **Le fournisseur / modèle accepte-t-il la valeur ?** (la spécification propre de l'API)

Quand vous ajoutez ou modifiez des modèles, garder ces trois niveaux séparés aide à isoler les erreurs de configuration.

## 18. Modèles de génération d'images (`imageModels`)

Les modèles de génération d'images auxquels un personnage peut demander une image depuis son intervention (« Images PNG » du guide d'utilisation). Une liste distincte des modèles de conversation (`models`), et **facultative**. Le models.json fourni contient 23 entrées d'OpenAI, Google, xAI et Meta (le tableau ci-dessous). Un personnage en choisit une comme « Modèle d'image » dans l'éditeur de Heaven's Door ou lors de sa création dans « Ajouter un personnage » (Gold Experience), dans les Paramètres détaillés du modèle d'IA (la ligne qui suit le modèle d'embedding) (l'`imageModel` de la fiche ; avec « (aucun) », il ne fait pas d'images). La valeur par défaut d'un nouveau personnage est la **première** entrée de cette liste dont le `provider` est le `provider` de son modèle d'IA (la liste fournie va du plus récent au plus ancien ; si vous ajoutez des entrées, placez en premier celle que vous voulez par défaut). S'il n'y a aucune entrée de ce `provider` (Anthropic, Sakana), ou aucune proposée faute de clé, rien n'est choisi. Un modèle d'image choisi dans les Paramètres détaillés des paramètres d'Akane Chat va dans `defaultImageModel` du `config/settings.json` d'IC-Source, et les nouveaux personnages démarrent avec lui (distribué aussi par « Appliquer à tous les personnages »). Un ID choisi absent de cette liste est une erreur au démarrage de ce personnage.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Champ | Obligatoire | Type / plage | Par défaut |
|---|---|---|---|
| `id` | oui | lettres, chiffres, `.` `_` `-`, 1 à 80 caractères, unique (son propre espace de noms, distinct de l'`id` des modèles de conversation) | — |
| `label` | oui | 1 à 120 caractères (le nom affiché à l'écran) | — |
| `provider` | oui | `openai` / `google` / `xai` / `meta` / `local` / `router` (un modèle d'image du routeur compatible OpenAI ; écrit par la fenêtre du routeur) | — |
| `model` | oui | 1 à 160 caractères ; le nom de modèle envoyé au service | — |
| `apiKeyEnv` | non | `^[A-Z][A-Z0-9_]{1,79}$` ; pour local, envoyé comme jeton Bearer seulement s'il est écrit | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local aucun |
| `baseUrl` | obligatoire pour local et router, interdit pour google | l'URL `/v1` compatible OpenAI (http ou https ; un `/` final est retiré) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | non | `WIDTHxHEIGHT` (chacun 64 à 2048, p. ex. `1024x1024` ; dans la surface de `bestSize` s'il est défini, chacun 64 à 4096) | `1024x1024` |
| `bestSize` | non (`local` uniquement) | `WIDTHxHEIGHT` (chacun 64 à 4096) : la taille où son modèle donne le meilleur (ce que le serveur d'images indique dans `/health`, rempli par « Vérifier la connexion » dans l'écran des paramètres ; peut être écrit à la main). La plus grande taille dessinée ; les écrans de paramètres ne proposent pas plus grand | aucun (chaque côté jusqu'à 2048) |
| `promptStyle` | non | `danbooru-tags` (il lit des tags Danbooru en anglais) ou `tags-and-text` (tags et phrases) ; le personnage écrit ainsi la description de l'image (pour les modèles du catalogue du serveur d'images, « Vérifier la connexion » le remplit) | (aucun : des phrases) |
| `comment` | non | Quand utiliser le modèle (« pour des images de style anime », « pour des photographies », etc.). Une ligne, 200 caractères au plus. Quand un personnage dessine, il choisit d'après cela entre le modèle d'image et les replis d'image de son modèle d'IA (écrit dans les [Paramètres détaillés] du modèle d'image) | (aucun : choix d'après le nom du modèle) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | non | entier de 1 ou plus, sans limite supérieure ; l'attente maximale pour une image | 1800 (local : 7200) |
| `pricing` | non | dollars US par million de tokens (`usdPer1MTokens` : texte en entrée, image en sortie ; « pricing » ci-dessous), pour le coût dans le CSV d'utilisation d'AI Model Activity (aucun pour xAI et Meta, facturé à l'image) | aucun (pas de coût) |
| `referenceStrength` | non (`local` uniquement) | supérieur à 0, au plus 1 : à quel point une image de référence servant d'esquisse est redessinée (le `strength` du serveur d'images ; pas pour un modèle cloud) | aucun (le 0.7 propre au serveur d'images) |
| `drawing` | non (`local` uniquement) | la façon de dessiner (la partie serveur d'images des [Paramètres détaillés] du modèle d'IA) : `steps` (1 à 150), `cfgScale` (0 à 30), `seed` (un nombre entier, 0 ou plus ; absent : une image différente à chaque fois), `negativePrompt` (de n'importe quelle longueur). Chacun est facultatif ; absent : la valeur propre au serveur d'images. [🎨] d'une discussion les modifie pour une image | aucun |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Libellé | provider | Nom de modèle envoyé |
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

Tous ont `size` `1024x1024` et `timeoutSeconds` 1800. Comme pour les modèles de conversation, **seules les entrées dont la clé API figure dans `.env` (ou dans l'environnement) sont proposées** (un fournisseur de `disabledProviders` ne l'est pas ; un modèle local a besoin de son `baseUrl`).

Comment il est appelé (`src/image-generation.ts`) :
- `openai` et `local` : `POST {baseUrl}/images/generations` (la forme de l'API Images d'OpenAI : `model`, `prompt`, `n: 1`, `size` ; `output_format: "png"` ; un modèle local reçoit en plus `response_format: "b64_json"`). Le `data[0].b64_json` de la réponse est pris comme PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google` : l'API Interactions (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, en-tête `x-goog-api-key`). Le `output_image.data` de la réponse est pris comme PNG. `size` est envoyé comme un rapport d'aspect (le plus proche parmi 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4, etc.) et une résolution (`1K` jusqu'à un grand côté de 1024, `2K` au-delà).
- `xai` : `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI répond par un JPEG, que le produit décode lui-même en PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router` : le `POST {baseUrl}/images/generations` d'OpenAI (`/images/edits` avec des images de référence) au `baseUrl` de l'entrée, l'URL du routeur, avec la clé de ce routeur (l'`apiKeyEnv` de l'entrée ; `ROUTER_API_KEY` pour le premier routeur). Un des modèles d'image GPT d'OpenAI (un nom contenant `gpt-image` ou `chatgpt-image`, y compris après un préfixe comme dans `openai/gpt-image-2`) reçoit `output_format: "png"`, tout autre modèle `response_format: "b64_json"` (on lui demande de répondre en base64 ; une image renvoyée sous forme de lien n'est pas lue). Pas de `bestSize`, `referenceStrength` ni `drawing`. Vérifié et enregistré dans la fenêtre du routeur (guide d'utilisation, « Routeur compatible OpenAI »).
- Images de référence (celles données à un personnage spécialisé en génération d'images, et celles qu'un personnage donne ; jusqu'à 3, PNG ou JPEG) : `openai` et `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]` ; `openai` avec `size` `auto`, `local` sans `size` : le serveur d'images dessine dans la forme de la première image). `google` : après le texte de `input`, `{ type: "image", mime_type, data }` par image, sans `aspect_ratio` (la forme de la première image). `xai` : `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` pour une image, `images` pour plusieurs ; sans `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- Une réponse qui n'est ni un PNG ni un JPEG, un JPEG illisible, une attente au-delà de `timeoutSeconds` (pour un serveur d'images local, quand rien n'a progressé pendant ce temps ; l'attente dans sa file n'est pas comptée et une image dont les étapes avancent n'est pas coupée ; un serveur arrêté ou injoignable termine l'appel sans attendre aussi longtemps) et une erreur HTTP constituent l'échec de cette image (l'intervention est dite sans elle et le journal du processus reçoit `image.failed` ; aucun autre modèle n'est essayé). La clé API est lue dans `.env` dans le même ordre que pour les modèles de conversation (`apiKeyEnv`).
- Un PNG généré porte une mention indiquant qu'un modèle d'image l'a produit (tEXt `Software` et `Comment`).

L'installation d'un serveur d'images local est décrite dans « Préparer les serveurs locaux » du guide d'utilisation (« Ajouter des modèles d'IA locaux »). Un serveur une fois installé est enregistré dans Yaori, comme les autres LLM locaux, dans **les Paramètres détaillés du modèle d'IA** (les Paramètres détaillés des paramètres écrivent ce fichier d'IC-Source ; « Modifier » d'un personnage et Heaven's Door écrivent une demande appliquée au prochain démarrage de ce personnage). Sous le modèle d'embedding, « Serveur d'images (local) » : saisissez l'URL (`http://<server>:8070/v1`) et appuyez sur « Vérifier la connexion », qui remplit le nom du modèle (la taille se saisit, jusqu'à la taille où le modèle donne le meilleur, `bestSize`). Écrire à la main une entrée `local` dans ce fichier fonctionne aussi. L'URL du serveur d'images d'un PC doté de l'équilibreur de charge est `http://<server>:11434/yaori-images/v1` (via l'équilibreur de charge) ; [Vérifier la connexion] dans « Ajouter des modèles d'IA locaux » saisit celle qui convient au PC.

## pricing

`pricing` appartient au produit (l'utilisateur ne le modifie pas). Une mise à jour remplace le `pricing` d'une entrée de même ID d'un models.json installé par celui du produit (le reste de l'entrée reste celui de l'utilisateur). Une liste de prix fournie se termine par une période tarifée sans fin (une promotion seule ne laisse aucun prix une fois terminée ; un test y veille). Un prix dont toutes les périodes sont terminées affiche son dernier prix dans les listes déroulantes.

Le prix affiché dans les listes déroulantes des modèles d'IA. Écrivez l'un ou les deux (tout autre nom empêche le démarrage).

- `usdPer1MTokens` : à l'usage, dollars US par million de tokens. Un tableau de périodes (1 à 8). Chaque période a `input` et `output` (nombres de 0 ou plus ; les deux ou aucun) et `until` (la fin de la période ; ISO 8601). Seule la dernière période n'a pas d'`until`. La première période qui contient l'instant présent est affichée. Une période sans `input` ni `output` n'affiche aucun prix (p. ex. une promotion facturée au prix du modèle sous-jacent).
- `subscriptionUsdPerMonth` : un forfait (abonnement), la fourchette mensuelle `[least, most]` (dollars US, least ≤ most).
- `usdPerImage` (un modèle d'image) : le prix par image, `[least, most]` dollars US (selon la qualité ; p. ex. xAI Grok Imagine Image 2.0 : `[0.04, 0.06]`).

Exemple : `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Une liste déroulante affiche « nom - Entrée $x / Sortie $y » (à l'usage) ou « nom - Mensuel $a – $b » (forfait) ; un modèle sans prix affiche « nom - Prix inconnu », ceux d'un routeur et les modèles locaux le nom seul (les deux contrats de Sakana : « nom - Facturation à l'usage », « nom - Abonnement mensuel »). `imageModels` et `embeddingModels` acceptent aussi `pricing` (`usdPer1MTokens` uniquement) : non affiché dans les listes déroulantes, il sert à `paygCostUsd` dans le CSV d'utilisation d'AI Model Activity (le modèle d'un forfait est tarifé comme le modèle à l'usage de même éditeur et de même nom).

## visionLimits

La plus grande image donnée à un modèle qui voit les images (`vision: true`). Une image plus grande est réduite en entier, en gardant sa forme (jamais recadrée ; par moyenne de surface, si bien que les traits fins et les petites lettres restent lisibles). Une image dans ces limites est donnée avec les octets envoyés. Écrivez-en un ou plusieurs.

- `maxSide` : le plus grand côté (pixels, 64 à 65535).
- `patchSide` et `maxPatches` : le nombre maximal de carrés de `patchSide` pixels couvrant l'image (⌈largeur/patchSide⌉ × ⌈hauteur/patchSide⌉). Écrits ensemble (1 à 1024, 1 à 10000000).
- `maxBytes` : le nombre maximal d'octets du fichier PNG (65536 à 1000000000). Quand un éditeur limite le texte base64, écrivez les 3/4 de cette limite.

Valeurs fournies (vérifiées dans la documentation de chaque éditeur le 2026-11-14) : Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 et Sonnet 4.6, en résolution standard, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.

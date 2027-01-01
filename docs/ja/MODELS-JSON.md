# `models.json` 設定マニュアル

対象版: Yaori(仮) AkaneChat(旧称) v0.9.104.1

## 0. はじめに：設定は画面で

> **基本の設定は製品の画面でできます（1.1）。画面で設定することを薦めます。**
>
> **`models.json` に間違った設定をすると、製品がエラーで起動できなくなることがあります（たとえば、そのキャラが起動しません）。**

この文書は、`config\models.json` で設定できる項目、Yaori が受け付ける値、各プロバイダ・各モデルで実際に送られるパラメータ、フォールバックとAPIキーの決まり方をまとめたものです。

> 重要: `models.json` として受け付けられる値と、各 API が実際に受け付ける値は同じとは限りません。共通の設定項目は複数のプロバイダの「上位集合」なので、プロバイダ・モデルごとの制約を必ず確認してください。

## 1. ファイルの場所と反映のしかた

**キャラごと** に持ちます（Akane Chat の設定ではありません）。

| ファイル | 役割 |
|---|---|
| `independent-characters\<キャラID>\config\models.json` | そのキャラが実際に使う設定 |
| `independent-character-source\config\models.json`（IC-Source） | 新しいキャラを作るときのひな形。Akane Chat の「既定のAIモデル」の候補もここから選びます |

- キャラは起動時に読み込みます。編集したら **そのキャラを再起動** してください（`stop-all.cmd` → `start-all.cmd` でも構いません）。
- すべてのキャラで同じにしたいときは、IC-Source と各キャラの両方を編集します。
- 項目は厳密に検査されます。知らない項目名や範囲外の値があると、そのキャラは起動しません（エラーは `console.txt` と「直近のエラー」に出ます）。
- 更新ツール（deploy）は、インストール済みの値と自分で追加したモデルを残したまま新しい版の `models.json` と合わせます。
  - `models` の一覧: 新しい版にもあるモデルは、あなたの値と、あなたがそのモデルに足した項目（例: `temperature`）をそのまま残し、新しい版にだけある項目を足します。何も消さず、置き換えません。自分で追加したモデルは残ります。新しい版で増えたモデルは足されます（AI のモデルは頻繁に新しく出るため、新しい版には新しいモデルを入れた `models.json` が入ります）。
  - `models` の一覧以外（`disabledProviders`・埋め込みなど）: 新しい版に無い項目は消え、新しい項目が足されます。合わせた後の修復と、出荷時の値の変更の書き換えは行いません。新しい版で使えなくなったプロバイダ・項目・モデルが残っていれば、更新はプログラムを入れ替える前に止まり、理由を表示します（何も変えません）。`models.json` を直してから、もう一度更新してください。

### 1.1 画面での編集

手で書き換えると起動できなくなることがあるので、Akane Chat の設定画面から編集できます。

- 「既定のAIモデル」の **[詳細設定]**：既定のAIモデルの、IC-Source（新しいキャラのひな形）の項目を編集します。[全キャラ設定] を押すと、モデルと一緒にこの設定も全キャラに配られ、各キャラの **次の起動から** 使われます。
- 編集できるのは `reasoning`（`enabled`・`effort`）・`temperature`・`verbosity`・`maxTokens`・`idleTimeoutSeconds`・`contextWindowTokens`・`auxModel`・`fallback` です。
- **選べるのは、そのモデルで許された値（5.〜8. の決まり）で、実際に送られる値だけ** です。保存は、ファイル全体がキャラの起動時と同じ検査を通ったときだけ行います（通らなければ理由を表示し、ファイルは変えません）。
- Akane Chat のキャラの「編集」の **[詳細設定]**：そのキャラ自身の `models.json` の、選んでいるモデルの項目を編集します。保存はキャラ自身が行い、**次の起動から** 使われます（起動中は `models.json` を書かず、キャラのフォルダの `character-pending-model-entry.json` に置きます。複数のモデルを保存でき、次の起動ですべてまとめて検査して当てます）。
- **Auxモデルの[詳細設定]**：ダイアログの Auxモデルの右のボタンで、その Auxモデルの項目も編集できます。Auxモデルには、キャラのAIモデルとしては選べない（`selectable: false`）モデルも選べます。既定のAIモデルの[全キャラ設定]は、Auxモデルの設定も一緒に配ります。
- Heaven's Door の編集画面の **[詳細設定]**：Akane Chat のキャラの「編集」と同じです（本にしたキャラについて、保存は次の起動で適用する依頼に入り、Heaven's Door は `models.json` を書きません）。
- キャラの追加の **[詳細設定]**：ひな形（IC-Source）の設定から始め、保存した設定は画面が覚えて、作成するときに一緒に渡します（新しいキャラの依頼として置かれ、最初の起動で当てられます）。ひな形の `models.json` は変わりません。

## 2. ファイル全体の構造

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

| 項目 | 型 | 内容 |
|---|---|---|
| `version` | number | `1` だけ |
| `disabledProviders` | string[] | プロバイダごとに丸ごと使わなくする一覧（省略可） |
| `embeddingModels` | object[] | Embeddingモデルの一覧（必須。→ 9.） |
| `imageModels` | object[] | 画像生成モデルの一覧（省略可。→ 18.） |
| `models` | object[] | 会話に使うモデルの一覧 |

## 3. `disabledProviders`

指定できるのは次の11個です（`local` はローカル LLM、`router` は OpenAI 互換のルータ）。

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

例:

```json
"disabledProviders": ["sakana", "xai"]
```

無効にしたプロバイダのモデルは、

- キャラのAIモデルの選択肢と、Akane Chat の「既定のAIモデル」の選択肢に出ません。
- 会話のフォールバックからも、内部の認知処理（SpeechIntent・Active Context・Recent Episodic・LongMemory など）からも外れます。
- リクエストを送る前に飛ばされるので、待ち時間はかかりません。

モデルの定義そのものは消えません。

## 4. モデル定義の項目

使える項目は次の25個だけです。これ以外の項目（`thinkingLevel` を含む）があるとエラーになります。

| 項目 | 必須 | 型・範囲 | 既定値 |
|---|---|---|---|
| `id` | 必須 | 英数字と `.` `_` `-` で1〜80文字、重複不可 | — |
| `label` | 必須 | 1〜120文字 | — |
| `provider` | 必須 | 3. の8つのどれか | — |
| `apiModel` | 必須 | 1〜160文字 | — |
| `auxModel` | 必須 | 同じプロバイダのモデルの `id` | — |
| `deliberationModel` | 任意 | 同じプロバイダのモデルの `id`（脳内会議の後に返事を書く熟考のモデル。1段だけ。→ 4.5。同梱の OpenAI・Anthropic・Meta・xAI・DeepSeek のAIモデルには自社の最上位を書く） | そのAIモデル自身 |
| `apiKeyEnv` | Sakana・local 以外は必須 | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana は `SAKANA_API_KEY`、local は `LOCAL_LLM_API_KEY`（無くても呼ぶ） |
| `fallback` | 必須 | モデルの `id` の配列（空でも可） | — |
| `selectable` | 任意 | true / false | true |
| `defaultCharacterModel` | 任意 | true / false | なし |
| `maxTokens` | 任意 | 整数 512〜131072 | 8192 |
| `contextWindowTokens` | 任意 | 整数 2048〜2000000 | 計算上 65536 |
| `vision` | 任意 | `true`（それ以外は不可）。そのモデルが画像を見る：USER の最新の発言の PNG を渡す（どの提供元のモデルにも書ける。扱えるモデルかはあなたが確かめて書く。同梱の画像を読めるモデル（Sakana の全部と Muse Spark 1.2・1.3 を含む）には付けてある。［詳細設定］の「画像を見る」で切り替えられる） | なし（見ない） |
| `visionLimits` | 任意 | 渡す画像の最大（下の「visionLimits」）。`vision` が無いあいだは使わない | なし（そのまま渡す。復号にも上限は無い） |
| `idleTimeoutSeconds` | 任意 | 整数 1 以上・上限なし | 900 |
| `temperature` | 任意 | 0〜2 の数値 | なし |
| `reasoning` | 任意 | `{ "enabled": bool, "effort": … }` | なし |
| `verbosity` | 任意 | low / medium / high（GPT 6 Sol だけ） | なし |
| `embedding` | 任意 | `embeddingModels` の `id` の配列（→ 9.。同梱の OpenAI・Google のAIモデルには自社の 1536 次元のものを `auxModel` の次に書く。ほかは既定がキーや登録したローカルのサーバで変わるので書かない） | 既定（9.） |
| `baseUrl` | local だけ・任意 | OpenAI 互換のサーバの /v1 の URL（→ 7.15） | なし（未登録） |
| `searchUrl` | local だけ・任意 | Web 検索の SearXNG の URL（→ 7.15） | なし（APIキー「Brave Search」があればそれで検索。無ければ検索しない） |
| `imageModel` | 任意 | `imageModels` の `id`（このAIモデルのセットの画像モデル。同梱の OpenAI・Google・xAI のAIモデルには自社の先頭を `auxModel` の次に書く） | 同じ `provider` の `imageModels` の先頭（local なら先頭のローカルの画像サーバ。無ければ絵を描かない） |
| `pricing` | 任意 | 選択欄に出す料金（下の「pricing」）。無ければ「料金は不明」と出す |
| `capabilities` | 任意 | そのモデルが受け取る設定（思考の段階・思考の切り替え・`temperature`・`verbosity`）。書くと、製品の表の代わりにこの値を使う（→ 7.19） | なし（製品の表） |
| `imageFallback` | 任意 | `imageModels` の `id` の配列（画像モデルで描けなかったとき、上から順に試す画像モデル。同じ `id` は 1 回だけ。空の配列はフォールバックなし。APIキーの無いクラウドのもの・URL の無いローカルのものは飛ばす。ローカルの画像サーバを消すと、その `id` はこの配列から外れる） | 既定の順：ローカルの画像サーバ全部（`imageModels` の順）→ OpenAI・Google・xAI・Meta のそれぞれ `imageModels` の先頭（最新） |
| `custom` | 任意 | `true`（それ以外は不可）。［詳細設定］で名前を変えて保存したカスタムのAIモデル。`label` はほかのAIモデルと重ならない。［削除］で消せる | なし |

### 4.1 `id`

Yaori の中で使うモデル ID です。キャラカードの `model`、`fallback`、`auxModel`、「既定のAIモデル」、ログ、AI Model Activity で使います。

`id` は API に送るモデル名ではありません。`"id": "namazu"` と `"apiModel": "sakana-namazu"` のように違っていて構いません。同じ `apiModel` を、別の `id` で複数登録することもできます（同じ Fugu を、定額のAPIキー用の `fugu` と従量課金のAPIキー用の `fugu-payg` に分けるなど）。

`id` を変えたときは、それを参照しているキャラカードの `model`、ほかのモデルの `fallback` と `auxModel` も変えてください。

### 4.2 `label`

画面とログに出る名前です。API の動作には関係しません。同じ名前を複数のモデルに付けても構いません。

### 4.3 `provider`

どの API の仕組みで送るかを決めます。単なるラベルではなく、API の送り先、リクエストの形、APIキーの標準の名前、reasoning の送り方、Web 検索の方式がこれで決まります。

そのため、`models.json` だけで知らないプロバイダや任意の送り先（URL）を追加することはできません。

| provider | 送り先 |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions`（Web 検索をするときは `/v1/responses`） |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions`（Mistral AI。→ 7.16） |
| `deepseek` | `https://api.deepseek.com/chat/completions`（DeepSeek。→ 7.17） |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions`（Moonshot AI。→ 7.18） |
| `local` | `{baseUrl}/chat/completions`（ローカル LLM。URL はエントリの `baseUrl`。→ 7.15） |
| `router` | `{baseUrl}/chat/completions`（OpenAI 互換のルータ。URL はエントリの `baseUrl`（ルータの URL）、APIキーはそのルータの鍵（1 つ目は `ROUTER_API_KEY`、2 つ目は `ROUTER_2_API_KEY`…：エントリの `apiKeyEnv`）。「APIキー／ローカルLLM設定」の「OpenAI互換ルータ」の窓が、チェックしたモデルごとにカスタムのAIモデルとして書く。`searchUrl` は持てない） |

### 4.4 `apiModel`

プロバイダの API に実際に送るモデル ID です。

```text
id       = Yaori の中の名前
apiModel = API に送る本当のモデル名
```

API 側の正式なモデル ID を間違えると、APIキーが正しくても `404 Model not found` などになります。新しいモデルを追加するときは、プロバイダのモデル一覧で本当の API モデル ID を確かめてください。

### 4.5 `auxModel`

内部の軽い認知処理に使うAuxモデルの `id` です。次の処理は、AIモデルではなくこの `auxModel` で行います。

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- **同じプロバイダ** のモデルでなければいけません（違うとエラー）。自分自身を指定しても構いません。
- たどるのは1段だけです（`auxModel` の `auxModel` は使いません）。
- Auxモデルの経路は、Auxモデル自身の `fallback` です。
- 1対1のチャットでは、まず Auxモデルが返事のプロンプトを読み、答え方を選びます：黙る・雑談として答える（Auxモデルがその 1 回で返事を書く）・丁寧に答える（同じプロンプトで AIモデルが書く）・熟考してから答える（脳内会議の後に `deliberationModel` が書く）。`auxModel` が自分自身のときは、AIモデルが 1 回で答えます。
- グループチャットでも同じ答え方を選びます：Speech Intent が話すと決めるときに答え方も選び（雑談なら Auxモデルが発言を書く）、直接返事のグループ（`groupDirectReply`）は 1対1 と同じく 1 回で選びます。

`deliberationModel`（任意）は、キャラが心の中で相談した（脳内会議の）後に返事を書くモデルの `id` です。決まりは `auxModel` と同じで、**同じプロバイダ** のモデル、1段だけです。書かなければ、AIモデル自身が書きます（熟考はそのまま選べます。同梱の Google・Sakana などの AIモデル）。同梱の OpenAI・Anthropic・Meta・xAI・DeepSeek のAIモデルには、自社の最上位（GPT 6.3 Astra・Claude Fable 5.2・Muse Wonder・Grok 4.7・DeepSeek V4 Pro）を書いています（最上位そのものと、軽い `claude-opus-4-8-aux` には書いていません）。

### 4.6 `apiKeyEnv`

このモデルで優先して使うAPIキーの環境変数名です。名前は英大文字で始まり、英大文字・数字・`_` だけ（2〜80文字）。

| provider | 標準の環境変数 |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY`（定額）／`NAMAZU_API_KEY`（従量課金） |
| `router` | `ROUTER_API_KEY`（窓が書くエントリは `apiKeyEnv` にこの名前を持つ。2 つ目からのルータは `ROUTER_2_API_KEY`…で、ルータのモデルの鍵はその名前だけで探す：ほかのルータの鍵は使わない） |

APIキーは Akane Chat のメニューの「APIキー」で入力すると、IC-Source と各キャラの `.env` に書かれます。Sakana は定額（`SAKANA_API_KEY`）と従量課金（`NAMAZU_API_KEY`）の2つの欄があります。

**探す順番**は、利用ガイドの「APIキーの設定」のとおりです（この4段階だけです）。1. キャラID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. キャラID_標準の名前 → 4. 標準の名前（同じ名前は1回だけ）。キャラ ID が `chara-1` の例（ID は英大文字にし、`-` は `_` にします）:

`apiKeyEnv` が標準の名前と違う（例 `MY_OPENAI_KEY`）とき:

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

`apiKeyEnv` が標準の名前そのもの、または省略（Sakana）のとき:

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana の従量課金のAPIキーは別扱い**: `"provider": "sakana"` で `"apiKeyEnv": "NAMAZU_API_KEY"` のときは、標準の名前も `NAMAZU_API_KEY` なので、`CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` だけを探し、定額の `SAKANA_API_KEY` には **決して** 進みません（別の契約で課金されないようにするため）。Sakana のそれ以外の `apiKeyEnv` の標準の名前は `SAKANA_API_KEY` です。

`apiKeyEnv` を省けるのは Sakana だけです（`SAKANA_API_KEY`）。ほかのプロバイダで省くと、キャラ・Akane Chat の「既定のAIモデル」・Heaven's Door・キャラの追加のどれでもエラーになります（プロバイダから名前を推し量りません）。空の値と `PASTE_KEY_HERE` は、APIキーとして扱いません。

使えるAPIキーが1つも無いモデルは、リクエストを送らずにすぐ次のフォールバックへ進みます。

### 4.7 `fallback`

最初のモデルが使えないときに代わりに使うモデルを、優先順に並べます。

**フォールバックは1段だけです。** A の `fallback` に B、B の `fallback` に C があっても、A を使うキャラは C まではたどりません。

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- 書いた ID は `models` の中に無ければいけません。
- 同じ ID を何度書いても、書いた回数だけ、書いた順に試します（まとめられません）。失敗しやすいモデルを続けて書けば、そのモデルを何度か試してから次へ進みます（Gemini は 3 回失敗して 4〜5 回目で成功することがあります）。
- AI サービスが、この APIキーの無料枠では 1 回も使えないと答えたモデルは、およそ 1 時間、順の最後に回ります。それが最初のモデルで、`fallback` にその `auxModel` があれば、`auxModel` を先に試します。
- `selectable: false` のモデルもフォールバック先に使えます。
- `disabledProviders` のプロバイダのモデルは、送る前に外されます。
- 最初のモデル自身を書くと、経路の中でもう一度同じモデルを試します（実質的な再試行）。

次へ進む主な場合:

- APIキーが無い
- 通信の失敗、HTTP 401・402・403・408・409・425・429・5xx
- 無通信の時間切れ（`idleTimeoutSeconds`）
- 途中で切れた応答・空の応答（同じモデルで最大3回やり直してから次へ。Gemini は1回）

プロバイダの安全ポリシーによるブロック（HTTP 451 など）は、会話では別のモデルで回避しません。記憶の生成など、発言にならない内部処理だけは次のモデルへ進みます。

### 4.8 `selectable`

キャラのAIモデルの選択肢（「キャラの追加」・Heaven's Door・Akane Chat の編集）と「既定のAIモデル」の選択肢に出すかどうかです。省略すると `true` です。

プルダウンの並びは `models` の並びです（名前の順ではありません）。同梱の models.json は一覧の順（メーカーごとに、新しく上位のものから）で、選べない項目は関係する項目の隣にあります。［詳細設定］で作ったカスタムのAIモデルは、元のAIモデル（同じ `provider`・`apiModel`・`apiKeyEnv` の、カスタムでないもの）のすぐ後に、作った順で出ます。`fugu-ultra`（Sakana Fugu Ultra）も選べます。

`false` にしてもモデルそのものは無効になりません。フォールバック先、`auxModel`、すでにそのモデルを使っているキャラからは使えます。

`selectable` は製品のもの（利用者は編集しない）。更新（update）は、インストール済みの models.json の同じ ID の項目の `selectable` を製品のものにします（製品の項目に無ければ消すので、選べます）。

選択肢に出るのは、次をすべて満たすモデルです。

1. `selectable` が `false` でない
2. プロバイダが `disabledProviders` に無い
3. そのキャラ（または IC-Source）に使えるAPIキーがある

### 4.9 `defaultCharacterModel`（新項目）

新しいキャラのAIモデルの初期値を決める目印です。

- Akane Chat の設定の「既定のAIモデル」が選ばれていて使えるときは、それが初期値です。
- そうでないときは、使えるモデルのうち `models.json` で最初に出てくるプロバイダを選び、そのプロバイダで `defaultCharacterModel: true` の最初のモデル（無ければそのプロバイダの最初のモデル）が初期値です。

複数のモデルに `true` を付けても構いません（並び順で決まります）。

出荷時の印：ChatGPT 5.6 Sol（`gpt-5.6-sol`）、Claude Sonnet 5.5（`claude-sonnet-5-5`）、Gemini 4 Neon（`gemini-4-neon`）、Muse Spark 1.2（`muse-spark-1.2`）、Sakana の月額は Fugu Max（`fugu-max`）・従量は Fugu Max（`fugu-max-payg`）、XAI Grok 4.7（`grok-4.7`）。APIキーごとに 1 つです。キャラの追加では、最初に見つかったキーの会社のうち、そのキーで動くモデルから選びます（Sakana の従量のキーだけなら Fugu Max）。更新では、入っている models.json の印は変えません。

### 4.10 `maxTokens`

1回の生成で許す最大の出力トークン数です。整数 512〜131072、既定 8192。`contextWindowTokens` を書いたモデルでは、これに 1024 を足して `contextWindowTokens` 以上になる値は断られます（入力に使える分が無くなるため）。

これは context window ではありません。プロバイダの実際の上限より大きい値を書いても、その上限を超えることはできません。

出荷時の値（プロバイダごとの値です。考える分も出力に数えるモデルでは、8192 では答えが途中で切れることがあるためです）:

```text
OpenAI・Google・Sakana（Fugu・Namazu）: 32768
Anthropic: 32768（Claude Opus 4.8・4.7 は 16384。軽量の AuxModel 用 claude-opus-4-8-aux は 8192）
Meta・xAI: 16384
```

自分の `models.json` の値はそのままです（0.8 の利用者のデータは移行ツールでしか変えません）。

### 4.11 `contextWindowTokens`

Yaori が入力（キャラカード・Active Context・Recent Episodic・LongMemory・知識・会話）をどこまで詰めるかを決めるための、モデルの context window の値です。API には送りません。整数 2048〜2000000。

- 省略すると、計算上 **65536** トークンとして扱います。
- 入力に使うのは、経路の中で一番小さいモデルの「上限の80%」または「上限 − 出力の上限 − 1024」の小さいほうです。
- そのため、実際より大きい値を書くと、フォールバック先で入力があふれることがあります。入力の上限を超えても、キャラはエラーにならずに話します：キャラカード・決まり・獲得自認・話している相手・最新の発言はいつも全部入れ、そのあとの会話と記憶は入るだけ入れて、入らない記憶は 1 件ずつまるごと外します（利用ガイドの「キャラの発話をローカル LLM で」）。値が小さすぎると、入る記憶が少なくなります。

### 4.12 `idleTimeoutSeconds`

API から何も届かない状態を何秒まで待つかです。整数 1 以上・上限なし、既定 900（タイマーの最長 2147483 秒を超える値はその長さまで待つ）。同梱の値は 900 秒（Sakana Fugu Ultra は 1800 秒）。打ち切った呼び出しの料金と電力はむだになるので、短くしすぎないでください。

データが届くたびに数え直すので、「リクエスト全体の最大時間」ではなく **無通信の時間の上限** です。考える時間の長いモデルは、短すぎると時間切れになりやすくなります。

ローカルの AI モデル（`provider` が `local`）では、ロードバランサで順番を待つ時間は数えず、サーバが止まった・届かなくなったときはこの秒数を待たずに打ち切ります（何も届かないまま 15 秒たつとサーバに確かめ、5 秒以内に答えが無いことが 3 回続いたとき。最短で約 40 秒）。ロードバランサ自身の 10 分の上限は、キャラの呼び出しには掛からないので、600 秒より長い値もそのまま効きます。

## 5. `temperature`

```json
"temperature": 1
```

0〜2 の数値を書けますが、**書けることと実際に送られることは別です。**

| プロバイダ・モデル | `temperature` |
|---|---|
| Meta（Muse Spark） | 送られる |
| GPT 6 Sol | reasoning が実質 OFF（`effort: none`）のときだけ送られる |
| GPT 6.1 Sol | 書くとエラー |
| そのほかの OpenAI | 送られない |
| Claude Opus 5.6・Opus 5.5・Sonnet 5.6・Sonnet 5.5 | 書くとエラー |
| そのほかの Anthropic | 送られない |
| Grok 4.3・Grok 4.7 | 書くとエラー |
| Claude Haiku 5.5・Gemini 4 Carbon・Muse Wonder | 書くとエラー |
| Sakana | 送られない |
| Gemini | 送られない |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

どちらも省略できます。`"reasoning": {}` と書くのは、`reasoning` を書かないのと同じ（指定なし）です。

- `enabled`: true / false
- `effort`: `none` `minimal` `low` `medium` `high` `xhigh` `max` の7つ

**ただし、どのモデルでも7つ全部が使えるわけではありません。** 7. を確認してください。

## 7. reasoning のモデル別の扱い

### 7.1 GPT 6 Sol（`apiModel: gpt-6-sol`）

- `effort`: `none` `low` `medium` `high` `xhigh` `max`（`minimal` は不可）
- `enabled: false` は `effort: none` として送ります。`enabled: true` で `effort` を省略すると `medium` です。`reasoning` を省略するとプロバイダの既定（medium）です。
- `{ "enabled": false, "effort": "high" }` と `{ "enabled": true, "effort": "none" }` はエラーです。
- `temperature` は `effort: none` のときだけ送ります。
- `verbosity` が使えるのはこのモデルだけです（8.）。

### 7.2 GPT 6.1 Sol（`apiModel: gpt-6.1-sol`）

- `effort`: `low` `medium` `high` `xhigh` `max`（`none`・`minimal` は不可）
- `enabled: false` と `temperature` はエラーです。

### 7.3 そのほかの OpenAI（GPT 6.2 Astra・6.2 Sol・6 Astra・Terra・Luna、GPT 5.x など）

GPT 6.3 Astra（`gpt-6.3-astra`）、GPT 6.2 Astra・6.2 Sol（`gpt-6.2-astra`・`gpt-6.2-sol`）と GPT 6 Astra は、`effort` が `low` `medium` `high` `xhigh` `max` だけで（`none`・`minimal` はエラー）、`temperature` と `enabled` はエラーです。

7つの値を書けますが、送るのは `"reasoning": { "effort": "..." }` の `effort` だけです。`enabled` は使いません。その値をモデルが受け付けるかは、モデルの仕様によります。

### 7.4 Claude Opus 5.6・Sonnet 5.6・Opus 5.5（`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`）

- `effort`: `low` `medium` `high` `xhigh` `max`
- 考える処理（thinking）は常に ON です。`enabled: false` と `temperature` はエラーです。
- `enabled: true` は Anthropic の adaptive thinking として送り、`effort` は `output_config.effort` として送ります。

### 7.5 Claude Sonnet 5.5（`apiModel: claude-sonnet-5-5`）

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` はエラーです。
- `enabled: false` のときは `between_tools` の thinking を使い、そのとき使える `effort` は `low` `medium` `high` だけです（`xhigh`・`max` はエラー）。

### 7.6 そのほかの Anthropic（Claude Fable 5.2・Fable 5.1・Fable 5・Opus 5・Opus 4.x など）

`enabled` は `thinking.type`（true は `adaptive`、false は `disabled`）に、`effort` は `output_config.effort` に変換して送ります。モデルが対応していない組み合わせは、プロバイダに断られることがあります。公式仕様に合わせて、起動時に次を確かめます：

- Claude Fable 5.2（同梱）・Fable 5.1・Fable 5: adaptive thinking は常に ON なので `enabled: false` はエラー。`effort` は `low` `medium` `high` `xhigh` `max`。`temperature` はエラー。
- Claude Opus 5: `enabled: false` は `effort` が `xhigh`・`max` のときエラー（API が 400 を返す組み合わせ）。
- Claude Haiku 4.5（`apiModel: claude-haiku-4-5`）: 出荷時の `models.json` には入っていません（公式の引退予定は 2026-10-15 以降）。自分の `models.json` に書いたときの確認: 手動の extended thinking（`thinking.type: "enabled"` と `budget_tokens`）のモデルで adaptive ではなく、`output_config.effort` もありません。thinking の予算は実装していないので、`enabled: true` と `effort` はエラー（`enabled: false` か省略）。コンテキストは 200K。
- Claude Opus 4.8 の軽量エントリ `claude-opus-4-8-aux`（Claude Haiku 4.5 の代わりの Claude 4.x 系の `auxModel`）: `apiModel` は通常の `claude-opus-4-8` と同じで、`selectable: false`（キャラの選択肢には出しません。除外はコードではなく `models.json` の `selectable` で）、`maxTokens` 8192、`"reasoning": { "enabled": false, "effort": "low" }`（thinking を切り、effort は最小）。`claude-opus-4-8`・`claude-opus-4-7` の `auxModel` と、`claude-haiku-5-5` の `fallback` の先頭がこれです。料金は Opus 4.8 と同じ（$5 / $25 per MTok）なので、Haiku 4.5（$1 / $5）より内部処理の費用は上がります。

### 7.7 Sakana Fugu（`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`）

- `effort`: `high` `xhigh` `max` だけ（公式: `high`・`xhigh`。`max` は受け付けられて `xhigh` 扱い。全 Fugu に同じ確認）
- 送るのは `"reasoning": { "effort": "..." }` だけです。`enabled` は無く、書くとエラーです。

### 7.8 Sakana Namazu（`apiModel: sakana-namazu`）

- thinking は既定で ON。切り替えは `enabled`（true / false）で、`"chat_template_kwargs": { "thinking": true|false }` として送ります。`effort` は公式仕様に無いので、書くとエラーです。
- `max_output_tokens`（`maxTokens`）は考えた分を含みます（公式の既定は 65,536）。出荷時の `maxTokens` は 32768 です（4.10）。
- コンテキストは 256K（出荷時の `contextWindowTokens` は 256000）。
- 継続会話: 公式仕様では API は stateless で、前回の応答の `output`（Web 検索を実行したときの `namazu_encrypted_content` を含む）をそのまま次の要求の `input` に付けることになっています。キャラは発言（SpeechIntent や記憶の生成ではなく、発言と下書きの書き直し）のたびに、そのチャットの前回の完了した `output` をメモリに保持し、次の発言の要求で `input` の先頭に付けます。保持するのはチャットごとに最新の1件だけ、同じ `apiModel` のときだけ、キャラのプロセスが動いている間だけです（ファイルには書きません。再起動後の最初の発言は引き継ぎ無しで始まります）。要求が失敗したときはその保持を捨て、次は引き継ぎ無しで始めます。保持は 64 チャット分まで（古いものから消します）、1件 2 MiB まで（超えたときはログに出して引き継ぎません）。Fugu とほかのプロバイダには適用しません。

### 7.9 Gemini

送るのは `thinkingConfig.thinkingLevel` で、使えるのはモデルごとに次のとおりです（公式の thinking level）。

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
そのほかの 3.x（3.6 Flash・3.5 Flash-Lite・3 Flash preview・3.1 Flash-Lite）: minimal / low / medium / high
```

Gemini 3.1 Flash-Lite（`gemini-3.1-flash-lite`）は出荷時の `models.json` には入っていません（フォールバック先は Gemini 3.5 Flash-Lite です。公式の提供終了予定は 2027-05-07）。自分の `models.json` に書いたときも、上の確認が当たります。

これ以外（`none`・`xhigh`・`max`、対応していない `minimal`）を書くと起動時にエラーです。`effort` を書かないと `thinkingConfig` を送らず、モデルの既定の level になります。`enabled` は使いません。

項目 `thinkingLevel` はありません（書くとエラー）。`reasoning.effort` を使ってください。

### 7.10 Meta（Muse Spark 1.3・1.2）

- 通常は Chat Completions で、`effort` を `reasoning_effort` として送ります。
- Web 検索をするときは Responses で、`"reasoning": { "effort": "..." }` として送ります。このとき `none` は使えず、`max` は Muse Spark 1.3 だけです。
- `temperature` は両方で送ります。`enabled` は使いません。

`medium` は有効な設定ですが、Yaori では SpeechIntent と発言など1つのターンで複数回モデルを呼ぶので、待ち時間が積み重なります。返事の速さを優先するなら、まず `"reasoning": {}`（指定なし）から始めて、必要なら `low` などを試してください。

### 7.11 xAI（Grok 4.3・Grok 4.7。新しいプロバイダ）

- Grok 4.3（`apiModel: grok-4.3`）の `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7（`apiModel: grok-4.7`）の `effort`: `low` `medium` `high` `xhigh`
- `enabled` と `temperature` は書くとエラーです。
- 送るのは `"reasoning": { "effort": "..." }` だけです。

### 7.12 Claude Haiku 5.5（`apiModel: claude-haiku-5-5`）

- `effort`: `low` `medium` `high` `xhigh` `max`（出荷時は `low`）
- 考える処理（adaptive thinking）は既定で ON です。`enabled: false` と `temperature` はエラーです。
- 考えた分も出力の上限に含まれるので、`maxTokens` は 32768 にしています。
- Claude 5 以降（Fable 5.2・Fable 5.1・Fable 5・Opus 5.6・Opus 5.5・Sonnet 5.6・Sonnet 5.5・Opus 5）の `auxModel` です。使えないときは、自身の `fallback` の `claude-opus-4-8-aux`（7.6）に進みます。

### 7.13 Gemini 4 Carbon（`apiModel: gemini-4-carbon`）

- `effort`: `low` `medium` `high` だけ（`thinkingLevel` として送ります）
- `temperature` は API が無視するので、書くとエラーにしています。`enabled` も使いません。
- 出荷時の `maxTokens` は 32768 です（考える分も出力に数えるため、8192 では複雑な推論の答えが途中で切れることがあります）。
- **Gemini 4 Hydrogen**（`apiModel: gemini-4-hydrogen`）も同じ扱いです。`effort` は `low` `medium` `high` `xhigh`。
- **Gemini 4 Neon**（`apiModel: gemini-4-neon`）も Hydrogen と同じです。
- **Gemini Helium**（`apiModel: gemini-helium`）も同じ扱いです。`effort` は `minimal` `low` `medium` `high` `xhigh`。

### 7.14 Muse Wonder（`apiModel: muse-wonder-1.0`）

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max`（`none` は不可。Web 検索のときも `max` を使えます）
- `temperature` は対応が確認できないので、書くとエラーにしています。
- 出荷時は `"reasoning": {}`（モデルに任せる）です。料金は Muse Spark 1.3 の約4倍です。
- **Muse Ember**（`apiModel: muse-ember-1.0`）も同じ扱いです（`effort` は `minimal`〜`max`、`none` は不可、`temperature` はエラー）。何も書かないと API は `max` で考えるので、出荷時は `"effort": "low"` です。Meta のモデルの Aux（`auxModel`）は Muse Ember です（料金は Muse Spark のおよそ 10 分の 1）。

### 7.15 ローカル LLM（`provider: local`）

- 依頼：発話モデルもローカル LLM に対応し、Web 検索もローカル LLM でできるようにする。OpenAI 互換の Chat Completions を答えるサーバ（Ollama・llama.cpp の server・vLLM など）を、キャラのAIモデルにします。
- `baseUrl`：サーバの /v1 の URL（1 台の GPU の同梱のモデルは llama-server の `http://<その PC のアドレス>:8096/v1`、Ollama なら `http://<その PC のアドレス>:11434/v1`）。無い間は未登録で、そのモデルは呼ばずに次へ進みます（APIキーの無いモデルと同じ）。キャラの「編集」と Akane Chat の設定の既定のAIモデルでは「（URL 未設定）」と付いて出るので、選んでから［詳細設定］で入れます。
- `searchUrl`：Web 検索に使う SearXNG の URL（`http://<その PC のアドレス>:8888`）。ローカル LLM は、検索先があるときにモデルへ検索のツール `web_search` を渡し、呼ばれたらキャラが探して結果を返します（1 回の答えで既定 4 回まで。キャラの「認知・記憶」の「1 回の発言で検索する回数」で 1〜20 回に変えられます。結果がモデルの文脈（`contextWindowTokens`）に収まらなくなると、そこで検索をやめて、それまでに見つけたもので答えます。上位 5 件。答えのあとに出典）。検索先は、`searchUrl` があればその SearXNG、無ければキャラの APIキー「Brave Search（Web 検索）」（`BRAVE_SEARCH_API_KEY`）での Brave Search API です。どちらも無ければ検索しません。SearXNG は `setup-searxng` で入れられます（json の形を有効にします）。
- `apiKeyEnv`：任意。キーを求めるサーバのときだけ書きます（書かなければ `LOCAL_LLM_API_KEY` を探し、無くても呼びます）。
- `reasoning`：`enabled` だけ。`false` で考える処理を切ります（`reasoning_effort: "none"` と `chat_template_kwargs.enable_thinking: false` を送ります）。`effort` はエラーです。`temperature` は 0〜2、`verbosity` はエラーです。
- 出荷時は2つ（どちらも未登録）：`local-qwen3.5-35b-a3b`（Qwen3.5 35B-A3B (local)、`qwen3.5:35b-a3b`）と `local-qwen3.5-27b`（Qwen3.5 27B (local)、`qwen3.5:27b`）。Auxモデルは自分自身、`maxTokens` 8192、`contextWindowTokens` 32768、`idleTimeoutSeconds` 300、`reasoning.enabled` false、`fallback` はほかのモデルと同じくすべてのプロバイダ（キーの無いものは飛ばします。クラウドに回したくなければ［詳細設定］でフォールバックを消します）。
- Gemma 4 12B の 2 つ：`local-gemma4-12b`（Gemma 4 12B (local)、`gemma4:12b`）とその Aux の `local-gemma4-12b-aux`（Gemma 4 12B (local, aux)、`selectable: false`）。それぞれの［詳細設定］に URL を書きます。複数の GPU は振り分け役の 1 つの URL で使うので（「ローカルAIモデルの追加」が複数の GPU に入れたとき。`…:11434/v1`）、2 つに同じ URL を書きます（Aux を別のサーバで動かすときだけ別の URL）。
- Qwen3.5 9B の 2 つ：`local-qwen3.5-9b`（Qwen3.5 9B (local)、`qwen3.5:9b`）とその Aux の `local-qwen3.5-9b-aux`（Qwen3.5 9B (local, aux)、`selectable: false`）。11〜12 GB の GPU 向け。使い方は Gemma 4 12B と同じ（`--multi-gpu` なら両方に振り分け役の同じ URL）。
- この PC（または LAN の別の PC）に入れるには、Yaori の設定のページの「ローカルAIモデルの追加」を使います。1 台の GPU の同梱のモデルは llama.cpp の llama-server（ポート 8096、文脈長 32768）が動かし、複数の GPU に入れたモデルと同梱でない候補は Ollama（ポート 11434。文脈長 `OLLAMA_CONTEXT_LENGTH`、既定 32768 を残します）が動かします。ほかのモデルを使うときは、エントリを足して `apiModel` にそのモデル名を書きます。

### 7.16 Mistral（Mistral Large 4・Mistral Small 4。`provider: mistral`）

- Mistral AI のモデルです。送り先は `https://api.mistral.ai/v1/chat/completions` で、APIキーは「APIキー」の Mistral AI の行（`MISTRAL_API_KEY`）。Mistral はフランスの会社で、会話は Mistral のサーバに送られます。
- Mistral Large 4（`apiModel: mistral-large-4`）の `effort`: `low` `medium` `high`（出荷時は `medium`）。送るのは `reasoning_effort` だけです。
- Mistral Small 4（`apiModel: mistral-small-2603`）の `effort`: `none` `high`（出荷時は `none`）。送るのは `reasoning_effort` だけです。
- `enabled` と `temperature` は書くとエラーです。
- 画像を読めます（`vision: true`）。Web 検索は、キャラに Brave Search のAPIキーがあるときだけ、ローカル LLM と同じ道具（`web_search`）で行います。
- 出荷時は 2 つです。`mistral-large-4`（Aux は `mistral-small-4`、`contextWindowTokens` 1048576）と `mistral-small-4`（`apiModel: mistral-small-2603`。Aux は自分、`contextWindowTokens` 256000）で、どちらも `maxTokens` 16384。

### 7.17 DeepSeek（DeepSeek V4 Pro・V4.1 Flash。`provider: deepseek`）

- DeepSeek のモデルです。送り先は `https://api.deepseek.com/chat/completions` で、APIキーは「APIキー」の DeepSeek の行（`DEEPSEEK_API_KEY`）。DeepSeek は中国の会社で、会話は DeepSeek のサーバに送られます。
- DeepSeek V4 Pro（`apiModel: deepseek-v4-pro`）と DeepSeek V4.1 Flash（`apiModel: deepseek-flash`）の `effort`: `none` `low` `high` `max`（出荷時は `high`。`none` は考えない）。送るのは `reasoning_effort` だけです。
- `enabled` と `temperature` は書くとエラーです。
- Flash は画像を読めます（`vision: true`）。Pro は文字だけです。Web 検索は、キャラに Brave Search のAPIキーがあるときだけ、ローカル LLM と同じ道具（`web_search`）で行います。
- 出荷時は `deepseek-v4-pro`（Aux は `deepseek-flash`）と `deepseek-flash`（Aux は自分）の 2 つで、`maxTokens` 16384、`contextWindowTokens` 1048576。

### 7.18 Moonshot AI（Kimi K3.1 Pro・K3.2 Flash。`provider: moonshot`）

- Moonshot AI の Kimi のモデルです。送り先は `https://api.moonshot.ai/v1/chat/completions` で、APIキーは「APIキー」の Moonshot AI Kimi の行（`MOONSHOT_API_KEY`）。Moonshot AI は中国の会社で、会話は Moonshot AI のサーバに送られます。
- Kimi K3.1 Pro（`apiModel: kimi-k3.1-pro`）はいつも考えます。`effort`: `low` `high` `max`（出荷時は `high`）。送るのは `reasoning_effort` だけです。
- Kimi K3.2 Flash（`apiModel: kimi-k3.2-flash`）もいつも考えます。`effort`: `low` `medium` `high` `xhigh` `max`（出荷時は `high`）。この範囲は、そのモデルの項目の `capabilities`（7.19）に書いてあります。
- `enabled` と `temperature` は書くとエラーです。
- どちらも画像を読めます（`vision: true`）。Web 検索は、キャラに Brave Search のAPIキーがあるときだけ、ローカル LLM と同じ道具（`web_search`）で行います。
- 出荷時は `kimi-k3.1-pro` と `kimi-k3.2-flash`（どちらも Aux は自分）の 2 つで、`maxTokens` 16384、`contextWindowTokens` 1048576。

### 7.19 モデルの項目が書く設定の範囲（`capabilities`）

- 製品の表（7.1〜7.18）に無い新しいモデルのために、そのモデルの項目の `capabilities` に、受け取る設定を書けます。書いたモデルは、製品の表の代わりにこの値で［詳細設定］の選択肢を出し、起動の確かめと送る要求もこの値で確かめます（外の値はエラー）。出荷の Kimi K3.2 Flash（7.18）も、この形で範囲を書いています。
- 書き方：`{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`。4 つとも書きます。`effortsWhenDisabled`・`effortsWhenEnabled`（`efforts` の一部）は任意で、思考を切った・入れたときの段階です。
- 書けるのは、その会社の要求が送る設定だけです：`reasoningEnabled` は `anthropic`・`sakana`、`temperature: true` は `meta`、`verbosity` はどの会社も空（`[]`）。`efforts` はどの会社も書けます。`local` と `router` には書けません（エラー）。
- 形の違う `capabilities`（知らない項目・知らない段階・同じ値の重なり・書けない設定）は起動のエラーです。
- 更新（update）は、製品が出すモデルの `capabilities` を製品のものにします（製品の項目に無ければ消す。`pricing` と同じ）。あなたが足したモデルの `capabilities` はそのままです。

## 8. `verbosity`

```json
"verbosity": "medium"
```

`low` `medium` `high` のどれかで、**GPT 6 Sol 専用** です。ほかのモデルに書くと起動時にエラーになります。OpenAI Responses API の `"text": { "verbosity": "..." }` として送ります。

## 9. Embeddingモデル（`embeddingModels` と各モデルの `embedding`）

長期記憶と自律研究の記憶を思い出すときに使う Embeddingモデルです。一覧 `embeddingModels` に並べ、**各AIモデルが `embedding` で使うものを名指し**します（Auxモデルと同じく、AIモデルの属性）。キャラは自分のAIモデルのものを使い、フォールバックのモデルが答えている間も変えません。チェック（名指し）したものは状況にかかわらず使い、外したものは使いません（主に課金の理由）。`longMemory`・`semanticKnowledge` の節はありません（あるとキャラは起動しません）。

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

| 項目 | 内容 |
|---|---|
| `id` | 必須。英数字と `.`・`_`・`-` の 1〜80 文字。一覧の中で重ならないこと |
| `label` | 必須。画面に出す名前（1〜120文字） |
| `provider` | 必須。`openai` / `google` / `openai-compatible`（ローカル LLM など OpenAI 互換のサーバ）/ `sparse`（キーワードの枠の sparse 埋め込みのサーバ。サーバは POST `/embed_sparse` に答える。`size`・`dimensions` は書けない）/ `router`（OpenAI互換ルータの Embedding モデル。`baseUrl` はルータの URL、`apiKeyEnv` は `ROUTER_API_KEY`。ルータの窓が書く。キャラは OpenAI 互換のサーバと同じ形で `<baseUrl>/embeddings` を呼ぶ。ローカルのサーバではないので、ローカルの既定には選ばれない） |
| `model` | 必須。1〜160文字 |
| `size` | 任意。モデルのまま作るベクトルの次元数（画面に出す。整数 1〜65536） |
| `dimensions` | 頼む次元数（整数 1〜65536）。Google Gemini は必須。OpenAI・ローカル・ルータは書いたときだけ送ります |
| `baseUrl` | `/v1` までの URL（http か https）。openai の既定は `https://api.openai.com/v1`。ローカルはこれを書くと「登録」になり、使えるようになります。google には書けません。`router` は必須（ルータの URL） |
| `apiKeyEnv` | 省略時 openai は `OPENAI_API_KEY`、google は `GEMINI_API_KEY`、router は `ROUTER_API_KEY`（ルータの窓は、そのルータの鍵の名前を書く：`ROUTER_2_API_KEY`…）。ローカルでは省略可 |
| `pricing` | 任意。100 万トークンあたりの米ドル（`usdPer1MTokens`。出力は 0。下の「pricing」）。AI Model Activity の利用の CSV の金額に使う |
| `recallFloor` | 任意。想起の下限（0〜1）。このモデルの類似度がこれ以上の記憶・知識を、このモデルの候補にします（どれも届かないときはその半分から）。省略時は dense（`openai`・`google`・`openai-compatible`・`router`）が 0.22、`sparse` が 0（sparse の点は類似度ではなく共通トークンの重みの積の合計なので、0 より大きければ候補）。モデルによって類似度の出方が違うので、モデルごとに決めます。画面の次元数の隣でも変えられます |
| `dense` | 任意。`sparse` のものだけ（真偽値）。`true` なら、サーバに同じ要求で dense（密ベクトル）も頼み、重みと同じ 1 行に保存し、思い出すときは重みの一覧と dense の一覧を順位で合わせます。切り替えると記憶・知識を作り直します。`false` も書いたまま残ります（更新は書いていない項目だけを足すため）。画面の［詳細設定］の「密ベクトル（dense）も使う」 |
| `denseRecallFloor` | 任意。`sparse` のものだけ（0〜1）。dense の一覧の下限。省略時は 0.22 |
| `vision` | 任意。`google` と `openai-compatible` のものだけ（真偽値）。`true` なら、そのモデルで、キャラが覚えている絵（チャットに貼られた PNG）にもベクトルを作ります（言葉と同じ空間に入るので、絵をその中身で探せます）。省略時は言葉だけ |
| `visionLimits` | 任意。`vision` が `true` のときだけ。渡す絵の最大（書き方は下の「visionLimits」と同じ。Google のモデルには `maxBytes` だけが当たります）。これより大きな絵は、形を保って縮めてから渡します。出荷時は Google の 2 つが `maxBytes` 14000000、Qwen3-VL-Embedding の 2 つが `patchSide` 32・`maxPatches` 1800（そのモデルの最大の絵） |
| `inputFormat` | 任意。`openai-compatible` のものだけ。`qwen3-vl-embedding`：言葉も絵も Qwen3-VL-Embedding の決まった形（指示「Represent the user's input.」を付けたチャットの形）に書いて送ります（llama.cpp の llama-server は、送られたものをそのままモデルに入れるため）。絵は PNG を data URL にした部品の組（`{"content": [...]}`）で送り、1 枚に 1 つのベクトルを受け取ります。省略時は言葉をそのまま送ります |

同梱の一覧（`embeddingModels`）で選べるモデルは、OpenAI text-embedding-3-small、OpenAI text-embedding-3-large、Google gemini-embedding-2、Qwen3-Embedding 0.6B、Qwen3-Embedding 4B、Qwen3-Embedding 8B、BGE-M3 sparse、Qwen3-VL-Embedding 2B、Qwen3-VL-Embedding 8B です（BGE-M3 sparse はキーワードの枠で、ほかは言葉や絵の意味のベクトルです）。まず次のものです：OpenAI `text-embedding-3-small`（1536）・`text-embedding-3-large`（3072）、Google `gemini-embedding-2` の 1536 次元・3072 次元、ローカルの Qwen3-Embedding 0.6B（1024）・4B（2560）・8B（4096）（Ollama のモデル名。`baseUrl` を書くまでは使えません。この PC の Ollama で動かすには、設定のページの「ローカルAIモデルの追加」の「Embedding」で入れます（Ollama を入れてモデルを取り、URL `http://127.0.0.1:11434/v1` を確かめて設定します）。Ollama が LAN の別の PC にあるときは、その PC の窓で「ほかの PC の Yaori から使う」、Yaori の PC では「ローカルAIモデルの追加」の［ローカルサーバ／別 PC］にアドレスを入れて［接続を確認］。`baseUrl` は `http://<その PC のアドレス>:11434/v1`）。ローカル LLM はいくつでも足せます。ローカルのものの次元数（`dimensions`）は、画面でも入れられます。これらの下限（`recallFloor`）はどれも 0.22 で出荷します。BGE-M3 sparse は `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` です（キーワードの枠。用意したサーバの `baseUrl` を書くと使えます。この PC にサーバを入れるには「ローカルAIモデルの追加」の「Embedding」の BGE-M3（`setup-bge-m3-sparse` を、その画面が実行します）。既定には選ばれず、チェックしたときだけ使います。`"dense": true, "denseRecallFloor": 0.22` も付けて出荷し、BGE-M3 の sparse の重みと dense を同じ 1 回の計算で使います（ColBERT は使いません）。`sparse` の `recallFloor` を書かないときは 0）。Google `gemini-embedding-2` は、どちらの次元のものも `"vision": true` で出荷します（絵も入れられるモデルです）。ローカルの Qwen3-VL-Embedding 2B（`qwen3-vl-embedding-2b`、2048）・8B（`qwen3-vl-embedding-8b`、4096）（下限は 0.22）は `"vision": true` と `"inputFormat": "qwen3-vl-embedding"` で出荷します（絵と言葉を 1 つの空間に入れます）。Ollama ではなく llama.cpp の llama-server で動き、`baseUrl` を書くまでは使えません。この PC に入れるには「ローカルAIモデルの追加」の「Embedding」の「画像の Embedding（Qwen3-VL-Embedding）」で入れます（llama.cpp（版：利用ガイドの「GPU 版と CPU 版」）と、モデルの GGUF と画像の部分（2B は約 2.7 GB、8B は約 9.2 GB）を取り、サーバを `http://127.0.0.1:8095/v1` で起こし（それからは start-all が起こします）、設定します）。

**各AIモデルの `embedding`**: 一覧の ID の配列（重ならないこと）。複数書くと、それぞれのモデルでベクトルを作り、思い出すときは全部で同時に探します（どれかで見つかれば思い出します。モデルの数だけ時間と料金がかかります）。各モデルの結果（そのモデルの下限で切ったもの）とキーワード検索（BM25）の結果は、類似度ではなく順位で合わせます（RRF）。`[]` は使いません（文字による検索だけ）。**書かないときは既定**です：

1. 同じ会社の 1536 次元のもの（OpenAI のAIモデルは `openai-3-small`、Google のAIモデルは `gemini-1536`。ルータの AIモデルは、1536 次元と分かっているルータの Embedding モデル（`dimensions` か `size` が 1536。一覧の最初））
2. 無ければ、登録したローカル LLM（`baseUrl` のあるローカルのもの。一覧の最初）
3. それも無ければ、APIキーを登録した会社の 1536 次元のもの（OpenAI → Google の順）

既定は保存せず、使うときに決めます。どれも無い間は文字による検索だけで動き、あとでAPIキーを保存すればすぐ使います。Anthropic・Sakana・xAI・Meta には、ここで使える Embeddingモデルがありません（既定は 2 か 3 になります）。

ベクトルは「種類・モデル・頼む次元数」ごとに残ります。別のモデルに変えても前のベクトルは消えず、戻せば作り直しません。変えたあとは、新しいモデルのベクトルを順に作ります。ふつうは Akane Chat のキャラの「編集」の［詳細設定］のいちばん下の「Embeddingモデル」で選びます（「既定を使う」か、外して一覧のチェックボックスとローカル LLM の登録）。

**埋め込みの失敗**: APIキーが設定されているのに埋め込みに失敗したとき（APIキーが無効、上限、サービスの障害など）は、`[ERROR] [Embedding] ...` としてログに出します（APIキーは末尾4文字だけ。同じ失敗は1時間に1回まで）。その間、記憶の検索は文字による検索で続きます。別のモデルに切り替えることはしません。5 分たっても答えないときは打ち切って、失敗として同じように扱います。

## 10. プロバイダ別の早見表

| プロバイダ・モデル | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | OFF のときだけ | 使う | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | エラー | false はエラー | low/medium/high/xhigh/max | エラー |
| そのほかの OpenAI | 送らない | 使わない | API しだい | エラー |
| Claude Opus 5.6・Sonnet 5.6・Opus 5.5 | エラー | false はエラー | low/medium/high/xhigh/max | エラー |
| Claude Sonnet 5.5 | エラー | 使う | low/medium/high/xhigh/max（false 時は low/medium/high） | エラー |
| Claude Fable 5.2・Fable 5.1・Fable 5 | エラー | false はエラー | low/medium/high/xhigh/max | エラー |
| Claude Opus 5 | エラー | false は xhigh/max とは不可 | low/medium/high/xhigh/max | エラー |
| Claude Haiku 4.5（出荷時の models.json には無い） | 送らない | true はエラー | エラー（effort なし） | エラー |
| そのほかの Anthropic | 送らない | thinking.type に変換 | API しだい | エラー |
| Fugu（全モデル） | 送らない | エラー | high/xhigh/max | エラー |
| Namazu | 送らない | chat_template_kwargs.thinking | エラー（effort なし） | エラー |
| Gemini | 送らない（Gemini 4 はエラー） | エラー | モデルごと（7.9。省略で既定） | エラー |
| Meta（Muse Spark） | 送る | 使わない | API しだい（Responses では none 不可、max は 1.3 だけ） | エラー |
| Grok 4.3 | エラー | エラー | none/low/medium/high/xhigh | エラー |
| Grok 4.7 | エラー | エラー | low/medium/high/xhigh | エラー |
| Mistral Large 4 | エラー | エラー | low/medium/high | エラー |
| Mistral Small 4 | エラー | エラー | none/high | エラー |
| DeepSeek V4 Pro | エラー | エラー | none/low/high/max | エラー |
| DeepSeek V4.1 Flash | エラー | エラー | none/low/high/max | エラー |
| Kimi K3.1 Pro | エラー | エラー | low/high/max | エラー |
| Kimi K3.2 Flash | エラー | エラー | low/medium/high/xhigh/max | エラー |
| Claude Haiku 5.5 | エラー | false はエラー | low/medium/high/xhigh/max | エラー |
| Gemini 4 Carbon | エラー | エラー | low/medium/high | エラー |
| Muse Wonder・Muse Ember | エラー | エラー | minimal〜max（none 不可） | エラー |
| Gemini 4 Hydrogen | エラー | エラー | low/medium/high/xhigh | エラー |
| Gemini 4 Neon | エラー | エラー | low/medium/high/xhigh | エラー |
| Gemini Helium | エラー | エラー | minimal/low/medium/high/xhigh | エラー |

## 11. テンプレート

### 11.1 reasoning を使わない会話向けのモデル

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

### 11.2 reasoning を使うモデル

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

`effort` は、そのモデルが受け付ける値だけを使ってください。

## 12. 新しいモデルを追加する手順

1. プロバイダを決める（3. の8つのどれか）。
2. プロバイダのモデル一覧で、正式な API モデル ID を確かめる。
3. Yaori の中で使う、重複しない `id` を決める。
4. `apiModel` に API の正式な ID を書く。
5. `auxModel` に、Auxモデルとして使う同じプロバイダの軽いもの（または自分自身）を書く。
6. APIキーの環境変数を決める（標準の名前なら Akane Chat の「APIキー」で入力したものが使われます）。
7. モデルの最大出力に合わせて `maxTokens`、正しい context window を `contextWindowTokens` に書く。
8. reasoning で使える値を確かめる。日常会話のAIモデルなら、必要以上に上げない。
9. `fallback` を明示的に並べる。
10. キャラから選ばせたいときだけ `selectable: true`。新しいキャラの初期値にしたいときは `defaultCharacterModel: true`。
11. 使うキャラの `config\models.json` と、IC-Source の `config\models.json` に同じ定義を入れる。
12. そのキャラを再起動し、`console.txt` と「直近のエラー」でエラーが無いことを確かめる。
13. AI Model Activity で、実際に使われたモデル・フォールバック・応答時間を確かめる。

## 13. よくある設定ミス

### 13.1 `id` と `apiModel` を同じものだと思う

違います。`id` は Yaori の中の名前、`apiModel` は API 側の正式な名前です。

### 13.2 context window を `maxTokens` に書く

違います。`maxTokens` は出力の上限、`contextWindowTokens` は入力と出力を合わせた上限です。

### 13.3 フォールバック先のフォールバックも使われると思う

使われません。フォールバックは最初のモデルに直接書いた1段だけです。`auxModel` も1段だけです。

### 13.4 `auxModel` に別のプロバイダのモデルを書く

エラーになります。`auxModel` は同じプロバイダのモデルだけです。

### 13.5 `selectable: false` で完全に使えなくなると思う

なりません。選択肢から消えるだけで、フォールバック先や `auxModel` としては使えます。完全に止めたいときは `disabledProviders` を使います。

### 13.6 `reasoning.effort` の7つの値がどのモデルでも使えると思う

使えません。共通の値は上位集合です。7. でモデルごとの制約を確かめてください。

### 13.7 Gemini に `none` を書けば thinking が OFF になると思う

なりません。Gemini に `none` は書けず、起動時にエラーになります。書ける値は 7.9 を見てください。

### 13.8 IC-Source の `models.json` だけを直す

すでにいるキャラには反映されません。キャラが使うのは自分のフォルダの `config\models.json` です。

### 13.9 `thinkingLevel` や `together` を書く

どちらも使えず、起動時にエラーになります。更新ツールは直しません。手で取り除いてください。

## 14. `models.json` では設定できないもの

- キャラが使うAIモデル（キャラカードの `model`。「キャラの追加」・Heaven's Door・Akane Chat の編集で選びます）
- 「既定のAIモデル」（Akane Chat の設定。`config\settings.json` の `defaultModel` に入ります。キャラ自身のAIモデルにAPIキーが無いかプロバイダが無効のときに代わりに使われます）
- Web 検索の ON/OFF（キャラカードの設定）
- Active Context の件数などの認知の設定、人間・義体・アンドロイドの区別（キャラカード）
- 会話の API の送り先 URL、知らないプロバイダの追加

## 15. 実際に使うときの考え方

`models.json` は単なるモデル一覧ではなく、キャラの **モデルの経路表** です。特に大事なのは次の6つです。

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

新しいモデルは、まず reasoning を空にして普通に会話できることを確かめ、そのあと必要なときだけ reasoning を上げると、問題の切り分けがしやすくなります。

日常会話では、reasoning が最高なら最良とは限りません。1つのターンで SpeechIntent → 発言のように何回もモデルを呼ぶので、1回ごとの考える時間が会話全体に積み重なります。軽い内部処理は `auxModel` に任せられるので、`auxModel` には速いモデルを選ぶのがおすすめです。

## 16. 設定値リファレンス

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

## 17. 最後に

このマニュアルの「設定できる」は、次の3段階を分けています。

1. **Yaori が `models.json` として受け付けるか**（起動時の検査）
2. **Yaori が実際に API のリクエストに載せるか**（プロバイダごとの送り方）
3. **プロバイダ・モデルがその値を受け付けるか**（API の仕様）

モデルを追加・変更するときは、この3つを分けて考えると、設定ミスを切り分けやすくなります。

## 18. 画像生成モデル（`imageModels`）

キャラが発言の中で「この絵を作って」と頼める画像生成モデルの一覧です（ユーザーガイドの「PNG 画像」）。会話のモデル（`models`）とは別の一覧で、**省略できます**。同梱の models.json に OpenAI・Google・xAI・Meta の 23 件が入っています（下の表）。キャラは Heaven's Door の編集・Gold Experience の作成の、AIモデルの［詳細設定］の「画像モデル」（Embeddingモデルの次の行）でこの一覧から 1 つを選びます（カードの `imageModel`。「（使わない）」なら絵は作りません）。新しいキャラの既定は、そのAIモデルの `provider` と同じ `provider` の、この一覧で**先頭**の項目です（同梱は新しい順に並べてあります。あなたが足すときも、既定にしたいものを先頭に置いてください）。同じ `provider` の項目が無い（Anthropic・Sakana）か、APIキーが無くて出ないときは未選択です。Akane Chat の設定画面の［詳細設定］で画像モデルを選ぶと IC-Source の `config/settings.json` の `defaultImageModel` に入り、新しいキャラはそれを既定にします（「全キャラ設定」でも配ります）。選んだ ID がこの一覧に無いと、そのキャラは起動時にエラーになります。

```json
"imageModels": [
  { "id": "img-local", "label": "ローカル SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini 画像", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| 項目 | 必須 | 型・範囲 | 既定値 |
|---|---|---|---|
| `id` | 必須 | 英数字と `.` `_` `-` で1〜80文字、重複不可（会話のモデルの `id` とは別の名前空間） | — |
| `label` | 必須 | 1〜120文字（画面に出す名前） | — |
| `provider` | 必須 | `openai` / `google` / `xai` / `meta` / `local` / `router`（OpenAI互換ルータの画像モデル。ルータの窓が書く） | — |
| `model` | 必須 | 1〜160文字。サービスに送るモデル名 | — |
| `apiKeyEnv` | 任意 | `^[A-Z][A-Z0-9_]{1,79}$`。local は書いたときだけ Bearer で送る | openai `OPENAI_API_KEY`、google `GEMINI_API_KEY`、xai `XAI_API_KEY`、meta `META_API_KEY`、router `ROUTER_API_KEY`、local なし |
| `baseUrl` | local・router は必須、google は不可 | OpenAI 互換の `/v1` の URL（http か https。末尾の `/` は取る） | openai `https://api.openai.com/v1`、xai `https://api.x.ai/v1`、meta `https://api.meta.ai/v1` |
| `size` | 任意 | `幅x高さ`（各 64〜2048。例 `1024x1024`。`bestSize` があればその面積まで、各 64〜4096） | `1024x1024` |
| `bestSize` | 任意（`local` だけ） | `幅x高さ`（各 64〜4096）。そのモデルの得意な大きさ（画像サーバが `/health` で言うもので、設定の画面の［接続を確認］が入れる。手で書くこともできる）。描く大きさの上限で、設定の画面はこれを超える大きさを出さない | 無し（各辺 2048 まで） |
| `promptStyle` | 任意 | `danbooru-tags`（英語の Danbooru タグで読む）か `tags-and-text`（タグと文）。キャラはこの書き方で絵の説明を書く（画像サーバのカタログのモデルは［接続を確認］で入る） | （無し：文で書く） |
| `comment` | 任意 | そのモデルをいつ使うか（「アニメ風の絵を描くときに使う」「写真を撮るときに使う」など）。1 行・200 文字まで。キャラは絵を描くとき、AIモデルの画像モデルとフォールバックの中から、これを見て描くモデルを選ぶ（画像モデルの［詳細設定］で書ける） | （無し：モデルの名前で選ぶ） |
| `moderation` | 任意（`openai`・`meta` だけ） | `auto`（標準のフィルタ）か `low`（緩めたフィルタ）。サービスの Images API の `moderation` にそのまま送る（生成と基準画像の編集の両方）。`low` でもサービスの利用規約による検査は残る（検閲を外すものではない） | 無し（送らない：サービスの既定 `auto`） |
| `timeoutSeconds` | 任意 | 整数 1 以上・上限なし。1 枚を待つ上限 | 1800（local は 7200） |
| `pricing` | 任意 | 100 万トークンあたりの米ドル（`usdPer1MTokens`：入力は文、出力は絵。下の「pricing」）。AI Model Activity の利用の CSV の金額に使う（1 枚ごとの料金の xAI・Meta には無い） | 無し（金額は空） |
| `referenceStrength` | 任意（`local` だけ） | 0 より大きく 1 まで。基準画像を下絵にして描き直す度合い（画像サーバの `strength`。クラウドには書けない） | 無し（画像サーバの既定 0.7） |
| `drawing` | 任意（`local` だけ） | 描き方（AIモデルの［詳細設定］の画像サーバの欄）：`steps`（1〜150）・`cfgScale`（0〜30）・`seed`（0 以上の整数。無ければ毎回ちがう絵）・`negativePrompt`（長さの上限は無い）。どれも任意で、無ければ画像サーバの設定。チャットの［🎨］で 1 枚ごとに変えられる | 無し |

同梱の models.json に入っている 23 件（名前は 2026-11-07 に各社の公式の文書で確かめました。Meta の Muse Image 2 は 2026-12-17）：

| ID | 表示名 | provider | 送るモデル名 |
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

どれも `size` は `1024x1024`、`timeoutSeconds` は 1800 です。選択肢に出るのは、会話のモデルと同じく **APIキーが `.env`（か環境変数）にあるものだけ**です（`disabledProviders` のプロバイダは出ません。ローカルは `baseUrl` があるもの）。

呼び方（`src/image-generation.ts`）：
- `openai` と `local`：`POST {baseUrl}/images/generations`（OpenAI の Images API の形。`model`・`prompt`・`n: 1`・`size`。`output_format: "png"`。local にはそれと `response_format: "b64_json"` の両方）。答えの `data[0].b64_json` を PNG として受け取ります。
- `moderation` のある項（同梱では OpenAI の GPT Image の「moderation low」の 7 件）：Images API の要求に `moderation` をそのまま入れます（`/images/generations` と `/images/edits` の両方）。どのサービスにも検閲を外した（uncensored）版は無く、フィルタを緩めると公式の文書にあるのは OpenAI の GPT Image の `moderation: "low"` だけです（2026-12-18 に確かめました）。
- `google`：Interactions API（`POST https://generativelanguage.googleapis.com/v1beta/interactions`、`response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`、ヘッダー `x-goog-api-key`）。答えの `output_image.data` を PNG として受け取ります。`size` は縦横比（1:1・3:2・2:3・16:9・9:16・4:3・3:4 など近いもの）と解像度（長辺 1024 までは `1K`、それより大きければ `2K`）に直して送ります。
- `xai`：`POST {baseUrl}/images/generations`（`model`・`prompt`・`n: 1`・`aspect_ratio`・`resolution`（`1k`／`2k`）・`response_format: "b64_json"`）。xAI は JPEG を返すので、製品が自前で復号して PNG に直します（`src/jpeg-image.ts`）。
- `meta`：`https://api.meta.ai/v1` に `META_API_KEY` で `POST {baseUrl}/images/generations`（OpenAI の Images API の形。`model`・`prompt`・`n: 1`・`size`・`output_format: "png"`。Meta は `size` の縦横比を使います）。答えの `data[0].b64_json` を PNG として受け取ります。
- `router`：OpenAI と同じ `POST {baseUrl}/images/generations`（基準画像は `/images/edits`）を、項の `baseUrl`＝ルータの URL に、そのルータのキー（エントリの `apiKeyEnv`。`ROUTER_API_KEY`）で。OpenAI の GPT image のモデル（名前に `gpt-image`・`chatgpt-image`。`openai/gpt-image-2` のような接頭辞つきも）には `output_format: "png"`、ほかのモデルには `response_format: "b64_json"`（base64 で答えさせる。リンクで答えた絵は読みません）。`bestSize`・`referenceStrength`・`drawing` は書けません。ルータの窓（利用ガイド「OpenAI互換ルータ」）でチェックして保存すると入ります。
- 基準画像（画像生成専門キャラに渡した基準画像と、キャラが渡す参考画像。3 枚まで、PNG・JPEG）：`openai` と `local` は `POST {baseUrl}/images/edits`（JSON、`images: [{ image_url: <data URL> }]`。`openai` の `size` は `auto`、`local` は `size` を送らない：画像サーバが 1 枚目の形で描く）。`google` は `input` の文のあとに画像ごとに `{ type: "image", mime_type, data }`、`aspect_ratio` は送らない（1 枚目の形）。`xai` は `POST {baseUrl}/images/edits`（1 枚は `image: { type: "image_url", url }`、2 枚以上は `images`。`aspect_ratio` は送らない）。`meta` は `POST {baseUrl}/images/edits`（JSON、`images: [{ image_url: <data URL> }]`。大きさを決めていないときは `size` を送らない：1 枚目の形）。
- PNG でも JPEG でもない答え、読めない JPEG、`timeoutSeconds` を超えた待ち（ローカルの画像サーバでは、進まない時間がこの秒数を超えたとき。順番を待つ時間は数えず、ステップが進んでいる間は打ち切りません。サーバが止まった・届かなくなったときは、この秒数を待たずに打ち切ります）、HTTP エラーはその絵の失敗です（発言は絵抜きで言い、処理ログ `image.failed` に残ります。別のモデルで作り直すことはしません）。API キーは会話のモデルと同じ順で `.env` から読みます（`apiKeyEnv`）。
- 作られた PNG には「画像モデルが作った」ことを示す注記（tEXt の `Software`・`Comment`）が入ります。

ローカルの画像サーバの用意は、利用ガイドの「ローカルのサーバの用意」を参照（「ローカルAIモデルの追加」）。用意したサーバを Yaori に登録するのは、他のローカル LLM と同じく **AIモデルの［詳細設定］**です（設定画面の［詳細設定］は IC-Source のこのファイルに、キャラの「編集」と Heaven's Door はそのキャラの次の起動で当たる依頼に書きます。Embeddingモデルの下の「画像サーバ（ローカル）」に URL（`http://<サーバ>:8070/v1`）を書き、［接続を確認］を押すとモデル名が入ります（大きさは、そのモデルが得意な大きさ `bestSize` までで入れる）。手でこのファイルに `local` の項目を書いても構いません）。ロードバランサのある PC の画像サーバの URL は `http://<サーバ>:11434/yaori-images/v1`（ロードバランサ越し）です。「ローカルAIモデルの追加」の［接続を確認］が、その PC に合うほうを入れます。

## pricing

`pricing` は製品のもの（利用者は編集しない）。更新（update）は、インストール済みの models.json の同じ ID の項目の `pricing` を製品のものにする（製品の項目に無ければ消す。`selectable` も同じ（4.8）。ほかの項目は利用者のまま）。出荷する一覧の価格の期間は、終わりの無い価格付きの期間で終わること（販促の期間だけだと、終わると価格が出なくなる。試験が見張る）。すべての期間が終わった価格は、選択欄に最後の価格を出す。

AIモデルの選択欄に出す料金。どちらか一方か両方を書く（ほかの名前は起動できない）。

- `usdPer1MTokens`：従量課金の、100 万トークンあたりの米ドル。期間の配列（1〜8 個）。各期間は `input` と `output`（0 以上の数。両方書くか両方書かない）と `until`（その期間の終わりの時刻。ISO 8601）。`input` のある期間には `cacheRead`・`cacheWrite`（入力のうち、AI サービスがプロンプトキャッシュから読み出した分と、キャッシュに書き込んだ分の料金。無ければその分は `input` で数える）と、プロンプトの長さで料金が変わるモデルの `longPrompt`（`overTokens`：この数を超える入力の呼び出しに当たる。`input`・`output` は必須、`cacheRead`・`cacheWrite` は任意）を書ける。この 3 つは選択欄には出さず、AI Model Activity の利用の CSV の `paygCostUsd` だけが使う。最後の期間だけ `until` を書かない。今の時刻を含む最初の期間の料金を出す。`input`・`output` の無い期間は「料金を出さない」（例：キャンペーンの間は下のモデルの料金）。
- `subscriptionUsdPerMonth`：定額（サブスク）の月額の幅 `[最小, 最大]`（米ドル、最小 ≦ 最大）。
- `usdPerImage`（画像モデル）：1 枚ごとの料金の幅 `[最小, 最大]`（米ドル。品質により異なる。例：xAI Grok Imagine Image 2.0 は `[0.04, 0.06]`）。

例：`"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

例（読み出し・書き込みの料金と、長いプロンプトの料金）：`"pricing": { "usdPer1MTokens": [{ "input": 0.1, "output": 0.5, "cacheRead": 0.01, "cacheWrite": 0.125, "longPrompt": { "overTokens": 100000, "input": 0.5, "output": 2.5, "cacheRead": 0.05, "cacheWrite": 0.625 } }] }`

選択欄の名前は「名前 - 入力 $x / 出力 $y」（従量課金）・「名前 - 月額 $a ～ $b」（定額）。料金の無いモデルは「名前 - 料金は不明」、ルータとローカルのモデルは名前だけ（Sakana の 2 つの契約は「名前 - 従量課金」「名前 - 月額課金」）。`imageModels` と `embeddingModels` にも `pricing`（`usdPer1MTokens` だけ）を書ける。選択欄には出さず、AI Model Activity の利用の CSV の `paygCostUsd` に使う（定額のモデルは同じ会社・同じ名前の従量課金のモデルの料金で数える）。

## visionLimits

画像を見るモデル（`vision: true`）に渡す画像の最大。これより大きい画像は、形を保ったまま全体を縮めて渡す（切り取らない。範囲の平均で縮めるので細い線や小さな文字が残る）。収まる画像は送られたままのバイトで渡す。どれか 1 つ以上を書く。

- `maxSide`：長い辺の最大（ピクセル、64〜65535）。
- `patchSide` と `maxPatches`：画像を `patchSide` ピクセルの正方形で覆ったとき（横 ⌈幅/patchSide⌉ × 縦 ⌈高さ/patchSide⌉）の数の最大。2 つは一緒に書く（1〜1024、1〜10000000）。
- `maxBytes`：PNG ファイルのバイト数の最大（65536〜1000000000）。各社の上限が base64 の文字数なら、その 3/4 を書く。

同梱の値（2026-11-14 に各社の資料で確認）：Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}`（標準の解像度の Claude Opus 4.6・Opus 4.5・Sonnet 4.6 は `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`）、OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}`（GPT 5.5 は `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`）、Google `{maxSide: 3072, maxBytes: 14000000}`、xAI `{maxBytes: 20971520}`、ローカル `{maxSide: 2048}`。

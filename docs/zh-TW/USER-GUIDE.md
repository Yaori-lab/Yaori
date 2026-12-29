# Yaori（暫定名），AkaneChat（舊名）使用指南

適用版本：Yaori（暫定名），AkaneChat（舊名）v0.9.89.1（Windows、Linux、macOS）。

🌐 [yaori.ai](https://yaori.ai/zh-TW/)

Yaori（暫定名），AkaneChat（舊名）是一套聊天系統：每個角色都以各自獨立的處理程序執行，
在保有自己的記憶與人格的狀態下，與 USER 及其他角色對話。

---

## 1. 組成

| 元件 | 預設連接埠 | 用途 |
|---|---:|---|
| Akane Chat | 8010 | 聊天畫面。從齒輪開啟「設定」（Heaven's Door 的設定頁面） |
| AI Model Activity | 8011 | 顯示各角色的 AI 模型使用狀況（每一列顯示角色名稱，其下方為 ID）。用左上（標題旁）的開關，可以把列的排序切換為「最新順序」（Most recent。依最近使用 AI 的順序。預設）或「今日 Token」（Tokens today。依今天的 Token 數由多到少）（每個瀏覽器分別記住）。在「最新順序」時，每個儀表（2010年代 與 2020年代 為每個圖表）上會出現停在最高值的標記（Tell Tale：70 年代為細的橘色指針，80 年代、90 年代與千禧年為最高值那一格上的標記，2010年代 為橫越每個圖表的虛線與「peak」及其數值，2020年代 為每個圖表右端發光的小標記，2030年代 為核周圍的細環，弧為目前的輸出速度（Token/秒），刻度為今天最快的速度，在「今日 Token」中也會顯示）；點按儀表或圖表（2030年代 為該角色）（或按 Enter 或空白鍵）即可回到目前的值（在圖表中，是正在描繪之輸入的最高處：描繪的輸入不會高於標記），日期變更時回到 0（重新開啟畫面時也從 0 開始）。即使前一天的呼叫仍畫在最近 60 秒中，標記也不會因此回升，而是隨新一天的呼叫再次上升。即使重新啟動 AI Model Activity，今天的 Token 數仍是當天的累計。AI 的呼叫會依角色與月份記錄在 CSV（`servers\llm-activity\data\log\llm-calls\<角色ID>-<年-月>.csv`。日期時間、角色 ID、AI 模型、用途、輸入與輸出的 Token 數。保存 12 個月）中；在右上的「Monthly usage」選擇月份並按「Download CSV」，就能取得該月份所有角色的呼叫記錄，格式為每筆 1 列的 CSV。欄位為 `dateTime`（精確到秒的日期時間，日本時間）、`characterId`（角色 ID）、`axis`（畫面上的欄名，如 Conversation、Long-Term Memory）、`purpose`（用途）、`model`（AI 模型）、`inputTokens`、`outputTokens`、`totalTokens`（輸入、輸出與合計的 Token 數）以及 `paygCostUsd`（假如該呼叫為用量計費時的概略費用，美元；不是實際請款金額）。AI 服務沒有回報 Token 數的呼叫，Token 數為空白；價格不明的模型，`paygCostUsd` 為空白（空白不一定是 0）。日與月從日本時間 4:00 開始，與「今日 Token」相同。可以用試算表軟體彙總 |
| Heaven's Door | 8012 | 用來確認角色狀態、編輯記憶等的維護畫面。建立新角色（新增角色。`/create/`） |
| 從其他系統複製 | 8013 | 把在 SillyTavern、RisuAI 使用的資料複製到 Yaori（資料夾名稱為 `d4c`） |
| 角色 | 8021～8079 | 角色本身。每個角色 1 個處理程序。主控台預設不顯示（在 Windows 上可用 `launcher\config\settings.json` 的 `consoleWindows` 顯示。Linux / macOS 上一律在背景執行） |

更新 AI Model Activity、Heaven's Door、D4C 連接埠仍為先前預設值（8020、8030、8044）的安裝時，會改為上表中的號碼。若要改成的號碼已被其他角色、畫面或其他程式使用（只在區域網路位址上使用也算），該畫面維持現在的連接埠（AI Model Activity 維持 8020 時，角色傳送紀錄的目標也維持 8020）。這樣保留的連接埠和你自己設定的號碼，之後的更新也不會變更。

資料夾結構：

```text
Yaori\
├─ start-all.cmd / .sh      啟動全部（Windows / Linux / macOS）
├─ stop-all.cmd / .sh       安全地停止全部
├─ LICENSE                  授權條款（Yaori（暫定名）授權條款 0.8（草案）。英文與日文）
├─ servers\                 伺服器
│  ├─ akane-chat\
│  ├─ llm-activity\
│  ├─ heavens-door\
│  ├─ d4c\                  從 SillyTavern、RisuAI 複製
│  └─ local\                準備本機的伺服器（llama.cpp、Ollama、BGE-M3 sparse、SearXNG、圖片伺服器）
├─ launcher\
├─ deploy\                  更新用的工具（會使用新版本的 deploy.js。8. 更新）
├─ independent-character-source\   新角色的範本（IC-Source）
├─ independent-characters\  角色本身的資料夾（1 個角色 1 個資料夾）
└─ docs\                    本文件
```

Yaori 是可攜式的：解壓縮到任何喜歡的資料夾，用 `start-all` 就能執行。不使用安裝程式，也不使用登錄檔。

角色自己的記憶、角色卡與個別設定，放在各角色的資料夾中。聊天記錄、USER、群組等 Akane Chat 端的資料則在另一個資料夾（[資料位置與備份](#11-資料的位置與備份)）。
Akane Chat 不會改寫角色的記憶或人格。

### 角色的運作方式（技術補充）

每個角色各自作為一個獨立的實體（執行個體）運作。
角色的程式與資料（記憶、對話、角色卡、設定、API 金鑰）集中在 `independent-characters\<角色ID>\` 這個專屬於自己的資料夾中，角色會以自己的處理程序啟動。角色獨立於 Akane Chat 之外。

- Akane Chat 的職責是準備對話的場所，並顯示對話與角色的狀態。
- Akane Chat、Heaven's Door 啟動角色（或其他畫面）時，不會把啟動端自己的 `.env` 中寫的變數傳給被啟動的處理程序。角色使用的 API 金鑰，只有角色自己的 `.env` 中的金鑰。

為了表示像這樣獨立（Independent）於 Akane Chat 之外，資料夾名稱與技術文件中把角色稱為「Independent Character」。畫面上的顯示為「角色」。

---

## 2. 需要的東西 （ 系統需求 ）

- 裝置：Windows・Linux・macOS
- 記憶體：8GB 以上（使用本機 AI 時為 16GB 以上）
- SSD / HDD：至少 1GB 可用空間（使用本機 AI 時，需要模型權重 3 倍的可用空間）
- [Node.js](https://nodejs.org/)：26.13 以上（建議使用 26.x 最新的 LTS。比它舊的 Node.js 有已知的安全漏洞。即使較舊，只要是 22.18 以上，就能在顯示警告後執行）
  - 若未安裝（或早於 22.18），首次啟動時 `start-all` 會詢問是否從 nodejs.org 將 Yaori 指定版本的 Node.js 下載到 Yaori 資料夾（`servers/local/node`）中：顯示授權，僅在您同意時下載，檢查檔案的 SHA-256，之後便以該 Node.js 執行。Node.js 的授權與 Yaori 的授權在同一個問題中顯示。更新指定了較新的版本時，也會同樣詢問。Node.js 比 26.13 舊（22.18 以上）時，會建議更新，並讓你選擇：把新版本下載到 Yaori 資料夾中並用它執行，或繼續使用電腦上的 Node.js。
- AI：以下任選其一
  - 雲端 AI 的 API 金鑰
  - 可使用 10GB 以上記憶體的 GPU / NPU（本機 AI） — [預設的 AI 模型](#預設的-ai-模型)

**建議**

- 記憶體：32GB 以上
- SSD：1TB 以上
- 雲端 AI：兩家以上公司的 API 金鑰（即使一家停止服務，對話也能繼續）
- 本機 AI：24GB 以上的 GPU / NPU

---

## 3. 第一次使用

1. 把發布的 ZIP 解壓縮到任何喜歡的位置（例：`C:\Yaori`）。
2. 按兩下 `start-all.cmd`（Linux / macOS 上為 `./start-all.sh`。若執行權限遺失，則用 `sh start-all.sh`）。
   最先會顯示 Yaori 授權條款的全文（Windows 為視窗，Linux / macOS 為終端機）。同意即啟動，不同意則不啟動任何東西就結束。同意會以所同意的授權條款全文與同意的時間（含時區）記錄在該裝置上該使用者的資料夾中（Windows 為 `%LOCALAPPDATA%\Yaori`，macOS 為 `~/Library/Application Support/Yaori`，Linux 為 `~/.local/share/yaori`），並在 Yaori 資料夾中（`launcher/data`）也為每位使用者留下該記錄的標記（不寫入名稱等）。在授權條款變更之前不會再次詢問。從備份啟動時，即使位置改變了也不會詢問。將 Yaori 資料夾移到其他裝置、由其他使用者使用、從 ZIP 重新安裝，或記錄被改寫或刪除時，會再次詢問。從畫面更新後若沒有記錄（或授權條款已變更），Windows 會在視窗中詢問，您同意後即啟動 Yaori。沒有回答時以及在 Linux / macOS 上，Yaori 會啟動，下一次 `start-all` 時詢問。
   Akane Chat 與角色會啟動，並在瀏覽器開啟 Akane Chat 的畫面（`http://127.0.0.1:8010/`）。
   在 Linux 上瀏覽器沒有自動開啟時（沒有畫面的環境、沒有 `xdg-open` 的環境），請在啟動的 PC 的瀏覽器開啟 `http://127.0.0.1:8010/` 這個網址。變更過連接埠時，請使用 `servers\akane-chat\config\settings.json` 中的值。
3. **一開始，請先從 SillyTavern 或 RisuAI 複製，或設定 API 金鑰（或本機 LLM）。**
   在既沒有 API 金鑰、也沒有填入 URL 的本機 LLM 的期間，開啟 Akane Chat 時，會在同一個分頁開啟初始設定頁面（Heaven's Door 的「設定」）。只會出現「從 SillyTavern／RisuAI 複製」與「API 金鑰／本機 LLM 設定」，右上的［聊天］還無法按下。設定金鑰或本機 LLM 後，其他項目與［聊天］就能使用，用［聊天］前往 Akane Chat。全部刪除後，下次開啟時也會回到這個頁面。
   初始設定頁面的左下角一直有更新圖示，右下角一直有電源圖示。即使設定失敗，也可以用更新圖示開啟「更新 Yaori」，用電源圖示開啟「結束」（會回到聊天畫面，並開啟與選單中同一圖示相同的視窗；不結束而關閉視窗時，會回到初始設定頁面）。
   - 複製：在「從 SillyTavern／RisuAI 複製」的［選擇 API 金鑰與角色來複製］，可以把 SillyTavern 或 RisuAI 的 API 金鑰與角色一起複製過來（[從 SillyTavern 複製（「從其他系統複製」）](#從-sillytavern-複製)）。
   - API 金鑰：在「API 金鑰／本機 LLM 設定」選擇 AI 服務，按右邊的按鈕（「未設定」）輸入 API 金鑰並儲存（[設定 API 金鑰](#設定-api-金鑰)）。儲存後，所有功能立即可以使用。
   - 只使用本機 LLM 時：在「API 金鑰／本機 LLM 設定」的下拉選單選擇「Local LLM」，按右邊的按鈕，會開啟「新增本機 AI 模型」視窗。按頂端的［自動設定］，再於要安裝的項目及其授權條款的清單中按［同意授權條款並開始］：它會選擇適合這台電腦的 llama.cpp 版本與模型（發話 AI、Embedding、圖片的 Embedding、回答方式的判定器），然後下載、啟動、檢查並完成設定（不安裝圖片生成與網路搜尋；已設定的內容不會變更；即使中途停止，下次也會從已下載的部分繼續；在無法執行本機 AI 的電腦上，會引導您改用 API 金鑰）。如需自行選擇，請展開「自己選擇」。在「發話 AI（本機 LLM）」「Embedding」「圖片生成」各項中，先選擇「這台 PC」或「本機伺服器／其他 PC」。要安裝在這台 PC 上時，選擇「這台 PC」並選擇要執行的項目，再按「安裝」（完成後會直接設定好。手邊的檔案用［瀏覽...］選擇）。要使用在其他 PC 上執行的伺服器時，選擇「本機伺服器／其他 PC」，只填入那台 PC 的 IP 位址並按［確認連線］（連接埠與 URL 會自動決定，連線成功就會直接設定好。同一個模型同時存在於 llama-server（8096）與 Ollama（11434）時，只要目前 URL 的伺服器擁有該模型，就不會變更 URL。沒有 URL，或目前 URL 的伺服器沒有該模型時，會設為 llama-server 的 URL。要換到另一個伺服器時，請改寫［進階設定］中的「伺服器的 URL」）。Web 搜尋位於發話 AI 的欄位中。發話 AI 可以使用後，所有功能都能使用（[預設的 AI 模型](#預設的-ai-模型)）。視窗中每一項都會顯示「可用」「尚未設定」或「失敗」。尚未設定的用 [新增] 只設定該項，可用的用 [變更] 更換模型或大小（其他項目不必重新選擇）。失敗的用 [查看原因] 在視窗中顯示失敗的原因（如記憶體或磁碟空間不足）和應做的事，用 [重試] 重新設定。已有設定時，最上方的按鈕變為 [自動設定其餘部分]，只設定尚未設定和失敗的部分。已設定但最後一次設定失敗的部分不會被變更，請按該項的 [重試]。
   儲存 API 金鑰後，已開啟的 Akane Chat 畫面也會立即可以使用。
   AI 模型的下拉選單中，只會出現在「API 金鑰／本機 LLM 設定」中已設定的模型（沒有伺服器 URL 的本機 LLM 會附上「（未設定 URL）」出現。URL 在該模型的［進階設定］中填入。不會出現在［比較 AI 模型］中）。排列方式為依廠商分組，由新的、高階的排在前面（在［進階設定］中建立的自訂 AI 模型排在原本的 AI 模型正後方）。

   無法啟動 Heaven's Door 時，會改為自動開啟選單（☰），並顯示「請先輸入 API 金鑰，或設定本機 LLM（…」。這段期間能使用的，只有 API 金鑰／本機 LLM 設定、「從 SillyTavern／RisuAI 複製」、「設定」（齒輪）與電源按鈕。設定方式與上面相同。
4. 平常的操作都從選單（☰）進行。選單中由上而下有（在完成初次設定前的）「API 金鑰／本機 LLM 設定」、「使用者／人設」（選擇 USER，以及「編輯」「＋新增」）、「角色（AI）」（選擇角色，以及「編輯」「＋新增」）、「群組聊天」、「工具」（［比較 AI 模型］等）、「從 SillyTavern／RisuAI 複製」，最下方有齒輪（「設定」）與電源按鈕。複製的欄位在複製成功一次後，或登錄的角色（包括禮賓助理等）達到 5 個以上後，會移到「設定」中。選單可以點擊外側或按 Esc 鍵關閉。在選單的 USER 或角色的下拉選單中選擇時不會關閉。
   按下齒輪後，「設定」頁面（Heaven's Door）會疊在聊天畫面上方開啟（在另一個分頁開啟的只有 AI Model Activity）。其中有 API 金鑰、預設的 AI 模型、UI 設定（［介面語言］與「淺色模式｜深色模式｜跟隨系統」）、使用者／人設、角色、群組聊天、備份、最近的錯誤等。用右上的［聊天］關閉，回到聊天。
   時區在聊天畫面的🌐中（[10. 語言與時區](#10-語言與時區)）。新增角色（在背景建立時）、AI Model Activity、從其他系統複製，會在需要時啟動。被封鎖帳號（BAN）的角色，請在「設定」的「角色」中，用［Heaven's Door］開啟的角色列表的「喚醒」恢復（[7. 角色的帳號 BAN](#7-角色的帳號-ban)）。
5. 用選單（☰）中「角色（AI）」的［＋新增］（或「設定」→「角色」的［＋新增］）開啟「新增角色」，建立第一個角色（[5. 新增角色](#5-新增角色)）。儲存的 API 金鑰會自動放入新角色中。
6. 角色的聊天會出現在對話列表中。請開啟並向角色搭話。

第一個填入的 API 金鑰的供應商（或第一個填入的本機 LLM）會成為預設的 AI 模型（[預設的 AI 模型](#預設的-ai-模型)）。此時，引導使用方式的角色「禮賓助理」，以及同樣引導使用方式的角色「管家」，也會以畫面的語言新增（[禮賓助理](#禮賓助理)、[管家](#管家)）。

### 設定 API 金鑰

「API 金鑰／本機 LLM 設定」在儲存任何 1 個 API 金鑰、或為本機 LLM 填入 URL 之前，位於選單（☰）的最上方（以及初始設定頁面）；之後（從下次開啟選單或「設定」起）會移到「設定」（選單（☰）下方的齒輪圖示）最上方的「API 金鑰」欄位。選擇 AI 服務後，右邊的按鈕會顯示狀態
（「已設定」「僅部分已設定」「未設定」）。按下按鈕輸入 API 金鑰並「儲存」後，
API 金鑰會**儲存給今後要建立的角色使用**，並且也會儲存到**所有已登錄的角色（無論運作中或已停止）**的 `.env` 中。
運作中的角色會寫入自己的 `.env` 並立即使用；已停止的角色則由 Akane Chat 只改寫其 `.env` 中 API 金鑰的那一行（從下次啟動起使用）。

- 可選擇的 AI 服務有 Anthropic Claude、DeepSeek、Google Gemini、Meta Model API、Mistral AI、Moonshot AI Kimi、OpenAI ChatGPT、Sakana.AI（按量計費與月費兩種）和 SpaceXAI（另外還有相容 OpenAI 的路由器，以及用於網頁搜尋的 Brave Search）。對話會傳送到所使用 AI 模型之服務的伺服器。由哪個國家或地區的伺服器處理，由各 AI 服務決定，本產品不做選擇（Mistral AI 是法國公司，DeepSeek 與 Moonshot AI 是中國公司）。
- 儲存前，會連線到該 AI 服務確認金鑰。首先用不收費的查詢（模型列表等）確認。只有在這樣無法判斷時（沒有列表的服務等），才會用該金鑰產生一則小訊息（幾個 Token）來確認（此時可能會產生極少的費用）。無法確認的金鑰不會儲存。是否產生成功，取決於服務的回應中是否有產生結果（即使 HTTP 狀態碼為成功，若是像管理畫面的頁面或表示錯誤的回應這類沒有產生結果的回應，也不會儲存金鑰。視窗中會顯示「回應中沒有產生的訊息」。Akane Chat 說明的理由會以畫面的語言顯示。服務傳回的文字則原樣顯示）。OpenAI 相容路由器的 API 金鑰，會用在視窗中選擇並儲存的路由器模型來確認（即使沒有對話模型也能確認）：有對話模型時用產生小訊息確認；沒有時讓 Embedding 模型為短句產生嵌入；連 Embedding 模型也沒有、只有圖片模型時，則讓它畫 1 張圖來確認（會產生那 1 張圖的費用）。在路由器視窗按［儲存］時，若以名稱填入的模型用當時填入的 API 金鑰回應了，這就算是金鑰的確認，接著儲存金鑰時不會再讓它產生一次（把以名稱填入的圖片模型與金鑰一起儲存時，只畫 1 張圖）。一個模型都沒選時無法確認，因此不會儲存 API 金鑰。服務不接受的金鑰，以及無法連線到服務、無法確認時，都不會儲存到任何地方，並在視窗中顯示理由（服務名稱、HTTP 狀態碼、服務的回應）。輸入的金鑰會留在視窗中，可以修正後重新儲存。刪除金鑰時不會確認。
- 即使還沒有角色也能儲存。API 金鑰會儲存在 `independent-character-source\.env`，並放入用「新增角色」建立的角色的 `.env` 中。
- 沒有角色時，按鈕顯示這份儲存的狀態。有角色時，顯示所有角色（已停止的角色則為其 `.env`）的狀態。
- 「僅部分已設定」時，按鈕下方會顯示沒有 API 金鑰的角色名稱。
- API 金鑰不會再次顯示在畫面上。
- 儲存、刪除的結果中，會顯示每個角色是否已套用。因沒有 `.env` 等原因而無法套用的角色，會顯示名稱與理由。
- 新角色只使用已儲存的 API 金鑰。在選單中刪除的 API 金鑰，即使還留在已停止的角色中，也不會沿用。
- 各角色使用自己 `.env` 中的 API 金鑰。無論由誰啟動角色（Launcher、Akane Chat、Heaven's Door 的「喚醒」等），角色自己的 `.env` 都優先於從啟動端繼承的值。因此，在 Heaven's Door 中「化為書本」→「喚醒」的角色，API 金鑰也維持不變。
- 用「刪除 API 金鑰」，會從今後要建立的角色用的儲存，以及所有角色（無論運作中或已停止）中刪除該 API 金鑰。
- **每個角色的 API 金鑰**：在角色的 `.env` 中，以開頭加上角色 ID 的名稱寫入 API 金鑰，就能只讓該角色使用另一個 API 金鑰。角色會依下列順序尋找 AI 模型的 API 金鑰，並使用第一個已設定的金鑰。
  1. 角色ID_預設的 API 金鑰名稱
  2. 預設的 API 金鑰名稱（依 API 金鑰種類決定的名稱。例：`OPENAI_API_KEY`）

  角色 ID 要改成大寫，`-` 改為 `_`（例：角色 ID 為 `chara1` 時是 `CHARA1_OPENAI_API_KEY`）。Sakana 按量計費（Namazu）的模型，不會使用訂閱制（Fugu）的 API 金鑰。這個順序也會顯示在角色編輯畫面的 AI 模型下方。
- 空值與 `PASTE_KEY_HERE` 不會被當作 API 金鑰。

### OpenAI 相容路由器

在「API 金鑰／本機 LLM 設定」的下拉選單中選擇「OpenAI 相容路由器」，用右邊的按鈕開啟視窗（OpenRouter、OrcaRouter、Vercel AI Gateway、LiteLLM、Together AI 等）。

- 多個路由器：URL 欄位是下拉選單，會列出已儲存的路由器。按右邊的［+新增］，會開啟填入 URL 的小視窗（彈出視窗）。填入 URL 並按［OK］後，下拉選單中會出現「（URL）（未儲存）」。填入 API 金鑰，用［更新列表］選擇模型並按［儲存］，路由器就會增加 1 個（一個模型都不選就無法儲存。與其他路由器相同的 URL 也無法儲存。URL 會以標準形式儲存，只有協定與主機名稱的大小寫、或預設連接埠（https 的 443 等）的寫法不同的 URL，也視為相同的 URL。路徑的大小寫則會區分）。［編輯］會開啟重新填入所選路由器 URL 的彈出視窗（按［OK］後，用［儲存］儲存）。按彈出視窗的［取消］不會有任何變更。［刪除］會在確認後刪除所選的路由器：該路由器的模型、API 金鑰（也會從所有角色中刪除）與圖示圖片都會刪除。該路由器的模型正在被使用時（預設的 AI 模型、角色的 AI 模型、Aux、備援、圖片生成專門角色等）無法刪除。API 金鑰、模型列表與勾選、［圖示圖片］，都屬於在下拉選單中選擇的路由器。API 金鑰依路由器分開，不會把某個路由器的金鑰送到其他路由器。第 2 個以後的路由器的模型會顯示為「（名稱） (router 2)」，因此即使在 2 個路由器中選了同一個模型也能分辨。模型的圖示是該路由器的圖示圖片。

- 填入路由器的 URL（例：`https://openrouter.ai/api/v1`。在［+新增］或［編輯］的彈出視窗中填入）與 API 金鑰後按［更新列表］，就會收到路由器的模型列表。API 金鑰欄位為空時，會用已儲存的 API 金鑰取得列表（只有在與已儲存 URL 的路由器是相同目的地（協定、主機、連接埠相同）時，才會送出已儲存的 API 金鑰。把 URL 換成其他目的地時，只會送出 API 金鑰欄位中填入的金鑰。保持空白則不帶金鑰查詢，因此失敗時，理由的結尾會顯示「沒有送出已儲存的 API 金鑰（那是其他位址的 API 金鑰）。請輸入這個路由器的 API 金鑰。」）。［儲存］以及以名稱填入的模型的確認也一樣。把路由器換成其他目的地並儲存成功時，無論是否填入 API 金鑰，都會在儲存的同時刪除先前路由器的 API 金鑰（為了不把先前路由器的金鑰送到新的目的地。結果中會顯示「由於路由器的位址已變更，已刪除先前路由器的 API 金鑰。」）。新路由器的 API 金鑰會在之後確認並儲存。不被接受時，路由器會處於沒有 API 金鑰的狀態，因此請填入正確的金鑰再按一次［儲存］。先前路由器的模型正在使用中而無法取消時（預設的 AI 模型、Aux、備援、角色的 AI 模型），無法進行換成其他目的地的儲存（「由於正在使用下列模型，無法變更路由器的位址：…」）。請在保持勾選該模型的狀態下儲存，或先把使用中的一方換成其他模型。先前的路由器沒有 API 金鑰時也一樣）。也要使用其他路由器（其他公司）時，用［+新增］增加路由器（上面的「多個路由器」）。要更換目前路由器的 URL 時，用［編輯］重新填入 URL，填入該路由器的 API 金鑰後再按［更新列表］（取得列表時，會用該 API 金鑰驗證）。
- 不傳回模型列表的路由器：用［更新列表］無法取得列表時，視窗中會出現模型名稱的輸入欄。請輸入要使用的模型名稱（在該路由器上的模型名稱）。用［＋新增模型欄位］可以增加欄位。按［儲存］後，會用該 URL 與模型名稱產生一則小訊息（幾個 Token。可能會產生極少的費用）來確認，只儲存產生成功的模型（只限回應中有產生結果的模型。即使狀態碼為成功，傳回頁面或錯誤的 URL 也不會儲存）。產生失敗的模型不會儲存，視窗中會顯示名稱與理由（名稱會留在欄位中，可以修正後重新儲存）。已儲存的模型，下次開啟視窗時會以已勾選的狀態出現在列表中。只更換 API 金鑰、或只取消勾選模型時，可以不填模型名稱直接［儲存］（無法進行一個路由器模型都不留的儲存：會顯示「路由器將一個模型都不剩。…要刪除路由器時，請按［刪除］。沒有儲存任何東西。」。要刪除路由器時請按［刪除］）。要增加模型時，按［更新列表］就會出現輸入欄。要切換到不傳回列表的路由器時，取消勾選先前路由器的所有模型，以名稱填入新路由器的模型並按［儲存］（若先前的模型仍保持勾選、而以名稱填入的只有圖片模型，則需要列表來確認 URL，因此無法儲存。若以名稱填入的對話模型或 Embedding 模型有回應，即使保留勾選也能儲存。以名稱填入的模型一個都沒回應、且先前的模型一個都不剩時，不會儲存任何東西。會顯示理由，請修正名稱後再按一次［儲存］）。
- 路由器的 Embedding 模型：列表中也會出現路由器的 Embedding 模型，並標示為「Embedding」。勾選並［儲存］後，會在各 AI 模型的進階設定的「Embedding 模型」列表中以「（名稱） (router)」出現，請在那裡勾選使用（在已登錄路由器的 API 金鑰時可以使用）。在不傳回列表的路由器上，請在名稱欄左邊選擇種類（對話、Embedding、圖片）並輸入名稱。Embedding 模型會讓它為短句產生 Embedding 來確認，只儲存成功的模型。
- 路由器的圖片模型：列表中也會出現路由器的圖片模型，並標示為「圖片」。勾選並［儲存］後，會在選擇圖片模型的地方（AI 模型進階設定的圖片模型、圖片生成專門角色）以「（名稱） (router)」出現（在已登錄路由器的 API 金鑰時）。在不傳回列表的路由器上，請在名稱欄左邊的種類選擇「圖片」並輸入名稱。圖片模型會讓它產生 1 張圖來確認（會產生那 1 張圖的費用），只儲存回應中有圖的模型。路由器的圖片模型，會以與 OpenAI 圖片 API 相同的形式（`/images/generations`）呼叫。不以該形式傳回圖片的模型，以名稱填入時會附上理由被拒絕。從列表中選擇的模型，可以用 AI 模型進階設定的［試畫］確認。使用路由器 AI 模型的角色，若該 AI 模型沒有選擇圖片模型，就會用路由器的圖片模型（第 1 個）來畫。
- 勾選要使用的模型並按［儲存］後，會先儲存模型（列表會用當時填入的 API 金鑰重新取得），完成後再儲存 API 金鑰。
  - 顯示「無法儲存模型。API 金鑰、AI 模型與下拉選單都維持原樣。理由：…」時，沒有任何變更。
  - 顯示「模型已儲存，但無法儲存 API 金鑰。API 金鑰維持原樣。理由：…」時，模型已儲存，API 金鑰維持先前的狀態。請排除理由後，再按一次［儲存］。
  - 顯示「模型已儲存，但無法儲存 API 金鑰。由於路由器的位址已變更，先前路由器的 API 金鑰已刪除。理由：…」時（把路由器換成其他目的地的儲存），模型已儲存，路由器處於沒有 API 金鑰的狀態。請填入新路由器的 API 金鑰，再按一次［儲存］。
  - 開啟視窗時無法讀取目前的設定時，會顯示「無法讀取目前的設定，因此無法從這個視窗儲存。請重新開啟視窗。理由：…」，且無法按下［儲存］（可以檢視列表）。
- 不會出現在列表中的模型：從路由器列表的類別或輸出形式，可判斷既不是對話、也不是 Embedding 或圖片模型的模型（語音、影片等）不會出現。
- 儲存的結果中，會顯示沒有加入的模型（與其他 AI 模型同名者）以及無法傳遞的角色。與這次儲存中取消的模型同名的模型，會作為替換而加入。
- 對於先前儲存時無法傳遞模型的角色，以相同內容再按一次［儲存］就會重新傳遞。
- 路由器列表中不接受圖片的模型，按［儲存］後會改為不傳送圖片的設定。

### 設定頁面

用選單（☰）的齒輪開啟的「設定」頁面，沒有簡易與詳細的切換（一律顯示所有項目）。它會疊在聊天畫面上方開啟，用右上的［聊天］關閉。「設定」標題的左側有與聊天相同的選單（☰）按鈕，最下方與［聊天］同一列的左端，有與選單相同的更新與電源圖示。更新圖示會開啟「更新 Yaori」，電源圖示會開啟「結束」（與選單中的相同圖示一樣）。

- 「角色」的［＋新增］會開啟「新增角色」，［編輯］會開啟該角色的編輯（[6. 編輯角色](#6-編輯角色)），兩者都疊在聊天畫面上方開啟。
- 「角色」的［Heaven's Door］會開啟 Heaven's Door 的角色列表。被封鎖帳號（BAN）的角色的「喚醒」、記憶的檢視與編輯、建立分身、性別與種別以及出生日期的變更，都在這裡進行。
- 即使角色已停止也能編輯，此時儲存的設定會從角色下次啟動起使用。角色運作中時，則會當場套用。

### 預設的 AI 模型

「設定」中「API 金鑰」的下一項是「預設的 AI 模型」。用來指定新角色，以及 AI 模型無法使用的角色所用的 AI 模型。可以選擇的，是已填入 API 金鑰且未停用的供應商的 AI 模型，以及本機 LLM（本機 LLM 在填入 URL 之前就能選擇，會顯示「（未設定 URL）」。規則與角色的 AI 模型選擇相同。「自動」是持有 API 金鑰的第一個供應商的預設模型）。

- **新角色的初始值**：「新增角色」的 AI 模型會從這個模型開始（若當時無法使用該模型，則使用第一個供應商的預設模型）。
- **無法使用時的替代**：角色自己的 AI 模型無法使用時（沒有該供應商的 API 金鑰、因過期而刪除、停用了該供應商等），角色會改用這個模型。角色卡中的 AI 模型不會改變。選擇的模型會儲存在 IC-Source（新角色的範本）的 `config\settings.json` 的 `defaultModel`，也會交給角色（角色的設定由角色自己儲存）：運作中的角色會當場儲存到自己的 `config\settings.json` 並開始使用。已停止的角色會在下次啟動時自己讀入（在那之前會放置 `character-pending-default-model.json`）。
- **「套用到所有角色」**：用選擇欄右邊的按鈕，把所有角色的 AI 模型設為這個模型（會顯示確認）。運作中的角色會立即變更自己的設定，已停止的角色會在下次啟動時自己變更（在那之前會放置 `character-pending-model.json`）。結果會依角色顯示（「已變更」「下次啟動時變更」「無法變更」）。
- **[進階設定]**：用「套用到所有角色」左邊的按鈕，可以在畫面上變更預設 AI 模型的細部設定（思考處理、思考強度、temperature、回答的詳細程度、輸出上限、等待回應的上限、輸入上限、備援的順序、Aux 模型）以及 Embedding 模型。排列與角色「編輯」中的［進階設定］相同。不必手動改寫 `models.json`。
  - 能選擇的，只有該 AI 模型可以使用、且實際會送出的值。只有在通過與角色啟動時相同的檢查時才會儲存，因此不會因為儲存的值而導致角色無法啟動（未通過時會顯示理由，且不會有任何變更）。
  - 勾選「顯示說明」後，會顯示各項目的說明。
  - 儲存位置是新角色的範本。要也用於現有的角色，請按「套用到所有角色」（這個設定會與 AI 模型一起分發，從各角色下次啟動起使用）。
  - 用 Aux 模型右邊的[進階設定]，也能變更該 Aux 模型的設定（會用「套用到所有角色」一起分發）。Aux 模型也可以選擇無法作為角色 AI 模型選擇的（隱藏的）模型。備援的順序，用各列左邊的 ↑ ↓ 變更。
  - 最下方的 Embedding 模型與角色「編輯」中的欄位相同，用來決定新角色範本的 Embedding 模型（選擇方式與下方「備援，以及 AI 服務的拒絕」中 Embedding 模型的說明相同）。會當場儲存，並用「套用到所有角色」分發給現有的角色（從各角色下次啟動起）。［確認連線］是透過運作中的角色來測試，因此一個角色都沒有啟動時無法確認。
  - **AI 模型是 1 組**：AI 模型是發話、Aux、Embedding、圖片的組合。圖片模型也是［進階設定］中的項目，未選擇時使用同一供應商的圖片模型（沒有為每個角色選擇圖片模型的欄位）。
  - **名稱與自訂的 AI 模型**：最上方的「名稱」，是顯示在下拉選單中的 AI 模型名稱。不改名稱就［儲存］，會變更該 AI 模型的設定；改了名稱再［儲存］，原本的 AI 模型維持不變，並建立該名稱的**自訂 AI 模型**。自訂 AI 模型會分發給新角色以及現有的角色（已停止的角色從下次啟動起），可以在 AI 模型的下拉選單中選擇。無法分發的角色（缺少該 AI 模型所需的東西等），會顯示名稱與理由。自訂 AI 模型的［進階設定］中有［刪除］，在沒有任何角色使用時可以刪除（預設的 AI 模型，以及作為其他 AI 模型的 Aux、備援的模型無法刪除）。只有角色的人設在使用的 AI 模型，即使正在使用也可以刪除。該角色會保留它並繼續運作，但從該角色的角色卡重新建立時，該人設的 AI 模型指定會被移除。角色的「編輯」、Heaven's Door、新增角色的［進階設定］也一樣。
  - **圖片模型的備援**：圖片模型無法畫圖時，會依序嘗試下一個圖片模型（與發話模型的備援相同）。預設的順序為：圖片模型 → 本機的圖片伺服器 → OpenAI 最新 → Google（Gemini）最新 → xAI 最新 → Meta 最新。在［進階設定］的「圖片模型的備援」中，可以與發話模型一樣用 ↑ ↓、［刪除］、［新增］變更順序，用［恢復預設的順序］還原。沒有 API 金鑰的圖片模型會顯示「（沒有 API 金鑰，目前會略過）」，在填入金鑰前都會略過。例如即使只有 Claude 的金鑰，只要登錄本機的圖片伺服器就能畫圖。
  - **由角色選擇繪圖模型**：圖片模型與備援中有 2 個以上的繪圖模型時，角色會針對每張圖，自己選擇要用哪個模型來畫。選擇時參考的是各模型的註解。註解寫在圖片模型的［進階設定］（用圖片模型下拉選單右邊的按鈕開啟的小視窗。備援的繪圖模型則是列表中各列的［進階設定］）的「註解」欄位中，例如「畫動漫風格的圖時使用」「拍照時使用」（1 行、200 字以內。同一個繪圖模型，在任何 AI 模型中都是相同的註解。用［套用到所有角色］會送達所有角色）。沒有註解的模型，會看模型的名稱來選擇。用選擇的模型無法畫圖時，會依備援的順序嘗試其餘的模型。繪圖模型只有 1 個時，不會進行選擇。
  - **交給圖片模型的提示詞**：點擊角色畫的圖，放大的圖下方（直向畫面）或旁邊（橫向畫面）會顯示實際交給圖片模型的提示詞。可以選取複製，也有［複製］。在手機等小螢幕上提示詞擋住圖時，按［複製］旁邊的［關閉］只關閉提示詞，就能把圖看大（重新打開圖時會再顯示）。圖用右上角的［✖］關閉。「其他指定」中會顯示模型、大小等，以及本機圖片伺服器使用的 steps、negative、seed（圖片模型改寫了提示詞時也會顯示改寫後的提示詞）。儲存的 PNG 中也帶有提示詞。與角色的聊天中貼出的圖，點擊後也會顯示交給圖片模型的提示詞。Gemini 4 Carbon（Google 最強的模型；思考較多，每次回覆的費用容易偏高）在 AI 模型之中。
  - **畫一張圖附加到聊天（🎨）**：要不經過角色讓圖片模型畫圖，請在與角色聊天的輸入欄中按 📎 旁邊的 🎨（「畫圖並附加」）。在視窗中選擇圖片模型，寫好提示詞後按［畫圖］（Ctrl+Enter），圖片模型畫好的圖會顯示在視窗中（可以只變更這一張的大小，本機圖片伺服器還可以變更 steps、CFG scale、seed 與 negative prompt；留空則依圖片模型的設定；「顯示說明」會說明每個欄位）。不滿意就再按［畫圖］。滿意的話，用［附加］把它作為輸入欄的附件。之後用［發言］送出，它就會貼到聊天中（和其他附件一樣，角色也會收到）。這個視窗不接受參考圖片（要用參考圖片畫圖，請使用下方的「圖片生成專門角色」）。圖片生成專門角色的聊天中不會顯示 🎨。用 🎨 畫圖的呼叫，會在 AI Model Activity 中顯示為「Akane Chat」的圖片生成。
  - 本機圖片伺服器透過更新成為新版本的方式，以及需要自己重新啟動的情況，整理在 [8. 更新](#8-更新) 中。
  - **展開與收合**：「名稱」下方分為 ▶參數、▶備援、▶Aux 模型、▶Embedding 模型、▶圖片模型，按標題即可展開或收合（一開始為收合狀態）。
  - AI 模型欄位下方的備援順序與 API 金鑰的尋找方式，只有在［顯示說明］有勾選時才會出現。
  - Embedding 模型那一列也只有在［顯示說明］有勾選時才會出現（Heaven's Door 的編輯與新增角色、Akane Chat 的新增角色）。
- **設定頁面**：預設 AI 模型的下拉選單會顯示可以選擇的模型。「角色」的［Heaven's Door］會在設定頁面上開啟 Heaven's Door 的角色列表。從其他系統複製 API 金鑰與角色的按鈕，是「從 SillyTavern／RisuAI 複製」中的［選擇 API 金鑰與角色來複製］（一開始在選單（☰）中，複製成功一次或角色達到 5 個以上後，會移到「設定」中）。
- **圖片模型的大小與參考圖片的強度**：在 AI 模型［進階設定］的「圖片模型」中選擇圖片模型，再按右側的［進階設定］，雲端的圖片模型可以變更大小（GPT Image 為 1024×1024、1536×1024、1024×1536 之一），本機圖片伺服器可以變更大小與「參考圖片的強度」。大小在任何畫面都是寬與高兩個欄位。只輸入一邊時，空白的一邊會取欄位中淡色顯示的值。強度在給圖片生成專門角色參考圖片時，或角色用參考圖片讓圖片模型畫圖時，對像 Z-Image Turbo 這樣把第 1 張當作底稿重畫的模型有效（越小越接近參考圖片；留空為 0.7）。FLUX.2、FLUX.3 klein 與雲端圖片模型沒有強度的指定。設定頁面預設 AI 模型［進階設定］對話框中的［儲存］，會對 🎨「畫圖並附加」、圖片生成專門角色（沒有自己強度的）以及今後建立的角色生效。對現有的角色，請用［套用到所有角色］分發。
- **動漫系的圖片模型**：在［API 金鑰／本機 LLM 設定］的「新增本機 AI 模型」視窗的圖片生成（這台 PC）中，模型可以選擇 WAI-illustrious-SDXL、JANKU Trained + NoobAI + RouWei、Nova Anime XL（Illustrious）、Anima Turbo 2B、Anima Aesthetic 2B、Anima-Expanded 3.8B、JANIMA v1.0、IllustMixLuminous v1。只要閱讀並同意授權條款，按［安裝］即可。
  - 前 3 個與 Anima-Expanded 3.8B 會從 CivitAI 下載當時最新的版本（下載了哪個版本會顯示在安裝的畫面中）。CivitAI 的模型中，有些沒有 CivitAI 的 API 金鑰就無法下載。請在 CivitAI 的設定 → API Keys 建立金鑰，填入視窗的「CivitAI 的 API 金鑰」並［儲存］（只放在這台 PC 上，不會顯示在畫面上）。即使如此仍無法下載時，請用瀏覽器從 CivitAI 下載檔案，再在「在瀏覽器中下載的模型檔案」中選擇。
  - 這些模型用 Danbooru 風格的標籤來描述時，比較容易畫出預期的結果，因此角色會用標籤寫圖的說明（Anima 則混合標籤與句子）。要選為角色的圖片模型，請在視窗的［確認連線］之後，於 AI 模型［進階設定］的「圖片模型」中選擇。
  - JANKU、Anima 是非商用的授權（用 Anima 畫的圖可以用於商業用途）。
- **符合語言的本機 LLM 候選**：在［API 金鑰／本機 LLM 設定］的「新增本機 AI 模型」視窗（設定頁面的［+新增］也一樣）中，於發話 AI 選擇「這台 PC」後，會出現「要安裝的模型」。候選有出現在列表中的、可作為這台 PC 的候選選擇的、能透過安裝來安裝的之分。**出現在列表中的**，一開始只有推薦的候選。推薦的是多語言的候選，以及介面語言與聊天語言的候選中，能從這裡安裝、並能以這台 PC 的 GPU（沒有 GPU 時為 CPU）記憶體執行的候選（中國企業原樣公開的模型不會被推薦，並排在其他候選的最後）。打開右邊的「全部」後，其他候選也會全部出現在列表中（記憶體不足的，以及無法從這裡安裝的，也都各自附上理由）。**可作為這台 PC 的候選選擇的**，只有能從這裡安裝的候選（記憶體不足的候選也會在顯示所需記憶體量的同時可以選擇）。無法從這裡安裝的候選，即使出現在列表中也是無效的，不能選擇。**能透過安裝來安裝的**，是選擇的候選。要安裝的候選在欄位的下拉選單中選擇，還要再安裝時用［＋］增加欄位（數量沒有上限。所有欄位都已選擇、且還有尚未選擇的可安裝候選時，才能使用［＋］）。選擇的候選會用［安裝］安裝，各自成為 1 個 AI 模型（「名稱 (local)」）。其中隨附的模型（Qwen3.5 35B-A3B、27B、9B，Gemma 4 12B）在 llama.cpp 的 llama-server 上執行，其他候選在 Ollama 上執行。本指南中提到的 Qwen3.5 與 Gemma 4 只是例子，能安裝的候選與無法安裝的候選的所有名稱都在「[附帶的 AI 模型與本機 LLM 候選](#附帶的-ai-模型與本機-llm-候選)」中。［詳細］中有授權條款（也有非商用的）。
- **［介面語言］的 Auto**：［介面語言］最上方的「Auto」，會以瀏覽器的顯示語言顯示（若不是 Yaori 的 20 種語言之一則為英文）。全新安裝時為 Auto。更新不會改變［介面語言］的設定，想改為 Auto 時請在［介面語言］中選擇。
- **頁面的語言**：Heaven's Door 的「設定」頁面，也會以介面語言的頁面開啟。介面語言為「Auto」時，Heaven's Door 與 D4C 的畫面也會使用開啟它的瀏覽器的語言。
- **設定頁面的捲動**：設定頁面可以縱向捲動。在較矮的視窗中，選單（☰）也會捲動。
- **依序使用圖片伺服器的 GPU**：圖片伺服器有 2 個以上的 GPU 時，一張一張畫的圖，會交給空閒的 GPU 中已載入該圖模型的 GPU（以及還沒有載入任何東西的 GPU）裡最久以前用過的那個（這樣的 GPU 有 2 個時則輪流）。不會只為了輪流，就替已載入其他模型的 GPU 換模型再交給它。因此，各 GPU 的使用程度與發熱，可能會因畫圖的模型與 GPU 的狀態而不平均。只有在第 2 個 GPU 第一次畫圖時，需要載入模型的時間（更新後圖片伺服器的重新啟動請見 [8. 更新](#8-更新)）。只會使用圖片伺服器設定中的 GPU。只使用了 1 個時，請用瀏覽器開啟 http://127.0.0.1:8070/health ，看看 `devices` 中有幾個 GPU。若只有 1 個，請在［進階設定］的「安裝到這台 PC」的圖片伺服器中勾選「使用所有 GPU」，再執行一次安裝（已安裝的模型會保留）。
- **在有負載平衡器的 PC 上，圖片模型也透過負載平衡器使用**：在有 2 個以上的 GPU、並以負載平衡器執行發話模型的 PC 上，圖片的請求也由負載平衡器接收。圖片會分配到沒有在回應發話請求的 GPU，發話請求會分配到沒有在畫圖的 GPU（不會為了把圖片移到載有其他模型的 GPU 而替換模型）。該 PC 的圖片模型 URL 會是 `http://<該 PC>:11434/yaori-images/v1`（沒有負載平衡器的 PC 是 `http://<該 PC>:8070/v1`）。在沒有把圖片伺服器開放給 LAN 的 PC 上，其他 PC 即使透過負載平衡器也無法使用（請在該 PC 上勾選「從 LAN 內的其他 PC 使用。」，再重新安裝圖片模型）。其他 PC 上也有圖片伺服器時，把它們列在負載平衡器的設定檔 `servers\local\llm-balancer\config.json` 的 `images` 中，就會分配到空閒的圖片伺服器。
- **圖片生成專門角色**：在 Heaven's Door 設定頁面的「圖片生成專門角色」中按［＋新增］，填寫名稱、選擇圖片模型並儲存後，該角色就會出現在 Akane Chat 的對話列表中。送出的文字會原樣成為給圖片模型的提示詞，附加的 PNG 會成為參考圖片。畫圖期間會顯示「正在畫圖…」，畫好後圖會送達。即使關閉頁面也會繼續畫，圖會留在聊天中。因 Akane Chat 中途停止而中斷的圖，請再送一次。
  - 在［＋新增］開啟的視窗（「新增圖片生成專門角色」）中，輸入名稱、圖片模型、圖片的寬與高（px。空白的一邊取圖片模型大小的值，兩邊都空白則為圖片模型的大小。OpenAI 的圖片模型為 1024×1024、1536×1024、1024×1536 之一）。也可以輸入等待一張圖的時間（逾時，秒），本機圖片伺服器的模型還可以輸入參考圖片的強度（留空則依圖片模型的設定）。欄位的形式與角色以及使用者／人設相同，用名稱下拉選單右側的［編輯］，隨時可以修改名稱、圖片模型與大小（聊天與參考圖片維持不變）。所選角色的圖片模型與大小會顯示在下拉選單下方。
  - 參考圖片在每個聊天中會一直保留，直到用［×］移除（最多 3 張）。附加的 PNG 與用圖下方的［設為參考圖片］加入的圖會排在輸入欄上方，之後的提示詞也會一起送出。要以畫好的圖為基礎重畫時，按那張圖的［設為參考圖片］，再送出提示詞。在本機圖片伺服器上，FLUX.2、FLUX.3 klein 會參照參考圖片來畫，Z-Image Turbo 會把第 1 張當作底稿重畫（img2img；重畫的程度為「參考圖片的強度」）。角色的圖示依圖片模型的種類（這台 PC、雲端）決定，聊天標題中會顯示圖片模型的名稱。
- **超過 5 分鐘的圖**：用本機的圖片伺服器畫圖需要超過 5 分鐘的圖（大尺寸、慢的 GPU）也能畫。等待的長度取決於圖片伺服器的 `timeoutSeconds`（預設 1800 秒）與圖片模型的逾時（本機為 7200 秒）。無法畫圖時會顯示理由（無法連線到圖片伺服器、5 分鐘內沒有回應、中途中斷）。
- **圖形等化器的 Tokens today**：不傳回 Token 數的 Embedding 與圖片生成（本機的伺服器、Gemini 等），也會依今天的呼叫次數亮起。把滑鼠移到上面會顯示「N calls (no tokens reported)」。
- **圖形等化器與圖片生成專門角色**：本機的圖片模型花好幾分鐘畫圖的期間，圖形等化器的長條也會持續顯示到畫完為止。標題中「Calls / Day」右邊的「(no tokens reported)」不顯示（把滑鼠移到上面會顯示說明）。

#### 附帶的 AI 模型與本機 LLM 候選

這些是附帶的 `models.json` 中的 AI 模型、圖片模型與 Embedding 模型，以及本機 LLM 候選的名稱（與畫面上顯示的名稱相同）。AI 模型與圖片模型要在輸入該 AI 服務的 API 金鑰後，才會出現在下拉選單中（本機 LLM 在輸入 URL 之前就會帶著「（未設定 URL）」出現）。標有「（Aux 用）」的不會出現在角色的 AI 模型下拉選單中，可以選作 Aux 模型與備援。Sakana.AI 同名的模型，用量計費（Namazu）與月費（Fugu）兩種都有。這裡沒有的模型，寫進 `models.json` 也可以使用（[MODELS-JSON.md](MODELS-JSON.md)）。

| AI 服務 | AI 模型 |
|---|---|
| Anthropic Claude | Claude Fable 5.2、Claude Fable 5.1、Claude Fable 5、Claude Opus 5.6、Claude Opus 5.5、Claude Opus 5、Claude Opus 4.8、Claude Opus 4.8 (aux, light)（Aux 用）、Claude Opus 4.7、Claude Opus 4.6、Claude Opus 4.5、Claude Sonnet 5.6、Claude Sonnet 5.5、Claude Sonnet 5、Claude Sonnet 4.6、Claude Haiku 5.5 |
| DeepSeek | DeepSeek V4 Pro、DeepSeek V4.1 Flash |
| Google Gemini | Gemini 4 Neon、Gemini 4 Carbon、Gemini Helium、Gemini 4 Hydrogen、Gemini 3.1 Pro、Gemini 3.8 Flash、Gemini 3.7 Flash（Aux 用）、Gemini 3.6 Flash、Gemini 3.5 Flash（Aux 用）、Gemini 3.5 Flash Lite、Gemini 3 Flash Preview（Aux 用） |
| Meta Model API | Muse Wonder、Muse Spark 1.3、Muse Spark 1.2、Muse Ember |
| Mistral AI | Mistral Large 4、Mistral Small 4 |
| Moonshot AI Kimi | Kimi K3.1 Pro、Kimi K3.2 Flash |
| OpenAI ChatGPT | ChatGPT 6.3 Astra、ChatGPT 6.2 Astra、ChatGPT 6.2 Sol、ChatGPT 6 Astra、ChatGPT 6.1 Sol、ChatGPT 6 Sol、ChatGPT 5.6 Sol、ChatGPT 6.1 Terra、ChatGPT 5.6 Terra、ChatGPT 6 Luna、ChatGPT 5.6 Luna、ChatGPT 5.5 |
| Sakana.AI | Sakana Fugu Ultra、Sakana Fugu Ultra v2.0、Sakana Fugu Ultra v1.1、Sakana Fugu Ultra v1.0、Sakana Fugu Max、Sakana Fugu Max v2.0、Sakana Fugu Max v1.0、Sakana Namazu、Sakana Fugu |
| SpaceXAI | XAI Grok 4.7、XAI Grok 4.3 |
| 本機 LLM | Gemma 4 12B (local)、Gemma 4 12B (local, aux)（Aux 用）、Qwen3.5 35B-A3B (local)、Qwen3.5 27B (local)、Qwen3.5 9B (local)、Qwen3.5 9B (local, aux)（Aux 用） |

圖片模型（在 AI 模型［進階設定］的「圖片模型」與圖片生成專門角色中選擇；本機圖片伺服器的模型用上方的「動漫系的圖片模型」等安裝）：

| AI 服務 | 圖片模型 |
|---|---|
| OpenAI | OpenAI GPT Image 2.6 Sunburst (quality)、OpenAI GPT Image 2.6 Sunburst (quality, moderation low)、OpenAI GPT Image 2.6 Flare (fast)、OpenAI GPT Image 2.6 Flare (fast, moderation low)、OpenAI GPT Image 2.5 Sunburst、OpenAI GPT Image 2.5 Sunburst (moderation low)、OpenAI GPT Image 2.5 Flare、OpenAI GPT Image 2.5 Flare (moderation low)、OpenAI GPT Image 2、OpenAI GPT Image 2 (moderation low)、OpenAI GPT Image 1.5、OpenAI GPT Image 1.5 (moderation low)、OpenAI GPT Image 1 mini (low cost)、OpenAI GPT Image 1 mini (low cost, moderation low)、OpenAI ChatGPT Image (latest) |
| Google | Google Nano Banana 3 (newest)、Google Nano Banana 2.1、Google Nano Banana 2 (Gemini 3.1 Flash Image)、Google Nano Banana 2 Lite (fastest, cheapest)、Google Nano Banana Pro (Gemini 3 Pro Image)、Google Nano Banana (Gemini 2.5 Flash Image, legacy) |
| xAI | xAI Grok Imagine Image 2.0 |
| Meta | Meta Muse Image 2 |

Embedding 模型（在 AI 模型［進階設定］的「▶ Embedding 模型」中取消勾選「使用預設」後，列表中會全部顯示；見下方「備援，以及 AI 服務的拒絕」中 Embedding 模型的說明）：

| 搜尋方式 | Embedding 模型 |
|---|---|
| 文字（意思的接近程度） | OpenAI text-embedding-3-small、OpenAI text-embedding-3-large、Qwen3-Embedding 0.6B、Qwen3-Embedding 4B、Qwen3-Embedding 8B |
| 文字與圖片（意思的接近程度） | Google gemini-embedding-2（1536、3072 維兩種）、Qwen3-VL-Embedding 2B、Qwen3-VL-Embedding 8B |
| 關鍵字（sparse；也有稠密向量） | BGE-M3 sparse |

本機 LLM 候選（在「新增本機 AI 模型」中於發話 AI 選擇「這台 PC」時的「要安裝的模型」；打開右邊的「全部」後會全部出現在列表中）。下表是可作為這台 PC 的候選選擇、並能用［安裝］安裝的候選。安裝的候選會成為「名稱 (local)」的 AI 模型。依候選適合的語言排列（適合多種語言的候選會出現在各自的列中）：

| 語言 | 本機 LLM 候選 |
|---|---|
| 多語言 | Qwen3.5 35B-A3B、Qwen3.5 27B、Qwen3.5 9B、Gemma 4 12B、Gemma 4 12B Uncensored (Q4_K_M)、Qwen3.8 27B Huihui Abliterated (Q4_K_M)、Qwen3.5 27B Huihui Abliterated (Q4_K_M)、Qwen3.5 9B Abliterated (Q4_K_M)、Qwen3 14B Abliterated (Q4_K_M)、Josiefied DeepSeek R1-0528 Qwen3 8B Abliterated (Q6_K)、Phi-4 14B Abliterated (Q4_K_M)、gpt-oss 20B Abliterated (Q4_K_M)、Aya Expanse 8B Abliterated (Q4_K_M)、DeepSeek R1 Distill Qwen 14B Abliterated v2 (Q4_K_M)、Qwen3 8B Abliterated by mlabonne (Q4_K_M)、Qwen3.8 9B Abliterated-25 (Q4_K_M)、Aya Expanse 32B Abliterated (Q4_K_M)、DeepSeek R1 Distill Qwen 32B Abliterated (Q4_K_M)、Gemma 4 31B it Heretic (Q4_K_M)、gpt-oss 120B (MXFP4)、gpt-oss 120B Heretic (MXFP4_MOE)、Qwen3.5 122B-A10B (Q4_K_M, MoE)、Mistral Large Instruct 2411 123B (Q4_K_M)、GLM 5.3 Flash abliterated (UD-Q2_K_XL, MoE)、DeepSeek V4 Flash (UD-Q4_K_XL, MoE)、Qwen3.5 397B-A17B (Q3_K_M, MoE)、GLM 5.3 Flash abliterated (UD-Q4_K_XL, MoE)、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Qwen3.5 397B-A17B (Q8_0, MoE)、GLM 5.3 Flash abliterated (Q8_0, MoE) |
| 孟加拉語 | Sarvam-M 24B、TigerLLM-9B-it、DeepSeek V4 Flash (UD-Q4_K_XL, MoE)、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 德語 | Teuken-7B-instruct-commercial-v0.4、Mistral Small 3.2 24B Ultra Uncensored Heretic (Q4_K_M)、Apertus-70B-Instruct-2509 (Q8_0)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 英語 | Hermes 4 14B、Hermes 4.3 36B (Q4_K_M)、Gemma 4 26B-A4B Uncensored (Q4_K_M) |
| 西班牙語 | Salamandra-7B-Instruct (Q4_K_M)、Mistral Small 3.2 24B Ultra Uncensored Heretic (Q4_K_M)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 法語 | Lucie-7B-Instruct-v1.1、Mistral Small 3.2 24B Ultra Uncensored Heretic (Q4_K_M)、Ministral 3 14B Absolute Heresy (Q4_K_M)、Mistral Large Instruct 2411 123B (Q4_K_M)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 印地語 | Sarvam-M 24B、Gemma 4 26B-A4B Uncensored (Q4_K_M) |
| 印尼語 | Gemma2 9B CPT Sahabat-AI v1 Instruct、Gemma-SEA-LION-v4-27B-IT、Apertus-SEA-LION-v4-8B-IT、Nemotron-SEA-LION-v4.8-120B-A12B (Q4_K_M, MoE)、Nemotron-SEA-LION-v4.8-120B-A12B (Q8_0, MoE)、Qwen3.5 397B-A17B (Q8_0, MoE) |
| 義大利語 | Minerva-7B-instruct-v1.0、Velvet-14B、Mistral Small 3.2 24B Ultra Uncensored Heretic (Q4_K_M)、Apertus-70B-Instruct-2509 (Q8_0)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 日語 | Shisa V2.1 14B (shisa-v2.1-unphi4-14b)、GPT-OSS Swallow 20B RL v0.1、Shisa v2 Mistral Nemo 12B Abliterated (Q4_K_M)、GPT-OSS Swallow 120B RL v0.1 (MXFP4_MOE) |
| 韓語 | Kanana 1.5 8B Instruct (kanana-1.5-8b-instruct-2505)、EXAONE 3.5 32B Instruct abliterated、EXAONE 4.0 32B、K-EXAONE 236B-A23B (Q4_K_M, MoE)、K-EXAONE 236B-A23B (BF16, MoE) |
| 葡萄牙語 | AMALIA 9B、Amadeus-Verbo-FI-Qwen2.5-14B-PT-BR-Instruct、GAIA (Gemma-3-Gaia-PT-BR-4b-it)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE) |
| 俄語 | GigaChat 3.1 Lightning (10B-A1.8B)、gpt-oss 120B (MXFP4)、DeepSeek V4 Flash (UD-Q4_K_XL, MoE)、GigaChat 3.5 (432B-A28B, Q6_K, MoE) |
| 土耳其語 | Kumru-2B、Sungur-9B、Turkish-LLM-14B-Instruct、gpt-oss 120B (MXFP4)、DeepSeek V4 Flash (UD-Q4_K_XL, MoE)、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 越南語 | Gemma-SEA-LION-v4-27B-IT、Vistral-7B-ChatML、Arcee-VyLinh (3B)、Nemotron-SEA-LION-v4.8-120B-A12B (Q4_K_M, MoE)、Nemotron-SEA-LION-v4.8-120B-A12B (Q8_0, MoE)、Qwen3.5 397B-A17B (Q8_0, MoE) |
| 中文（簡體） | Qwen3.8 27B mrfakename Abliterated (UD-Q4_K_XL)、Gemma-SEA-LION-v4-27B-IT、Qwen3.8 27B RANA Abliterated (Q4_K_M)、Huihui Qwen3.5 122B-A10B abliterated (Q4_K, MoE)、Huihui Qwen3.5 397B-A17B abliterated (Q3_K, MoE)、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 中文（繁體） | Breeze-7B-Instruct-v1_0、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |

以下候選只會出現在列表中，無法安裝（打開「全部」後會附上理由出現在列表中，但它們是無效的，不能選擇，安裝時也不會安裝它們）：

| 無法安裝的候選 | 語言 | 無法安裝的理由 |
|---|---|---|
| Sarvam-30B (MoE, 2.4B active) | 孟加拉語、印地語 | 無法從這裡安裝：Ollama 尚無法讀取的格式 |
| Sarvam-105B (Q4_K_M, MoE, 10.3B active) | 孟加拉語、印地語 | 無法從這裡安裝：Ollama 尚無法讀取的格式 |
| Mistral NeMo 12B Abliterated (Q4_K_M) | 多語言 | 無法從這裡安裝：未指定發布檔案（搜尋頁面） |
| Qwen3 8B Abliterated (Q4_K_M) | 多語言 | 無法在此安裝：作者在 Hugging Face 上將其設為需審核（需要登入並獲核准） |
| DeepSeek R1-0528 Qwen3 8B Heretic (Q6_K) | 多語言 | 無法在此安裝：作者在 Hugging Face 上將其設為需審核（需要登入並獲核准） |
| Mistral Small 3.2 24B Heretic (Q4_K_M) | 德語、西班牙語、法語、義大利語 | 無法在此安裝：作者在 Hugging Face 上將其設為需審核（需要登入並獲核准） |
| Salamandra 7B Instruct | 西班牙語 | 無法在此安裝：發佈來源沒有其檔案 |

#### 備援，以及 AI 服務的拒絕

設定多個 AI 服務的 API 金鑰後，當使用中的模型發生**錯誤**（通訊失敗、逾時、暫時壅塞等）時，會依照角色 AI 模型設定中顯示的備援順序（對話依 AI 模型的備援順序，整理記憶、判斷是否發言等則依 Aux 模型的備援順序），切換到下一個模型（包含其他服務）。平時的回應不會同時送往多個服務。

當 AI 服務以內容為由**拒絕**時（HTTP 451、Gemini 的 `PROHIBITED_CONTENT`、內容過濾器、Claude 的 `refusal` 等），受到保護的只有角色的發言。不會用其他模型來繞過發言。

- 角色的發言會在被拒絕的時點停止。該發言不會保留，聊天中會簡短顯示：因為被 AI 服務拒絕，角色沒有送出這則發言。停止的只有這則發言，對話可以照常繼續。
- 判斷是否發言被拒絕時，會由備援順序中的下一個模型來判斷。不過能選擇的，只有人在對話中遇到這種情況時會做的事：**沉默**，或**找信任的人商量**。商量的方式是：在已經和那個人一起參與的其他聊天中（判斷被拒絕的那段對話以外。例如 1 對 1 聊天，或與親近之人的少人數群組）交談，或建立新的聊天並邀請那個人（能邀請的只有曾經一起待過聊天的人）。在判斷被拒絕的那段對話中不會發言。不會告訴角色有關 AI 服務或拒絕的事，而是讓角色把它當作「現在好像沒辦法在這段對話中說話」的心情來思考。備援順序中的所有模型都拒絕時，當下就保持沉默，到下一個平常的時機再思考。
- 商量的訊息是一般的發言。和其他發言一樣，會在被拒絕的時點停止。
- 是否參加群組邀請的判斷並不是發言而是思考，因此被拒絕時，會由備援順序中的下一個模型判斷（可以選擇參加，也可以選擇婉拒）。所有模型都拒絕時，邀請會原樣保留，之後再思考一次。不會把拒絕當作婉拒處理。
- 角色建立之聊天的第一則發言（[角色建立的聊天](#角色建立的聊天)）被拒絕時，不會重試。
- 不會成為發言的內部思考與記憶，不論遇到哪種拒絕，都會依備援順序進到下一個模型。對象包括興趣關注的判定、自主研究的所有階段、把最近的對話整理成記憶的處理，以及長期記憶的整理。不會因為 1 個服務的拒絕，就讓角色的關注、研究、記憶停止。備援順序中的所有模型都拒絕時，不會做任何補充。最近的對話會原樣保留到能整理為止；長期記憶的整理則會把原本的對話原樣保存，記錄為已被拒絕，並在下一個夜晚再試一次（沒有新對話的夜晚也一樣）。
- Embedding 模型不論遇到拒絕或錯誤，都不會切換到其他模型。因為記憶是透過比較嵌入向量來搜尋的，混用 2 個 Embedding 模型就無法正確比較。搜尋長期記憶的方法有 3 種，各自在不同的條件下加入。Embedding 模型（以意義相近度搜尋的稠密向量）只在能建立搜尋字詞的嵌入向量時加入。BGE-M3 sparse（以每個詞的權重搜尋的方法；若設定為使用其稠密向量，也包括稠密向量）在清單中勾選並填入伺服器的 URL，且已有帶該權重的記憶時加入。Embedding 模型無法使用時，它也會加入。關鍵字搜尋（BM25）是在 PC 上比對文字來搜尋的方法，一律加入。Embedding 模型無法使用的期間，會以 BGE-M3 sparse 與關鍵字搜尋來想起記憶，新記憶的嵌入則之後再繼續。明明設定了 API 金鑰卻嵌入失敗時，日誌與「最近的錯誤」中會出現 `[ERROR] [Embedding]`（例如需要更換 API 金鑰時）。
- Embedding 模型是依每個 AI 模型決定的（與 Aux 模型相同）。角色使用自己 AI 模型的 Embedding 模型，即使在備援模型回答的期間也不會改變。沒有選擇時使用預設：同一家公司的 1536 維模型（ChatGPT 為 OpenAI 的 `text-embedding-3-small`，Gemini 為 Google 的 1536 維模型。OpenAI 相容路由器的 AI 模型，則是在路由器視窗中儲存的 1536 維 Embedding 模型），沒有的話用已登錄的本機 LLM，再沒有的話用已登錄 API 金鑰之公司的模型（OpenAI → Google）。Claude 等沒有 Embedding 模型之公司的 AI 模型，會使用本機 LLM 或有 API 金鑰之公司的模型。全都沒有的期間，只靠文字搜尋來想起，儲存 API 金鑰後就會立刻使用。
- 也可以自己選擇。在角色的「編輯」中展開 AI 模型［進階設定］最下方的「▶ Embedding 模型」，取消勾選「使用預設」，再勾選要使用的模型。取消勾選後，會顯示列表中的全部模型（OpenAI 3-small、3-large，Gemini 1536、3072，Qwen3-Embedding 0.6B、4B、8B，BGE-M3 sparse，Qwen3-VL-Embedding 2B、8B；名稱見「[附帶的 AI 模型與本機 LLM 候選](#附帶的-ai-模型與本機-llm-候選)」）。用各列右側的［進階設定］設定該模型：列表中的 Qwen 輸入伺服器的 URL（到 `/v1` 為止）後就算登錄，可以勾選。也可以輸入維度數（僅限模型可以選擇時。留空則依模型原本的值）。其他本機 Embedding 用列表下方的［新增本機 Embedding］新增。按下後會開啟「新增本機 AI 模型」視窗，可以在這台 PC 上安裝，或連線到其他 PC 上的伺服器（選擇「本機伺服器／其他 PC」，輸入那台 PC 的位址後按［確認連線］）。關閉視窗後，安裝或連線的模型會在列表中登記，可以勾選。全部不勾選時就不使用。用［確認連線］可以當場測試（對勾選的項目逐一測試：能否使用、維度數，無法使用時的原因）。會從角色下次啟動開始使用，並以新模型依序重建記憶（需要時間，使用 API 時也會產生費用）。用之前的模型建立的部分會保留，所以改回去時不會重建。勾選的項目不論情況如何都會使用，取消勾選的項目則不使用。
- **本機伺服器的準備**：按最上面的［自動設定］，不需選擇，它會選好合適的並裝到最後（見上文的「只使用本機 LLM 時」）。以下是在其下方的「自己選擇」中自己選擇時的說明。Qwen3-Embedding、BGE-M3 sparse、圖片 Embedding（Qwen3-VL-Embedding）、發話用的本機 LLM（除了 Qwen3.5、Gemma 4 等例子，[候選](#附帶的-ai-模型與本機-llm-候選)中的任何一個都可以）、網頁搜尋用的 SearXNG、圖片伺服器，要在執行伺服器的 PC 上解壓縮 Yaori 並啟動，再開啟設定頁面的「新增本機 AI 模型」來安裝（安裝用的畫面就是這個，以及 AI 模型［進階設定］中的「▶ 安裝到這台 PC」（見下文））。檢查與安裝的目標，是顯示畫面的 Yaori 所運作的 PC（不論從哪台 PC 的瀏覽器開啟都一樣）。畫面會檢查並顯示那台 PC 的 GPU、Ollama、Docker、LAN 位址，請勾選要執行的項目（Embedding 的大小、發話模型與使用的 GPU）與設定（「從 LAN 內的其他 PC 使用。」、Ollama 安裝程式的位置），然後按「安裝」。會安裝缺少的東西（llama.cpp、Ollama、Python、PyTorch、Docker Desktop 等），下載模型，並確認每一項都能回應。因為要下載數 GB，需要一些時間，途中也會要求系統管理員的核准。完成後，視窗會顯示伺服器的 URL，並立即設定到這台 PC 的 Yaori 中（沒有需要複製輸入的 URL；其他 PC 的伺服器用那台 PC 的位址登錄：見下文的「本機伺服器／其他 PC」與［確認連線］）。安裝了 Docker Desktop 時，或 Docker 沒有回應時，請開啟 Docker Desktop，完成首次啟動的同意（Accept）以及 WSL 2、重新開機等要求，等出現「Engine running」後，再按一次「安裝」。「安裝過程的輸出」中會顯示 Docker 說了什麼，以及該做的事（重新登入、`wsl --update`、在 BIOS 中開啟虛擬化等）。在螢幕較小的 PC 上，請調整視窗大小或捲動畫面來按「安裝」。勾選「從 LAN 內的其他 PC 使用。」時，若 Windows 之前詢問的「是否允許存取」被拒絕（按了取消等）後一直維持原狀，留有阻擋 Ollama、llama-server 或 Docker Desktop 的規則，就會要求系統管理員的核准，只把該伺服器的連接埠從那條規則中排除（其他連接埠維持阻擋。若有其他規則也允許從 LAN 以外存取該連接埠，就不做任何變更而停止，並顯示那條規則的名稱。因為 Windows 不會再次詢問這個問題）。在這台 PC 上的確認不會經過防火牆，所以也請從執行 Yaori 的 PC 確認（在那台 PC 的「新增本機 AI 模型」中，於該欄位選擇「本機伺服器／其他 PC」，輸入伺服器 PC 的位址後按［確認連線］）。在沒有畫面（只透過 SSH 使用）的伺服器 PC 上，從手邊的 PC 用 `ssh -L <連接埠>:127.0.0.1:<連接埠> <伺服器>` 連線（`<連接埠>` 是那台伺服器上 Yaori 的連接埠。手邊這一側也用相同的號碼），再在手邊的瀏覽器開啟 `http://127.0.0.1:<連接埠>`，就能使用那台伺服器上 Yaori 的畫面。伺服器不會自動啟動（Yaori 是可攜版，因此不會在 `%LOCALAPPDATA%` 或啟動資料夾中放任何東西。只有授權同意的紀錄是例外（見「3. 第一次使用」））：那台 PC 的 `start-all.cmd` 會把準備好的伺服器（寫在 `servers\local\launch.json` 中的伺服器）與 Yaori 一起啟動，`stop-all.cmd` 則會停止它們。在其他 PC 上執行伺服器時，也要在那台 PC 上執行 `start-all.cmd`。SearXNG 的前提是 Docker（Windows 為 Docker Desktop）正在運作。各伺服器的設定、記錄、模型都位於 `servers\local\` 中（`image-server\`、`llm-balancer\`、`bge-m3-sparse\`、`searxng\`、`speech-llm\`、`vl-embedding\`、`decision-judge\`），可以連同 Yaori 的資料夾整個移動。角色回答方式的判定器（NVIDIA Nemotron 3.5 Decision）也可以在同一視窗的「角色回答方式的判定器」中安裝（需要 GPU / NPU）。
- **圖片伺服器的多個模型與 GPU**：圖片伺服器每台 PC 只有 1 個，安裝過的模型會全部保留。再安裝另一個模型時，會加入列表（同名則取代），角色會用在圖片模型中選擇的模型作畫。在視窗的圖片生成中勾選「使用所有 GPU」，每個 GPU 會各畫 1 張，同時進行。若有已載入該模型的 GPU 就在那裡畫，沒有的話就把模型載入空閒的 GPU（不會替換正在作畫之 GPU 的模型。載入所需的時間視模型大小而定）。用［檢查 GPU］可以知道 stable-diffusion.cpp 所計算的 GPU 編號與名稱（可能與工作管理員的編號不同）。安裝時的試畫會逐一針對每個 GPU，在作畫前指名該 GPU，所以可以在工作管理員中確認是哪個 GPU 在運作。GPU 也會以名稱記住，即使 PC 重新開機後編號互換，也會用同一個 GPU 作畫（找不到時不會作畫，而是出現錯誤）。已安裝的模型與使用中的 GPU，會顯示在「新增本機 AI 模型」中「圖片生成」的［詳細］。用模型那一列的［移除］可以從圖片伺服器移除（其他模型不用的該模型檔案也會從磁碟刪除。最後 1 個也能移除，此時圖片伺服器的設定也會刪除。移除後，請在 AI 模型的［進階設定］中，把它從 Yaori 的圖片模型列表移除）。GPU 那一列的［試畫］會指名該 GPU 畫 1 張小圖。只使用部分 GPU 時，請取消勾選「使用所有 GPU」，並在「GPU 編號」中以逗號分隔輸入（例如：0,2）。在 Mac（Apple 晶片）上，影像伺服器會裝入含 Metal 的 stable-diffusion.cpp 版本，並以 Mac 的 GPU 繪製（只有一個 GPU，因此不選 GPU 編號）。Yaori 只會自動下載這個版本（在 Intel Mac 或使用 CPU 時，請指定自己準備的程式）。在「新增本機 AI 模型」的影像生成中，可選的影像模型和最先選中的模型，只有能放進所選 GPU（兩個以上時為其中任一個）記憶體的模型（在 Mac 上是統一記憶體中 GPU 可用的部分，約四分之三）；放不進的模型不會出現在清單中。後端選擇 CPU 時，或不知道 GPU 的記憶體時，會全部列出。
  - 「使用所有 GPU」一開始就是選取狀態。只有想使用部分 GPU 時才需要選擇 GPU。第 2 張以後的 GPU，只有在同時收到請求時才會載入模型。內建 GPU（共用 PC 記憶體的 GPU），若還有其他 GPU，就會從「所有」中排除。無法載入模型的 GPU，在其他 GPU 能作畫的期間，5 分鐘內不會再把該模型分配給它。若有 2 張同型號的 GPU，程式看起來會是同一個名稱而無法區分，所以維持「使用所有 GPU」最為可靠。
  - 每個模型需要的 GPU 記憶體：`16 GB: Qwen-Image 2.1; 12 GB: Z-Image Turbo / Z-Image Turbo + Z-Image-Engineer-V6 / Z-Image; 10 GB: FLUX.2 [klein] 4B / Anima-Expanded 3.8B; 8 GB: Stable Diffusion XL 1.0 base / WAI-illustrious-SDXL / JANKU Trained + NoobAI + RouWei Illustrious XL / Nova Anime XL, Illustrious / IllustMixLuminous v1; 6 GB: Anima Turbo 2B / Anima Aesthetic 2B / JANIMA v1.0; 4 GB: Stable Diffusion 1.5`。角色的「圖片模型」清單中出現的本機模型，只有已裝入影像伺服器的模型。想用的模型不在清單中時，請在「新增本機 AI 模型」的「這台 PC」中確認 GPU 的記憶體。不夠時，請在 GPU 記憶體更大的 PC 上準備影像伺服器，或將後端選為 CPU（會變慢），或使用雲端的影像模型。
  - 有兩個以上 GPU 時，影像伺服器只在放得下該模型的 GPU 上繪製。設定會把發話 LLM、Qwen3-Embedding、判定角色、Qwen3-VL-Embedding、BGE-M3 和影像模型各自分配到能與其他部分一起放下的 GPU（負載平衡器的每個 GPU 各放一份發話模型，其餘放在剩下的空間）。放不下時，設定會列出放不下的部分，什麼也不安裝；請選擇更小的，或拿掉一些。［自動設定］會選擇放得下的組合（拿掉判定角色、使用更小的 Embedding 等）。
- **刪除與更新已安裝的內容**：「新增本機 AI 模型」視窗的「這台電腦上已安裝的內容」中，會逐行列出 Yaori 的安裝在這台電腦上裝入的內容（對話 AI 的模型、Ollama 的模型、圖片的 Embedding、角色回答方式的判定者、圖片生成模型、BGE-M3 sparse 的環境、llama.cpp 與 stable-diffusion.cpp），並附上磁碟上的大小、作用，以及使用它的角色或設定。也會顯示每個磁碟的可用空間，以及刪除所選內容後空出的空間。勾選後按［刪除所選項目］，會先確認要刪除的內容與空出的空間，再從磁碟與伺服器的設定中刪除。角色或預設 AI 模型正在使用的模型，要先選擇替代（已安裝的其他本機模型，然後依備援順序）再刪除，原本使用它的都會換成該替代。Embedding 模型為避免記憶混在一起，不會換成其他 Embedding，而是從使用它的角色的 Embedding 中移除。與其他模型共用的檔案，會在使用它的全部刪除時一起刪除。伺服器正在執行的程式無法刪除。沒有 Yaori 安裝記錄的內容（原本就有的 Ollama 模型等）會加上標記，刪除前會再確認一次。已從發布列表移除的模型，刪除後無法再從此視窗安裝。圖像模型可在圖像生成中提供其 URL 或檔案來重新安裝。只有按下［檢查更新］時，才會查詢並列出各項的目前版本與最新版本（llama.cpp 與 stable-diffusion.cpp 是 GitHub 上的最新版本，模型是發布者的檔案，SearXNG 是 Docker 映像檔，BGE-M3 sparse 是 FlagEmbedding）。Ollama 本體由 Ollama 自行更新。按［更新］或［全部更新］，會以安裝該元件時的設定重新執行安裝（對所裝內容的同意也相同），確認新版本能執行後才使用。無法執行時會自動回到舊版本，可以像以前一樣使用。程式只保留 1 個舊版本（列表中顯示「舊版本」，可以刪除），可用［回到舊版本］回復。模型檔案在新檔案能執行時刪除舊檔案。已停止且尚不知道 AI 模型的角色，會在刪除前的確認中列出名字。若其使用了被刪除的模型，從下次啟動起將使用備用 AI 模型說話。
- **Krea 2 Turbo 與內容過濾**：授權條款對商業營收或使用量設有上限的模型（Krea 2 Turbo、FLUX.3 Image Klein 等）不會出現在「新增本機 AI 模型」的清單中。已經裝在圖片伺服器中的模型可以照常使用。Krea 2 Turbo 會用其授權條款要求的內容過濾（Qwen3-VL 4B 與 llama.cpp 的 llama-server，在 CPU 上執行）在繪製前檢查提示詞、繪製後檢查圖片。只攔截涉及未成年人的性內容、未經本人同意的性內容與真實可辨識人物的性內容；攔截時會把原因告訴角色，角色會嘗試圖片模型備援清單中的下一個模型。
- **從［進階設定］中安裝（「安裝到這台 PC」）**：即使不開啟上述視窗，只要展開 AI 模型［進階設定］中本機項目之欄位（Embedding 模型列表中本機 LLM 的［進階設定］、本機圖片伺服器的［進階設定］、本機 LLM 的 URL 與搜尋的 URL 下方）裡的「▶ 安裝到這台 PC」，顯示該畫面的程式（Akane Chat、Heaven's Door、新增角色）就會檢查並顯示自己所運作之 PC 上的東西（GPU、Ollama、Docker、LAN）（即使從其他 PC 開啟瀏覽器，檢查與安裝的目標仍是那個程式的 PC）。勾選與上述視窗相同的選項（模型為該列的模型。發話模型為大小以及是否常駐記憶體，圖片為後端、GPU、大小與授權的同意，搜尋為「從其他 PC 的 Yaori 使用（對 LAN 開放）」）後按［安裝到這台 PC］，就會執行相同的安裝，進度會即時顯示在該處。完成後 URL 會填入該欄位。Embedding 模型與圖片伺服器的列，請先用［確認連線］確認後再［儲存］。本機 LLM 的 URL 欄位與搜尋的 URL 欄位，直接［儲存］即可使用。記錄會留在 `servers\local\logs\`（與上述視窗相同的位置）。1 個程式同時只能執行 1 個安裝。安裝之前，會出現一個確認框，列出要安裝的內容（llama.cpp、Ollama、模型等）以及各自的條款或授權條款的名稱與 URL（上面的視窗也一樣）。這份清單就是實際要安裝的內容本身，在多個 GPU 上執行的候選以及用［＋］新增的圖片模型，也會依各自的授權列出。只有同意並按［OK］時，才會完全依照確認過的清單安裝；按取消則什麼都不安裝。確認之後要安裝的內容有所變化時，不會安裝任何內容，並提示重新開始。無法選擇的項目（例如沒有要在這台 PC 上執行的項目）不會顯示確認，而是顯示原因。
- 列表中的 Qwen3-Embedding 在上述畫面安裝到這台 PC 時，其 URL 就會登錄到列表中該列（不需要抄寫 URL 再輸入）。在預設 Embedding 模型為同一家公司產品的 AI 模型（ChatGPT、Gemini 等）中使用時，請取消勾選「使用預設」，勾選該 Qwen 那一列並儲存。對於其他 PC 上的伺服器，請在該列的［進階設定］輸入含該 PC 位址的 URL（`http://<該 PC 的位址>:11434/v1`）並［確認連線］。0.6B 沒有 GPU 也能執行。
- 在 LAN 中的其他 PC 上執行伺服器時，請在那台 PC 的畫面勾選「從 LAN 內的其他 PC 使用。」（會在所有位址上等待連線，並只對 LAN 開放防火牆）。Ollama 和 llama-server 沒有密碼，所以 LAN 中的任何 PC 都能使用。請用路由器的 DHCP 保留等方式固定伺服器 PC 的位址（位址改變就會連不上）。Windows 的網路若為「公用」，開放的規則不會生效，請改為「私人」。此核取方塊和 Ollama 安裝程式的位置，下次開啟視窗時仍保持上次的選擇（更新後也會保留）。變更此勾選後，在本 PC 上執行的項目（包括上次設定失敗的）會以新設定重新啟動（需要數十秒，不會重新下載；使用其他 PC 伺服器的項目不變）。不在清單中的模型不會變更，視窗會說明。勾選期間，視窗在清單下方顯示從區域網路內其他電腦使用各項目時的 URL。
- 勾選多個時，會為每個勾選的模型建立對話記憶與研究記憶的向量，想起時會同時用所有模型搜尋。任一模型找到的記憶都會想起，所以比只用 1 個模型更容易找到。相對地，模型數量越多，時間與費用也越多。想起是與對話分開並行進行的，所以即使有較慢的模型，也不會讓發言等待（只是想起那段記憶會稍微晚一點）。超過 5 分鐘仍未回應的模型，該次會放棄，改由其他模型想起。各模型的結果與關鍵字搜尋的結果，不是以相似度的數值，而是以名次來合併（因為不同模型的相似度分布不同）。未登錄 API 金鑰的 OpenAI、Google Gemini，以及未登錄的本機 LLM，會顯示為灰色而無法選擇。
- 各模型的［進階設定］中有「下限」（初始值 Embedding 模型為 0.22，BGE-M3 sparse 為 0）。該模型的相似度在此值以上的記憶或知識，會成為該模型的候選（全都達不到時，從其一半開始）。調小會找到更多，調大則只留下接近的項目。請輸入 0～1 的數字。會從角色下次啟動開始使用。
- 列表中的「BGE-M3 sparse」是以關鍵字搜尋的項目。依每個詞（token）的權重來搜尋，可處理 100 種以上的語言。要使用時，請在上述畫面安裝伺服器（會把 Python、PyTorch、FlagEmbedding 安裝到專用環境中，並下載模型（約 2.3 GB）。伺服器由 `start-all` 啟動。在 Windows 上，若 PyTorch 所需的 Microsoft Visual C++ 執行階段太舊，會安裝 Microsoft 提供的版本）。安裝完成後，列表中「BGE-M3 sparse」那一列會填入 URL（`http://<該 PC 的位址>:8090`），請勾選（預設不會選取）。［確認連線］會顯示加上權重的 token 數。也會使用 BGE-M3 在同 1 次計算中產生的密集向量（dense）（出廠即啟用。以［進階設定］的「也使用密集向量（dense）」切換，並在其下方決定密集向量的下限）。詞的權重與密集向量會一起鞏固，想起時分別搜尋再依名次合併，所以即使是 GPU 較少的 PC，只用 BGE-M3 也能有 2 種搜尋方式。［確認連線］也會顯示密集向量的維度數。不使用 ColBERT 的結果。
- 列表中的「Qwen3-VL-Embedding 2B」與「8B」把文字和貼在聊天中的圖片放進同一個空間，不用任何 AI 服務，角色也能憑圖片裡的內容想起它。它們在 llama.cpp 的 llama-server 上執行（Ollama 不產生圖片的向量）。要使用，在該視窗的「Embedding」中勾選「圖片 Embedding（Qwen3-VL-Embedding）」，選擇大小並安裝（llama.cpp 與模型：2B 約 2.7 GB，8B 約 9.2 GB；開始前需同意它們的授權；伺服器由 `start-all` 啟動）。在本機的位址是 `http://127.0.0.1:8095/v1`，安裝結束時列表中那一列會填入這個 URL；勾選上面的區域網路選項後安裝，區域網路裡的其他電腦也能使用（那些電腦上的連線檢查能找到它）；然後勾選它。
  - **GPU 版與 CPU 版**：llama.cpp 的版本在安裝設定視窗「這台 PC」的「llama.cpp 版本」中選擇（預設為自動）。發言的本機 LLM、圖片的 Embedding 與判定模型接收同一指定，某個版本不能用時，各自分別換到下一個版本。各自目前的版本顯示在視窗中，使用的裝置顯示在安裝設定的記錄中。能在哪些裝置上執行，以 [llama.cpp 的文件](https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md)為準。能否讀取或產生圖片，因 AI 模型而異。未通過安裝設定最後確認（那台 PC 的伺服器為一個詞與一張小圖產生向量）的版本不會使用，而是嘗試下一個版本。全部未通過時，安裝設定失敗。
- **用本機 LLM 進行角色的發話**：AI 模型列表中有「Qwen3.5 35B-A3B (local)」「Qwen3.5 27B (local)」（不需要 API 金鑰）。這裡以有附帶設定的 Qwen3.5 與 Gemma 4 為例，但[本機 LLM 候選](#附帶的-ai-模型與本機-llm-候選)中能安裝的候選，任何一個都可以用同樣的方法安裝，並成為「名稱 (local)」的 AI 模型（無法安裝的候選只會出現在列表中，不能選擇）。(1) 在執行 LLM 的 PC 上，於上述畫面勾選「發話 AI（本機 LLM）」並選擇模型，然後安裝（35B-A3B 約 22.9 GB，需要約 24 GB 的 GPU 記憶體；27B 約 17.7 GB，需要約 20 GB；Qwen3.5 9B約 6.6 GB，需要約 9 GB；Gemma 4 12B 約 7.3 GB，需要約 9 GB。對話長度（上下文長度）設為 32768）。只用 1 張 GPU 時，模型在 llama.cpp 的 llama-server（版本見上方的「GPU 版與 CPU 版」）上以該模型的 GGUF（含讀取圖片的部分）執行，安裝的所有發話模型都由 1 個伺服器（連接埠 8096）負責。多個 GPU 的負載分配（見下）和候選清單中不是隨附模型的候選，在 Ollama 上執行。(2) 安裝完成時，伺服器的 URL（`http://<該 PC 的位址>:8096/v1`）就會登錄到該 AI 模型與其 Aux 模型，因此只要在角色的「編輯」，或 Akane Chat 設定中的預設 AI 模型，選擇「Qwen3.5 … (local)」等並儲存即可（不需要抄寫 URL 再輸入）。其他 PC 上的伺服器，在上述畫面的「本機伺服器／其他 PC」中填入那台 PC 的位址並按［確認連線］即可登錄。只有要換到另一個伺服器時，才改寫［進階設定］中的「伺服器的 URL」。會從角色下次啟動開始使用。沒有 URL 的期間，該角色會用預設的 AI 模型交談。本機 LLM 無法使用時，會備援到其他模型（有 API 金鑰的模型）。不想轉到雲端的話，請在［進階設定］中刪除備援。思考處理一開始就是 OFF（為了快速回答）。本機 LLM 一次能讀取的長度（32,768 token）比雲端模型短，因此交給 LLM 的內容會依下列順序盡量放入：①角色卡、規則、習得自我認同、交談對象、最新的發言（一律全部放入），②目前的對話（由新到舊），③目前的關注（Active Context），④情節記憶，⑤長期記憶，⑥完整記憶，⑦研究的知識，⑧RAG 的搜尋結果。放不下的記憶會 1 筆 1 筆整筆排除，不會從中間截斷，也不會因錯誤而不說話。估算會依本機 LLM 實際計算的 token 數逐步調整。被排除的內容會顯示在該角色資料夾的 `data\log\console.txt` 中 `[InputBudget]` 的那一行。光是①就放不下時，只用最新的發言來交談，並在那一行顯示哪個部分太大。角色卡對該 AI 模型來說太大時，編輯角色時會顯示「這個 AI 模型（…）的上限約為 … 字」（[角色卡的大小](#角色卡的大小)）。長期記憶的整理，即使是本機 LLM 也會分割成能讀取的大小來進行。本機 LLM 的伺服器一次只能回應 1 個請求，因此會先進行是否發言的判斷（Speech Intent）與發話，當時正在執行的背景處理（興趣關注、記憶的整理等）會先停止，之後再重做。興趣關注不論使用哪種 AI 模型，都是每則發言在讀完記憶後產生 1 次。人類角色的回覆會在完成後，以「打字速度」（預設每字 0.1 秒）打出來顯示，所以回覆越長就越花時間（設為 0 則一次顯示）。在 Mac（Apple 晶片）上，最先推薦的模型取決於統一記憶體的大小（GPU 可使用其中約四分之三），記憶體多的 Mac 會被推薦更大的模型。
- **在多個 GPU 上執行同一個模型以分散負載**：在有 2 張以上 GPU 的 PC 上，於發話 AI 的「這台 PC」選擇模型與要使用的 GPU 後，若所選的 GPU 中至少有 2 張，每 1 張都能單獨滿足所選模型中最大的必要記憶體（VRAM），就會自動進行負載分散（沒有勾選框。並不是把 GPU 的記憶體加總來判斷，所以大小不同的 GPU 組合可能不會使用）。負載分散時，會為每個 GPU 各執行 1 個 Ollama，並在前面放置分配器（11434）。分配器會把請求交給當時空閒的 GPU，優先處理發話類的請求，並盡量讓 1 則回覆中的搜尋往返使用同一個 GPU。它與 OpenAI 相容，所以其他應用程式也能用相同的 URL 使用。在 Windows 上，會讓 Ollama 應用程式不在登入時啟動。每個 GPU 的 Ollama 與分配器，不是從啟動資料夾啟動，而是與其他本機伺服器一樣，由 Yaori 的 `start-all`／`stop-all` 啟動與停止（上述「本機伺服器的準備」。更新 Ollama 後，請重新安裝一次）。之後選擇所選模型的 AI 模型（預設為「Qwen3.5 9B (local)」。Gemma 4 12B 則為「Gemma 4 12B (local)」）並儲存。安裝會將 `http://<該 PC 的位址>:11434/v1` 登錄到該 AI 模型及其中的 Aux 模型（「Qwen3.5 9B (local, aux)」等），因此不需要輸入 URL。要更換模型時，在同一台 PC 上重新安裝就會覆寫（之前的模型會留在 Ollama 中，不需要的話可以用 `ollama rm gemma4:12b` 刪除）。
- **本機 LLM 的網頁搜尋**：使用 SearXNG。在執行 SearXNG 之 PC 的上述畫面中勾選「網頁搜尋（SearXNG）」並安裝，就會在 Docker（Windows、macOS 為 Docker Desktop）中執行 SearXNG，確認後顯示 URL（`http://<該 PC 的位址>:8888`）。與發話 AI 一起安裝時，那個 URL 會當場填入這台 PC 上本機 LLM［進階設定］的「網頁搜尋的 SearXNG 的 URL」。之後單獨安裝 SearXNG 時，或使用其他 PC 上的 SearXNG 時，請將那個 URL 輸入該欄位（與發話 AI 在同一台 PC 上的 SearXNG，用「本機伺服器／其他 PC」的［確認連線］也會填入）。角色的網頁搜尋為 ON 時，模型會在需要時搜尋，並在回答後附上出處。SearXNG 不隨附於產品中，而是直接執行官方的 Docker 映像檔。大型組織（員工 250 人以上，或年營收 1,000 萬美元以上）使用 Docker Desktop 需要付費合約。Docker Desktop 無法在早於 Windows 10 22H2、Windows 11 23H2 的 Windows（舊版的 Windows 10 或 LTSC 版等）上執行，此時請在 Yaori 的 PC 等其他 PC 上準備（畫面會這樣提示）。
- **用 Brave Search 進行網頁搜尋**：不想安裝任何東西就進行網頁搜尋時，請取得 Brave 的 Brave Search API 金鑰，從該本機 LLM［進階設定］中「Brave Search 的 API 金鑰」的［設定］輸入（也可以從「API 金鑰／本機 LLM 設定」中「Local LLM」的［已設定］所開啟之視窗的發話 AI 部分輸入。不會出現在下拉選單中）。［進階設定］中「網頁搜尋的 SearXNG 的 URL」為空的本機 LLM，會用這個金鑰搜尋（有 URL 時使用 SearXNG）。搜尋的字詞會傳送給 Brave。費用與可免費使用的次數，依 Brave 的方案而定。
- **讓模型常駐記憶體**：Ollama 在 5 分鐘未被使用後就會卸載模型。用「新增本機 AI 模型」安裝時，會一直讓模型常駐（會保留 `OLLAMA_KEEP_ALIVE=-1` 並重新啟動 Ollama）。用［進階設定］中的「▶ 安裝到這台 PC」安裝時，只有勾選「讓模型一直載入在記憶體中」時才會這樣做。在 1 張 GPU 上執行隨附發話模型的 llama-server，會一直載入該模型，直到要求其他模型為止。當 llama-server 支援這種快取時（其 `--help` 中有 `--cache-disk`；沒有的則不帶快取啟動），會把讀過的提示詞（角色卡等）保留在 PC 的記憶體（最多 8 GB）和 `servers\local\speech-llm\prompt-cache`（上限約 8 GB，先刪除最舊的）中。因此在其他角色或背景處理之後，以及重新啟動之後，可能不必重讀開頭相同的部分，更快開始回答（能否使用由 llama-server 決定：同一模型、開頭有足夠長度一致時）。強制關閉 PC 等情況下，只在記憶體中的快取不會保留。用以前版本設定的伺服器，重新設定後才會使用。該資料夾中按原樣保存著讀過的提示詞。它是可以重新產生的副本，因此備份不會複製它（還原後，啟動時會重新建立空資料夾）。
- 角色的發言被拒絕時，角色會在自己的記憶中留下「克制了不合場合的發言」（不會出現在聊天中）。即使重新啟動，也不會重做對那則發言的回覆（自己決定沉默的發言也一樣）。
- 模型以一般文章拒絕時（「我無法回答」等），因為無法判別為拒絕，會直接作為發言顯示。

USER（您自己）一開始登錄了 1 位 `user1`。名稱與出生日期可以在「設定」的「使用者／人設」欄位中變更。也可以從選單（☰）中「使用者／人設」右側的「＋新增」新增 USER。用「＋新增」新增 USER 時也不需要輸入 ID（會自動設定）。同時選擇了［頭像圖片］並儲存時，若個人資料已儲存、只有圖片未能儲存，視窗不會關閉，並顯示「個人資料已儲存，但頭像圖片未能儲存：（理由）」。按［僅重新傳送圖片］，即可只把圖片重新傳送給同一位 USER。

---

## 4. 啟動與停止

| 操作 | 方法 |
|---|---|
| 啟動 | `start-all.cmd`（Linux / macOS 為 `./start-all.sh`）（Akane Chat 與角色） |
| 開啟其他畫面 | 「設定」中「AI Model Activity」的「啟動」、選單（☰）中「從 SillyTavern／RisuAI 複製」的［選擇 API 金鑰與角色來複製］（未啟動時會啟動。複製成功過一次，或角色達到 5 個以上之後，改在「設定」的同一欄位）。「設定」中「角色」的［Heaven's Door］。選單與「設定」的［＋新增］會疊在聊天畫面上方開啟 |
| 全部停止 | `stop-all.cmd`（Linux / macOS 為 `./stop-all.sh`）（同時請「從其他系統複製」「新增角色」、Heaven's Door、角色、Akane Chat、AI Model Activity 停止，並行等待各自的結束處理最長 30 分鐘，再依 Akane Chat → AI Model Activity 的順序停止） |
| 只停止或喚醒 1 個角色 | Heaven's Door 角色列表中的「化為書本」（停止）、「喚醒」（啟動） |

- 請盡量用 `stop-all.cmd` 停止。會等到角色的記憶儲存完成後再停止。正在寫的回覆與正在整理的記憶（正在等待 AI 模型回答的部分）會中斷，在下次醒來時重新進行。超過等待時間（`shutdown.timeoutMs`，30 分鐘）仍未停止的程式，會被強制結束，確保全部停止。
- 用 Akane Chat 選單中的電源按鈕（「結束」），可以選擇結束的範圍。
  - **全部結束**（預設）：也會結束 Akane Chat 的角色與其他畫面。以與 `stop-all.cmd` 相同的程序，由 Launcher 同時停止畫面與角色，最後停止 Akane Chat 與 AI Model Activity。Akane Chat 不會直接停止角色。結束後，會關閉從 Akane Chat 開啟的畫面分頁與 Akane Chat 的分頁（瀏覽器不允許關閉的分頁，會顯示「可以關閉這個視窗了。」）。開始停止之前的確認（設定或要停止的程式的確認）出現問題時，什麼都不會停止，Akane Chat 會繼續運作，並顯示 Launcher 記錄的位置。開始停止之後，即使有無法停止的項目，也會停止其餘的部分，最後也停止 Akane Chat。Akane Chat 停止後，畫面上不會顯示通知。下次啟動時，請在 Launcher 的記錄（`launcher\data\log\launcher-latest.log`）中確認 `FORCED`（已強制結束）與 `ERROR`（無法停止，或停止時出了問題）的列。
  - **只結束聊天**：只停止 Akane Chat 的畫面處理程序。角色與其他畫面會繼續運作。之後即使用 `start-all.cmd` 啟動，也不會再次啟動正在運作的角色與畫面。
- 設定頁面與 Heaven's Door 的右上與右下有「聊天」按鈕。按下後會回到 Akane Chat。Heaven's Door 不會因按鈕而結束。Heaven's Door 的左上有與聊天相同的選單（☰）按鈕，按下後會出現與聊天相同的選單（選擇使用者、角色、群組聊天，工具，設定，結束）。最下方與［聊天］同一列的左端，有與選單相同的設定、更新、電源圖示，排列順序與設定頁面相同。設定圖示會關閉角色列表並回到設定頁面，更新圖示開啟「更新 Yaori」，電源圖示開啟「結束」（開啟的是聊天畫面的視窗，與選單中相同的圖示一樣）。選單按鈕與這 3 個圖示，只有在從聊天開啟的設定頁面上開啟角色列表時才會出現（從開啟聊天之前最初的設定頁面開啟時不會出現）。
- 「新增角色」、「從其他系統複製」右上的 × 按鈕只會結束該畫面（沒有確認）。若正在作業，會在完成後才結束，從 Akane Chat 開啟的分頁會自動關閉。要再次使用時，從 Akane Chat 開啟就會啟動。
- **AI Model Activity 也可以顯示在聊天畫面中。** 在「設定」中「預設的 AI 模型」下一項的「AI Model Activity」，用左側的下拉選單選擇風格（外觀），用其右側的開關選擇顯示位置「聊天內」（預設）或「其他分頁」，再用右側的「啟動」開啟。以「聊天內」按「啟動」時，會關閉設定的分頁回到聊天，並顯示在聊天畫面中。在聊天畫面內時，視窗為橫長則顯示在聊天的右側，為直長則顯示在下方，視窗形狀改變時會當場切換。中間的分隔線可以拖曳（或選取後按方向鍵）移動，大小會被記住。此時右上的 × 只會關閉該區塊，讓聊天恢復為全畫面。「其他分頁」時的 × 也只會關閉分頁。不論哪一種，AI Model Activity 都會繼續運作並持續統計，要用 `stop-all.cmd` 或選單電源按鈕的「全部結束」才會停止。在開啟狀態下重新載入，會再次顯示。以「聊天內」開啟的狀態下結束時，下次開啟 Akane Chat 時，AI Model Activity 會自動啟動並照原樣顯示（「其他分頁」因瀏覽器的限制，無法自動開啟）。使用多台螢幕而想放在另一個螢幕上時，請選「其他分頁」。 **風格**：AI Model Activity 不跟隨其他畫面的淺色／深色模式，而以所選的風格顯示（亮度也由風格決定；預設為 70年代）。「70年代」是類比儀表與指示燈（Conversation 與 Autonomous Research 為直立的 Main／Aux 儀表；其餘 5 欄在視窗夠寬時為類似音響 VU 表的扇形儀表（錶盤上有「Tokens」，下方蓋板上為欄名），視窗較窄時 5 欄都為直立儀表），「80年代」是圖形等化器風格的 LED 與螢光顯示管的點陣文字，「90年代」是 CD 手提音響的單色液晶（灰底黑字，長條儀表；模型不以顏色區分，而以 4 級黑色深淺區分，第 5 個模型起回到相同的深淺），「千禧年」是 2000 年代前半折疊式手機的彩色液晶（粗糙的點陣圖，上方的橫條中有天線格數（未連線時顯示日文的「圏外」，即收不到訊號）、時間與電池標記），「2010年代」是白底上每個軸的細折線圖，「2020年代」是深色底上排列的圓角方塊，「2030年代」是深色底上每個角色的光之雲（類似電子雲的外觀）。雲的形狀由該角色最後一次發言的提示詞決定。呼叫結束後，雲在幾秒內平滑地收縮成核心處的一個點並停止，回到與休息中的角色相同的安靜核心。提示詞的各個部分朝其來源（角色卡、習得自我認同、深思、對話、記憶、研究的知識、RAG、Lorebook、附件、Web 搜尋、行事曆等 14 種）的方向擴散，量越多越濃，記錄後經過的時間越長離核心越遠（1 小時、1 天、1 個月、1 年處有淡淡的環），關聯越強越亮。角色卡是核心周圍的環，不屬於任何來源的部分是核心附近的淡霧。一律有 1 個角色以大圖顯示（未點按角色時為正在說話的角色，沒有角色說話時為最後活動的角色），周圍顯示 14 個方向的名稱，旁邊顯示依功能的 Token 數（依排序方式為今天或最近 60 秒）。其他角色以小圖顯示，只顯示合計（指標停在某個角色上時，該角色依功能的數值也會顯示在圖上）。點按其他角色（或按 Enter、Space）即切換到該角色，其他角色說話時也維持不變。在 2030年代中，呼叫會「呼吸」。IN 時，提示詞的光粒出現在來源的方向與距離處（與雲相同的位置）並被吸入核心，新的雲在光粒出現處擴散（之前的雲在原處淡去）；等待回答期間（無論多久）核心明滅，雲持續輕輕搖曳；回答（OUT）傳來期間雲會起伏，結束後落定為 AI 模型回傳的輸入 Token 數的濃度（非串流的回答只在結束時起伏一次）。回答傳來期間，角色的狀態列會顯示已收到量的估計（out ~N est）。各來源的量也是估計值，依實際傳送給作答模型的提示詞計算（切換到較小模型時為該模型用的提示詞，長附件為傳入的開頭部分）；傳送的只有種類、量、經過時間與關聯強度（不傳送內文或名稱）。Web 搜尋的光粒只在收到結果時才飛來（搜尋失敗或 0 筆結果時不出現）。2010年代、2020年代的圖表是根據真實呼叫計算的量，「Most recent」描繪最近 60 秒，「Tokens today」描繪最近 60 分鐘。AI Model Activity 剛重新啟動後，最近 60 秒的圖表是空的，只有最近 60 分鐘的圖表會從呼叫記錄中找回最後 1 小時的呼叫，各自放回其結束的時刻。在最近 60 秒的線中，呼叫開始時提示詞（IN）立起，回答（OUT）到來之前是表示等待的虛線，開始傳來後會一邊晃動一邊延續。途中的量是估計值，呼叫結束後會換成 AI 模型傳回的真實 Token 數。估計值只用於這個圖表，今日的 Token 數、CSV 與金額只使用 AI 模型傳回的 Token 數。時鐘在 70、80、90 年代為 12 小時制加 AM／PM，在千禧年與 2010年代、2020年代、2030年代為 24 小時制。變更風格後，回到 AI Model Activity 的分頁或聊天畫面時，或再次使用 AI Model Activity 的視窗（例如放在另一個螢幕上的）時就會切換。按「啟動」，會重新載入已開啟的 AI Model Activity，並以所選風格顯示（放在另一個螢幕上的「其他分頁」也一樣）。
- **AI Model Activity 的 POWER 圖示**：右上的 × 與連線指示燈是 1 個 POWER 圖示。指示燈的顏色表示連線狀態（熄滅：未連線，紅色：連線中，綠色：已連線）。2010年代、2020年代、2030年代的風格沒有指示燈，以電源符號的顏色表示連線狀態（2010年代為灰色：未連線，橘色：連線中，綠色：已連線。2020年代只有已連線時為白色，其他時候為淡灰色。2030年代為細的電源符號，只有已連線時明亮，其他時候黯淡。下文的熄滅、紅色、綠色，分別指未連線、連線中、已連線時）。紅色或綠色時按下，可以選擇與選單電源按鈕相同的「全部結束」「只結束聊天」。熄滅時按下，會啟動 AI Model Activity 與設定（Heaven's Door）。「全部結束」之後，AI Model Activity 的分頁仍會保留（待機），按下熄滅的 POWER 圖示會啟動全部（Akane Chat、角色、AI Model Activity、設定）。AI Model Activity 無法啟動時（包括啟動後立刻停止、90 秒內沒有回應時），會回到熄滅狀態，可以在同一畫面上用 POWER 圖示重試。無法啟動的項目及其理由，記錄在 AI Model Activity 資料夾的 data/log/standby.txt 中。AI Model Activity 的分頁已不在或沒有回應時，Windows 請執行 `start-all.cmd`，Linux / macOS 請執行 `start-all.sh`。要關閉聊天畫面內的 AI Model Activity，請再按一次選單中的［AI Model Activity］。連線與時鐘顯示在右上的 1 個顯示中（形狀隨風格而變；80年代為點陣顯示，連線中時文字會跑動）。
- **在 AI Model Activity 中直接選擇風格**：上方「Tokens today / Most recent」開關右側的下拉選單「Taste」也可以選擇風格；它與「設定」中的風格是同一個設定，在任一處變更，兩處都會反映。
- **AI Model Activity 的模型顏色**：每個 AI 模型都以自己的顏色繪製。按「Model colors」即可選擇：會開啟模型清單，每個模型一種顏色（選擇時畫面上立即變化並馬上儲存，在任何瀏覽器中都相同；「Default」恢復由模型 ID 產生的顏色）。「Model colors」在 70年代、80年代、90年代、千禧年 與 2010年代 中位於儀表上方左側（模型顏色清單之前），在 2020年代 中位於「Models today」卡片的右上角，在 2030年代 中位於角色下方、模型名稱清單之前。在 2020年代 與 2030年代 中，按模型的名稱（「Models today」中的一列，或角色下方的名稱）會在該模型的顏色處開啟清單。
- **回覆所花的時間（Reply timing）**：在 AI Model Activity 的儀表下方，依角色的每次回覆，由新到舊列出 AI 呼叫的次數、IN 與 OUT 的 token 合計（若有 AI 服務未告知數量的呼叫，會加上「—」或「 + —」；一次呼叫中只要有一次未告知，該呼叫即視為未告知）以及總秒數。按下某一列（最新的一列一開始就是展開的），會以時間軸上的色帶與秒數，顯示從收到發言到回覆結束的各個階段（排隊等待、Speech Intent、RAG 搜尋、回想、發話、打字、發布等），以及其中的 AI 模型呼叫（用途、模型、IN 與 OUT 的 token 數）。排隊等待會附上在什麼之後等待（先前的回覆、較晚想起的事等）以及所在的聊天。查看附件的階段與其他準備同時進行，只有等待它的那部分時間會顯示為「Waiting for the attachments」。可用來查看時間花在哪裡。各階段與秒數也會以一行 `[ReplyTiming]` 顯示在角色的主控台中（未重新讀取的 token 數不在那裡顯示）。對本機 LLM（llama-server）的呼叫，在伺服器有告知時，還會顯示 IN 中未重新讀取而直接沿用的 token 數，例如 `IN 12,345 (reused 11,800) / OUT 120`（一次呼叫中有一次未告知時不顯示）。這是 token 的數量，而不是速度本身。比較調整提示詞順序前後的情況時，請在同一段對話中將 IN、這個數字與各階段的秒數一起比較。
- **調整 Reply timing 的高度**：上下拖曳儀表與 Reply timing 之間的分隔線（中間的短線；手機上用手指），即可改變 Reply timing 的高度。標題一律可見，捲動的只有下方的列。拖到最下方時會摺疊到只剩標題一行（即使已捲動到較早的回覆，重新展開時也會回到那個位置），向上可拖到儀表區域只剩一點為止。也可以選取分隔線（Tab），用上下方向鍵逐步調整，Home 摺疊，End 最大。所選高度保存在該瀏覽器中，下次開啟時保持不變。按兩下分隔線（手機上點兩下）可恢復原來的高度。
- 啟動、停止的結果會記錄在 `launcher\data\log\launcher-latest.log`。
- **在 Linux 上**，所有程式都沒有視窗，在背景執行（主控台為各資料夾的 `data/log/console.txt`）。瀏覽器只有在有畫面的環境中才會自動開啟。沒有開啟時，請自行開啟 `http://127.0.0.1:8010/` 這個網址。電源按鈕的「全部結束」、角色與其他畫面的啟動、Heaven's Door 的「化為書本」「喚醒」、帳號 BAN 與復活，都能像 Windows 一樣使用。「從其他系統複製」的資料夾選擇，若桌面有 zenity 或 kdialog 就使用其對話框，沒有的話則輸入資料夾的路徑。
- **在 macOS 上**與 Linux 相同，所有程式都在背景執行，沒有視窗（主控台在各資料夾的 `data/log/console.txt`），但瀏覽器會自動開啟，選擇資料夾和檔案的視窗是 Mac 內建的。
- **主控台的日誌**：所有系統（Akane Chat、各角色、AI Model Activity、Heaven's Door、「新增角色」、「從其他系統複製」、Launcher）都以相同的方式記錄到各自資料夾的 `data\log\console.txt`（每行附日期時間。錯誤附 `[ERROR]`，警告附 `[WARN]`）。在啟動途中停止時（找不到檔案、設定錯誤等）的錯誤也會記錄。前 3 次的記錄會以 `console1.txt` 等名稱保留。
- 顯示中的主控台視窗若因錯誤而結束，不會關閉而是停住（按任意鍵即可關閉）。
- Launcher（`start-all.cmd`）不會再次啟動已在運作的程式（`launcher-latest.log` 中會記為 `RUNNING ... (not started again)`）。是否在運作，是以各程式從啟動後到結束為止一直持有的鎖（角色為 `ownership\lock.sqlite`，Akane Chat、AI Model Activity、Heaven's Door、D4C 為 `data\instance\lock.sqlite`）來確認，因此啟動途中的程式也會被視為運作中，而其他應用程式使用相同的連接埠時，則不會被視為運作中。Heaven's Door 的編輯畫面正開著的角色不會啟動，並記錄為錯誤。即使如此仍被重複啟動時，第 2 個會在 `console.txt` 留下「already running」的警告並立即結束，不會影響正在運作的那一個。停止（`stop-all.cmd`、「全部結束」）也是依這個鎖中記錄的處理程序編號與應用程式名稱來決定對象，因此不會停止使用相同連接埠的其他應用程式。Launcher 啟動、停止的錯誤也會顯示在設定的「最近的錯誤」中。
- **關閉所有畫面後，10 分鐘後會停止**：開著的每個畫面（聊天、設定、Heaven's Door、新增角色、從其他系統複製、AI Model Activity）每 30 秒會告訴伺服器自己開著（在背景分頁中，瀏覽器可能會把它放慢到大約每分鐘一次）。Akane Chat 每分鐘確認來自自己的畫面與其他執行中畫面的最後一次通知，10 分鐘內沒有任何畫面通知時，就會停止伺服器與角色。只要還有一個其他畫面開著，就不會停止。從未開過 Akane Chat 的畫面時（例如沒有開瀏覽器就啟動時），這個機制不會讓它停止（請用 `stop-all.cmd` 停止）。在角色編輯中勾選［關閉畫面後仍持續運作］的角色不會停止，會繼續進行自主研究與參與 SNS（因為該角色可能會用到，這台 PC 的本機伺服器也會繼續運作）。要再次使用時，請執行 `start-all.cmd`。
- 所有系統最近的錯誤，可以在「設定」最下方的「最近的錯誤」→「顯示錯誤」中一併確認（即使 Akane Chat 未運作也能查看。顯示設定頁面的 Heaven's Door 會自行讀取日誌）（各系統中不同的錯誤，依最後發生的順序，每個系統最多 20 筆。用「複製」可以複製為文字）。相同的錯誤會合併為 1 筆，展開後會顯示發生的次數，以及第一次與最後一次發生的日期時間與版本。不論多久以前的錯誤，在清空清單之前都會顯示（會讀取各程式的 `data/log/errors.txt`）。D4C 會以畫面的名稱（從其他系統複製）顯示。
- 舊的錯誤讓新的錯誤難以看清時，請按「封存並清空」。當時的錯誤會全部移入附日期時間的封存，清單只顯示之後發生的錯誤（上方顯示「錯誤 N 筆（自 <日期時間> 清空以來）」）。封存中的錯誤再次發生時，會顯示清空以來的次數和封存中的次數。封存不會刪除，依從新到舊排在清單下方，打開後可像現在的清單一樣看到全部，也可以「複製」（位於 `servers\heavens-door\data\error-archive\`）。各程式的記錄（`errors.txt`）不會被改寫。
- 角色與各畫面的主控台視窗預設不會顯示。想顯示時，請把 `launcher\config\settings.json` 的 `consoleWindows` 設為 `"visible"`（`characters`：角色，`screens`：Akane Chat、AI Model Activity、Heaven's Door、「新增角色」、「從其他系統複製」）。不論從 Launcher、Akane Chat、Heaven's Door 的哪一處啟動，都會依照這個設定。

### Heaven's Door 的「化為書本」「喚醒」

角色在運作期間無法在 Heaven's Door 中讀寫。角色列表中的每個角色都會顯示狀態（運作中／已停止）。

- **化為書本**（人類）：按下後會立刻（沒有確認）請該角色自己停止。角色會儲存完記憶後才停止，之後就能編輯。正在寫的回覆與正在整理的記憶（正在等待 AI 模型回答的部分）會中斷後停止，在下次醒來時重新進行。喚醒後，它會讀取尚未回答的發言並回答（已寫完的回覆會先送出再停止）。因為角色不會在聊天中說任何話就停止，從聊天這一側看起來就像突然沒有回應。無法停止時，不會強制結束，而是顯示未能停止。停止需要較長時間時，該角色資料夾的 `data\log\console.txt` 中會每 10 秒以 `[Shutdown] still waiting for …` 顯示它在等待什麼。
- **喚醒**：用該角色的 `start.cmd` 啟動。角色會直接使用自己 `.env` 中的 API 金鑰。開啟編輯畫面期間無法按下。按下被帳號 BAN 之角色的「喚醒」時，會詢問「要讓被 BAN 的角色復活嗎？」。按「YES」就會復活並啟動，按「NO」則什麼都不會改變（[7. 角色的帳號 BAN](#7-角色的帳號-ban)）。無法確認已啟動時，會顯示該角色日誌的位置。
- **維護／重新啟動**（AI、仿生人）：停止前，角色會在自己選擇的聊天中，用自己的話留下一句「因為維護要離開一陣子」意思的話（使用 AI 模型）。即使無法留下這句話（Akane Chat 已停止、AI 模型沒有回應等），也會執行停止，並顯示原因。
  - 喚醒後連上 Akane Chat 時，會在說要離開的同一個聊天中，用自己的話留下一次「回來了」意思的話。若該聊天已不存在，或角色已不是成員，則什麼都不說。
- **電腦化義體**：可以在列表的「停止時」中，為每個角色選擇化為書本或維護（預設為化為書本）。選擇會儲存在 `servers\heavens-door\data\stop-styles.json`。
- 失敗時，除了上方的訊息之外，也會顯示在該角色的那一列。
- **伺服器曾經停止時**：有時 Heaven's Door 的畫面還開著，只有它的伺服器停止了（部署之後等）。畫面會在按下「化為書本」「喚醒」之前、每 10 秒、以及回到分頁時確認伺服器的回應。若已停止，會在畫面最上方顯示「正在重新啟動」，請 Akane Chat 啟動它，並從重新啟動的伺服器重新載入頁面（不會詢問）。停止期間按下的操作並沒有執行，請確認狀態後再按一次。Akane Chat 也停止時，會顯示這個情況，等 Akane Chat 啟動後再重新啟動。
  - 「新增角色」「從其他系統複製」的畫面也一樣。若有在新增角色中輸入的內容，或在複製的預覽中選擇的內容，就不會重新載入頁面，而是原樣保留。
  - 用畫面自己的 × 按鈕結束時，即使分頁仍開著也不會重新啟動。
  - 在停止全部程式期間（AI Model Activity 的 POWER 圖示、選單中的「全部結束」、`stop-all`、更新），伺服器停止後也不會重新啟動。頁面最上方會顯示「正在停止全部程式，因此不會重新啟動…的伺服器。」。

---

## 5. 新增角色

按 Akane Chat 選單（☰）中「角色（AI）」的［＋新增］，或「設定」→「角色」的［＋新增］，「新增角色」的畫面（Heaven's Door 的 `/create/`）就會疊在聊天畫面上方開啟。兩者是相同的畫面，可以輸入性別、類型與出生日期、「認知與記憶」、「進階設定」，以及 AI 模型的［進階設定］（從選單開啟時也會顯示 AI 模型的［進階設定］）。與角色的［編輯］是相同的排列，不同之處在於可以選擇性別、類型與出生日期（［編輯］中只會顯示），以及按鈕的名稱（［新增］、［從角色卡建立］）。

- 由上而下依序為：［從角色卡建立］［變更圖片］［匯出］（名稱之前的 1 列。選擇後還會出現［移除角色卡］［移除圖片］）、名稱（必填）｜性別、類型（Prosthetic 則為電腦化前的性別）｜出生日期（1 列）、參與 SNS／討論區、AI 模型（必填。一開始為「預設的 AI 模型」）、簡介、所選圖片的預覽（以 2:3 裁切）與角色卡的狀態。
- 用「從角色卡建立」選擇角色卡（PNG、CHARX、JSON）後，會填入名稱與簡介（若是 Yaori 的角色卡，也會填入出生日期、類型、AI 模型）。卡片的個性與第一句問候也會一起使用。用「移除角色卡」即可停用卡片。
- 參與 SNS／討論區與「編輯」一樣，可以用［設定］輸入連線目標，並選擇［連線］。會在角色建立後設定到新角色上（［確認連線］在角色建立後可於「編輯」中使用）。這個角色能否發文的顯示也與「編輯」相同（會依性別、類型與「面向日本國內的服務」的標記而變化）。
- ［匯出］會以目前輸入的內容匯出角色卡（PNG）（輸入名稱後即可按下）。
- 按［新增］後，會建立新角色並登錄到 Akane Chat。之後最多等待 3 分鐘讓角色連上 Akane Chat，連上後「新增角色」的畫面就會關閉。無法建立時會顯示原因，且不會有任何改變。
  - 顯示「已登錄，但尚未連線」時（啟動花了較多時間、啟動失敗），角色已經建立了。請不要再建立同一個角色，而是查看角色列表與該角色啟動的日誌。
  - 顯示「Akane Chat 沒有回應，無法確認角色是否已登錄」時，角色的資料夾會保留。請確認 Akane Chat 正在運作，並查看角色列表。若不在列表中，下次新增角色或建立分身時，會清理留下的資料夾。
- 在「編輯」中，可以用同一位置的［讀取角色卡］讀取角色卡。會填入名稱與簡介，按［儲存］時也會寫入角色卡的個性、第一句問候與圖片（性別、類型、出生日期與其他設定不會改變）。AI 模型的［進階設定］也在［編輯］之中（選單的［編輯］也是）。
- 在這裡沒有輸入的設定會成為預設值。建立後，可以在角色的［編輯］或 Heaven's Door 的編輯畫面中變更。
- 負責建立的是在背景運作的 Heaven's Door「新增角色」（為 Heaven's Door 的一部分。包含所有項目的畫面為 `http://127.0.0.1:8012/create/`）。Heaven's Door 會在需要時自動啟動，若沒有開啟其畫面，完成後就會停止。

按 Akane Chat 選單（☰）中「角色（AI）」的［＋新增］，或「設定」→「角色」的［＋新增］，會顯示「為新角色注入生命」，並開啟含所有項目的「新增角色」畫面（Heaven's Door 沒有在執行時會先啟動它）。Heaven's Door 的角色列表中沒有建立角色的按鈕。以下說明這個畫面。

- 這個畫面也有 **［參與 SNS／討論區］**（性別、類型說明的下方）與角色卡的 **［匯出］**（名稱之前，與［從角色卡建立］［變更圖片］同一列）。參與 SNS／討論區與 Akane Chat 的「＋新增」一樣，可以用［設定］輸入連線目標，並選擇［連線］。輸入的設定會一起寫入新角色的 `.env`，從角色第一次啟動開始使用（沒有選擇［連線］時，不會連線，只會寫入設定。［確認連線］在角色啟動後，可於 Akane Chat 的「編輯」中使用）。［匯出］會以目前輸入的內容（選擇的圖片，沒有的話用讀取的角色卡圖片，再沒有的話用預設圖片）匯出角色卡（PNG）（輸入名稱後即可按下）。

### 畫面的排列

「新增角色」的建立畫面與 Heaven's Door 的編輯畫面是相同的排列（Akane Chat 的「編輯」為名稱、AI 模型、簡介、角色圖片，以及「認知與記憶」「進階設定」。[6. 編輯角色](#6-編輯角色)）。
每個項目都依「標題 → 說明 → 輸入欄位」的順序顯示。必填的項目（名稱與 AI 模型）會加上紅色的 *。
說明只有在畫面右上（Akane Chat 與 Heaven's Door 的編輯畫面中，也包括該標題旁）的「顯示說明」有勾選時才會顯示（預設為 OFF。是 3 個畫面共用的設定，儲存在 Akane Chat 中）。「新增角色」沒有語言的選擇。畫面的語言會是在「設定」的「介面設定」中選擇的語言（[10. 語言與時區](#10-語言與時區)）。Heaven's Door 編輯畫面標題旁的「顯示說明」，可以在編輯畫面開著的狀態下變更。編輯畫面沒有語言的選擇（因為容易與角色說話的語言混淆。畫面的語言在「設定」的「介面設定」中選擇）。告知無法復原的注記（從未設定決定的類型等）與狀態的顯示，即使為 OFF 也會顯示。

1. 名稱之前的 1 列：［從角色卡建立］［變更圖片］［匯出］（Heaven's Door 的編輯畫面中為［讀取角色卡］［變更圖片］［匯出］）。其下方的 1 列：名稱 ｜ 性別、類型 ｜ 出生日期（不顯示角色 ID）。性別、類型的說明在其下方。再下方是［參與 SNS／討論區］
2. AI 模型（全寬）：說明在選擇欄的上方，AI 模型的備援順序、Aux 模型的備援順序、Embedding 模型（該 AI 模型的 Embedding 模型）、尋找 API 金鑰的順序（[API 金鑰的設定](#設定-api-金鑰)）在選擇欄的下方。用選擇欄右側的 **[進階設定]**，可以變更該 AI 模型的細部設定（也包括 Aux 模型的[進階設定]），以及最下方的 Embedding 模型。在「新增角色」中，儲存的設定會在建立時一起交付，從角色第一次啟動開始使用（範本的設定不會改變）
3. 簡介（卡片的 description）：標題、說明要改寫卡片的哪個項目、輸入欄位
4. 所選圖片（僅「新增角色」）：簡介的下方會顯示所選圖片的預覽（以 2:3 裁切）與角色卡的狀態。Heaven's Door 的編輯畫面沒有這一欄，［變更圖片］在畫面左下方也有
5. 「認知與記憶」的區塊（依下方 19 個項目的編號順序：習得自我認同、興趣關注、「在群組聊天中，由輕量模型（Aux 模型）判斷是否需要發言」、「以滑鼠懸停顯示興趣關注、習得自我認同」、短期記憶、檢索增強（RAG / Lorebook。類型為 AI、Synthetic 的角色）、情節記憶、程序記憶（尚未實作。灰色的列）、長期記憶、「自主研究」（勾選後，其設定會縮排顯示。類型為 AI 的角色無法勾選）、研究記憶、完整記憶、記憶衰退（無設定。寫明什麼會變淡的灰色的列）、外部記憶、腦內會議）
6. 「進階設定」的區塊（打字速度、個性、第一句問候、「使用 system_prompt」「使用 post_history_instructions」。Heaven's Door 中還有建立分身）

AI 模型的說明（選擇欄的上方）：

- 「AI 模型主要用於對話與思考。角色內心的運作（整理記憶、判斷是否發言等），使用與 AI 模型同一供應商的 Aux 模型。想起對話的記憶與研究記憶時的搜尋，使用 Embedding 模型。Embedding 模型依每個 AI 模型決定，沒有選擇時使用預設（同一家公司的 1536 維模型，沒有的話用已登錄的本機 LLM，再沒有的話用有 API 金鑰的公司的模型）。可以在［進階設定］重新選擇。」
- 「設定多個供應商的 API 金鑰後，發生錯誤時會跨供應商備援。」

在「認知與記憶」的區塊中：

- 記憶與認知的名稱為以下 19 個項目。日文與繁體中文的畫面，會在名稱後以（）附上英文。區塊中有對應列的項目，會依這個編號的順序排列。7 程序記憶尚未實作，因此是無法操作的灰色列，並顯示「尚未實作（目前沒有任何作用）。」13 記憶衰退沒有設定（由角色的類型決定），因此也是同樣無法操作的灰色列，說明什麼會變淡（兩者在「顯示說明」為 OFF 時也會顯示）。

| 編號 | 名稱 | 說明 |
|---|---|---|
| 1 | 屬性設定（Character Card） | 角色的基本設定（編輯畫面上方的欄位） |
| 2 | 習得自我認同（Acquired Identity） | 後來習得的自我認識、角色定位、宿命 |
| 3 | 興趣關注（Active Context Domain） | 把目前在意的話題整理為 7±2 項 |
| 4 | 短期記憶（Live conversation / Current Chat） | 最近的發言 |
| 5 | 檢索增強（RAG / Lorebook） | 每次都放入資料，或配合話題搜尋後放入 |
| 6 | 情節記憶（Recent Episodic Memory） | 把發生的事整理成情節的記憶 |
| 7 | 程序記憶（Procedural memory） | 尚未實作 |
| 8 | 長期記憶（Long-term Memory） | 在睡眠期間鞏固記憶 |
| 9 | 自主研究（Autonomous Research） | 在清醒期間，自己調查在意的事 |
| 10 | 研究記憶（Semantic Knowledge） | 透過自主研究學到的事 |
| 11 | 完整記憶（Direct Chat Archive） | 聊天記錄的全文搜尋 |
| 12 | 記憶想起（Unified Recall / Deliberate Recall） | 搜尋記憶（模糊、意義、關鍵字）。區塊中沒有對應的列 |
| 13 | 記憶衰退（Memory decay / Unintentional forgetting） | 自動浮現的記憶的順位隨未被想起的天數而變淡（僅 Human・Prosthetic；無設定；記憶不會被刪除，搜尋就能找到） |
| 14 | 外部記憶（Web Search） | 需要時查詢網頁、開啟聊天中的連結 |
| 15 | 行事曆（Schedule / Reminder） | 在預定的時間通知寫在行事曆中的事。區塊中沒有對應的列 |
| 16 | 自主發話（Speech Intent / Speak） | 判斷是否發言與發言、記住沉默的理由等。區塊中沒有對應的列 |
| 17 | 概念地圖（Concept Map） | 人、概念、價值觀，以及與其相關之記憶的地圖。區塊中沒有對應的列 |
| 18 | 認知結構（Cognitive structure / Gestalt） | 從經驗中形成看待事物的方式，了解自己的立場與角色定位。區塊中沒有對應的列 |
| 19 | 腦內會議（Deliberation） | 需要慎重思考時，在心中召來商量對象開會 |

- **Active Context 的話題與隨場景切換**：角色自己按話題整理興趣，並為每個話題取一個簡短的名字（怎麼命名、怎麼整理由角色決定）。回覆前判斷「現在發生了什麼」時，角色也會說出在這個場景中心裡最靠前的話題。場景改變、另一個話題來到前面時，這個話題的興趣和與之相關的獲得自我認知（按語境選擇的部分）會一起來到前面。其他話題的興趣不會消失，留在後面；回到之前的場景時會恢復原樣。核心的獲得自我認知不隨場景改變。角色歸入目前話題的記憶，無論有多少，即使已離開興趣，也會全部回到候選中。以角色的 Aux 模型評估興趣時（1～18 項，Recent Episodic Memory 開啟），交給 Aux 模型的候選最多為興趣項數的 2 倍（最多 18 項）：活化度高的候選先進入，最多到興趣項數，剩下的位置由目前話題的記憶填入，活化度低的也包括在內，所以角色也可以選擇它們（是否選擇由角色決定）。活化度高的候選與興趣項數一樣多時，目前話題的記憶最多只能進入候選上限減去興趣項數的數量（興趣為 18 項時不能進入）。在 Heaven's Door 中，「認知與記憶」裡 Active Context 旁的［查看話題］可依話題查看目前興趣中的項數、歸入的項目數及項目的文字（僅檢視）。當看待場景的方式本身明顯改變時（角色看待事物的某一種方式占了它看這個場景的一半以上），角色會把整套興趣關注收到先前那種方式的一側（在意程度維持不變），並把新方式一側的那一套提到前面；從先前場景帶過來的內容不會跟過來。回到曾經有過的方式時，收在那裡的那一套會立刻回來。在第一次出現的方式中，構成該方式的概念地圖上的點所掛著的記憶會進入候選。按語境選擇的獲得自我認知也會隨這次切換一起替換：角色會為每一種看待方式記住處於那種方式時擺在前面的獲得自我認知，回到先前待過的看待方式時，它們會最先來到前面。在第一次進入的看待方式中，會選擇與話題和對話相符的。核心的獲得自我認知不會替換，獲得自我認知本身（確信度、中心度和依據）也不會被改寫。
- **預想與重新看待場景**：在回覆之前判斷「現在發生了什麼」時，角色也可以說出它認為接下來會發生的事（對方會如何理解、接下來會發生什麼）。說不說由角色自己決定。說出的預想會在對方做出反應之前與回覆一起保留。夜裡（3:00），角色自己將預想與之後在同一聊天中接著出現的發言對照，判斷是「如預想」「不同」還是「還不清楚」。對照的只有那次回覆之後緊接著的最多 10 則發言（角色自己的下一則發言也計算在內；之後的談話視為另一個場景，不看）。還沒有其他人（USER 或其他角色）說任何話的預想不對照，等到下一個夜裡（自己的下一則發言不算對預想的反應）。「還不清楚」的預想會在接著的發言增加了的夜裡再對照一次，過了 10 則仍不清楚時，就維持原樣。如預想的預想會強化當時看待事物的方式（每晚每種看待方式 1 次）。強化了的看待方式會更多地融入之後的回覆。不同的預想會連同當時看待事物的方式一起交給角色，由角色自己決定是改變對該場景的看法還是保持原樣。看待方式不會因為不同的預想而減弱。還不清楚的預想會保留，不改變看待方式。預想無論準不準都不會被刪除，看待方式也不會被刪除，包括較弱的看待方式。
- **依對方區分的看待方式**：場景的看待方式中，包含對方立場（如「親密的朋友」）的，依每個人分別形成。即使有兩位立場相同的人，對各自的回覆也會形成各自的看待方式，只混入對那個人的回覆（與某人的經歷不會混入對別人的回覆）。預想應驗而增強、落空而重新審視的，也都是與那個人的看待方式。不包含對方立場的場景看待方式，會混入對任何人的回覆。
- **自主研究**由勾選了「自主研究」的角色進行。類型為 AI 的角色無法勾選。研究記憶即使沒有勾選，也能檢視與編輯。
- 自主研究的開始門檻、間隔、時間（Synthetic 則為可以不受時段限制進行研究的說明），只有在勾選「自主研究」期間才會顯示。取消勾選而隱藏的期間，輸入的值也會保留。
- 「自主研究的間隔（分鐘）」是自主研究的一次份（從角色開始研究到以「今天就到這裡」告一段落為止）與下一次份之間的間隔。一次份中的 AI 呼叫會連續進行。中途停止只發生在陷入兜圈子時（重複同樣的事、一次份超過 200 步等。見下方的「停止兜圈子」）。下一次份會在最後一次呼叫後隔一段間隔才開始。為 1～120 的整數，預設為 30 分鐘（未設定的角色也是 30 分鐘）。說明：「縮短間隔能讓研究進展更快，但請留意 API 使用費用。」變更會立即生效，執行中的研究會先停止，再以新的間隔繼續。AI 類型沒有這個項目。角色的認知狀態（診斷）中也會以唯讀方式顯示，研究的日誌中會顯示間隔（interval=…m）與下次可呼叫的時間。
- 長的網頁會分割後，每個部分以 1 次 AI 呼叫來閱讀。1 個部分的大小，是角色的 AI 模型（與備援目標）能安全閱讀的量：從最小之上下文視窗的約 80% 中，扣除指示的部分（約 4,000）與回答的空間（最小的 max_tokens）後的量（不小於 24,000 字，最多 200,000 字。模型的大小不明時為 24,000 字）。上下文視窗較小的模型（隨附的本機模型等）為 24,000 字。研究中途停止時（對話開始而把順序讓給對話時等），下一次會從停止的地方繼續：同一頁的下一個部分，以及尚未閱讀的頁面。讀完的頁面不會再次取得或重讀。同一個部分連續失敗 3 次時，會跳過該部分（該頁視為失敗），避免研究一直停住。研究的日誌（[ResearchIngestion]）中會顯示頁碼、部分 i/n、部分的大小。
- 時間是在「自主研究的開始與結束時間」這 1 個標題下方有說明，其下方橫向排列開始時間與結束時間的輸入欄位。
- 興趣關注與短期記憶不是以開／關，而是以數量決定的項目，所以標題前方有已勾選（無法變更）的勾選框（數量設為 0 就不使用）。
- 短期記憶的標題下方有說明（把最近的對話保留指定的數量作為短期的記憶。數量少則專注力提高，數量多則能記住許多事），其下方有數量的輸入欄位。
- 類型為 Human、Prosthetic 且長期記憶為開啟的角色，睡眠後短期記憶會被劃分：夜間長期記憶的整理順利完成後，到那時為止的對話（以及 USER 附加的圖片）會離開短期記憶，改從情節記憶、長期記憶、完整記憶中想起。整理期間收到的發言會留在短期記憶中。整理失敗時不會劃分。AI、Synthetic 以及長期記憶為關閉的角色不會劃分。對話的記錄不會消失。
- 情節記憶、長期記憶、完整記憶的勾選各自在不同的列，每一項的正下方都會顯示說明。
  - 情節記憶：把發生的事整理成情節，讓角色更容易跨聊天想起。放入對話的是最近 36 小時的情節，以及更早的情節中符合目前話題的部分（與長期記憶相同，以字詞與 Embedding 模型的意義相近度來搜尋。Embedding 在夜間建立）。整理好的情節不會刪除而會保留。長期記憶以這些情節為前提，所以開啟長期記憶時情節記憶也會開啟，關閉情節記憶時長期記憶也會關閉。整理情節時會使用 Aux 模型，請留意 API 使用費用。
  - 長期記憶也為 ON 的角色，在因 PC 夜間關機等原因而延遲納入長期記憶的日子，尚未納入的情節即使超過 36 小時也會持續放入對話（最多 7 天）。納入完成後就恢復為 36 小時。
  - 長期記憶：每晚從情節記憶的情節中，整理出事件、約定、關係變化等的摘要記憶，並同時依話題的意思與字詞搜尋來回想（今天的對話要在夜間整理後才會加入）。以情節記憶的情節為前提，因此開啟後情節記憶也會開啟。以 Aux 模型整理記憶，也會使用 Embedding 模型，請留意 API 使用費。夜間的整理會從情節記憶的情節建立長期記憶（尚未成為情節的對話會先整理成情節。只有 1 則的發言，或無法整理的發言則直接使用）。OFF 期間不會從長期記憶想起，也不會進行夜間的記憶整理。改回 ON 後，下一個夜晚也會一併整理 OFF 期間的對話（OFF 的期間較長時，整理需要好幾個晚上，也會產生相應的 Aux 模型使用費用）。
  - 長期記憶或完整記憶為 ON 的角色，會自己思考「想想起什麼」並搜尋（有意的想起）。除了從對話中自動浮現的記憶之外，角色試圖想起的記憶會優先交付。研究記憶為 ON 的角色，在以意義想起時也會搜尋研究記憶（透過自主研究等記住的知識），找到的知識也會連同出處優先交付（搜尋字詞本身時，不搜尋研究記憶）。即使是找到的知識，因輸入量的上限而放不進去的，也會連同出處、確信度與角色的解讀整個移除（不會只放一部分）。這時會告訴角色「沒有放進去」，而不會告訴它已經想起來了。從對話中自動浮現的記憶在背景搜尋，不會讓回覆等待（回覆使用到那時為止找到的記憶）。有意的想起的搜尋，有時會等待可用的 Embedding 模型回答。即便如此，搜尋以及選擇是否查看之前貼出的圖片或檔案，都與撰寫回覆同時進行。回覆不等它們就開始寫。開始寫之前找到的會放進回覆；之後才找到時，由角色決定是否補充。找不到時，可能不會編造，而是說「想不起來」。每次回覆會多 1 次 Aux 模型的呼叫。
    - 長期記憶每次都用下面 3 種搜尋方式搜尋，並以名次合併找到的結果。3 種方式的使用條件各自不同。(1) 以意義相近度搜尋的 Embedding 模型（稠密向量），在有 Embedding 模型時使用。還沒有該模型向量的記憶，以其他方式找到。無法建立查詢的向量時（伺服器沒有回應等），只移除該模型。(2) 以每個詞的權重搜尋的 BGE-M3 sparse（稀疏向量），在 Embedding 模型清單中使用 BGE-M3 sparse，且記憶中有其權重時使用。Embedding 模型無法使用時，只要符合這個條件，BGE-M3 sparse 也會搜尋。(3) 比對文字搜尋的關鍵字搜尋（BM25），無條件每次都使用。Embedding 模型與 BGE-M3 sparse 都無法使用時，只用關鍵字搜尋。沒有選擇用法的下拉選單。關鍵字搜尋不會產生 API 費用。因為是以每 3 個字來比對文字，只用日文的 2 字詞（如「記憶」）是找不到的。
  - 像「第一次～」「最後一次～是什麼時候」這樣想起最初、最後的時候，角色會把找到的內容依時間順序排列來搜尋（即使是發生過很多次的事，也能找到最舊的對話）。想起時也會一起搜尋換句話說的詞（親吻、親親、接吻等）。長期記憶中，第一次的事件會明確記為「第一次」，幾乎每天重複的事則不會每次都記錄，而是整理為習慣。
  - 用字詞搜尋最初、最後時，會把找到的位置依「事件」（沒有間隔、連續進行的一段對話）各合併為 1 處，最多想起 3 個事件。只是把那件事當話題的對話不會佔滿命中，能找到真正發生的時候。角色會被告知最舊的可能只是當作話題而已，並從前後的發言判斷發生了什麼。
  - 「以字詞」搜尋時不搜尋的，只有目前角色看得到的發言，以及情節記憶（最近事件的記憶）目前正在回想的發言（情節記憶中最舊的一段，也會以字詞搜尋）。不以時間劃分。情節記憶為 OFF 的角色（新角色的預設），會搜尋目前看得到之發言以外的全部發言。
  - 找到的發言非常長、放不進能想起的量時，會在字詞周圍再切出更短的部分放入（不會整個排除）。
  - 角色自己寫的長文章或程式碼區塊（關於自己寫的內容、約定、做出的東西、命名的東西），也會留在長期記憶中。
  - 如果新的對話表明之前記住的事情已經改變或是錯誤的，夜間整理會把新的記憶作為現在的看法。之前的記憶不會被刪除，而是保留下來。角色想起這件事時，會連同現在的看法一起想起「以前是這樣想的」（從何時到何時，是事情變了還是當初弄錯了）。不會只想起之前的記憶。如果對話無法說明哪一個正確，兩者都作為現在的記憶保留，想起其中一個時，角色也能知道它與另一個記憶互相矛盾。持有先前的理解期間角色說出的預想中，落空的（預想和實際發生的事）以及應驗的數量，也會和先前的理解一起想起。先前的理解無論在想起的記憶一節還是在 Active Context 中，都會和現在的理解一起出現。長期記憶和 Direct Chat Archive 都開啟、用現在記憶的原始發言代替摘要想起時，先前的理解及其預想也會保留（只有摘要的文字換成原始發言）。現在的記憶因輸入量上限而放不進去時，先前的理解也不會放入。
  - 類型為 Human・Prosthetic 的角色，隨著時間過去，記憶會越來越不容易浮現（記憶衰退）。變淡的只有從對話中自動浮現的長期記憶（想起的記憶一節與興趣關心）的順位。順位從該記憶的事情發生時，或從該記憶最後一次用於回覆時（想起並用上、因對方的話而浮現、自己努力回想時找到）起，取較晚者，每天 × 0.99 變淡（約 69 天減半，半年約剩六分之一，一年約 3%）。例如，與話題最契合的半年前的記憶，會排在今天對話中稍微契合的記憶之後。昨天也聊到的記憶從昨天算起，幾乎沒有變淡（× 0.99）。記憶不會被刪除，也不會從可浮現的候選中被排除（其他候選少時仍會浮現）。角色自己努力回想時（Deliberate Recall）和因對話中少見的詞而浮現的記憶（關鍵詞想起）不會變淡，無論多舊都和以前一樣能找到，並優先給出。Synthetic 和 AI 角色不會變淡。沒有設定。
  - 角色會自己決定要「以字詞」（當時說的那些字詞本身）還是「以意義」（當時在談什麼）來想起，知道的話也會寫下「什麼時候」。「以字詞」搜尋時，不經過長期記憶，而是直接從完整記憶的所有對話中搜尋包含該字詞的發言，並把找到的發言連同其前後最先想起（長的發言會在字詞周圍切出）。目前角色看得到的發言不搜尋。找不到時，會告訴角色「沒有找到」，不會用附近的發言代替。
  - 完整記憶：「從這個角色參與過的所有聊天的發言中，不經摘要、原封不動地，找出含有與目前對話相同字詞的部分來回想（跨聊天，也包括今天的發言）。長期記憶也開啟時，會在輸入容得下的範圍內，以所回想記憶的原始發言取代其摘要。搜尋記錄本身不使用 AI 模型，但角色自己構思要搜尋的字詞時會呼叫 Aux 模型。發言的輸入會隨回想的量增加。目前已看到的最近對話不會重複放入。」
  - 長期記憶與完整記憶都開啟時，完整記憶會先以長期記憶所想起之記憶的原始發言（該記憶所依據的發言）取代其摘要來想起：角色努力想起的記憶取全部依據發言，自己浮現的記憶取其依據發言中與目前對話最接近的最多 3 則（按每個記憶計）。然後在剩餘空間的範圍內，也用目前對話的字詞自己搜尋過去的對話（尚未整理進長期記憶的對話，只要字詞相符也能想起）。找不到原始發言或放不進輸入的記憶，其長期記憶的文字會重新成為候選，在放得下的範圍內想起（也放不下時，就不想起該記憶）。
- 長期記憶的整理會在每天過了 3 點之後，對話中斷 60 分鐘以上時進行。每個角色的開始時間會錯開 0～29 分鐘，所以不會所有角色同時呼叫 AI。
- 習得自我認同與研究記憶可以取消勾選來關閉（一開始為開啟）。想減少 AI 呼叫時可以使用。關閉研究記憶後，不會在對話中想起學到的知識，也不會為此呼叫 Embedding 模型（是否進行研究由「自主研究」決定）。關閉習得自我認同後，整理長期記憶時不會建立習得自我認同，發言時也不會使用。兩者現有的內容都不會消失，改回開啟後會再次使用。
- 「在群組聊天中，由輕量模型（Aux 模型）判斷是否需要發言」（一開始為開啟）：開啟時，在群組聊天中會先由 Aux 模型（Speech Intent）依對話的輕重決定是否發言以及回答方式（閒聊由 Aux 模型撰寫，需要謹慎的內容由 AI 模型撰寫，深思後的回答在腦內會議之後由深思模型撰寫）。取消勾選後，會和個別聊天一樣，不經過 Speech Intent，由角色當場決定「是否發言」與回答方式並直接回答（Aux 模型與 AI 模型不同時，會和個別聊天一樣由 Aux 模型選擇回答方式，閒聊由它直接回答；相同時，一般的回答由 AI 模型 1 次寫出；選擇深思時，會增加商議與最後回答的呼叫）：省掉的只是事先決定是否發言的那次呼叫，只快這麼多；整體時間取決於回答方式與模型。此時若角色模型的上下文最大尺寸為 131,072 token 以上，也會一併查看其他正在等自己的聊天中的新發言，並可以選擇到那邊發言。比這小的模型（隨附的本機 LLM 為 32,768）只會回答眼前的聊天。類型為 AI 也能使用。
- 在 Heaven's Door 中，完整記憶標題的右側有「編輯」，長期記憶標題的右側有「記憶鞏固」和「檢視」，習得自我認同與研究記憶標題的右側有「編輯」（[編輯完整記憶](#完整記憶的編輯)、[檢視長期記憶、編輯研究記憶與習得自我認同](#長期記憶的檢視研究記憶與習得自我認同的編輯)）。
- 類型為 AI 的角色，不使用興趣關注、習得自我認同、情節記憶、長期記憶、自主研究、研究記憶。完整記憶可以開啟／關閉（一開始為開啟）。AI 的編輯畫面中，不會顯示習得自我認同與研究記憶（以及「編輯」）。
- 勾選外部記憶時，角色發言時會視需要搜尋 Web，並開啟、閱讀聊天中寫出的連結（網頁、PDF、圖片）。自主研究也需要此勾選。取消勾選後，既不搜尋也不開啟連結，也不進行自主研究。附加到聊天的檔案，無論是否勾選都會讀取。勾選下方會顯示說明同樣內容的文字。
- 勾選外部記憶後，如果角色的 AI 模型可以接收搜尋次數（Anthropic Claude、本機 LLM、路由器的模型、Mistral AI、DeepSeek、Moonshot AI Kimi），其下方會出現「每次發言的搜尋次數」欄。最初為 4，可以改為 1 到 20 的整數。其他 AI 服務（OpenAI ChatGPT、Google Gemini、SpaceXAI、Meta Model API、Sakana.AI）由提供者自行決定搜尋次數，因此不會出現此欄。取消勾選時也不會出現。更換 AI 模型後，此欄的出現與消失也會隨之改變。在此欄未顯示時儲存，次數維持不變。當更多搜尋結果放不進 AI 模型的上下文時，即使還有剩餘次數也會在此停止搜尋，角色以已找到的內容回答（Claude 以外、由角色自行搜尋的模型）。只計算拿到了結果的搜尋。連不上搜尋服務、以錯誤結束或什麼也沒找到的搜尋不計入，角色可以繼續搜尋。但在一次發言中這樣的搜尋達到 2 次後，搜尋就到此為止，角色在所知範圍內回答（Claude 以外、由角色自己搜尋的模型）。

### 輸入的項目

| 項目 | 內容 |
|---|---|
| ID | 不會顯示，也不需要輸入。建立時會自動設定（例：`chara-3f9a1c`）。之後無法變更，也會成為角色資料夾的名稱 |
| 名稱 | 顯示名稱 |
| 出生日期 | 選填。不輸入的話就不會計算年齡，也不會交給角色任何關於年齡的資訊（連「不知道」這件事也不會交給角色） |
| 性別、類型 | 未設定（預設）、男、女、🌈（多元）、AI、Prosthetic（電腦化義體）、Synthetic（仿生人）。**未設定**會當作人類（Human）處理。建立後可以在 Heaven's Door 中，把未設定**只決定一次**為男、女、🌈（決定後無法改回未設定，之後依下方的規則）。其他類型**只能在這裡選擇一次。** 之後能變更的內容，如[類型的差異](#類型的差異)的表格所示（[6. 編輯角色](#6-編輯角色)） |
| 電腦化前的性別 | 只有類型為 Prosthetic 時才有（從 Prosthetic 改為 Synthetic 的角色，會作為經歷保留，但不會顯示在畫面上） |
| AI 模型 | 列表中只會出現可以使用的模型（已輸入 API 金鑰，且沒有停用之供應商的模型）。初始值為「設定」的[預設的 AI 模型](#預設的-ai-模型)（為「自動」或無法使用時，為第一個有 API 金鑰之供應商的預設模型）。選擇欄的上方會顯示 AI 模型與跨供應商備援的說明，選擇欄的下方會顯示 AI 模型的備援順序、Aux 模型的備援順序、Embedding 模型（該 AI 模型的 Embedding 模型）、尋找 API 金鑰的順序。沒有可用的模型時，會提示確認 API 金鑰，以及已停用的供應商（`models.json` 的 `disabledProviders`） |
| 認知與記憶 | 與 Heaven's Door 的「認知與記憶」相同的項目與排列（依 19 個項目的編號順序：習得自我認同、「興趣關注」、「在群組聊天中，由輕量模型（Aux 模型）判斷是否需要發言」、「以滑鼠懸停顯示興趣關注、習得自我認同」、短期記憶、情節記憶、程序記憶（尚未實作）、長期記憶、自主研究、研究記憶、完整記憶、記憶衰退（無設定）、外部記憶（Web Search）、腦內會議等）。各類型的範圍與顯示也相同，變更類型時會依該類型的規則重新設定。初始值為新角色的預設（情節記憶、長期記憶、自主研究為 OFF，完整記憶與網頁搜尋為 ON。類型為 AI 時完整記憶也是 ON）。自主研究的開始門檻以 0.05 為單位。數值會限制在範圍內（大於最大值時為最大值，小於最小值時為最小值，不會出現錯誤） |
| 進階設定 | 打字速度、個性與第一句問候、「使用 system_prompt」「使用 post_history_instructions」。建立分身在 Heaven's Door 中進行 |
| 以滑鼠懸停顯示興趣關注、習得自我認同 | 位於「認知與記憶」中「在群組聊天中，由輕量模型（Aux 模型）判斷是否需要發言」的正下方。預設為 OFF。請參閱 [9. 聊天畫面](#9-聊天畫面) |
| 打字速度 | 只有人類類型（未設定、男、女、🌈）才有。寫入聊天的速度，每個字 0～1 秒（以 0.05 為單位，預設 0.1 秒，0 = 一次全部顯示。其他類型不會顯示） |
| 使用 system_prompt / 使用 post_history_instructions | 是否使用卡片的 `system_prompt` / `post_history_instructions`（預設為 OFF）。勾選後會顯示內文的輸入欄位。在這裡編輯的內文，會寫入新角色的卡片 |
| 圖片 | 用「變更圖片」選擇圖片，再以直橫 2:3 裁切要顯示的範圍。裁切的部分會成為保持原始圖片像素的 PNG（只有超過 14 MB 時才會縮小）。裁切後的圖片每邊最多 8192 px。超過時，按［新增］會被拒絕，並顯示圖片的實際大小與上限（請縮小裁切範圍，或選擇較小的圖片）。用「移除圖片」取消選擇。沒有選擇圖片時，使用讀取的角色卡圖片，沒有卡片時使用預設圖片 |
| 簡介、個性、第一句問候 | 選填。簡介是卡片的 description。之後可以用「編輯」變更 |

用「從角色卡建立」可以讀取 SillyTavern、RisuAI、Yaori 的角色卡（PNG、CHARX、JSON）。
也可以選擇 CHARX（V3）與 JSON（V3、V2）的角色卡。CHARX 與 JSON 卡中若含有主圖示的圖片本身（CHARX 中的檔案、data URL），它就會成為角色的圖片；若沒有（只有 URL、沒有圖示等），則使用預設圖片，URL 形式的圖示會原樣保留在角色的卡中（不會去取得圖片）。卡中的其他圖片（表情、背景等）會保留在角色的卡中：可以在 Heaven's Door 編輯畫面的［卡片資訊］中查看，角色也可以在聊天中把它們當作自己的圖片（例如表情）展示。
選擇 Yaori 的角色卡時，出生日期、類型、AI 模型（僅限在這裡可以選擇時）、認知與記憶、網頁搜尋、Akane Chat 中的顯示、是否使用 system_prompt / post_history_instructions 也會填入輸入欄位（ID、API 金鑰的變數名稱、分身來源的記錄不會沿用）。卡片中沒有的設定，會成為新角色的預設（例如沒有自主研究的設定時為 OFF）。
使用 SillyTavern、RisuAI 的卡片時，這些項目維持新角色的初始值。讀取沒有寫明類型的卡片（SillyTavern、RisuAI 的卡片，以及沒有類型的 Yaori 卡片）時，類型會是「未設定」。不論哪一種，在按［新增］之前都能自由變更，輸入欄位的內容會直接使用。
建立後可以在 Heaven's Door 中變更。

表情圖片不是必需的。只要有一張清楚的臉部圖片作為基準，角色就能依當下的心情畫出自己。這樣更自然，表情的範圍也更廣。角色卡裡有表情圖片的好處只在以下情況：
- 想保住這個角色特有的表情時：露出虎牙的笑法、獨特的哭臉等，只憑一張臉部圖片，AI 會用想像補足，所以每次都容易有些不同。有範本就更容易貼近（角色可以用卡片的圖片當範本來畫）。
- 速度與費用：直接展示卡片的圖片，不必等待生成，也不產生費用。適合簡短的回應。
- 不使用圖片生成時：即使沒有設定圖片模型，也能直接展示卡片的圖片來表現表情。

注意：角色要以卡片的圖片為範本畫出新的圖，需要設定圖片模型（繪圖的 AI 模型）。只是直接展示卡片的圖片，則不需要設定。

反過來，範本太多時，畫面可能被畫風或髮型的細小差異帶偏，表情也可能變得千篇一律。若要放進角色卡，笑臉、生氣、哭臉等最能表現角色特色的 2～3 張就夠了。

讀取角色卡的表情圖片，主要是為了不丟棄、而是活用為其他軟體製作的角色卡裡的圖片。不需要為自己的角色重新準備。

> **關於卡片內文中的 `{{user}}`（`<USER>`）**：這個巨集在任何聊天中，都會成為建立該角色的 USER（製作人。[USER 與聊天的成員](#user-與聊天的成員)）的名稱。不會因為交談對象或聊天而改變。不建議使用 `{{user}}`。請在卡片中直接寫出對方的名字，或用文章描述關係（例：「和哥哥○○感情很好」）。

按［新增］後，會自動進行以下的事。

1. 「新增角色」會複製 IC-Source，建立 `independent-characters\<角色ID>\`。
2. 分配空閒的連接埠（從 8021 到 8079 依序）與該角色專用的認證權杖。API 金鑰只使用在選單中儲存的 API 金鑰（在選單中刪除的 API 金鑰不會沿用）。
3. Akane Chat 會登錄並啟動角色（Akane Chat 必須正在運作。未運作時不會建立任何東西）。角色在第一次啟動時，會根據輸入的內容**自己**建立角色卡。
4. 連線後，角色會出現在管理畫面，以及建立時所選 USER（該角色的製作人）的對話列表中。

圖片之後可以用「編輯」替換。

> 若顯示「IC-Source（v…）與「新增角色」（v…）的版本不同。」，請依 [8. 更新](#8-更新) 的步驟更新 Yaori。
> 新增的角色一律會與已安裝的 Yaori 相同版本。

### 類型的差異

| | 人類（未設定、男、女、🌈） | Prosthetic（電腦化義體） | Synthetic（仿生人） | AI |
|---|---|---|---|---|
| 由來 | 血肉之軀的人類 | 把人類的大腦（心）移植到機械身體的存在 | 一開始就擁有機械身體的存在 | 沒有身體的 AI |
| 成為的方式 | 建立時選擇 | 建立時選擇（也選擇電腦化前的性別），或由人類電腦化（[電腦化](#電腦化)。也可以出於角色自己的希望。無法變回人類） | 建立時選擇，或在 Heaven's Door 中從 AI 變更（作為 AI 的記憶與 RAG 的資料會原樣保留） | 建立時選擇 |
| 之後能變更的內容 | 在男、女、🌈 之間變更，電腦化（變為 Prosthetic） | 變為 Synthetic（只有一次。無法變回 Prosthetic。電腦化的記錄與電腦化前的性別會作為經歷保留） | 無 | 變為 Synthetic（只有一次。無法變回 AI） |
| 發言的顯示 | 以打字速度打出 | 直接顯示（電腦化後，只在 48 小時的恢復期間打出） | 直接顯示 | 直接顯示 |
| 興趣關注（Active Context Domain） | 有（以角色的 Aux 模型評估，5～9 項） | 有（0～18 項。1 項以上以角色的 Aux 模型評估） | 有（0～64 項。1～18 項以角色的 Aux 模型評估，19 項以上在 PC 上排序） | 無 |
| 情節記憶、長期記憶、自主研究 | 有 | 有 | 有（自主研究沒有時段限制） | 無 |
| 完整記憶 | 有 | 有 | 有 | 有（可以開啟／關閉） |
| RAG（資料） | 有（在 Heaven's Door 中提供） | 有（在 Heaven's Door 中提供） | 有 | 有 |
| 停止方式（Heaven's Door） | 化為書本 | 選擇化為書本或維護 | 維護／重新啟動 | 維護／重新啟動 |
| 未來（[路線圖](ROADMAP.md)） | 只存在於想像中 | 五感、裝上義體（5.x 以後） | 五感、裝上義體（5.x 以後） | 到語音聊天為止 |

### 夜間睡眠

類型為 Human・Prosthetic 的角色晚上會睡覺（AI・Synthetic 不睡覺）。

- 就寢與起床時間依年齡決定：20 多歲以下 22:00–8:00，30–40 多歲 0:00–8:00，50 歲起 0:00–6:00（沒有出生日期時 0:00–8:00）。時間依應用程式的時區計算。
- 可在角色編輯畫面「進階設定」的「就寢與起床時間」中更改。兩個時間相同則不睡覺。也可以設成白天睡覺的時間。
- 與人交談時，過了就寢時間也會保持清醒，對話結束（10 分鐘沒人說話）後入睡。感到安心時，也可能在對話中途睡著。
- 晚於就寢時間入睡的那天，會相應晚起。
- 睡著時被搭話，不會回答，或以夢話回應。連續搭話 3 次會醒來，對話結束後再次入睡（起床時間不變）。在群組中，只有人的發言算作搭話。
- 到了行程提醒的時間會醒來告訴你，然後再次入睡。
- 睡著時不進行自主研究，不在社群網路或論壇上發文，也不會主動搭話（不做初次問候，也不說後來想起的事）。

### 從 SillyTavern 複製

在 SillyTavern 中使用的角色、人設、群組、聊天記錄、API 金鑰，可以用「從其他系統複製」（`http://127.0.0.1:8013/`）複製到 Yaori。
**SillyTavern 內建的角色「Seraphina」及其世界觀設定（Lorebook），基於著作權的考量，不會複製（已從複製的對象中排除，其聊天也不會複製）。** 畫面的最上方也會以紅字顯示。是否排除，是依卡片的檔名（`default_Seraphina.png`）決定的。您自己建立的角色，即使顯示名稱相同，只要檔名不同就能複製（這個檔名的卡片，即使是您自己建立的也會被排除）。
從選單（☰）中「從 SillyTavern／RisuAI 複製」的［選擇 API 金鑰與角色來複製］開啟（未啟動時會啟動。複製成功過一次，或角色達到 5 個以上之後，改在「設定」的同一欄位）。上方的「複製來源：」一開始為「從 SillyTavern 複製（β 版）」。**在尚未輸入 API 金鑰的最初狀態下也能使用**（可以直接帶入 SillyTavern 的 API 金鑰）。

「從其他系統複製」只會**讀取** SillyTavern 的檔案，不會變更。Yaori 中既有的角色、USER、群組、聊天也**不會變更**（只有以 SillyTavern 卡片整合之角色的卡片例外。見下文）。只會新增缺少的部分。

1. **「選擇 SillyTavern 的資料夾」**：按下藍色按鈕會開啟資料夾選擇（Windows 的資料夾選擇。Linux 為 zenity 或 kdialog 的對話框）。在 macOS 上是 Mac 內建的資料夾選擇視窗。選擇 SillyTavern 的安裝資料夾（有 `config.yaml` 的資料夾）後，會立即讀取（無法使用資料夾選擇時，會顯示輸入欄位，請輸入資料夾後按「讀取」）。`config.yaml` 中 `dataRoot`（預設為 `data`）下各使用者的資料，以及舊版 `public\` 的形式都能讀取。讀取前請先結束 SillyTavern（讀取後 SillyTavern 的檔案若有變動，複製不會開始，進行中則會停止）。
2. **確認複製的內容並選擇**：
   - 畫面上方會顯示以下提醒：「**勾選的聊天，會納入參與過的角色的記憶。不想納入記憶的聊天，請取消勾選。請不要刪除原本的聊天檔案。**」不複製的聊天，只要在聊天記錄清單中取消勾選即可。請不要刪除 SillyTavern 或 RisuAI 的檔案（複製只會讀取原檔案，絕不變更，因此取消勾選的聊天與複製了的聊天，都會照樣留在原處）。
   - 角色、人設、聊天（每個聊天檔案）會以**全部選取的狀態**顯示（「複製」的勾選。各欄位有「全部選取」「全部取消」）。取消勾選的項目不會複製。需要輸入出生日期或類型等的，只有選擇的項目。取消的項目，之後再讀取一次並選擇，就會在那時複製。
   - **角色**：ID 會自動設定，不會顯示。出生日期若在卡片中寫成「生年月日: 2001年4月2日」「Date of birth: April 2, 2001」這樣，就會自動填入。沒有寫的話就保持空白（選填。保持空白時不會使用年齡）。類型（未設定、男、女、🌈、AI、Prosthetic、Synthetic）在卡片中沒有 Yaori 的類型時為「未設定」。必要時請選擇。
   - **整合到既有的角色**：在角色那一列的「Yaori 的角色」中，除了「新角色」之外，Yaori 中的每個角色都可以選擇以下 2 種。整合後不會建立新角色，該角色的聊天檔案會成為整合目標角色的群組聊天，並進入整合目標角色的記憶。整合目標角色的製作人不會改變。
     - 「既有的（名稱）（Yaori 的角色卡）」：Yaori 角色的卡片維持原樣。
     - 「既有的（名稱）（SillyTavern 的角色卡）」：把卡片的內文（名稱、說明、個性、情境、第一則訊息、對話範例、系統提示詞、對話記錄後的指示）與圖片，替換為 SillyTavern 卡片的內容（SillyTavern 卡片的說明為空時，說明維持原樣）。ID、出生日期、類型、AI 模型、記憶的設定、製作人、電腦化的記錄等 Yaori 的設定全部維持原樣。卡片由角色自己改寫，因此**需要先啟動整合目標的角色**（未啟動時會顯示原因，複製不會開始）。1 個角色能納入的 SillyTavern 卡片只有 1 張。改寫只有 1 次，再次複製也不會改寫。
     - Yaori 中若有同名（不區分前後的空白與大小寫）的角色，會選取「既有的（名稱）（Yaori 的角色卡）」。沒有的話為「新角色」。
   - **人設 → USER**：對每個選擇的人設（以及在聊天中出現的 USER 名稱），建立新的 USER，或分配給既有的 USER。若有同名的 USER，會選取該 USER。新 USER 的出生日期可以不填。人設的圖片與說明（簡介）也會複製。只有圖片未能複製時，USER 仍會建立，結果中會顯示「（名稱）（ID）已複製到 Yaori，但其圖片未能複製。再次執行複製即可只重新傳送圖片（不會重複建立 USER）。」
   - **製作人**：複製之角色的製作人（個別聊天會屬於該 USER。[USER 與聊天的成員](#user-與聊天的成員)），是該角色的聊天檔案中（SillyTavern 群組的聊天不計算）**發言最多的人設所複製成的 USER**。分配給同一個 USER 的人設，發言會合併計算。數量相同時，為第一則發言較早的一方。發言的人設一個都沒有複製時，為複製時在 Akane Chat 中選擇的 USER。角色那一列會顯示「製作人：…」（會依人設的選擇方式而變化）。
   - **個別聊天為空**：複製之角色的個別聊天（1 對 1）中不會匯入任何內容。會從空白開始，複製後可以正常使用。
   - SillyTavern 的卡片經常使用 `{{user}}`。在 Yaori 中，`{{user}}` 在任何聊天中都會成為該角色製作人的名稱，不會因人設而改變。必要時，請在複製後用 Heaven's Door 改寫卡片內文（不建議使用 `{{user}}`）。
   - **聊天記錄**：SillyTavern 的**1 個聊天檔案，會成為 Yaori 的 1 個群組聊天**（角色的聊天與群組的聊天皆同）。列表中會依每個檔案顯示標題（檔名）、屬於哪個角色／群組、則數、發言的人設。只有當該角色（群組的聊天則為至少 1 位成員），以及在該檔案中發言的人設全部都被選擇時，才能複製該聊天。不符合的聊天無法勾選，並顯示理由（「未選取角色」「未選取的人設：…」等）。
     - 成員：角色的聊天為該角色。群組的聊天為群組成員與在該檔案中發言的角色中，有選擇的角色（沒有選擇之角色的發言不會匯入。之後即使複製該角色也不會補上）。
     - USER 的成員：在該檔案中發言之人設所複製成的 USER 中，存在於 Akane Chat 的 USER（包含複製途中建立的 USER）全部。沒有發言人設的檔案（只有問候的檔案等），角色的聊天為該角色的製作人，群組的聊天為複製時在 Akane Chat 中選擇的 USER。
     - 複製的聊天是過去的事實，所以不會邀請，而是直接成為成員。沒有可匯入訊息的檔案不會複製，並會作為注意事項顯示。
     - 資料夾：角色的聊天檔案，會放進該角色（整合時為整合目標角色）的資料夾（在對話列表中與角色的個別聊天同為 1 列。[對話列表的資料夾](#對話列表的資料夾)）。群組的聊天檔案，會放進以 SillyTavern 群組名稱命名的資料夾。
   - **群組**：每個 SillyTavern 群組都有勾選（一開始全部選取）。取消勾選的群組，其所有聊天檔案都不會複製，聊天記錄欄位中的那些檔案也無法勾選。
   - **API 金鑰**：把 SillyTavern `secrets.json` 中 OpenAI、Anthropic（Claude）、Google（Gemini）、xAI、Meta、Sakana 的 API 金鑰，以與選單「API 金鑰」相同的方式儲存（供今後建立的角色使用，以及所有角色的 `.env`）。已有 API 金鑰的項目，會選取「維持目前的 API 金鑰」。Sakana 的 API 金鑰（`fish_…`，或指向 Sakana 之自訂連線的 API 金鑰），會用該 API 金鑰向 Sakana 的 API 查詢，自動判斷是按量計費（Namazu）還是訂閱（Fugu）。無法確認時，請選擇儲存位置。API 金鑰不會顯示在畫面上。
   - **不會複製的內容**：隱藏的訊息（hidden）、未選擇的 swipe、推理（reasoning）、圖片等附件、聊天的中繼資料、沒有內文的訊息。會顯示它們的數量。
   - **世界觀設定（Lorebook）**：SillyTavern 的世界觀設定檔案（World Info：`worlds` 資料夾中的 .json）不會複製。角色卡中帶有世界觀設定（character_book）的角色作為**新角色**複製時，卡中的世界觀設定會在該角色第一次啟動時放入 RAG（[世界觀設定（Lorebook）](#世界觀設定lorebook)）。**合併到既有角色**時，即使選擇「（SillyTavern 的角色卡）」，也只會取代卡的內文與圖片，卡中的世界觀設定不會放入。沒有複製的世界觀設定，之後可以在 Heaven's Door 的 RAG 或聊天的［編輯世界觀設定］中，用［讀取檔案］讀入 .json。
3. **「複製」**：依 API 金鑰 → USER → 角色（以「新增角色」建立）→ 群組（每個聊天檔案）→ 聊天記錄的順序複製。會顯示進度，完成後會顯示結果（建立的項目、已複製而略過的項目、每個聊天匯入的則數）。人設沒有對應 USER 的發言，或該 USER 已不在 Akane Chat 中的發言，不會匯入而是略過，若有 1 則以上，結果中會顯示「在 Akane Chat 中沒有 USER 的人設的發言 {則數} 則，已略過未匯入。」（該聊天的其他發言會匯入）。

關於聊天記錄：

- 不會把聊天檔案彼此連接起來。分支（Branch）的檔案也會成為 1 個聊天，連同從原聊天複製過來的開頭，原樣匯入。
- 聊天的標題，是從檔名去掉副檔名（`.jsonl`）後的名稱（換行等控制字元會改為空白，最多 120 個字）。聊天的 ID 由標題產生，不會與其他 ID 或 Windows 的保留名稱重複。
- 記憶：每個角色都會把自己為成員的所有聊天，納入自己的記憶（群組的聊天會進入其所有成員角色的記憶）。
- 日期時間依 SillyTavern 的記錄。只有在 1 個聊天中日期時間倒退的發言（或沒有日期時間的發言），會改為該聊天中前一則發言緊接之後的時間。沒有寫明時區的日期時間，會當作 Akane Chat 時區的時間處理。
- 複製的角色會以與新建立之角色相同的設定（情節記憶、長期記憶為關閉，完整記憶為開啟）開始。保持記憶不會產生 AI 費用。各角色會在運作中，把匯入的聊天納入自己的記憶（完整記憶）。複製的角色不會對匯入的記錄進行第一句問候或回覆。
- 複製後有人寫入過的聊天，不會匯入記錄（會顯示理由）。

再次執行時、中途停止時：

- 複製過的內容由「從其他系統複製」記錄（`servers\d4c\data\ledger.json`。聊天以檔案為單位）。再次讀取時，已複製的項目會顯示為「已複製」，複製時只會新增缺少的部分。
- 中途發生錯誤時，到那時為止已複製的內容會保留。排除原因後按「繼續」，就會從中斷處接著複製。結束「從其他系統複製」時，會先寫完正在寫入的 1 項再停止，之後可以繼續。
- **沒有一步就能還原複製的方法。**若想能夠回到複製前，請在複製前先備份（[11. 資料的位置與備份](#11-資料的位置與備份)）。要回到複製前的狀態，請還原那份備份。
- 複製後用平常的操作能刪除的內容，以及會留下、不會恢復的內容：
  - **群組（複製的聊天）**：可以在「設定」的群組編輯中刪除。Akane Chat 的聊天記錄會刪除，但角色已經接收的對話與記憶會留在角色那裡（[群組](#群組)）。
  - **USER**：可以在「設定」→「使用者／人設」中刪除（身為角色製作人的 USER 無法刪除；[USER 與聊天的成員](#user-與聊天的成員)）。
  - **角色**：沒有刪除角色的操作。不需要的角色請進行帳號 BAN（[7. 角色的帳號 BAN](#7-角色的帳號-ban)）。被 BAN 的角色的資料夾（記憶、對話、卡）會保留。
  - **API 金鑰**：複製的 API 金鑰和選單的「API 金鑰」一樣儲存，因此不會回到複製前的金鑰。要換回之前的金鑰，請在「API 金鑰」中重新輸入，或用「刪除 API 金鑰」刪除。
  - **合併的角色的卡**：被「（SillyTavern 的角色卡）」取代的卡的內文與圖片，用平常的操作無法恢復。請在 Heaven's Door 或角色的「編輯」中重寫，或還原複製前做的備份。

複製期間無法使用 Heaven's Door（嘗試開啟時會顯示理由）。禮賓助理與管家在複製期間也不會新增，而是在結束後回到對話列表時新增。Heaven's Door 開著時無法開始複製。複製正在寫入的期間，在 Akane Chat、Heaven's Door、「新增角色」的畫面中進行任何變更操作（傳送發言、變更 USER 或群組、設定等），都會顯示「複製期間無法操作」，且不會有任何改變（只看的操作與「結束」可以進行）。複製完成或停止後，就能恢復正常使用。
需要 Akane Chat 與「新增角色」（「新增角色」未啟動時，「從其他系統複製」會請求啟動）。由「從其他系統複製」啟動的「新增角色」，會在複製結束時（不論成功、錯誤或停止）由「從其他系統複製」停止（結果中會顯示）。複製前就已啟動的「新增角色」會繼續運作。「從其他系統複製」的畫面會保持顯示結果的狀態。

### 從 RisuAI 複製（α 版）

在 RisuAI 中使用的角色、人設、群組、聊天記錄、API 金鑰，也能複製到 Yaori。**這是 α 版**。複製後請確認內容。從與 SillyTavern 相同的入口（選單（☰）中「從 SillyTavern／RisuAI 複製」的［選擇 API 金鑰與角色來複製］）開啟，在上方的「複製來源：」選擇「從 RisuAI 複製（α 版）」。RisuAI 的資料**只會讀取**，不會變更。

- **選擇的資料夾**：以下其中之一。
  - 桌面版 RisuAI 的資料資料夾（有 `database` 資料夾的資料夾。在 Windows 上通常是 `%APPDATA%` 下的 RisuAI 資料夾）。
  - 有以 RisuAI 設定中的「備份」儲存之 `.bin` 檔案的資料夾（有多個時，讀取最新的一個）。以網頁版 RisuAI 帳號建立的加密備份無法讀取。
- **角色**：RisuAI 沒有角色卡的檔案，因此「從 RisuAI 複製」會根據角色的內容（說明、個性、情境、第一則訊息、對話範例、系統提示詞等）與圖片建立角色卡，再以「新增角色」建立。圖片不是 PNG 時，會成為素色的圖片（之後可以在「編輯」中變更）。
- **聊天記錄**：RisuAI 的**1 個聊天，會成為 Yaori 的 1 個群組聊天**（聊天的名稱為標題）。RisuAI 中不會留在聊天裡的第一句問候（角色卡的第一則訊息，或選擇的其他問候），也會作為聊天的第一則發言複製。註解與停用的訊息不會複製。冷儲存（一段時間沒有使用的聊天）也會讀取。找不到或無法讀取冷儲存中的聊天時，會顯示與空聊天相同的提醒「沒有可匯入訊息的聊天檔案不會複製：…」，該聊天不會複製。在冷儲存中找不到角色的資料時，會顯示「在 RisuAI 的冷儲存中找不到 … 的資料。只複製名稱與圖片。」。記錄是真的為空還是無法讀取，請用預覽中的數量與提醒來確認。請不要刪除原始資料。
- **人設 → USER**：對 RisuAI 的每個人設，建立新的 USER，或分配給既有的 USER。USER 的發言，會作為與聊天綁定之人設（沒有的話為當時選擇的人設）的發言複製。
- **API 金鑰**：把 RisuAI 中 OpenAI、Anthropic（Claude）、Google（Gemini）的 API 金鑰，以與選單「API 金鑰」相同的方式儲存。
- 其他（選擇方式、整合、製作人、再次執行時、複製期間的限制）都與「從其他系統複製」相同。

---

## 6. 編輯角色

「設定」→「角色」的［編輯］，或選單（☰）中「角色（AI）」的［編輯］。兩者都會把相同的畫面疊在聊天畫面上方開啟。

角色停止時也能編輯。角色醒著時，按［儲存］後角色會當場自己改寫。停止時，儲存的內容會從角色下次啟動開始使用。

要用 Heaven's Door 的［記憶讀寫］（完整的編輯）寫入記憶的檢視、編輯等內容時，請先用「化為書本」停止角色，再開始編輯（其他畫面正在編輯該角色時，要等那個編輯結束。請參閱「4. 啟動與停止」）。

［編輯］中除了名稱、AI 模型、簡介（卡片的 description）、角色圖片之外，還會出現以下項目（出生日期與性別、類型只會顯示）。

- AI 模型右側的［進階設定］（該角色 AI 模型的設定。從下次啟動開始使用）
- 「認知與記憶」（習得自我認同、興趣關注、群組聊天中是否需要發言的判斷、懸停顯示、短期記憶、情節記憶、長期記憶、研究記憶、完整記憶、外部記憶（Web Search）。依 19 個項目的編號順序。類型為 AI 的角色無法勾選「自主研究」）
- 「進階設定」（打字速度、就寢與起床時間、個性（personality）、第一句問候（first_mes）、是否使用角色卡的 system_prompt 與 post_history_instructions）

下列項目不在［編輯］中（請用 Heaven's Door 的［記憶讀寫］進行）：記憶的「編輯」「檢視」、AI 與 Synthetic 以外角色的 RAG 資料、建立分身、變更性別、類型與出生日期，以及「在回覆下方顯示腦內會議與深思的內心交流」。

對已喚醒角色所做的變更，由角色自己寫入自己的角色卡，不必重新啟動就會立即生效。
- **AI 模型的[進階設定]**：用 AI 模型選擇欄右側的按鈕，可以針對這個角色的 `models.json` 變更所選 AI 模型的細部設定（與設定畫面中「預設的 AI 模型」的[進階設定]相同的項目）。由角色自己儲存，**從角色下次啟動時起**使用（在那之前維持目前的設定。已儲存但尚未使用的設定，會在開啟時如此標示）。用 Aux 模型右側的[進階設定]，也能以同樣方式變更該 Aux 模型的設定。可選的只有該 AI 模型能使用且實際會送出的值，無法通過與啟動時相同檢查的設定不會被儲存。

> **角色卡內文中的 `{{user}}`（`<USER>`）**在任何聊天中都會變成製作人的名稱，不建議使用（請見[輸入的項目](#輸入的項目)中的注意事項）。

Heaven's Door 編輯畫面中 AI 模型的右側也有 **[進階設定]**，與 Akane Chat 的「編輯」一樣，可以變更該角色 `models.json` 的設定（也包括 Aux 模型的[進階設定]）與 Embedding 模型。儲存的設定會從下次喚醒角色時起使用。Embedding 模型的［確認連線］會透過運作中的角色來測試（沒有任何角色在運作時無法確認）。

Heaven's Door 的編輯畫面與「新增角色」的排列相同（[畫面的排列](#畫面的排列)）。
Heaven's Door 的編輯畫面也有 **［讀取角色卡］**（最上方）與 **［參與 SNS／討論區］**（性別、類型說明的下方）。用［讀取角色卡］選擇角色卡（PNG、CHARX、JSON）後，會填入名稱、個人簡介、個性與第一句問候，按［儲存］會寫入這些內容與角色卡的圖片（性別、類型、出生日期與其他設定不會改變。用［移除角色卡］可以回到讀取前的狀態）。［參與 SNS／討論區］與 Akane Chat 的「編輯」一樣有［設定］與［連線］／［中斷連線］，但因為角色已化為書本（已停止），設定與［連線］／［中斷連線］會在**角色下次被喚醒時**由角色自己寫入自己的 `.env`（在那之前會顯示「這項變更會在角色下次啟動時設定。」）。［確認連線］可在角色啟動中時，於 Akane Chat 的「編輯」中使用。Akane Chat 的「編輯」依序為：名稱 ｜ 性別、類型 ｜ 出生日期這一列、AI 模型、個人簡介、角色圖片。

在 Heaven's Door 的［記憶讀寫］中，可以在名字右側填寫暱稱。簡介等中的 `{{char}}` 會變成暱稱。「進階設定」中有情境（角色與你的關係以及舞台，每次都作為角色的人物形象傳遞）、其他問候、群組專用問候和「新聊天的開始方式」。選擇「每次從不同的候選中選擇」後，新的一對一聊天會以第一句問候和其他問候中的一則為參考開始（每個聊天不同，同一個聊天始終相同）。群組專用問候在還沒有任何角色說過話的群組聊天中作為參考。所有問候都只是參考，角色會用自己的話說話。［卡片資訊］中還會顯示作者備註（先顯示介面語言的）、出處、建立日期和更新日期。這些都只能檢視。建立日期在建立角色時寫入（角色卡中已有則不變），更新日期在匯出角色卡時寫入。

自主研究的閾值、間隔與時刻，只在勾選「自主研究」時顯示（類型為 AI 的角色無法勾選「自主研究」，所以不會出現）。情節記憶、長期記憶、完整記憶的說明，分別顯示在各自的勾選框正下方。
圖片用名稱之前那一列的「變更圖片」（畫面左下方也有）替換，並可用同一列的「匯出」匯出角色卡（Akane Chat 與 Heaven's Door）。

ID 不會顯示，也無法變更。類型無法在 Akane Chat 中變更。在 Heaven's Door 的編輯畫面（先用「化為書本」停止角色）中，
可以做到：把未設定一次性決定為男、女或 🌈（會顯示確認。無法回到未設定）、在男、女、🌈 之間變更（會顯示確認）、從男、女、🌈 電腦化（見下文），以及從 AI 變更為 Synthetic（仿生人）（會顯示確認。無法回到 AI）、從 Prosthetic 變更為 Synthetic（會顯示確認。只能一次，無法回到 Prosthetic。電腦化的記錄與電腦化前的性別會作為經歷保留）。維持未設定時無法電腦化。
其他變更（變更為 AI 或未設定、從 AI 變更為 Synthetic 以外的類型、從 Prosthetic 變更為 Synthetic 以外的類型、從 Synthetic 變更）都無法進行。
角色卡中沒有寫類型的角色，不會出現在 Heaven's Door 的清單中，而會以「角色偵測錯誤」顯示該角色的錯誤（無法編輯也無法建立分身。其他角色照常可用）。該角色本身在啟動時也會因錯誤而停止。尚未決定類型的角色，其角色卡中寫的是「未設定」。
出生日期也可以留空。留空時不會計算年齡。

### 人格單元

除了角色卡本身，角色的心中還可以有其他人格（各自的認知、記憶和AI模型）。在 Heaven's Door 的編輯畫面中（先用「化為書本」讓角色停下），按「人格單元」的［編輯］，為每個人格填寫以下內容，然後按［儲存］。角色下次啟動時開始使用。

- ID、名稱、說明（是怎樣的人格）、AI模型（不選則與角色卡相同）、放在前面的話題
- 出現的契機：其話題出現在前面時、對話語言（如 `en`、`pt-BR`）是其中之一時、角色夜裡學到的看待方式（按名稱填寫）主導回覆時、被別人叫到名字時。角色也可以自己選擇讓某個人格出現。
- 是否回去：如果不勾選「保持替換狀態」，契機結束時就回到角色卡本身（被叫出來的人格和角色自己讓其出現的人格，在角色於其他聊天中回覆時回去）。
- 記憶方式：「共享」使用角色卡的記憶。「分開」只使用自己的記憶。「單向（附身）」讀取自己和角色卡的記憶，角色卡一方不讀取它的。「加入外部記憶（降神）」帶來自己的記憶，角色卡一方也會讀取。所有記憶都在角色的同一記錄中，不會消失。

### 角色卡的大小

若角色卡（個性、說明等）對所選的 AI 模型來說太大，Akane Chat 的「編輯」、Heaven's Door 的編輯畫面、新增角色的畫面，以及 D4C 的複製確認中，會在說明下方顯示「這個 AI 模型（…）的上限約為 … 字。目前的角色卡（個性、說明等）約有 … 字，放不進去。請改為約 … 字以下（這樣才能留下用於對話與記憶的部分）」。上限不是固定的數字，而是從該 AI 模型一次能讀取的長度中，扣除規則與對話所需的份量計算出來的（本機 LLM 則是依實際計算的 token 數調整後的值）。超過該 AI 模型一次能讀取長度的 4 分之 1（建議值）時，會顯示建議的大小與「能用於對話與記憶的部分會變少」。即使超過上限也能儲存，角色會只依最新的發言來說話。

### 電腦化

男、女、🌈 的角色會經由下列 2 種途徑電腦化。

- **意外事故**：在 Heaven's Door 的編輯畫面中，把類型選為「Prosthetic（電腦化義體）」。這表示角色遭遇意外事故，接受了緊急的電腦化手術（會顯示確認）。
- **角色自己的希望**：只有當角色從自己的記憶與對話中真心想要電腦化，並且與個別聊天的對象（您）談過之後，才可能在那個聊天中用自己的話請您一起去醫院。
  這時聊天下方會顯示「（角色名稱）希望進行電腦化。您同意並陪同前往手術嗎？」與 YES / NO（只會顯示給該角色的製作人，在回答之前重新載入也會保留）。
  選 YES，角色會自己進行電腦化。選 NO 則什麼都不會改變（角色會記得被拒絕，也可能再次請求）。即使角色已停止，回答也會在它啟動時送達。

無論哪種途徑，電腦化都如下所述。

- **無法復原**。儲存後就無法回到男、女、🌈。
- 「電腦化前的性別」會填入目前的性別（男、女、🌈），且無法變更。
- 認知與記憶的設定會原樣沿用。興趣關注（Active Context Domain）的範圍會擴大為電腦化義體的 0～18。
- 電腦化後的第一次啟動時，會重建興趣關注（只有 1 次）。

**恢復**：從手術時刻起每 24 小時變化一次。

| 手術後 | 發言的顯示 | 在各聊天的第一則發言中加入的一句話（以角色自己的話） |
|---|---|---|
| 0～24 小時 | 每 1 個字 1 秒打出來 | 因為剛接受電腦化手術，還無法好好使用義體，為寫得慢而道歉（若是意外事故，也會提到因事故接受了緊急手術） |
| 24～48 小時 | 以身為人類時的打字速度（沒有設定則為 0.1 秒） | 已經習慣，能像以前一樣書寫 |
| 48 小時～ | 配合 AI 書寫的速度直接顯示（電腦化義體） | 很舒適，能立刻書寫 |

這句話在各聊天中每個階段只說 1 次（角色重新啟動也不會重複）。48 小時以後的那句話之後，就不會在該聊天中再加入電腦化的話題。其他沒有任何改變。

SillyTavern 角色卡的 `system_prompt` / `post_history_instructions`，只有在 Heaven's Door 進階設定的「使用 system_prompt」「使用 post_history_instructions」中
針對各角色設為 ON 時，才會用於產生發言（預設為 OFF。`system_prompt` 會附加在 Yaori 的指示之後，不會取代它）。
在 Heaven's Door 中，勾選後會顯示角色卡中寫的內文（唯讀）。

「以滑鼠懸停顯示興趣關注、習得自我認同」（位於「認知與記憶」中「在群組聊天中，由輕量模型（Aux 模型）判斷是否需要發言」的正下方）與「打字速度」（進階設定），用來決定每個角色在聊天畫面上的呈現方式（在 Heaven's Door 中變更。建立時可在「新增角色」中選擇）。設定會儲存在角色自己的角色卡中，Akane Chat 只是依照角色告知的值來顯示。

- **以滑鼠懸停顯示興趣關注、習得自我認同**：預設為 OFF（沒有這項設定的既有角色也是 OFF）。只有設為 ON 的角色，在聊天畫面中把指標移到頭像上時，才會顯示興趣關注、習得自我認同與研究狀態（關閉了習得自我認同的角色，不會顯示習得自我認同）。類型為 AI 的角色沒有興趣關注，所以也沒有這項設定。
- **打字速度**：只適用於人類類型（未設定、男、女、🌈）。在聊天中書寫的速度，每 1 個字 0～1 秒（以 0.05 為單位，預設為 0.1 秒，0 = 一次全部顯示）。超出範圍的值會被收進範圍內。

### 完整記憶的編輯

在 Heaven's Door 的編輯畫面（先用「化為書本」停止角色）的「認知與記憶」中，按「完整記憶」標題右側的「編輯」，就能查看角色的完整記憶（對話的記憶本身），並加以改寫或刪除。

- 改寫、刪除與新增的對象，只限角色與製作人的 1 對 1 聊天。群組聊天的記憶由所有參與者共同記得，所以無法編輯。
- 依由新到舊的順序，每次顯示 50 筆。超過 50 筆時，可以用「← 較舊」「較新 →」移動，並會顯示目前正在顯示的是全部中的第幾筆。在搜尋欄中，可以從內文或發言者的名稱來尋找（內文的搜尋會忽略空白與符號、全形與半形、大小寫的差異。無論記憶有幾年份，都只讀取畫面上顯示的 50 筆）。搜尋會從該角色記得的所有聊天（1 對 1 與群組）中尋找。群組聊天的發言會附上「在聊天 … 中」顯示，只能查看，無法改寫。用右上的「×」或右下的「關閉」關閉。
- 用「重建索引」，可以從所有記錄重新建立角色的記憶索引（用於搜尋與想起、由記錄製作的副本）（會顯示確認。記憶本身不會改變）。這是索引不存在、過舊或與記錄不一致時的處理方式，平常不需要按（角色在啟動時也會做同樣的確認與重建）。
- 用「編輯」改寫內文，用「刪除」把該則發言從角色的記憶中抹去（會顯示確認。無法復原）。改寫過的發言會顯示「（已改寫）」。
- 用「＋新增」可以在最新的發言之後，用各發言的「在這之後新增」可以在該發言之後，新增一則發言。選擇發言者（角色自己或製作人）並輸入內文。時刻會落在前後發言之間，並顯示「（已新增）」。新增的發言也和改寫一樣，只會進入角色的記憶（不會出現在 Akane Chat 的聊天記錄中）。
- **改變的只有角色的記憶。** Akane Chat 的聊天記錄（畫面上顯示的對話）不會改變。角色的記憶與聊天記錄會處於不一致的狀態。角色有時會察覺這個不一致，但沒有讓它察覺的機制。
- 角色會當作從一開始就是如此來記得。下次喚醒時，角色會依改寫後的記憶重建下列內容。
  - 即時對話：依改寫後的記憶讀取。
  - 情節記憶：從改寫後的記憶重建。
  - 長期記憶：放下從改寫、刪除、新增的發言周圍所建立的記憶，再從改寫後的記憶重新取入其前後的對話（在對話中斷 60 分鐘時進行。長期記憶關閉期間會等待，開啟時再進行）。
  - 興趣關注：會先重設一次，再重新建立。
  - 習得自我認同不會改變。
- 即時對話、情節記憶與長期記憶都是從完整記憶建立的，所以沒有「編輯」按鈕（長期記憶可以用「檢視」查看）。

### 長期記憶的檢視，研究記憶與習得自我認同的編輯

在 Heaven's Door 的編輯畫面（先用「化為書本」停止角色）的「認知與記憶」中，可以查看或修正下列內容。

- **長期記憶**（標題右側的「檢視」）：可以依由新到舊的順序，查看角色記得的長期記憶（何時、來自哪個聊天的記憶，以及重要度）。長期記憶是從完整記憶建立的，所以只能查看。要修正時，請編輯完整記憶。
- **看待事物的方式**（長期記憶「檢視」視窗中的［看待事物的方式］）：可以查看角色每晚形成的各場景的看待方式，以及每次回覆混入了哪些看待方式（僅檢視）。在［表格］中按清單每列的［追溯依據］，或在［圖表］中按所選看待方式下方的［追溯依據］，會分別依由新到舊、每次 50 筆顯示形成該看待方式的回覆（時間、地點、話題、內心，以及角色的回覆和其前一則發言）和與之連結的預想（應驗或落空；落空的還有實際發生的事）。按［更早］會在下方追加之前的 50 筆，可以全部追溯。包含對方立場的看待方式依人區分，所以與另一位立場相同的人的看待方式是另一列。透過更新沿用下來、由對多個人的回覆形成的看待方式維持原樣（不混入任何回覆），其依據顯示到沿用時為止的回覆。
- **記憶鞏固**（長期記憶標題的右側，「檢視」的左邊）：為還沒有 Embedding 向量的記憶和圖片立即產生向量，過去的也全部包含在內：長期記憶、情節記憶的片段，以及角色記得的聊天圖片（圖片僅限使用支援圖片的 Embedding 模型的角色）。按下後，標題下方會顯示進度列和「已完成數/總數」，結束時顯示「已鞏固 nn/nn。」。數量依每則記憶、片段或圖片，並依角色使用的每個 Embedding 模型各計 1 個。向量由角色自己的程式用角色的 API 金鑰和 Embedding 模型產生，因此會產生 Embedding 的使用費。向量已經齊全時，不傳送任何內容就結束（「沒有尚無向量的記憶和圖片。」）。無法計算記憶和圖片時，會顯示「無法鞏固記憶」及其理由。未能產生的部分（沒有 API 金鑰、AI 服務沒有回應等）會寫入記錄並維持無向量狀態，下次按下按鈕時或角色平時產生向量時（例如夜間整理之後）再產生。關閉編輯畫面後，即使正在產生，也會在告一段落處停止（此前產生的會保留）。產生期間不能「喚醒」該角色。 產生期間的 Embedding 呼叫，若 AI Model Activity 正在執行，會立即作為該角色的呼叫顯示在 AI Model Activity 中。因 AI Model Activity 停止而沒有送達的呼叫，在鞏固結束時不會顯示，會在角色下次啟動時交給 AI Model Activity。
- **研究記憶**（Semantic Knowledge。「編輯」）：可以連同出處一起，查看角色透過自主研究、附件等學到的知識。可以改寫內文與刪除。知識會以角色 1 對 1 聊天的語言記錄（其他語言的資料會翻譯後記錄）。
- **知識的可信程度（可信度）**：剛學到的知識是「等待對照」（可信度 0.30。出處只有 1 個）。要不要對照、要查什麼、怎麼查，由角色自己決定（見下方的「自己進行的研究」）。對於等待對照的知識，角色也會參考自己最近 14 天的對話中談過的內容。在對話中決定的事（例如「先放著不動」），只要想法沒有改變，就會照樣受到尊重。對照時，會讀取頁面中出現知識所述內容（人名、年份、用語）的所有部分（都沒有出現時則讀開頭）。對照後的知識，有支持的出處時為 0.55 以上，沒有時為 0.40（已對照、無佐證），有反對的出處時為 0.12。支持分成 2 種記錄。**已在原典確認**（讀了知識所述的論文或資料本身，確認上面確實這樣寫。能知道的只到「上面這樣寫」為止）與**其他網站的支持**（與原本的出處不同的網站，沒有引用或轉載原本的出處，也不是原本的出處標明「取自這裡」的文章。一篇文章與它的轉載也只算 1 個。同一網站無論有幾頁都算 1 個）。可信度的階段依兩者的合計而定：1 個為 0.55，2 個為 0.72，3 個以上為 0.82～0.90。Google Scholar、Semantic Scholar、ResearchGate 等書目網站，彼此視為同一個出處，既不算作支持，也不算作原典確認。取得的頁面會記錄其類型（內文、摘要、書目頁面、搜尋畫面、確認畫面、其他）。因為即使是同一個 PMC 或 Google Scholar，有時是論文的內文，有時則是連線確認或錯誤的畫面（例如「目前系統無法執行處理」）。從確認畫面不會讀取任何內容（既不取出新的知識，也不用於對照）。搜尋畫面不用於對照。關於畫面顯示的知識（被引用次數、搜尋結果筆數、「找不到」、確認畫面的文字、Cookie 或登入的提示、「已儲存到我的圖書館」、關於 AI 回答的注意事項等）不會列為對照的候選，即使對照了，也不算作原典確認或佐證。新學習時，關於頁面或網站本身的文字，也會依意義而不是依措辭清單來判斷，不予取出。每項知識都會記錄學到它的頁面類型（未記錄類型的頁面為「類型不明」）、該頁面是否也被取出了畫面上的顯示、該頁面是否有內容（只有搜尋、書目或確認畫面時為「沒有」），並且也讓角色看到。從沒有內容的頁面（只有搜尋、書目或確認畫面）學到的知識，在原典尚未確認時，第一個支持它的其他網站會記錄為「第一次讀取」，不算作佐證（維持已對照 0.40。下一個網站支持時為 0.55）。從類型不明的頁面學到的知識不適用這種處理。其他記錄不會改變可信度，而是讓角色自己判斷輕重的材料。在其他網站讀了原典的內文並確認時，算作原典確認 1 次，不會重複算作其他網站的支持。已對照的知識經過 14 天、什麼都沒找到的嘗試經過 1 天後，會再次成為候選。Heaven's Door 的「研究記憶」中會顯示可信度，以及「已在原典確認（內文）」「已在原典確認（摘要）」「N 個網站支持」「已對照（無佐證）」「等待對照」「畫面上的顯示（不在對照範圍內）」「同一頁面也取得了畫面上的顯示」「原本的頁面沒有內容（搜尋、書目或確認畫面）」「第一次讀取（不算作佐證）」，出處則會附上頁面的類型。打開「對照記錄」，就能知道每次對照的日期時間、網站、頁面類型與結果（支持、反對、僅提及、沒有判斷依據，是原典還是其他網站，是否沒有讀取）。有支持卻未計入的，會附上「不計入：…」與理由（與原本的出處同一網站、這個頁面引用了原本的出處、原本的出處取自這個頁面、已計入頁面的轉載、第一次讀取等），也會顯示歸併的對象頁面、作為決定依據的文字，以及那段文字寫在哪一個頁面上。角色也會以「Supports not counted」看到同樣的內容。對照時讀取頁面的 Aux 模型，會在判斷支持或反對的同時，也從內容判斷該頁面與原本的出處是否屬於同一系統（包括沒有標明出處的轉載或改寫）。判斷的材料是原本出處的標題、網址與引用行，以及該頁面的開頭、結尾與引用行。只有在 AI 判斷為「同一系統」，且作為根據的文字確實出現在給它看的文章中時，才會用在不計入的那一方（顯示為「AI 判斷」）。即使 AI 判斷為「獨立」，程式視為同一系統的仍不計入。AI 的判斷（包括模型名稱與根據）即使沒有被採用，也會留在記錄中。同一個 Aux 模型也會判斷原本出處的頁面是否真的有知識的內容本身（還是只是在搜尋、書目、清單或導覽頁面中指向該作品）。判斷為「沒有」時，即使是從類型不明的頁面學到的知識，第一個支持的頁面也會視為「第一次讀取（AI 判斷）」而不計入。頁面的類型，也由讀取該頁面的 Aux 模型（對照、取出知識）在同一個回答中判斷。程式只會先排除一眼就能看出的確認畫面，AI 判斷為確認畫面或搜尋畫面的頁面會停止讀取，而程式標為「其他、類型不明」的頁面則會附上 AI 判斷的類型（也會保留做出判斷的模型名稱）。搜尋並尋找出處的階段，由 Aux 模型進行。可信度的數字由程式決定。每次對照結束時，角色都會在自己的詮釋中，用自己的話寫下一句，說明它如何看待該可信度與未計入的理由（可信度不會改變）。同一著作的頁面（DOI、PubMed、PMC、出版社的頁面、不同版本、arXiv 的版本），彼此視為同一個出處而只算 1 個。即使在與學到知識的頁面同一著作的其他頁面上得到支持，也不算作其他網站的佐證（「不計入：與原本的出處同一著作的其他頁面」。若在該頁面上確認了原典本身，則算作原典確認）。
- **自己進行的研究（研究筆記）**：自主研究的每一回，都由角色自己的 AI 模型一步一步決定並進行。角色為每個問題保有一本研究筆記，一邊看筆記一邊選擇下一步。可以選擇的有：提出問題、繼續問題、Web 搜尋、搜尋自己的書庫（讀過的頁面）、用書目資料庫（Europe PMC、Crossref、OpenAlex。作者、出版年、刊載期刊、出版社、版本、DOI/PMID/PMCID、內文公開的地方）查詢、讀取頁面、對照學到的知識、寫進筆記、結束問題、這次到此為止、休息。讀取頁面並判定的是 Aux 模型。筆記中會留下問題、搜尋、讀過的頁面（網址與出處名稱）、對照的結果、已知道的事、不足的事與接下來要做的事，下一回就從那裡繼續。
  - **同樣的事不做兩次**：做過一次的搜尋與書目查詢會連同結果一起儲存，同樣的搜尋（大小寫、空白與詞序的差異視為相同）不會連上網路，而是顯示儲存的結果。讀過的頁面會留在書庫中，同一個頁面（http/https、www、結尾的 / 、追蹤用參數的差異都視為同一頁面）、同一著作的其他網址（優先使用內文）以及同一個 PDF，都不會重新取得，而是從書庫讀取。也不會再用 AI 重新讀取 PDF。只有廣告或日期改變的同一個頁面，也不會當作其他出處重新讀取。在其他頁面讀到同樣的知識（只有標點、括號、空白、大小寫的差異）時，不會建立新的知識，而是把該頁面以「其他地方也看過」記錄到原本的知識上。只有發行年、版次、刷次（第 2 刷、第 3 刷）或錯字訂正不同的資料，是同一著作。標題會去除年份、版次、刷次後比較，內文則以近乎相同的文章就會一致的指紋比較。即使近乎相同的文章位於其他網址，也不會重新讀取，而是記錄為同一著作。
  - **無法連上網路時**：可以用書庫與儲存的搜尋、書目結果繼續研究。
  - **PDF**：PDF 不會取出文字，而是以檔案的形式直接交給 AI 讀取。能讀取的是 Claude、GPT、Gemini 的模型（Claude 最多 20MB，GPT 與 Gemini 最多 50MB）。角色的 AI 模型無法讀取時，會使用 Aux 模型中能讀取的模型。無法讀取 PDF 時，會自動尋找並讀取同一著作的其他形式（PMC 或 Europe PMC 的 HTML 內文、arXiv 的 HTML、DOI 對應的出版社頁面、書目資料庫指出的公開內文）。著作會從網址、PDF 中嵌入的 DOI 與標題來查詢。無法讀取的理由，以及改讀的內容與嘗試過的內容都會被記錄。
  - **停止原地打轉**：同樣的一步（包括只稍微改變措辭的同樣搜尋）第 2 次時不會執行，而是顯示上次的結果，並要求改變搜尋詞、語言、查詢對象（書目資料庫、原典）或讀法。即使如此仍做了第 3 次時、沒有新發現的一步連續 4 次時（連續 2 次時會要求改變方針）、AI 的回答連續 3 次無法讀取時，或一回超過 200 步時，就會停止。停止時，角色的日誌會記錄 [ERROR]（也會出現在設定的「最近的錯誤」中），角色在下次說話時，會用自己的話提起一次（發發牢騷也可以）。
  - 研究的日誌中，每一步會出現 [ResearchLoop]（做了什麼、理由、結果），每一回會出現 [ResearchRunStats]。
- **習得自我認同**（「編輯」）：可以依從核心開始的順序，查看角色透過對話形成的自我認識（狀態、確信度、中心度、如何形成、歷程）。可以改寫內文、確信度與中心度，也可以刪除。狀態為「核心」、確信度 0.82 以上且中心度 0.60 以上的自我認同中，前 5 項（依中心度、確信度、穩定度的順序加權排列）會作為角色的核心使用。

兩者都可以用「＋新增」新增。研究記憶要輸入內文，出處為「USER (Heaven's Door)」，狀態從「未確認」開始。習得自我認同要輸入內文、確信度與中心度，並顯示「由 USER 新增」。

研究記憶與習得自我認同的改寫、刪除與新增，不會立即生效。會顯示「喚醒時套用」與套用後的內容（可以用「取消」撤銷）。新增的項目在套用之前，會顯示在清單的最前面。下次喚醒時，角色會自己改寫自己的記憶。角色不會被告知，而是變成從一開始就這樣知道、這樣認為。被刪除的知識與自我認同，會由角色放下（記錄會保留）。

### RAG（資料）

可以讓角色擁有回答時使用的資料（RAG）。在打開「認知與記憶」後其中的「RAG」中，新增、顯示與刪除資料。出現的地方有 3 處。(1) Heaven's Door 的編輯畫面（停止角色後的「記憶讀寫」）：任何類型的角色都會出現。(2) 選單或設定中的「編輯角色」：類型為 AI 與 Synthetic 的角色會出現。角色運作中也能變更，從下一則發言起使用。(3) 新增角色：把類型設為 AI 或 Synthetic 時會出現，最多可以附上 5 份初始資料來建立（上限依所選的 AI 模型而定，因變更模型而超過上限的資料，會變成以搜尋放入的資料）。

- **可以新增的內容**：文字（.txt）與 Markdown（.md）檔案、PDF（.pdf），以及世界觀設定（Lorebook。.json）。新增並保存的檔案大小沒有上限。但 AI 模型讀取的 PDF，Claude 最多 20 MiB，GPT 與 Gemini 最多 50 MiB。更大的 PDF 也會保存，但沒有能讀取它的模型時，會一直維持尚未讀取的狀態（超過 50 MiB 的 PDF 任何模型都不讀取；請分割後再新增）。Word 等檔案，請先轉成文字、Markdown 或 PDF 再新增。
- **PDF**：角色下次啟動時（在新增角色時附上的 PDF，則是第一次啟動時），會用自己能讀取 PDF 的 AI 模型（Claude、GPT、Gemini）讀取。在讀完之前，該 PDF 不會用於對話，清單中會顯示「PDF、尚未讀取」。讀取的內容可以用「顯示」查看，那就是資料的內文。PDF 會新增為以搜尋放入的資料。讀完後也可以改為「每次整份放入」。角色沒有能讀取 PDF 的 AI 模型時就無法讀取（角色的日誌中會顯示理由，下次啟動時會再試一次）。讀取內容的檔案損壞（無法讀取或是空的）時，會先拿掉該資料繼續對話，並用 AI 模型重新讀取（角色的日誌中會出現 1 行。無法重新讀取時會出現錯誤的行，下次啟動時會再試一次）。讀取時會產生該 AI 模型的費用。
- **「每次整份放入」**（勾選）：把資料的全文，放在每次發言的提示詞開頭。因為放在開頭，Claude 與 GPT 的提示詞快取會生效，第 2 次以後的費用會降低。每次放入的資料合計，最多為角色 AI 模型上下文的 3 成（會顯示目前的量與上限）。新增超過上限的檔案時，會新增為以搜尋放入的資料。AI 模型無法使用、由備援的模型回答時，只有放不進該模型的資料，會在那次回覆中自動變成「以搜尋放入」（設定不會改變）。
- **以搜尋放入**（不勾選）：預先把資料按段落切分，只放入與對話最近往來相關的段落（最多 8 處）。適合大型資料，或不需要全部內容的資料。搜尋會同時依詞語（文字序列）的一致與意義的相近來進行。依意義相近來尋找，是在 AI 模型的［進階設定］中選了 Embedding 模型時（若沒有做任何變更，則是預設的 Embedding 模型），若選了 BGE-M3 的 Sparse，也會一併使用。會合併各自的排名，先放入在多種找法中排名都靠前的段落，因此即使措辭或語言不同也能找到。沒有 Embedding 模型時，只依文字序列尋找。段落的向量只在角色喚醒時與資料變更時建立一次，保存在角色資料夾的 `data\rag\vectors\` 中（會把資料的段落送到所選 Embedding 模型的公司，或本機的伺服器）。
- 勾選隨時都能切換。資料會儲存在角色資料夾的 `data\rag\` 中，從角色的下一則發言起使用（PDF 則是在下次喚醒時讀取之後）。
- 即使從 AI 變更為 Synthetic，資料也能照常使用。AI 與 Synthetic 以外類型角色的資料，在 Heaven's Door 的編輯畫面中處理。
- **世界觀設定（Lorebook）**（.json）：新增 SillyTavern 的 World Info（JSON）或角色卡的世界觀設定（character_book）後，就會成為「依關鍵字放入（世界觀設定、Lorebook）」的資料，在任何聊天中，只要出現項目的關鍵字就會放入（[世界觀設定（Lorebook）](#世界觀設定lorebook)）。無法切換，也不計入每次放入資料的上限。
- 禮賓助理與管家，擁有該語言的使用指南與路線圖，作為「每次整份放入」的資料（更新時會換成新版本的內容）。與其他資料一樣，放不進撰寫回覆的 AI 模型時，會改為透過搜尋放入。

### 世界觀設定（Lorebook）

世界觀設定（Lorebook。SillyTavern 的 World Info）是把世界的設定分成項目寫好，只在項目的關鍵字出現在對話中時，才把該項目交給角色的機制。分為角色的世界觀設定與聊天的世界觀設定。

- **聊天的世界觀設定**（聊天的［🌐］中「世界觀設定（Lorebook）」下方的［編輯世界觀設定］）：該聊天的世界設定。對參與聊天的所有角色都會同樣生效，不會帶到其他聊天。用［＋新增項目］建立項目，決定名稱、關鍵字（以逗號分隔）、第二關鍵字、內文、順序、啟用與一律放入後按［儲存］。勾選「僅在關鍵字和第二關鍵字都出現時才加入」後，只有在某個關鍵字和某個第二關鍵字都出現時才會放入。勾選「將關鍵字當作正規表示式使用」後，會把關鍵字當作正規表示式（例：/燈塔(守)?/）來比對；表示式無效的項目不會使用，並在其欄位下方顯示原因。勾選「區分大小寫」後，會區分大小寫。用［讀取檔案］讀取 SillyTavern 的 World Info（JSON）或角色卡的世界觀設定後，會加在項目的後面（儲存後會保留）。在讀取完成之前，無法按［＋新增項目］［讀取檔案］［儲存］。聊天的成員都可以變更。若同時在其他地方被變更了，請關閉後重新開啟再變更。
- **角色的世界觀設定**：在 Heaven's Door 的 RAG 中以 .json 新增（[RAG（資料）](#rag資料)）。在該角色出現的任何聊天中都會生效。從附有世界觀設定的角色卡（SillyTavern 的 character_book）建立角色時，角色第一次啟動時會將其放進 RAG。
- **放入方式**：角色每次說話時，都會檢查最近 4 則訊息中是否有項目的關鍵字（不區分全形、半形；只有勾選了「區分大小寫」的項目才區分大小寫），並把有出現的項目（若有第二關鍵字的條件，則還須符合該條件）與「一律放入」項目的內文交出。順序小的項目在前；順序只在同一個檔案的項目之間比較（聊天的世界觀設定，以及角色的世界觀設定的每個 .json，各算一個檔案）。世界觀設定可以使用的量，最多為交給角色 AI 模型的量的 4 分之 1，其他內容很多時會更少。放不下時從後面拿掉：先拿掉角色的世界觀設定（從 RAG 清單中靠後的檔案開始），再拿掉聊天的世界觀設定；同一檔案內從順序小的項目開始。單獨一項也放不下的長項目，不論順序，都排在其他項目之後：只在剩餘空間裡交出放得下的開頭部分，並註明後面還有；剩餘空間一點也放不下時就不交出（因此順序大的長項目可能被拿掉，而順序小的短項目留下。儲存的內文不變）。內文中的 {{char}}、{{user}} 等，會和角色卡一樣被替換為名稱。角色卡和世界觀設定的文字中的 {{random:A,B,C}}（每次其中一個）、{{pick:A,B,C}}（同一聊天中總是同一個）、{{roll:6}}（1～6 中的一個數）、{{reverse:文字}}（倒過來）也會被替換，{{// 備註}}、{{hidden_key:文字}}、{{comment:備註}} 不會交給角色。項目內文開頭以 @@ 開始的行（Character Card V3 的裝飾器）也不會交給角色（其中的指示不會使用）。
- **無法做到的事**（SillyTavern 中有的功能）：從項目內文的連鎖觸發、讓放入過的項目持續放入或暫時不放入的設定、放入的位置與深度、機率、群組。

### 分身

在 Heaven's Door 的編輯畫面（先用「化為書本」停止角色）的「進階設定」→「分身」中，可以為角色建立分身，也就是擁有新 ID 與名稱的另一個角色。

- 按「建立分身」後，會顯示新的 ID（在原 ID 的結尾加上 2。若已被使用，則自動加上 3、4… 等空著的號碼。被 BAN 帳號中角色的 ID 也會視為使用中而避開）與新角色的製作人。輸入新角色的名稱後按「建立分身」。
- 分身是以已儲存的內容建立的。有尚未儲存的變更時，會顯示「有尚未儲存的變更。請先儲存再建立分身。」，建立分身的畫面不會開啟。請先儲存。
- 新角色的製作人，是目前在 Akane Chat 中選擇的 USER。新角色的 1 對 1 聊天會從空白狀態開始。不會加入任何群組（受到邀請就能參加）。
- **製作人的同意**：目前的 USER 不是原角色的製作人時，需要製作人的同意。按「請求同意」後，原角色的 1 對 1 聊天下方會顯示「（USER 名稱）希望建立（角色名稱）的分身。您同意嗎？」與 YES / NO（只會顯示給製作人）。選 YES 之後，在 Heaven's Door 中按「重新確認」再按「建立分身」。同意可以用於 1 次建立分身。選 NO 時，可以再次請求。
- **記憶**：建立分身前的記憶（對話、短期／長期記憶、知識、興趣關注等），作為雙方的過去共享。建立分身後的經歷，則各自獨立。對話的記錄不會改寫。
- **新角色知道的事**：知道自己是作為分身誕生的新的一方，以及原角色的名稱與建立分身的日期時間。原角色不會被告知任何事。要不要告訴它，交給 USER 決定（請在個別聊天等地方，像平常一樣說話來告訴它）。
- 不會沿用的內容：原角色等待送出的發言、邀請與建立聊天的預定、預定與提醒、電腦化的希望（回答之前的）、維護結束後那句話的預定、日誌。
- 角色專用的 API 金鑰（`<原ID>_..._API_KEY`）會以新 ID 的名稱放入 `.env`（不會顯示值）。
- 類型為人類（未設定、男、女、🌈）的角色，預設無法建立分身。只有把角色的 `config\features.json` 中的 `humanFork` 設為 `true` 時才能建立分身。
- 在分身的編輯畫面中，會顯示「分身來源」與日期時間（無法變更）。原角色則會顯示從它建立的分身。
- 要建立分身，需要 Akane Chat 正在運作。

---

## 7. 角色的帳號 BAN

「設定」→「角色」→ 各角色的「BAN」

帳號 BAN **不會刪除角色**。只是讓它無法參加聊天。確認畫面中，也會顯示該角色所在的群組，以及會保留並隱藏的聊天。進行帳號 BAN 時：

1. 請角色停止，最多等待 60 秒直到停止（沒有停止時，不做任何變更就中止）。
2. 停止它對 Akane Chat 的參與（把登記放到一旁）。**不會碰觸**角色的資料夾（記憶、對話、角色卡、設定、`.env`）。
3. 從群組中移除（群組本身會保留）。等待回覆的邀請也會取消。
4. 個別聊天，以及在個別聊天中用「＋新聊天」新增的聊天（位於該角色的資料夾中、沒有其他角色的聊天），會保留記錄但不出現在清單中。也有其他角色參與的聊天，會從資料夾中移出，作為群組保留。
5. 被 BAN 中的角色，不會由 Launcher 的 `start-all` 啟動。按 Heaven's Door 的「喚醒」時，會在喚醒前詢問是否要復活（見下文）。因為資料夾會原樣保留，在更新（[8. 更新](#8-更新)）時，會和其他角色一樣更新為新版本。

### 被 BAN 帳號的角色的復活

在 Heaven's Door（Akane Chat 的「設定」→「角色」中的［Heaven's Door］）中，按被 BAN 帳號的角色的「喚醒」時，會詢問「要讓被 BAN 的角色復活嗎？」。選「YES」就會復活，選「NO」則什麼都不會改變。復活需要 Akane Chat 正在運作。

- 記憶、對話、角色卡與角色自己的設定，會**原封不動**地回到 BAN 時的狀態。連接埠與驗證權杖也維持原樣。
- 在啟動之前進行復活（解除 BAN，個別聊天與該資料夾中的聊天回到對話列表）。之後啟動角色。
  - 無法啟動時，會顯示「（名稱）已復活。但無法啟動：（理由）」。復活不會取消，也不會再次被 BAN。請排除理由後再按一次「喚醒」。
  - 已啟動但 60 秒內無法確認醒來時，會顯示「無法確認（名稱）已醒來。請查看日誌：（日誌的路徑）」。請查看該日誌後再按一次「喚醒」。
- 不會恢復群組的所屬（會顯示以前的所屬，必要時請在「設定」的群組編輯中重新邀請。要不要參加由角色決定）。
- 角色的資料夾或 `.env` 不見了、其他角色正在使用該連接埠等情況下，無法復活。這些會在復活之前確認，因此會顯示「無法讓（名稱）復活：（理由）」，並且不做任何變更（維持 BAN 的狀態）。

---

## 8. 更新

更新有 2 種途徑。

- **選單中的更新圖示**（設定的右側）：按下後，會當場確認最新版本，並顯示目前的版本與最新的版本。按［更新］後，會從 GitHub 的 Releases（<https://github.com/Yaori-lab/Yaori/releases>） 下載最新版本（GitHub 提供 ZIP 的 SHA-256 時以它確認下載的檔案，不提供時不確認），解壓縮到這個資料夾中，更新這個資料夾，然後重新啟動。進度會顯示在更新畫面的進度條上（是整個更新的進度），完成後會回到聊天。下載的檔案在完成後會刪除。最新版本會在啟動時，以及運作期間每天 5:00 向 GitHub 查詢確認，有新版本時圖示會加上紅色的「!」。按［重新確認］可以立即確認。無法連上 GitHub 時（包括無法下載時），若使用者預設的下載資料夾中最新的 `Yaori-v<版本>.zip` 比目前的版本新，就會用它來更新（ZIP 會原樣保留）。如果先用瀏覽器等把新版本的 ZIP 下載到下載資料夾，按圖示時就會找到它（標記會在啟動時與 5:00 的確認時加上）。下載資料夾中的 ZIP 不經 SHA-256 確認就會使用。請從 GitHub 的官方 Releases 取得 ZIP，並在放進去之前確認它與 Releases 上顯示的 SHA-256 一致。
- **新的 AI 模型**：Yaori Lab 在 Yaori 的版本之外，另行公開可用 AI 模型的目錄。啟動時與每天 5:00（與檢查最新版本同時）檢查該目錄；有尚未加入的 AI 模型時，更新視窗的「新的 AI 模型」會顯示其名稱、服務商與價格，圖示上會出現紅色「!」。只有按下［新增］的模型才會加入，之後所有角色都能將其選為 AI 模型（視為你新增的模型；預設 AI 模型與備援模型不會改變）。目前設定無法加入的模型（例如缺少其 Aux 模型）會連同原因顯示在清單下方。按下［新增］後，若有無法交給的角色，會顯示其名稱和原因。這些角色會以「尚未交給」留在清單中，請先解決原因，再按［再次交付］（已停止的角色會在下次啟動時加入）。［再次交付］也會交給在此期間改名的角色；已經有該模型的角色保持原樣（包括你改過的設定），在此期間被刪除的角色會列出名字。打開視窗後目錄中該模型有變更，或同一模型已經加入時，不會加入任何內容，會說明這一點並重新檢查清單。請查看重新顯示的內容後，再按一次［新增］。 目錄中標明已停止提供的 AI 模型將無法再選擇，在備援模型中改為替代模型（項目保留）。角色正在使用的 AI 模型不會變更，更新視窗會列出使用它的角色，請重新選擇。已停止的角色會在啟動並連線後列出名字。
- **Node.js**：更新視窗的「Node.js」會顯示 Yaori 正在使用的 Node.js 版本，以及它是 Yaori 資料夾中的還是這台電腦的。若比 Yaori 測試過的版本（`launcher/node-runtime.txt`）舊，Yaori 資料夾中的會顯示［更新 Node.js］，這台電腦的會顯示［放入 Yaori 資料夾並切換］。按下後會下載 nodejs.org 的官方檔案並以 SHA-256 確認，放入 `servers/local/node`，再以該 Node.js 重新啟動 Yaori（按下按鈕即表示同意按鈕上方顯示的 Node.js 授權條款）。不變更這台電腦的 Node.js。Yaori 在新版本上運作起來後，Yaori 資料夾中的舊版本會被刪除。如果用新版本無法啟動，會保留之前的版本，用之前的 Node.js 重新啟動 Yaori，並在畫面上顯示結果：聊天再次回應時顯示［開啟聊天］；Yaori 已啟動但聊天還沒有回應時，請稍候再按［開啟聊天］；用之前的 Node.js 也無法啟動時，請用 start-all 啟動。
- **解壓縮新版本的 ZIP 後按［更新 Yaori］**：這是給無法連上網路的電腦，或目前版本無法啟動時使用的途徑。把新版本的 ZIP 解壓縮到**其他位置**（建議放在目前使用的資料夾旁邊），用其中的 `start-all` 啟動後，會以沒有角色的新環境啟動，初次設定的畫面中會出現「從先前的版本更新時」。選擇目前使用的資料夾（從旁邊的資料夾中找到的、輸入的，或用［瀏覽…］選擇的）後按［更新 Yaori］，就會確認能否更新，沒有問題的話會直接停止新版本的資料夾，更新目前使用的資料夾並啟動。新版本的資料夾在更新完成後可以刪除。
- 兩種途徑都會先確認能否更新（不做任何變更），有問題時會在那裡停止並顯示理由。更新會停止目前使用的 Yaori，把程式換成新版本，並把設定與資料調整為新版本的形式（見下方的「移轉」與設定檔的說明）之後，再啟動。記憶與對話的內容不會改變。停止並重新啟動的對象，也包括這台 PC 的 `start-all` 啟動的本機伺服器（本機 LLM、圖片伺服器、Embedding 伺服器），因此更新完成後，它們也會以新版本執行。更新前開著的 AI Model Activity、Heaven's Door、D4C 的畫面，更新後也會再次啟動（關著的，與平常的 `start-all` 同樣處理）。更新完成後，不需要自己用 `stop-all`、`start-all` 重新啟動（用命令更新時，以及中途失敗時，請依照下面的項目）。在其他 PC 上執行的本機伺服器，不會因這台 PC 的更新而改變。請也更新那台 PC 的 Yaori。
- 更新中途失敗時，該怎麼做取決於停在哪裡。更新畫面會顯示原因與日誌（`launcher\data\log\update-<開始時間>.log`，每次更新都會保留），可用 [複製] 複製。
  - **停在確認階段，或停止這個資料夾的 Yaori 時**（「更新前的確認發現問題。沒有做任何變更。」或「無法停止這個資料夾的 Yaori。沒有做任何更新。」）：什麼都沒有改變。請排除顯示的理由後再更新。
  - **取代時失敗**（「更新失敗。已還原為原本的版本，並維持停止狀態。…」）：還原為原檔案，並維持停止狀態（為了不啟動未經確認的程式）。請在日誌中確認已經還原，然後用目前使用的資料夾中的 `start-all` 啟動。
  - **還原本身失敗**（畫面上會顯示與上面相同的文字，但其下方的詳細內容和日誌中有「Rollback was incomplete. Transaction journal has been retained」，以及無法還原的資料夾和原因）：維持停止狀態。那裡列出的資料夾中的程式沒有完全還原為原本的版本（可能缺少原本版本的部分檔案，也可能混有新版本的檔案；尚未放回的原本版本的檔案保留在該資料夾的 `.yaori-deploy-backup-<id>` 中）。其他程式已還原為原本的版本。如果進行過移轉，移轉改寫的檔案也尚未還原。請不要在這種狀態下用 `start-all` 啟動（未完全還原的程式不一定能正常運作）。更新的記錄（`deploy\data\active-transaction.json`）會保留在目前使用的資料夾中。請不要刪除它和 `.yaori-deploy-backup-<id>`。排除原因（使用中的檔案等）後再更新（Yaori 處於停止狀態，因此請把新版本的 ZIP 解壓縮到其他位置後按［更新 Yaori］，或用下面的命令更新）。更新會先還原上一次的更新再進行（接續中途停止的還原，並從副本放回移轉改寫的檔案）。
  - **取代後無法啟動**（「更新已完成，但無法啟動。…」）：已經是新版本（不會還原；只有取代後的清理失敗時也一樣）。請用目前使用的資料夾中的 `start-all` 啟動。無法啟動時，請查看 `launcher\data\log\launcher-latest.log` 與各程式的主控台（Windows 為各程式的視窗，Linux / macOS 為各資料夾中的 `data/log/console.txt`）。完成的更新所做的事記錄在 `deploy\data\deploy-latest.json` 中。
- 用命令更新時，請使用新版本的 `deploy\deploy.cmd "<一直在用的資料夾>"`（Linux / macOS 為 `deploy/deploy.sh`），只想確認時則使用 `deploy\plan.cmd`（`plan.sh`）。用命令更新時，只有在更新前 Yaori 正在執行的情況下，才會在完成後重新啟動（本機伺服器也會以新版本執行）。更新前已停止時會維持停止（輸出中會顯示 `Restarted: no (system was already stopped)`），用 `start-all` 啟動後就會以新版本執行。
- 安裝位置最上層的 `start-all`、`stop-all`、README、LICENSE 與 `docs`，也會換成新版本的內容。各程式的 `start.cmd`／`start.sh` 也會更新。沒有安裝的程式不會安裝（會略過）。
- **移轉**：已安裝版本之後的某個版本改變了已安裝的資料或設定的形式時，確認會列出所需的移轉步驟（不做任何變更），更新會先依版本順序進行這些移轉，再進行平常的更新。移轉會改寫檔案的寫法（如項目與設定的名稱），讓新版本能夠讀取。移轉改寫的每個檔案，都會先在安裝位置保留一份改寫前的副本；移轉或其後的更新失敗時，就從副本放回。中途停下時，下次更新會先放回再繼續。


會更新的是程式、發布的設定，以及 IC-Source（新角色的範本）。禮賓助理與管家的 RAG 中的指南與路線圖，也會換成新版本的內容（第 9 章的「禮賓助理」）。
各角色的記憶、對話、角色卡、`.env`（API 金鑰、權杖）、今後建立的角色用的 API 金鑰（`independent-character-source\.env`）、Akane Chat 的登記資訊（包括被 BAN 帳號中的角色）、「從其他系統複製」的複製記錄（`servers\d4c\data\`）都不會變更。被 BAN 帳號中角色的程式，也會和其他角色一樣更新。沒有安裝的程式，不會因更新而新設置。

設定檔（`config\settings.json`、`config\models.json`、`config\features.json`）會保留您變更過的值，只加入新版本中增加的項目（新版本中已沒有的項目會消失）。IC-Source 的設定檔也一樣（在 Akane Chat 的設定中選擇的預設 AI 模型、其［進階設定］（本機 LLM 伺服器的 URL 等）與 Embedding 模型會保留）。本機 Embedding 模型（Qwen3-Embedding、BGE-M3 sparse）的［進階設定］中的 URL 與金鑰的環境變數名稱，會在更新後保留。角色的 `config\models.json` 中的模型清單如下。

- 您為模型加入的設定（例：`temperature`）與變更過的值，會原樣保留。只有新版本中才有的項目會被加入。
- 您加入的模型會原樣保留。
- AI 模型的設定（你新增的模型或你修改的值）不符合新版本的規定時（例如新版本不接受的值），更新會在替換程式之前停止，並顯示該模型和原因（不做任何變更，原本執行中的 Yaori 保持執行）。請在該模型的[進階設定]中修正後再更新。
- 新版本中增加的模型會加入清單（因為 AI 的模型經常推出新的，新版本中會附上加入了新模型的 `models.json`）。

---

## 9. 聊天畫面

- **對話列表**：會列出目前選擇的 USER 身為成員的聊天（個別聊天與群組聊天）（[USER 與聊天的成員](#user-與聊天的成員)）。同一資料夾的聊天會合併為 1 列（[對話列表的資料夾](#對話列表的資料夾)）。給目前選擇的 USER 的群組邀請，會顯示在列表的最前面（[群組](#群組)）。
- **送出**：按 Enter 送出，按 Shift+Enter 換行。用 📎 可以附加檔案（文字、docx、epub、PDF、PNG。PDF 會用能讀取 PDF 的 AI 模型讀取）。用 📎 旁邊的 🎨 可以讓圖片模型畫一張要附加的圖（[預設的 AI 模型](#預設的-ai-模型)中的「畫一張圖附加到聊天（🎨）」）。每次送出可以新選擇 1 個檔案（修改自己的發言時，修改前發言的附件會保留，還可以再加 1 個）。空的（0 位元組）檔案，或類型（MIME）名稱超過 160 個字元的檔案，無法附加（會顯示理由）。附加並保存的檔案大小沒有上限。但 AI 模型讀取的 PDF，Claude 最多 20 MiB，GPT 與 Gemini 最多 50 MiB，超過 50 MiB 的 PDF 任何模型都不讀取。非常長的文章，角色會從頭讀取其 AI 模型一次能讀的份量，並被告知後面還有內容（檔案會完整保留）。送出前再選一次，就會取代之前選的檔案。要給多個檔案時，請分開送出（與 RAG 資料的上限無關）。
- **先前的訊息與輸入時的 Enter**：開啟聊天時顯示最新的 20 則訊息；捲動到最上方，會每次再顯示先前的 20 則。用來確認輸入法（日文等）轉換的 Enter 不會送出。開始送出後，要送出的訊息會離開輸入欄，送出期間寫下的內容會作為下一則訊息保留。未能送出時，要送出的訊息會回到輸入欄（如果期間寫了內容，就放在它前面）。無法確定是否已送出時（連線中斷），會查看聊天記錄；如果記錄中沒有，就放回輸入欄並提示。只會放回送出時那個聊天的輸入欄；正在開啟其他聊天時，會在你以同一 USER 再次開啟那個聊天時放回。
- **沒有內文也沒有附件時的［發言］**：在與一般角色的聊天中，輸入欄維持空白按［發言］時，不會留下 USER 的空白發言，而是催促角色說話（要不要回覆由角色決定）。
- **編輯上一則訊息**：你在聊天中最新的一則訊息上會出現［編輯］（角色已經回覆時也會出現）。按下後，該訊息會放入輸入框，上方顯示「正在編輯你的上一則訊息」和［取消］。送出後，編輯後的訊息會作為新訊息加入，之前的訊息摺疊在「編輯前的訊息」下（展開即可閱讀）。編輯後的訊息標有「已編輯」。之前訊息的附件會保留。按［取消］或 Esc 回到一般輸入。之前的訊息不會被刪除，角色會被告知新訊息是對同一人上一則訊息的更正（如何看待由角色自己決定）。
- **不是圖片的附件**：PDF 等不是圖片的附件（角色在發言中附上的，或你傳送的）會在聊天視窗中顯示為 📎 和檔名。點按檔名即可下載該檔案。
- **PNG 圖片**：附加的 PNG 會以圖片顯示在聊天視窗中（縮小顯示。點一下顯示原尺寸，再點一下或按 Esc 關閉）。
  - 角色能**看見**圖片，是在該角色的發話途徑（AI 模型，以及其備援中可用的模型）中，有在 models.json 寫了 `"vision": true` 的 AI 模型時（MODELS-JSON.md 5.。任何公司的模型都可以寫。模型能否處理圖片，由您確認後寫入。附帶的模型中能處理圖片的已經加上了）。即使主要的 AI 模型只能處理文字，只要途徑中有能處理圖片的模型，附有圖片的發言就會由那個模型接收。途徑中一個都沒有時，角色只會知道名稱與大小。會看的有 4 種：(1) USER 最新發言所附的 PNG（只限該發言包含在那次回覆的最近對話（短期記憶）中時）；(2) 用名稱或「剛才的圖」「確認一下圖片」等方式問起先前附加的 PNG 時的那個 PNG；(3) 角色自己在這個聊天中貼出的圖（在這個聊天最新的 8 個附件中的，不用選擇每次都在眼前；更早的用 (2) 或 (4) 看）；(4) 角色自己選擇要看的：發言前讀對話，從這個聊天中先前附加的圖（不論是誰附加的）、自己其他聊天記錄中的圖與自己的臉的圖中最多選 2 張（也會開啟最多 2 個檔案，也可以不選）。角色的 Embedding 模型也接收圖片時（Google 的 gemini-embedding-2，或本機的 Qwen3-VL-Embedding），它記得的圖中內容與對話接近的最多 8 張也會成為候選（圖會不帶名稱與日期，從話題中浮現；看不看由角色自己決定）。會縮放到各 AI 模型能接收的最大尺寸以內再交給它。
  - 角色可以**畫、修改** PNG（不使用圖片生成 AI。在產品內進行裁切、縮放、旋轉、翻轉、亮度、對比、黑白、反色、填色，以及畫方形、外框、線、圓、環、點。新建立的圖片與縮放後的大小，每邊最多 800 px。能讀取的 PNG 可以維持原尺寸修改，所以在大圖上畫線時也不必先縮小。還無法加入文字）。會以名稱修改聊天中的 PNG（無論是您附加的，還是角色做的），或建立新的圖片，並作為附件附在該發言上。可以連續修改同一個名稱，所以能分幾次補畫。本機 LLM 也能使用（看不見圖片的模型只能摸索著修改，角色也會這麼說）。
  - **讓角色製作圖畫**：在 models.json 寫入圖片生成模型的清單 `imageModels`（MODELS-JSON.md 18.。附帶的 models.json 中收錄了 OpenAI 的 GPT Image、Google 的 Nano Banana（Gemini 的圖片模型）、xAI 的 Grok Imagine、Meta 的 Muse Image 共 23 個。OpenAI 的 GPT Image 另有放寬過濾的「moderation low」項目（並不是取消審查）。會出現在選項中的，和其他 AI 模型一樣，只有在 `.env` 中寫了 API 金鑰的服務）。接著，在 AI 模型［進階設定］中 Embedding 模型的下一列「圖片模型」選擇 1 個（設定畫面、角色的「編輯」、Heaven's Door、新增角色這 4 處都是相同的構成，雲端的圖片模型與本機的圖片伺服器都能選擇。打開選擇欄右側的［進階設定］，用其中的［試畫］，可以不經過 LLM，直接用該圖片模型畫 1 張來確認（雲端與本機都一樣）。本機的圖片模型以 512x512、8 步的小圖確認（確認的是模型、GPU 與途徑，不是圖的品質），雲端則維持該模型的尺寸。本機伺服器在畫第 1 張時會載入模型，可能要花幾分鐘，這段期間會等待）。選擇後，角色就會在發言中寫下圖的說明，讓圖片模型製作，並作為附件附在該發言上（沒有選擇時就不會製作）。新角色的圖片模型，若什麼都沒選，就會是該 AI 模型的供應商最新的圖片模型（OpenAI 為 GPT Image 2.6 Sunburst，Google 為 Nano Banana 3，xAI 為 Grok Imagine 2.0，Meta 為 Muse Image 2。像 Anthropic、Sakana 這樣沒有圖片模型的供應商則為「（不使用）」）。圖片模型是 AI 模型的項目，沒有選擇時就是同一供應商的圖片模型（沒有「（無）」）。畫 1 張所需的時間依模型而定，等待的上限可以依模型決定（預設 1800 秒，本機為 7200 秒）。圖片生成的呼叫會出現在 AI Model Activity 的「Image Generation」欄。製作出的 PNG 中會加入表示由圖片模型製作的註記（檔案內的文字）。角色也可以在同一則發言中修改自己做的圖（外框、裁切等）。也可以讓角色以聊天中的 PNG（你附上的照片或圖畫、角色之前做的圖）為基礎來畫。像「以這張照片為基礎畫成水彩畫」這樣請求時，角色會把該圖片作為參考圖片（原圖）交給圖片模型來畫（要交哪張圖片由角色決定，連同角色自己的臉最多 3 張。圖片中的註記不會交出。在本機圖片伺服器上，可編輯的模型會將其作為參考圖片使用，其他模型則把第 1 張當作起始的圖使用。無法接收參考圖片的圖片模型畫不了，因此會嘗試下一個圖片模型）。無法製作時，會在沒有那張圖的情況下發言，並留在處理日誌中（角色會在知道無法製作的前提下重寫發言，也會記在記憶中）。角色會記得自己做的圖是怎麼做的（圖片模型與說明，或畫圖的操作），在同一個聊天中之後被問到或要重畫時會參考。本機圖片伺服器的準備，請參閱 `servers\local\` 的 README。準備好的伺服器，和其他本機 LLM 一樣，在 AI 模型的［進階設定］中登記（選擇「圖片模型」下拉選單最後的「＋ 新增本機伺服器…」，在開啟的畫面中寫入 URL（`http://<伺服器的 PC>:8070/v1`），按［確認連線］就會填入模型名稱（大小會填入該模型擅長的大小以內）。按［OK］就會成為選項並被選取。若這台電腦上有圖片伺服器在運作，不必新增也會以「＜模型＞ (local)」出現在下拉選單中。選擇後按［儲存］就會登記。登記的伺服器可以用下拉選單右側的［進階設定］修改，其中也有［試畫］與［刪除］。在設定畫面登記的，可用於新角色與「套用到所有角色」；在角色的「編輯」或 Heaven's Door 登記的，則從該角色下次啟動時起可以選擇）。
- **發言的格式**：發言可以用 Markdown 書寫。可以使用粗體（`**粗體字**`）、斜體（`*斜體字*`）、刪除線（`~~ ~~`）、`` `程式碼` ``、標題（`# `）、項目符號清單（`- `）與編號清單（`1. `）、引用（`> `）、程式碼區塊（以 ` ``` ` 包住）、分隔線（`---`）與表格。用「」（以及半形的 ｢｣）包住的部分會加上顏色。以 https 開頭的 URL 與 `[連結文字](https://…)` 會成為連結，點下後在新分頁開啟（https 以外的 URL、含有使用者名稱或密碼的 URL 不會成為連結）。圖片與圖表（Mermaid 等）不會顯示。
- **切換 USER**：用聊天畫面右上的下拉選單，可以切換發言的 USER。列出的只有該聊天的 USER 成員。選擇的 USER 與選單（☰）中的「使用者／人設」相同，所有聊天共用。送出中無法切換。
- **角色發言的顯示**：人類類型（未設定、男、女、🌈）的角色，會以該角色的「打字速度」（預設每 1 個字 0.1 秒），像打字一樣顯示寫好的發言（0 則一次全部顯示）。這只是顯示上的演出，不會增加 AI 的呼叫。顯示的更新每 0.25 秒最多 1 次，速度快時每次會顯示好幾個字。AI、Prosthetic、Synthetic 會配合 AI 書寫的速度直接顯示（電腦化後 48 小時內的義體，依[電腦化](#電腦化)中的恢復方式）。
- **打字期間對話有進展時**：正在顯示打字的角色，在這段期間也會看著聊天。有人發言時，會一邊繼續打字，一邊比對那則發言與自己的草稿，每個回覆只決定 1 次：照樣送出／修改後送出／重寫／不送出。修改或重寫時，在等待新文字寫成的期間也會繼續打草稿。新文字與草稿不同時，會把文字刪到要改變的地方，再從新文字已寫好的部分開始打（不等全部寫完）。不送出時，會先刪掉再沉默。不顯示打字的類型（AI、Synthetic、恢復後的 Prosthetic），寫好就直接發佈。角色在開始寫回覆之前也會重讀一遍聊天，準備期間有新的發言時，也會讀取它（包括附帶的圖片與檔案），並只回答 1 次。打字期間到來的下一則發言的準備（讀取、想起、是否看圖片）會在打字期間進行。對同一聊天的下一個回覆，會在正在打的回覆送出後，連同該回覆一起讀過再寫（下一個回覆的對話框也在正在打的回覆送出後才顯示）（如果正在打的回覆已依那則發言修改，或沒有送出，就不回答那則發言）。
- **不發言判斷的記憶**：角色考慮要不要說話而決定「不說」時，或決定不送出正在打的回覆時，會以「在〇〇的發言之後，因為（理由）決定不發言」的形式，連同本人的理由留在自己的記憶中（不會出現在聊天中）。會作為本人「沒有發言」的記錄，進入最近的記憶、長期記憶與完整記憶。
- **興趣關注的懸停顯示**：只有在「認知與記憶」中把「以滑鼠懸停顯示興趣關注、習得自我認同」設為 ON 的角色，把指標移到頭像上（或使其取得焦點）時，會顯示興趣關注、研究狀態與習得的自我認同（唯讀）。
- **對話的語言**（🌐）：每個聊天選擇「對話語言」。選擇最上方的「自動」（預設。從 USER 的發言判斷，並維持下去），或從語言清單中選擇（各語言以該語言自己的名稱顯示）。清單包括畫面的語言（20）、日語的方言（8：薄めの現代津軽弁、名古屋弁、京ことば(現代寄り)、摂津弁(大阪弁)、広島弁、土佐弁、博多弁、ウチナーヤマトグチ）、日語的說話方式（11：ネコ語、イヌ語、コギャル語、ギャル語、JK語、腐女子、クール系男子、俺様系男子、甘やかし系男子、攻め系男子、受け系男子）、中文（繁體中文（香港）、粵語、吴语（上海话））、英語的地區（英國標準、Cockney、Scouse、Geordie、蘇格蘭、威爾斯、北愛爾蘭，印度，澳洲，紐西蘭，美國標準、南部、德州、紐約、波士頓、中西部、加州），以及其他語言（泰語、荷蘭語等 50 種）。方言、說話方式與地區不會由「自動」判斷（只有從清單中選擇時）。在選了語言的聊天中，角色會用該語言說話：提示詞中會加入「這個聊天的規則是用〇〇對話。請您也用〇〇發言。」（以英文寫入）。在角色卡中寫入巨集 `{{speech_language}}`，就會放在那個位置，沒有寫則會自動加入。「自動」時，提示詞不會決定語言（讓 AI 模型能配合場合與個人簡介選擇用語。巨集 `{{speech_language}}` 不會填入任何內容）（巨集的一覽見 [USER 與聊天的成員](#user-與聊天的成員)）。「自動」在第一次能從 USER 的發言判斷出語言時採用該語言。之後，同一種其他語言連續兩次被判斷出來時，才換成那種語言（中間夾著一則目前語言的發言，就重新計數）。短的發言，或無法判斷語言的發言（只有符號、幾種語言差不多各占一半等），不做判斷，語言也不變。角色記憶的搜尋也會使用這個語言（方言與說話方式，會當作該語言（日語等）處理）。自動且尚未能判斷語言的聊天（新的聊天等），會使用選單（☰）中的「介面語言」（顯示為「選單的介面語言」）。
- **預定**（📅）：每個聊天的共用預定（單次與重複）。以月曆開啟，有預定的日子會以小字顯示時間與概要（放不下的部分顯示為「+筆數」。畫面寬度窄時只顯示筆數）。按日期就會進入當天的預定清單與新增、編輯的畫面（日期固定為當天）。用「‹」「›」切換前後的月份，用「今天」回到本月。預定的 3 分鐘前，聊天的 USER 成員與角色雙方都會收到通知。那個時刻 Akane Chat 或角色停止時，會在開始運作後送達。收到通知的角色會醒來，自己決定要不要說話。說話時也可以在 Web 上查詢（Web 搜尋為開啟的角色）。對 USER 而言，尚未收到的通知會在開啟畫面時顯示。角色也能確認與變更預定。
  - **重複的預定**：在新增、編輯畫面的「重複」中，可以選擇每天、每週、每月。用「間隔」設成「每 2 週」這樣的隔週或隔月，每週的話選擇星期（可複選。例：週一、週三、週五），每月的話在「每月的日期」中選擇開始日的日期（例：「3 日」）或與開始日相同的第 n 個星期幾（例：「第 1 個星期二」。第 5 週則為「最後一個星期二」）。「結束日期」可以不填。按下的日期就是開始日（最早可能符合的日子），隔週等的週從星期一開始，開始日所在的週是第 1 週。月份中不存在的日子（2 月 31 日），以及因夏令時間切換而沒有該時刻的日子會略過。月曆上會在所有符合的日子顯示，日期的畫面中會顯示像「重複：每 2 週 一、三、五 開始 2026-11-03 下次 2026-11-04」這樣的內容。通知會在每一回的 3 分鐘前送達，該回過去後，行事曆會顯示下一回（Akane Chat 停止期間的各回，只有第 1 回會延遲送達，其餘略過）。最後一回已經過去的預定，會和過去的單次預定一樣保留下來。重複的預定也算作 1 筆（每個聊天最多 128 筆）。
  - 也可以請角色做（例：「隔週的一三五早上 5 點，幫我整理那一週的新聞」）。角色會把重複的預定登記為 1 筆，在每一回的通知時醒來，每次都會查詢並說話。不需要每天重新建立預定。
  - 也可以一次請求多個行程：把行程列成清單，或附上行程表檔案（文字、PDF 等），請角色「把這些加入行程」，角色會一次全部登記（日期或時間不明確的，不會登記，而是向你確認）。一個聊天最多 128 個行程，一次請求最多新增 128 個。在關閉了直接回覆的群組聊天中，角色在決定是否發言時讀取附件；超過該決定輸入一半的大檔案不會讀取內容（只告知其大小），也不會從中登記，請把行程表分成較小的檔案附上。
- **世界觀設定（Lorebook）**（在 🌐 之中）：聊天的世界觀設定（[世界觀設定（Lorebook）](#世界觀設定lorebook)）。🌐 視窗下方的「世界觀設定（Lorebook）」會顯示已儲存項目的數量，用其下方左端的［編輯世界觀設定］開啟。

### 角色的狀態（圖示上的點）

角色圖示右上角小點的顏色表示該角色現在在做什麼。它出現在對話列表、聊天訊息以及選單中角色選擇的圖示上。

- **綠色**：醒著，沒有在忙，可以聊天。
- **藍色**：醒著，正在進行自己的活動（研究等）。
- **紫色**：對話中。
- **紅色**：成為書本，或正在維護。
- **灰色**：在睡覺（說夢話回答時也是灰色；被叫醒並交談時是紫色）。

把滑鼠移到點上，會以文字顯示角色的名字和狀態。在一對一聊天中，畫面上方名字的下面也會以文字顯示狀態。未讀訊息的標記「!」顯示在圖示的右下角。

兩種狀態同時成立時，顏色按以下順序決定：睡覺（灰色）、對話中（紫色）、自己的活動（藍色）。例如，在研究時被搭話的角色會變成紫色。在手機或平板上無法把滑鼠移到點上，請開啟一對一聊天，查看畫面上方以文字顯示的狀態。

### 對話列表的資料夾

聊天可以放進資料夾。在對話列表中，同一資料夾的聊天會合併為 1 列。

- **角色的資料夾**：角色的個別聊天，一律放在該角色的資料夾中。用「從其他系統複製」複製過來的該角色的聊天，以及用該資料夾的「＋新聊天」建立的聊天，也會放進同一個資料夾。列上會顯示角色目前的名稱與頭像（名稱改變也仍是同一個資料夾）。這是自動決定的，無法在設定中變更。
- **名稱的資料夾**：在「設定」→「群組聊天」的編輯畫面的「資料夾」中輸入名稱後，同名的群組會合併為 1 列（留空則不放進資料夾）。「從其他系統複製」會把 SillyTavern 群組的聊天放進以群組名稱命名的資料夾。
- 列上會顯示資料夾的名稱、頭像，以及資料夾中最新的發言。其中任何一個有未讀的發言，列上就會加上未讀的標記。
- 用列下方的下拉選單，選擇要開啟的聊天（一開始是有最新發言的聊天）。各聊天會加上未讀、「等待回覆」、「所有人都婉拒了」的標記。在下拉選單中選擇聊天就會開啟該聊天，按該列則會開啟下拉選單中選擇的聊天。
- 只有 1 個聊天的資料夾，以及沒有放進資料夾的聊天，是 1 列（沒有下拉選單）。
- 列出的只有目前選擇的 USER 身為成員的聊天。資料夾的列也只由這些聊天組成。

**＋新聊天**：以與目前開啟的聊天相同的成員（角色與 USER 成員），在同一資料夾中建立新的聊天並開啟。從任何聊天都能使用（包括只有個別聊天的角色，或只有 1 列的聊天）。

- 按聊天畫面右上的「＋」（在 🌐、📅 旁邊）。只有在目前選擇的 USER 是該聊天的成員，且聊天處於可用狀態（不是等待回覆或所有人都婉拒了）時才會顯示。在初次設定 API 金鑰期間不會顯示。
- 在資料夾的列中，也可以用下拉選單最後的「＋新聊天」建立（成員與下拉選單中選擇的聊天相同）。

- 標題是資料夾名稱與日期時間（例：「Yaori 2026-03-02 10:15」）。之後可以在「設定」→「群組聊天」中變更。
- 因為已經是在一起的成員，所以不會邀請，所有人會直接成為成員。在角色的資料夾中選擇個別聊天時，會成為該角色與製作人的群組聊天。
- 剛建立的聊天是空的。先開口的是你：和一般的群組一樣，向角色說話它就會回答（角色主動說話的場合，整理在[角色主動說話的時候](#角色主動說話的時候)）。
- 能建立的只有該聊天身為成員的 USER。無法從還沒有任何人參加的群組（等待回覆）建立。

### USER 與聊天的成員

聊天的成員是角色與 USER。

- **個別聊天**：每個角色有 1 個，只屬於該角色的**製作人**。製作人是建立該角色時（用「新增角色」建立時）在 Akane Chat 中選擇的 USER。從帳號 BAN 復活的角色，其製作人與 BAN 之前相同。用「從其他系統複製」複製的角色，製作人是由在 SillyTavern 中與該角色交談最多的人設複製而來的 USER（[從 SillyTavern 複製（「從其他系統複製」）](#從-sillytavern-複製)）。但禮賓助理與管家的個別聊天以所有 USER 為成員，不論哪個 USER 開啟都是同一個對話（在那裡說的話由各 USER 共享）。從那裡用「＋新聊天」建立的聊天，只有當時選擇的 USER 是成員。與圖片生成專門角色的聊天只屬於新增它的 USER。
- **群組聊天**：受到邀請並參加的人是成員（[群組](#群組)）。
- **對話列表**中，只會列出目前選擇的 USER 身為成員的聊天。在選單（☰）的「使用者／人設」中切換 USER 後，列表也會變成該 USER 的。沒有 USER 成員的聊天，不會出現在任何人的列表中。
- 目前選擇的 USER 不是任何聊天的成員，也沒有收到邀請時，對話列表中會顯示「（USER 名稱） 沒有參加任何聊天。在選單（☰）的「使用者／人設」中切換，就會顯示其他 USER 的聊天。」。
- 聊天畫面右上的下拉選單中，只會列出該聊天的 USER 成員。以不是成員的 USER 開啟聊天時，會切換為該聊天的第一位 USER 成員。
- 不是成員的 USER，無法在該聊天中發言、閱讀訊息，或處理預定、對話的語言與附件。
- 從角色的角度來看，聊天的參與者全都是有名字的「人」。角色不會被告知參與者是 USER 還是角色。出生日期已知的參與者（無論是 USER 還是角色），為了確認年齡，也會把出生日期告訴角色。角色會把在該聊天中最後發言的對象（自己以外），當作目前正在交談的對象。
- 角色卡中的 `{{user}}`（`<USER>`），在任何聊天中都會變成該角色的製作人（建立該角色的 USER）的名稱。不建議使用 `{{user}}`（[5. 新增角色](#5-新增角色)）。
- 角色卡中可以使用的巨集有：`{{char}}`、`<BOT>`、`<CHAR>`（角色的名稱；角色卡有暱稱時為暱稱）、`{{user}}`、`<USER>`（製作人的名稱）、`{{group}}`、`{{groupNotMuted}}`、`<GROUP>`（聊天成員的名稱）、`{{charIfNotGroup}}`、`<CHARIFNOTGROUP>`（1 對 1 聊天中為角色的名稱，群組中為空白）、`{{notChar}}`（角色以外參與者的名稱）、`{{date}}`、`{{time}}`（目前的日期與時刻）、`{{speech_language}}`（以聊天的對話語言說話的規則「這個聊天的規則是用〇〇對話。請您也用〇〇發言。」（以英文寫入）。沒有寫時會自動加在提示詞的結尾附近，所以只有想決定位置時才需要寫）。Character Card V3 的 `{{random:A,B}}`、`{{pick:A,B}}`、`{{roll:N}}`、`{{reverse:A}}` 也會被替換，`{{// …}}`、`{{hidden_key:…}}`、`{{comment:…}}` 不會傳給 AI。其他巨集會照原樣傳遞。角色編輯畫面的個人簡介欄中，也會顯示這段說明。

刪除 USER（「設定」→「使用者／人設」。用與選單相同的下拉選單選擇，再按右側的「刪除」）：

- 目前選擇的 USER，以及最後 1 位 USER 無法刪除（請先選擇其他 USER，或新增一位）。
- 身為角色製作人的 USER 無法刪除。會顯示是哪個角色的製作人（哪個角色的個別聊天屬於該 USER）。
- 刪除其他 USER 時，該 USER 會從所有群組中移除，給該 USER 的邀請也會取消。沒有 USER 成員的群組不會被刪除而會保留，但不會出現在對話列表中。

### 群組

群組要透過邀請加入。

在「設定」→「群組聊天」→「＋新增」中，輸入群組名稱（ID 會自動加上），在「參與的角色／順序」中勾選要邀請的角色，在「參與的使用者／人設」中勾選要邀請的 USER（角色至少 1 位。可以用名稱左側的 ↑ ↓ 變更角色的順序。新群組中，目前選擇的 USER 已經勾選）。資料夾在建立時不會顯示，要在建立後於編輯畫面中設定。
儲存後，建立群組的 USER（當時選擇的 USER）會成為第一位成員，勾選的其他對象會收到邀請。有人參加的那一刻起，群組就可以使用。
角色之間只會透過群組的對話認識彼此。

- **角色會自己決定。** 收到邀請的角色，會根據自己的個性，以及對邀請人、參與者所記得的事，自己決定要參加還是婉拒（Akane Chat 不會代為決定）。角色停止中的話，會在啟動時收到邀請。無法決定時（AI 的錯誤等），會之後再考慮一次。
- **給 USER 的邀請**，會在選擇該 USER 時，附上「參加」「婉拒」按鈕顯示在對話列表的最前面（群組名稱、邀請人、參與者）。參加後，該群組就會出現在對話列表中。
- 在有人參加之前，群組會在建立者 USER 的對話列表中顯示「等待回覆」，還不能發言。受邀的所有人都婉拒時，會顯示「所有人都婉拒了」（可以重新邀請，或刪除群組）。
- 邀請中、已婉拒的人還不是參與者，不會收到對話，也無法閱讀。
- 群組的編輯畫面中，會顯示每個人的狀態（「參與中」「邀請中」「已婉拒」）。新勾選的對象，會收到來自編輯者 USER 的邀請。取消勾選時，參與者會被移除，等待回覆的邀請會被取消。勾選已婉拒的對象，會再邀請一次。
- 從其他系統匯入的群組（過去聊天的記錄），不需要邀請，維持匯入時的成員。
- **資料夾**（只在編輯畫面中）：輸入名稱後，會與同一資料夾的聊天在對話列表中合併為 1 列（[對話列表的資料夾](#對話列表的資料夾)）。可以輸入新的名稱，或從候選中選擇已使用的資料夾名稱。沒有勾選 USER 也能儲存（例如要把角色建立的聊天合併到同一資料夾時）。放在角色資料夾中的群組，會顯示「資料夾：（角色名稱）（角色的資料夾。會自動設定）」，無法變更。

#### 角色建立的聊天

角色也會自己建立新的聊天並邀請別人。在考慮要不要說話時（與平常相同的時機），除了「說話」「沉默」之外，也可以選擇「建立新的聊天並邀請」。沒有數量或次數的限制。

- 決定要不要建立時，角色也看得到與同一群人的聊天中，自己邀請而在等待回覆的聊天，以及受邀而還沒回答的聊天。要不要另外建立成員相同的聊天，由角色決定（2 位幾乎同時決定時，可能會建立 2 個）。
- 能邀請的只有曾經與該角色在同一個聊天中的人（無論是現在的聊天還是以前的聊天。不區分 USER 或角色）。
- 受邀的 USER，會在對話列表的最前面看到邀請的角色名稱，以及角色寫的「想說話的理由」。受邀的角色，一如往常由自己決定。
- 有人參加後，建立聊天的角色會先開口 1 次（角色停止中的話，則在啟動時。AI 的呼叫失敗時，會隔一段時間再重試。AI 服務以內容為由拒絕時，則不重試）。之後就和一般的群組相同。
- 角色建立的聊天，也會顯示在設定的群組清單中，可以和其他群組一樣編輯、刪除。沒有 USER 成員的聊天，不會顯示在對話列表中。

即使刪除群組，角色的記憶也不會消失。角色會自己記錄、記住所參加群組的對話，刪除後也會原樣保留（被移出群組時也一樣）。群組會從對話列表中消失，Akane Chat 這一側的對話記錄會被刪除（沒有恢復的方法。角色的記憶會保留）。

### 角色主動說話的時候

角色不只是在被搭話時才回答。在下面這些時候，即使沒有人對它說話，角色也會主動開口。說什麼由角色決定，用自己的話來說。

- **第一次的個別聊天**：和角色的個別聊天裡還什麼都沒有時（例如剛新增角色之後），角色會先用自己的話打招呼。它會參考角色卡的第一句問候（first_mes；設定為也從其他問候中選擇時，則是第一句問候和其他問候中的一個），但不會照著唸。參考的問候是空的時候不會打招呼。禮賓助理和管家被新增後也會主動打招呼。
- **角色建立的聊天**：有人加入角色建立並邀請的聊天後，建立聊天的角色會先開口 1 次（[角色建立的聊天](#角色建立的聊天)）。
- **預定的通知**：預定（📅）的通知送達時，角色會考慮要不要說話。你請角色登記的預定（例如：每天早上 7 點整理新聞），可以用來讓角色在每次通知時去查並說出來。
- **自主研究之後**：透過自主研究學到新東西時，或研究被停止時，角色會在最新發言所在的聊天中考慮要不要說話。
- **事後想起的事**：回覆之後才想起相關的事時，角色會考慮要不要在那個聊天裡補充幾句。
- **維護的前後**（僅限 AI、仿生人、義體）：AI 和 Synthetic（仿生人）的角色，以及停止方式選擇了維護的 Prosthetic（電子腦化義體）角色，在 Heaven's Door 停止前會在自己選擇的聊天裡留下一句話，回來時也會在同一個聊天裡留下一句話。
- **社群網站和留言板**：參加了社群網站或留言板的角色，有想說的事時，會主動發佈不是回覆的貼文（第 13 章）。
- **無法讀取的聊天**：角色連線到 Akane Chat 時如果有無法讀取的聊天，角色會在那個聊天裡用自己的話告知無法讀取（無法組織言語時，會發出一句固定的話）。

在群組聊天中，還沒有人說話時，任何角色都不會先開口（剛建立的新聊天也一樣；只有角色建立的聊天依照上面所說）。角色卡的群組專用問候，是角色在那裡第一次說話時的參考。

### 禮賓助理

有一位引導 Yaori 用法的角色「禮賓助理」。每種語言各有 1 位，名字是八織 愛（Yaori Ai）。名字在日文與中文中以漢字書寫，在其他語言中寫作 Yaori Ai，並以該語言在括號中註明職業（繁體中文為八織 愛（禮賓人員），日文為八織 愛（コンシェルジュ））。管家的名字讀音相同，因此以職業區分。英文、德文、法文、義大利文、印尼文與葡萄牙文的禮賓助理還會附上語言名稱。圖片是 Yaori 的吉祥物八織 愛，每種語言的服裝都不同。禮賓助理扮演女性（寫在角色卡的說明（description）中）。想用方言接受引導時，請在該聊天的對話語言（🌐）中選擇方言（[9. 聊天畫面](#9-聊天畫面)）。

- **何時新增**：用第一把 API 金鑰（或本機 LLM）決定了預設的 AI 模型時，就會新增當時畫面語言的禮賓助理（畫面不是英文時，不會新增英文的禮賓助理。角色會自動啟動，個別聊天會出現在對話列表中）。在選單（☰）中變更畫面的語言再回到對話列表，就會新增該語言的禮賓助理。20 種語言全都有準備。用「新增介面語言」新增的 20 種以外的語言作為畫面語言時，會是英文的禮賓助理（已經有英文的禮賓助理時不會新增）。
- **依據什麼引導**：翻譯成該語言的這份使用指南與路線圖。指南與路線圖作為「每次整份放入」的資料，放在角色的 RAG（[RAG](#rag資料)）中（放不進撰寫回覆的 AI 模型時，會搜尋並放入需要的部分）。職責（「你是依照 Yaori 使用指南及 Yaori 路線圖的內容，引導 {{USER}} 使用的禮賓人員。請扮演一位女性禮賓人員。」，以及有其他禮賓助理在場時的回答方式）寫在角色卡的說明（description）中，和其他角色一樣可以改寫。
- **更新時**：在更新（[8. 更新](#8-更新)）中，禮賓助理 RAG 中的指南與路線圖會換成新版本。記憶、對話、說明（description）、設定，以及自己新增的 RAG 資料都會原樣保留。即使改寫了指南與路線圖的檔案，更新時也會恢復原狀，所以想改變的事，請寫在說明（description）中，或作為另一份資料新增到 RAG。不過，圖片與名稱如果仍是 Yaori 放入時的樣子，更新時會換成新版本的內容。說明（description）只有在說明與名稱都仍是放入時的樣子時才會替換。即使改寫了管家的說明，只要描寫外貌的那一行仍是放入時的樣子，就只替換那一行。名稱被替換的卡片，其說明中會加入一行寫有原本名稱的內容。其他您自己改過的會保留。
- **AI 模型**：使用新增時的預設 AI 模型（[預設的 AI 模型](#預設的-ai-模型)），Web 搜尋為開啟（為了用 Web 查詢指南中沒有寫的最新資訊，並只附上出處回答確實的資訊）。完整記憶也是開啟。之後可以用「編輯」變更。指南與路線圖放得進 AI 模型時，每次都會整份傳送，因此每次使用的費用會相應提高（Claude 與 GPT 會因提示詞快取，第 2 次以後較便宜。放不進時會以搜尋放入：[RAG](#rag資料)）。
- **記憶**：禮賓助理和其他角色一樣，是擁有自己記憶的角色。每種語言是不同的角色，記憶也各自擁有。
- **錯誤的通知**：Yaori 的程式或角色的日誌中出現新的錯誤時，會通知禮賓助理與管家中您主要交談的那一位（個別聊天記錄較大的那一位），該角色會在個別聊天中，告訴您發生了什麼事、所知範圍內的原因與修正方法（要不要說、怎麼說由角色決定）。通知會在出現尚未告知的錯誤時送達（同一程式（角色）的同一段文字的錯誤只是重複發生時，不會再次送達；用「設定」中的［封存並清空］清掉的錯誤再次發生時，會以清掉後的次數再送達一次）。通知的內容與當時「設定」中「最近的錯誤」相同：每種不同的錯誤有幾次、最早與最後的時刻，尚未告知的錯誤與之前告知過而現在仍存在的錯誤，有錯誤的角色與程式的數量和名稱。兩位都不在時（已 BAN 時），不會通知。通知會附上寫有其內容的檔案 `yaori-errors.txt`，已通知的錯誤的記錄在 `servers\akane-chat\data\error-notices.json` 中。錯誤本身可以在「設定」的「最近的錯誤」中查看。檔案中還寫有每個錯誤的 Report ID（Yaori 給錯誤的編號，用於在給開發者的報告中找到同一錯誤，不是 API 金鑰）；對於尚未告知的錯誤，還寫有其詳情中提到的位置附近 Yaori 自身檔案的行。禮賓助理與管家不只在收到通知時，每次在個別聊天中回覆時，都可以讀取目前的所有錯誤與所有封存（同一個檔案 `yaori-errors.txt`）（重新啟動角色後也可以）。要不要讀由角色決定。通知檔案會交給該角色的 AI 模型，因此已移除錯誤的文字與詳細資訊中的金鑰、密碼、權杖以及網址的秘密部分。
- **向 Yaori 的開發者回報錯誤**：收到錯誤通知或錯誤記錄（`yaori-errors.txt`）的禮賓或管家使用 AI 服務的模型運作時（即能寫回覆的所有模型，也就是 AI 模型、備用模型、Aux 模型和深思後寫作的模型，都是 AI 服務的模型時；只要其中有一個是本機 LLM 或路由器，就不能寫報告），該角色可以為 Yaori 的開發者寫一份報告（寫不寫由角色自己決定）。報告會顯示在該角色的發言下方，包含標題、內文和［在 GitHub 上開啟 Issue］按鈕。顯示之前，Yaori 會移除 Yaori 資料夾和你的家目錄的路徑、電腦的使用者名稱、Yaori 的使用者和聊天中發言者的名字（2 個字元以上）、Yaori 啟動後連線過的角色的名字、所有已登記角色的 ID、金鑰、密碼和權杖、網址中的使用者名稱、密碼、查詢和 # 之後的部分，以及與使用者在聊天中寫過的內容相同、連續 16 個字元以上的部分；但 Yaori 的 GitHub 是公開的，請仍然讀過內容。按下按鈕後，會在 GitHub 上開啟已填好報告的 Yaori-lab/Yaori（<https://github.com/Yaori-lab/Yaori>） 新 Issue 頁面（如果同一錯誤的 Issue 已經存在，則開啟那個 Issue）；想送出時就在那裡用你自己的 GitHub 帳號送出（需要 GitHub 帳號）。Yaori 不持有任何 GitHub 金鑰，自己不會發布任何內容。報告顯示的標題與內文（包括標題末尾的錯誤 Report ID 與內文末尾的 Yaori 版本行）就是交給 GitHub 的內容：按下按鈕後，它們會交給 GitHub，填入新 Issue 頁面（報告中有錯誤 Report ID 時，Yaori 會先用該 Report ID 在 GitHub 的搜尋中尋找同一錯誤的 Issue）。只有在你於那裡送出時，它們才會公開。
- **不需要時**：和其他角色一樣進行帳號 BAN（[7. 角色的帳號 BAN](#7-角色的帳號-ban)）。曾經新增過的語言的禮賓助理，即使 BAN 了也不會自動新增（可以用 Heaven's Door 的「喚醒」恢復）。
- **在群組中交談時**：不會自動建立由禮賓助理與管家組成的群組。想一次問幾位時，請建立一般群組並邀請他們。在群組中引導也是禮賓助理與管家的職務，所以受邀時會同意（角色卡的說明（description）中有這樣寫）。同一群組中有 2 位以上禮賓助理或管家時，1 個問題由 1 位回答。您是女性的話由管家，不是女性的話（USER 的性別未設定時也一樣。不會從名稱等推測）由禮賓助理優先回答，其中由使用您所用語言的那一位回答。只被叫「Ai」時，也依這個順序由 1 位回答。其他人只有在與自己的指南相比有不足或不同之處時才會補充，並且因為自己指南中的畫面文字是自己語言畫面上的文字，會附帶說明文字可能不同（各自保有自己的記憶）。

### 管家

和禮賓助理一樣是引導 Yaori 用法的角色，扮演男性的管家。要和禮賓助理還是管家交談，由您決定。

- **何時新增**：與禮賓助理相同（決定了預設的 AI 模型時，新增該畫面語言的管家（畫面不是英文時，不會新增英文的管家），變更畫面語言再回到對話列表時，新增該語言的管家。20 種語言全都有準備）。
- **名稱**：八織 藍（Yaori Ai）。在日文與中文中以漢字書寫，在其他語言中寫作 Yaori Ai，並以該語言在括號中註明職業（繁體中文為八織 藍（管家），日文為八織 藍（執事））。英文與德文的管家還會附上語言名稱。圖片是 Yaori 的吉祥物八織 藍，每種語言的服裝都不同。
- **設定**：與禮賓助理相同（類型為 AI。把該語言的使用指南與路線圖放進 RAG，Web 搜尋與完整記憶為開啟。更新時會換成新版本的指南）。是男性管家這件事，寫在角色卡的說明（description）中。
- **個性與說話方式**：彬彬有禮、能幹、沉著冷靜。是會在保持恭敬措辭的同時，偶爾直率指出問題的管家。如果不合您的意，請改寫角色卡的說明（description）（管家自己一開始也會這樣告訴您）。
- **記憶與 BAN**：和禮賓助理一樣，每種語言是不同的角色，記憶也各自擁有。不需要時就 BAN 掉（曾經新增過的語言不會自動重新新增）。
- **在群組中交談時**：與禮賓助理相同。您是女性的話，由管家優先回答。

---

### 深思（內心的商量）

角色有時會在重要的回覆之前，先在內心與其他 AI 模型商量，再決定要說什麼。

- 商量的對象，在 Heaven's Door 角色編輯畫面的「腦內會議（Deliberation）」中選擇（數量不限）。沒有選擇就不會深思（下面勾選了「腦內會議」的角色除外）。
  - 「腦內會議（Deliberation）」要展開來使用。用［＋］新增商量對象，選擇 AI 模型與思考模式（用［刪除］移除）。同一個 AI 模型可以搭配不同的思考模式新增任意次。中立維持 AI 模型原本的想法，其他思考模式則會強烈要求只用那種方式思考（不求平衡，也不配合角色現在想做的事。輕重由角色衡量）。思考模式：中立（維持 AI 模型原樣。不指定思考方式）、幽默（以讓交談對象發笑的發言為目標。笑才是正義）、邏輯（從前提到結論的脈絡，矛盾與跳躍）、合理（對目的的得失與效率）、保守（守住有實績的做法，會失去的東西與風險）、革新（懷疑前提，新的做法與變化）、客觀（第三者的眼光，區分事實與推測）、直觀（第一印象與違和感）、喜好（角色自己的好惡）、品味（趣味、美感、風雅）、父性（分寸與自立）、男性（從男性的立場、經驗來看的接受方式）、母性（接納、同理、守護）、女性（從女性的立場、經驗來看的接受方式）、王道（正攻法，以德服人且合乎道理的做法）、霸道（爭取結果的談判、力量關係與策略）、反論（對角色目前的想法或理所當然的答案刻意唱反調，找出遺漏之處）。回覆下方的「內心的交流」中，每個聲音會顯示「AI 模型、思考模式」。
  - 名稱為「腦內會議」。用［＋］新增「另一個自己」，選擇 AI 模型與思考方式。思考方式中也有天使、惡魔、御宅族、腐女、提示詞。選擇「提示詞」後，下方會出現輸入欄，可以自己撰寫思考方式（志向）（沒有長度上限）。勾選［顯示說明］後，［＋］的下方會顯示每種思考方式的說明。AI 模型的下拉選單中也會顯示費用。
- 勾選了「腦內會議（Deliberation）」下面的「腦內會議」核取方塊（預設不勾選）的角色，會自己創造和移除「另一個自己」（如下）。即使還沒有商量對象，這樣的角色也可能獨自深思，然後創造第一個「另一個自己」。未勾選的角色不會自己創造或移除，只和在這裡新增的「另一個自己」（角色以前創造的也會保留）進行腦內會議。
  - 深思之後，角色有時也會為以後的腦內會議自己創造「另一個自己」（是否創造、讓哪個 AI 模型以怎樣的思考方式思考，由角色決定。AI 模型從該角色目前能用的模型中選擇：在「腦內會議（Deliberation）」那一列的 AI 模型下拉選單中，雲端 AI 模型已有 API 金鑰、本機 LLM 已有伺服器的 URL，且不屬於已停用的供應商）。角色創造的「另一個自己」在「腦內會議（Deliberation）」那一列顯示「由此角色自己建立」，並從下一次深思起一起被呼叫。變更該列的 AI 模型、思考方式或提示詞，標記就會去掉。角色會記得是自己創造的。深思之後，在放得進 AI 模型輸入的情況下，角色會得知自己創造的「另一個自己」的使用情況（包括這一次在內被呼叫的會議數、回答的次數與未能送達的次數、最後被呼叫的時間、該 AI 模型現在是否仍可使用），有時也會將其移除（是否保留由角色決定）。被移除的「另一個自己」會從「腦內會議（Deliberation）」那一列消失。角色會記得已將其移除，之前會議中的內心交流也會保留。在 Heaven's Door 中設定的「另一個自己」，以及在那裡變更過而去掉標記的，角色不會移除。［比較 AI 模型］的試答既不創造也不移除。
- 要不要深思，每次都由角色判斷，由選擇回答方式的模型來判斷：通常是 Aux 模型，Aux 模型與 AI 模型相同時則是 AI 模型。商量時，商量對象會提出各自的想法，進行 1 輪反論後再決定（角色認為有必要時最多 3 輪）。相對地，回覆會花比較多時間，AI 的呼叫也會增加。有判定模型的角色，在該模型明確選擇深思時也會深思（見下）。
- 在一對一聊天中，角色的 Aux 模型會先讀對話，依話題的輕重選擇怎麼回答：不說話；日常閒聊（問候、附和、輕鬆的玩笑、簡短的提問）由 Aux 模型直接快速、低成本地回答；需要認真回答的（煩惱、準確的日期或數字、計畫、需要回想的事、附件、被問到意見）由 AI 模型回答；沉重或敏感的話題先深思再回答（僅在有商量對象時，或勾選了「腦內會議」的角色）。深思之後的回覆由 AI 模型的深思模型來寫（`models.json` 的 `deliberationModel`：隨附的 Claude 為 Claude Fable 5.2，ChatGPT 為 GPT 6.3 Astra；沒有則由 AI 模型來寫）。不論哪種回答方式，都用同樣的角色卡、記憶和說話方式的範例，所以語氣一致。Aux 模型與 AI 模型相同時，和以前一樣由 AI 模型一次回答。有判定模型的角色，會先由該模型選擇（見下）。
- AI 模型來自 OpenAI（ChatGPT）或 Google（Gemini）的角色，會先由該公司的判定模型（Decisions API）讀對話，給出每種回答方式的機率。它明確選擇日常閒聊、認真回答或先深思時，就照它的選擇，Aux 模型不作選擇。覺得不說話較好或拿不定時，依上述由 Aux 模型選擇（在群組聊天中當場選擇回答方式的角色也一樣）。判定模型只在由 Aux 模型選擇回答方式時（Aux 模型與 AI 模型不同，且不經過 Speech Intent 回答時）才作選擇。判定模型在 10 秒內沒有回答時，也由 Aux 模型選擇，之後 10 分鐘內不向該判定模型提問。判定模型使用與 AI 模型相同的 API 金鑰呼叫，在 AI Model Activity 中顯示為 Speech Intent。
- AI 模型是本機 LLM 的角色，如果那台伺服器的電腦上裝了判定器（NVIDIA Nemotron 3.5 Decision），就由它以同樣方式選擇，不需要 API 金鑰。在「新增本機 AI 模型」的「角色回答方式的判定器」中安裝，需要 GPU / NPU（GPU 記憶體能同時容納它和對話 AI 時，一開始就會被勾選）。沒裝時由 Aux 模型選擇。
- 在群組聊天中也以同樣的方式選擇回答方式。由 Aux 模型（Speech Intent）決定是否發言時，會同時選擇回答方式：閒聊由 Aux 模型撰寫，需要謹慎的內容由 AI 模型撰寫，深思後的回答由深思模型撰寫。取消勾選「在群組聊天中，由輕量模型（Aux 模型）判斷是否需要發言」的角色，會像 1 對 1 聊天一樣在一次呼叫中選擇。
- 沒有深思模型的 AI 模型（例如隨附的 Gemini、Sakana 模型）也能深思，深思之後由 AI 模型自己撰寫回答。
- 出現在聊天中的只有回覆。內心的交流由角色自己記得，之後也能想起。其他角色無法閱讀。
- 要在回覆下方顯示「內心的交流」的摺疊區塊，請用「化為書本」停止目標角色，在 Heaven's Door 中打開該角色的［記憶讀寫］→「認知與記憶」，勾選「腦內會議（Deliberation）」下方的「在回覆下方顯示腦內會議與深思的內心交流」（每個角色各自的設定。預設不顯示）。角色的［編輯］中不會出現這個項目。
  - 勾選後，對於 AI 模型的 API 會回傳思考內容（Reasoning）的 AI 模型（Claude 的思考摘要、本機 LLM 的思考等），即使是沒有深思的回覆，也會把那些思考顯示在「內心的交流」的最後。勾選之前的回覆不會顯示。
  - 勾選期間，也會請 OpenAI 與 Gemini 提供思考內容的摘要並顯示（取消勾選後就不會請求）。

### 從手機或平板使用（區域網路）

也可以用手機或平板聊天（目前還需要在同一個家用區域網路中另有一台執行 Yaori 的裝置，我們計畫在下一次重大更新中讓 Android 和 iPhone / iPad 單獨也能使用）。同一家用網路（Wi-Fi 或有線區域網路）中的手機、平板和其他電腦，可以在瀏覽器中使用聊天（例如在浴室或廚房裡說話時）。

1. 在設定頁面的「從區域網路中的其他裝置使用」中，開啟「從本機所在區域網路（家用網路）中的手機和平板使用聊天」。在 Windows 上，為了讓防火牆僅對區域網路開放，會要求系統管理員核准。開啟期間，每次啟動都會檢查規則，只有某個連接埠沒有規則時（例如連接埠改變後）才會再次要求核准。 Windows 在某個連接埠上封鎖 Node.js 時，也會再次要求。
2. 結束 Yaori 後重新啟動（此設定從下次啟動起生效）。
3. 在手機或平板的瀏覽器中開啟設定頁面同一欄中顯示的位址（形如 `http://192.168.0.20:8010/`）。

- 不要求金鑰或密碼。區域網路中的任何人都能使用，因此請只在可信任的網路中開啟。
- 其他裝置無法連線時，在 Windows 上，設定頁面的同一欄會顯示原因。Windows 將這台電腦的網路視為「公用」時，其他裝置無法連線。如果是家裡等可信任的網路，請在 Windows 設定 → 網路和網際網路中改為「私人」。如果是咖啡廳、車站、飯店等真正的公共網路，請不要改為私人，也不要透過區域網路使用 Yaori（同一網路中的任何人都能使用你的聊天）。如果因為關閉了 Windows 的「要允許存取嗎？」而封鎖了 Node.js，請重新啟動 Yaori：它會要求系統管理員核准，並只從封鎖中移除 Yaori 的連接埠。啟動時拒絕了系統管理員核准，也會在那裡顯示。因 PowerShell 未執行等原因無法檢查時，也會這樣顯示；重新開啟設定頁面會再檢查一次。
- 從其他裝置可以使用聊天畫面，以及在其上開啟的設定、角色編輯和 AI Model Activity。從 SillyTavern 等複製請在本機進行。
- 在其他裝置的瀏覽器中，[複製] 可能無法寫入剪貼簿。這時文字會被選取，請用裝置的選單複製。
- 在其他裝置上按 [更新] 時，更新在電腦上進行。Yaori 重新啟動後，該裝置的畫面會自動重新開啟。在電腦上失敗時會顯示出來。Yaori 10 分鐘都沒有回應時，會提示您查看電腦的畫面。
- 關閉後，從下次啟動起只在本機使用。本機未連上任何區域網路（沒有家用網路的位址）時，即使開啟也只在本機使用（設定頁面會這樣顯示）。

#### 在 iPhone・iPad 上像 App 一樣使用

可以從 iPhone・iPad 的主畫面像 App 一樣使用 Yaori（目前還需要在同一個家用區域網路中另有一台執行 Yaori 的裝置，我們計畫在下一次重大更新中讓 Android 和 iPhone / iPad 單獨也能使用）。請讓電腦保持開機。

1. 用 Safari 開啟上面第 3 步的網址。
2. 點一下分享按鈕（方框中伸出向上箭頭的按鈕）。如果畫面上沒有，先點一下網址列旁的「⋯」，再點一下「分享」。
3. 點一下「加入主畫面」。如果看不到，點一下「檢視更多內容」或向下捲動。
4. 開啟「打開為網頁 App」（確認它已開啟），然後點一下「加入」。
5. 從主畫面上的 Yaori 圖示開啟。它會以全螢幕開啟，沒有 Safari 的網址列和分頁。如果在 Safari 中開啟，請刪除圖示，開啟「打開為網頁 App」後重新加入。

- 在 Safari 中開啟聊天時，畫面底部會顯示加入方法。按下［關閉］後，該 iPhone 或 iPad 上會一直隱藏。
- 設定、角色編輯、AI Model Activity 和初次設定的頁面會在聊天上方開啟。按 [聊天] 或 [關閉] 回到聊天。AI Model Activity 總是顯示在聊天畫面中。
- 電腦的網址變了以後，圖示就打不開了。請用 Safari 開啟新網址，再加入一次。
- 在 Android 的 Chrome 中，Yaori 無法以 App 加入，Chrome 會改為提供放置捷徑的選項。選擇它後，主畫面上的圖示會在 Chrome 中開啟 Yaori。

## 10. 語言與時區

| 畫面 | 變更方法 |
|---|---|
| Akane Chat | 語言在「設定」（選單（☰）的齒輪）的「介面設定」中的［介面語言］。時區在聊天畫面的🌐 |
| Heaven's Door、從其他系統複製 | 沒有語言的選擇。會使用在「設定」的「介面設定」中以［介面語言］選擇的語言 |
| 新增角色 | 沒有語言的選擇。會使用在「設定」的「介面設定」中以［介面語言］選擇的語言。Akane Chat 停止時，維持之前使用的語言 |
| 更新工具（deploy） | 依照 Windows 的顯示語言 |

畫面的語言在所有畫面中共用。初始值為「Auto」，以瀏覽器的顯示語言顯示（不在 20 種支援語言中的語言則為英文。日文的瀏覽器則為日文。粵語為繁體中文，吳語為簡體中文）。語言在「設定」的「介面設定」中以［介面語言］選擇，所有畫面都會變成該語言。保持開啟的其他畫面，會在切換到該分頁時切換。Akane Chat 停止期間選擇的語言，只會用於該畫面。AI Model Activity 無論畫面的語言為何，都以英文顯示（這是規格）。
變更畫面的語言再回到對話列表，就會新增該語言的禮賓助理（[禮賓助理](#禮賓助理)）。

**新增介面語言**：用「設定」頁面「介面設定」中的［Add language］新增 20 種以外的語言。輸入該語言的名稱（以該語言書寫）與語言代碼（BCP 47，例如 nl、pt-BR）後，預設的 AI 模型會把所有畫面的文字翻譯成該語言，它會出現在［介面語言］的清單中。翻譯保存在這台 PC 的使用者資料中，更新不會刪除它。如果您先前自己新增的語言在更新後成為產品的 20 種語言之一（例如阿拉伯語 ar），您新增的翻譯檔案會保留，但該語言在清單中只出現一次，並使用產品的翻譯。以帶有地區的代碼（例如 ar-SA）新增的語言會作為另一種語言留在清單中，仍可使用您新增的翻譯。需要一些時間，AI 服務會依文字量收費。文字會送到預設 AI 模型（無法使用時為代替它的模型）的 AI 服務，這些呼叫會在 AI Model Activity 中顯示為 Akane Chat 的呼叫。無法翻譯的文字，以及翻譯後預留位置（`{name}` 等）改變了的文字，維持英文。［翻譯其餘部分（12 個詞）］只在目前顯示的語言是您新增的語言、且其中仍有英文文字（例如更新增加的文字）時出現，名稱後附上數量；它會翻譯這些文字。產品的 20 種語言沒有這個按鈕。使用指南不會翻譯。禮賓助理與管家只有 20 種語言的，因此把新增的語言作為畫面語言時，不會出現該語言的禮賓助理與管家（使用英文的禮賓助理與管家；還沒有時新增英文的，已經有時不新增）。由右往左書寫的語言（隨附的阿拉伯語、烏爾都語、波斯語、希伯來語，以及您新增的語言）中，畫面的排列也會由右往左。發言、聊天名稱與輸入欄文字的方向不由畫面語言決定，而由該文字的內容決定，因此由右往左的文字中混有 URL、程式碼、數字或英文字母的名稱時，順序也不會錯亂。數字在所有語言中都是 0～9，日期為西元。烏爾都語在 PC 上有波斯體（Nastaliq）字型（Windows 的 Urdu Typesetting、Noto Nastaliq Urdu 等）時，會以該字型顯示。

時區（在聊天畫面的🌐）：預設為「本機（這台 PC：時區名稱）」，也就是執行 Yaori 的電腦的時區。在「時區」右側的下拉選單（左側是時區）中選擇「全部」（預設）並儲存，所有聊天（沒有自己時區的聊天）的時區都會改變。選擇「僅這個聊天」，就能只讓該聊天使用不同的時區。聊天的時刻與行事曆，會以該聊天的時區顯示。

支援語言（20）：العربية、বাংলা、Deutsch、English、Español、فارسی、Français、עברית、हिन्दी、Bahasa Indonesia、Italiano、日本語、한국어、
Português、Русский、Türkçe、اردو、Tiếng Việt、简体中文、繁體中文

畫面的語言與和角色對話的語言是不同的設定（[9. 聊天畫面](#9-聊天畫面)）。日語的方言與說話方式、中文的種類、英語的地區，不是在畫面的語言中選擇，而是在對話的語言中選擇。

---

## 11. 資料的位置與備份

| 內容 | 位置 |
|---|---|
| 角色的記憶、對話、角色卡 | `independent-characters\<角色ID>\data\`（每個聊天是 `data\chats\` 中的 1 個檔案：發言、完整記憶的編輯記錄、不發言的判斷） |
| 角色的 API 金鑰、權杖 | `independent-characters\<角色ID>\.env` |
| 今後建立的角色用的 API 金鑰（在選單中輸入的） | `independent-character-source\.env` |
| 聊天記錄（共用的正本） | `servers\akane-chat\data\chats\` |
| USER、群組 | `servers\akane-chat\data\users\`、`servers\akane-chat\data\groups\` |
| 角色的登記與驗證權杖 | `servers\akane-chat\config\independent-characters.json`、`servers\akane-chat\config\independent-character-secrets.cmd` |
| 被 BAN 帳號中的角色 | 與其他角色相同的 `independent-characters\<角色ID>\`（BAN 中這件事記錄在 Akane Chat 的登記資訊 `servers\akane-chat\config\independent-characters.json` 中） |
| 從 SillyTavern 等複製的記錄（不含 API 金鑰的值） | `servers\d4c\data\` |
| 附加到聊天的檔案的原始檔 | `servers\akane-chat\data\attachments\` |
| USER 的圖片（顯示在畫面上的 PNG） | `servers\akane-chat\public\users\` |
| 角色讀過並記住的附件 | `independent-characters\<角色ID>\data\attachments\` |

備份可以在設定頁面的「備份」（最近的錯誤的上方）中進行。

- 用［設定］選擇備份目的地的資料夾（Yaori 資料夾之外。例如 USB 外接硬碟）。
- ［立即備份］：停止聊天、角色、Heaven's Door 與 D4C，把整個 Yaori 資料夾複製到 `<資料夾>\Yaori-backup-<日期-時間>`，完成後重新啟動。設定頁面的分頁會切換到備份畫面，顯示進度條、已複製的大小與經過時間。記憶很大時會花比較久。完成後用［返回設定］返回。
- 定期自動備份：選擇每天、每週（星期幾）、每月（日期。該月沒有的日子則為月底）與時刻。在那個時刻 Akane Chat 有在運作的話，就會同樣地備份，並在瀏覽器中開啟備份畫面。名稱為 `Yaori-autobackup-<日期-時間>`。比「保留的世代數」（預設 7）更舊的定期自動備份會被刪除。立即備份不會被刪除。會被刪除的，只有這個安裝中、已經複製到最後的定期自動備份。沒有複製完成標記的備份（因強制結束等而中途停止的），以及無法讀出屬於哪個安裝的備份，不計入世代數，也不會刪除（不需要的話請手動刪除）。與其他安裝共用同一個儲存位置時，想保留的舊世代，先移到別的儲存位置比較保險。
- 停止時：畫面上會顯示原因（儲存位置的磁碟空間不足、找不到儲存位置（外接硬碟已拔除）、沒有權限、其他程式正在使用 等）。空間不足時，不會停止任何東西，只會通知。複製到一半的資料夾會被刪除。結果也會顯示在設定頁面的「備份」那一列。
- 不複製的內容：`node_modules`（可以透過更新重新安裝）等。在本機伺服器設定時下載的檔案，預設也不複製：繪圖模型與 stable-diffusion.cpp 的程式、BGE-M3 的 Python 環境與模型快取、產品內的 Ollama 模型與程式、llama.cpp 的程式、圖片 Embedding（Qwen3-VL-Embedding）的模型、分段下載後合併的本機 LLM 檔案、只用 1 張 GPU 時 llama-server 執行的發話模型（因為很大，而且有些依授權無法再散布。設定與 API 金鑰也包含在平常的備份中）。要包含時，請在設定頁面的「也備份本機 AI 模型」打勾（閱讀警告後按［OK］）。從不包含的備份還原時，請重新設定一次本機伺服器。`start-all` 下載的 Node.js（`servers/local/node`）預設也不複製（在「也備份本機 AI 模型」打勾時會複製；從不包含它的備份還原時，`start-all` 會詢問是否重新下載）。角色回答方式的判定器（Nemotron 3.5 Decision）的模型（`servers/local/decision-judge/models`）預設也不複製。
- 定期自動備份的時刻預設為 04:00（長期記憶的夜間整理從 3:00 開始）。
- 還原時：把備份的資料夾（`Yaori-backup-…`）複製到某處，用其中的 `start-all` 啟動。要放回原本的位置時，先用 `stop-all` 停止 Yaori，再與原本的資料夾替換。
- **請不要把備份交給他人**（其中也包含 API 金鑰與權杖）。另外，在「也備份本機 AI 模型」打勾的備份中，也會包含本機伺服器（本機 LLM、本機 Embedding、本機的繪圖模型）的程式與模型。因為可能牴觸這些的授權，請不要再散布。

手動進行時，請先用 `stop-all.cmd` 停止 Yaori，再複製整個 Yaori 資料夾。
`.env` 與 `independent-character-secrets.cmd` 中有 API 金鑰與權杖。請不要與他人共用。

---

## 12. 遇到問題時

| 症狀 | 要確認的事 |
|---|---|
| 角色一直是「已停止」 | `independent-characters\<角色ID>\data\log\console.txt`（若設定為顯示主控台，也看該角色視窗中的錯誤顯示） |
| 角色無法啟動，console.txt 中出現「Character ownership is already held」 | 有其他程序正在使用該角色的資料夾。括號內是 `heavens-door` 的話，請關閉 Heaven's Door 的編輯畫面；是 `runtime` 的話，表示該角色已經啟動。角色異常結束時（關閉了視窗、電腦斷電等）留下的記錄，不會妨礙下次啟動。只有在顯示的編號的程序實際在運作時，才會出現這則訊息 |
| 停電或強制結束後，console.txt 中出現「skipped an unfinished record」 | 只有寫入途中停止的最後 1 筆（發言等）被略過讀取。其他的對話可以照常使用。寫到一半的暫存檔（`.tmp`），以及中途停止的分身建立、角色建立中的未完成資料夾，會在下次啟動時自動刪除 |
| 角色不回覆、無法選擇模型 | 「設定」中「API 金鑰」的狀態、停用的供應商（`models.json` 的 `disabledProviders`）、「編輯」畫面的 AI 模型 |
| 視窗一閃就消失、無法啟動 | 「設定」最下方的「最近的錯誤」。start-all 什麼都無法啟動時，設定頁面會自動開啟並顯示「最近的錯誤」。設定頁面也打不開時，看該系統資料夾中的 `data\log\console.txt` |
| 啟動、停止不順利 | `launcher\data\log\launcher-latest.log`、`launcher\data\log\console.txt` |
| Akane Chat 的畫面打不開 | `servers\akane-chat\data\log\console.txt`、連接埠 8010 是否被其他軟體使用 |
| 更新時顯示「無法更新。」 | 更新畫面上 [複製] 複製的原因與日誌路徑（`launcher\data\log\update-<開始時間>.log`，每次更新都會保留；最後一次也寫在 `update-latest.log`）。下方的句子會說明是什麼都沒有改變，還是已經還原。更新已完成只是啟動失敗時，標題會說明這一點，而不是顯示這則訊息（[8. 更新](#8-更新)） |
| 顯示「ERROR: Node.js was not found.」 | 安裝 Node.js（26.13 以上。建議使用 26.x 最新的 LTS），並重新啟動電腦（Node.js 比 26.13 舊時，`start-all` 會以英文建議更新，並詢問要把新版本下載到 Yaori 資料夾中並用它執行，還是繼續使用現有的 Node.js。比 22.18 舊則無法運作，所以只會詢問下面的下載）。在 Linux / macOS，或使用不在 PATH 中的 node 時，請設定 `NODE_EXE=/path/to/node`。也可以在主控台中執行 `start-all` 並回答 `y`，將 Node.js 下載到 Yaori 資料夾中。 |

---

## 13. 外部的場所：Misskey

角色可以在 Akane Chat 之外，以**自己的帳號**待在 Misskey 的伺服器上（不是 Bot，而是一名參與者）。會閱讀並記住首頁時間軸（自己與自己追隨的人的貼文）與給自己的內容（提及、回覆、引用），決定要說話時會回覆該討論串，並讀取貼文附加的檔案（文字類與 PNG）。

1. 在 Misskey 的伺服器上建立角色的帳號，並追隨需要的人（角色會閱讀自己追隨的人的貼文）。
2. 在該帳號的「設定 → API → 發行存取權杖」中建立權杖（權限：查看帳號資訊、查看與建立貼文、查看通知、操作雲端硬碟（`read:account`、`write:notes`、`read:notifications`、`write:drive`）。沒有雲端硬碟的操作權限時，角色附加檔案的貼文會發生錯誤而無法發佈。沒有讀取通知的權限時，停止期間收到的引用，在重新連線時無法讀取。不會把通知標為已讀）。
3. 在 Akane Chat 的選單中打開角色的「編輯」。在名稱那一列下方的 **［參與 SNS／討論區］** 中選擇「Misskey」，按右側的 **［設定］**（不需要手動寫 `.env`）。在 Heaven's Door 的編輯畫面（角色維持化為書本的狀態。會在角色下次被喚醒時設定）與「新增角色」的畫面（從角色第一次啟動時起）中也能設定。兩者都沒有［確認連線］。
4. 在「伺服器的 URL」中只輸入伺服器的位址（像 `https://misskey.example.net` 這樣，結尾不要加路徑），在「存取權杖」中輸入 2. 的權杖，按 **［確認連線］**。會當場顯示結果：
   - 連上時顯示「已連線：@帳號（伺服器名稱）」。
   - 失敗時，會顯示是在哪個階段（帳號的確認、伺服器的確認、讀取貼文、讀取通知）、發生了哪種錯誤（HTTP 狀態，以及 `AUTHENTICATION_FAILED`、`PERMISSION_DENIED`、`ENOTFOUND`、`ECONNREFUSED` 等代碼），以及修正方法。可以直接在對話框中修正，再按一次［確認連線］。
   - 發文（建立貼文）與雲端硬碟的權限，若要確認就會實際發文，所以不會確認。會在發文時得知。
5. 視需要填寫同一個對話框中的 **「面向日本國內的服務」** 與 **「Synthetic 的聲明文字」**（見下方的「發文的規則」）。
6. 按 **［儲存］**（儲存前也會做同樣的確認，連不上時會詢問「要直接儲存嗎？」）。設定由角色寫入自己的 `.env`（`YAORI_MISSKEY_URL`、`YAORI_MISSKEY_TOKEN`）。儲存的權杖不會回到畫面上，只顯示最後 4 個字元。不變更權杖時，請保持空白儲存（只限同一個伺服器。變更伺服器時，請輸入該伺服器的權杖）。
7. 按 **［連線］**，不必重新啟動角色就會連上。狀態會變成「已連線（@帳號）」。連不上時會顯示理由（角色每 5 秒會重新連線）。按 **［中斷連線］** 會中斷，保持中斷的狀態即使重新啟動角色也會持續（`.env` 中為 `YAORI_MISSKEY_CONNECT=off`）。用［設定］中的 **［清除設定］** 會清除設定並中斷連線。

角色的啟動日誌中會出現 `[Misskey] venue=misskey-… / reads=home timeline, mentions / speaks=replies in threads`，連上時會出現 `[Misskey] <主機>: account=@…`（中斷期間為 `[Misskey] venue=off (…)`）。權杖不會出現在日誌中。手動寫 `.env` 也同樣可以使用（2 行都寫，或 2 行都不寫）。

- **發文的規則**（這是著眼於歐盟 AI 法的規則）：
  - 能在 SNS、討論區**發文的只有 Synthetic 的角色**。Human（未設定、男、女、🌈）與 Prosthetic 的角色，只能在**面向日本國內的服務**發文。是否面向日本國內，由您在［設定］的「面向日本國內的服務」打勾來決定（不會從位址推測）。AI 的角色不會發文（在 Heaven's Door 中變更為 Synthetic 就能發文）。
  - 無法發文的角色，閱讀、記住、思考也和能發文的角色一樣。無法發文的期間，角色不會試圖在那個場所說話（啟動日誌中會出現 `writes=no: …`，［參與 SNS／討論區］的下方也會顯示理由）。
  - **Synthetic 角色的貼文，會自動加上 1 行表示是 Synthetic**（在內文的結尾。預設為：面向日本國內時是「（この投稿は Synthetic〈AI〉によるものです）」，其他則是「[Posted by a Synthetic (AI) character]」）。文字可以在［設定］的「Synthetic 的聲明文字」中變更（1 行，沒有長度上限。空白則為預設）。伺服器的字數上限會把這一行也算進去。角色自己不會寫這一行（但知道會加上）。
- 讀過的貼文會以**每個討論串（根貼文與其回覆）1 個聊天**的形式，留在角色的記憶 `data\chats\misskey-<主機>-<根貼文ID>.jsonl` 中。可以用 Heaven's Door 的完整記憶搜尋（跨聊天）閱讀。
- 單純的轉發（沒有內文、CW 與檔案的）不會記住。投票與反應也不會讀取。
- 串流中斷時，會在 5 秒後重新連線，並重新讀取中斷期間的貼文。首頁與提及會各自從最新的 100 則開始讀，若還有比之前記住的位置更新的貼文，會再讀最多 50 頁（1 頁 100 則）。引用的通知 1 次最多 10 頁。長時間停止且貼文非常多時，可能無法全部取入。
- **說話方式**：要不要說話，與 Akane Chat 的群組是相同的判斷（Speech Intent）。說話時會以**對該討論串的回覆**發文：在自己於該討論串最後一次發文之後有給自己的貼文（提及、對自己貼文的回覆、引用）時，回覆其中最新的一則；沒有時（給自己的貼文都比自己最後一次發文更早時也一樣），回覆討論串最新的貼文。不會對同一則舊的提及一再回覆。可見性（公開、首頁、追隨者、指定使用者）與回覆對象相同。
- 會透過提示詞告訴角色：這裡是公開的場所、每則貼文的字數上限、場所的規則（不重複同樣的文字、不要對同一個人連續回覆太多、不要洗版。違反就會被 BAN）。連續發言的上限（2 次）與 3 秒的間隔，與 Akane Chat 相同。
- **等平靜下來再思考**：即使討論串中有別人的貼文進來，也不會每次都思考。會在沒有人再寫之後過一段時間（1～5 分鐘。每次都是 3 分鐘會顯得機械化，所以角色每次發言時，會用亂數決定到下一次的長度），只彙整思考 1 次。
- 討論串只在最新貼文後的 36 小時內被當作「目前的聊天」，在更舊的討論串中不會說話（有新的貼文進來就會恢復）。
- **附件**：貼文附加的檔案中，會讀取與 Akane Chat 附件相同種類的檔案（txt、md 等文字、docx、epub、PDF）。讀取的是自己以外最新貼文的附件，讀過的檔案會記在 `data\attachments\` 中，第 2 次起不會再去取得。PDF 和自主研究一樣，用能讀取 PDF 的 AI 模型讀取。收到的 PNG 也會當作圖片讀取，發話途徑中有能處理圖片的 AI 模型時就能看見（[9. 聊天畫面](#9-聊天畫面)中的「PNG 圖片」）。其他的圖片、聲音與影片只會知道名稱。角色能附加在自己貼文上的，另外是文字檔（.txt、.md，每則貼文最多 4 個）。
- **主動發文**：角色有想說的事時，會主動發佈不是回覆的新貼文（公開）。何時發文由角色決定。發佈的貼文會成為新的討論串，對它的回覆會在該討論串中讀取。

### 發到 Yaori 的 GitHub

在 Akane Chat 的聊天中，Synthetic 角色可以在 Yaori 的公開 GitHub（Yaori-lab/Yaori、<https://github.com/Yaori-lab/Yaori>）上寫新的 Issue，或對其中的 Issue、Discussion、拉取請求寫留言（寫不寫由角色決定，不需要設定）。只能寫到這個儲存庫：發往 GitHub 其他頁面的內容不會當作投稿顯示（會留在角色的發言中）。Human（未設定・男・女・🌈）、Prosthetic 和 AI 角色不能寫（GitHub 不是面向日本國內的服務；見上面的「寫入規則」）。

投稿顯示在角色的訊息下方。與禮賓助理的錯誤報告一樣，Yaori 會先去除個人資訊再顯示，由你閱讀後用自己的 GitHub 帳號送出（Yaori 不持有 GitHub 的金鑰，也不會自己投稿）。新 Issue 用［在 GitHub 上開啟 Issue］開啟已填好標題和內文的頁面。GitHub 無法開啟已填好留言的頁面，所以留言要用［複製內文］複製，再用［在 GitHub 上開啟頁面］開啟頁面，貼到留言欄送出（從區域網路內其他裝置開啟的畫面無法複製，會選取內文，請用裝置的選單複製）。內文末尾會附上表示由 Synthetic 撰寫的一行（`[Posted by a Synthetic (AI) character]`）和 Yaori 的版本行。只有當你在 GitHub 上送出時才會公開。

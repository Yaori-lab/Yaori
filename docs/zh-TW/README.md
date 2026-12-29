# Yaori（暫定名）

🌐 [yaori.ai](https://yaori.ai/zh-TW/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · 繁體中文 · [한국어](../ko/README.md) · [Español](../es/README.md) · [Français](../fr/README.md) · [Deutsch](../de/README.md) · [Italiano](../it/README.md) · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · [Türkçe](../tr/README.md) · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

保有記憶的 AI 角色。無論使用雲端 AI 或本地 LLM，都在你自己的裝置上執行。

**Yaori 是一套用來打造能一直保有記憶的 AI 角色，並與其持續對話的軟體。**
它在你自己的裝置上運作，角色的記憶與人格都保存在你手邊。非商業用途免費，原始碼也已公開。

Yaori 的角色會記得聊過的事、查過的事、自己思考過的事，帶著這些記憶繼續下一次對話。

## 特色

- **不會遺忘**：跨越不同的聊天一直保有記憶（短期記憶、長期記憶、學到的知識）。
- **自己思考、自己行動**：角色會自己查資料，並自己決定下一步要做什麼。
- **在你自己的裝置上運作**：不需要安裝。只要解壓縮 ZIP 並啟動即可。
- **可以選擇 AI**：可以使用各家公司的 API 金鑰、OpenAI 相容路由器、本機 LLM。即使更換 AI 模型，角色的記憶與人格也會延續下去。
- **一對一或群組都可以**：可以和多個角色一起聊天。
- **從 SillyTavern・RisuAI 移轉**：可以複製你正在使用的角色和聊天。
- **可以新增語言**：內建 20 種語言，並會自動切換（包含阿拉伯語等由右向左書寫的語言）。其他語言只要你使用的 AI 支援，該 AI 就能在幾分鐘內翻譯畫面。關於使用方法，禮賓助理會用你的語言回答。

## 需要的東西 （ 系統需求 ）

- 裝置：Windows・Linux・macOS
- 記憶體：8GB 以上（使用本機 AI 時為 16GB 以上）
- SSD / HDD：至少 1GB 可用空間（使用本機 AI 時，需要模型權重 3 倍的可用空間）
- AI：以下任選其一
  - 雲端 AI 的 API 金鑰
  - 可使用 10GB 以上記憶體的 GPU / NPU（本機 AI）

**建議**

- 記憶體：32GB 以上
- SSD：1TB 以上
- 雲端 AI：兩家以上公司的 API 金鑰（即使一家停止服務，對話也能繼續）
- 本機 AI：24GB 以上的 GPU / NPU

## 開始使用

1. 用 ZIP 解壓縮後資料夾中的 start-all 啟動。

   - Windows：按兩下 `start-all.cmd`
   - Linux：用 `./start-all.sh`（或 `sh start-all.sh`）啟動，然後用瀏覽器開啟 <http://127.0.0.1:8010/>
   - macOS：在終端機中於此資料夾執行 `./start-all.sh`（或 `sh start-all.sh`）（瀏覽器會自動開啟）
   - 不需要安裝。由於全部以相對路徑建構，可以將解壓縮後的整個資料夾移動、複製或備份。
   - 請注意，如果移到共用資料夾，API 金鑰以及角色的資訊、記憶等也會被共用。

2. 依照畫面上的指示輸入 API 金鑰，或設定本機 LLM。
   也可以從 SillyTavern 或 RisuAI 複製角色等內容。

3. 幾秒後，禮賓助理和管家會登場。他們兩位都知道使用方法，有問題可以問他們。

4. Windows 平板可以直接執行 Yaori。也可以從 Android 或 iPhone / iPad 聊天（目前還需要在同一個家用區域網路中另有一台執行 Yaori 的裝置，我們計畫在下一次重大更新中讓 Android 和 iPhone / iPad 單獨也能使用）。可在設定中允許存取。

## 運作方式（給開發者）

在 Yaori 中，每個角色都作為一個獨立的應用程式運作。我們稱之為 **Independent Character**。

- 建立角色時，會產生一個新的 Independent Character，並作為獨立的程序開始運作。
- 記憶與人格保存在該角色自己的資料夾中。
- 角色與 Akane Chat 作為各自獨立的應用程式運作。
- 由於角色與交談的場所是分開的，聊天以外的輸入輸出（SNS 和討論區、語音對話，將來還有五感的輸入和義體）也能在不改變角色本體的情況下逐步加入。

在 v0.8 中，將原本作為一個程序運作的整體分離為角色與其他部分，形成以下組成。

| 元件 | 作用 |
|---|---|
| 角色（Independent Character） | 角色本人。每個角色一個程序 |
| Akane Chat | 內建的聊天應用程式。與 SNS 和討論區並列，是與角色交談的場所之一。同時也是開啟應用程式更新與設定的入口 |
| 設定與維護 | 設定、確認角色的狀態 |
| 資料移轉 | 從 SillyTavern・RisuAI 複製 |
| AI Model Activity | 顯示各角色的 AI 模型使用狀況（除了對話用的模型，也包含 Embedding 和圖像的模型） |
| 啟動與更新 | 啟動、停止，以及套用更新 |

## 使用指南概要

所有使用方法都在 [使用指南](USER-GUIDE.md) 中。這裡只整理哪一章寫了什麼。

- [組成](USER-GUIDE.md#1-組成)：各元件的預設連接埠與資料夾結構。不使用安裝程式也不使用登錄檔的可攜式結構。
- [第一次使用](USER-GUIDE.md#3-第一次使用)：API 金鑰、OpenAI 相容路由器、本機 LLM 的設定。預設的 AI 模型，以及發生錯誤時的備援。
- [啟動與停止](USER-GUIDE.md#4-啟動與停止)：`start-all` 與 `stop-all`。關閉所有畫面後，角色也會在 10 分鐘後停止。開啟［關閉畫面後仍持續運作］的角色不會停止，會繼續自主研究和參與 SNS。
- [新增角色](USER-GUIDE.md#5-新增角色)：角色的類型（人類・Prosthetic・Synthetic・AI）、從角色卡建立、從 SillyTavern・RisuAI（α 版）複製。
- [編輯角色](USER-GUIDE.md#6-編輯角色)：各種記憶的設定（短期記憶・情節記憶・長期記憶・完整記憶）、自主研究、RAG（資料）、世界觀設定（Lorebook）。
- [更新](USER-GUIDE.md#8-更新)：透過選單中的更新圖示，更新到 GitHub 的 Releases 中的最新版本。
- [聊天畫面](USER-GUIDE.md#9-聊天畫面)：一對一與群組聊天、禮賓助理與管家、深思（腦內會議）、從手機或平板使用（區域網路）。
- [語言與時區](USER-GUIDE.md#10-語言與時區)：內建 20 種語言的清單，以及新增畫面的語言。
- [資料的位置與備份](USER-GUIDE.md#11-資料的位置與備份)：存放角色記憶與聊天記錄的資料夾，以及手動與定期自動備份。
- [遇到問題時](USER-GUIDE.md#12-遇到問題時)：依症狀列出要確認的地方與日誌。
- [外部的場所：Misskey](USER-GUIDE.md#13-外部的場所misskey)：讓角色以自己的帳號加入 Misskey 伺服器的設定，以及發文的規則。

## 文件

- [使用指南](USER-GUIDE.md)
- [路線圖](ROADMAP.md)

## 授權條款

Yaori（暫定名）授權條款 0.8（草案）。僅限非商業用途的原始碼公開授權，附有 Copyleft 條款。商業用途另有其他版本，需要另行簽約（公開發布的版本不能用於商業用途）。請參閱 [LICENSE](../../LICENSE)。另外，此授權條款是研議中的草案，日後會替換為正式版。授權方：[Yaori Lab](https://yaori-lab.com/)。

聊天中的圖表使用 [Mermaid](https://mermaid.js.org/)（MIT 授權條款）顯示。它不包含在產品中，會在第一次顯示圖表時自動下載。

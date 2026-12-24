# Yaori（暫定名），AkaneChat（舊名）

[日本語](../ja/README.md) / [English](../en/README.md)

打造能持續記憶、不會遺忘的角色，並與他們交流。
每個角色都會自己思考、自己行動。

## 所需環境

- Windows 或 Linux
- SSD 可用空間：
  - Yaori 本體：約 30 MB。
  - Yaori 執行所用的 Node.js：電腦上沒有（或版本舊）時，`start-all` 會詢問是否下載到此資料夾中（`servers/local/node`）並以它執行（先顯示授權條款）。Windows 約 120 MB，Linux 約 240 MB（解壓縮期間約 160 MB／300 MB）。
  - 對話、記憶和圖片所占的空間，越用越多。
  - 本機 LLM 等本機模型：為求安全，約為權重大小的 3 倍（準備期間，下載的檔案和由它產生的檔案同時在磁碟上）。
- API 金鑰，或本機 LLM 環境（VRAM 10GB 以上）

## 開始使用

1. 用 ZIP 解壓縮後資料夾中的 start-all 啟動。
   - Windows：按兩下 `start-all.cmd`
   - Linux：`./start-all.sh`（或 `sh start-all.sh`）
   - Linux 請用瀏覽器開啟 <http://127.0.0.1:8010/>
   - 不需要安裝。可以把資料夾移到任何喜歡的位置

2. 依照指示輸入 API 金鑰，或設定本機 LLM。
   ※ 也可以從 SillyTavern 或 RisuAI 移轉過來。

3. 幾秒後，禮賓助理和管家會登場，教你如何使用。

4. 如果已建置家用區域網路，可在設定中允許手機和平板存取。

## 授權條款

Yaori（暫定名）授權條款 0.8（草案）。僅限非商業用途的原始碼公開授權，附有 Copyleft 條款。商業用途需要另行簽約。請參閱 [LICENSE](../../LICENSE)。另外，此授權條款是研議中的草案，日後會替換為正式版。

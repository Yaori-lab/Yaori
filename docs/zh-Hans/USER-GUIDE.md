# Yaori（暂定名），旧称 AkaneChat：使用指南

适用版本：Yaori（暂定名），旧称 AkaneChat，v0.9.89.1（Windows、Linux、macOS）。

🌐 [yaori.ai](https://yaori.ai/zh-Hans/)

Yaori（暂定名），旧称 AkaneChat，是一个聊天系统：每个角色作为各自独立的进程运行，
在自己保有自己的记忆和人格的同时，与 USER 以及其他角色对话。

---

## 1. 构成

| 组件 | 默认端口 | 作用 |
|---|---:|---|
| Akane Chat | 8010 | 聊天界面。点击齿轮打开“设置”（Heaven's Door 的设置页面） |
| AI Model Activity | 8011 | 显示各角色的 AI 模型使用情况（每行显示角色的名称，下方为其 ID）。用左上角（标题旁边）的开关，可以把行的排列在“Most recent”（按最近使用 AI 的先后。默认）和“Tokens today”（按今天的 token 数从多到少）之间切换（每个浏览器分别记住）。在“Most recent”时，每个仪表（2010年代 和 2020年代 为每个图表）上会出现停在最高值的标记（Tell Tale：70 年代为细的橙色指针，80 年代、90 年代和千禧年为最高值那一格上的标记，2010年代 为横穿每个图表的虚线和“peak”及其数值，2020年代 为每个图表右端的发光小标记，2030年代 为核周围的细环，弧为当前的输出速度（token/秒），刻度为今天最快的速度，在“Tokens today”中也显示）；点击仪表或图表（2030年代 为该角色）（或按 Enter 或空格键）即可回到当前值（在图表中，是正在描绘的输入的最高处：描绘的输入不会高于标记），日期变更时回到 0（重新打开界面时也从 0 开始）。即使前一天的调用仍画在最近 60 秒中，标记也不会因此回升，而是随新一天的调用再次上升。今天的 token 数即使重新启动 AI Model Activity，也仍是当天的累计。AI 的调用按角色和月份记录在 CSV（`servers\llm-activity\data\log\llm-calls\<角色ID>-<年-月>.csv`。日期时间、角色 ID、AI 模型、用途、输入和输出的 token 数。保存 12 个月）中；在右上角的“Monthly usage”中选择月份并点击“Download CSV”，即可得到该月所有角色的调用，格式为每次调用一行的 CSV。列为 `dateTime`（精确到秒的日期时间，日本时间）、`characterId`（角色 ID）、`axis`（界面上的列名，如 Conversation、Long-Term Memory）、`purpose`（用途）、`model`（AI 模型）、`inputTokens`、`outputTokens`、`totalTokens`（输入、输出和合计的 token 数）以及 `paygCostUsd`（假如该调用按量计费时的大致费用，美元；不是实际收费金额）。AI 服务没有报告 token 数的调用，token 数为空；价格未知的模型，`paygCostUsd` 为空（空不一定是 0）。日和月从日本时间 4:00 开始，与“Tokens today”相同。可以用电子表格软件进行汇总 |
| Heaven's Door | 8012 | 用于确认角色状态、编辑记忆等的维护界面。也用于创建新角色（添加角色。`/create/`） |
| 从其他系统复制 | 8013 | 把在 SillyTavern、RisuAI 中使用的数据复制到 Yaori（文件夹名为 `d4c`） |
| 角色 | 8021～8079 | 角色本人。每个角色一个进程。默认不显示控制台（在 Windows 上可以用 `launcher\config\settings.json` 的 `consoleWindows` 显示。在 Linux / macOS 上总是在后台运行） |

更新 AI Model Activity、Heaven's Door、D4C 端口仍为以前默认值（8020、8030、8044）的安装时，会改为上表中的号码。若要改成的号码已被其他角色、画面或其他程序使用（只在局域网地址上使用也算），该画面保持现在的端口（AI Model Activity 保持 8020 时，角色发送记录的目标也保持 8020）。这样保留的端口和你自己设定的号码，以后的更新也不会更改。

文件夹结构：

```text
Yaori\
├─ start-all.cmd / .sh      启动全部（Windows / Linux / macOS）
├─ stop-all.cmd / .sh       安全地停止全部
├─ LICENSE                  许可证（Yaori（暂定名）许可证 0.8·草案。英文和日文）
├─ servers\                 服务器
│  ├─ akane-chat\
│  ├─ llm-activity\
│  ├─ heavens-door\
│  ├─ d4c\                  从 SillyTavern、RisuAI 复制
│  └─ local\                准备本地服务器（llama.cpp、Ollama、BGE-M3 sparse、SearXNG、图像服务器）
├─ launcher\
├─ deploy\                  更新工具（使用新版本的 deploy.js。8. 更新）
├─ independent-character-source\   新角色的模板（IC-Source）
├─ independent-characters\  角色本人的文件夹（每个角色一个文件夹）
└─ docs\                    本文档
```

Yaori 是便携式的：解压到任意文件夹，用 `start-all` 即可运行。既不使用安装程序，也不使用注册表。

角色自己的记忆、角色卡和个别设置位于各角色的文件夹中。聊天记录以及 USER、群组等 Akane Chat 一侧的数据位于另外的文件夹中（[数据的位置与备份](#11-数据的位置与备份)）。
Akane Chat 不会改写角色的记忆或人格。

### 角色的机制（技术补充）

每个角色都作为各自独立的实体（实例）运行。
角色的程序和数据（记忆、对话、角色卡、设置、API 密钥）集中在 `independent-characters\<角色ID>\` 这个自己专用的文件夹中，角色作为自己的进程启动。角色独立于 Akane Chat。

- Akane Chat 的作用是提供对话的场所，并显示对话和角色的状态。
- Akane Chat、Heaven's Door 启动角色（或其他界面）时，不会把写在启动方自身 `.env` 中的变量传给被启动的进程。角色使用的 API 密钥只有角色自己 `.env` 中的那些。

为了表示这样独立于 Akane Chat（Independent），文件夹名和技术文档中把角色称为“Independent Character”。界面上显示为“角色”。

---

## 2. 需要的东西 （ 系统要求 ）

- 设备：Windows・Linux・macOS
- 内存：8GB 以上（使用本地 AI 时为 16GB 以上）
- SSD / HDD：至少 1GB 可用空间（使用本地 AI 时，需要模型权重 3 倍的可用空间）
- [Node.js](https://nodejs.org/)：26.13 或更高（推荐 26.x 的最新 LTS。更旧的 Node.js 存在已发现的漏洞。即使较旧，只要是 22.18 或更高，也可以在显示警告后运行）
  - 如果未安装（或早于 22.18），首次启动时 `start-all` 会询问是否从 nodejs.org 将 Yaori 指定版本的 Node.js 下载到 Yaori 文件夹（`servers/local/node`）中：显示许可证，仅在您同意时下载，校验文件的 SHA-256，此后就用该 Node.js 运行。Node.js 的许可证与 Yaori 的许可证在同一个问题中显示。更新指定了更新的版本时，也会同样询问。Node.js 比 26.13 旧（22.18 以上）时，会建议更新，并让你选择：把新版本下载到 Yaori 文件夹中并用它运行，或继续使用 PC 上的 Node.js。
- AI：以下任选其一
  - 云端 AI 的 API 密钥
  - 可使用 10GB 以上内存的 GPU / NPU（本地 AI） — [默认 AI 模型](#默认-ai-模型)

**推荐**

- 内存：32GB 以上
- SSD：1TB 以上
- 云端 AI：两家以上公司的 API 密钥（即使一家停止服务，对话也能继续）
- 本地 AI：24GB 以上的 GPU / NPU

---

## 3. 初次使用

1. 把发布的 ZIP 解压到任意位置（例：`C:\Yaori`）。
2. 双击 `start-all.cmd`（在 Linux / macOS 上为 `./start-all.sh`。如果执行权限丢失了，则用 `sh start-all.sh`）。
   最先会显示 Yaori 许可证的全文（Windows 为窗口，Linux / macOS 为终端）。同意则启动，不同意则不启动任何东西就结束。同意会以所同意的许可证全文和同意的时间（带时区）记录在该设备上该用户的文件夹中（Windows 为 `%LOCALAPPDATA%\Yaori`，macOS 为 `~/Library/Application Support/Yaori`，Linux 为 `~/.local/share/yaori`），并在 Yaori 文件夹中（`launcher/data`）也为每个用户留下该记录的标记（不写入名字等）。在许可证改变之前不会再次询问。从备份启动时，即使位置改变了也不会询问。把 Yaori 文件夹移到其他设备、由其他用户使用、从 ZIP 重新安装，或记录被改写或删除时，会再次询问。从画面更新后若没有记录（或许可证已更改），Windows 会在窗口中询问，您同意后即启动 Yaori。没有回答时以及在 Linux / macOS 上，Yaori 会启动，下一次 `start-all` 时询问。
   Akane Chat 和角色启动，浏览器中会打开 Akane Chat 的界面（`http://127.0.0.1:8010/`）。
   在 Linux 上浏览器没有自动打开时（没有屏幕的环境、没有 `xdg-open` 的环境），请在启动它的电脑的浏览器中打开 `http://127.0.0.1:8010/` 这个地址。更改了端口时，使用 `servers\akane-chat\config\settings.json` 中的值。
3. **首先，从 SillyTavern 或 RisuAI 复制，或设置 API 密钥（或本地 LLM）。**
   在既没有 API 密钥、也没有已填入 URL 的本地 LLM 期间，打开 Akane Chat 时，会在同一标签页中打开初始设置页面（Heaven's Door 的“设置”）。页面上只有“从 SillyTavern／RisuAI 复制”和“API 密钥／本地 LLM 设置”，右上角的［聊天］还不能点击。设置了密钥或本地 LLM 后，其他项目和［聊天］就可以使用了，点击［聊天］即可进入 Akane Chat。全部删除时，下次打开也会显示这个页面。
   初始设置页面的左下角始终有更新图标，右下角始终有电源图标。即使设置失败，也可以用更新图标打开“更新 Yaori”，用电源图标打开“退出”（会回到聊天画面，并打开与菜单中同一图标相同的窗口；不退出而关闭窗口时，会回到初始设置页面）。
   - 复制：用“从 SillyTavern／RisuAI 复制”中的［选择 API 密钥和角色进行复制］，可以把 SillyTavern 或 RisuAI 的 API 密钥和角色一起复制过来（[从 SillyTavern 复制（“从其他系统复制”）](#从-sillytavern-复制)）。
   - API 密钥：在“API 密钥／本地 LLM 设置”中选择 AI 服务，点击右侧的按钮（“未设置”），输入 API 密钥并保存（[设置 API 密钥](#设置-api-密钥)）。保存后，所有功能立即可以使用。
   - 只使用本地 LLM 时：在“API 密钥／本地 LLM 设置”的下拉菜单中选择“Local LLM”，点击右侧的按钮，会打开“添加本地 AI 模型”窗口。按顶部的［自动设置］，然后在要安装的内容及其许可证的列表中按［同意许可证并开始］：它会选择适合这台电脑的 llama.cpp 版本和模型（发言 AI、Embedding、图像的 Embedding、回答方式的判定器），然后下载、启动、检查并完成设置（不安装图像生成和网络搜索；已设置的内容不会更改；即使中途停止，下次也会从已下载的部分继续；在无法运行本地 AI 的电脑上，会引导你使用 API 密钥）。如需自己选择，请展开“自己选择”。在“发言 AI（本地 LLM）”“Embedding”“图像生成”中，先分别选择“此 PC”或“本地服务器／其他 PC”。要装到这台电脑上时，选择“此 PC”，选择要运行的内容，然后点击“安装设置”（完成后就直接设置好了。手头已有的文件用［浏览...］选择）。要使用在其他电脑上运行的服务器时，选择“本地服务器／其他 PC”，只输入那台电脑的 IP 地址，然后点击［确认连接］（端口和 URL 会自动确定，连接成功后就直接设置好了。同一模型同时存在于 llama-server（8096）和 Ollama（11434）时，只要当前 URL 的服务器有该模型，就不会更改 URL。没有 URL，或当前 URL 的服务器没有该模型时，会设为 llama-server 的 URL。要换到另一个服务器时，请改写［高级设置］中的“服务器的 URL”）。网页搜索在发言 AI 一栏中。发言 AI 可以使用后，所有功能即可使用（[默认 AI 模型](#默认-ai-模型)）。窗口中每一项都会显示“可用”“尚未设置”或“失败”。尚未设置的用 [添加] 只设置该项，可用的用 [更改] 更换模型或大小（其他项目不必重新选择）。失败的用 [查看原因] 在窗口中显示失败的原因（如内存或磁盘空间不足）和应做的事，用 [重试] 重新设置。已有设置时，最上方的按钮变为 [自动设置其余部分]，只设置尚未设置和失败的部分。已设置但最后一次设置失败的部分不会被更改，请按该项的 [重试]。
   保存 API 密钥后，已打开的 Akane Chat 界面也会立即可以使用。
   AI 模型的下拉菜单中只显示在“API 密钥／本地 LLM 设置”中已设置的模型（没有服务器 URL 的本地 LLM 会带着“（未设置 URL）”显示。URL 在该模型的［高级设置］中填入。不会出现在［比较 AI 模型］中）。排列顺序是按厂商分组，从新的、高端的开始（在［高级设置］中创建的自定义 AI 模型紧跟在原来的 AI 模型之后）。

   无法启动 Heaven's Door 时，会改为自动打开菜单（☰），并显示“请先输入 API 密钥，或设置本地 LLM（…”。在此期间可以使用的只有 API 密钥／本地 LLM 设置、“从 SillyTavern／RisuAI 复制”、“设置”（齿轮）和电源按钮。设置方法与上面相同。
4. 日常操作从菜单（☰）进行。菜单中从上往下依次有（初始设置完成之前的）“API 密钥／本地 LLM 设置”、“用户／人设”（USER 的选择以及“编辑”“＋添加”）、“角色（AI）”（角色的选择以及“编辑”“＋添加”）、“群聊”、“工具”（［比较 AI 模型］等）、“从 SillyTavern／RisuAI 复制”，最下方有齿轮（“设置”）和电源按钮。复制一栏在复制成功过一次，或已登记的角色（包括礼宾员等）达到 5 个以上后，会移到“设置”中。点击菜单外侧或按 Esc 键可以关闭菜单。在菜单的 USER 或角色下拉菜单中进行选择时，菜单不会关闭。
   点击齿轮后，“设置”页面（Heaven's Door）会叠加在聊天界面上打开（在另一个标签页中打开的只有 AI Model Activity）。其中有 API 密钥、默认 AI 模型、界面设置（［界面语言］和“浅色模式｜深色模式｜跟随系统”）、用户／人设、角色、群聊、备份、最近的错误等。点击右上角的［聊天］即可关闭它，回到聊天。
   时区在聊天界面的🌐中（[10. 语言与时区](#10-语言与时区)）。添加角色（在后台创建时）、AI Model Activity、从其他系统复制会在需要时启动。账号被封禁的角色，用“设置”的“角色”中［Heaven's Door］打开的角色列表里的“唤醒”恢复（[7. 角色的账号封禁](#7-角色的账号封禁)）。
5. 用菜单（☰）中“角色（AI）”的［＋添加］（或“设置”→“角色”的［＋添加］）打开“添加角色”，创建第一个角色（[5. 添加角色](#5-添加角色)）。已保存的 API 密钥会自动放入新角色中。
6. 对话列表中会出现角色的聊天。打开它，和角色说话吧。

最先填入的 API 密钥的服务商（或最先填入的本地 LLM）会成为默认 AI 模型（[默认 AI 模型](#默认-ai-模型)）。这时，介绍使用方法的角色“礼宾员”，以及同样介绍使用方法的角色“管家”，也会以界面的语言添加进来（[礼宾员](#礼宾员)、[管家](#管家)）。

### 设置 API 密钥

在保存任意一个 API 密钥、或给本地 LLM 填入 URL 之前，“API 密钥／本地 LLM 设置”位于菜单（☰）的最上方（以及初始设置页面）；之后（从下次打开菜单或“设置”时起）会移到“设置”（菜单（☰）下方的齿轮图标）最上方的“API 密钥”栏。选择 AI 服务后，右侧的按钮会显示状态
（“已设置”“仅部分已设置”“未设置”）。点击按钮，输入 API 密钥并“保存”后，
API 密钥会**为今后创建的角色保存下来**，并且会保存到**所有已登记的角色（无论运行中还是已停止）**的 `.env` 中。
运行中的角色会写入自己的 `.env` 并立即使用；对于已停止的角色，Akane Chat 只改写其 `.env` 中 API 密钥的那一行（从下次启动时开始使用）。

- 可选的 AI 服务有 Anthropic Claude、DeepSeek、Google Gemini、Meta Model API、Mistral AI、Moonshot AI Kimi、OpenAI ChatGPT、Sakana.AI（按量付费和包月两种）和 SpaceXAI（另外还有兼容 OpenAI 的路由器，以及用于网页搜索的 Brave Search）。对话会发送到所用 AI 模型的服务的服务器。由哪个国家或地区的服务器处理，由各 AI 服务决定，本产品不做选择（Mistral AI 是法国公司，DeepSeek 和 Moonshot AI 是中国公司）。
- 保存之前，会连接该 AI 服务来确认密钥。首先，用不收费的查询（模型列表等）确认。只有在这样无法判断时（没有列表的服务等），才会用该密钥生成一条小消息（几个 token）来确认（这时可能会产生极少的费用）。无法确认的密钥不会保存。是否生成成功，取决于服务的响应中是否有生成结果（即使 HTTP 状态码表示成功，如果是管理界面的页面、表示错误的响应这类没有生成结果的响应，也不会保存密钥。窗口中会显示“响应中没有生成的消息”。Akane Chat 给出的原因以界面的语言显示。服务返回的文字按原样显示）。OpenAI 兼容路由器的 API 密钥，用在窗口中选择并保存的路由器模型来确认（即使没有对话模型也能确认）：有对话模型时生成一条小消息；没有时让 Embedding 模型对一段短文本生成嵌入；连 Embedding 模型也没有、只有图像模型时，让它生成一张图来确认（会产生这一张图的费用）。在路由器窗口点击［保存］时，如果按名称填入的模型用当时填入的 API 密钥作出了响应，这就算作对密钥的确认，后续保存密钥时不会再让它生成一次（把按名称填入的图像模型和密钥一起保存时，只生成一张图）。一个模型都没有选择时无法确认，因此不保存 API 密钥。服务不接受的密钥，以及连不上服务、无法确认时，哪里都不保存，并在窗口中显示原因（服务名称、HTTP 状态码、服务的响应）。输入的密钥会留在窗口中，可以修改后重新保存。删除密钥时不进行确认。
- 即使还没有角色也可以保存。API 密钥会保存在 `independent-character-source\.env` 中，并会放入用“添加角色”创建的角色的 `.env`。
- 没有角色时，按钮显示这份保存内容的状态。有角色时，显示所有角色（已停止的角色依据其 `.env`）的状态。
- “仅部分已设置”时，按钮下方会显示没有 API 密钥的角色的名称。
- API 密钥不会再次显示在界面上。
- 保存、删除的结果中，会按角色显示是否已成功反映。因没有 `.env` 等原因而无法反映的角色，会显示名称和原因。
- 新角色只使用已保存的 API 密钥。在菜单中删除的 API 密钥，即使还留在已停止的角色中，也不会被沿用。
- 各角色使用自己 `.env` 中的 API 密钥。无论由谁启动角色（启动器、Akane Chat、Heaven's Door 的“唤醒”等），角色自己的 `.env` 都优先于从启动方继承的值。因此，在 Heaven's Door 中“化为书本”→“唤醒”的角色，API 密钥也保持不变。
- 用“删除 API 密钥”，会从为今后创建的角色保存的内容，以及所有角色（无论运行中还是已停止）中删除该 API 密钥。
- **每个角色的 API 密钥**：在角色的 `.env` 中，用以角色 ID 开头的名称写入 API 密钥，就可以只让该角色使用另一个 API 密钥。角色按以下顺序查找 AI 模型的 API 密钥，使用最先找到已设置的那一个。
  1. 角色ID_默认的 API 密钥名
  2. 默认的 API 密钥名（按 API 密钥的种类决定的名称。例：`OPENAI_API_KEY`）

  角色 ID 改为大写，`-` 改为 `_`（例：角色 ID 为 `chara1` 时是 `CHARA1_OPENAI_API_KEY`）。Sakana 按量付费（Namazu）的模型不会使用包月订阅（Fugu）的 API 密钥。这个顺序也会显示在角色编辑界面的 AI 模型下方。
- 空值和 `PASTE_KEY_HERE` 不被视为 API 密钥。

### OpenAI 兼容路由器

在“API 密钥／本地 LLM 设置”的下拉菜单中选择“OpenAI 兼容路由器”，用右侧的按钮打开窗口（OpenRouter、OrcaRouter、Vercel AI Gateway、LiteLLM、Together AI 等）。

- 多个路由器：URL 一栏是下拉菜单，其中列出已保存的路由器。点击右侧的［+添加］，会打开填写 URL 的小窗口（弹出窗口）。填入 URL 并点击［OK］后，下拉菜单中会显示“（URL）（未保存）”。填入 API 密钥，用［更新列表］选择模型并［保存］，路由器就增加一个（一个模型都不选就无法保存。与其他路由器相同的 URL 也无法保存。URL 以标准形式保存，只是协议和主机名的大小写、默认端口（https 的 443 等）的写法不同的 URL 也视为相同的 URL。路径区分大小写）。［编辑］会打开重新填写所选路由器 URL 的弹出窗口（［OK］之后，用［保存］保存）。在弹出窗口中点击［取消］则什么都不会改变。［删除］会在确认后删除所选路由器：该路由器的模型、API 密钥（也包括所有角色中的）和图标图像都会被删除。该路由器的模型正在被使用期间（默认 AI 模型、角色的 AI 模型、Aux·备用、图像生成专用角色等）无法删除。API 密钥、模型列表及其勾选、［图标图像］都属于在下拉菜单中选择的路由器。API 密钥按路由器分开，不会把某个路由器的密钥发送给其他路由器。从第 2 个起，路由器的模型会显示为“（名字） (router 2)”这样，因此即使在 2 个路由器中选择了同一个模型也能区分。模型的图片是该路由器的图标图像。

- 填入路由器的 URL（例：`https://openrouter.ai/api/v1`。在［+添加］或［编辑］的弹出窗口中填入）和 API 密钥，点击［更新列表］后，会收到路由器的模型列表。API 密钥一栏为空时，用已保存的 API 密钥获取列表（只有当目标地址与已保存 URL 的路由器相同（协议、主机、端口相同）时，才会发送已保存的 API 密钥。把 URL 换成其他目标地址时，只发送填在 API 密钥一栏中的密钥。保持为空则不带密钥查询，因此失败时，原因的末尾会显示“未发送已保存的 API 密钥（那是其他地址的 API 密钥）。请输入此路由器的 API 密钥。”。［保存］以及对按名称填入的模型的确认也是一样）。把路由器换成其他目标地址并保存成功时，无论是否填入了 API 密钥，都会在保存的同时删除之前路由器的 API 密钥（这是为了不把之前路由器的密钥发送到新的目标地址。结果中会显示“由于路由器的地址已变更，已删除之前路由器的 API 密钥。”）。新路由器的 API 密钥随后经过确认再保存。如果不被接受，路由器就处于没有 API 密钥的状态，请填入正确的密钥后再次［保存］。之前路由器的模型正在被使用而无法去掉时（默认 AI 模型、Aux·备用、角色的 AI 模型），无法进行换成其他目标地址的保存（“以下模型正在使用，因此无法更改路由器的地址：…”）。请保持勾选该模型进行保存，或者先把使用它的一方换成其他模型。之前的路由器没有 API 密钥时也一样）。还要使用其他路由器（其他公司）时，用［+添加］添加路由器（上面的“多个路由器”）。要更换当前路由器的 URL 时，用［编辑］重新填入 URL，填入该路由器的 API 密钥后再点击［更新列表］（获取列表时，会用该 API 密钥进行认证）。
- 不返回模型列表的路由器：用［更新列表］获取不到列表时，窗口中会出现模型名称的输入栏。请输入要使用的模型的名称（在该路由器中的模型名称）。用［＋添加模型栏］可以增加输入栏。点击［保存］后，会用该 URL 和模型名称生成一条小消息（几个 token。可能会产生极少的费用）来确认，只保存成功生成的模型（只保存响应中有生成结果的模型。即使状态码表示成功，返回页面或错误的 URL 也不会被保存）。未能生成的模型不会被保存，窗口中会显示其名称和原因（名称会留在输入栏中，可以修改后重新保存）。已保存的模型，下次打开窗口时会以已勾选的状态出现在列表中。只更换 API 密钥、或只取消勾选模型时，不填模型名称直接［保存］即可（不能进行一个路由器模型都不留下的保存：会显示“路由器将一个模型都没有。…要删除路由器时，请点击［删除］。什么都没有保存。”。要删除路由器时，请点击［删除］）。要添加模型时，点击［更新列表］就会出现输入栏。要切换到不返回列表的路由器时，取消勾选之前路由器的所有模型，按名称填入新路由器的模型，然后［保存］（如果保留着对之前模型的勾选，而按名称填入的只有图像模型，则为了确认 URL 需要列表，因此无法保存。只要按名称填入的对话模型或 Embedding 模型作出了响应，即使保留着勾选也能保存。按名称填入的模型一个都没有响应，并且之前的模型一个都不剩时，什么都不会保存。会显示原因，请修改名称后再次［保存］）。
- 路由器的 Embedding 模型：列表中也会出现路由器的 Embedding 模型，并标注为“Embedding”。勾选并［保存］后，它会以“（名字） (router)”出现在各 AI 模型高级设置的“Embedding 模型”列表中，请在那里勾选使用（在登记了路由器的 API 密钥时可以使用）。在不返回列表的路由器中，在名称栏左侧选择种类（对话·Embedding·图像）并输入名称。Embedding 模型会通过让它为一段短文本生成 Embedding 来确认，只保存成功的模型。
- 路由器的图像模型：列表中也会出现路由器的图像模型，并标注为“图像”。勾选并［保存］后，它会以“（名字） (router)”出现在选择图像模型的地方（AI 模型高级设置中的图像模型、图像生成专用角色）（在登记了路由器的 API 密钥时）。在不返回列表的路由器中，在名称栏左侧的种类中选择“图像”并输入名称。图像模型会通过让它生成一张图来确认（会产生这一张图的费用），只保存响应中有图的模型。路由器的图像模型以与 OpenAI 图像 API 相同的形式（`/images/generations`）调用。不以该形式返回图片的模型，按名称填入时会附上原因被拒绝。从列表中选择的模型，可以在 AI 模型高级设置的［试画］中确认。使用路由器 AI 模型的角色，如果该 AI 模型没有选择图像模型，就用路由器的图像模型（第一个）来画。
- 勾选要使用的模型并［保存］后，会先保存模型（列表会用当时填入的 API 密钥重新获取），完成之后再保存 API 密钥。
  - 显示“无法保存模型。API 密钥、AI 模型和下拉菜单保持原样。原因：…”时，什么都没有改变。
  - 显示“模型已保存，但无法保存 API 密钥。API 密钥保持原样。原因：…”时，模型已保存，API 密钥还是之前的。解决原因之后，再次［保存］。
  - 显示“模型已保存，但无法保存 API 密钥。由于路由器的地址已变更，已删除之前路由器的 API 密钥。原因：…”时（把路由器换成其他目标地址的保存），模型已保存，路由器处于没有 API 密钥的状态。填入新路由器的 API 密钥，再次［保存］。
  - 打开窗口时无法读取当前的设置时，会显示“无法读取当前的设置，因此无法从此窗口保存。请重新打开窗口。原因：…”，［保存］无法点击（可以查看列表）。
- 不出现在列表中的模型：根据路由器列表中的种类或输出的形式，能判断出既不是对话、Embedding，也不是图像模型（语音、视频等）的模型不会出现。
- 保存的结果中，会显示没有添加的模型（与其他 AI 模型同名的模型），以及未能传递到的角色。与本次保存中去掉的模型同名的模型，会作为替换被添加。
- 对于上次保存时未能传递模型的角色，用相同内容再次［保存］即可重新传递。
- 路由器的列表中不接收图像的模型，［保存］后会改为不发送图像的设置。

### 设置页面

用菜单（☰）的齿轮打开的“设置”页面，没有简易与详细的切换（总是显示所有项目）。它叠加在聊天界面上打开，点击右上角的［聊天］关闭。“设置”标题的左侧有与聊天相同的菜单（☰）按钮，在最下方与［聊天］同一行的左端，有与菜单相同的更新和电源图标。更新图标打开“更新 Yaori”，电源图标打开“退出”（与菜单中的相同图标一样）。

- “角色”的［＋添加］会打开“添加角色”，［编辑］会打开该角色的编辑（[6. 编辑角色](#6-编辑角色)），都叠加在聊天界面上。
- “角色”的［Heaven's Door］会打开 Heaven's Door 的角色列表。唤醒账号被封禁的角色、查看和编辑记忆、克隆、更改性别·种类和出生日期，都在这里进行。
- 角色即使已停止也可以编辑，这时保存的设置会从角色下次启动时开始使用。角色正在运行时，会当场反映。

### 默认 AI 模型

“设置”中“API 密钥”的下一项是“默认 AI 模型”。它指定新角色、以及 AI 模型无法使用的角色所用的 AI 模型。可以选择的，是已填入 API 密钥且未停用的服务商的 AI 模型，以及本地 LLM（本地 LLM 在填入 URL 之前就可以选择，显示为“（未设置 URL）”。与角色 AI 模型的选择规则相同。“自动”是拥有 API 密钥的第一个服务商的默认模型）。

- **新角色的初始值**：“添加角色”中的 AI 模型从这个模型开始（如果当时这个模型无法使用，则是第一个服务商的默认模型）。
- **无法使用时的替代**：角色自己的 AI 模型无法使用时（该服务商没有 API 密钥、因过期而删除了、停用了服务商等），角色会改用这个模型。角色卡中的 AI 模型不会改变。选择的模型保存在 IC-Source（新角色的模板）的 `config\settings.json` 的 `defaultModel` 中，并会传给角色（角色的设置由角色自己保存）：运行中的角色当场保存到自己的 `config\settings.json` 并开始使用。已停止的角色在下次启动时自己导入（在此之前会放置 `character-pending-default-model.json`）。
- **“应用到所有角色”**：用选择栏右侧的按钮，把所有角色的 AI 模型设为这个模型（会显示确认）。运行中的角色立即更改自己的设置，已停止的角色在下次启动时自己更改（在此之前会放置 `character-pending-model.json`）。结果按角色显示（“已更改”“将在下次启动时更改”“无法更改”）。
- **[高级设置]**：用“应用到所有角色”左侧的按钮，可以在界面上更改默认 AI 模型的细节设置（思考处理、思考强度、temperature、回答的详细程度、输出上限、等待响应的上限、输入上限、备用的顺序、Aux 模型）和 Embedding 模型。排列与角色“编辑”中的［高级设置］相同。不必手动改写 `models.json`。
  - 能选择的只有该 AI 模型可以使用、并且实际会被发送的值。只有通过与角色启动时相同的检查才会保存，因此不会因为保存的值而导致角色无法启动（如果没有通过，会显示原因，什么都不会改变）。
  - 勾选“显示说明”后，会显示各项目的说明。
  - 保存位置是新角色的模板。要让现有的角色也使用，请点击“应用到所有角色”（这些设置会和 AI 模型一起分发，从各角色下次启动时开始使用）。
  - 用 Aux 模型右侧的[高级设置]，也可以更改该 Aux 模型的设置（会通过“应用到所有角色”一起分发）。Aux 模型还可以选择不能作为角色 AI 模型选择的（隐藏的）模型。备用的顺序用各行左侧的 ↑ ↓ 更改。
  - 最下方的 Embedding 模型与角色“编辑”中的栏相同，决定新角色模板的 Embedding 模型（选择方法与下面“备用，以及 AI 服务的拒绝”中对 Embedding 模型的说明相同）。它会当场保存，并通过“应用到所有角色”也分发给现有的角色（从各角色下次启动时起）。［确认连接］通过正在运行的角色来测试，因此一个角色都没有运行时无法确认。
  - **AI 模型是一组**：AI 模型是发言·Aux·Embedding·图像的一套组合。图像模型也是［高级设置］中的项目，不选择时使用同一服务商的图像模型（没有按角色选择图像模型的栏）。
  - **名字和自定义 AI 模型**：最上方的“名字”是显示在下拉菜单中的 AI 模型的名字。不改名字直接［保存］，会更改该 AI 模型的设置；改了名字再［保存］，原来的 AI 模型保持不变，会新建一个以该名字命名的**自定义 AI 模型**。自定义 AI 模型会分发给新角色和现有的角色（已停止的角色从下次启动时起），可以在 AI 模型的下拉菜单中选择。未能分发到的角色（缺少该 AI 模型所需的东西等）会显示名字和原因。自定义 AI 模型的［高级设置］中有［删除］，在没有任何角色使用时可以删除（作为默认 AI 模型、或作为其他 AI 模型的 Aux·备用的不能删除）。只被角色的人设使用的 AI 模型，即使正在使用也可以删除。该角色会保留它并继续运行，但从该角色的卡重新创建时，该人设的 AI 模型指定会被去掉。在角色的“编辑”、Heaven's Door、添加角色的［高级设置］中也一样。
  - **图像模型的备用**：用图像模型画不出来时，会依次尝试下一个图像模型（与发言模型的备用相同）。默认的顺序是：图像模型 → 本地图像服务器 → OpenAI 的最新模型 → Google（Gemini）的最新模型 → xAI 的最新模型 → Meta 的最新模型。在［高级设置］的“图像模型的备用”中，可以像发言模型一样用 ↑ ↓、［删除］、［添加］更改顺序，用［恢复为默认顺序］复原。没有 API 密钥的图像模型会显示“（没有 API 密钥，目前跳过）”，在填入密钥之前会被跳过。例如，即使只有 Claude 的密钥，只要登记了本地图像服务器，也能画图。
  - **由角色选择绘图模型**：图像模型和备用中有 2 个以上绘图模型时，角色会对每张图自己选择用哪个模型来画。选择时看的是各模型的备注。备注写在图像模型［高级设置］（用图像模型下拉菜单右侧的按钮打开的小窗口。备用的绘图模型，是列表中各行的［高级设置］）的“备注”栏中，写法如“画动漫风格的图时使用”“拍照时使用”（1 行，最多 200 个字符。同一个绘图模型，无论在哪个 AI 模型中，备注都相同。通过［应用到所有角色］送达所有角色）。没有备注的模型，看模型的名字来选择。用选择的模型画不出来时，按备用的顺序尝试其余的模型。绘图模型只有 1 个时，不进行选择。
  - **交给图像模型的提示词**：点击角色画的图，放大的图下方（竖屏）或旁边（横屏）会显示实际交给图像模型的提示词。可以选中复制，也有［复制］。在手机等小屏幕上提示词挡住图时，按［复制］旁边的［关闭］只关闭提示词，就能把图看大（重新打开图时会再显示）。图用右上角的［✖］关闭。“其他指定”中会显示模型、大小等，以及本地图像服务器使用的 steps、negative、seed（图像模型改写了提示词时也会显示改写后的提示词）。保存的 PNG 中也带有提示词。与角色的聊天中发出的图，点击后也会显示交给图像模型的提示词。Gemini 4 Carbon（Google 最强的模型；思考较多，每次回复的费用容易偏高）在 AI 模型之中。
  - **画一张图附加到聊天（🎨）**：要不经过角色让图像模型画图，请在与角色聊天的输入栏中点击 📎 旁边的 🎨（“画图并附加”）。在窗口中选择图像模型，写好提示词后点击［绘制］（Ctrl+Enter），图像模型画好的图会显示在窗口中（可以只更改这一张的大小，本地图像服务器还可以更改 steps、CFG scale、seed 和 negative prompt；留空则按图像模型的设置；“显示说明”会说明每一栏）。不满意就再点击［绘制］。满意的话，用［附加］把它作为输入栏的附件。之后用［发言］发送，它就会发到聊天中（和其他附件一样，角色也会收到）。这个窗口不接受参考图像（要用参考图像画图，请使用下面的“图像生成专用角色”）。图像生成专用角色的聊天中不显示 🎨。用 🎨 画图的调用，会在 AI Model Activity 中显示为“Akane Chat”的图像生成。
  - 本地图像服务器通过更新成为新版本的方式，以及需要自己重新启动的情况，汇总在 [8. 更新](#8-更新) 中。
  - **展开与收起**：“名字”下方分为 ▶参数、▶备用、▶Aux 模型、▶Embedding 模型、▶图像模型，点击标题即可展开或收起（最初为收起状态）。
  - AI 模型栏下方的备用顺序和 API 密钥的查找方式，只有在勾选［显示说明］时才显示。
  - Embedding 模型的行也只有在勾选［显示说明］时才显示（Heaven's Door 的编辑、添加角色，以及 Akane Chat 的添加角色）。
- **设置页面**：默认 AI 模型的下拉菜单中显示可以选择的模型。“角色”的［Heaven's Door］会在设置页面上打开 Heaven's Door 的角色列表。从其他系统复制 API 密钥和角色的按钮，是“从 SillyTavern／RisuAI 复制”中的［选择 API 密钥和角色进行复制］（一开始在菜单（☰）中，复制成功一次或角色达到 5 个以上后，会移到“设置”中）。
- **图像模型的大小与参考图像的强度**：在 AI 模型［高级设置］的“图像模型”中选择图像模型，再点击右侧的［高级设置］，云端的图像模型可以更改大小（GPT Image 为 1024×1024、1536×1024、1024×1536 之一），本地图像服务器可以更改大小和“参考图像的强度”。大小在任何界面都是宽和高两个栏。只填一边时，空着的一边取栏中淡色显示的值。强度在给图像生成专用角色参考图像时，或角色用参考图像让图像模型画图时，对像 Z-Image Turbo 这样把第 1 张作为底稿重画的模型有效（越小越接近参考图像；留空为 0.7）。FLUX.2、FLUX.3 klein 和云端图像模型没有强度的指定。设置页面默认 AI 模型［高级设置］对话框中的［保存］，会对 🎨“画图并附加”、图像生成专用角色（没有自己强度的）以及今后创建的角色生效。对现有的角色，请用［应用到所有角色］分发。
- **动漫风格的图像模型**：在［API 密钥／本地 LLM 设置］的“添加本地 AI 模型”窗口的图像生成（此 PC）中，模型可以选择 WAI-illustrious-SDXL、JANKU Trained + NoobAI + RouWei、Nova Anime XL（Illustrious）、Anima Turbo 2B、Anima Aesthetic 2B、Anima-Expanded 3.8B、JANIMA v1.0、IllustMixLuminous v1。只要阅读许可证并同意，然后点击［安装设置］即可。
  - 前 3 个和 Anima-Expanded 3.8B 会从 CivitAI 下载当时最新的版本（下载了哪个版本会显示在安装设置的界面中）。CivitAI 的模型中，有些没有 CivitAI 的 API 密钥就无法下载。请在 CivitAI 的设置 → API Keys 中创建密钥，填入窗口的“CivitAI 的 API 密钥”并［保存］（只放在此 PC 中，不会显示在界面上）。如果仍然无法下载，请在浏览器中从 CivitAI 下载文件，在“在浏览器中下载的模型文件”中选择。
  - 这些模型用 Danbooru 风格的标签来让它画，更容易得到符合意图的结果，因此角色会用标签来写对图的描述（Anima 是标签和句子混合）。要选为角色的图像模型，在窗口中［确认连接］之后，在 AI 模型［高级设置］的“图像模型”中选择。
  - JANKU、Anima 是非商用的许可证（用 Anima 画的图可以用于商业用途）。
- **适合语言的本地 LLM 候选**：在［API 密钥／本地 LLM 设置］的“添加本地 AI 模型”窗口（设置页面的［+添加］也一样）中，选择发言 AI 的“此 PC”后，会显示“要安装的模型”。候选有出现在列表中的、可作为此 PC 的候选选择的、能通过安装设置安装的之分。**出现在列表中的**，一开始只有推荐的候选。推荐的是多语言的候选，以及界面语言和聊天语言的候选中，能从这里安装、并能在此 PC 的 GPU（没有 GPU 时为 CPU）内存中运行的候选（中国企业原样公开的模型不会被推荐，并排在其他候选的最后）。打开右侧的“全部”后，其他候选也会全部出现在列表中（内存不足的，以及无法从这里安装的，也都各自附上原因）。**可作为此 PC 的候选选择的**，只有能从这里安装的候选（内存不足的候选也会在显示所需内存量的同时可以选择）。无法从这里安装的候选，即使出现在列表中也是无效的，不能选择。**能通过安装设置安装的**，是选择的候选。要安装的候选在栏的下拉菜单中选择，要再安装更多时用［＋］增加栏（没有数量上限。当每个栏都已选择、并且还剩下尚未选择且可以安装的候选时，可以使用［＋］）。选择的候选会通过［安装设置］安装，各自成为一个 AI 模型（“名字 (local)”）。其中随附的模型（Qwen3.5 35B-A3B、27B、9B，Gemma 4 12B）在 llama.cpp 的 llama-server 上运行，其他候选在 Ollama 上运行。本指南中提到的 Qwen3.5 和 Gemma 4 只是例子，能安装的候选和无法安装的候选的所有名字都在“[附带的 AI 模型与本地 LLM 候选](#附带的-ai-模型与本地-llm-候选)”中。［详情］中有许可证（也有非商用的）。
- **［界面语言］的 Auto**：［界面语言］最上方的“Auto”会以浏览器的显示语言显示（如果是 Yaori 的 20 种语言中没有的语言，则为英语）。新安装时为 Auto。更新不会改变［界面语言］的设置，想改为 Auto 时，在［界面语言］中选择。
- **页面的语言**：Heaven's Door 的“设置”页面，也会作为界面语言的页面打开。界面语言为“Auto”时，Heaven's Door 和 D4C 的界面也会采用打开它的浏览器的语言。
- **设置页面的滚动**：设置页面可以纵向滚动。在高度较低的窗口中，菜单（☰）也会滚动。
- **依次使用图像服务器的 GPU**：图像服务器有 2 个以上 GPU 时，每次画一张的图，会交给空闲的 GPU 中已加载该图模型的 GPU（以及还什么都没加载的 GPU）里最久以前用过的那个（这样的 GPU 有 2 个时交替）。不会为了轮流而给已加载其他模型的 GPU 换模型再交给它。因此，各 GPU 的使用程度和发热，可能会因画图的模型和 GPU 的状态而不均。只有在第 2 个 GPU 上第一次画图时，需要加载模型的时间（更新后图像服务器的重新启动见 [8. 更新](#8-更新)）。只使用图像服务器设置中的 GPU。只用到一个时，请在浏览器中打开 http://127.0.0.1:8070/health ，查看 `devices` 中有几个 GPU。如果只有一个，请在［高级设置］“安装到此 PC”的图像服务器中勾选“使用所有 GPU”，然后再执行一次安装设置（已安装的模型会保留）。
- **在有负载均衡器的电脑上，图像模型也通过负载均衡器使用**：在有 2 个以上 GPU、并用负载均衡器运行发言模型的电脑上，图片的请求也由负载均衡器接收。图片会分给没有在响应发言请求的 GPU，发言的请求会分给没有在画图的 GPU（不会为了把图片移到载有其他模型的 GPU 而替换模型）。该电脑的图像模型的 URL 为 `http://<该 PC>:11434/yaori-images/v1`（没有负载均衡器的电脑是 `http://<该 PC>:8070/v1`）。在没有向局域网开放图像服务器的电脑上，其他电脑即使通过负载均衡器也无法使用（请在那台电脑上勾选“供局域网内的其他 PC 使用。”，然后重新安装图像模型）。其他电脑上也有图像服务器时，把它们列在负载均衡器的设置文件 `servers\local\llm-balancer\config.json` 的 `images` 中，请求就会分给空闲的图像服务器。
- **图像生成专用角色**：在 Heaven's Door 设置页面的“图像生成专用角色”中点击［＋添加］，填写名字、选择图像模型并保存后，该角色就会出现在 Akane Chat 的对话列表中。发送的文字会原样成为给图像模型的提示词，附加的 PNG 会成为参考图像。绘制期间显示“正在绘制…”，画好后图会送达。即使关闭页面也会继续绘制，图会留在聊天中。因 Akane Chat 中途停止而中断的图，请重新发送。
  - 在［＋添加］打开的窗口（“添加图像生成专用角色”）中，填写名字、图像模型、图像的宽和高（px。空着的一边取图像模型大小的值，两边都空着则为图像模型的大小。OpenAI 的图像模型为 1024×1024、1536×1024、1024×1536 之一）。也可以填写等待一张图的时长（超时，秒），本地图像服务器的模型还可以填写参考图像的强度（留空则按图像模型的设置）。栏的形式与角色以及用户／人设相同，用名字下拉菜单右侧的［编辑］，随时可以修改名字、图像模型和大小（聊天和参考图像保持不变）。所选角色的图像模型和大小显示在下拉菜单下方。
  - 参考图像在每个聊天中会一直保留，直到用［×］移除（最多 3 张）。附加的 PNG 和用图下方的［设为参考图像］添加的图会排在输入栏上方，之后的提示词也会一起发送。要以画好的图为基础重画时，点击那张图的［设为参考图像］，再发送提示词。在本地图像服务器上，FLUX.2、FLUX.3 klein 会参照参考图像来画，Z-Image Turbo 会把第 1 张作为底稿重画（img2img；重画的程度为“参考图像的强度”）。角色的图标由图像模型的种类（此 PC、云端）决定，聊天标题中显示图像模型的名字。
- **超过 5 分钟的图**：用本地图像服务器绘制需要超过 5 分钟的图（大尺寸、较慢的 GPU）也能画了。等待的时长为图像服务器的 `timeoutSeconds`（默认 1800 秒）和图像模型的超时（本地为 7200 秒）。没能画出来时，会显示原因（连不上图像服务器、5 分钟内没有响应、中途断开）。
- **均衡器的 Tokens today**：不返回 token 数的 Embedding 和图像生成（本地服务器、Gemini 等）也会按今天的调用次数发光。鼠标悬停时会显示“N calls (no tokens reported)”。
- **均衡器与图像生成专用角色**：本地图像模型花几分钟画图的期间，均衡器的条也会一直显示到画完为止。标题中“Calls / Day”右侧的“(no tokens reported)”不显示（鼠标悬停时会显示说明）。

#### 附带的 AI 模型与本地 LLM 候选

这些是附带的 `models.json` 中的 AI 模型、图像模型和 Embedding 模型，以及本地 LLM 候选的名字（与界面上显示的名字相同）。AI 模型和图像模型在填入该 AI 服务的 API 密钥后才会出现在下拉菜单中（本地 LLM 在填入 URL 之前就会带着“（未设置 URL）”出现）。标有“（Aux 用）”的不会出现在角色的 AI 模型下拉菜单中，可以选作 Aux 模型和备用模型。Sakana.AI 同名的模型，按量计费（Namazu）和包月（Fugu）两种都有。这里没有的模型，写进 `models.json` 也可以使用（[MODELS-JSON.md](MODELS-JSON.md)）。

| AI 服务 | AI 模型 |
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
| 本地 LLM | Gemma 4 12B (local)、Gemma 4 12B (local, aux)（Aux 用）、Qwen3.5 35B-A3B (local)、Qwen3.5 27B (local)、Qwen3.5 9B (local)、Qwen3.5 9B (local, aux)（Aux 用） |

图像模型（在 AI 模型［高级设置］的“图像模型”和图像生成专用角色中选择；本地图像服务器的模型用上面的“动漫风格的图像模型”等安装）：

| AI 服务 | 图像模型 |
|---|---|
| OpenAI | OpenAI GPT Image 2.6 Sunburst (quality)、OpenAI GPT Image 2.6 Sunburst (quality, moderation low)、OpenAI GPT Image 2.6 Flare (fast)、OpenAI GPT Image 2.6 Flare (fast, moderation low)、OpenAI GPT Image 2.5 Sunburst、OpenAI GPT Image 2.5 Sunburst (moderation low)、OpenAI GPT Image 2.5 Flare、OpenAI GPT Image 2.5 Flare (moderation low)、OpenAI GPT Image 2、OpenAI GPT Image 2 (moderation low)、OpenAI GPT Image 1.5、OpenAI GPT Image 1.5 (moderation low)、OpenAI GPT Image 1 mini (low cost)、OpenAI GPT Image 1 mini (low cost, moderation low)、OpenAI ChatGPT Image (latest) |
| Google | Google Nano Banana 3 (newest)、Google Nano Banana 2.1、Google Nano Banana 2 (Gemini 3.1 Flash Image)、Google Nano Banana 2 Lite (fastest, cheapest)、Google Nano Banana Pro (Gemini 3 Pro Image)、Google Nano Banana (Gemini 2.5 Flash Image, legacy) |
| xAI | xAI Grok Imagine Image 2.0 |
| Meta | Meta Muse Image 2 |

Embedding 模型（在 AI 模型［高级设置］的“▶ Embedding 模型”中取消勾选“使用默认”后，列表中会全部显示；见下面“备用，以及 AI 服务的拒绝”中 Embedding 模型的说明）：

| 检索方式 | Embedding 模型 |
|---|---|
| 文字（意思的接近程度） | OpenAI text-embedding-3-small、OpenAI text-embedding-3-large、Qwen3-Embedding 0.6B、Qwen3-Embedding 4B、Qwen3-Embedding 8B |
| 文字与图片（意思的接近程度） | Google gemini-embedding-2（1536、3072 维两种）、Qwen3-VL-Embedding 2B、Qwen3-VL-Embedding 8B |
| 关键词（sparse；也有稠密向量） | BGE-M3 sparse |

本地 LLM 候选（在“添加本地 AI 模型”中为发言 AI 选择“此 PC”时的“要安装的模型”；打开右侧的“全部”后会全部出现在列表中）。下表是可作为此 PC 的候选选择、并能通过［安装设置］安装的候选。安装的候选会成为“名字 (local)”的 AI 模型。按候选适合的语言排列（适合多种语言的候选会出现在各自的行中）：

| 语言 | 本地 LLM 候选 |
|---|---|
| 多语言 | Qwen3.5 35B-A3B、Qwen3.5 27B、Qwen3.5 9B、Gemma 4 12B、Gemma 4 12B Uncensored (Q4_K_M)、Qwen3.8 27B Huihui Abliterated (Q4_K_M)、Qwen3.5 27B Huihui Abliterated (Q4_K_M)、Qwen3.5 9B Abliterated (Q4_K_M)、Qwen3 14B Abliterated (Q4_K_M)、Josiefied DeepSeek R1-0528 Qwen3 8B Abliterated (Q6_K)、Phi-4 14B Abliterated (Q4_K_M)、gpt-oss 20B Abliterated (Q4_K_M)、Aya Expanse 8B Abliterated (Q4_K_M)、DeepSeek R1 Distill Qwen 14B Abliterated v2 (Q4_K_M)、Qwen3 8B Abliterated by mlabonne (Q4_K_M)、Qwen3.8 9B Abliterated-25 (Q4_K_M)、Aya Expanse 32B Abliterated (Q4_K_M)、DeepSeek R1 Distill Qwen 32B Abliterated (Q4_K_M)、Gemma 4 31B it Heretic (Q4_K_M)、gpt-oss 120B (MXFP4)、gpt-oss 120B Heretic (MXFP4_MOE)、Qwen3.5 122B-A10B (Q4_K_M, MoE)、Mistral Large Instruct 2411 123B (Q4_K_M)、GLM 5.3 Flash abliterated (UD-Q2_K_XL, MoE)、DeepSeek V4 Flash (UD-Q4_K_XL, MoE)、Qwen3.5 397B-A17B (Q3_K_M, MoE)、GLM 5.3 Flash abliterated (UD-Q4_K_XL, MoE)、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Qwen3.5 397B-A17B (Q8_0, MoE)、GLM 5.3 Flash abliterated (Q8_0, MoE) |
| 孟加拉语 | Sarvam-M 24B、TigerLLM-9B-it、DeepSeek V4 Flash (UD-Q4_K_XL, MoE)、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 德语 | Teuken-7B-instruct-commercial-v0.4、Mistral Small 3.2 24B Ultra Uncensored Heretic (Q4_K_M)、Apertus-70B-Instruct-2509 (Q8_0)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 英语 | Hermes 4 14B、Hermes 4.3 36B (Q4_K_M)、Gemma 4 26B-A4B Uncensored (Q4_K_M) |
| 西班牙语 | Salamandra-7B-Instruct (Q4_K_M)、Mistral Small 3.2 24B Ultra Uncensored Heretic (Q4_K_M)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 法语 | Lucie-7B-Instruct-v1.1、Mistral Small 3.2 24B Ultra Uncensored Heretic (Q4_K_M)、Ministral 3 14B Absolute Heresy (Q4_K_M)、Mistral Large Instruct 2411 123B (Q4_K_M)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 印地语 | Sarvam-M 24B、Gemma 4 26B-A4B Uncensored (Q4_K_M) |
| 印度尼西亚语 | Gemma2 9B CPT Sahabat-AI v1 Instruct、Gemma-SEA-LION-v4-27B-IT、Apertus-SEA-LION-v4-8B-IT、Nemotron-SEA-LION-v4.8-120B-A12B (Q4_K_M, MoE)、Nemotron-SEA-LION-v4.8-120B-A12B (Q8_0, MoE)、Qwen3.5 397B-A17B (Q8_0, MoE) |
| 意大利语 | Minerva-7B-instruct-v1.0、Velvet-14B、Mistral Small 3.2 24B Ultra Uncensored Heretic (Q4_K_M)、Apertus-70B-Instruct-2509 (Q8_0)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE)、Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 日语 | Shisa V2.1 14B (shisa-v2.1-unphi4-14b)、GPT-OSS Swallow 20B RL v0.1、Shisa v2 Mistral Nemo 12B Abliterated (Q4_K_M)、GPT-OSS Swallow 120B RL v0.1 (MXFP4_MOE) |
| 韩语 | Kanana 1.5 8B Instruct (kanana-1.5-8b-instruct-2505)、EXAONE 3.5 32B Instruct abliterated、EXAONE 4.0 32B、K-EXAONE 236B-A23B (Q4_K_M, MoE)、K-EXAONE 236B-A23B (BF16, MoE) |
| 葡萄牙语 | AMALIA 9B、Amadeus-Verbo-FI-Qwen2.5-14B-PT-BR-Instruct、GAIA (Gemma-3-Gaia-PT-BR-4b-it)、Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE) |
| 俄语 | GigaChat 3.1 Lightning (10B-A1.8B)、gpt-oss 120B (MXFP4)、DeepSeek V4 Flash (UD-Q4_K_XL, MoE)、GigaChat 3.5 (432B-A28B, Q6_K, MoE) |
| 土耳其语 | Kumru-2B、Sungur-9B、Turkish-LLM-14B-Instruct、gpt-oss 120B (MXFP4)、DeepSeek V4 Flash (UD-Q4_K_XL, MoE)、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 越南语 | Gemma-SEA-LION-v4-27B-IT、Vistral-7B-ChatML、Arcee-VyLinh (3B)、Nemotron-SEA-LION-v4.8-120B-A12B (Q4_K_M, MoE)、Nemotron-SEA-LION-v4.8-120B-A12B (Q8_0, MoE)、Qwen3.5 397B-A17B (Q8_0, MoE) |
| 中文（简体） | Qwen3.8 27B mrfakename Abliterated (UD-Q4_K_XL)、Gemma-SEA-LION-v4-27B-IT、Qwen3.8 27B RANA Abliterated (Q4_K_M)、Huihui Qwen3.5 122B-A10B abliterated (Q4_K, MoE)、Huihui Qwen3.5 397B-A17B abliterated (Q3_K, MoE)、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 中文（繁体） | Breeze-7B-Instruct-v1_0、R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |

以下候选只会出现在列表中，无法安装（打开“全部”后会附上原因出现在列表中，但它们是无效的，不能选择，安装设置也不会安装它们）：

| 无法安装的候选 | 语言 | 无法安装的原因 |
|---|---|---|
| Sarvam-30B (MoE, 2.4B active) | 孟加拉语、印地语 | 无法从此处安装：Ollama 尚不能读取的格式 |
| Sarvam-105B (Q4_K_M, MoE, 10.3B active) | 孟加拉语、印地语 | 无法从此处安装：Ollama 尚不能读取的格式 |
| Mistral NeMo 12B Abliterated (Q4_K_M) | 多语言 | 无法从此处安装：分发文件未确定（搜索页面） |
| Qwen3 8B Abliterated (Q4_K_M) | 多语言 | 无法在此安装：作者在 Hugging Face 上将其设为需审批（需要登录并获批准） |
| DeepSeek R1-0528 Qwen3 8B Heretic (Q6_K) | 多语言 | 无法在此安装：作者在 Hugging Face 上将其设为需审批（需要登录并获批准） |
| Mistral Small 3.2 24B Heretic (Q4_K_M) | 德语、西班牙语、法语、意大利语 | 无法在此安装：作者在 Hugging Face 上将其设为需审批（需要登录并获批准） |
| Salamandra 7B Instruct | 西班牙语 | 无法在此安装：分发来源没有其文件 |

#### 备用，以及 AI 服务的拒绝

设置了多个 AI 服务的 API 密钥后，当正在使用的模型发生**错误**（通信失败、超时、暂时性拥堵等）时，会按照角色 AI 模型设置中显示的备用顺序（对话按 AI 模型的备用顺序，记忆整理和发言判断等按 Aux 模型的备用顺序）切换到下一个模型（包括其他服务）。平时的回应不会同时发送给多个服务。

当 AI 服务因内容而**拒绝**时（HTTP 451、Gemini 的 `PROHIBITED_CONTENT`、内容过滤器、Claude 的 `refusal` 等），受到保护的只有角色的发言。不会用其他模型来绕过发言。

- 角色的发言在被拒绝的时刻停止。该发言不会保留，聊天中会简短显示：由于被 AI 服务拒绝，角色没有发出这条发言。停止的只是这条发言，对话可以照常继续。
- 是否发言的判断被拒绝时，由备用顺序中的下一个模型来判断。但可以选择的，只有人在对话中遇到这种场面时会做的事：**沉默**，或者**找信任的人商量**。商量的方式是：在已经与那个人一起的其他聊天中（判断被拒绝的对话以外。例如一对一的聊天，或与亲近的人组成的小群组）发言，或者新建聊天并邀请那个人（只能邀请曾经一起在聊天中的人）。在判断被拒绝的对话中不发言。不会告诉角色有关 AI 服务或拒绝的事，而是让它当作“现在在这个对话里好像说不出话”的心情来思考。备用顺序中的所有模型都拒绝时，这一次保持沉默，到下一个平常的时机再思考。
- 商量的消息是普通的发言。与其他发言一样，在被拒绝的时刻停止。
- 是否接受群组邀请的判断，不是发言而是思考，因此被拒绝时由备用顺序中的下一个模型来判断（参加和谢绝都可以选择）。所有模型都拒绝时，邀请保持原样，稍后再考虑一次。不会把拒绝当作谢绝。
- 角色创建的聊天的第一条发言（[角色创建的聊天](#角色创建的聊天)）被拒绝时，不会重试。
- 不成为发言的内部思考和记忆，无论遇到哪种拒绝，都会按备用顺序进到下一个模型。对象包括兴趣关注的判定、自主研究的所有阶段、把最近的对话整理成记忆的处理、长期记忆的整理。不会因为一个服务的拒绝，就让角色的关注、研究和记忆停下来。备用顺序中的所有模型都拒绝时，不做任何补充：最近的对话在能整理之前保持原样；在长期记忆的整理中，原始对话会原样保存，并记录为被拒绝，下一个夜晚再试一次（没有新对话的夜晚也一样）。
- Embedding 模型无论遇到拒绝还是错误，都不会切换到其他模型。因为记忆是通过比较嵌入来查找的，两个 Embedding 模型混在一起就无法正确比较。查找长期记忆的方法有 3 种，各自在不同的条件下加入。Embedding 模型（按语义相近度查找的稠密向量）只在能生成查找词语的嵌入时加入。BGE-M3 sparse（按每个词的权重查找的方法；如果设置为使用其稠密向量，也包括稠密向量）在列表中勾选并填入服务器的 URL，且已有带该权重的记忆时加入。Embedding 模型无法使用时，它也会加入。关键词搜索（BM25）是在 PC 上通过比对文字来查找的方法，总是加入。Embedding 模型无法使用期间，会用 BGE-M3 sparse 和关键词搜索来回忆，新记忆的嵌入稍后再继续。已设置 API 密钥但嵌入仍然失败时，日志和“最近的错误”中会出现 `[ERROR] [Embedding]`（例如需要更换 API 密钥）。
- Embedding 模型按 AI 模型决定（与 Aux 模型相同）。角色使用自己 AI 模型的 Embedding 模型，在备用模型回答期间也不更换。未选择时使用默认值：同一公司的 1536 维模型（ChatGPT 为 OpenAI 的 `text-embedding-3-small`，Gemini 为 Google 的 1536 维模型。OpenAI 兼容路由器的 AI 模型，为在路由器窗口中保存的 1536 维 Embedding 模型）；没有时使用已登录的本地 LLM；仍没有时使用已登录 API 密钥的公司的模型（OpenAI → Google）。Claude 等没有 Embedding 模型的公司的 AI 模型，会使用本地 LLM 或有 API 密钥的公司的模型。全都没有期间，只靠文字搜索来回忆，保存 API 密钥后立即使用。
- 也可以自己选择。打开角色“编辑”中 AI 模型［高级设置］最下方的“▶ Embedding 模型”，取消勾选“使用默认”，再勾选要使用的模型。取消勾选后，会显示列表中的全部（OpenAI 3-small·3-large、Gemini 1536·3072、Qwen3-Embedding 0.6B·4B·8B、BGE-M3 sparse、Qwen3-VL-Embedding 2B·8B；名字见“[附带的 AI 模型与本地 LLM 候选](#附带的-ai-模型与本地-llm-候选)”）。在各行右侧的［高级设置］中进行该模型的设置：列表中的 Qwen 填入服务器的 URL（到 `/v1` 为止）即完成登录，可以勾选。也可以填入维数（仅在模型可选时。留空则按模型原样）。其他本地 Embedding 用列表下方的［添加本地 Embedding］添加。按下后会打开“添加本地 AI 模型”窗口，可以在这台 PC 上安装，或连接到其他 PC 上的服务器（选择“本地服务器／其他 PC”，填入那台 PC 的地址后按［确认连接］）。关闭窗口后，安装或连接的模型会在列表中登记，可以勾选。一个都不勾选则不使用。用［确认连接］可以当场测试（对勾选的项目逐一测试：是否可用、维数、不可用时的原因）。从角色下次启动起使用，并用新模型依次重建记忆（需要时间，使用 API 时还会产生费用）。用之前的模型生成的部分会保留，因此改回原来的模型就不会重建。勾选的模型无论情况如何都会使用，取消勾选的则不使用。
- **本地服务器的准备**：按最上面的［自动设置］，无需选择，它会选好合适的并装到最后（见上面的“只使用本地 LLM 时”）。以下是在其下方的“自己选择”中自己选择时的说明。Qwen3-Embedding、BGE-M3 sparse、图片 Embedding（Qwen3-VL-Embedding）、用于发言的本地 LLM（除 Qwen3.5、Gemma 4 等例子外，[候选](#附带的-ai-模型与本地-llm-候选)中的任何一个都可以）、网页搜索用的 SearXNG 和图像服务器，要在运行服务器的 PC 上解压并启动 Yaori，打开设置页面的“添加本地 AI 模型”来安装（安装界面就是这个，以及 AI 模型［高级设置］中的“▶ 安装到此 PC”（见下））。检查和安装的对象，是显示该界面的 Yaori 所运行的 PC（无论从哪台 PC 的浏览器打开都一样）。界面会检查并显示该 PC 的 GPU、Ollama、Docker 和局域网地址，因此请勾选要运行的内容（Embedding 的大小、发言模型和使用的 GPU）和设置（“供局域网内的其他 PC 使用。”、Ollama 安装程序的位置），然后点击“安装设置”。它会安装缺少的东西（llama.cpp、Ollama、Python、PyTorch、Docker Desktop 等），下载模型，并确认每一项是否能回应。由于要下载几 GB 的数据，会花一些时间，中途还会要求管理员批准。完成后窗口会显示服务器的 URL，并立即设置到此 PC 的 Yaori 中（没有需要复制填入的 URL；其他 PC 的服务器用那台 PC 的地址登录：见下面的“本地服务器／其他 PC”和［确认连接］）。安装了 Docker Desktop 时，或 Docker 没有回应时，请打开 Docker Desktop，完成首次启动的同意（Accept）以及 WSL 2、重新启动等要求，等显示“Engine running”后，再点击一次“安装设置”。“安装设置的输出”中会显示 Docker 说了什么以及该做什么（重新登录、`wsl --update`、在 BIOS 中开启虚拟化等）。屏幕较小的 PC，请调整窗口大小或滚动后点击“安装设置”。勾选“供局域网内的其他 PC 使用。”时，如果 Windows 之前的“是否允许访问”被（用取消等方式）拒绝后一直保留，存在阻止 Ollama、llama-server 或 Docker Desktop 的规则，就会请求管理员批准，只把该服务器的端口从那条规则中排除（其他端口仍保持阻止。如果其他规则也允许该端口向局域网以外开放，则不做任何更改而停止，并显示那条规则的名称。因为 Windows 不会再次弹出这个询问）。在此 PC 上的确认不经过防火墙，因此请也从运行 Yaori 的 PC 上确认（在那台 PC 的“添加本地 AI 模型”中，选择该栏的“本地服务器／其他 PC”，填入服务器 PC 的地址，点击［确认连接］）。对于没有显示器的（只通过 SSH 使用的）服务器 PC，从手边的 PC 用 `ssh -L <端口>:127.0.0.1:<端口> <服务器>` 连接（`<端口>` 是该服务器上 Yaori 的端口。手边这一侧也用相同的编号），在手边的浏览器中打开 `http://127.0.0.1:<端口>`，就能使用该服务器上 Yaori 的界面。服务器不会自动启动（Yaori 是便携版，因此不会在 `%LOCALAPPDATA%` 或启动项中放置任何东西。只有许可证同意的记录是例外（见“3. 初次使用”））：该 PC 的 `start-all.cmd` 会把准备好的服务器（写在 `servers\local\launch.json` 中的）与 Yaori 一起启动，`stop-all.cmd` 会停止它们。在其他 PC 上运行服务器时，也在那台 PC 上执行 `start-all.cmd`。SearXNG 的前提是 Docker（Windows 上为 Docker Desktop）正在运行。各服务器的设置、记录和模型都在 `servers\local\` 中（`image-server\`、`llm-balancer\`、`bge-m3-sparse\`、`searxng\`、`speech-llm\`、`vl-embedding\`、`decision-judge\`），可以连同 Yaori 的文件夹一起移动。角色回答方式的判定器（NVIDIA Nemotron 3.5 Decision）也可以在同一窗口的“角色回答方式的判定器”中安装（需要 GPU / NPU）。
- **图像服务器的多个模型与 GPU**：每台 PC 只有一个图像服务器，安装过的模型都会保留。再安装一个模型会添加到列表中（同名则替换），角色会用在图像模型中选择的模型来画图。在窗口的图像生成中勾选“使用所有 GPU”，会让每个 GPU 各画一张，并行绘制。有已加载该模型的 GPU 时就在那里画，没有时就把该模型加载到空闲的 GPU 上（不会更换正在绘图的 GPU 的模型。加载所需时间取决于模型的大小）。用［检测 GPU］可以知道 stable-diffusion.cpp 统计的 GPU 编号和名称（可能与任务管理器的编号不同）。安装设置时的试画会按 GPU 进行，在画之前点名该 GPU，因此可以在任务管理器中确认是哪块 GPU 在工作。GPU 也会按名称记住，即使 PC 重启后编号发生变化，也会用同一块 GPU 画图（找不到时不画，并报错）。已安装的模型和正在使用的 GPU，显示在“添加本地 AI 模型”中“图像生成”的［详情］里。用模型那一行的［移除］可以将其从图像服务器中移除（其他模型不用的该模型文件也会从磁盘删除。最后一个也能移除，此时图像服务器的设置也会删除。移除后，要从 Yaori 的图像模型列表中去掉，请在 AI 模型的［高级设置］中移除）。GPU 那一行的［试画］会点名该 GPU 画一张小图。只使用部分 GPU 时，请取消勾选“使用所有 GPU”，并在“GPU 编号”中填入以逗号分隔的编号（例：0,2）。在 Mac（Apple 芯片）上，图像服务器会装入带 Metal 的 stable-diffusion.cpp 版本，并用 Mac 的 GPU 绘制（只有一个 GPU，因此不选 GPU 编号）。Yaori 只会自动下载这个版本（在 Intel Mac 或使用 CPU 时，请指定自己准备的程序）。在“添加本地 AI 模型”的图像生成中，可选的图像模型和最先选中的模型，只有能放进所选 GPU（两个以上时为其中任意一个）内存的模型（在 Mac 上是统一内存中 GPU 可用的部分，约四分之三）；放不进的模型不会出现在列表中。后端选择 CPU 时，或不知道 GPU 的内存时，会全部列出。
  - “使用所有 GPU”默认就是选中的。只有想使用部分 GPU 时才需要选择 GPU。第 2 块及以后的 GPU，只在同时有请求时才加载模型。集成 GPU（与 PC 共享内存的 GPU）在有其他 GPU 时会从“全部”中排除。无法加载模型的 GPU，在其他 GPU 能画的期间，5 分钟内不分配该模型。如果有两块同型号的 GPU，程序看到的是相同的名称而无法区分，因此保持“使用所有 GPU”最为稳妥。
  - 每个模型需要的 GPU 内存：`16 GB: Qwen-Image 2.1; 12 GB: Z-Image Turbo / Z-Image Turbo + Z-Image-Engineer-V6 / Z-Image; 10 GB: FLUX.2 [klein] 4B / Anima-Expanded 3.8B; 8 GB: Stable Diffusion XL 1.0 base / WAI-illustrious-SDXL / JANKU Trained + NoobAI + RouWei Illustrious XL / Nova Anime XL, Illustrious / IllustMixLuminous v1; 6 GB: Anima Turbo 2B / Anima Aesthetic 2B / JANIMA v1.0; 4 GB: Stable Diffusion 1.5`。角色的“图像模型”列表中出现的本地模型，只有已装入图像服务器的模型。想用的模型不在列表中时，请在“添加本地 AI 模型”的“此 PC”中确认 GPU 的内存。不够时，请在 GPU 内存更大的 PC 上准备图像服务器，或将后端选为 CPU（会变慢），或使用云端的图像模型。
  - 有两个以上 GPU 时，图像服务器只在放得下该模型的 GPU 上绘制。设置会把发话 LLM、Qwen3-Embedding、判定角色、Qwen3-VL-Embedding、BGE-M3 和图像模型各自分配到能与其他部分一起放下的 GPU（负载均衡器的每个 GPU 各放一份发话模型，其余放在剩下的空间）。放不下时，设置会列出放不下的部分，什么也不安装；请选择更小的，或去掉一些。［自动设置］会选择放得下的组合（去掉判定角色、使用更小的 Embedding 等）。
- **删除和更新已安装的内容**：“添加本地 AI 模型”窗口的“这台电脑上已安装的内容”中，会逐行列出 Yaori 的安装在这台电脑上装入的内容（对话 AI 的模型、Ollama 的模型、图像的 Embedding、角色回答方式的判定者、图像生成模型、BGE-M3 sparse 的环境、llama.cpp 和 stable-diffusion.cpp），并附有磁盘上的大小、作用以及使用它的角色或设置。还会显示每个磁盘的可用空间，以及删除所选内容后腾出的空间。勾选后按［删除所选项目］，会先确认要删除的内容和腾出的空间，然后从磁盘和服务器的设置中删除。对于角色或默认 AI 模型正在使用的模型，要先选择替代品（已安装的其他本地模型，然后按备用顺序）再删除，使用它的都会换成该替代品。Embedding 模型为避免记忆混在一起，不会换成其他 Embedding，而是从使用它的角色的 Embedding 中移除。与其他模型共享的文件，会在使用它的全部删除时一起删除。服务器正在运行的程序不能删除。没有 Yaori 安装记录的内容（原本就有的 Ollama 模型等）会带有标记，删除前会再确认一次。已从分发列表中移除的模型，删除后无法再从此窗口安装。图像模型可在图像生成中提供其 URL 或文件来重新安装。只有按下［检查更新］时，才会查询并列出各项的当前版本与最新版本（llama.cpp 和 stable-diffusion.cpp 为 GitHub 上的最新版本，模型为发布方的文件，SearXNG 为 Docker 镜像，BGE-M3 sparse 为 FlagEmbedding）。Ollama 本体由 Ollama 自行更新。按［更新］或［全部更新］，会以安装该部件时的设置重新执行安装（对所装内容的同意也一样），确认新版本能运行后才使用。不能运行时会自动回到旧版本，可以像以前一样使用。程序只保留一个旧版本（列表中显示“旧版本”，可以删除），可用［回到旧版本］回退。模型文件在新文件能运行时删除旧文件。已停止且尚不知道 AI 模型的角色，会在删除前的确认中列出名字。若其使用了被删除的模型，从下次启动起将使用备用 AI 模型说话。
- **Krea 2 Turbo 与内容过滤**：许可证对商业收入或使用量设有上限的模型（Krea 2 Turbo、FLUX.3 Image Klein 等）不会出现在“添加本地 AI 模型”的列表中。已经装在图像服务器中的模型可以照常使用。Krea 2 Turbo 会用其许可证要求的内容过滤（Qwen3-VL 4B 与 llama.cpp 的 llama-server，在 CPU 上运行）在绘制前检查提示词、绘制后检查图片。只拦截涉及未成年人的性内容、未经本人同意的性内容和真实可识别人物的性内容；拦截时会把原因告诉角色，角色会尝试图像模型备用列表中的下一个模型。
- **在［高级设置］中安装（“安装到此 PC”）**：即使不打开上面的窗口，只要打开 AI 模型［高级设置］中本地项目栏（Embedding 模型列表中本地 LLM 的［高级设置］、本地图像服务器的［高级设置］、本地 LLM 的 URL 和搜索的 URL 的下方）里的“▶ 安装到此 PC”，显示该界面的程序（Akane Chat、Heaven's Door、添加角色）就会检查并显示自己所在 PC 上的东西（GPU、Ollama、Docker、局域网）（即使从其他 PC 打开浏览器，检查和安装的对象也是那个程序所在的 PC）。勾选与上面窗口相同的选项（模型为该行的模型；发言模型为大小以及是否保留在内存中；图像为后端、GPU、尺寸和许可证的同意；搜索为“供其他 PC 上的 Yaori 使用（向局域网开放）”）后点击［安装到此 PC］，就会运行同样的安装设置，进度会当场显示。完成后 URL 会填入该栏。Embedding 模型和图像服务器的行，请先用［确认连接］确认，再点击［保存］。本地 LLM 的 URL 栏和搜索的 URL 栏，直接点击［保存］即可使用。记录保存在 `servers\local\logs\` 中（与上面的窗口相同）。一个程序同时只能运行一项。安装之前，会出现一个确认框，列出要安装的内容（llama.cpp、Ollama、模型等）以及各自的条款或许可证的名称和 URL（上面的窗口也一样）。这个列表就是实际要安装的内容本身，在多个 GPU 上运行的候选以及用［＋］添加的图像模型，也会按各自的许可证列出。只有同意并按［OK］时，才会完全按照所确认的列表安装；按取消则什么都不安装。确认之后要安装的内容发生变化时，什么都不安装，并提示重新开始。无法选择的内容（例如没有要在此 PC 上运行的内容）不显示确认，而是显示原因。
- 列表中的 Qwen3-Embedding 在上面的界面中安装到此 PC 时，其 URL 就会登记到列表中该行（无需抄写 URL 再填入）。在默认 Embedding 模型为同一公司产品的 AI 模型（ChatGPT、Gemini 等）中使用时，请取消勾选“使用默认”，勾选该 Qwen 行并保存。对于其他 PC 上的服务器，请在该行的［高级设置］中填入带有该 PC 地址的 URL（`http://<该 PC 的地址>:11434/v1`）并［确认连接］。0.6B 没有 GPU 也能运行。
- 在局域网中的其他 PC 上运行服务器时，请在那台 PC 的界面上勾选“供局域网内的其他 PC 使用。”（会在所有地址上监听，并只对局域网开放防火墙）。Ollama 和 llama-server 没有密码，因此局域网中的任何 PC 都能使用。服务器 PC 的地址请通过路由器的 DHCP 保留等方式固定（地址变了就连不上了）。如果 Windows 的网络是“公用”，开放的规则不会生效，因此请改为“专用”。此复选框和 Ollama 安装程序的位置，下次打开窗口时仍保持上次的选择（更新后也会保留）。更改此勾选后，在本 PC 上运行的项目（包括上次设置失败的）会以新设置重新启动（需要几十秒，不会重新下载；使用其他 PC 服务器的项目不变）。不在列表中的模型不会更改，窗口会说明。勾选期间，窗口在列表下方显示从局域网内其他电脑使用各项目时的 URL。
- 勾选多个时，会为每个勾选的模型生成对话记忆和研究记忆的向量，回忆时用所有模型同时查找。任何一个模型找到的记忆都会被回忆起来，因此比只用一个模型更容易找到。但相应地，模型有几个，就要花几倍的时间和费用。回忆与对话分开并行进行，因此即使有较慢的模型，也不会让发言等待（只是回忆那段记忆会稍晚一些）。5 分钟仍未回答的模型，该次会放弃，改用其他模型回忆。各模型的结果和关键词搜索的结果，不是按相似度的数值，而是按名次合并（因为不同模型的相似度分布不同）。未登录 API 密钥的 OpenAI、Google Gemini，以及未登录的本地 LLM，会显示为灰色，不能选择。
- 各模型的［高级设置］中有“下限”（初始值为 Embedding 模型 0.22，BGE-M3 sparse 0）。该模型相似度在此值以上的记忆和知识，会成为该模型的候选（都达不到时从一半开始）。调小会找到更多，调大则只留下相近的。填入 0〜1 的数。从角色下次启动起使用。
- 列表中的“BGE-M3 sparse”是用关键词查找的一栏。它按每个词（token）的权重查找，可处理 100 种以上的语言。使用时，请在上面的界面中安装服务器（会在专用环境中安装 Python、PyTorch、FlagEmbedding，并下载模型（约 2.3 GB）。服务器由 `start-all` 启动。在 Windows 上，如果 PyTorch 所需的 Microsoft Visual C++ 运行库较旧，会安装 Microsoft 的运行库）。安装完成后，列表中“BGE-M3 sparse”那一行会填入 URL（`http://<该 PC 的地址>:8090`），请勾选（默认不选）。［确认连接］会显示加了权重的 token 数。也会使用 BGE-M3 在同一次计算中生成的稠密向量（dense）（出厂即开启。在［高级设置］的“也使用稠密向量（dense）”中切换，并在其下方设定稠密向量的下限）。词的权重和稠密向量会一起固定下来，回忆时分别查找再按名次合并，因此即使是 GPU 较少的 PC，仅用 BGE-M3 也能实现两种查找方式。［确认连接］也会显示稠密向量的维数。不使用 ColBERT 的结果。
- 列表中的“Qwen3-VL-Embedding 2B”和“8B”把文字和贴在聊天中的图片放进同一个空间，不用任何 AI 服务，角色也能凭图片里的内容想起它。它们运行在 llama.cpp 的 llama-server 上（Ollama 不生成图片的向量）。要使用，在该窗口的“Embedding”中勾选“图片 Embedding（Qwen3-VL-Embedding）”，选择大小并安装（llama.cpp 和模型：2B 约 2.7 GB，8B 约 9.2 GB；开始前需同意它们的许可证；服务器由 `start-all` 启动）。在本机的地址是 `http://127.0.0.1:8095/v1`，安装结束时列表中那一行会填入这个 URL；勾选上面的局域网选项后安装，局域网里的其他电脑也能使用（那些电脑上的连接检查能找到它）；然后勾选它。
  - **GPU 版与 CPU 版**：llama.cpp 的版本在安装设置窗口“此 PC”的“llama.cpp 版本”中选择（默认为自动）。发言的本地 LLM、图片的 Embedding 和判定模型接收同一指定，某个版本不能用时，各自分别换到下一个版本。各自当前的版本显示在窗口中，使用的设备显示在安装设置的日志中。能在哪些设备上运行，以 [llama.cpp 的文档](https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md)为准。能否读取或生成图片，因 AI 模型而异。未通过安装设置最后确认（那台 PC 的服务器为一个词和一张小图生成向量）的版本不会使用，而是尝试下一个版本。全部未通过时，安装设置失败。
- **用本地 LLM 生成角色的发言**：AI 模型列表中有“Qwen3.5 35B-A3B (local)”“Qwen3.5 27B (local)”（不需要 API 密钥）。这里以带有附带设置的 Qwen3.5 和 Gemma 4 为例，但[本地 LLM 候选](#附带的-ai-模型与本地-llm-候选)中能安装的候选，任何一个都可以用同样的方法安装，并成为“名字 (local)”的 AI 模型（无法安装的候选只会出现在列表中，不能选择）。(1) 在运行 LLM 的 PC 上，在上面界面中勾选“发言 AI（本地 LLM）”，选择模型并进行安装设置（35B-A3B 约 22.9 GB，需要约 24 GB 的 GPU 显存；27B 约 17.7 GB，需要约 20 GB；Qwen3.5 9B约 6.6 GB，需要约 9 GB；Gemma 4 12B 约 7.3 GB，需要约 9 GB。对话长度（上下文长度）设为 32768）。只用 1 块 GPU 时，模型在 llama.cpp 的 llama-server（版本见上面的“GPU 版与 CPU 版”）上以该模型的 GGUF（含读取图片的部分）运行，安装的所有发言模型都由 1 个服务器（端口 8096）负责。多个 GPU 的负载分配（见下）和候选列表中不是随附模型的候选，在 Ollama 上运行。(2) 安装设置完成时，服务器的 URL（`http://<该 PC 的地址>:8096/v1`）就会登记到该 AI 模型及其 Aux 模型，因此在角色的“编辑”或 Akane Chat 设置的默认 AI 模型中选择“Qwen3.5 … (local)”等并保存即可（无需抄写 URL 再填入）。其他 PC 上的服务器，在上面界面的“本地服务器／其他 PC”中输入那台 PC 的地址并［确认连接］即可登记。只有要换到另一个服务器时，才改写［高级设置］中的“服务器的 URL”。从角色下次启动起使用。没有 URL 期间，该角色用默认 AI 模型交谈。本地 LLM 无法使用时，会切换到其他模型（有 API 密钥的）作为备用。不想转到云端时，请在［高级设置］中删除备用模型。思考处理从一开始就是 OFF（为了快速回答）。本地 LLM 一次能读取的长度（32,768 token）比云端模型短，因此交给 LLM 的内容会按以下顺序尽量放入：①角色卡、规则、习得自我认同、正在交谈的对象、最新的发言（总是全部放入），②当前的对话（从新到旧），③当前的关注（Active Context），④情景记忆，⑤长期记忆，⑥完全记忆，⑦研究的知识，⑧RAG 的搜索结果。放不下的记忆会逐条整条去掉，不会中途截断，也不会因为错误而停止发言。估算会按本地 LLM 实际统计的 token 数逐步校准。被去掉的内容显示在该角色文件夹的 `data\log\console.txt` 中 `[InputBudget]` 的行里。只有①就放不下时，只用最新的发言来交谈，该行会显示是什么太大。角色卡对该 AI 模型太大时，编辑角色时会显示“此 AI 模型（…）的上限约为 … 字”（[角色卡的大小](#角色卡的大小)）。长期记忆的整理也会拆分成本地 LLM 能读取的大小进行。本地 LLM 的服务器一次只回答一个请求，因此会优先进行是否发言的判断（Speech Intent）和发言，当时正在运行的后台处理（兴趣关注、记忆的整理等）会暂停，稍后再重做。兴趣关注无论使用哪个 AI 模型，都是每条发言一次，在读完记忆之后生成。人类角色的回复会在完成后按“打字速度”（默认每字 0.1 秒）逐字打出来显示，因此回复越长花的时间越多（设为 0 则一次显示）。在 Mac（Apple 芯片）上，最先推荐的模型取决于统一内存的大小（GPU 可使用其中约四分之三），内存多的 Mac 会被推荐更大的模型。
- **在多块 GPU 上运行同一模型以分散负载**：在有 2 块以上 GPU 的 PC 上，在发言 AI 的“此 PC”中选择模型和使用的 GPU 后，如果所选模型中最大的所需显存（VRAM），所选 GPU 中至少有 2 块各自单独就能满足，就会自动进行负载分散（没有勾选项。不是把 GPU 显存加起来决定的，因此大小不同的 GPU 组合有时不会使用）。负载分散时，每块 GPU 运行一个 Ollama，前面再放一个分配器（11434）。分配器会把请求转给当时空闲的 GPU，优先处理发言类请求，并尽量让一个回复中搜索的往返使用同一块 GPU。它与 OpenAI 兼容，因此其他应用也能用同样的 URL 使用。在 Windows 上，会让 Ollama 的应用不在登录时启动。每块 GPU 的 Ollama 和分配器不放在启动项中，而是与其他本地服务器一样，由 Yaori 的 `start-all`／`stop-all` 启动和停止（见上面的“本地服务器的准备”。更新 Ollama 后，请再进行一次安装设置）。之后选择所选模型的 AI 模型（默认为“Qwen3.5 9B (local)”。Gemma 4 12B 则为“Gemma 4 12B (local)”）并保存。安装设置会把 `http://<该 PC 的地址>:11434/v1` 登记到该 AI 模型及其中的 Aux 模型（“Qwen3.5 9B (local, aux)”等），因此无需填入 URL。更换模型时，在同一台 PC 上再进行一次安装设置就会覆盖（之前的模型会留在 Ollama 中，不需要的话可以用 `ollama rm gemma4:12b` 删除）。
- **本地 LLM 的网页搜索**：使用 SearXNG。在运行 SearXNG 的 PC 上，在上面的界面中勾选“网页搜索（SearXNG）”并进行安装设置，就会在 Docker（Windows、macOS 上为 Docker Desktop）中运行 SearXNG，确认后显示 URL（`http://<该 PC 的地址>:8888`）。与发言 AI 一起安装设置时，这个 URL 会当场填入此 PC 上本地 LLM［高级设置］的“网页搜索的 SearXNG 的 URL”。之后单独安装 SearXNG 时，或使用其他 PC 上的 SearXNG 时，请把这个 URL 填入该栏（与发言 AI 在同一台 PC 上的 SearXNG，用“本地服务器／其他 PC”的［确认连接］也会填入）。角色的网页搜索为 ON 时，模型会在需要时搜索，回答后会附上出处。SearXNG 不随附，而是直接运行官方的 Docker 镜像。Docker Desktop 在大型组织（员工 250 人以上或年销售额 1,000 万美元以上）中使用需要付费合同。Docker Desktop 无法在早于 Windows 10 22H2、Windows 11 23H2 的 Windows（Windows 10 的旧版本或 LTSC 版本等）上运行，这种情况下请在运行 Yaori 的 PC 等其他 PC 上准备（界面会这样提示）。
- **用 Brave Search 进行网页搜索**：如果什么都不想安装就进行网页搜索，可以获取 Brave 的 Brave Search API 密钥，在该本地 LLM［高级设置］中“Brave Search 的 API 密钥”的［设置］中填入（也可以在“API 密钥／本地 LLM 设置”中用“Local LLM”的［已设置］打开的窗口的发言 AI 部分填入。不会出现在下拉菜单中）。［高级设置］中“网页搜索的 SearXNG 的 URL”为空的本地 LLM，会用这个密钥搜索（有 URL 时使用 SearXNG）。搜索的词语会发送给 Brave。费用和免费使用次数取决于 Brave 的套餐。
- **把模型保留在内存中**：Ollama 在 5 分钟不被使用后会卸载模型。用“添加本地 AI 模型”安装时，会始终保留在内存中（保留 `OLLAMA_KEEP_ALIVE=-1` 并重新启动 Ollama）。在［高级设置］的“▶ 安装到此 PC”中，只有勾选“始终将模型保留在内存中”时才会这样做。在 1 块 GPU 上运行随附发言模型的 llama-server，会一直载入该模型，直到请求其他模型为止。当 llama-server 支持这种缓存时（其 `--help` 中有 `--cache-disk`；没有的则不带缓存启动），会把读过的提示词（角色卡等）保留在 PC 的内存（最多 8 GB）和 `servers\local\speech-llm\prompt-cache`（上限约 8 GB，先删除最旧的）中。因此在其他角色或后台处理之后，以及重新启动之后，可能不必重读开头相同的部分，更快开始回答（能否使用由 llama-server 决定：同一模型、开头有足够长度一致时）。强制关闭 PC 等情况下，只在内存中的缓存不会保留。用以前版本设置的服务器，重新设置后才会使用。该文件夹中按原样保存着读过的提示词。它是可以重新生成的副本，因此备份不会复制它（恢复后，启动时会重新创建空文件夹）。
- 角色的发言被拒绝时，角色会在自己的记忆中留下“克制了不合时宜的发言”（不会出现在聊天中）。即使重启，也不会重做对那条发言的回复（自己决定沉默的发言也一样）。
- 模型用普通的文字拒绝时（如“我无法回答”），无法判别为拒绝，因此会直接作为发言显示。

USER（你自己）最初登录了一个 `user1`。名字和出生日期可以在“设置”的“用户／人设”栏中更改。也可以从菜单（☰）中“用户／人设”右侧的“＋添加”添加 USER。用“＋添加”添加 USER 时也不需要输入 ID（会自动分配）。同时选择了［头像图像］并保存时，如果资料已保存而只有图像未能保存，窗口不会关闭，并显示“资料已保存，但头像图像未能保存：（原因）”。点击［仅重新发送图像］，可以只把图像重新发送给同一个 USER。

---

## 4. 启动与停止

| 操作 | 方法 |
|---|---|
| 启动 | `start-all.cmd`（Linux / macOS 为 `./start-all.sh`）（Akane Chat 和角色） |
| 打开其他界面 | “设置”中“AI Model Activity”的“启动”，菜单（☰）中“从 SillyTavern／RisuAI 复制”的［选择 API 密钥和角色进行复制］（未启动时会启动。复制成功一次后，或角色达到 5 个以上后，改在“设置”的同一栏）。“设置”中“角色”的［Heaven's Door］。菜单和“设置”中的［＋添加］会叠加在聊天界面上方打开 |
| 全部停止 | `stop-all.cmd`（Linux / macOS 为 `./stop-all.sh`）（同时请求“从其他系统复制”“添加角色”、Heaven's Door、角色、Akane Chat、AI Model Activity 停止，并行等待各自的结束处理最长 30 分钟，然后按 Akane Chat → AI Model Activity 的顺序停止） |
| 只停止或唤醒一个角色 | Heaven's Door 角色列表中的“化为书本”（停止）和“唤醒”（启动） |

- 停止请尽量使用 `stop-all.cmd`。它会等角色的记忆保存完成后再停止。正在写的回复和正在整理的记忆（正在等待 AI 模型回答的）会中断，在下次醒来时重新进行。超过等待时间（`shutdown.timeoutMs`，30 分钟）仍未停止的程序，会被强制结束，确保全部停止。
- Akane Chat 菜单中的电源按钮（“退出”）可以选择退出的范围。
  - **全部退出**（默认）：Akane Chat 的角色和其他界面也会退出。与 `stop-all.cmd` 的步骤相同，由启动器同时停止各界面和角色，最后停止 Akane Chat 和 AI Model Activity。Akane Chat 不会直接停止角色。结束后，会关闭从 Akane Chat 打开的界面的标签页和 Akane Chat 的标签页（浏览器不允许关闭的标签页会显示“可以关闭此窗口。”）。开始停止之前的确认（设置或要停止的程序的确认）出现问题时，什么都不会停止，Akane Chat 继续运行，并显示启动器记录的位置。开始停止之后，即使有无法停止的程序，也会停止其余的，最后也停止 Akane Chat。Akane Chat 停止后，界面上不会显示通知。下次启动时，请在启动器的记录（`launcher\data\log\launcher-latest.log`）中确认 `FORCED`（已强制结束）和 `ERROR`（无法停止，或停止时出了问题）的行。
  - **只退出聊天**：只停止 Akane Chat 的界面进程。角色和其他界面继续运行。之后即使用 `start-all.cmd` 启动，也不会再次启动正在运行的角色和界面。
- 设置页面和 Heaven's Door 的右上角和右下角有“聊天”按钮。点击后返回 Akane Chat。Heaven's Door 不会因按钮而退出。Heaven's Door 的左上角有与聊天相同的菜单（☰）按钮，点击后会显示与聊天相同的菜单（选择用户、角色、群聊，以及工具、设置、退出）。最下方与［聊天］同一行的左端，有与菜单相同的设置、更新、电源图标，排列顺序与设置页面相同。设置图标会关闭角色列表并返回设置页面，更新图标打开“更新 Yaori”，电源图标打开“退出”（打开的是聊天界面的窗口，与菜单中相同的图标一样）。菜单按钮和这 3 个图标，只有在从聊天打开的设置页面上打开角色列表时才会显示（从打开聊天之前最初的设置页面打开时不会显示）。
- “添加角色”和“从其他系统复制”右上角的 × 按钮只退出该界面（不确认）。如果正在操作，会先完成再退出，从 Akane Chat 打开的标签页会自动关闭。再次使用时，从 Akane Chat 打开就会启动。
- **AI Model Activity 也可以显示在聊天界面中。** 在“设置”中“默认 AI 模型”之后的“AI Model Activity”里，用左侧的下拉菜单选择风格（外观），用其右侧的开关选择显示位置“聊天内”（默认）或“新标签页”，然后用右侧的“启动”打开。在“聊天内”时点击“启动”，会关闭设置的标签页返回聊天，并显示在聊天界面中。在聊天界面内时，窗口为横向时显示在聊天的右侧，为纵向时显示在下方，窗口形状改变时会当场切换。中间的分界线可以拖动（或选中后用方向键）移动，大小会被记住。此时右上角的 × 只会关闭该栏，让聊天恢复全屏。“新标签页”时的 × 也只会关闭标签页。无论哪种方式，AI Model Activity 都会继续运行并统计，用 `stop-all.cmd` 或菜单电源按钮的“全部退出”停止。打开状态下重新加载，会再次显示。以“聊天内”打开的状态下退出时，下次打开 Akane Chat 时 AI Model Activity 会自动启动并照原样显示（“新标签页”由于浏览器的限制，无法自动打开）。在多显示器环境中想放到另一个屏幕上时，请选择“新标签页”。 **风格**：AI Model Activity 不跟随其他界面的浅色／深色模式，而以所选的风格显示（亮度也由风格决定；默认为 70年代）。“70年代”是模拟仪表和指示灯（Conversation 和 Autonomous Research 为竖直的 Main／Aux 仪表；其余 5 列在窗口足够宽时为类似音响 VU 表的扇形仪表（表盘上有“Tokens”，下方盖板上为列名），窗口较窄时 5 列都为竖直仪表），“80年代”是图形均衡器风格的 LED 和荧光显示管的点阵文字，“90年代”是 CD 手提音响的单色液晶（灰底黑字，条形仪表；模型不用颜色区分，而用 4 级黑色深浅区分，第 5 个模型起回到相同的深浅），“千禧年”是 2000 年代前半翻盖手机的彩色液晶（粗糙的点阵画，上方的条带中有天线格数（未连接时显示日语的“圏外”，即无信号）、时间和电池标记），“2010年代”是白底上每个轴的细折线图，“2020年代”是深色底上排列的圆角方块，“2030年代”是深色底上每个角色的光之云（类似电子云的外观）。云的形状由该角色最后一次发言的提示词决定。调用结束后，云在几秒内平滑地收缩成核心处的一个点并停止，回到与休息中的角色相同的安静核心。提示词的各个部分朝其来源（角色卡、习得自我认同、深思、对话、记忆、研究的知识、RAG、Lorebook、附件、网页搜索、日程表等 14 种）的方向扩散，量越多越浓，记录后经过的时间越长离核心越远（1 小时、1 天、1 个月、1 年处有淡淡的环），关联越强越亮。角色卡是核心周围的环，不属于任何来源的部分是核心附近的淡雾。总有一个角色以大图显示（未点击角色时为正在说话的角色，没有角色说话时为最后活动的角色），周围显示 14 个方向的名称，旁边显示按功能的 token 数（按排序方式为今天或最近 60 秒）。其他角色以小图显示，只显示合计（指针停在某个角色上时，该角色按功能的数值也会显示在图上）。点击其他角色（或按 Enter、Space）即切换到该角色，其他角色说话时也保持不变。在 2030年代中，调用会“呼吸”。IN 时，提示词的光粒出现在来源的方向和距离处（与云相同的位置）并被吸入核心，新的云在光粒出现处扩散（之前的云在原处淡去）；等待回答期间（无论多久）核心明灭，云持续轻轻摇曳；回答（OUT）传来期间云会起伏，结束后落定为 AI 模型返回的输入 token 数的浓度（非流式的回答只在结束时起伏一次）。回答传来期间，角色的状态行会显示已收到量的估计（out ~N est）。各来源的量也是估计值，根据实际发送给作答模型的提示词计算（切换到较小模型时为该模型用的提示词，长附件为传入的开头部分）；发送的只有种类、量、经过时间和关联强度（不发送正文或名字）。网页搜索的光粒只在收到结果时才飞来（搜索失败或 0 条结果时不出现）。2010年代、2020年代的图表是根据真实调用计算的量，“Most recent”中描绘最近 60 秒，“Tokens today”中描绘最近 60 分钟。AI Model Activity 刚重新启动后，最近 60 秒的图表是空的，只有最近 60 分钟的图表会从调用记录中找回最后 1 小时的调用，各自放回其结束的时刻。在最近 60 秒的线中，调用开始时提示词（IN）立起，回答（OUT）到来之前是表示等待的虚线，开始传来后会一边摇晃一边延续。途中的量是估计值，调用结束后会替换为 AI 模型返回的真实 token 数。估计值只用于此图表，今天的 token 数、CSV 和金额只使用 AI 模型返回的 token 数。时钟在 70、80、90 年代为 12 小时制加 AM／PM，在千禧年和 2010年代、2020年代、2030年代为 24 小时制。更改风格后，回到 AI Model Activity 的标签页或聊天界面时，或再次使用 AI Model Activity 的窗口（例如放在另一个屏幕上的）时就会切换。点击“启动”，会重新加载已打开的 AI Model Activity，并以所选风格显示（放在另一个屏幕上的“新标签页”也一样）。
- **AI Model Activity 的 POWER 图标**：右上角的 × 和连接指示灯是一个 POWER 图标。指示灯的颜色表示连接状态（熄灭：未连接，红色：正在连接，绿色：已连接）。2010年代、2020年代、2030年代的风格没有指示灯，用电源符号的颜色表示连接状态（2010年代为灰色：未连接，橙色：正在连接，绿色：已连接。2020年代只有已连接时为白色，其他时候为淡灰色。2030年代为细的电源符号，只有已连接时明亮，其他时候暗淡。下文的熄灭、红色、绿色，分别指未连接、正在连接、已连接时）。红色或绿色时点击，可以选择与菜单电源按钮相同的“全部退出”“只退出聊天”。熄灭时点击，会启动 AI Model Activity 和设置（Heaven's Door）。“全部退出”之后，AI Model Activity 的标签页仍会保留（待机），点击熄灭的 POWER 图标会启动全部（Akane Chat、角色、AI Model Activity、设置）。AI Model Activity 无法启动时（包括启动后立即停止、90 秒内没有回应时），会回到熄灭状态，可以在同一界面上用 POWER 图标重试。无法启动的程序及其原因，记录在 AI Model Activity 文件夹的 data/log/standby.txt 中。AI Model Activity 的标签页已不在或没有回应时，Windows 请执行 `start-all.cmd`，Linux / macOS 请执行 `start-all.sh`。要关闭聊天界面内的 AI Model Activity，请再次点击菜单中的［AI Model Activity］。连接和时钟显示在右上角的一个显示中（形状随风格而变；80年代为点阵显示，正在连接时文字会滚动）。
- **在 AI Model Activity 中直接选择风格**：顶部“Tokens today / Most recent”开关右侧的下拉菜单“Taste”也可以选择风格；它与“设置”中的风格是同一个设置，在任一处更改，两处都会反映。
- **AI Model Activity 的模型颜色**：每个 AI 模型都用自己的颜色绘制。按“Model colors”即可选择：会打开模型列表，每个模型一种颜色（选择时屏幕上立即变化并马上保存，在任何浏览器中都相同；“Default”恢复由模型 ID 生成的颜色）。“Model colors”在 70年代、80年代、90年代、千禧年 和 2010年代 中位于仪表上方左侧（模型颜色列表之前），在 2020年代 中位于“Models today”卡片的右上角，在 2030年代 中位于角色下方、模型名称列表之前。在 2020年代 和 2030年代 中，按模型的名称（“Models today”中的一行，或角色下方的名称）会在该模型的颜色处打开列表。
- **回复所用的时间（Reply timing）**：在 AI Model Activity 的仪表下方，按角色的每次回复，从新到旧列出 AI 调用的次数、IN 与 OUT 的 token 合计（如有 AI 服务未告知数量的调用，会加上“—”或“ + —”；一次调用中只要有一次未告知，该调用即视为未告知）以及总秒数。点击某一行（最新的一行一开始就是展开的），会以时间轴上的条带和秒数，显示从收到发言到回复结束的各个阶段（排队等待、Speech Intent、RAG 检索、回想、发言、打字、发布等），以及其中的 AI 模型调用（用途、模型、IN 与 OUT 的 token 数）。排队等待会附上在什么之后等待（之前的回复、较晚想起的事等）以及所在的聊天。查看附件的阶段与其他准备同时进行，只有等待它的那部分时间显示为“Waiting for the attachments”。可用来查看时间花在哪里。各阶段和秒数也会以一行 `[ReplyTiming]` 显示在角色的控制台中（未重新读取的 token 数不在那里显示）。对本地 LLM（llama-server）的调用，在服务器告知时，还会显示 IN 中未重新读取而直接使用的 token 数，例如 `IN 12,345 (reused 11,800) / OUT 120`（一次调用中有一次未告知时不显示）。这是 token 的数量，而不是速度本身。比较调整提示词顺序前后的情况时，请在同一对话中把 IN、这个数字和各阶段的秒数一起比较。
- **调整 Reply timing 的高度**：上下拖动仪表与 Reply timing 之间的分隔线（中间的短线；手机上用手指），即可改变 Reply timing 的高度。标题总是可见，滚动的只有下面的行。拖到最下方时会折叠到只剩标题一行（即使已滚动到较早的回复，重新展开时也会回到那个位置），向上可拖到仪表区域只剩一点为止。也可以选中分隔线（Tab），用上下方向键逐步调整，Home 折叠，End 最大。所选高度保存在该浏览器中，下次打开时保持不变。双击分隔线（手机上双击）可恢复原来的高度。
- 启动和停止的结果记录在 `launcher\data\log\launcher-latest.log` 中。
- **在 Linux 上**，所有程序都不带窗口，在后台运行（控制台为各文件夹的 `data/log/console.txt`）。只有在有图形界面的环境中才会自动打开浏览器。没有打开时，请自行打开 `http://127.0.0.1:8010/` 这个地址。电源按钮的“全部退出”、角色和其他界面的启动、Heaven's Door 的“化为书本”“唤醒”、封禁账号和复活，都可以像在 Windows 上一样使用。“从其他系统复制”的文件夹选择，如果桌面上有 zenity 或 kdialog 就使用其对话框，没有则输入文件夹的路径。
- **在 macOS 上**与 Linux 相同，所有程序都在后台运行，没有窗口（控制台在各文件夹的 `data/log/console.txt`），但浏览器会自动打开，选择文件夹和文件的窗口是 Mac 自带的。
- **控制台的日志**：所有系统（Akane Chat、各角色、AI Model Activity、Heaven's Door、“添加角色”、“从其他系统复制”、启动器）都用同样的方式记录到各自文件夹的 `data\log\console.txt` 中（每行带有日期时间。错误带 `[ERROR]`，警告带 `[WARN]`）。启动中途停止时（文件不存在、设置有误等）的错误也会记录。之前 3 次的日志会以 `console1.txt` 等名称保留。
- 显示中的控制台窗口在因错误结束时不会关闭，而是停住（按任意键关闭）。
- 启动器（`start-all.cmd`）不会再次启动已经在运行的程序（`launcher-latest.log` 中为 `RUNNING ... (not started again)`）。是否在运行，是通过各程序从启动后到退出为止一直持有的锁（角色为 `ownership\lock.sqlite`，Akane Chat、AI Model Activity、Heaven's Door、D4C 为 `data\instance\lock.sqlite`）来确认的，因此启动中途的程序也视为正在运行，而即使有别的应用使用同一端口，也不会被视为正在运行。在 Heaven's Door 中打开了编辑界面的角色不会启动，并作为错误记录。即便如此仍被重复启动时，第二个会在 `console.txt` 中留下“已经启动”的警告并立即结束，不影响正在运行的那个。停止（`stop-all.cmd`、“全部退出”）也是根据这个锁中记录的进程号和应用名来确定对象的，因此不会停止使用同一端口的其他应用。启动器启动和停止时的错误，也会显示在设置的“最近的错误”中。
- **关闭所有界面后，10 分钟后会停止**：打开着的每个界面（聊天、设置、Heaven's Door、添加角色、从其他系统复制、AI Model Activity）每 30 秒告诉服务器自己是打开的（在后台标签页中，浏览器可能会把它放慢到大约每分钟一次）。Akane Chat 每分钟检查来自自己的界面和其他正在运行的界面的最后一次通知，10 分钟内没有任何界面通知时，就停止服务器和角色。只要还有一个其他界面打开着，就不会停止。从来没有打开过 Akane Chat 的界面时（例如没有打开浏览器就启动时），这个机制不会让它停止（请用 `stop-all.cmd` 停止）。在角色的编辑中勾选了［关闭界面后仍继续运行］的角色不会停止，会继续自主研究和参与 SNS（由于该角色可能会用到，这台 PC 上的本地服务器也继续运行）。再次使用时，请执行 `start-all.cmd`。
- 所有系统最近的错误，可以在“设置”最下方的“最近的错误”→“显示错误”中统一查看（即使 Akane Chat 没有运行也能查看。显示设置页面的 Heaven's Door 会自己读取日志）（每个系统中不同的错误，按最后发生的顺序，每个系统最多 20 条。用“复制”可以作为文字复制）。相同的错误合并为一条，展开后会显示发生了几次，以及最初和最后发生的日期时间和版本。无论多久以前的错误，在清空列表之前都会显示（读取各程序的 `data/log/errors.txt`）。D4C 以界面的名称（从其他系统复制）显示。
- 旧的错误让新的错误难以看清时，请按“归档并清空”。当时的错误会全部移入带日期时间的归档，列表只显示之后发生的错误（上方显示“错误 N 条（自 <日期时间> 清空以来）”）。归档中的错误再次发生时，会显示清空以来的次数和归档中的次数。归档不会删除，按从新到旧排在列表下方，打开后可像现在的列表一样看到全部，也可以“复制”（位于 `servers\heavens-door\data\error-archive\`）。各程序的日志（`errors.txt`）不会被改写。
- 角色和各界面的控制台窗口默认不显示。想显示时，请把 `launcher\config\settings.json` 的 `consoleWindows` 设为 `"visible"`（`characters`：角色，`screens`：Akane Chat、AI Model Activity、Heaven's Door、“添加角色”、“从其他系统复制”）。无论从启动器、Akane Chat 还是 Heaven's Door 启动，都遵循这个设置。

### Heaven's Door 的“化为书本”和“唤醒”

角色在运行期间无法在 Heaven's Door 中读写。角色列表中的每个角色都会显示状态（运行中／已停止）。

- **化为书本**（人类）：点击后立即（不确认）请求该角色本身停止。角色保存完记忆后停止，之后就可以编辑。正在写的回复和正在整理的记忆（正在等待 AI 模型回答的）会中断后停止，在下次醒来时重新进行。唤醒后，它会读取尚未回答的发言并回答（已写完的回复会先发出再停止）。由于它不在聊天中说任何话就停止，从聊天这边看起来就像突然没有回应了。无法停止时，不会强制结束，而是显示未能停止。停止需要较长时间时，该角色文件夹的 `data\log\console.txt` 中会每 10 秒以 `[Shutdown] still waiting for …` 显示它在等待什么。
- **唤醒**：用该角色的 `start.cmd` 启动。角色直接使用自己 `.env` 中的 API 密钥。打开编辑界面期间无法点击。点击已封禁角色的“唤醒”时，会询问“要复活已封禁的角色吗？”。选择“YES”会复活并启动，选择“NO”则什么都不变（[7. 角色的账号封禁](#7-角色的账号封禁)）。无法确认启动时，会显示该角色日志的位置。
- **维护／重新启动**（AI、仿生人）：停止之前，角色会在自己选择的聊天中，用自己的话留下一句意思是“因为维护要离开一阵子”的话（使用 AI 模型）。无法留下这句话时（Akane Chat 已停止、AI 模型没有回应等）也会执行停止，并显示原因。
  - 唤醒并连接到 Akane Chat 后，会在说要离开的同一个聊天中，用自己的话只留下一次意思是“回来了”的话。那个聊天已不存在，或角色已不是成员时，什么都不说。
- **电子脑义体**：可以在列表的“停止方式”中，按角色选择是化为书本还是维护（默认为化为书本）。选择保存在 `servers\heavens-door\data\stop-styles.json` 中。
- 失败时，除了上面的消息，该角色的那一行也会显示。
- **服务器曾停止时**：有时在 Heaven's Door 的界面保持打开的状态下，只有它的服务器停止了（部署之后等）。界面会在点击“化为书本”“唤醒”之前、每 10 秒、以及回到该标签页时确认服务器的回应。如果已停止，会在界面最上方显示“正在重新启动”，请求 Akane Chat 启动，并从重新启动后的服务器重新加载页面（不会询问）。服务器停止期间点击的操作并没有执行，请确认状态后再点击一次。Akane Chat 也停止时，会显示相应的提示，等 Akane Chat 启动后再重新启动。
  - “添加角色”和“从其他系统复制”的界面也一样。添加角色中有正在输入的内容，或复制预览中有已选择的内容时，不重新加载页面，保持原样。
  - 用界面自己的 × 按钮退出时，即使标签页仍然打开，也不会重新启动。
  - 在停止全部程序期间（AI Model Activity 的 POWER 图标、菜单中的“全部退出”、`stop-all`、更新），服务器停止后也不会重新启动。页面最上方会显示“正在停止全部程序，因此不会重新启动…的服务器。”。

---

## 5. 添加角色

点击 Akane Chat 菜单（☰）中“角色（AI）”的［＋添加］，或“设置”→“角色”的［＋添加］，“添加角色”的界面（Heaven's Door 的 `/create/`）会叠加在聊天界面上方打开。两者是同一个界面，可以填写性别·种类和出生日期、“认知·记忆”、“高级设置”以及 AI 模型的［高级设置］（从菜单打开时也会显示 AI 模型的［高级设置］）。它与角色的［编辑］排列相同，不同之处在于可以选择性别·种类和出生日期（［编辑］中只显示），以及按钮的名称（［添加］、［从角色卡创建］）。

- 从上到下依次为：［从角色卡创建］［更改图像］［导出］（名字之前的一行。选择后还会出现［移除角色卡］［移除图像］），名字（必填）｜性别·种类（Prosthetic 则为电子脑化前的性别）｜出生日期（一行），参与 SNS／论坛，AI 模型（必填。最初为“默认 AI 模型”），简介，所选图像的预览（裁剪为 2:3）和角色卡的状态。
- 用“从角色卡创建”选择角色卡（PNG、CHARX、JSON）后，会填入名字和简介（如果是 Yaori 的角色卡，还会填入出生日期、种类和 AI 模型）。卡中的性格和开场白也会一起使用。用“移除角色卡”即可停用该卡。
- 参与 SNS／论坛与“编辑”一样，可以用［设置］填入连接目标，并选择［连接］。会在创建角色后设置到新角色上（［确认连接］在角色创建后可以在“编辑”中使用）。该角色能否发帖的显示也与“编辑”一样（会随性别·种类和“面向日本国内的服务”的标记而变化）。
- ［导出］会用当前输入的内容导出角色卡（PNG）（填入名字后即可点击）。
- 点击［添加］后，会创建新角色并注册到 Akane Chat。之后最多等待 3 分钟让角色连接到 Akane Chat，连接后“添加角色”的界面会关闭。无法创建时会显示原因，什么都不会改变。
  - 显示“已注册，但尚未连接”时（启动花了较长时间、启动失败），角色已经创建了。请不要再创建同一个角色，而是查看角色列表和该角色启动的日志。
  - 显示“Akane Chat 没有响应，无法确认是否已注册”时，角色的文件夹会被保留。请确认 Akane Chat 正在运行，然后查看角色列表。如果列表中没有，下次添加或克隆角色时，残留的文件夹会被清理。
- 在“编辑”中，可以用同一位置的［读取角色卡］读取角色卡。会填入名字和简介，点击［保存］后还会写入角色卡的性格、开场白和图像（性别·种类、出生日期和其他设置不变）。AI 模型的［高级设置］也在［编辑］中（菜单的［编辑］也如此）。
- 在这里没有填写的设置会使用默认值。创建后，可以在角色的［编辑］或 Heaven's Door 的编辑界面中更改。
- 负责创建的是在后台运行的 Heaven's Door 的“添加角色”（是 Heaven's Door 的一部分。包含全部项目的界面为 `http://127.0.0.1:8012/create/`）。Heaven's Door 在需要时会自动启动，如果没有打开它的界面，完成后会停止。

点击 Akane Chat 菜单（☰）中“角色（AI）”的［＋添加］，或“设置”→“角色”的［＋添加］，会显示“为新角色注入生命”，并打开带有全部项目的“添加角色”界面（Heaven's Door 没有运行时会先启动它）。Heaven's Door 的角色列表中没有创建角色的按钮。下面是这个界面的说明。

- 这个界面中也有 **［参与 SNS／论坛］**（在性别·种类的说明下方）和角色卡的 **［导出］**（在名字之前，与［从角色卡创建］［更改图像］同一行）。参与 SNS／论坛与 Akane Chat 的“＋添加”一样，可以用［设置］填入连接目标，并选择［连接］。填入的设置会一起写入新角色的 `.env`，从角色首次启动起使用（不选择［连接］时，只写入设置而不连接。［确认连接］在角色启动后可以在 Akane Chat 的“编辑”中使用）。［导出］会用当前输入的内容（所选的图像；没有时为已读取的角色卡的图像；仍没有时为默认图像）导出角色卡（PNG）（填入名字后即可点击）。

### 界面的排列

“添加角色”的创建界面和 Heaven's Door 的编辑界面，排列相同（Akane Chat 的“编辑”为名字、AI 模型、简介、角色图像，以及“认知·记忆”“高级设置”。[6. 编辑角色](#6-编辑角色)）。
每个项目都按“标题 → 说明 → 输入栏”的顺序显示。必填的项目（名字和 AI 模型）带有红色的 *。
说明只有在勾选界面右上角（Akane Chat 和 Heaven's Door 的编辑界面中，也在该标题旁边）的“显示说明”时才显示（默认为 OFF。是三个界面共用的设置，保存在 Akane Chat 中）。“添加角色”中没有语言的选择。界面的语言为在“设置”的“界面设置”中选择的语言（[10. 语言和时区](#10-语言与时区)）。Heaven's Door 编辑界面标题旁的“显示说明”，可以在编辑界面打开的状态下更改。编辑界面中没有语言的选择（因为容易与角色说的语言混淆。界面的语言在“设置”的“界面设置”中选择）。提醒无法恢复的注释（从未设置改定的种类等）和状态的显示，即使为 OFF 也会显示。

1. 名字之前的一行：［从角色卡创建］［更改图像］［导出］（Heaven's Door 的编辑界面中为［读取角色卡］［更改图像］［导出］）。其下的一行：名字 ｜ 性别·种类 ｜ 出生日期（不显示角色 ID）。性别·种类的说明在其下方。再往下是［参与 SNS／论坛］
2. AI 模型（全宽）：说明在选择栏的上方；AI 模型的备用顺序、Aux 模型的备用顺序、Embedding 模型（该 AI 模型的）、查找 API 密钥的顺序（[API 密钥的设置](#设置-api-密钥)）在选择栏的下方。用选择栏右侧的 **[高级设置]**，可以更改该 AI 模型的细节设置（包括 Aux 模型的[高级设置]）和最下方的 Embedding 模型。在“添加角色”中，保存的设置会在创建时一起交给角色，从角色首次启动起使用（模板的设置不变）
3. 简介（卡的 description）：标题、改写卡中哪一项的说明、输入栏
4. 所选图像（仅“添加角色”）：在简介下方显示所选图像的预览（裁剪为 2:3）和角色卡的状态。Heaven's Door 的编辑界面中没有这一栏，［更改图像］在界面左下方也有
5. “认知·记忆”框（按下面 19 项的编号顺序：习得自我认同、兴趣关注、“在群聊中由轻量模型（Aux 模型）判断是否需要发言”、“悬停时显示兴趣关注和习得自我认同”、短期记忆、检索增强（RAG / Lorebook。种类为 AI、Synthetic 的角色）、情景记忆、程序性记忆（未实现。灰色的行）、长期记忆、“自主研究”（勾选后，其设置会缩进显示。种类为 AI 的角色无法勾选）、研究记忆、完全记忆、记忆衰减（无设置。写明什么会变淡的灰色的行）、外部记忆、脑内会议）
6. “高级设置”框（打字速度、性格、开场白、“使用 system_prompt”“使用 post_history_instructions”。Heaven's Door 中还有克隆）

AI 模型的说明（选择栏上方）：

- “AI 模型主要用于对话和思考。角色的内心活动（整理记忆、判断是否发言等）使用与 AI 模型同一服务商的 Aux 模型。回忆对话记忆和研究记忆的搜索使用 Embedding 模型。Embedding 模型按 AI 模型决定，未选择时使用默认值（同一公司的 1536 维模型；没有时使用已登录的本地 LLM；仍没有时使用有 API 密钥的公司的模型）。可以在［高级设置］中重新选择。”
- “设置多个服务商的 API 密钥后，发生错误时会跨服务商切换到备用模型。”

在“认知·记忆”框中：

- 记忆与认知的名称为以下 19 项。在日语界面中，名称后面会用（）附上英语。框中有行的项目按此编号顺序排列。7 程序性记忆尚未实现，因此会以灰色、无法操作的行显示“尚未实现（目前不起任何作用）。”13 记忆衰减没有设置（由角色的种类决定），因此也是同样灰色、无法操作的行，说明什么会变淡（两者即使“显示说明”为 OFF 也会显示）。

| 编号 | 名称 | 说明 |
|---|---|---|
| 1 | 属性设定（Character Card） | 角色的基本设定（编辑界面上方的栏） |
| 2 | 习得自我认同（Acquired Identity） | 后来获得的自我认识、角色定位和宿命 |
| 3 | 兴趣关注（Active Context Domain） | 把当前在意的话题整理成 7±2 条 |
| 4 | 短期记忆（Live conversation / Current Chat） | 最近的发言 |
| 5 | 检索增强（RAG / Lorebook） | 每次都放入资料，或根据话题查找后放入 |
| 6 | 情景记忆（Recent Episodic Memory） | 把发生的事整理成情景的记忆 |
| 7 | 程序性记忆（Procedural memory） | 未实现 |
| 8 | 长期记忆（Long-term Memory） | 在睡眠期间巩固记忆 |
| 9 | 自主研究（Autonomous Research） | 醒着的时候，自己调查在意的事 |
| 10 | 研究记忆（Semantic Knowledge） | 通过自主研究记住的东西 |
| 11 | 完全记忆（Direct Chat Archive） | 聊天记录的全文搜索 |
| 12 | 记忆想起（Unified Recall / Deliberate Recall） | 查找记忆（模糊、意义、关键词）。框中没有对应的行 |
| 13 | 记忆衰减（Memory decay / Unintentional forgetting） | 自动浮现的记忆的顺位随未被想起的天数而变淡（仅 Human・Prosthetic；无设置；记忆不会被删除，搜索就能找到） |
| 14 | 外部记忆（Web Search） | 在需要时查网页、打开聊天中的链接 |
| 15 | 日程表（Schedule / Reminder） | 在预定的时间提醒写在日程中的事。框中没有对应的行 |
| 16 | 自主发言（Speech Intent / Speak） | 判断是否发言并发言、记住沉默的理由等。框中没有对应的行 |
| 17 | 概念地图（Concept Map） | 人、概念、价值观及与之相关的记忆的地图。框中没有对应的行 |
| 18 | 认知结构（Cognitive structure / Gestalt） | 从经验中形成看法，了解自己的立场和角色定位。框中没有对应的行 |
| 19 | 脑内会议（Deliberation） | 需要慎重思考时，在心中召集商量对象开会 |

- **Active Context 的话题与随场景切换**：角色自己按话题整理兴趣，并为每个话题取一个简短的名字（怎么命名、怎么整理由角色决定）。回复前判断“现在发生了什么”时，角色也会说出在这个场景中心里最靠前的话题。场景改变、另一个话题来到前面时，这个话题的兴趣和与之相关的获得自我认知（按语境选择的部分）会一起来到前面。其他话题的兴趣不会消失，留在后面；回到之前的场景时会恢复原样。核心的获得自我认知不随场景改变。角色归入当前话题的记忆，无论有多少，即使已离开兴趣，也会全部回到候选中。用角色的 Aux 模型评估兴趣时（1〜18 条，Recent Episodic Memory 开启），交给 Aux 模型的候选最多为兴趣条数的 2 倍（最多 18 条）：激活度高的候选先进入，最多到兴趣条数，剩下的位置由当前话题的记忆填入，激活度低的也包括在内，所以角色也可以选择它们（是否选择由角色决定）。激活度高的候选与兴趣条数一样多时，当前话题的记忆最多只能进入候选上限减去兴趣条数的数量（兴趣为 18 条时不能进入）。在 Heaven's Door 中，“认知·记忆”里 Active Context 旁的［查看话题］可按话题查看当前兴趣中的项数、归入的项目数及项目的文字（仅查看）。当看场景的看法本身明显改变时（角色的某一种看法占了它看这个场景的一半以上），角色会把整套兴趣关注收到之前那种看法的一侧（在意程度保持不变），并把新看法一侧的那一套提到前面；从之前场景带过来的内容不会跟过来。回到曾经有过的看法时，收在那里的那一套会立刻回来。在第一次出现的看法中，构成该看法的概念地图上的点所挂着的记忆会进入候选。按语境选择的获得自我认知也会随这次切换一起替换：角色会为每一种看法记住处于那种看法时摆在前面的获得自我认知，回到之前待过的看法时，它们会最先来到前面。在第一次进入的看法中，会选择与话题和对话相符的。核心的获得自我认知不会替换，获得自我认知本身（确信度、中心度和依据）也不会被改写。
- **预想与重新看待场景**：在回复之前判断“现在发生了什么”时，角色也可以说出它认为接下来会发生的事（对方会如何理解、接下来会发生什么）。说不说由角色自己决定。说出的预想会在对方做出反应之前与回复一起保留。夜里（3:00），角色自己将预想与之后在同一聊天中接着出现的发言对照，判断是“如预想”“不同”还是“还不清楚”。对照的只是那次回复之后紧接着的最多 10 条发言（角色自己的下一条发言也计算在内；之后的谈话视为另一个场景，不看）。还没有其他人（USER 或其他角色）说任何话的预想不对照，等到下一个夜里（自己的下一条发言不算对预想的反应）。“还不清楚”的预想会在接着的发言增加了的夜里再对照一次，过了 10 条仍不清楚时，就保持原样。如预想的预想会加强当时对事物的看法（每晚每种看法 1 次）。加强了的看法会更多地融入之后的回复。不同的预想会连同当时对事物的看法一起交给角色，由角色自己决定是改变对该场景的看法还是保持原样。看法不会因为不同的预想而减弱。还不清楚的预想会保留，不改变看法。预想无论准不准都不会被删除，看法也不会被删除，包括较弱的看法。
- **按对方区分的看待方式**：场景的看待方式中，包含对方立场（如“亲密的朋友”）的，按每个人分别形成。即使有两位立场相同的人，对各自的回复也会形成各自的看待方式，只混入对那个人的回复（与某人的经历不会混入对别人的回复）。预想应验而增强、落空而重新审视的，也都是与那个人的看待方式。不包含对方立场的场景看待方式，会混入对任何人的回复。
- **自主研究**由勾选了“自主研究”的角色进行。种类为 AI 的角色无法勾选。研究记忆即使不勾选也可以查看和编辑。
- 自主研究的开始阈值、间隔、时间（Synthetic 则为可以不受时间段限制进行研究的说明），只在勾选“自主研究”期间显示。取消勾选而隐藏期间，填入的值也会保留。
- “自主研究的间隔（分钟）”是指自主研究的一轮（从角色开始研究到以“今天就到这里”告一段落）与下一轮之间的间隔。一轮之中的 AI 调用会连续进行。中途停止的情况是陷入原地打转时（重复同样的内容、一轮超过 200 步等。见下面的“原地打转的停止”）。下一轮在最后一次调用之后隔开间隔再开始。为 1〜120 的整数，默认 30 分钟（未设置的角色也是 30 分钟）。说明：“缩短间隔可以推进研究，但请注意 API 使用费。” 更改会立即生效，正在进行的研究会暂时停下，再按新的间隔继续。AI 种类没有此项。也会以只读方式显示在角色的认知状态（诊断）中，研究的日志中会显示间隔（interval=…m）和下一次可以调用的时间。
- 较长的网页会被分割，每个部分用一次 AI 调用来读取。每个部分的大小，是角色的 AI 模型（及备用模型）能安全读取的量：从最小上下文窗口的约 80% 中，减去指示的部分（约 4,000）和回答的余量（最小的 max_tokens）后的量（不小于 24,000 字，最多 200,000 字。模型的大小不明时为 24,000 字）。上下文窗口较小的模型（随附的本地模型等）为 24,000 字。研究中途停止时（对话开始而让出研究等），下一次会从停下的地方继续：同一页面的下一个部分，以及还没有读的页面。已经读完的页面不会再次获取或重读。同一部分连续失败 3 次时会跳过该部分（该页面按失败处理），以免研究一直停着。研究的日志（[ResearchIngestion]）中会显示页码、部分 i/n 和部分的大小。
- 时间在一个名为“自主研究的开始和结束时间”的标题下有说明，其下方横向排列着开始时间和结束时间的输入栏。
- 兴趣关注和短期记忆是用条数而不是开关来决定的项目，因此标题前有一个已勾选（无法更改）的复选框（条数设为 0 则不使用）。
- 短期记忆的标题下方有说明（把最近的对话按指定的条数作为短期的记忆保留。条数少则注意力更集中，条数多则能记住更多事），其下方是数字的输入栏。
- 种类为 Human、Prosthetic 且长期记忆为开启的角色，睡眠时短期记忆会被分段：夜间长期记忆的整理顺利完成后，到那时为止的对话（以及 USER 附加的图像）会从短期记忆中移出，改为从情景记忆、长期记忆和完全记忆中回忆。整理期间收到的发言会留在短期记忆中。整理失败时不分段。AI、Synthetic 以及长期记忆为关闭的角色不分段。对话的记录不会消失。
- 情景记忆、长期记忆、完全记忆的勾选项各占一行，说明紧接着显示在各自的下方。
  - 情景记忆：把发生的事整理成情景，跨聊天也更容易回忆起来。放入对话的是最近 36 小时的情景，以及更早的情景中与当前话题相符的部分（与长期记忆一样，通过词语和 Embedding 模型的语义相近度来查找。Embedding 在夜间生成）。整理好的情景不会删除，会一直保留。长期记忆以这些情景为前提，因此把长期记忆设为 ON 时情景记忆也会变为 ON，把情景记忆设为 OFF 时长期记忆也会变为 OFF。情景的整理会使用 Aux 模型，请注意 API 使用费。
  - 对于长期记忆也为 ON 的角色，在因夜间 PC 关机等原因导致向长期记忆的导入延迟的日子里，尚未导入的情景即使超过 36 小时也会继续放入对话（最多 7 天）。导入完成后恢复为 36 小时。
  - 长期记忆：每晚从情景记忆的情景中，整理出事件、约定、关系变化等的摘要记忆，并同时按话题的意思与词语搜索来回想（今天的对话要在夜间整理后才会加入）。以情景记忆的情景为前提，因此开启后情景记忆也会开启。用 Aux 模型整理记忆，也会使用 Embedding 模型，请注意 API 使用费。夜间的整理会从情景记忆的情景生成长期记忆（还没有成为情景的对话，会先整理成情景。只有一条的发言或无法整理的发言则直接使用）。OFF 期间，既不会从长期记忆中回忆，也不会进行夜间的记忆整理。改回 ON 后，下一个夜晚会把 OFF 期间的对话也一起整理（OFF 时间较长时，整理需要好几个夜晚，并产生相应的 Aux 模型使用费）。
  - 长期记忆或完全记忆为 ON 的角色，会自己思考“想回忆什么”并去查找（有意想起）。除了从对话中自动浮现的记忆，角色试图回忆的记忆会先交给它。研究记忆为 ON 的角色，在按语义回忆时也会查找研究记忆（通过自主研究等记住的知识），找到的知识也会连同出处先交给它（查找词语本身时，不查找研究记忆）。即使是找到的知识，因输入量的上限而放不进去的，也会连同出处、确信度和角色的解释整个去掉（不会只放一部分）。这时会告诉角色“没有放进去”，而不会告诉它已经想起来了。从对话中自动浮现的记忆在后台查找，不会让回复等待（回复使用到那时为止找到的记忆）。有意想起的搜索有时会等待可用的 Embedding 模型回答。即便如此，查找以及选择是否查看之前贴出的图片或文件，都与写回复同时进行。回复不等它们就开始写。开始写之前找到的会放进回复；之后才找到时，由角色决定是否补充。找不到时，它不会编造，有时会说“想不起来”。每次回复会多调用一次 Aux 模型。
    - 长期记忆每次都用下面 3 种查找方式查找，并按名次合并找到的结果。3 种方式的使用条件各自不同。(1) 按语义相近度查找的 Embedding 模型（稠密向量），在有 Embedding 模型时使用。还没有该模型向量的记忆，用其他方式找到。无法生成查询的向量时（服务器没有回应等），只去掉该模型。(2) 按每个词的权重查找的 BGE-M3 sparse（稀疏向量），在 Embedding 模型列表中使用 BGE-M3 sparse 且记忆中有其权重时使用。Embedding 模型无法使用时，只要满足这个条件，BGE-M3 sparse 也会查找。(3) 通过比对文字查找的关键词搜索（BM25），无条件每次都使用。Embedding 模型和 BGE-M3 sparse 都无法使用时，只用关键词搜索查找。没有选择用法的下拉菜单。关键词搜索不产生 API 费用。它按 3 个字一组来比对文字，因此只用日语中两个字的词（如「記憶」）是找不到的。
  - 想回忆“第一次……”“上一次……是什么时候”这类最初或最后的事时，角色会把找到的内容按时间顺序排列来查找（即使是发生过很多次的事，也能追溯到最早的对话）。回忆时也会一并查找换一种说法的词（亲吻、亲亲、接吻等）。长期记忆中，第一次发生的事会明确记为“第一次”，几乎每天重复的事不会每次都记，而是整理为习惯。
  - 用词语查找最初或最后的事时，会把找到的位置按“事件”（没有间隔、连续进行的一段对话）合并为一处，最多回忆 3 个事件。仅仅把那件事当作话题的对话不会占满命中结果，能追溯到真正发生的时候。角色会被告知最早的那条有可能只是提到了这个话题，并根据前后的发言判断到底发生了什么。
  - “用词语”查找时不查找的，只有角色现在能看到的发言，以及情景记忆（最近发生的事的记忆）现在正在想起的发言（情景记忆中最早的那一段，也会用词语查找）。不按时间划分。情景记忆为 OFF 的角色（新角色的默认值），会查找现在能看到的发言以外的全部内容。
  - 找到的发言非常长、放不进能回忆的量时，会把词语周围再截短后放入（不会整条去掉）。
  - 角色自己写的长文和代码块（写关于自己的事、约定、做出来的东西、起的名字）也会留在长期记忆中。
  - 如果新的对话表明之前记住的事情已经改变或是错误的，夜间整理会把新的记忆作为现在的看法。之前的记忆不会被删除，而是保留下来。角色想起这件事时，会连同现在的看法一起想起“以前是这样想的”（从何时到何时，是事情变了还是当初弄错了）。不会只想起之前的记忆。如果对话无法说明哪一个正确，两者都作为现在的记忆保留，想起其中一个时，角色也能知道它与另一个记忆相互矛盾。持有之前的理解期间角色说出的预想中，落空的（预想和实际发生的事）以及应验的数量，也会和之前的理解一起想起。之前的理解无论在想起的记忆一节还是在 Active Context 中，都会和现在的理解一起出现。长期记忆和 Direct Chat Archive 都开启、用现在记忆的原始发言代替摘要想起时，之前的理解及其预想也会保留（只有摘要的文字换成原始发言）。现在的记忆因输入量上限而放不进去时，之前的理解也不会放入。
  - 类型为 Human・Prosthetic 的角色，随着时间流逝，记忆会越来越不容易浮现（记忆衰减）。变淡的只有从对话中自动浮现的长期记忆（想起的记忆一节与兴趣关心）的顺位。顺位从该记忆的事情发生时，或从该记忆最后一次用于回复时（想起并用上、因对方的话而浮现、自己努力回想时找到）起，取较晚者，每天 × 0.99 变淡（约 69 天减半，半年约剩六分之一，一年约 3%）。例如，与话题最契合的半年前的记忆，会排在今天对话中稍微契合的记忆之后。昨天也聊到的记忆从昨天算起，几乎没有变淡（× 0.99）。记忆不会被删除，也不会从可浮现的候选中被排除（其他候选少时仍会浮现）。角色自己努力回想时（Deliberate Recall）和因对话中少见的词而浮现的记忆（关键词想起）不会变淡，无论多旧都和以前一样能找到，并优先给出。Synthetic 和 AI 角色不会变淡。没有设置。
  - 角色自己决定要“用词语”（当时说过的原话）还是“用意义”（说的是什么事）来回忆，知道的话还会写上“什么时候”。“用词语”查找时，不经过长期记忆，而是直接从完全记忆的所有对话中查找包含该词语的发言，并把找到的发言连同前后一起最先回忆起来（较长的发言会截取词语周围的部分）。角色现在能看到的发言不查找。找不到时，会告诉角色“没有找到”，不会用附近的发言来代替。
  - 完全记忆：“从这个角色参与过的所有聊天的发言中，不经摘要、原样地，找出含有与当前对话相同词语的部分来回想（跨聊天，也包括今天的发言）。长期记忆也开启时，会在输入容得下的范围内，用所回想记忆的原始发言代替其摘要。查找记录本身不使用 AI 模型，但角色自己构思要查找的词语时会调用 Aux 模型。发言的输入会随回想的量增加。当前已看到的最近对话不会重复放入。”
  - 长期记忆和完全记忆都开启时，完全记忆会先用长期记忆所想起记忆的原始发言（该记忆所依据的发言）代替其摘要来回忆：角色努力去想起的记忆取全部依据发言，自己浮现的记忆取其依据发言中与当前对话最接近的最多 3 条（按每个记忆计）。然后在剩余余量的范围内，用当前对话中的词语自己也去查找过去的对话（没有整理进长期记忆的对话，只要词语相符也能回忆起来）。找不到原始发言或放不进输入的记忆，其长期记忆中的文字会重新成为候选，在放得下的范围内回忆（也放不下时，就不回忆该记忆）。
- 长期记忆的整理在每天 3 点以后、对话中断 60 分钟以上时进行。每个角色的开始时间会错开 0〜29 分钟，因此不会所有角色同时调用 AI。
- 习得自我认同和研究记忆可以通过取消勾选来关闭（最初为开启）。想减少 AI 调用时使用。关闭研究记忆后，在对话中不会再回忆起学到的知识，也不会为此调用 Embedding 模型（是否研究由“自主研究”决定）。关闭习得自我认同后，在整理长期记忆时不会生成习得自我认同，发言中也不会使用。两者现有的内容都不会消失，改回开启后会再次使用。
- “在群聊中由轻量模型（Aux 模型）判断是否需要发言”（最初为开启）：开启时，在群聊中由 Aux 模型（Speech Intent）先按对话的轻重决定是否发言以及回答方式（闲聊由 Aux 模型撰写，需要谨慎的内容由 AI 模型撰写，深思后的回答在脑内会议之后由深思模型撰写）。取消勾选后，与单独聊天一样，不经过 Speech Intent，由角色当场决定“是否发言”和回答方式并直接回答（Aux 模型与 AI 模型不同时，与单独聊天一样由 Aux 模型选择回答方式，闲聊由它直接回答；相同时，普通的回答由 AI 模型一次写出；选择深思时，会增加商议和最终回答的调用）：省掉的只是事先决定是否发言的那次调用，只快这么多；整体时间取决于回答方式和模型。此时，如果角色模型的最大上下文大小为 131,072 token 以上，还会一并查看其他聊天中等待自己回应的新发言，并可以选择到那边去说话。比这更小的模型（随附的本地 LLM 为 32,768）只回答眼前的聊天。种类为 AI 时也可以使用。
- 在 Heaven's Door 中，完全记忆标题的右侧有“编辑”，长期记忆标题的右侧有“记忆巩固”和“查看”，习得自我认同和研究记忆标题的右侧有“编辑”（[完全记忆的编辑](#编辑完全记忆)、[长期记忆的查看，研究记忆和习得自我认同的编辑](#查看长期记忆编辑研究记忆和习得自我认同)）。
- 种类为 AI 的角色不使用兴趣关注、习得自我认同、情景记忆、长期记忆、自主研究和研究记忆。完全记忆可以开启／关闭（最初为开启）。AI 的编辑界面中不显示习得自我认同和研究记忆（以及“编辑”）。
- 勾选外部记忆时，角色发言时会根据需要搜索 Web，并打开、阅读聊天中写出的链接（网页、PDF、图片）。自主研究也需要此勾选。取消勾选后，既不搜索也不打开链接，也不进行自主研究。附加到聊天的文件，无论是否勾选都会读取。勾选下方会显示说明同样内容的文字。
- 勾选外部记忆后，如果角色的 AI 模型可以接收搜索次数（Anthropic Claude、本地 LLM、路由器的模型、Mistral AI、DeepSeek、Moonshot AI Kimi），其下方会出现“每次发言的搜索次数”栏。最初为 4，可以改为 1 到 20 的整数。其他 AI 服务（OpenAI ChatGPT、Google Gemini、SpaceXAI、Meta Model API、Sakana.AI）由提供商自己决定搜索次数，因此不会出现此栏。取消勾选时也不会出现。更换 AI 模型后，此栏的出现与消失也会随之改变。在此栏未显示时保存，次数保持不变。当更多搜索结果放不进 AI 模型的上下文时，即使还有剩余次数也会在此停止搜索，角色用已找到的内容回答（Claude 以外、由角色自己搜索的模型）。只计算拿到了结果的搜索。连不上搜索服务、以错误结束或什么也没找到的搜索不计入，角色可以继续搜索。但在一次发言中这样的搜索达到 2 次后，搜索就到此为止，角色在所知范围内回答（Claude 以外、由角色自己搜索的模型）。

### 填写的项目

| 项目 | 内容 |
|---|---|
| ID | 不显示，也不需要填写。创建时自动分配（例：`chara-3f9a1c`）。之后无法更改，也会成为角色的文件夹名 |
| 名字 | 显示名 |
| 出生日期 | 可选。不填写时不计算年龄，不会向角色传递任何有关年龄的信息（也不会传递“不知道”这一点） |
| 性别·种类 | 未设置（默认）、男、女、🌈（多元）、AI、Prosthetic（电子脑义体）、Synthetic（仿生人）。**未设置**按人类（Human）处理。创建后可在 Heaven's Door 中把未设置**一次性**设为男、女、🌈（设定后无法恢复为未设置，之后按下面的规则）。其他种类**只能在这里选择一次。** 之后能更改的内容见[种类的区别](#种类的区别)的表格（[6. 编辑角色](#6-编辑角色)） |
| 电子脑化前的性别 | 仅在种类为 Prosthetic 时（从 Prosthetic 改为 Synthetic 的角色会作为履历保留，不显示在界面上） |
| AI 模型 | 列表中只显示可用的模型（已填入 API 密钥、且未禁用的服务商的模型）。初始值为“设置”中的[默认 AI 模型](#默认-ai-模型)（为“自动”时或无法使用时，为拥有 API 密钥的第一个服务商的默认模型）。选择栏上方显示跨 AI 模型和服务商的备用说明，选择栏下方显示 AI 模型的备用顺序、Aux 模型的备用顺序、Embedding 模型（该 AI 模型的）和查找 API 密钥的顺序。没有可用的模型时，会提示确认 API 密钥和已禁用的服务商（`models.json` 的 `disabledProviders`） |
| 认知·记忆 | 与 Heaven's Door 的“认知·记忆”的项目和排列相同（按 19 项的编号顺序：习得自我认同、“兴趣关注”、“在群聊中由轻量模型（Aux 模型）判断是否需要发言”、“悬停时显示兴趣关注和习得自我认同”、短期记忆、情景记忆、程序性记忆（未实现）、长期记忆、自主研究、研究记忆、完全记忆、记忆衰减（无设置）、外部记忆（Web Search）、脑内会议等）。每种种类的范围和显示也相同，更改种类后会按该种类的规则重新设置。初始值为新角色的默认值（情景记忆、长期记忆、自主研究为 OFF，完全记忆和网页搜索为 ON。种类为 AI 时完全记忆也为 ON）。自主研究的开始阈值以 0.05 为单位。数值会被限制在范围内（大于最大值的变为最大值，小于最小值的变为最小值，不会报错） |
| 高级设置 | 打字速度、性格、开场白、“使用 system_prompt”“使用 post_history_instructions”。克隆在 Heaven's Door 中进行 |
| 悬停时显示兴趣关注和习得自我认同 | 位于“认知·记忆”中“在群聊中由轻量模型（Aux 模型）判断是否需要发言”的正下方。默认为 OFF。参见 [9. 聊天界面](#9-聊天界面) |
| 打字速度 | 仅限人类类型（未设置、男、女、🌈）。在聊天中书写的速度，每字 0〜1 秒（以 0.05 为单位，默认 0.1 秒，0 = 一次全部显示。其他种类不显示） |
| 使用 system_prompt / 使用 post_history_instructions | 是否使用卡中的 `system_prompt` / `post_history_instructions`（默认为 OFF）。勾选后会显示正文的输入栏。在这里编辑的正文会写入新角色的卡中 |
| 图像 | 用“更改图像”选择图像，并按纵横 2:3 裁剪要显示的范围。裁剪的部分会成为保持原图像素的 PNG（仅在超过 14 MB 时缩小）。裁剪后的图像每边最多 8192 px。超过时，点击［添加］会被拒绝，并显示图像的实际大小和上限（请缩小裁剪范围，或选择较小的图像）。用“移除图像”取消选择。未选择图像时，使用已读取的角色卡的图像，没有卡时使用默认图像 |
| 简介·性格·开场白 | 可选。简介是卡的 description。之后可以在“编辑”中更改 |

用“从角色卡创建”可以读取 SillyTavern、RisuAI 和 Yaori 的角色卡（PNG、CHARX、JSON）。
也可以选择 CHARX（V3）和 JSON（V3、V2）的角色卡。CHARX 和 JSON 卡中若含有主图标的图像本身（CHARX 中的文件、data URL），它就会成为角色的图像；若没有（只有 URL、没有图标等），则使用默认图像，URL 形式的图标会原样保留在角色的卡中（不会去获取图像）。卡中的其他图像（表情、背景等）会保留在角色的卡中：可以在 Heaven's Door 编辑界面的［卡片信息］中查看，角色也可以在聊天中把它们作为自己的图像（例如表情）展示。
选择 Yaori 的角色卡时，出生日期、种类、AI 模型（仅在这里可以选择时）、认知与记忆、网页搜索、在 Akane Chat 中的显示，以及是否使用 system_prompt / post_history_instructions 也会填入输入栏（ID、API 密钥的变量名、克隆来源的记录不会继承）。卡中没有的设置为新角色的默认值（例如没有自主研究的设置时为 OFF）。
SillyTavern、RisuAI 的卡，这些项目保持新角色的初始值。读取没有写明种类的卡（SillyTavern、RisuAI 的卡，以及没有种类的 Yaori 卡）时，种类为“未设置”。无论哪种，在点击［添加］之前都可以自由更改，输入栏中的内容会被原样使用。
创建后可以在 Heaven's Door 中更改。

表情图片不是必需的。只要有一张清楚的脸部图片作为基准，角色就能按当时的心情画出自己。这样更自然，表情的范围也更广。角色卡里有表情图片的好处只在以下情况：
- 想保住这个角色特有的表情时：露出虎牙的笑法、独特的哭脸等，只凭一张脸部图片，AI 会用想象补足，所以每次都容易有些不同。有样本就更容易贴近（角色可以以卡片的图片为样本来画）。
- 速度与费用：直接展示卡片的图片，不用等待生成，也不产生费用。适合简短的回应。
- 不使用图片生成时：即使没有设置图像模型，也能直接展示卡片的图片来表现表情。

注意：角色要以卡片的图片为样本画出新的图，需要设置图像模型（绘图的 AI 模型）。只是直接展示卡片的图片，则不需要设置。

反过来，样本太多时，画面可能被画风或发型的细小差别带偏，表情也可能变得千篇一律。若要放进角色卡，笑脸、生气、哭脸等最能体现角色特点的 2～3 张就够了。

读取角色卡的表情图片，主要是为了不丢弃、而是利用为其他软件制作的角色卡里的图片。不需要为自己的角色重新准备。

> **关于卡正文中的 `{{user}}`（`<USER>`）**：在任何聊天中，这个宏都会成为创建该角色的 USER（制作人。[USER 与聊天的成员](#user-与聊天的成员)）的名字。不会因交谈对象或聊天而变化。不推荐使用 `{{user}}`。请在卡中直接写对方的名字，或用文字描述关系（例：“和哥哥○○关系很好”）。

点击［添加］后，会自动进行以下操作。

1. “添加角色”复制 IC-Source，创建 `independent-characters\<角色ID>\`。
2. 分配空闲的端口（从 8021 到 8079 依次）和该角色专用的认证令牌。API 密钥只使用在菜单中保存的 API 密钥（在菜单中删除的 API 密钥不会继承）。
3. Akane Chat 注册并启动角色（Akane Chat 需要处于启动状态。未启动时什么都不会创建）。角色首次启动时，会根据填写的内容**自己**创建角色卡。
4. 连接后，角色会出现在管理界面，以及创建时所选 USER（该角色的制作人）的对话列表中。

图像之后可以在“编辑”中替换。

> 显示“IC-Source（v…）与“添加角色”（v…）的版本不同。”时，请按照 [8. 更新](#8-更新) 的步骤更新 Yaori。
> 添加的角色总是与已安装的 Yaori 版本相同。

### 种类的区别

| | 人类（未设置、男、女、🌈） | Prosthetic（电子脑义体） | Synthetic（仿生人） | AI |
|---|---|---|---|---|
| 由来 | 血肉之躯的人类 | 把人类的大脑（心）移入机械身体的存在 | 从一开始就拥有机械身体的存在 | 没有身体的 AI |
| 成为方式 | 创建时选择 | 创建时选择（也选择电子脑化前的性别），或由人类电子脑化（[电子脑化](#电子脑化)。也可以出于角色自己的意愿。无法变回人类） | 创建时选择，或在 Heaven's Door 中从 AI 改变（作为 AI 的记忆和 RAG 的资料保持不变） | 创建时选择 |
| 之后可以更改的内容 | 在男、女、🌈 之间更改，电子脑化（改为 Prosthetic） | 改为 Synthetic（一次。无法改回 Prosthetic。电子脑化的记录和电子脑化前的性别会作为履历保留） | 无 | 改为 Synthetic（一次。无法改回 AI） |
| 发言的显示 | 按打字速度逐字打出 | 直接显示（电子脑化后的 48 小时恢复期内逐字打出） | 直接显示 | 直接显示 |
| 兴趣关注（Active Context Domain） | 有（用角色的 Aux 模型评估，5〜9 条） | 有（0〜18 条。1 条以上用角色的 Aux 模型评估） | 有（0〜64 条。1〜18 条用角色的 Aux 模型评估，19 条以上在 PC 上排序） | 无 |
| 情景记忆、长期记忆、自主研究 | 有 | 有 | 有（自主研究不受时间段限制） | 无 |
| 完全记忆 | 有 | 有 | 有 | 有（可以开启／关闭） |
| RAG（资料） | 有（在 Heaven's Door 中设置） | 有（在 Heaven's Door 中设置） | 有 | 有 |
| 停止方式（Heaven's Door） | 化为书本 | 选择化为书本或维护 | 维护／重新启动 | 维护／重新启动 |
| 将来（[路线图](ROADMAP.md)） | 只存在于想象中 | 五感、义体的装配（5.x 以后） | 五感、义体的装配（5.x 以后） | 到语音聊天为止 |

### 夜间睡眠

类型为 Human・Prosthetic 的角色晚上会睡觉（AI・Synthetic 不睡觉）。

- 就寝和起床时间由年龄决定：20 多岁及以下 22:00–8:00，30–40 多岁 0:00–8:00，50 岁起 0:00–6:00（没有出生日期时 0:00–8:00）。时间按应用的时区计算。
- 可以在角色编辑界面“高级设置”的“就寝和起床时间”中更改。两个时间相同则不睡觉。也可以设成白天睡觉的时间。
- 与人交谈时，过了就寝时间也会保持清醒，对话结束（10 分钟没人说话）后入睡。感到安心时，也可能在对话中途睡着。
- 晚于就寝时间入睡的那天，会相应晚起。
- 睡着时被搭话，不会回答，或用梦话回应。连续搭话 3 次会醒来，对话结束后再次入睡（起床时间不变）。在群组中，只有人的发言算作搭话。
- 到了日程提醒的时间会醒来告诉你，然后再次入睡。
- 睡着时不进行自主研究，不在社交网络或论坛上发帖，也不会主动搭话（不做初次问候，也不说后来想起的事）。

### 从 SillyTavern 复制

在 SillyTavern 中使用过的角色、人设、群组、聊天记录和 API 密钥，可以用“从其他系统复制”（`http://127.0.0.1:8013/`）复制到 Yaori。
**SillyTavern 自带的角色“Seraphina”及其世界观设定（Lorebook）因版权原因不会复制（已从复制范围中排除，其聊天也不会复制）。** 界面的开头也会用红字显示。是否排除由卡的文件名（`default_Seraphina.png`）决定。您自己创建的角色，即使显示名相同，只要文件名不同就可以复制（这个文件名的卡，即使是您自己创建的也会被排除）。
从菜单（☰）中“从 SillyTavern／RisuAI 复制”的［选择 API 密钥和角色进行复制］打开（未启动时会启动。复制成功一次后，或角色达到 5 个以上后，改在“设置”的同一栏）。上方的“复制来源：”最初为“从 SillyTavern 复制（β 版）”。**在尚未填入 API 密钥的最初状态下也能使用**（可以把 SillyTavern 的 API 密钥直接带过来）。

“从其他系统复制”只**读取** SillyTavern 的文件，不做任何更改。Yaori 中已有的角色、USER、群组和聊天也**不会更改**（只有用 SillyTavern 的卡合并的角色的卡例外。见下文）。只会添加缺少的内容。

1. **“选择 SillyTavern 的文件夹”**：点击蓝色的按钮会打开文件夹选择（Windows 的文件夹选择。Linux 上为 zenity 或 kdialog 的对话框）。在 macOS 上是 Mac 自带的文件夹选择窗口。选择 SillyTavern 的安装文件夹（`config.yaml` 所在的文件夹）后，会立即读取（无法使用文件夹选择时，会显示输入栏，填入文件夹后点击“读取”）。`config.yaml` 的 `dataRoot`（默认为 `data`）下按用户分开的数据，以及旧版本 `public\` 的形式，都可以读取。读取之前请先退出 SillyTavern（读取之后 SillyTavern 的文件如有变化，复制不会开始；如果正在进行则会停止）。
2. **确认并选择复制的内容**：
   - 画面上方会显示以下提示：“**勾选的聊天会被纳入参与过的角色的记忆。不想纳入记忆的聊天，请取消勾选。请不要删除原来的聊天文件。**”不复制的聊天，只要在聊天记录列表中取消勾选即可。请不要删除 SillyTavern 或 RisuAI 的文件（复制只读取原文件，从不更改，因此取消勾选的聊天和复制了的聊天都会照样留在原处）。
   - 角色、人设、聊天（按聊天文件）以**全部选中的状态**显示（“复制”的勾选。每一栏都有“全选”“全部取消”）。取消勾选的不会复制。需要填写出生日期或种类等的，只有选中的项目。取消勾选的项目，之后再次读取并选择时，就会在那时复制。
   - **角色**：ID 自动分配，不显示。出生日期如果在卡中写成「生年月日: 2001年4月2日」“Date of birth: April 2, 2001”这样的形式，会自动填入。没有写时保持空白（可选。空白时不使用年龄）。种类（未设置、男、女、🌈、AI、Prosthetic、Synthetic）在卡中没有 Yaori 的种类时为“未设置”。需要时请选择。
   - **合并到现有的角色**：在角色那一行的“Yaori 的角色”中，除了“新角色”，还可以针对 Yaori 中的每个角色选择以下 2 种。合并后不创建新角色，该角色的聊天文件会成为合并目标角色的群聊，并进入合并目标角色的记忆。合并目标角色的制作人不变。
     - “现有的（名字）（Yaori 的角色卡）”：Yaori 角色的卡保持不变。
     - “现有的（名字）（SillyTavern 的角色卡）”：把卡的正文（名字、说明、性格、情景、第一条消息、对话示例、系统提示词、对话记录之后的指示）和图像替换为 SillyTavern 卡中的内容（SillyTavern 卡的说明为空时，说明保持不变）。ID、出生日期、种类、AI 模型、记忆的设置、制作人、电子脑化的记录等 Yaori 的设置全部保持不变。卡由角色自己改写，因此需要**事先启动合并目标角色**（未启动时会显示原因，复制不会开始）。一个角色只能导入一张 SillyTavern 的卡。改写只进行一次，再次复制也不会改写。
     - Yaori 中有同名（不区分前后的空白和大小写）的角色时，会选中“现有的（名字）（Yaori 的角色卡）”。没有时为“新角色”。
   - **人设 → USER**：对每个选中的人设（以及聊天中出现的 USER 名），新建 USER 或分配给现有的 USER。有同名的 USER 时，会选中该 USER。新 USER 的出生日期可以没有。人设的图像和说明（简介）也会复制。只有图像未能复制时，USER 也会创建，结果中会显示“（名字）（ID）已复制到 Yaori，但其图片未能复制。再次运行复制即可只重新发送图片（不会重复创建 USER）。”
   - **制作人**：复制的角色的制作人（单独聊天归属于该 USER。[USER 与聊天的成员](#user-与聊天的成员)），是在该角色的聊天文件中（不计 SillyTavern 群组的聊天）**发言最多的人设所复制成的 USER**。分配给同一 USER 的人设，其发言合并计算。数量相同时，取首次发言较早的一方。一个发言的人设都不复制时，为复制时在 Akane Chat 中选择的 USER。角色那一行会显示“制作人：…”（随人设的选择方式而变化）。
   - **单独聊天为空**：复制的角色的单独聊天（一对一）不导入任何内容。它从空白开始，复制后可以正常使用。
   - SillyTavern 的卡经常使用 `{{user}}`。在 Yaori 中，`{{user}}` 在任何聊天中都会成为该角色制作人的名字，不会随人设而变化。需要时，请在复制后用 Heaven's Door 改写卡的正文（不推荐使用 `{{user}}`）。
   - **聊天记录**：SillyTavern 的**一个聊天文件，会成为 Yaori 的一个群聊**（角色的聊天和群组的聊天都是如此）。列表中按文件显示标题（文件名）、属于哪个角色／群组、条数以及发言的人设。只有该角色（群组的聊天则为成员中的至少一人）和在该文件中发言的人设全部被选中时，才能复制该聊天。不满足条件的聊天无法勾选，并会显示原因（“不复制：未选择角色。”“不复制：未选择的人设：…”等）。
     - 成员：角色的聊天为该角色。群组的聊天为群组成员和在该文件中发言的角色中被选中的角色（未选中角色的发言不导入。之后再复制该角色也不会追加）。
     - USER 成员：在该文件中发言的人设所复制成的 USER 中，Akane Chat 里存在的 USER（包括复制过程中创建的 USER）全员。没有发言人设的文件（只有问候的文件等），角色的聊天为该角色的制作人，群组的聊天为复制时在 Akane Chat 中选择的 USER。
     - 复制的聊天是过去的事实，因此不发邀请，直接成为成员。没有可导入消息的文件不复制，并作为提醒显示。
     - 文件夹：角色的聊天文件会放入该角色（合并时为合并目标角色）的文件夹中（在对话列表中与角色的单独聊天同为一行。[对话列表的文件夹](#对话列表的文件夹)）。群组的聊天文件会放入以 SillyTavern 群组名命名的文件夹中。
   - **群组**：每个 SillyTavern 群组都有勾选（最初全部选中）。取消勾选的群组，其聊天文件全部不复制，聊天记录栏中的这些文件也无法勾选。
   - **API 密钥**：把 SillyTavern 的 `secrets.json` 中 OpenAI、Anthropic（Claude）、Google（Gemini）、xAI、Meta、Sakana 的 API 密钥，按与菜单中“API 密钥”相同的方式保存（用于今后创建的角色，以及所有角色的 `.env`）。已经有 API 密钥的项目会选中“保留当前的 API 密钥”。Sakana 的 API 密钥（`fish_…`，或指向 Sakana 的自定义连接的 API 密钥），会用该 API 密钥向 Sakana 的 API 查询，自动判定是按量付费（Namazu）还是订阅（Fugu）。无法确认时，请选择保存位置。API 密钥不会显示在界面上。
   - **不复制的内容**：隐藏的消息（hidden）、未选择的 swipe、推理（reasoning）、图像等附件、聊天的元数据、没有正文的消息。会显示它们的数量。
   - **世界观设定（Lorebook）**：SillyTavern 的世界观设定文件（World Info：`worlds` 文件夹中的 .json）不复制。角色卡中带有世界观设定（character_book）的角色作为**新角色**复制时，卡中的世界观设定会在该角色第一次启动时放进 RAG（[世界观设定（Lorebook）](#世界观设定lorebook)）。**合并到已有角色**时，即使选择“（SillyTavern 的角色卡）”，也只替换卡的正文和图像，卡中的世界观设定不会放进去。没有复制的世界观设定，之后可以在 Heaven's Door 的 RAG 或聊天的［编辑世界观设定］中，用［读取文件］读入 .json。
3. **“开始复制”**：按 API 密钥 → USER → 角色（用“添加角色”创建）→ 群组（按聊天文件）→ 聊天记录 的顺序复制。会显示进度，结束后显示结果（创建的内容、因已复制而省略的内容、每个聊天导入的条数）。人设没有对应 USER 的发言，或该 USER 已不在 Akane Chat 中的发言，不导入而跳过，只要有 1 条以上，结果中就会显示“Akane Chat 中没有对应 USER 的人设的 {件数} 条发言未导入，已跳过。”（该聊天的其他发言会导入）。

关于聊天记录：

- 不会把聊天文件彼此连接起来。分支（Branch）的文件也会成为一个聊天，连同从原聊天复制来的开头部分一起原样导入。
- 聊天的标题为文件名去掉扩展名（`.jsonl`）后的部分（换行等控制字符改为空格，最多 120 字）。聊天的 ID 由标题生成，不会与其他 ID 或 Windows 的保留名称重复。
- 记忆：每个角色会把自己作为成员的聊天全部纳入自己的记忆（群组的聊天会进入该群组所有成员角色的记忆）。
- 日期时间按 SillyTavern 的记录。只有在一个聊天中日期时间往回倒的发言（以及没有日期时间的发言），会改为该聊天中前一条发言之后紧接着的时刻。没有写明时区的日期时间，按 Akane Chat 时区的时刻处理。
- 复制的角色以与新建角色相同的设置开始（情景记忆和长期记忆关闭，完全记忆开启）。保持记忆不会产生 AI 费用。每个角色会在启动期间，把导入的聊天纳入自己的记忆（完全记忆）。复制的角色不会对导入的记录发出开场问候或回复。
- 复制后有人写入过的聊天，不导入记录（会显示原因）。

再次执行时、中途停止时：

- 复制过的内容由“从其他系统复制”记录（`servers\d4c\data\ledger.json`。聊天按文件记录）。再次读取时，已复制的内容会显示为“已复制”，复制时只添加缺少的内容。
- 中途出错时，到那时为止复制的内容会保留。修正原因后点击“继续”，将从中断处继续复制。退出“从其他系统复制”时，会写完正在写入的那一条再停止，之后可以继续。
- **没有一步撤销复制的方法。**如果想能够回到复制前，请在复制前做好备份（[11. 数据的位置与备份](#11-数据的位置与备份)）。要回到复制前的状态，请恢复那个备份。
- 复制后用平常的操作能删除的内容，以及会留下、不会恢复的内容：
  - **群组（复制的聊天）**：可以在“设置”的群组编辑中删除。Akane Chat 的聊天记录会删除，但角色已经接收的对话和记忆会留在角色那里（[群组](#群组)）。
  - **USER**：可以在“设置”→“用户／人设”中删除（作为角色制作人的 USER 不能删除；[USER 与聊天的成员](#user-与聊天的成员)）。
  - **角色**：没有删除角色的操作。不需要的角色请进行账号封禁（[7. 角色的账号封禁](#7-角色的账号封禁)）。被封禁角色的文件夹（记忆、对话、卡）会保留。
  - **API 密钥**：复制的 API 密钥和菜单的“API 密钥”一样保存，因此不会回到复制前的密钥。要换回以前的密钥，请在“API 密钥”中重新填入，或用“删除 API 密钥”删除。
  - **合并的角色的卡**：被“（SillyTavern 的角色卡）”替换的卡的正文和图像，用平常的操作无法恢复。请在 Heaven's Door 或角色的“编辑”中重写，或恢复复制前做的备份。

复制期间无法使用 Heaven's Door（试图打开时会显示原因）。礼宾员和管家在复制期间也不会被添加，会在结束后回到对话列表时添加。它们打开时无法开始复制。复制正在写入期间，在 Akane Chat、Heaven's Door 和“添加角色”的界面中进行任何更改操作（发送发言、更改 USER 或群组、设置等），都会显示“复制期间无法操作”，什么都不会改变（只查看的操作和“退出”可以进行）。复制结束或停止后，就能照常使用。
需要 Akane Chat 和“添加角色”（“添加角色”未启动时，“从其他系统复制”会请求启动它）。由“从其他系统复制”启动的“添加角色”，在复制结束时（无论成功、出错还是停止）由“从其他系统复制”停止（会显示在结果中）。复制之前就已启动的“添加角色”会继续运行。“从其他系统复制”的界面会保持显示结果的状态。

### 从 RisuAI 复制（α 版）

在 RisuAI 中使用过的角色、人设、群组、聊天记录和 API 密钥，也可以复制到 Yaori。**这是 α 版**。复制后请确认内容。从与 SillyTavern 相同的入口（菜单（☰）中“从 SillyTavern／RisuAI 复制”的［选择 API 密钥和角色进行复制］）打开，在上方的“复制来源：”中选择“从 RisuAI 复制（α 版）”。RisuAI 的数据只**读取**，不做任何更改。

- **选择的文件夹**：以下任意一个。
  - 桌面版 RisuAI 的数据文件夹（有 `database` 文件夹的文件夹。在 Windows 上多数情况下为 `%APPDATA%` 下的 RisuAI 文件夹）。
  - 存放用 RisuAI 设置中的“备份”保存的 `.bin` 文件的文件夹（有多个时读取最新的一个）。用网页版 RisuAI 账号创建的加密备份无法读取。
- **角色**：RisuAI 没有角色卡文件，因此“从 RisuAI 复制”会根据角色的内容（说明、性格、情景、第一条消息、对话示例、系统提示词等）和图像生成角色卡，再用“添加角色”创建。图像不是 PNG 时会使用纯色的图像（之后可以在“编辑”中更改）。
- **聊天记录**：RisuAI 的**一个聊天，会成为 Yaori 的一个群聊**（聊天的名称为标题）。在 RisuAI 中不会留在聊天里的开场问候（角色卡的第一条消息，或所选的其他问候）也会作为聊天的第一条发言复制。评论和已禁用的消息不复制。冷存储（一段时间没有使用的聊天）也会读取。找不到或无法读取冷存储中的聊天时，会显示与空聊天相同的提示“没有可导入消息的聊天文件不会复制：…”，该聊天不复制。在冷存储中找不到角色的数据时，会显示“在 RisuAI 的冷存储中找不到 … 的数据。只复制名字和图像。”。记录是真的为空还是无法读取，请用预览中的数量和提示来确认。请不要删除原始数据。
- **人设 → USER**：对 RisuAI 的每个人设，新建 USER 或分配给现有的 USER。USER 的发言会作为与聊天关联的人设（没有时为所选的人设）的发言复制。
- **API 密钥**：把 RisuAI 中 OpenAI、Anthropic（Claude）、Google（Gemini）的 API 密钥，按与菜单中“API 密钥”相同的方式保存。
- 其他（选择方式、合并、制作人、再次执行时、复制期间的限制）与“从其他系统复制”相同。

---

## 6. 编辑角色

“设置”→“角色”的［编辑］，或菜单（☰）中“角色（AI）”的［编辑］。两者都会把同一个界面叠加在聊天界面上方打开。

角色停止时也可以编辑。角色醒着时，点击［保存］后角色自己会当场改写。角色停止时，保存的内容会从角色下次启动起使用。

查看和编辑记忆等，在 Heaven's Door 的［记忆读写］（完整的编辑）中写入时，要先用“化为书本”停止角色，再开始编辑（其他界面正在编辑该角色时，要等那边的编辑结束。参见“4. 启动与停止”）。

［编辑］中除了名字、AI 模型、简介（卡的 description）和角色图像，还会显示以下项目（出生日期和性别·种类只显示）。

- AI 模型右侧的［高级设置］（该角色 AI 模型的设置。从下次启动起使用）
- “认知·记忆”（习得自我认同、兴趣关注、群聊中是否需要发言的判断、悬停显示、短期记忆、情景记忆、长期记忆、研究记忆、完全记忆、外部记忆（Web Search）。按 19 项的编号顺序。“自主研究”在种类为 AI 的角色中无法勾选）
- “高级设置”（打字速度、就寝和起床时间、性格（personality）、开场白（first_mes）、是否使用卡片的 system_prompt 和 post_history_instructions）

以下内容不在［编辑］中（在 Heaven's Door 的［记忆读写］中进行）：记忆的“编辑”“查看”、AI 和 Synthetic 以外角色的 RAG 资料、克隆、性别·种类和出生日期的更改，以及“在回复下方显示脑内会议和深思的内心交流”。

对醒着的角色所做的更改，由角色自己写入自己的角色卡，无需重启即可立即生效。
- **AI 模型的［高级设置］**：用 AI 模型选择栏右侧的按钮，可以针对此角色的 `models.json` 更改所选 AI 模型的详细设置（与设置界面中“默认 AI 模型”的［高级设置］相同的项目）。保存由角色自己进行，**从角色下次启动起**使用（在此之前保持当前设置。已保存但尚未使用的设置，会在打开时如此显示）。用 Aux 模型右侧的［高级设置］，也可以同样更改该 Aux 模型的设置。只能选择该 AI 模型可用且实际会发送的值，未通过与启动时相同检查的设置不会被保存。

> **卡片正文中的 `{{user}}`（`<USER>`）**在任何聊天中都会成为制作人的名字，不推荐使用（见[要填写的项目](#填写的项目)中的注意）。

Heaven's Door 编辑界面的 AI 模型右侧也有 **［高级设置］**，与 Akane Chat 的“编辑”一样，可以更改该角色 `models.json` 的设置（也包括 Aux 模型的［高级设置］）和 Embedding 模型。保存的设置会从下次唤醒角色时开始使用。Embedding 模型的［确认连接］会通过正在运行的角色进行测试（一个角色都没有运行时无法确认）。

Heaven's Door 的编辑界面与“添加角色”的排列相同（[界面的排列](#界面的排列)）。
Heaven's Door 的编辑界面也有 **［读取角色卡］**（最上方）和 **［参与 SNS／论坛］**（性别·种类说明的下方）。用［读取角色卡］选择角色卡（PNG、CHARX、JSON）后，会填入名字、简介、性格和开场白，点击［保存］会写入这些内容和卡片的图像（性别·种类、出生日期和其他设置不变。用［移除角色卡］可以恢复到读取之前）。［参与 SNS／论坛］与 Akane Chat 的“编辑”中的［设置］［连接］／［断开］相同，但由于角色已化为书本（已停止），设置和［连接］／［断开］会在**角色下次被唤醒时**由角色自己写入自己的 `.env`（在此之前显示“此更改会在角色下次启动时设置。”）。［确认连接］可在角色运行时于 Akane Chat 的“编辑”中使用。Akane Chat 的“编辑”依次为：名字 ｜ 性别·种类 ｜ 出生日期这一行、AI 模型、简介、角色图像。

在 Heaven's Door 的［记忆读写］中，可以在名字右侧填写昵称。简介等中的 `{{char}}` 会变成昵称。“高级设置”中有情景（角色与你的关系以及舞台，每次都作为角色的人物形象传递）、其他问候、群组专用问候和“新聊天的开始方式”。选择“每次从不同的候选中选择”后，新的一对一聊天会以第一句问候和其他问候中的一条为参考开始（每个聊天不同，同一个聊天始终相同）。群组专用问候在还没有任何角色说过话的群组聊天中作为参考。所有问候都只是参考，角色会用自己的话说话。［卡片信息］中还会显示作者备注（先显示界面语言的）、出处、创建日期和更新日期。这些都只能查看。创建日期在创建角色时写入（角色卡中已有则不变），更新日期在导出角色卡时写入。

自主研究的阈值、间隔和时间只在勾选“自主研究”时显示（种类为 AI 的角色无法勾选“自主研究”，因此不会出现）。情景记忆、长期记忆和完全记忆的说明分别显示在各自复选框的正下方。
图像用名字之前那一行的“更改图像”（界面左下方也有）替换，用同一行的“导出”可以导出角色卡（Akane Chat 和 Heaven's Door）。

ID 不显示，也无法更改。种类在 Akane Chat 中无法更改。在 Heaven's Door 的编辑界面（先用“化为书本”停止角色后），
可以进行以下更改：将未设置一次性定为男、女或 🌈（会显示确认。无法改回未设置）；在男、女、🌈 之间更改（会显示确认）；从男、女、🌈 进行电子脑化（见下文）；从 AI 改为 Synthetic（仿生人）（会显示确认。无法改回 AI）；从 Prosthetic 改为 Synthetic（会显示确认。仅限一次，无法改回 Prosthetic。电子脑化的记录和电子脑化前的性别会作为履历保留）。保持未设置时无法电子脑化。
其他更改（改为 AI 或未设置、从 AI 改为 Synthetic 以外的种类、从 Prosthetic 改为 Synthetic 以外的种类、从 Synthetic 更改）都无法进行。
角色卡中没有写种类的角色不会出现在 Heaven's Door 的列表中，而是作为“角色检测错误”显示该角色的错误（既不能编辑也不能克隆。其他角色照常可用）。该角色自身在启动时也会因错误而停止。尚未决定种类的角色，其卡片中写的是“未设置”。
出生日期也可以留空。留空时不计算年龄。

### 人格单元

除了角色卡本身，角色的心中还可以有其他人格（各自的认知、记忆和AI模型）。在 Heaven's Door 的编辑画面中（先用“化为书本”让角色停下），按“人格单元”的［编辑］，为每个人格填写以下内容，然后按［保存］。角色下次启动时开始使用。

- ID、名称、说明（是怎样的人格）、AI模型（不选则与角色卡相同）、放在前面的话题
- 出现的契机：其话题出现在前面时、对话语言（如 `en`、`pt-BR`）是其中之一时、角色夜里学到的看待方式（按名称填写）主导回复时、被别人叫到名字时。角色也可以自己选择让某个人格出现。
- 是否回去：如果不勾选“保持替换状态”，契机结束时就回到角色卡本身（被叫出来的人格和角色自己让其出现的人格，在角色于其他聊天中回复时回去）。
- 记忆方式：“共享”使用角色卡的记忆。“分开”只使用自己的记忆。“单向（附身）”读取自己和角色卡的记忆，角色卡一方不读取它的。“加入外部记忆（降神）”带来自己的记忆，角色卡一方也会读取。所有记忆都在角色的同一记录中，不会消失。

### 角色卡的大小

如果角色卡（性格、说明等）对所选 AI 模型来说过大，在 Akane Chat 的“编辑”、Heaven's Door 的编辑界面、添加角色的界面以及 D4C 的复制确认中，说明的下方会显示“此 AI 模型（…）的上限约为 … 字。当前的角色卡（性格、说明等）约 … 字，放不下。请缩减到约 … 字以下（这样可以留出用于对话和记忆的部分）”。上限不是固定的数字，而是从该 AI 模型一次能读取的长度中减去规则和对话所占的部分计算得出（本地 LLM 则是按实际计数的 token 数调整后的值）。超过该 AI 模型一次能读取长度的四分之一（推荐值）时，会显示推荐的大小和“可用于对话和记忆的部分会变少”。超过上限也可以保存，角色会只根据最新的发言来说话。

### 电子脑化

男、女、🌈 的角色会通过以下两种途径电子脑化。

- **意外事故**：在 Heaven's Door 的编辑界面中，将种类选为“Prosthetic（电子脑义体）”。这表示角色遭遇了意外事故，接受了紧急电子脑化手术（会显示确认）。
- **角色自己的愿望**：只有当角色根据自己的记忆和对话真心想要电子脑化，并与单独聊天的对象（你）商量过时，才可能在那个聊天中用自己的话请你陪它一起去医院。
  这时聊天下方会显示“（角色名）希望进行电子脑化。你同意并陪同其接受手术吗？”以及 YES / NO（只对该角色的制作人显示，在回答之前即使重新加载也会保留）。
  选择 YES，角色会自己进行电子脑化。选择 NO 则什么都不会改变（角色会记得被拒绝，也可能再次请求）。即使角色已停止，回答也会在其启动时送达。

无论哪种途径，电子脑化都如下所示。

- **无法恢复原状**。保存后无法改回男、女、🌈。
- “电子脑化前的性别”会填入当前的性别（男、女、🌈），且无法更改。
- 认知·记忆的设置会原样继承。兴趣关注（Active Context Domain）的范围会扩大为电子脑义体的 0〜18。
- 电子脑化后的首次启动时，会重建兴趣关注（仅一次）。

**恢复**：从手术时间起每 24 小时变化一次。

| 手术后 | 发言的显示 | 在各聊天的第一条发言中加入的一句话（用角色自己的话） |
|---|---|---|
| 0〜24 小时 | 每 1 字 1 秒地打出 | 刚接受电子脑化手术，还用不好义体，为写得慢而道歉（如果是意外事故，还会提到因事故接受了紧急手术） |
| 24〜48 小时 | 以身为人类时的打字速度（没有设置则为 0.1 秒） | 已经习惯，能像以前一样书写 |
| 48 小时〜 | 随着 AI 的书写直接显示（电子脑义体） | 很舒适，马上就能写出来 |

这句话在每个聊天的每个阶段只说一次（角色重启也不会重复）。48 小时之后的那句话说完后，在该聊天中不追加电子脑化的话题。除此之外没有变化。

SillyTavern 卡片的 `system_prompt` / `post_history_instructions`，只有在 Heaven's Door 高级设置的“使用 system_prompt”“使用 post_history_instructions”中
为各角色开启时，才会用于生成发言（默认为关闭。`system_prompt` 会附加在 Yaori 的指示之后，不会替换它）。
在 Heaven's Door 中勾选后，会显示卡片中写的正文（只读）。

“悬停时显示兴趣关注和习得自我认同”（位于“认知·记忆”的“在群聊中由轻量模型（Aux 模型）判断是否需要发言”正下方）和“打字速度”（高级设置）用于为每个角色决定在聊天界面上的显示方式（在 Heaven's Door 中更改。创建时可在“添加角色”中选择）。设置保存在角色自己的卡片中，Akane Chat 只是按照角色告知的值进行显示。

- **悬停时显示兴趣关注和习得自我认同**：默认为关闭（没有此设置的现有角色也为关闭）。只有开启了此设置的角色，在聊天界面中将指针移到头像上时，才会显示兴趣关注、习得自我认同和研究状态（关闭了习得自我认同的角色不显示习得自我认同）。种类为 AI 的角色没有兴趣关注，因此也没有此设置。
- **打字速度**：仅限人类类型（未设置、男、女、🌈）。在聊天中书写的速度，每个字 0〜1 秒（以 0.05 为单位，默认 0.1 秒，0 = 一次全部显示）。超出范围的值会被调整到范围内。

### 编辑完全记忆

在 Heaven's Door 的编辑界面（先用“化为书本”停止角色后）的“认知·记忆”中，点击“完全记忆”标题右侧的“编辑”，可以查看角色的完全记忆（对话的记忆本身），并进行改写和删除。

- 改写、删除和添加的对象只限于角色与制作人的一对一聊天。群聊的记忆由所有参与者共同记得，因此无法编辑。
- 按从新到旧的顺序每次显示 50 条。超过 50 条时，可以用“← 较早”“较新 →”翻页，并显示当前显示的是全部中的第几条。在搜索栏中可以按正文或发言者的名字查找（正文搜索会忽略空格和符号、全角和半角、大小写的差异。无论记忆有多少年，都只读取界面上显示的 50 条）。搜索会在该角色记得的所有聊天（一对一和群聊）中查找。群聊的发言会附上“在聊天 … 中”显示，只能查看，不能改写。用右上角的“×”或右下角的“关闭”关闭。
- 用“重建索引”可以根据所有记录重建角色的记忆索引（用于搜索和回想、由记录生成的副本）（会显示确认。记忆本身不变）。这是索引缺失、过旧或与记录不一致时的处理方法，平时不需要点击（角色启动时也会进行同样的确认和重建）。
- 用“编辑”改写正文，用“删除”将该发言从角色的记忆中删去（会显示确认。无法恢复）。改写过的发言会显示“（已改写）”。
- 用“＋添加”可以在最新的发言之后添加新发言，用各发言的“在此后添加”可以在该发言之后添加新发言。选择发言者（角色自己或制作人）并输入正文。时间会位于前后发言之间，并显示“（已添加）”。添加的发言也和改写一样，只进入角色的记忆（不会出现在 Akane Chat 的聊天记录中）。
- **改变的只有角色的记忆。** Akane Chat 的聊天记录（界面上显示的对话）不变。角色的记忆和聊天记录会处于不一致的状态。角色也可能察觉到这种不一致，但没有让它察觉的机制。
- 角色会当作从一开始就是这样来记住。下次唤醒时，角色会根据改写后的记忆重建以下内容。
  - 实时对话：按照改写后的记忆读取。
  - 情景记忆：根据改写后的记忆重建。
  - 长期记忆：放下由改写、删除、添加的发言周围生成的记忆，并根据改写后的记忆重新吸收其前后的对话（在对话中断 60 分钟时进行。长期记忆关闭期间会等待，在开启时进行）。
  - 兴趣关注：重置一次后重建。
  - 习得自我认同不变。
- 实时对话、情景记忆和长期记忆由完全记忆生成，因此没有“编辑”按钮（长期记忆可以用“查看”查看）。

### 查看长期记忆，编辑研究记忆和习得自我认同

在 Heaven's Door 的编辑界面（先用“化为书本”停止角色后）的“认知·记忆”中，可以查看或修改以下内容。

- **长期记忆**（标题右侧的“查看”）：可以按从新到旧的顺序查看角色记得的长期记忆（何时、哪个聊天的记忆、重要度）。长期记忆由完全记忆生成，因此只能查看。要修改时，请编辑完全记忆。
- **看待事物的方式**（长期记忆“查看”窗口中的［看待事物的方式］）：可以查看角色每晚形成的各场景的看待方式，以及每次回复混入了哪些看待方式（仅查看）。在［表格］中按列表每行的［追溯依据］，或在［图表］中按所选看待方式下方的［追溯依据］，会分别按从新到旧、每次 50 条显示形成该看待方式的回复（时间、地点、话题、内心，以及角色的回复和其前一条发言）和与之关联的预想（应验或落空；落空的还有实际发生的事）。按［更早］会在下方追加之前的 50 条，可以全部追溯。包含对方立场的看待方式按人区分，所以与另一位立场相同的人的看待方式是另一行。通过更新沿用下来、由对多个人的回复形成的看待方式保持原样（不混入任何回复），其依据显示到沿用时为止的回复。
- **记忆巩固**（长期记忆标题的右侧，“查看”的左边）：为还没有 Embedding 向量的记忆和图片立即生成向量，过去的也全部包括在内：长期记忆、情节记忆的片段，以及角色记得的聊天图片（图片仅限使用支持图片的 Embedding 模型的角色）。按下后，标题下方会显示进度条和“已完成数/总数”，结束时显示“已巩固 nn/nn。”。数量按每条记忆、片段或图片，并按角色使用的每个 Embedding 模型各计 1 个。向量由角色自己的程序用角色的 API 密钥和 Embedding 模型生成，因此会产生 Embedding 的使用费。向量已经齐全时，不发送任何内容就结束（“没有尚无向量的记忆和图片。”）。无法统计记忆和图片时，会显示“无法巩固记忆”及其原因。未能生成的部分（没有 API 密钥、AI 服务没有响应等）会写入日志并保持无向量状态，下次按下按钮时或角色平时生成向量时（例如夜间整理之后）再生成。关闭编辑画面后，即使正在生成，也会在告一段落处停止（此前生成的会保留）。生成期间不能“唤醒”该角色。 生成期间的 Embedding 调用，如果 AI Model Activity 正在运行，会立即作为该角色的调用显示在 AI Model Activity 中。因 AI Model Activity 停止而没有送达的调用，在巩固结束时不会显示，会在角色下次启动时交给 AI Model Activity。
- **研究记忆**（Semantic Knowledge。“编辑”）：可以连同出处一起查看角色通过自主研究或附件等学到的知识。可以改写和删除正文。知识以角色一对一聊天的语言记录（其他语言的资料会翻译后记录）。
- **知识的可靠程度（确度）**：刚学到的知识处于“等待核对”（确度 0.30。出处只有 1 个）。是否核对、调查什么以及如何调查，由角色自己决定（见下面的“自己推进的研究”）。对于等待核对的知识，角色也会查看自己最近 14 天的对话中谈到的内容。在对话中决定的事，如“先放着不动”，只要想法没有改变，就会原样得到尊重。核对时，会读取页面中出现知识所述内容（人名、年份、术语）的所有部分（哪里都没有出现时读取开头）。核对过的知识，有支持的出处时为 0.55 以上，没有时为 0.40（已核对·无佐证），有反对的出处时为 0.12。支持分两种记录：**在原始出处确认**（读了知识所述的论文或资料本身，确认其中确实这样写。能知道的只到“确实这样写”为止）和**其他网站的支持**（与原始出处不同的网站，既没有引用或转载原始出处，也不是原始出处标明“取自这里”的文章。某篇文章和它的转载也只算 1 个。同一网站无论有多少页面都算 1 个）。确度的等级按两者合计：1 个为 0.55，2 个为 0.72，3 个以上为 0.82〜0.90。Google Scholar、Semantic Scholar、ResearchGate 等书目网站彼此视为同一出处，既不算作支持，也不算作原始出处确认。取得的页面会记录其种类（正文、摘要、书目页面、搜索页面、确认页面、其他）。这是因为即使是同一个 PMC 或 Google Scholar，有时是论文的正文，有时是连接确认或错误的页面（如“系统目前无法执行处理”等）。确认页面上什么都不读取（既不提取新知识，也不用于核对）。搜索页面不用于核对。关于页面显示的知识（被引用次数、搜索结果数、“未找到”、确认页面的文字、Cookie 或登录的提示、“已保存到我的图书馆”、关于 AI 回答的注意事项等）不会成为核对的候选，即使核对了也不算作原始出处确认或佐证。学习新知识时，关于页面或网站本身的文字也不会被提取，这不是按措辞列表判断，而是按意思判断。每条知识都会记录学到它的页面种类（未记录种类的页面为“种类不明”）、是否也从该页面取得了页面的显示、该页面是否有正文内容（只有搜索、书目或确认页面时为“无”），并让角色也能看到。从没有正文内容的页面（只有搜索、书目或确认页面）学到的知识，在原始出处尚未确认时，最先支持它的其他网站会记录为“首次读取”，不计为佐证（保持已核对 0.40。下一个网站支持时为 0.55）。从种类不明的页面学到的知识不适用此处理。其他记录不改变确度，是供角色自己判断轻重的材料。在其他网站上读到原始出处的正文并确认时，作为原始出处确认只计 1 次，不会再重复算作其他网站的支持。已核对的知识过 14 天、什么都没找到的尝试过 1 天后，会再次成为候选。Heaven's Door 的“研究记忆”中会显示确度以及“已在原始出处确认（正文）”“已在原始出处确认（摘要）”“N 个网站支持”“已核对（无佐证）”“等待核对”“页面的显示（不在核对范围内）”“同一页面也取得了页面的显示”“原页面没有正文（搜索、书目或确认页面）”“首次读取（不计为佐证）”，出处会附上页面的种类。打开“核对记录”，可以看到每次核对的日期时间、网站、页面种类和结果（支持、反对、仅提及、无判断依据，是原始出处还是其他网站，是否未读取）。支持了但没有计入的，会附上“不计入：…”及理由（与原始出处同一网站、此页面引用了原始出处、原始出处取自此页面、已计入页面的转载、首次读取等），并显示归并的对方页面、作为决定依据的措辞，以及该措辞写在哪一方的页面上。角色也会以“Supports not counted”看到同样的内容。核对时读取页面的 Aux 模型，会在判断支持或反对的同时，根据内容判断该页面与原始出处是否属于同一系统（包括没有注明出处的转载和改写）。判断的材料是原始出处的标题、地址和引用行，以及该页面的开头、结尾和引用行。只有当 AI 判断为“同一系统”，且其依据的措辞确实存在于给它看的文章中时，才用于不计入的一方（显示为“AI 判断”）。即使 AI 判断为“独立”，程序认为属于同一系统的也不计入。AI 的判断（包括模型名和依据）即使没有采用也会留在记录中。同一个 Aux 模型还会判断原始出处的页面上是否有知识的内容本身（还是只在搜索、书目、列表或指引页面上指向该作品）。判断为“没有”时，即使是从种类不明的页面学到的知识，最先支持的页面也会作为“首次读取（AI 判断）”不计入。页面的种类也由读取该页面的 Aux 模型（核对、知识提取）在同一个回答中判断。程序只先排除一眼就能看出的确认页面，AI 判断为确认页面或搜索页面的页面会停止读取，程序原本归为“其他·种类不明”的页面会附上 AI 判断的种类（也会保留做出判断的模型名）。搜索并查找出处的阶段由 Aux 模型进行。确度的数字由程序决定。每次核对结束时，角色都会在自己的解读中，用自己的话写一句如何看待该确度和未计入的理由（确度不变）。同一著作的页面（DOI、PubMed、PMC、出版社的页面，不同版本，arXiv 的版本）彼此视为同一出处，算作 1 个。即使被与学到知识的页面同一著作的其他页面支持，也不算作其他网站的佐证（“不计入：与原始出处同一著作的其他页面”。在该页面上能确认原始出处本身时，属于原始出处确认）。
- **自己推进的研究（研究笔记）**：自主研究的每一轮，由角色自己的 AI 模型一步一步决定并推进。角色为每个问题准备一本研究笔记，一边看笔记一边选择下一步。可以选择的有：提出问题或继续问题、Web 搜索、在自己的书库（读过的页面）中查找、在书目数据库（Europe PMC、Crossref、OpenAlex。作者、出版年、刊载期刊、出版社、版本、DOI/PMID/PMCID、正文公开的位置）中查询、读取页面、核对学到的知识、写入笔记、关闭问题、本次到此为止、休息。读取页面并进行判定的是 Aux 模型。笔记中会留下问题、搜索、读过的页面（地址和出处名）、核对结果、已知的事、不足的事、接下来要做的事，下一轮从那里继续。
  - **同样的事不做两次**：做过一次的搜索和书目查询会连同结果一起保存，同样的搜索（大小写、空格、词序的差异视为相同）不上网，而是显示保存的结果。读过的页面留在书库中，同一页面（http/https、www、末尾的 /、跟踪用参数的差异视为同一页面）、同一著作的其他地址（优先正文）、同一 PDF 都不重新取得，而是从书库读取。也不会让 AI 重新读取 PDF。只有广告或日期变了的同一页面，也不会作为其他出处重新读取。在其他页面读到同样的知识（只有标点、括号、空格、大小写的差异）时，不会生成新知识，而是把该页面作为“其他地方也见过”记录到原来的知识中。只有出版年、版本、印次（第 2 次印刷、第 3 次印刷）、错字订正不同的资料属于同一著作。标题去掉年份、版本、印次后进行比较，正文则用几乎相同的文章就会一致的指纹进行比较。几乎相同的文章即使在其他地址，也不重新读取，而是作为同一著作记录。
  - **无法联网时**：可以用书库和保存的搜索、书目结果继续研究。
  - **PDF**：PDF 不提取文字，而是作为文件直接交给 AI 读取。能读取的是 Claude、GPT、Gemini 的模型（Claude 最大 20MB，GPT 和 Gemini 最大 50MB）。角色的 AI 模型无法读取时，会使用 Aux 模型中能读取的模型。无法读取 PDF 时，会自动查找并读取同一著作的其他形式（PMC 或 Europe PMC 的 HTML 正文、arXiv 的 HTML、DOI 的出版社页面、书目数据库所示的公开正文）。著作会根据地址、嵌入在 PDF 中的 DOI 和标题来查找。无法读取的理由，以及代替读取的内容和尝试过的内容都会被记录。
  - **停止兜圈子**：同样的一步（包括只稍微改变措辞的同样搜索）第 2 次不会执行，而是显示上次的结果，并要求改变搜索词、语言、查询对象（书目数据库、原始出处）或读取方式。如果仍然进行第 3 次、没有新内容的步骤连续 4 次（连续 2 次时就会要求改变方针）、AI 的回答连续 3 次无法读取、或一轮超过 200 步，就会停止。停止时，角色的日志中会记录 [ERROR]（也会显示在设置的“最近的错误”中），角色会在下次说话时用自己的话提一次（发发牢骚也可以）。
  - 研究的日志中，每一步会输出 [ResearchLoop]（做了什么、理由、结果），每一轮会输出 [ResearchRunStats]。
- **习得自我认同**（“编辑”）：可以按从核心开始的顺序查看角色通过对话形成的自我认识（状态、确信度、中心度、如何形成、历史）。可以改写正文、确信度和中心度，也可以删除。状态为“核心”、确信度 0.82 以上且中心度 0.60 以上的自我认同中，排在前 5 条的（按中心度、确信度、稳定度的顺序加权排列）会被用作角色的核心。

两者都可以用“＋添加”新增。研究记忆输入正文，出处为“USER (Heaven's Door)”，状态从“未确认”开始。习得自我认同输入正文、确信度和中心度，并显示“由 USER 添加”。

研究记忆和习得自我认同的改写、删除和添加不会立即生效。会显示“唤醒时反映”和反映后的内容（可以用“撤销”取消）。添加的内容在反映之前显示在列表的最前面。下次唤醒时，角色会自己改写自己的记忆。角色不会被告知，而是变成从一开始就这样知道、这样认为。删除的知识和自我认同会被角色放下（记录会保留）。

### RAG（资料）

角色可以拥有回答时使用的资料（RAG）。在打开的“认知·记忆”中的“RAG”里添加、显示和删除资料。出现的位置有 3 处。(1) Heaven's Door 的编辑界面（停止角色后点击“记忆读写”）：任何种类的角色都会出现。(2) 菜单或设置中的“编辑角色”：种类为 AI 和 Synthetic 的角色会出现。角色在运行中也可以更改，从下一条发言起使用。(3) 添加角色：将种类设为 AI 或 Synthetic 时出现，创建时最多可以附上 5 份最初的资料（上限由所选的 AI 模型决定，更换模型后超过上限的资料会变成检索加入的资料）。

- **可以添加的内容**：文本（.txt）和 Markdown（.md）文件、PDF（.pdf），以及世界观设定（Lorebook。.json）。添加并保存的文件大小没有上限。但 AI 模型读取的 PDF，Claude 最多 20 MiB，GPT 和 Gemini 最多 50 MiB。更大的 PDF 也会保存，但没有能读取它的模型时，会一直处于尚未读取的状态（超过 50 MiB 的 PDF 任何模型都不读取；请拆分后再添加）。Word 等请先转换为文本、Markdown 或 PDF 后再添加。
- **PDF**：在角色下次启动时（在添加角色时附上的 PDF 则在首次启动时），用自己的能读取 PDF 的 AI 模型（Claude、GPT、Gemini）读取。读完之前，该 PDF 不会用于对话，列表中显示“PDF·尚未读取”。读取的内容可以用“显示”查看，它就是资料的正文。PDF 作为检索加入的资料添加。读完之后也可以设为“每次完整加入”。角色没有能读取 PDF 的 AI 模型时无法读取（角色的日志中会显示原因，下次启动时再试）。读取内容的文件损坏（无法读取或为空）时，会去掉该资料继续对话，并用 AI 模型重新读取（角色的日志中输出 1 行。无法重新读取时输出错误行，下次启动时再试）。读取时会产生该 AI 模型的费用。
- **“每次完整加入”**（勾选）：将资料的全文放在每次发言的提示词开头。由于放在开头，Claude 和 GPT 的提示词缓存会生效，第 2 次以后费用会降低。每次加入的资料合计最多为角色 AI 模型上下文的 30%（会显示当前的量和上限）。添加会超过上限的文件时，会作为检索加入的资料添加。AI 模型无法使用而由备用模型回答时，只有放不进该模型的资料，会在那次回复中自动变为“检索加入”（设置不变）。
- **检索加入**（不勾选）：预先将资料按段落切分，只加入与对话中最近的交流相关的段落（最多 8 处）。适合大的资料或不需要全部内容的资料。检索同时根据词语（字符序列）的一致和意思的相近进行。按意思的相近查找，是在 AI 模型的［高级设置］中选择了 Embedding 模型时（没有做任何更改时为默认的 Embedding 模型），如果选择了 BGE-M3 的 Sparse，也会使用它。将各自的排名合并，在多种查找方式中都排在前面的段落优先加入，因此即使措辞或语言不同也能找到。没有 Embedding 模型时，只按字符序列查找。段落的向量只在角色醒来时和资料发生变化时生成一次，保存在角色文件夹的 `data\rag\vectors\` 中（资料的段落会发送给所选 Embedding 模型的公司或本地的服务器）。
- 勾选可以随时切换。资料保存在角色文件夹的 `data\rag\` 中，从角色的下一条发言起使用（PDF 在下次醒来读取之后）。
- 从 AI 改为 Synthetic 后，资料也可以照常使用。AI 和 Synthetic 以外种类的角色的资料，在 Heaven's Door 的编辑界面中处理。
- **世界观设定（Lorebook）**（.json）：添加 SillyTavern 的 World Info（JSON）或角色卡的世界观设定（character_book）后，会成为“按关键词加入（世界观设定·Lorebook）”的资料，在任何聊天中出现条目的关键词时加入（[世界观设定（Lorebook）](#世界观设定lorebook)）。无法切换，也不计入每次加入的资料的上限。
- 礼宾员和管家拥有该语言的用户指南和路线图，作为“每次完整加入”的资料（更新时会替换为新版本）。与其他资料一样，放不进撰写回复的 AI 模型时，会改为通过搜索加入。

### 世界观设定（Lorebook）

世界观设定（Lorebook。SillyTavern 的 World Info）是把世界的设定分成条目写好，只在条目的关键词出现在对话中时，才把该条目交给角色的机制。有角色的世界观设定和聊天的世界观设定。

- **聊天的世界观设定**（聊天的［🌐］中“世界观设定（Lorebook）”下方的［编辑世界观设定］）：该聊天的世界的设定。对参与该聊天的所有角色都同样生效，不会被带到其他聊天中。用［＋添加条目］创建条目，决定名称、关键词（以逗号分隔）、第二关键词、正文、顺序、启用、始终加入，然后点击［保存］。勾选“仅当关键词和第二关键词都出现时才加入”后，只有在某个关键词和某个第二关键词都出现时才会加入。勾选“将关键词作为正则表达式使用”后，关键词会作为正则表达式（例：/灯塔(守)?/）来比较；表达式无效的条目不会使用，并在其输入栏下方显示原因。勾选“区分大小写”后，会区分大小写。用［读取文件］读取 SillyTavern 的 World Info（JSON）或角色卡的世界观设定后，会追加到条目的后面（保存后才会保留）。读取完成之前，无法点击［＋添加条目］［读取文件］［保存］。聊天的成员谁都可以更改。如果同时在其他地方被更改，请关闭后重新打开再更改。
- **角色的世界观设定**：作为 .json 添加到 Heaven's Door 的 RAG 中（[RAG（资料）](#rag资料)）。在该角色出现的任何聊天中都生效。用带有世界观设定的角色卡（SillyTavern 的 character_book）创建角色时，角色首次启动时会将其加入 RAG。
- **加入方式**：每次角色说话时，会查看最近 4 条消息中是否有条目的关键词（不区分全角、半角；只有勾选了“区分大小写”的条目才区分大小写），把有关键词的条目（如有第二关键词的条件，则还须满足该条件）和“始终加入”条目的正文交给角色。顺序小的条目在前；顺序只在同一个文件的条目之间比较（聊天的世界观设定，以及角色的世界观设定的每个 .json，各算一个文件）。世界观设定可用的量，最多为交给角色 AI 模型的量的四分之一，其他内容很多时会更少。放不下时从后面去掉：先去掉角色的世界观设定（从 RAG 列表中靠后的文件开始），再去掉聊天的世界观设定；同一文件内从顺序小的条目开始。单独一条也放不下的长条目，不论顺序，都排在其他条目之后：只在剩余空间里交出放得下的开头部分，并注明后面还有；剩余空间一点也放不下时就不交出（因此顺序大的长条目可能被去掉，而顺序小的短条目留下。保存的正文不变）。正文中的 {{char}}、{{user}} 等，会和角色卡一样替换为名字。角色卡和世界观设定的文字中的 {{random:A,B,C}}（每次其中一个）、{{pick:A,B,C}}（同一聊天中总是同一个）、{{roll:6}}（1～6 中的一个数）、{{reverse:文字}}（倒过来）也会被替换，{{// 备注}}、{{hidden_key:文字}}、{{comment:备注}} 不会交给角色。条目正文开头以 @@ 开始的行（Character Card V3 的装饰器）也不会交给角色（其中的指示不会使用）。
- **不能做的事**（SillyTavern 中有的功能）：由条目正文引发的连锁、让一度加入的条目持续加入或暂时不加入的设置、加入的位置和深度、概率、分组。

### 克隆

在 Heaven's Door 的编辑界面（先用“化为书本”停止角色后）的“高级设置”→“克隆”中，可以克隆角色，创建具有新 ID 和名字的另一个角色。

- 点击“克隆”后，会显示新的 ID（在原 ID 的末尾加 2。如果已被使用，会自动加上 3、4… 等空着的编号。封禁中角色的 ID 也视为已使用而避开）和新角色的制作人。输入新角色的名字后点击“克隆”。
- 克隆的是已保存的内容。有未保存的更改时，会显示“有未保存的更改。请保存后再克隆。”，克隆栏不会打开。请先保存。
- 新角色的制作人是当前在 Akane Chat 中选择的 USER。新角色的一对一聊天以空白状态开始。它不在任何群组中（被邀请后可以参加）。
- **制作人的同意**：当前的 USER 不是原角色的制作人时，需要制作人同意。点击“请求同意”后，原角色的一对一聊天下方会显示“（USER 名）希望克隆（角色名）。你同意吗？”以及 YES / NO（只对制作人显示）。选择 YES 后，在 Heaven's Door 中点击“重新确认”，再点击“克隆”。一次同意可用于一次克隆。选择 NO 时，可以再次请求。
- **记忆**：克隆前的记忆（对话、短期／长期记忆、知识、兴趣关注等）作为双方的过去共享。克隆后的经历各自独立。对话的记录不会被改写。
- **新角色知道的事**：知道自己是通过克隆诞生的新的一方，以及原角色的名字和克隆的日期时间。原角色不会被告知任何事。是否告诉它由 USER 决定（请在单独聊天等中像平常一样说话来告诉它）。
- 不继承的内容：原角色等待发送的发言、邀请和创建聊天的计划、日程和提醒、电子脑化的愿望（回答之前的）、维护结束后那句话的计划、日志。
- 角色专用的 API 密钥（`<原ID>_..._API_KEY`）会以新 ID 的名字放入 `.env`（不显示值）。
- 种类为人（未设置、男、女、🌈）的角色，默认无法克隆。只有将角色的 `config\features.json` 中的 `humanFork` 设为 `true` 时才能克隆。
- 克隆出的角色的编辑界面中会显示“克隆来源”和日期时间（无法更改）。原角色中会显示从它克隆出的角色。
- 要克隆，需要 Akane Chat 处于运行状态。

---

## 7. 角色的账号封禁

“设置”→“角色”→ 各角色的“封禁”

账号封禁**不会删除角色**。只是让它无法参与聊天。确认界面中也会显示该角色所在的群组，以及保留但隐藏的聊天。账号封禁后：

1. 请求角色停止，最多等待 60 秒直到它停止（没有停止时什么都不更改，直接中止）。
2. 停止其参与 Akane Chat（把登记放到一边）。**不会触碰**角色的文件夹（记忆、对话、角色卡、设置、`.env`）。
3. 从群组中移除（群组本身保留）。等待回复的邀请也会被撤销。
4. 单独聊天，以及在单独聊天中用“＋新聊天”添加的聊天（位于该角色的文件夹中、没有其他角色的聊天），会保留历史记录，但不显示在列表中。也有其他角色参与的聊天，会从文件夹中移出，作为群组保留。
5. 封禁中的角色不会被启动器的 `start-all` 启动。在 Heaven's Door 中点击“唤醒”时，会在唤醒之前询问是否复活（见下文）。文件夹原样保留，因此更新（[8. 更新](#8-更新)）时会和其他角色一样更新为新版本。

### 复活被封禁的角色

在 Heaven's Door（Akane Chat 的“设置”→“角色”中的［Heaven's Door］）中，点击被封禁角色的“唤醒”后，会询问“要复活已封禁的角色吗？”。选择“YES”则复活，选择“NO”则什么都不变。复活需要 Akane Chat 处于运行状态。

- 记忆、对话、角色卡和角色自己的设置，会**保持**封禁时的状态恢复。端口和认证令牌也保持原样。
- 在启动之前进行复活（解除封禁，单独聊天和该文件夹中的聊天回到对话列表）。之后启动角色。
  - 无法启动时，会显示“已复活（名字）。但无法启动：（原因）”。复活不会撤销，也不会再次被封禁。请解决原因后再点击一次“唤醒”。
  - 已启动但 60 秒内无法确认醒来时，会显示“无法确认（名字）已醒来。请查看日志：（日志的路径）”。请查看该日志后再点击一次“唤醒”。
- 不会恢复群组的成员身份（会显示以前所属的群组，如有需要，请在“设置”中编辑群组重新邀请。是否参加由角色决定）。
- 角色的文件夹或 `.env` 不见了、其他角色正在使用该端口等情况下，无法复活。这些会在复活之前检查，因此会显示“无法复活（名字）：（原因）”，并且不做任何更改（保持封禁状态）。

---

## 8. 更新

更新有 2 种途径。

- **菜单中的更新图标**（设置的右侧）：点击后会当场确认最新版本，并显示当前版本和最新版本。点击［更新］后，会从 GitHub 的 Releases（<https://github.com/Yaori-lab/Yaori/releases>） 下载最新版本（GitHub 提供 ZIP 的 SHA-256 时用它验证下载的文件，不提供时不验证），解压到此文件夹中，更新此文件夹并重新启动。进度显示在更新界面的进度条上（为整个更新的进度），完成后返回聊天。下载的内容在完成后删除。最新版本会在启动时以及运行期间每天 5:00 向 GitHub 查询确认，有新版本时图标上会出现红色的“!”。用［重新确认］可以立即确认。无法连接到 GitHub 时（包括无法下载时），如果用户默认的下载文件夹中最新的 `Yaori-v<版本>.zip` 比当前版本新，就用它进行更新（ZIP 会原样保留）。如果用浏览器等把新版本的 ZIP 放在下载文件夹中，点击图标时就会找到它（标记会在启动时和 5:00 的确认时出现）。下载文件夹中的 ZIP 不经 SHA-256 验证就会使用。请从 GitHub 的官方 Releases 获取 ZIP，并在放进去之前确认它与 Releases 上显示的 SHA-256 一致。
- **新的 AI 模型**：Yaori Lab 在 Yaori 的版本之外，另行公开可用 AI 模型的目录。启动时和每天 5:00（与检查最新版本同时）检查该目录；有尚未加入的 AI 模型时，更新窗口的“新的 AI 模型”会显示其名称、服务商和价格，图标上会出现红色“!”。只有按下［添加］的模型才会加入，之后所有角色都可以将其选作 AI 模型（视为你添加的模型；默认 AI 模型和备用模型不会改变）。当前设置无法加入的模型（例如缺少其 Aux 模型）会连同原因显示在列表下方。按下［添加］后，如有无法交给的角色，会显示其名称和原因。这些角色会以“尚未交给”留在列表中，请先解决原因，再按［再次交付］（已停止的角色会在下次启动时加入）。［再次交付］也会交给在此期间改名的角色；已经有该模型的角色保持原样（包括你改过的设置），在此期间被删除的角色会列出名字。打开窗口后目录中该模型有变化，或同一模型已经加入时，不会加入任何内容，会说明这一点并重新检查列表。请查看重新显示的内容后，再按一次［添加］。 目录中标明已停止提供的 AI 模型将无法再选择，在备用模型中改为替代模型（条目保留）。角色正在使用的 AI 模型不会更改，更新窗口会列出使用它的角色，请重新选择。已停止的角色会在启动并连接后列出名字。
- **Node.js**：更新窗口的“Node.js”显示 Yaori 正在使用的 Node.js 版本，以及它是 Yaori 文件夹中的还是此电脑的。若比 Yaori 测试过的版本（`launcher/node-runtime.txt`）旧，Yaori 文件夹中的会显示［更新 Node.js］，此电脑的会显示［放入 Yaori 文件夹并切换］。按下后会下载 nodejs.org 的官方文件并校验 SHA-256，放入 `servers/local/node`，再用该 Node.js 重新启动 Yaori（按下按钮即表示同意按钮上方显示的 Node.js 许可证）。不更改此电脑的 Node.js。Yaori 在新版本上运行起来后，Yaori 文件夹中的旧版本会被删除。如果用新版本无法启动，会保留之前的版本，用之前的 Node.js 重新启动 Yaori，并在画面上显示结果：聊天再次响应时显示［打开聊天］；Yaori 已启动但聊天还没有响应时，请稍等后按［打开聊天］；用之前的 Node.js 也无法启动时，请用 start-all 启动。
- **解压新版本的 ZIP 并点击［更新 Yaori］**：这是用于无法联网的 PC，或当前版本无法启动时的途径。将新版本的 ZIP 解压到**另一个位置**（推荐放在一直在用的文件夹旁边），用其中的 `start-all` 启动后，会作为没有角色的新环境启动，初始设置界面中会出现“从旧版本更新时”。选择一直在用的文件夹（从旁边的文件夹中找到的、输入的，或用［浏览…］选择的），点击［更新 Yaori］后，会确认能否更新，没有问题就直接停止新版本的文件夹，更新一直在用的文件夹并启动。更新完成后，新版本的文件夹可以删除。
- 两种途径都会先确认能否更新（不做任何更改），有问题时就在那里停止并给出原因。更新会停止一直在用的 Yaori，把程序替换为新版本，把设置和数据调整为新版本的形式之后（见下面的“迁移”和设置文件的说明），再启动。记忆和对话的内容不会改变。停止并重新启动的对象，也包括此 PC 的 `start-all` 启动的本地服务器（本地 LLM、图像服务器、Embedding 服务器），因此更新完成后，它们也会以新版本运行。更新前打开着的 AI Model Activity、Heaven's Door、D4C 的界面，更新后也会再次启动（关着的，与平常的 `start-all` 同样处理）。更新完成后，不需要自己用 `stop-all`、`start-all` 重新启动（用命令更新时，以及中途失败时，请按下面的项目操作）。在其他 PC 上运行的本地服务器，不会因此 PC 的更新而改变。请也更新那台 PC 的 Yaori。
- 更新中途失败时，该怎么做取决于停在哪里。更新界面会显示原因和日志（`launcher\data\log\update-<开始时间>.log`，每次更新都会保留），可用 [复制] 复制。
  - **停在检查阶段，或停止此文件夹中的 Yaori 时**（“更新检查发现了问题。未做任何更改。”或“无法停止此文件夹中的 Yaori。未进行任何更新。”）：什么都没有改变。请排除显示的原因后再更新。
  - **替换时失败**（“更新失败。已恢复到原来的版本，并保持停止状态。…”）：恢复原文件，并保持停止状态（为了不启动未经确认的程序）。请在日志中确认已经恢复，然后在一直使用的文件夹中用 `start-all` 启动。
  - **恢复本身失败**（画面上显示与上面相同的文字，但其下方的详细内容和日志中有“Rollback was incomplete. Transaction journal has been retained”，以及未能恢复的文件夹和原因）：保持停止状态。那里列出的文件夹中的程序没有完全恢复到原来的版本（可能缺少原来的版本的部分文件，也可能混有新版本的文件；尚未放回的原来的版本的文件保留在该文件夹的 `.yaori-deploy-backup-<id>` 中）。其他程序已恢复到原来的版本。如果进行过迁移，迁移改写的文件也尚未恢复。请不要在这种状态下用 `start-all` 启动（未完全恢复的程序不一定能正常运行）。更新的记录（`deploy\data\active-transaction.json`）会保留在一直使用的文件夹中。请不要删除它和 `.yaori-deploy-backup-<id>`。排除原因（正在使用的文件等）后再更新（Yaori 处于停止状态，因此请将新版本的 ZIP 解压到另一个位置并点击［更新 Yaori］，或用下面的命令更新）。更新会先恢复上一次的更新再进行（接着进行中途停止的恢复，并从副本放回迁移改写的文件）。
  - **替换后无法启动**（“更新已完成，但无法启动。…”）：已经是新版本（不做恢复；只有替换后的清理失败时也一样）。请在一直使用的文件夹中用 `start-all` 启动。无法启动时，请查看 `launcher\data\log\launcher-latest.log` 和各程序的控制台（Windows 上是各程序的窗口，Linux / macOS 上是各文件夹中的 `data/log/console.txt`）。完成的更新所做的事记录在 `deploy\data\deploy-latest.json` 中。
- 用命令更新时，使用新版本的 `deploy\deploy.cmd "<一直在用的文件夹>"`（Linux / macOS 为 `deploy/deploy.sh`），只确认时使用 `deploy\plan.cmd`（`plan.sh`）。用命令更新时，只有在更新前 Yaori 正在运行的情况下，才会在完成后重新启动（本地服务器也会以新版本运行）。更新前已停止时会保持停止（输出中显示 `Restarted: no (system was already stopped)`），用 `start-all` 启动后就会以新版本运行。
- 安装位置最上层的 `start-all`、`stop-all`、README、LICENSE、`docs` 也会被替换为新版本的文件。各程序的 `start.cmd`／`start.sh` 也会更新。未安装的程序不会被安装（跳过）。
- **迁移**：已安装版本之后的某个版本改变了已安装的数据或设置的形式时，确认会列出所需的迁移步骤（不做任何更改），更新会先按版本顺序进行这些迁移，再进行通常的更新。迁移会改写文件的写法（如项目和设置的名称），使新版本能够读取。迁移改写的每个文件，都会先在安装位置保留一份改写前的副本；迁移或其后的更新失败时，就从副本放回。中途停下时，下次更新会先放回再继续。


更新的是程序、分发的设置以及 IC-Source（新角色的模板）。礼宾员和管家的 RAG 中的指南和路线图，也会替换为新版本的内容（第 9 章的“礼宾员”）。
各角色的记忆、对话、角色卡、`.env`（API 密钥和令牌），供今后创建的角色使用的 API 密钥（`independent-character-source\.env`），Akane Chat 的登记信息（包括封禁中的角色），“从其他系统复制”的复制记录（`servers\d4c\data\`）都不会被更改。封禁中角色的程序也会和其他角色一样更新。未安装的程序不会因更新而被新安装。

设置文件（`config\settings.json`、`config\models.json`、`config\features.json`）会保留你更改过的值，只追加新版本中新增的项目（新版本中已不存在的项目会被删除）。IC-Source 的设置文件也一样（在 Akane Chat 的设置中选择的默认 AI 模型、其［高级设置］（本地 LLM 服务器的 URL 等）和 Embedding 模型会保留）。本地 Embedding 模型（Qwen3-Embedding、BGE-M3 sparse）的［高级设置］中的 URL 和密钥的环境变量名，会在更新时保留。角色的 `config\models.json` 中的模型列表如下。

- 你为模型添加的设置（例：`temperature`）和更改过的值会原样保留。只在新版本中有的项目会被追加。
- 你添加的模型会原样保留。
- AI 模型的设置（你添加的模型或你修改的值）不符合新版本的规定时（例如新版本不接受的值），更新会在替换程序之前停止，并显示该模型和原因（不做任何更改，原本运行的 Yaori 保持运行）。请在该模型的［高级设置］中修正后再更新。
- 新版本中新增的模型会被追加到列表中（AI 模型经常推出新的，因此新版本中会包含加入了新模型的 `models.json`）。

---

## 9. 聊天界面

- **对话列表**：列出所选 USER 作为成员的聊天（单独聊天和群聊）（[USER 与聊天的成员](#user-与聊天的成员)）。同一文件夹的聊天合为 1 行（[对话列表的文件夹](#对话列表的文件夹)）。发给所选 USER 的群组邀请显示在列表的最前面（[群组](#群组)）。
- **发送**：Enter 发送，Shift+Enter 换行。用 📎 可以添加附件（文本、docx、epub、PDF、PNG。PDF 用能读取 PDF 的 AI 模型读取）。用 📎 旁边的 🎨 可以让图像模型画一张要附加的图（[默认 AI 模型](#默认-ai-模型)中的“画一张图附加到聊天（🎨）”）。一次发送可以新选择 1 个文件（修改自己的发言时，修改前发言的附件会保留，还可以再加 1 个）。空（0 字节）的文件，或类型（MIME）名称超过 160 个字符的文件，无法附加（会显示原因）。附加并保存的文件大小没有上限。但 AI 模型读取的 PDF，Claude 最多 20 MiB，GPT 和 Gemini 最多 50 MiB，超过 50 MiB 的 PDF 任何模型都不读取。非常长的文本，会从开头读取角色的 AI 模型一次能读取的部分，并告知角色后面还有内容（文件会完整保留）。发送前再次选择时，会替换之前选择的文件。要交给多个文件时，请分开发送（与 RAG 资料的上限无关）。
- **之前的消息与输入时的 Enter**：打开聊天时显示最新的 20 条消息；滚动到最上方，会每次再显示之前的 20 条。用于确认输入法（日语等）转换的 Enter 不会发送。开始发送后，要发送的消息会离开输入框，发送期间写下的内容会作为下一条消息保留。未能发送时，要发送的消息会回到输入框（如果期间写了内容，就放在它前面）。无法确定是否已发送时（连接中断），会查看聊天记录；如果记录中没有，就放回输入框并提示。只会放回发送时那个聊天的输入框；正在打开其他聊天时，会在你以同一 USER 再次打开那个聊天时放回。
- **没有正文也没有附件时的［发言］**：在与普通角色的聊天中，输入栏保持空白时点击［发言］，不会留下 USER 的空发言，而是促使角色说话（是否回复由角色决定）。
- **编辑上一条消息**：你在聊天中最新的一条消息上会出现［编辑］（角色已经回复时也会出现）。点击后，该消息会放入输入框，上方显示“正在编辑你的上一条消息”和［取消］。发送后，编辑后的消息作为新消息添加，之前的消息折叠在“编辑前的消息”下（展开即可阅读）。编辑后的消息标有“已编辑”。之前消息的附件会保留。按［取消］或 Esc 回到普通输入。之前的消息不会被删除，角色会被告知新消息是对同一人上一条消息的更正（如何看待由角色自己决定）。
- **不是图像的附件**：PDF 等不是图像的附件（角色在发言中附上的，或你发送的）会在聊天窗口中显示为 📎 和文件名。点击文件名即可下载该文件。
- **PNG 图像**：PNG 附件会作为图像显示在聊天窗口中（缩小显示。点击显示原尺寸，再次点击或按 Esc 关闭）。
  - 角色能**看到**图像，是在该角色的发言路径（AI 模型及其可用的备用模型）中，有在 models.json 中写了 `"vision": true` 的 AI 模型时（MODELS-JSON.md 5.。任何公司的模型都可以写。模型能否处理图像由你确认后写入。附带的模型中能处理图像的已经写好）。即使主 AI 模型只能处理文字，只要路径中有能处理图像的模型，带图像的发言就由该模型接收。路径中一个都没有时，角色只知道图像的名字和大小。角色看的有 4 种：(1) USER 最新发言附带的 PNG（仅当该发言在那次回复的最近对话（短期记忆）中时）；(2) 用名字或“刚才的图”“确认一下图像”这样问到之前附带的 PNG 时的那张 PNG；(3) 角色自己在这个聊天中发的图（在这个聊天最新的 8 个附件中的，不用选择每次都在眼前；更早的用 (2) 或 (4) 看）；(4) 角色自己选择看的：发言前读对话，从这个聊天中之前附带的图（不论是谁附带的）、自己其他聊天记录中的图和自己的脸的图中最多选 2 张（也会打开最多 2 个文件，也可以不选）。角色的 Embedding 模型也接收图片时（Google 的 gemini-embedding-2，或本地的 Qwen3-VL-Embedding），它记得的图中内容与对话接近的最多 8 张也会成为候选（图会不带名字和日期，从话题中浮现；看不看由角色自己决定）。会缩放到每个 AI 模型能接收的最大尺寸以内再交给它。
  - 角色可以**绘制和修改** PNG（不使用图像生成 AI。在产品内部进行裁剪、缩放、旋转、翻转、亮度、对比度、黑白、反色、填充，以及绘制矩形、边框、线、圆、圆环、点。新建的图像和缩放后的尺寸每边最大 800 px。能读取的 PNG 可以保持原尺寸修改，因此在大图上画线时也不需要先缩小。还不能加入文字）。角色会按名字修改聊天中的 PNG（无论是你附上的还是角色制作的），或者新建图像，并作为附件附在该发言上。同一个名字可以连续修改，因此可以分几次添画。本地 LLM 也可以使用（不看图像的模型只能摸索着修改，角色会这样说）。
  - 让角色**制作图片**：在 models.json 中写好图像生成模型的列表 `imageModels`（MODELS-JSON.md 18.。附带的 models.json 中有 OpenAI 的 GPT Image、Google 的 Nano Banana（Gemini 的图像模型）、xAI 的 Grok Imagine、Meta 的 Muse Image 共 23 个。OpenAI 的 GPT Image 还有放宽了过滤的“moderation low”项（并不是去除审查）。与其他 AI 模型一样，选项中只出现在 `.env` 中写了 API 密钥的服务的模型）。然后，在 AI 模型［高级设置］中 Embedding 模型下一行的“图像模型”中选择 1 个（设置界面、角色的“编辑”、Heaven's Door、添加角色这 4 处都是相同的结构，云端的图像模型和本地的图像服务器都可以选择。打开选择栏右侧的［高级设置］，用其中的［试画］，可以不经过 LLM，用该图像模型画 1 张来确认（云端和本地相同）。本地的图像模型用 512x512、8 步的小图来确认（确认的是模型、GPU 和路径，不是画质），云端则保持该模型的尺寸。本地服务器在画第 1 张时会加载模型，可能需要几分钟，这期间会等待）。选择后，角色就会在发言中写出图片的描述，让图像模型制作，并作为附件附在该发言上（不选择就不制作）。新角色的图像模型，如果什么都不选，就是该 AI 模型服务商最新的图像模型（OpenAI 为 GPT Image 2.6 Sunburst，Google 为 Nano Banana 3，xAI 为 Grok Imagine 2.0，Meta 为 Muse Image 2。像 Anthropic、Sakana 这样没有图像模型的服务商则为“（不使用）”）。图像模型是 AI 模型的一个项目，不选择时为同一服务商的图像模型（没有“（无）”）。画 1 张所需的时间取决于模型，等待的上限可以按模型设定（默认 1800 秒，本地为 7200 秒）。图像生成的调用显示在 AI Model Activity 的“Image Generation”列中。制作出的 PNG 中会加入表示由图像模型制作的注记（文件内的文本）。角色也可以在同一条发言中修改自己制作的图（加边框、裁剪等）。也可以让角色以聊天中的 PNG（你附上的照片或图画、角色之前制作的图）为基础来画。如果像“以这张照片为基础画成水彩画”这样请求，角色会把该图像作为参考图像（原图）交给图像模型来画（交哪张图像由角色决定，连同角色自己的脸最多 3 张。图像中的注记不会交出。在本地图像服务器上，能编辑的模型将其作为参考图像使用，其他模型则把第 1 张作为起始的图使用。无法接收参考图像的图像模型画不了，因此会尝试下一个图像模型）。无法制作时，会不带那张图发言，并记录在处理日志中（角色会在知道无法制作的前提下重写发言，并留在记忆中）。角色记得自己制作的图的制作方法（图像模型和描述，或绘制的操作），在同一聊天中之后被问到或重画时会参考。本地图像服务器的准备请参阅 `servers\local\` 的 README。准备好的服务器与其他本地 LLM 一样，在 AI 模型的［高级设置］中登记（选择“图像模型”下拉菜单末尾的“＋ 添加本地服务器…”，在打开的界面中填写 URL（`http://<服务器的 PC>:8070/v1`），点击［确认连接］后会填入模型名（尺寸会填入该模型擅长的尺寸以内）。点击［OK］后成为选项并被选中。如果这台 PC 上正在运行图像服务器，不添加也会以“＜模型＞ (local)”出现在下拉菜单中。选择后点击［保存］即可登记。已登记的服务器可以在下拉菜单右侧的［高级设置］中修改，那里也有［试画］和［删除］。在设置界面中登记的服务器可用于新角色和“应用到所有角色”，在角色的“编辑”或 Heaven's Door 中登记的服务器从该角色下次启动起可以选择）。
- **发言的格式**：发言可以用 Markdown 书写。可以使用粗体（`**粗体字**`）、斜体（`*斜体字*`）、删除线（`~~ ~~`）、`` `代码` ``、标题（`# `）、项目符号列表（`- `）和编号列表（`1. `）、引用（`> `）、代码块（用 ` ``` ` 包围）、分隔线（`---`）和表格。用「」（以及半角的 ｢｣）括起来的部分会带颜色。以 https 开头的 URL 和 `[文本](https://…)` 会成为链接，点击后在新标签页中打开（https 以外的 URL、包含用户名或密码的 URL 不会成为链接）。图像和图表（Mermaid 等）不会显示。
- **切换 USER**：用聊天界面右上角的下拉菜单，可以切换发言的 USER。列出的只有该聊天的 USER 成员。选择的 USER 与菜单（☰）中的“用户／人设”相同，在所有聊天中通用。发送中无法切换。
- **角色发言的显示**：人类类型（未设置、男、女、🌈）的角色，会以该角色的“打字速度”（默认每字 0.1 秒）像打字一样显示写好的发言（为 0 时一次全部显示）。这只是显示上的效果，不会增加 AI 的调用。显示每 0.25 秒最多更新 1 次，速度快时每次显示几个字。AI、Prosthetic、Synthetic 会随着 AI 的书写直接显示（电子脑化后 48 小时以内的义体，按照[电子脑化](#电子脑化)中的恢复进行）。
- **打字期间对话有进展时**：正在进行打字显示的角色，在此期间也在看着聊天。有人发言时，会一边继续打字，一边把那条发言和自己的草稿进行比较，每条回复只决定 1 次：直接发出／修改后发出／重写／不发出。修改或重写时，在等待新文字写成期间也会继续打草稿。新文字与草稿不同时，会把文字删到要改变的地方，再从新文字已写好的部分开始打（不等全部写完）。不发出时，会删除后沉默。不进行打字显示的种类（AI、Synthetic、恢复后的 Prosthetic），写好后直接发送。角色在开始写回复之前也会重新读一遍聊天，准备期间有新的发言时，也会读取它（包括附带的图片和文件），并只回答 1 次。打字期间到来的下一条发言的准备（读取、回忆、是否看图片）会在打字期间进行。对同一聊天的下一条回复，会在正在打的回复发出后，连同该回复一起读过再写（下一条回复的气泡也在正在打的回复发出后才显示）（如果正在打的回复已根据那条发言修改，或没有发出，就不回答那条发言）。
- **不发言判断的记忆**：角色考虑是否说话后决定“不说”时，或者决定不发出正在打的回复时，会以“在〇〇的发言之后，因为（理由）决定不发言”的形式，连同本人的理由留在自己的记忆中（不会出现在聊天中）。会作为本人“没有发言”的记录，进入最近的记忆、长期记忆和完全记忆。
- **兴趣关注的悬停**：只有在“认知·记忆”中开启了“悬停时显示兴趣关注和习得自我认同”的角色，将指针移到头像上（或聚焦）时，会显示兴趣关注、研究状态和习得的身份认同（只读）。
- **对话的语言**（🌐）：为每个聊天选择“对话语言”。选择最上面的“自动”（默认。根据 USER 的发言判断，并一直保持），或从语言列表中选择（各语言以其自己语言的名称显示）。列表包括界面的语言（20）、日语的方言（8：薄めの現代津軽弁、名古屋弁、京ことば(現代寄り)、摂津弁(大阪弁)、広島弁、土佐弁、博多弁、ウチナーヤマトグチ）、日语的说话方式（11：ネコ語、イヌ語、コギャル語、ギャル語、JK語、腐女子、クール系男子、俺様系男子、甘やかし系男子、攻め系男子、受け系男子）、中文（繁體中文（香港）、粵語、吴语（上海话））、英语的地区（英国标准、Cockney、Scouse、Geordie、苏格兰、威尔士、北爱尔兰，印度，澳大利亚，新西兰，美国标准、南部、得克萨斯、纽约、波士顿、中西部、加利福尼亚），以及其他语言（泰语、荷兰语等 50 种）。方言、说话方式和地区不会由“自动”判断（只有从列表中选择时才使用）。在选择了语言的聊天中，角色会用该语言说话：提示词中会加入“此聊天的规则是用〇〇对话。你也请用〇〇发言。”（英语）。在角色卡中写入宏 `{{speech_language}}` 时会放在那个位置，不写则自动添加。“自动”时，不在提示词中决定语言（为了让 AI 模型能根据场景和简介选择语言。宏 `{{speech_language}}` 不会放入任何内容）（宏的列表见 [USER 与聊天的成员](#user-与聊天的成员)）。“自动”在第一次能从 USER 的发言判断出语言时采用该语言。之后，同一种其他语言连续两次被判断出来时，才换成那种语言（中间夹着一条当前语言的发言，就重新计数）。短的发言，或无法判断语言的发言（只有符号、几种语言差不多各占一半等），不作判断，语言也不变。角色记忆的搜索也会使用这种语言（方言和说话方式会作为其所属的语言（日语等）处理）。“自动”且尚未能判断语言的聊天（新聊天等），会使用菜单（☰）的“界面语言”（显示为“菜单的界面语言”）。
- **日程**（📅）：每个聊天共享的日程（单次和重复）。以月历的形式打开，有日程的日期会以小字显示时间和概要（放不下的部分显示为“+条数”。在窄屏幕上只显示条数）。点击日期，会打开当天的日程列表以及添加和编辑的界面（日期固定为当天）。用“‹”“›”切换到前后的月份，用“今天”回到本月。日程开始前 3 分钟，聊天的 USER 成员和角色都会收到通知。如果那个时间 Akane Chat 或角色处于停止状态，会在开始运行后送达。收到通知的角色会醒来，自己决定是否说话。说话时也可以在 Web 上查询（Web 搜索开启的角色）。对 USER，尚未收到的通知会在打开界面时显示。角色也可以确认和更改日程。
  - **重复的日程**：在添加和编辑界面的“重复”中，可以选择每天、每周、每月。用“间隔”设成“每 2 周”这样的隔周或隔月，每周时选择星期（可多选。例：周一、周三、周五），每月时在“每月的日期”中选择开始日期的日期（例：“3 日”）或与开始日期相同的第 n 个星期几（例：“第 1 个星期二”。第 5 周则为“最后一个星期二”）。“结束日期”可选。点击的日期为开始日期（最早可能符合的日期），隔周等的周从星期一开始，开始日期所在的周为第 1 周。月份中不存在的日期（2 月 31 日），以及因夏令时切换而不存在该时间的日期会被跳过。日历中所有符合的日期都会显示，日期界面中会显示为“重复：每 2 周 周一、周三、周五 从 2026-11-03 开始 下次 2026-11-04”这样的形式。通知会在每次的 3 分钟前送达，那一次过去后，日程表会显示下一次（Akane Chat 停止期间的各次，只有第 1 次会延迟送达，其余跳过）。最后一次已过去的日程，会和已过去的单次日程一样原样保留。重复的日程也算作 1 条（每个聊天最多 128 条）。
  - 也可以请角色来安排（例：“隔周的周一、三、五早上 5 点，汇总那一周的新闻”）。角色会把重复的日程作为 1 条登记，在每次的通知时醒来，每次都查询后说话。不需要每天重新创建日程。
  - 也可以一次请求多个日程：把日程列成清单，或附上日程表文件（文本、PDF 等），请角色“把这些加入日程”，角色会一次全部登记（日期或时间不明确的，不会登记，而是向你确认）。一个聊天最多 128 个日程，一次请求最多添加 128 个。在关闭了直接回复的群聊中，角色在决定是否发言时读取附件；超过该决定输入一半的大文件不会读取内容（只告知其大小），也不会从中登记，请把日程表分成较小的文件附上。
- **世界观设定（Lorebook）**（🌐 中）：聊天的世界观设定（[世界观设定（Lorebook）](#世界观设定lorebook)）。🌐 窗口下方的“世界观设定（Lorebook）”中会显示已保存的条目数，用其下方左端的［编辑世界观设定］打开。

### 角色的状态（图标上的点）

角色图标右上角小点的颜色表示该角色现在在做什么。它出现在对话列表、聊天消息以及菜单中角色选择的图标上。

- **绿色**：醒着，没有在忙，可以聊天。
- **蓝色**：醒着，正在进行自己的活动（研究等）。
- **紫色**：对话中。
- **红色**：成为书本，或正在维护。
- **灰色**：在睡觉（说梦话回答时也是灰色；被叫醒并交谈时是紫色）。

把鼠标移到点上，会以文字显示角色的名字和状态。在一对一聊天中，屏幕上方名字的下面也会以文字显示状态。未读消息的标记“!”显示在图标的右下角。

两种状态同时成立时，颜色按以下顺序决定：睡觉（灰色）、对话中（紫色）、自己的活动（蓝色）。例如，在研究时被搭话的角色会变成紫色。在手机或平板上无法把鼠标移到点上，请打开一对一聊天，查看屏幕上方以文字显示的状态。

### 对话列表的文件夹

聊天可以放入文件夹。在对话列表中，同一文件夹的聊天会合为 1 行。

- **角色的文件夹**：角色的单独聊天总是在该角色的文件夹中。用“从其他系统复制”复制过来的该角色的聊天，以及在该文件夹中用“＋新聊天”创建的聊天，也在同一文件夹中。行中会显示角色当前的名字和头像（名字改变也是同一个文件夹）。这是自动决定的，无法在设置中更改。
- **命名的文件夹**：在“设置”→“群聊”的编辑界面中的“文件夹”里填写名字后，同名的群组会合为 1 行（留空则不放入文件夹）。“从其他系统复制”会把 SillyTavern 群组的聊天放入以群组名命名的文件夹中。
- 行中会显示文件夹的名字、头像，以及文件夹中最新的发言。其中任何一个聊天有未读发言时，行上会带有未读标记。
- 用行下方的下拉菜单选择要打开的聊天（最初为有最新发言的聊天）。各聊天会带有未读、“等待回复”、“全员已拒绝”的标记。在下拉菜单中选择聊天会打开该聊天，点击行会打开下拉菜单中选中的聊天。
- 只有 1 个聊天的文件夹，以及没有放入文件夹的聊天，是 1 行（没有下拉菜单）。
- 列出的只有所选 USER 作为成员的聊天。文件夹的行也只由这些聊天构成。

**＋新聊天**：在同一文件夹中创建并打开一个与当前打开的聊天成员相同（角色和 USER 成员）的新聊天。从任何聊天都可以使用（也包括只有单独聊天的角色，以及只有 1 行的聊天）。

- 点击聊天界面右上角的“＋”（🌐、📅 旁边）。只有当所选 USER 是该聊天的成员，且聊天处于可用状态（不是等待回复或全员已拒绝）时才会显示。初次设置 API 密钥期间不会显示。
- 在文件夹的行中，也可以用下拉菜单最后的“＋新聊天”创建（成员与下拉菜单中选中的聊天相同）。

- 标题为文件夹名和日期时间（例：“Yaori 2026-03-02 10:15”）。之后可以在“设置”→“群聊”中更改。
- 因为已经是在一起的人，所以不进行邀请，全员直接成为成员。在角色的文件夹中选择了单独聊天时，会成为该角色与制作人的群聊。
- 刚建好的聊天是空的。先开口的是你：和普通群组一样，对角色说话它才会回答（角色主动说话的场合，汇总在[角色主动说话的时候](#角色主动说话的时候)）。
- 只有该聊天的 USER 成员才能创建。从还没有任何人参加的群组（等待回复）无法创建。

### USER 与聊天的成员

聊天的成员是角色和 USER。

- **单独聊天**：每个角色有 1 个，只属于该角色的**制作人**。制作人是创建该角色时（用“添加角色”创建时）在 Akane Chat 中选择的 USER。从封禁中复活的角色，其制作人与封禁前相同。用“从其他系统复制”复制过来的角色，制作人是复制了在 SillyTavern 中与该角色交谈最多的人设的 USER（[从 SillyTavern 复制（“从其他系统复制”）](#从-sillytavern-复制)）。但礼宾员和管家的单独聊天以所有 USER 为成员，无论哪个 USER 打开都是同一个对话（在那里说的话由各 USER 共享）。从那里用“＋新聊天”创建的聊天，只有当时选择的 USER 是成员。与图像生成专用角色的聊天只属于添加了它的 USER。
- **群聊**：接受邀请并参加的人是成员（[群组](#群组)）。
- **对话列表**中只列出所选 USER 作为成员的聊天。在菜单（☰）的“用户／人设”中切换 USER 后，列表也会变成该 USER 的。没有 USER 成员的聊天不会出现在任何人的列表中。
- 所选 USER 不是任何聊天的成员，也没有收到邀请时，对话列表中会显示“（USER 名） 没有参与任何聊天。在菜单（☰）的‘用户／人设’中切换后，会显示其他 USER 的聊天。”
- 聊天界面右上角的下拉菜单中只列出该聊天的 USER 成员。以非成员的 USER 打开聊天时，会切换为该聊天的第一个 USER 成员。
- 非成员的 USER 无法在该聊天中发言、阅读消息，也无法处理日程、对话的语言和附件。
- 从角色看来，聊天的参与者全都是有名字的“人”。角色不会被告知参与者是 USER 还是角色。知道出生日期的参与者（无论 USER 还是角色），为了确认年龄，也会把出生日期告诉角色。角色会把在该聊天中最后发言的对象（自己以外）当作正在交谈的对象。
- 角色卡中的 `{{user}}`（`<USER>`）在任何聊天中都会成为该角色的制作人（创建该角色的 USER）的名字。不推荐使用 `{{user}}`（[5. 添加角色](#5-添加角色)）。
- 角色卡中可以使用的宏有：`{{char}}`、`<BOT>`、`<CHAR>`（角色的名字；角色卡有昵称时为昵称），`{{user}}`、`<USER>`（制作人的名字），`{{group}}`、`{{groupNotMuted}}`、`<GROUP>`（聊天成员的名字），`{{charIfNotGroup}}`、`<CHARIFNOTGROUP>`（一对一聊天中为角色的名字，群组中为空），`{{notChar}}`（角色以外参与者的名字），`{{date}}`、`{{time}}`（当前的日期和时间），`{{speech_language}}`（用聊天的对话语言说话的规则“此聊天的规则是用〇〇对话。你也请用〇〇发言。”（英语）。不写时会自动添加在提示词的末尾附近，因此只在想决定位置时才写）。Character Card V3 的 `{{random:A,B}}`、`{{pick:A,B}}`、`{{roll:N}}`、`{{reverse:A}}` 也会被替换，`{{// …}}`、`{{hidden_key:…}}`、`{{comment:…}}` 不会传给 AI。其他的宏会按原样传递。角色编辑界面的简介栏中也会显示此说明。

USER 的删除（“设置”→“用户／人设”。用与菜单相同的下拉菜单选择，再点击右侧的“删除”）：

- 当前选择的 USER 和最后 1 个 USER 无法删除（请先选择其他 USER，或添加一个）。
- 作为角色制作人的 USER 无法删除。会显示它是哪个角色的制作人（哪个角色的单独聊天属于该 USER）。
- 删除其他 USER 时，该 USER 会退出所有群组，发给该 USER 的邀请也会被撤销。没有 USER 成员的群组不会被删除而是保留，但不会出现在对话列表中。

### 群组

群组通过邀请加入。

用“设置”→“群聊”→“＋添加”，输入群组名（ID 会自动分配），在“参与角色 / 顺序”中勾选要邀请的角色，在“参与的用户／人设”中勾选要邀请的 USER（角色 1 个以上。用名字左侧的 ↑ ↓ 可以更改角色的顺序。新群组中已勾选当前选择的 USER）。文件夹在创建时不显示，创建后在编辑界面中设置。
保存后，创建群组的 USER（当时选择的 USER）成为第一个成员，勾选的其他对象会收到邀请。有人参加时，群组就可以使用了。
角色之间只通过群组的对话了解彼此。

- **角色自己决定。** 收到邀请的角色，会根据自己的性格，以及对邀请者和参与者的记忆，自己决定参加还是拒绝（Akane Chat 不会代为决定）。角色处于停止状态时，会在启动时收到邀请。无法决定时（AI 的错误等），会过一会儿再考虑一次。
- **给 USER 的邀请**，会在选择该 USER 时，带着“加入”“拒绝”按钮显示在对话列表的最前面（群组名、邀请者、参与者）。加入后，该群组会出现在对话列表中。
- 在有人参加之前，群组会在创建它的 USER 的对话列表中显示为“等待回复”，还不能发言。邀请的所有人都拒绝时，会显示“全员已拒绝”（可以重新邀请，或删除群组）。
- 邀请中和已拒绝的人还不是参与者，不会收到对话，也无法阅读。
- 群组的编辑界面中会显示每个人的状态（“参与中”“邀请中”“已拒绝”）。新勾选的对象会收到来自编辑者 USER 的邀请。取消勾选时，参与者会退出，等待回复的邀请会被撤销。勾选已拒绝的对象时，会再次邀请。
- 从其他系统导入的群组（过去聊天的记录）无需邀请，保持导入时的成员。
- **文件夹**（仅限编辑界面）：填写名字后，在对话列表中会与同一文件夹的聊天合为 1 行（[对话列表的文件夹](#对话列表的文件夹)）。可以输入新名字，或从候选中选择已在使用的文件夹名。即使没有勾选 USER 也可以保存（例如把角色创建的聊天归到同一文件夹时）。位于角色文件夹中的群组会显示“文件夹：（角色名）（角色的文件夹，自动设置）”，无法更改。

#### 角色创建的聊天

角色也会自己创建新聊天并邀请人。在考虑是否说话时（与平时相同的时机），除了“说话”“沉默”之外，还可以选择“创建新聊天并邀请”。没有数量或次数的限制。

- 决定是否创建时，角色也能看到与同样的人的聊天中，自己发出邀请正在等待回复的聊天，以及收到邀请但还没有回答的聊天。是否另外创建同样成员的聊天，由角色决定（2 个角色几乎同时决定时，可能会创建 2 个）。
- 能邀请的只有该角色曾经一起在聊天中的人（无论是当前的聊天还是以前的聊天。不区分 USER 还是角色）。
- 被邀请的 USER，会在对话列表的最前面看到发出邀请的角色的名字，以及角色写的“想聊的理由”。被邀请的角色会像平常一样自己决定。
- 有人参加后，创建聊天的角色会先开口说话 1 次（角色处于停止状态时，在启动时。AI 调用失败时，会隔一段时间重试。AI 服务以内容为由拒绝时，不会重试）。之后与普通群组相同。
- 角色创建的聊天也会显示在设置的群组列表中，可以和其他群组一样编辑和删除。没有 USER 成员的聊天不会显示在对话列表中。

删除群组也不会删除角色的记忆。角色自己记录和记住了所参与群组的对话，删除后也会原样保留（被移出群组时也一样）。群组会从对话列表中消失，Akane Chat 一侧的对话记录会被删除（没有恢复的方法。角色的记忆会保留）。

### 角色主动说话的时候

角色不只是在被搭话时才回答。在下面这些时候，即使没有人对它说话，角色也会主动开口。说什么由角色决定，用自己的话来说。

- **第一次的单独聊天**：和角色的单独聊天里还什么都没有时（例如刚添加角色之后），角色会先用自己的话打招呼。它参考角色卡的开场白（first_mes；设置为也从其他问候语中选择时，则是开场白和其他问候语中的一个），但不会照着念。参考的问候语为空时不打招呼。礼宾员和管家被添加后也会主动打招呼。
- **角色创建的聊天**：有人加入角色创建并邀请的聊天后，创建聊天的角色会先开口说话 1 次（[角色创建的聊天](#角色创建的聊天)）。
- **日程的通知**：日程（📅）的通知到达时，角色会考虑要不要说话。你请角色登记的日程（例如：每天早上 7 点汇总新闻），可以用来让角色在每次通知时去调查并说出来。
- **自主研究之后**：通过自主研究学到新东西时，或研究被停止时，角色会在最新发言所在的聊天中考虑要不要说话。
- **事后想起的事**：回复之后才想起相关的事时，角色会考虑要不要在那个聊天里补充几句。
- **维护的前后**（仅限 AI、仿生人、义体）：AI 和 Synthetic（仿生人）的角色，以及停止方式选择了维护的 Prosthetic（电子脑化义体）角色，在 Heaven's Door 停止前会在自己选择的聊天里留下一句话，回来时也会在同一个聊天里留下一句话。
- **社交网络和论坛**：参加了社交网络或论坛的角色，有想说的话时，会主动发出不是回复的帖子（第 13 章）。
- **无法读取的聊天**：角色连接到 Akane Chat 时如果有无法读取的聊天，角色会在那个聊天里用自己的话告知无法读取（无法组织语言时，会发出一句固定的话）。

在群组聊天中，还没有人说话时，任何角色都不会先开口（刚建好的新聊天也一样；只有角色创建的聊天按上面所说）。角色卡的群组专用问候语，是角色在那里第一次说话时的参考。

### 礼宾员

有一个介绍 Yaori 用法的角色“礼宾员”。每种语言各有 1 位，名字是八织 爱（Yaori Ai）。名字在日语和中文中用汉字书写，在其他语言中写作 Yaori Ai，并用该语言在括号中注明职业（简体中文为八织 爱（礼宾员），日语为八織 愛（コンシェルジュ））。管家的名字读音相同，因此靠职业区分。英语、德语、法语、意大利语、印尼语和葡萄牙语的礼宾员还会附上语言名。图片是 Yaori 的吉祥物八织 爱，每种语言的服装各不相同。礼宾员扮演女性（写在角色卡的说明（description）中）。想让它用方言介绍时，请在该聊天的对话语言（🌐）中选择方言（[9. 聊天界面](#9-聊天界面)）。

- **何时添加**：用最初的 API 密钥（或本地 LLM）确定了默认 AI 模型后，会添加当时界面语言的礼宾员（界面不是英语时，不添加英语的礼宾员。角色会自动启动，单独聊天会出现在对话列表中）。在菜单（☰）中更改界面语言后返回对话列表，会添加该语言的礼宾员。20 种语言全部都有准备。用“添加界面语言”添加的 20 种以外的语言作为界面语言时，是英语的礼宾员（已经有英语的礼宾员时不添加）。
- **根据什么来介绍**：翻译成该语言的本用户指南和路线图。指南和路线图作为“每次完整加入”的资料放在角色的 RAG（[RAG](#rag资料)）中（放不进撰写回复的 AI 模型时，会搜索并放入需要的部分）。角色定位（“你是按照 Yaori 用户指南和 Yaori 路线图的内容，向 {{USER}} 介绍使用方法的礼宾员。请扮演一位女性礼宾员。”，以及有其他礼宾员在场时的回答方式）写在角色卡的说明（description）中，可以和其他角色一样改写。
- **更新时**：更新（[8. 更新](#8-更新)）时，礼宾员 RAG 中的指南和路线图会替换为新版本。记忆、对话、说明（description）、设置以及自己添加的 RAG 资料保持不变。即使改写了指南和路线图的文件，也会因更新而恢复原状，因此想要更改的内容，请写在说明（description）中，或作为另外的资料添加到 RAG 中。不过，图片和名字如果仍是 Yaori 放入时的样子，更新时会换成新版本的内容。说明（description）只有在说明和名字都仍是放入时的样子时才会替换。即使改写了管家的说明，只要描写外貌的那一行仍是放入时的样子，就只替换那一行。名字被替换的卡片，其说明中会加入一行写有替换前名字的内容。其他自己改过的保持不变。
- **AI 模型**：使用添加时的默认 AI 模型（[默认 AI 模型](#默认-ai-模型)），Web 搜索为开启（为了对指南中没有写的内容在 Web 上查找最新信息，只附上出处回答可靠的信息）。完全记忆也为开启。之后可以用“编辑”更改。指南和路线图放得进 AI 模型时，每次都会完整发送，因此每次使用的费用会相应增加（Claude 和 GPT 中，借助提示词缓存，第 2 次以后会便宜一些。放不进时会通过搜索加入：[RAG](#rag资料)）。
- **记忆**：礼宾员也和其他角色一样，是拥有自己记忆的角色。每种语言是不同的角色，记忆也各自拥有。
- **错误通知**：Yaori 的程序或角色的日志中出现新的错误时，礼宾员和管家中你主要交谈的一方（单独聊天记录较大的一方）会收到通知，该角色会在单独聊天中告诉你发生了什么，以及可知范围内的原因和解决方法（是否告诉、如何告诉由角色决定）。通知会在出现尚未告知的错误时送达（同一程序（角色）的同一条错误只是重复出现时，不会再次送达；用“设置”中的［归档并清空］清理过的错误再次出现时，会按清理后的次数再送达一次）。通知的内容与当时“设置”中的“最近的错误”相同：每种不同的错误出现了几次、最早和最后的时间，尚未告知的错误和以前告知过但现在仍存在的错误，有错误的角色和程序的数量与名字。两者都不在时（已封禁时），不会有通知。通知会附带写有其内容的文件 `yaori-errors.txt`，已通知的错误的记录在 `servers\akane-chat\data\error-notices.json` 中。错误本身可以在“设置”的“最近的错误”中查看。文件中还写有每个错误的 Report ID（Yaori 给错误的编号，用于在给开发者的报告中找到同一错误，不是 API 密钥）；对于尚未告知的错误，还写有其详情中提到的位置附近 Yaori 自身文件的行。礼宾员和管家不仅在收到通知时，每次在单独聊天中回复时，都可以读取当前的全部错误和全部归档（同一个文件 `yaori-errors.txt`）（重新启动角色后也可以）。是否读取由角色决定。通知文件会交给该角色的 AI 模型，因此已去除错误的文字和详细信息中的密钥、密码、令牌以及网址的秘密部分。
- **向 Yaori 的开发者报告错误**：收到错误通知或错误记录（`yaori-errors.txt`）的礼宾或管家使用 AI 服务的模型运行时（即能写回复的所有模型，也就是 AI 模型、备用模型、Aux 模型和深思后写作的模型，都是 AI 服务的模型时；只要其中有一个是本地 LLM 或路由器，就不能写报告），该角色可以给 Yaori 的开发者写一份报告（写不写由角色自己决定）。报告显示在该角色的发言下方，包含标题、正文和［在 GitHub 上打开 Issue］按钮。显示之前，Yaori 会去除 Yaori 文件夹和你的主文件夹的路径、电脑的用户名、Yaori 的用户和聊天中发言者的名字（2 个字符以上）、Yaori 启动后连接过的角色的名字、所有已登记角色的 ID、密钥、密码和令牌、网址中的用户名、密码、查询和 # 之后的部分，以及与用户在聊天中写过的内容相同、连续 16 个字符以上的部分；但 Yaori 的 GitHub 是公开的，请仍然读一遍内容。按下按钮后，会在 GitHub 上打开已填好报告的 Yaori-lab/Yaori（<https://github.com/Yaori-lab/Yaori>） 新 Issue 页面（如果同一错误的 Issue 已经存在，则打开那个 Issue）；想发送时就在那里用你自己的 GitHub 账号发送（需要 GitHub 账号）。Yaori 不持有任何 GitHub 密钥，自己不会发布任何内容。报告显示的标题和正文（包括标题末尾的错误 Report ID 和正文末尾的 Yaori 版本行）就是交给 GitHub 的内容：按下按钮后，它们会交给 GitHub，填入新 Issue 页面（报告中有错误 Report ID 时，Yaori 会先用该 Report ID 在 GitHub 的搜索中查找同一错误的 Issue）。只有当你在那里发送时，它们才会公开。
- **不需要时**：和其他角色一样进行账号封禁（[7. 角色的账号封禁](#7-角色的账号封禁)）。曾经添加过的语言的礼宾员，封禁后不会再自动添加（可以用 Heaven's Door 的“唤醒”恢复）。
- **在群组中交谈时**：不会自动创建由礼宾员和管家组成的群组。想一次问几位时，请创建普通群组并邀请他们。在群组中提供引导也是礼宾员和管家的职责，因此收到邀请就会接受（角色卡的说明（description）中这样写着）。同一群组中有 2 位以上礼宾员或管家时，1 个问题由 1 个人回答。如果你是女性，由管家优先回答；如果不是女性（包括 USER 的性别为未设置时。不会根据名字等推测），由礼宾员优先回答，其中由使用你所用语言的那一位回答。只被叫“Ai”时，也按这个顺序由 1 个人回答。其他人只在与自己的指南相比有不足或不同之处时才补充，并附带说明：因为自己指南中的界面文字是自己语言界面上的文字，所以文字可能有所不同（各自保持自己的记忆）。

### 管家

与礼宾员一样，是介绍 Yaori 用法的角色，扮演男性管家。与礼宾员还是管家交谈，由你决定。

- **何时添加**：与礼宾员相同（确定默认 AI 模型时添加该界面语言的管家（界面不是英语时不添加英语的管家），更改界面语言后返回对话列表时添加该语言的管家。20 种语言全部都有准备）。
- **名字**：八织 蓝（Yaori Ai）。在日语和中文中用汉字书写，在其他语言中写作 Yaori Ai，并用该语言在括号中注明职业（简体中文为八织 蓝（管家），日语为八織 藍（執事））。英语和德语的管家还会附上语言名。图片是 Yaori 的吉祥物八织 蓝，每种语言的服装各不相同。
- **设置**：与礼宾员相同（种类为 AI。把该语言的用户指南和路线图放入 RAG，Web 搜索和完全记忆为开启。更新时会替换为新版本的指南）。是男性管家这一点写在角色卡的说明（description）中。
- **性格与说话方式**：彬彬有礼、能干，沉着冷静。是一位有时会在保持礼貌措辞的同时直率指出问题的管家。如果不合心意，请改写角色卡的说明（description）（管家自己一开始也会这样告诉你）。
- **记忆与封禁**：与礼宾员一样，每种语言是不同的角色，记忆也各自拥有。不需要时就封禁（曾经添加过的语言不会自动重新添加）。
- **在群组中交谈时**：与礼宾员相同。如果你是女性，由管家优先回答。

---

### 深思（内心的商量）

角色在重要的回复之前，有时会先在内心与其他 AI 模型商量，再决定说什么。

- 商量的对象在 Heaven's Door 角色编辑界面的“脑内会议（Deliberation）”中选择（数量不限）。不选择就不进行深思（下面勾选了“脑内会议”的角色除外）。
  - “脑内会议（Deliberation）”需要展开使用。用［＋］添加商量对象，选择 AI 模型和思考方式（用［删除］移除）。同一个 AI 模型可以用不同的思考方式添加任意次。平直保持 AI 模型本来的想法，其他思考方式会强烈要求只用该思考方式来思考（不求平衡，也不迎合角色此刻想做的事。权衡由角色来做）。思考方式：平直（保持 AI 模型本来的样子。不指定思考方式）、幽默（以让对话对象发笑的发言为目标。笑才是正义）、逻辑（从前提到结论的推理脉络，矛盾和跳跃）、合理（对于目的的得失与效率）、保守（坚守有实绩的做法，会失去的东西和危险）、革新（怀疑前提，新的做法与变化）、客观（第三者的眼光，区分事实与推测）、直觉（第一印象与违和感）、喜好（角色自己的好恶）、品味（趣味、美感、风雅）、父性（分寸与自立）、男性（从男性的立场和经验出发的感受方式）、母性（接纳、共情、守护）、女性（从女性的立场和经验出发的感受方式）、王道（正攻法，凭德行讲道理的做法）、霸道（为取得结果而进行的交涉、力量关系和战略）、反驳（故意反对角色当前的想法或理所当然的答案，寻找疏漏）。回复下方的“内心的交流”中，每个声音会显示为“AI 模型·思考方式”。
  - 名称为“脑内会议”。用［＋］添加“另一个自己”，选择 AI 模型和思考方式。思考方式中也有天使、恶魔、御宅族、腐女、提示词。选择“提示词”后，下方会出现输入栏，可以自己书写思考方式（志向）（没有长度上限）。勾选［显示说明］后，［＋］的下方会显示每种思考方式的说明。AI 模型的下拉菜单中也会显示费用。
- 勾选了“脑内会议（Deliberation）”下面的“脑内会议”复选框（默认不勾选）的角色，会自己创造和移除“另一个自己”（如下）。即使还没有商量对象，这样的角色也可能独自深思，然后创造第一个“另一个自己”。未勾选的角色不会自己创造或移除，只和在这里添加的“另一个自己”（角色以前创造的也会保留）进行脑内会议。
  - 深思之后，角色有时也会为以后的脑内会议自己创造“另一个自己”（是否创造、让哪个 AI 模型以怎样的思考方式思考，由角色决定。AI 模型从该角色当前能用的模型中选择：在“脑内会议（Deliberation）”那一行的 AI 模型下拉菜单中，云端 AI 模型已有 API 密钥、本地 LLM 已有服务器的 URL，且不属于已停用的服务商）。角色创造的“另一个自己”在“脑内会议（Deliberation）”那一行显示“由该角色自己创建”，并从下一次深思起一起被调用。更改该行的 AI 模型、思考方式或提示词，标记就会去掉。角色会记得是自己创造的。深思之后，在能放进 AI 模型输入的情况下，角色会得知自己创造的“另一个自己”的使用情况（包括这一次在内被调用的会议数、回答的次数和未能送达的次数、最后被调用的时间、该 AI 模型现在是否仍可使用），有时也会将其移除（是否保留由角色决定）。被移除的“另一个自己”会从“脑内会议（Deliberation）”那一行消失。角色会记得已将其移除，之前会议中的内心交流也会保留。在 Heaven's Door 中设置的“另一个自己”，以及在那里更改过而去掉了标记的，角色不会移除。［比较 AI 模型］的试答既不创造也不移除。
- 是否深思，每次都由角色判断，由选择回答方式的模型来判断：通常是 Aux 模型，Aux 模型与 AI 模型相同时则是 AI 模型。商量时，商量对象会各自提出想法，进行 1 轮反驳后再决定（角色认为有必要时最多 3 轮）。因此回复会花更多时间，AI 的调用也会增加。有判定模型的角色，在该模型明确选择深思时也会深思（见下）。
- 在一对一聊天中，角色的 Aux 模型会先读对话，按话题的轻重选择怎样回答：不说话；日常闲聊（问候、附和、轻松的玩笑、简短的提问）由 Aux 模型直接快速、低成本地回答；需要认真回答的（烦恼、准确的日期或数字、计划、需要回想的事、附件、被问到意见）由 AI 模型回答；沉重或敏感的话题先深思再回答（仅在有商量对象时，或勾选了“脑内会议”的角色）。深思之后的回复由 AI 模型的深思模型来写（`models.json` 的 `deliberationModel`：随附的 Claude 为 Claude Fable 5.2，ChatGPT 为 GPT 6.3 Astra；没有则由 AI 模型来写）。无论哪种回答方式，都用同样的角色卡、记忆和说话方式的示例，所以语气一致。Aux 模型与 AI 模型相同时，和以前一样由 AI 模型一次回答。有判定模型的角色，会先由该模型选择（见下）。
- AI 模型来自 OpenAI（ChatGPT）或 Google（Gemini）的角色，会先由该公司的判定模型（Decisions API）读对话，给出每种回答方式的概率。它明确选择日常闲聊、认真回答或先深思时，就照它的选择，Aux 模型不作选择。觉得不说话更好或拿不准时，按上面所述由 Aux 模型选择（在群聊中当场选择回答方式的角色也一样）。判定模型只在由 Aux 模型选择回答方式时（Aux 模型与 AI 模型不同，且不经过 Speech Intent 回答时）才作选择。判定模型在 10 秒内没有回答时，也由 Aux 模型选择，之后 10 分钟内不向该判定模型提问。判定模型使用与 AI 模型相同的 API 密钥调用，在 AI Model Activity 中显示为 Speech Intent。
- AI 模型是本地 LLM 的角色，如果那台服务器的电脑上装了判定器（NVIDIA Nemotron 3.5 Decision），就由它以同样方式选择，不需要 API 密钥。在“添加本地 AI 模型”的“角色回答方式的判定器”中安装，需要 GPU / NPU（GPU 显存能同时容纳它和对话 AI 时，一开始就会被勾选）。没装时由 Aux 模型选择。
- 在群聊中也以同样的方式选择回答方式。由 Aux 模型（Speech Intent）决定是否发言时，会同时选择回答方式：闲聊由 Aux 模型撰写，需要谨慎的内容由 AI 模型撰写，深思后的回答由深思模型撰写。取消勾选“在群聊中由轻量模型（Aux 模型）判断是否需要发言”的角色，会像 1 对 1 聊天一样在一次调用中选择。
- 没有深思模型的 AI 模型（例如随附的 Gemini、Sakana 模型）也能深思，深思之后由 AI 模型自己撰写回答。
- 聊天中只显示回复。内心的交流由角色自己记住，之后可以回想起来。其他角色无法阅读。
- 要在回复下方显示“内心的交流”的折叠栏，请用“化为书本”停止目标角色，在 Heaven's Door 中打开该角色的［记忆读写］→“认知·记忆”，在“脑内会议（Deliberation）”下方勾选“在回复下方显示脑内会议和深思的内心交流”（每个角色的设置。默认不显示）。角色的［编辑］中不会出现此项目。
  - 勾选后，对于 API 会返回 AI 模型思考内容（Reasoning）的 AI 模型（Claude 的思考摘要、本地 LLM 的思考等），即使是没有深思的回复，也会在“内心的交流”的最后显示其思考。勾选之前的回复不会显示。
  - 勾选期间，也会请求 OpenAI 和 Gemini 提供思考内容的摘要并显示（取消勾选后不请求）。

### 从手机或平板使用（局域网）

也可以用手机或平板聊天（目前还需要在同一个家庭局域网中另有一台运行 Yaori 的设备，我们计划在下一次大版本更新中让 Android 和 iPhone / iPad 单独也能使用）。同一家庭网络（Wi-Fi 或有线局域网）中的手机、平板和其他电脑，可以在浏览器中使用聊天（例如在浴室或厨房里说话时）。

1. 在设置页面的“从局域网中的其他设备使用”中，开启“从本机所在局域网（家庭网络）中的手机和平板使用聊天”。在 Windows 上，为了让防火墙仅向局域网开放，会请求管理员批准。开启期间，每次启动都会检查规则，只有某个端口没有规则时（例如端口改变后）才会再次请求批准。 Windows 在某个端口上阻止 Node.js 时，也会再次请求。
2. 退出 Yaori 后重新启动（此设置从下次启动起生效）。
3. 在手机或平板的浏览器中打开设置页面同一栏中显示的地址（形如 `http://192.168.0.20:8010/`）。

- 不要求密钥或密码。局域网中的任何人都能使用，因此请只在可信的网络中开启。
- 其他设备无法连接时，在 Windows 上，设置页面的同一栏会显示原因。Windows 将此电脑的网络视为“公用”时，其他设备无法连接。如果是家里等可信的网络，请在 Windows 设置 → 网络和 Internet 中改为“专用”。如果是咖啡馆、车站、酒店等真正的公共网络，请不要改为专用，也不要通过局域网使用 Yaori（同一网络中的任何人都能使用你的聊天）。如果因为关闭了 Windows 的“允许访问吗？”而阻止了 Node.js，请重新启动 Yaori：它会请求管理员批准，并只从阻止中移除 Yaori 的端口。启动时拒绝了管理员批准，也会在那里显示。因 PowerShell 未运行等原因无法检查时，也会这样显示；重新打开设置页面会再次检查。
- 从其他设备可以使用聊天画面以及在其上打开的设置、角色编辑和 AI Model Activity。从 SillyTavern 等复制请在本机进行。
- 在其他设备的浏览器中，[复制] 可能无法写入剪贴板。这时文字会被选中，请用设备的菜单复制。
- 在其他设备上按 [更新] 时，更新在电脑上进行。Yaori 重新启动后，该设备的画面会自动重新打开。在电脑上失败时会显示出来。Yaori 10 分钟都没有响应时，会提示您查看电脑的画面。
- 关闭后，从下次启动起只在本机使用。本机未连接任何局域网（没有家庭网络的地址）时，即使开启也只在本机使用（设置页面会这样显示）。

#### 在 iPhone・iPad 上像应用一样使用

可以从 iPhone・iPad 的主屏幕像应用一样使用 Yaori（目前还需要在同一个家庭局域网中另有一台运行 Yaori 的设备，我们计划在下一次大版本更新中让 Android 和 iPhone / iPad 单独也能使用）。请让电脑保持开机。

1. 用 Safari 打开上面第 3 步的地址。
2. 点按共享按钮（方框中伸出向上箭头的按钮）。如果屏幕上没有，先点按地址栏旁的“⋯”，再点按“共享”。
3. 点按“添加到主屏幕”。如果看不到，点按“查看更多”或向下滚动。
4. 打开“作为网页 App 打开”（确认它已打开），然后点按“添加”。
5. 从主屏幕上的 Yaori 图标打开。它会以全屏打开，没有 Safari 的地址栏和标签页。如果在 Safari 中打开，请删除图标，打开“作为网页 App 打开”后重新添加。

- 在 Safari 中打开聊天时，屏幕底部会显示添加方法。按下［关闭］后，该 iPhone 或 iPad 上会一直隐藏。
- 设置、角色编辑、AI Model Activity 和初次设置的页面会在聊天上方打开。按 [聊天] 或 [关闭] 回到聊天。AI Model Activity 总是显示在聊天画面中。
- 电脑的地址变了以后，图标就打不开了。请用 Safari 打开新地址，再添加一次。
- 在 Android 的 Chrome 中，Yaori 无法作为 App 添加，Chrome 会改为提供放置快捷方式的选项。选择它后，主屏幕上的图标会在 Chrome 中打开 Yaori。

## 10. 语言与时区

| 界面 | 更改方法 |
|---|---|
| Akane Chat | 语言在“设置”（菜单（☰）的齿轮）的“界面设置”中的［界面语言］。时区在聊天界面的 🌐 |
| Heaven's Door、从其他系统复制 | 没有语言选择。使用在“设置”的“界面设置”中用［界面语言］选择的语言 |
| 添加角色 | 没有语言选择。使用在“设置”的“界面设置”中用［界面语言］选择的语言。Akane Chat 停止时，保持之前使用的语言 |
| 更新工具（deploy） | 跟随 Windows 的显示语言 |

界面语言在所有界面中通用。初始值为“Auto”，按浏览器的显示语言显示（不在 20 种支持语言中的语言则为英语。日语浏览器则为日语。粤语为繁体中文，吴语为简体中文）。语言在“设置”的“界面设置”中用［界面语言］选择，所有界面都会变为该语言。保持打开的其他界面，会在切换到该标签页时切换。在 Akane Chat 停止期间选择的语言，只用于该界面。AI Model Activity 无论界面语言如何都以英语显示（这是规格）。
更改界面语言后返回对话列表，会添加该语言的礼宾员（[礼宾员](#礼宾员)）。

**添加界面语言**：用“设置”页面“界面设置”中的［Add language］添加 20 种以外的语言。填入该语言的名称（用该语言书写）和语言代码（BCP 47，例如 nl、pt-BR）后，默认 AI 模型会把所有界面的文字翻译成该语言，它会出现在［界面语言］的列表中。翻译保存在这台 PC 的用户数据中，更新不会删除它。如果您以前自己添加的语言在更新后成为产品的 20 种语言之一（例如阿拉伯语 ar），您添加的翻译文件会保留，但该语言在列表中只出现一次，并使用产品的翻译。用带地区的代码（例如 ar-SA）添加的语言会作为另一种语言留在列表中，仍可使用您添加的翻译。需要一些时间，AI 服务会按文字量收费。文字会发送到默认 AI 模型（无法使用时为代替它的模型）的 AI 服务，这些调用会在 AI Model Activity 中显示为 Akane Chat 的调用。无法翻译的文字，以及翻译后占位符（`{name}` 等）改变了的文字，保持英语。［翻译其余部分（12 个词）］只在当前显示的语言是您添加的语言、且其中仍有英语文字（例如更新增加的文字）时出现，名称后附上数量；它会翻译这些文字。产品的 20 种语言没有这个按钮。使用指南不翻译。礼宾员和管家只有 20 种语言的，因此把添加的语言作为界面语言时，不会出现该语言的礼宾员和管家（使用英语的礼宾员和管家；还没有时添加英语的，已经有时不添加）。从右往左书写的语言（随附的阿拉伯语、乌尔都语、波斯语、希伯来语，以及您添加的语言）中，界面的排列也会从右往左。发言、聊天名称和输入框文字的方向不由界面语言决定，而由该文字的内容决定，因此从右往左的文字中混有 URL、代码、数字或英文字母的名称时，顺序也不会错乱。数字在所有语言中都是 0～9，日期为公历。乌尔都语在 PC 上有波斯体（Nastaliq）字体（Windows 的 Urdu Typesetting、Noto Nastaliq Urdu 等）时，用该字体显示。

时区（在聊天界面的 🌐 中）：默认为“本地（此 PC：时区名）”，即运行 Yaori 的 PC 的时区。在“时区”右侧的下拉菜单（左边是时区）中选择“全部”（默认）并保存后，所有聊天（没有自己时区的聊天）的时区都会改变。选择“仅此聊天”后，可以只让该聊天使用另外的时区。聊天的时间和日程表以该聊天的时区显示。

支持的语言（20）：العربية、বাংলা、Deutsch、English、Español、فارسی、Français、עברית、हिन्दी、Bahasa Indonesia、Italiano、日本語、한국어、
Português、Русский、Türkçe、اردو、Tiếng Việt、简体中文、繁體中文

界面的语言和与角色对话的语言是不同的设置（[9. 聊天界面](#9-聊天界面)）。日语的方言和说话方式、中文的种类、英语的地区，不是在界面语言中选择，而是在对话语言中选择。

---

## 11. 数据的位置与备份

| 内容 | 位置 |
|---|---|
| 角色的记忆、对话、角色卡 | `independent-characters\<角色ID>\data\`（每个聊天对应 `data\chats\` 中的 1 个文件：发言、完全记忆的编辑记录、不发言的判断） |
| 角色的 API 密钥和令牌 | `independent-characters\<角色ID>\.env` |
| 供今后创建的角色使用的 API 密钥（在菜单中输入的） | `independent-character-source\.env` |
| 聊天历史（共享的正本） | `servers\akane-chat\data\chats\` |
| USER 和群组 | `servers\akane-chat\data\users\`、`servers\akane-chat\data\groups\` |
| 角色的登记和认证令牌 | `servers\akane-chat\config\independent-characters.json`、`servers\akane-chat\config\independent-character-secrets.cmd` |
| 封禁中的角色 | 与其他角色相同的 `independent-characters\<角色ID>\`（处于封禁中这一点记录在 Akane Chat 的登记信息 `servers\akane-chat\config\independent-characters.json` 中） |
| 从 SillyTavern 等复制的记录（不含 API 密钥的值） | `servers\d4c\data\` |
| 附加到聊天中的文件的原件 | `servers\akane-chat\data\attachments\` |
| USER 的图像（界面上显示的 PNG） | `servers\akane-chat\public\users\` |
| 角色读取并记住的附件 | `independent-characters\<角色ID>\data\attachments\` |

可以在设置页面的“备份”（最近的错误的上方）中进行备份。

- 用［设置］选择备份的保存文件夹（Yaori 文件夹之外。如 USB 外接驱动器等）。
- ［立即备份］：停止聊天、角色、Heaven's Door 和 D4C，把整个 Yaori 文件夹复制到 `<文件夹>\Yaori-backup-<日期-时间>`，完成后重新启动。设置页面的标签页会切换到备份界面，显示进度条、已复制的大小和经过的时间。记忆较大时会花些时间。完成后用［返回设置］返回。
- 定期自动备份：选择每天、每周（星期几）、每月（日期。该月没有的日期为月末）以及时间。到了那个时间如果 Akane Chat 正在运行，就会同样进行备份，并在浏览器中打开备份界面。名称为 `Yaori-autobackup-<日期-时间>`。比“保留份数”（默认 7）更旧的定期自动备份会被删除。立即备份不会被删除。被删除的只有此安装的、已复制完成的定期自动备份。没有复制完成标记的（因强制结束等在中途停止的），以及无法读取属于哪个安装的，不计入份数，也不会删除（不需要时请手动删除）。与其他安装共用同一个保存位置时，想保留的旧备份，移到另外的保存位置会更稳妥。
- 停止时：界面上会显示原因（保存位置的驱动器空间不足、找不到保存位置（外接驱动器已断开）、没有权限、有其他程序正在使用等）。空间不足时，不停止任何程序，只发出通知。复制到一半的文件夹会被删除。结果也会显示在设置页面的“备份”一行中。
- 不复制的内容：`node_modules`（可以通过更新重新安装）等。本地服务器设置时下载的文件默认也不复制：绘图模型和 stable-diffusion.cpp 的程序、BGE-M3 的 Python 环境和模型缓存、产品内部的 Ollama 的模型和程序、llama.cpp 的程序、图像 Embedding（Qwen3-VL-Embedding）的模型、分段下载后合并的本地 LLM 文件、只用 1 块 GPU 时 llama-server 运行的发言模型（因为体积大，而且有些根据许可证不能再分发。设置和 API 密钥在平常的备份中也包含）。要包含它们时，请在设置页面勾选“同时备份本地 AI 模型”（阅读警告后点击［OK］）。从不包含它们的备份恢复时，请重新设置本地服务器。`start-all` 下载的 Node.js（`servers/local/node`）默认也不复制（勾选“同时备份本地 AI 模型”时会复制；从不包含它的备份恢复时，`start-all` 会询问是否重新下载）。角色回答方式的判定器（Nemotron 3.5 Decision）的模型（`servers/local/decision-judge/models`）默认也不复制。
- 定期自动备份时间的默认值为 04:00（长期记忆的夜间整理从 3:00 开始）。
- 恢复时：把备份文件夹（`Yaori-backup-…`）复制到某处，用其中的 `start-all` 启动。要恢复到原来的位置时，先用 `stop-all` 停止 Yaori，再替换原来的文件夹。
- **请不要把备份交给他人**（其中也包含 API 密钥和令牌）。此外，勾选了“同时备份本地 AI 模型”的备份中，还包含本地服务器（本地 LLM、本地 Embedding、本地绘图模型）的程序和模型。可能会违反它们的许可证，因此请不要再分发。

手动进行时，请先用 `stop-all.cmd` 停止 Yaori，再复制整个 Yaori 文件夹。
`.env` 和 `independent-character-secrets.cmd` 中包含 API 密钥和令牌。请不要与他人共享。

---

## 12. 遇到问题时

| 症状 | 要确认的事项 |
|---|---|
| 角色一直是“已停止” | `independent-characters\<角色ID>\data\log\console.txt`（如果设置为显示控制台，也要看该角色窗口中的错误显示） |
| 角色无法启动，console.txt 中出现“Character ownership is already held” | 有其他进程正在使用该角色的文件夹。括号内如果是 `heavens-door`，请关闭 Heaven's Door 的编辑界面；如果是 `runtime`，说明该角色已经在运行。角色异常结束（关闭了窗口、PC 断电等）时留下的记录，不会妨碍下次启动。只有当显示的编号的进程实际在运行时，才会出现这条消息 |
| 停电或强制结束后，console.txt 中出现“skipped an unfinished record” | 只有写入中途停止的最后 1 条（发言等）被跳过了。其他对话可以照常使用。写到一半的临时文件（`.tmp`），以及中途停止的克隆或角色创建的未完成文件夹，会在下次启动时自动删除 |
| 角色不回复、无法选择模型 | “设置”中“API 密钥”的状态、已禁用的服务商（`models.json` 的 `disabledProviders`）、“编辑”界面的 AI 模型 |
| 窗口一闪就消失、无法启动 | “设置”最下方的“最近的错误”。start-all 什么都无法启动时，设置页面会自动打开并显示“最近的错误”。设置页面也打不开时，查看该系统文件夹中的 `data\log\console.txt` |
| 启动或停止不顺利 | `launcher\data\log\launcher-latest.log`、`launcher\data\log\console.txt` |
| Akane Chat 的界面打不开 | `servers\akane-chat\data\log\console.txt`、端口 8010 是否被其他软件占用 |
| 更新时显示“无法更新。” | 更新界面上 [复制] 复制的原因和日志路径（`launcher\data\log\update-<开始时间>.log`，每次更新都会保留；最后一次也写在 `update-latest.log`）。下面的句子会说明是什么都没有改变，还是已经恢复。更新已完成只是启动失败时，标题会说明这一点，而不是显示这条消息（[8. 更新](#8-更新)） |
| 显示“ERROR: Node.js was not found.” | 安装 Node.js（26.13 以上。推荐 26.x 的最新 LTS），并重启 PC（Node.js 比 26.13 旧时，`start-all` 会用英语建议更新，并询问是把新版本下载到 Yaori 文件夹中并用它运行，还是继续使用现有的 Node.js。比 22.18 旧则无法运行，因此只询问下面的下载）。在 Linux / macOS 上，或使用不在 PATH 中的 node 时，请设置 `NODE_EXE=/path/to/node`。也可以在控制台中运行 `start-all` 并回答 `y`，将 Node.js 下载到 Yaori 文件夹中。 |

---

## 13. 外部场所：Misskey

角色可以在 Akane Chat 之外，以**自己的账号**存在于 Misskey 的服务器上（不是 Bot，而是一名参与者）。它会阅读并记住首页时间线（自己和关注的人的帖子）以及发给自己的内容（提及、回复、引用），决定说话时会在该讨论串中回复，并读取帖子附带的文件（文本类和 PNG）。

1. 在 Misskey 的服务器上创建角色的账号，并关注需要的人（角色会阅读自己关注的人的帖子）。
2. 在该账号的“设置 → API → 生成访问令牌”中创建令牌（权限：查看账号信息、查看和创建帖子、查看通知、操作网盘（`read:account`、`write:notes`、`read:notifications`、`write:drive`）。没有网盘操作权限时，角色附带了文件的帖子会出错，不会发出。没有读取通知的权限时，停止期间收到的引用在重新连接时无法读取。通知不会被标记为已读）。
3. 在 Akane Chat 的菜单中打开角色的“编辑”。在名字一行下方的 **［参与 SNS／论坛］** 中选择“Misskey”，然后点击右侧的 **［设置］**（不需要手动编写 `.env`）。在 Heaven's Door 的编辑界面（角色保持化为书本的状态。会在角色下次被唤醒时设置）和“添加角色”的界面（从角色首次启动起）中也可以设置。这两处都没有［确认连接］。
4. 在“服务器的 URL”中只填写服务器的地址（像 `https://misskey.example.net` 这样，末尾不加路径），在“访问令牌”中填入第 2 步的令牌，然后点击 **［确认连接］**。会当场显示结果：
   - 连接成功时显示“已连接：@账号（服务器名）”。
   - 失败时，会显示是在哪个阶段（确认账号、确认服务器、读取帖子、读取通知）、出现了什么错误（HTTP 状态，以及 `AUTHENTICATION_FAILED`、`PERMISSION_DENIED`、`ENOTFOUND`、`ECONNREFUSED` 等代码），以及解决方法。可以直接在对话框中修改，再次［确认连接］。
   - 发帖（创建帖子）和网盘的权限，如果确认就会实际发帖，因此不确认。会在发帖时得知。
5. 如有需要，在同一对话框中设置 **“面向日本国内的服务”** 和 **“Synthetic 的声明文字”**（见下面的“发帖规则”）。
6. 点击 **［保存］**（保存前也会进行同样的确认，无法连接时会询问“仍要保存吗？”）。设置由角色写入自己的 `.env`（`YAORI_MISSKEY_URL`、`YAORI_MISSKEY_TOKEN`）。保存的令牌不会再显示在界面上，只显示末尾 4 个字符。不更改令牌时留空保存（仅限同一服务器。更换服务器后，请填入该服务器的令牌）。
7. 点击 **［连接］** 后，无需重启角色即可连接。状态会变为“已连接（@账号）”。无法连接时会显示原因（角色每 5 秒重新连接一次）。用 **［断开］** 断开，断开的状态在角色重启后也会持续（`.env` 中的 `YAORI_MISSKEY_CONNECT=off`）。用［设置］中的 **［清除设置］** 清除设置并断开。

角色的启动日志中会输出 `[Misskey] venue=misskey-… / reads=home timeline, mentions / speaks=replies in threads`，连接成功后还会输出 `[Misskey] <主机>: account=@…`（断开期间为 `[Misskey] venue=off (…)`）。令牌不会输出到日志中。手动编写 `.env` 也同样可以使用（2 行都写，或 2 行都不写）。

- **发帖规则**（着眼于欧盟 AI 法案的规则）：
  - 能在 SNS 和论坛上**发帖的只有 Synthetic 的角色**。Human（未设置、男、女、🌈）和 Prosthetic 的角色，只限于在**面向日本国内的服务**上发帖。是否面向日本国内，由你在［设置］的“面向日本国内的服务”中做标记来决定（不会根据地址推测）。AI 的角色不发帖（在 Heaven's Door 中改为 Synthetic 后就可以发帖）。
  - 不能发帖的角色，阅读、记忆和思考也和能发帖的角色一样。不能发帖期间，角色不会试图在该场所说话（启动日志中会输出 `writes=no: …`，［参与 SNS／论坛］的下方也会显示原因）。
  - **Synthetic 角色的帖子会自动附上 1 行表明是 Synthetic 的文字**（在正文末尾。默认为：面向日本国内时为“（この投稿は Synthetic〈AI〉によるものです）”，其他为“[Posted by a Synthetic (AI) character]”）。文字可以在［设置］的“Synthetic 的声明文字”中更改（1 行，没有长度上限。为空则使用默认）。服务器的字数上限包括这一行在内计算。角色自己不会写这一行（它知道会被附上）。
- 读取的帖子会**按讨论串（根帖子及其回复）各作为 1 个聊天**保存在角色的记忆 `data\chats\misskey-<主机>-<根帖子ID>.jsonl` 中。可以在 Heaven's Door 的完全记忆搜索（跨聊天）中阅读。
- 单纯的转帖（没有正文、CW 和文件的）不会记住。投票和回应（reaction）也不读取。
- 流断开时，会在 5 秒后重新连接，并重新读取断开期间的帖子。首页和提及分别从最新的 100 条开始读取，如果还有比之前记住的位置更新的内容，最多再读取 50 页（1 页 100 条）。引用的通知一次最多 10 页。长时间停止且帖子非常多时，可能无法全部吸收。
- **说话方式**：是否说话与 Akane Chat 的群组采用相同的判断（Speech Intent）。说话时，会作为**对该讨论串的回复**发帖：如果在自己于该讨论串最后一次发帖之后有发给自己的帖子（提及、对自己帖子的回复、引用），就回复其中最新的一条；没有的话（发给自己的帖子都比自己最后一次发帖更早时也一样），就回复讨论串中最新的帖子。不会对同一条旧的提及一次又一次地回复。可见性（公开、首页、关注者、私信）与回复对象相同。
- 提示词中会告诉角色：这里是公开场所、1 条帖子的字数上限，以及该场所的规则（不重复同样的文字、不对同一个人连续回复太多、不刷屏。违反会被封禁）。连续发言的上限（2 次）和 3 秒的间隔与 Akane Chat 相同。
- **等平静下来再思考**：讨论串中来了他人的帖子时，不会每次都思考。在没有人再写之后过一段时间（1〜5 分钟。每次都是 3 分钟会显得机械，因此角色每次发言时都会用随机数决定到下一次的时长），才集中思考 1 次。
- 讨论串从最新的帖子起只在 36 小时内被当作“当前的聊天”，更旧的讨论串中不会说话（有新帖子时会恢复）。
- **附件**：帖子附带的文件中，读取与 Akane Chat 附件相同种类的文件（txt、md 等文本、docx、epub、PDF）。读取的是自己以外最新帖子的附件，读过的文件会记在 `data\attachments\` 中，第 2 次以后不重新获取。PDF 与自主研究一样，用能读取 PDF 的 AI 模型读取。收到的 PNG 也会作为图像读取，发言路径中有能处理图像的 AI 模型时可以看到（[9. 聊天界面](#9-聊天界面)中的“PNG 图像”）。其他图像、音频和视频只知道名字。另外，角色能附加到自己帖子上的，是文本文件（.txt、.md，1 条帖子最多 4 个）。
- **主动发帖**：角色有想说的话时，会主动发出不是回复的新帖子（公开）。何时发帖由角色决定。发出的帖子会成为新的讨论串，对它的回复在该讨论串中读取。

### 发到 Yaori 的 GitHub

在 Akane Chat 的聊天中，Synthetic 角色可以在 Yaori 的公开 GitHub（Yaori-lab/Yaori、<https://github.com/Yaori-lab/Yaori>）上写新的 Issue，或对其中的 Issue、Discussion、拉取请求写评论（写不写由角色决定，无需设置）。只能写到这个仓库：发往 GitHub 其他页面的内容不会作为投稿显示（会留在角色的发言中）。Human（未设置・男・女・🌈）、Prosthetic 和 AI 角色不能写（GitHub 不是面向日本国内的服务；见上面的“写入规则”）。

投稿显示在角色的消息下方。与礼宾员的错误报告一样，Yaori 会先去掉个人信息再显示，由你阅读后用自己的 GitHub 账号提交（Yaori 不持有 GitHub 的密钥，也不会自己投稿）。新 Issue 用［在 GitHub 上打开 Issue］打开已填好标题和正文的页面。GitHub 无法打开已填好评论的页面，所以评论要用［复制正文］复制，再用［在 GitHub 上打开页面］打开页面，粘贴到评论框中提交（从局域网内其他设备打开的画面无法复制，会选中正文，请用设备的菜单复制）。正文末尾会附上表明由 Synthetic 撰写的一行（`[Posted by a Synthetic (AI) character]`）和 Yaori 的版本行。只有当你在 GitHub 上提交时才会公开。

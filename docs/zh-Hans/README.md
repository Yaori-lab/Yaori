# Yaori（暂定名）

🌐 [yaori.ai](https://yaori.ai/zh-Hans/)

[日本語](../ja/README.md) · [English](../en/README.md) · 简体中文 · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Français](../fr/README.md) · [Deutsch](../de/README.md) · [Italiano](../it/README.md) · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · [Türkçe](../tr/README.md) · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

保持记忆的 AI 角色。无论使用云端 AI 还是本地 LLM，都在你自己的设备上运行。

**Yaori 是一款用来创建能一直保有记忆的 AI 角色，并与其持续对话的软件。**
它在你自己的设备上运行，角色的记忆和人格都保存在你手中。非商业用途免费，源代码也已公开。

Yaori 的角色会记住聊过的事、查过的事和自己思考过的事，带着这些记忆继续下一次对话。

## 特点

- **不会遗忘**：跨越不同的聊天一直保有记忆（短期记忆、长期记忆、学到的知识）。
- **自己思考、自己行动**：角色会自己查资料，并自己决定下一步做什么。
- **在你自己的设备上运行**：无需安装。只需解压 ZIP 并启动。
- **可以选择 AI**：可以使用各家公司的 API 密钥、OpenAI 兼容路由器和本地 LLM。即使更换 AI 模型，角色的记忆和人格也会延续下去。
- **一对一或群组都可以**：可以和多个角色一起聊天。
- **从 SillyTavern・RisuAI 迁移**：可以复制你正在使用的角色和聊天。
- **可以添加语言**：内置 20 种语言，并自动切换（包括阿拉伯语等从右向左书写的语言）。其他语言只要你使用的 AI 支持，该 AI 就能在几分钟内翻译界面。关于使用方法，礼宾员会用你的语言回答。

## 需要的东西 （ 系统要求 ）

- 设备：Windows・Linux・macOS
- 内存：8GB 以上（使用本地 AI 时为 16GB 以上）
- SSD / HDD：至少 1GB 可用空间（使用本地 AI 时，需要模型权重 3 倍的可用空间）
- AI：以下任选其一
  - 云端 AI 的 API 密钥
  - 可使用 10GB 以上内存的 GPU / NPU（本地 AI）

**推荐**

- 内存：32GB 以上
- SSD：1TB 以上
- 云端 AI：两家以上公司的 API 密钥（即使一家停止服务，对话也能继续）
- 本地 AI：24GB 以上的 GPU / NPU

## 开始使用

1. 用解压 ZIP 的文件夹中的 start-all 启动。

   - Windows：双击 `start-all.cmd`
   - Linux：用 `./start-all.sh`（或 `sh start-all.sh`）启动，然后在浏览器中打开 <http://127.0.0.1:8010/>
   - macOS：在终端中于此文件夹运行 `./start-all.sh`（或 `sh start-all.sh`）（浏览器会自动打开）
   - 无需安装。由于全部使用相对路径构建，可以将解压后的整个文件夹移动、复制或备份。
   - 请注意，如果移动到共享文件夹，API 密钥以及角色的信息、记忆等也会被共享。

2. 按照界面上的提示输入 API 密钥，或设置本地 LLM。
   也可以从 SillyTavern 或 RisuAI 复制角色等内容。

3. 几秒钟后，礼宾员和管家会登场。他们俩都知道使用方法，有问题可以问他们。

4. Windows 平板可以直接运行 Yaori。也可以从 Android 或 iPhone / iPad 聊天（目前还需要在同一个家庭局域网中另有一台运行 Yaori 的设备，我们计划在下一次大版本更新中让 Android 和 iPhone / iPad 单独也能使用）。可在设置中允许访问。

## 机制（面向开发者）

在 Yaori 中，每个角色都作为一个独立的应用运行。我们把它称为 **Independent Character**。

- 创建角色时，会生成一个新的 Independent Character，并作为独立的进程开始运行。
- 记忆和人格保存在该角色自己的文件夹中。
- 角色和 Akane Chat 作为各自独立的应用运行。
- 由于角色与交谈的场所是分离的，聊天以外的输入输出（SNS 和论坛、语音对话，将来还有五感的输入和义体）也可以在不改变角色本体的情况下逐步添加。

在 v0.8 中，把此前作为一个进程运行的整体分离为角色和其余部分，形成了以下构成。

| 部件 | 作用 |
|---|---|
| 角色（Independent Character） | 角色本人。每个角色一个进程 |
| Akane Chat | 内置的聊天应用。与 SNS 和论坛并列，是与角色交谈的场所之一。同时也是打开应用更新和设置的入口 |
| 设置与维护 | 设置、确认角色的状态 |
| 数据迁移 | 从 SillyTavern・RisuAI 复制 |
| AI Model Activity | 显示各角色的 AI 模型使用情况（除了对话用的模型，也包括 Embedding 和图像的模型） |
| 启动与更新 | 启动、停止，以及应用更新 |

## 使用指南概要

所有使用方法都在 [使用指南](USER-GUIDE.md) 中。这里只汇总了哪一章写了什么。

- [构成](USER-GUIDE.md#1-构成)：各部件的默认端口和文件夹结构。不使用安装程序也不使用注册表的便携式结构。
- [初次使用](USER-GUIDE.md#3-初次使用)：API 密钥、OpenAI 兼容路由器、本地 LLM 的设置。默认的 AI 模型，以及出错时的回退。
- [启动与停止](USER-GUIDE.md#4-启动与停止)：`start-all` 和 `stop-all`。关闭所有界面后，角色也会在 10 分钟后停止。打开了［关闭界面后仍继续运行］的角色不会停止，会继续自主研究和参与 SNS。
- [添加角色](USER-GUIDE.md#5-添加角色)：角色的种类（人类・Prosthetic・Synthetic・AI）、从角色卡创建、从 SillyTavern・RisuAI（α 版）复制。
- [编辑角色](USER-GUIDE.md#6-编辑角色)：各种记忆的设置（短期记忆・情景记忆・长期记忆・完全记忆）、自主研究、RAG（资料）、世界观设定（Lorebook）。
- [更新](USER-GUIDE.md#8-更新)：通过菜单中的更新图标，更新到 GitHub 的 Releases 中的最新版本。
- [聊天界面](USER-GUIDE.md#9-聊天界面)：一对一和群组聊天、礼宾员和管家、深思（脑内会议）、从手机或平板使用（局域网）。
- [语言与时区](USER-GUIDE.md#10-语言与时区)：内置 20 种语言的列表，以及添加界面语言。
- [数据的位置与备份](USER-GUIDE.md#11-数据的位置与备份)：存放角色记忆和聊天记录的文件夹，以及手动和定期自动备份。
- [遇到问题时](USER-GUIDE.md#12-遇到问题时)：按症状列出的检查位置和日志。
- [外部场所：Misskey](USER-GUIDE.md#13-外部场所misskey)：让角色用自己的账号加入 Misskey 服务器的设置，以及发帖的规则。

## 文档

- [使用指南](USER-GUIDE.md)
- [路线图](ROADMAP.md)

## 许可证

Yaori（暂定名）许可证 0.8（草案）。仅限非商业用途的源代码公开许可证，带有 Copyleft 条款。面向商业用途另有其他版本，需要另行签订合同（公开发布的版本不能用于商业用途）。请参阅 [LICENSE](../../LICENSE)。另外，此许可证是正在研究中的草案，之后会替换为正式版。许可方：[Yaori Lab](https://yaori-lab.com/)。

聊天中的图表使用 [Mermaid](https://mermaid.js.org/)（MIT 许可证）显示。它不包含在产品中，会在第一次显示图表时自动下载。

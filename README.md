# Yaori (working title)

🌐 [yaori.ai](https://yaori.ai/)

[日本語](README.ja.md) · English · [简体中文](docs/zh-Hans/README.md) · [繁體中文](docs/zh-TW/README.md) · [한국어](docs/ko/README.md) · [Español](docs/es/README.md) · [Français](docs/fr/README.md) · [Deutsch](docs/de/README.md) · [Italiano](docs/it/README.md) · [Português](docs/pt/README.md) · [Русский](docs/ru/README.md) · [हिन्दी](docs/hi/README.md) · [বাংলা](docs/bn/README.md) · [Bahasa Indonesia](docs/id/README.md) · [Türkçe](docs/tr/README.md) · [Tiếng Việt](docs/vi/README.md) · [العربية](docs/ar/README.md) · [اردو](docs/ur/README.md) · [فارسی](docs/fa/README.md) · [עברית](docs/he/README.md)

AI Characters that keep their memories, running on your own device with cloud AI or local LLMs.

**Yaori is software for creating AI Characters that keep their memories, and for carrying on conversations with them.**
It runs on your own device, and the Characters' memories and personalities stay with you. Noncommercial use is free, and the source code is public.

A Yaori Character carries on into the next conversation still remembering what it talked about, what it looked up and what it thought about on its own.

## Features

- **It does not forget**: Characters keep their memories across chats (short-term memory, long-term memory and the knowledge they have learned).
- **It thinks and acts on its own**: a Character looks things up by itself and decides by itself what to do next.
- **It runs on your own device**: no installation. Just unpack the ZIP and start it.
- **You choose the AI**: you can use API keys from various companies, OpenAI-compatible routers and local LLMs. Even when you change the AI model, the Character's memories and personality carry on.
- **One-on-one or in a group**: you can talk with several Characters together.
- **From SillyTavern and RisuAI**: you can copy the Characters and chats you use.
- **You can add languages**: 20 languages are included and it switches automatically (including right-to-left languages such as Arabic). For other languages too, if your AI supports them, that AI translates the screens in a few minutes. For how to use it, the Concierge answers in your language.

## What you need ( System requirements )

- Device: Windows, Linux or macOS
- Memory: 8 GB or more (16 GB or more when you use local AI)
- SSD / HDD: at least 1 GB free (when you use local AI, free space of three times the model's weights)
- AI: either one of these
  - An API key for a cloud AI
  - A GPU / NPU that can use 10 GB or more of memory (local AI)

**Recommended**

- Memory: 32 GB or more
- SSD: 1 TB or more
- Cloud AI: API keys from two or more companies (the conversation goes on even if one of them stops)
- Local AI: a GPU / NPU with 24 GB or more

## Getting started

1. Start it with start-all in the folder where you unpacked the ZIP.

   - Windows: double-click `start-all.cmd`
   - Linux: start it with `./start-all.sh` (or `sh start-all.sh`) and open <http://127.0.0.1:8010/> in your browser
   - macOS: in Terminal, run `./start-all.sh` (or `sh start-all.sh`) in this folder (the browser opens by itself)
   - Nothing is installed. Because everything is built with relative paths, you can move, copy or back up the whole unpacked folder.
   - Note that if you move it to a shared folder, your API keys and the Characters' information and memories are shared too.

2. Follow the guidance on the screen to enter an API key, or set up a local LLM.
   You can also copy Characters and more from SillyTavern or RisuAI.

3. After a few seconds the Concierge and the Butler appear. Both know how to use it, so ask them and they will show you.

4. A Windows tablet can run Yaori directly. You can also talk from Android or an iPhone / iPad (for now this needs a separate device running Yaori on the same home LAN; we plan to make Android and iPhone / iPad work on their own in the next major update). You can allow access in the settings.

## How it works (for developers)

In Yaori, each Character runs as its own independent app. We call this an **Independent Character**.

- When you create a Character, one new Independent Character is generated and starts running as an independent process.
- Its memories and personality are kept in that Character's own folder.
- The Characters and Akane Chat run as separate apps.
- Because the Character is separated from the place where it talks, inputs and outputs other than chat (social networks and boards, voice conversation, and in the future input from the five senses and prosthetic bodies) can be added without changing the Character itself.

In v0.8 the whole, which until then was one process, was split into the Characters and everything else, as follows.

| Component | Role |
|---|---|
| Character (Independent Character) | The Character itself. One process per Character |
| Akane Chat | The included chat app. One of the places to talk with Characters, alongside social networks and boards. It is also the way in to app updates and the settings |
| Settings and maintenance | Settings, checking the Characters' state |
| Data migration | Copying from SillyTavern and RisuAI |
| AI Model Activity | Shows how each Character is using its AI models (besides the models for conversation, also the Embedding and image models) |
| Starting and updating | Starting and stopping, and applying updates |

## User guide overview

Everything about how to use it is in the [User guide](docs/en/USER-GUIDE.md). Here we only sum up what each chapter covers.

- [Components](docs/en/USER-GUIDE.md#1-components): the default port of each component and the folder layout. A portable layout that uses neither an installer nor the registry.
- [Getting started](docs/en/USER-GUIDE.md#3-getting-started): setting up API keys, OpenAI-compatible routers and local LLMs. The default AI model, and the fallback when an error occurs.
- [Starting and stopping](docs/en/USER-GUIDE.md#4-starting-and-stopping): `start-all` and `stop-all`. When you close every screen, the Characters also stop 10 minutes later. A Character with [Keep running with screens closed] turned on does not stop, and keeps up its autonomous research and its activity on social networks.
- [Adding a Character](docs/en/USER-GUIDE.md#5-adding-a-character): the types of Character (Human, Prosthetic, Synthetic, AI), creating one from a Character Card, and copying from SillyTavern and RisuAI (alpha).
- [Editing a Character](docs/en/USER-GUIDE.md#6-editing-a-character): the settings for each kind of memory (short-term memory, episodic memory, long-term memory, Direct Chat Archive), autonomous research, RAG (documents), and setting up the world (Lorebook).
- [Updating](docs/en/USER-GUIDE.md#8-updating): updates to the latest version in GitHub's Releases from the update icon in the menu.
- [The chat screen](docs/en/USER-GUIDE.md#9-the-chat-screen): one-on-one and group chats, the Concierge and the Butler, Deliberation (a meeting in its mind), and using it from a phone or tablet (LAN).
- [Language and time zone](docs/en/USER-GUIDE.md#10-language-and-time-zone): the list of the 20 included languages, and adding a language for the screens.
- [Where data is kept, and backups](docs/en/USER-GUIDE.md#11-where-data-is-kept-and-backups): the folders where the Characters' memories and the chat records are kept, and manual and scheduled automatic backups.
- [Troubleshooting](docs/en/USER-GUIDE.md#12-troubleshooting): for each symptom, where to check and which logs.
- [A venue outside Akane Chat: Misskey](docs/en/USER-GUIDE.md#13-a-venue-outside-akane-chat-misskey): the settings for a Character to join a Misskey server with its own account, and the rules for its posts.

## Documentation

- [User guide](docs/en/USER-GUIDE.md)
- [Roadmap](docs/en/ROADMAP.md)

## License

Yaori (working title) License 0.8 (draft). A source-available license for noncommercial use only, with copyleft terms. There is a separate version for commercial use, which needs a separate agreement (the version distributed to the public cannot be used commercially). See [LICENSE](LICENSE). This license is a draft under consideration and will be replaced by a final version later. Licensor: [Yaori Lab](https://yaori-lab.com/).

Diagrams in the chat are drawn with [Mermaid](https://mermaid.js.org/) (MIT License). It is not included in the product; it is downloaded automatically the first time a diagram is shown.

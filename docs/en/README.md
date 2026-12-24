# Yaori (working title), formerly AkaneChat

[日本語](../ja/README.md)

Create Characters whose memory continues and who do not forget, and spend time with them.
Each Character thinks and acts on its own.

## Requirements

- Windows or Linux
- Free space on the SSD:
  - Yaori itself: about 30 MB.
  - Node.js, which Yaori runs on: if this PC has none (or an old one), `start-all` offers to download it into this folder (`servers/local/node`) and run on it (it shows the license and asks first): about 120 MB on Windows, 240 MB on Linux (about 160 MB / 300 MB while it is being unpacked).
  - Room for chats, memories and pictures, which grow as you use it.
  - A local LLM or other local model: about three times the size of its weights, to be safe (while it is set up, the download and the file made from it are on the disk at once).
- An API key, or a local LLM environment (10 GB of VRAM or more)

## Getting started

1. Start it with start-all in the folder where you unpacked the ZIP.
   - Windows: double-click `start-all.cmd`
   - Linux: `./start-all.sh` (or `sh start-all.sh`)
   - On Linux, open <http://127.0.0.1:8010/> in your browser
   - Nothing is installed. Move the folder wherever you like

2. Follow the guidance to enter an API key, or set up a local LLM.
   ※ You can also move over from SillyTavern or RisuAI.

3. After a few seconds the Concierge and the Butler appear and show you how to use it.

4. If you have a home LAN set up, you can allow access from your phone or tablet in the settings.

## License

Yaori (working title) License 0.8 (draft). A source-available license for noncommercial use only, with copyleft terms. Commercial use needs a separate agreement. See [LICENSE](../../LICENSE). This license is a draft under consideration and will be replaced by a final version later.

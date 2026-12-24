# Yaori (working title), formerly AkaneChat

[日本語](README.ja.md)

Create Characters who keep their memories and never forget, and interact with them.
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
   - On Linux, open <http://127.0.0.1:8010/> in your browser after it starts
   - Nothing is installed. Everything uses relative paths, so you can move, copy or back up the unpacked folder as a whole.
   - If you move it into a shared folder, note that your API keys and your Characters' information and memories are shared too.

2. Follow the guidance to enter an API key, or set up a local LLM.
   ※ You can also move over from SillyTavern or RisuAI.

3. A few seconds later the Concierge and the Butler appear. Both know how to use it, so ask them and they will show you.

4. If you have a home LAN set up, you can allow access from your phone or tablet in the settings.

## License

Yaori (working title) License 0.8 (draft). A source-available license for noncommercial use only, with copyleft terms. For commercial use there is a separate version, which requires a separate agreement (what is distributed to the public cannot be used commercially). See [LICENSE](LICENSE). This license is a draft under consideration and will be replaced by a final version later.

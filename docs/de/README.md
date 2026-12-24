# Yaori (Arbeitstitel), ehemals AkaneChat

[日本語](../ja/README.md) / [English](../en/README.md)

Erschaffen Sie Charaktere, deren Erinnerungen fortbestehen und die nichts vergessen, und verbringen Sie Zeit mit ihnen.
Jeder Charakter denkt und handelt selbstständig.

## Voraussetzungen

- Windows oder Linux
- Freier Speicher auf der SSD:
  - Yaori selbst: etwa 30 MB.
  - Node.js, mit dem Yaori läuft: Hat dieser PC keins (oder ein altes), bietet `start-all` an, es in diesen Ordner (`servers/local/node`) herunterzuladen und damit zu laufen (es zeigt zuerst die Lizenz und fragt): etwa 120 MB unter Windows, 240 MB unter Linux (etwa 160 MB / 300 MB während des Entpackens).
  - Platz für Chats, Erinnerungen und Bilder, der mit der Nutzung wächst.
  - Ein lokales LLM oder ein anderes lokales Modell: sicherheitshalber etwa das Dreifache der Größe seiner Gewichte (beim Einrichten liegen der Download und die daraus erstellte Datei gleichzeitig auf der Festplatte).
- Ein API-Schlüssel oder eine lokale LLM-Umgebung (10 GB VRAM oder mehr)

## Erste Schritte

1. Starten Sie mit start-all im Ordner, in den Sie das ZIP entpackt haben.
   - Windows: Doppelklick auf `start-all.cmd`
   - Linux: `./start-all.sh` (oder `sh start-all.sh`)
   - Unter Linux öffnen Sie <http://127.0.0.1:8010/> im Browser
   - Es wird nichts installiert. Verschieben Sie den Ordner, wohin Sie möchten

2. Folgen Sie den Hinweisen und geben Sie einen API-Schlüssel ein oder richten Sie ein lokales LLM ein.
   ※ Sie können auch von SillyTavern oder RisuAI umziehen.

3. Nach ein paar Sekunden erscheinen der Concierge und der Butler und zeigen Ihnen, wie alles funktioniert.

4. Wenn Sie ein Heimnetz (LAN) eingerichtet haben, können Sie in den Einstellungen den Zugriff von Smartphone oder Tablet erlauben.

## Lizenz

Yaori (Arbeitstitel) Lizenz 0.8 (Entwurf). Eine Source-available-Lizenz nur für nichtkommerzielle Nutzung, mit Copyleft-Klauseln. Für kommerzielle Nutzung ist ein gesonderter Vertrag nötig. Siehe [LICENSE](../../LICENSE). Diese Lizenz ist ein Entwurf in Prüfung und wird später durch eine endgültige Fassung ersetzt.

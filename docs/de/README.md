# Yaori (Arbeitstitel)

🌐 [yaori.ai](https://yaori.ai/de/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Français](../fr/README.md) · Deutsch · [Italiano](../it/README.md) · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · [Türkçe](../tr/README.md) · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

KI-Charaktere, die ihre Erinnerungen behalten – auf Ihrem eigenen Gerät, mit Cloud-KI oder lokalen LLMs.

**Yaori ist eine Software, mit der Sie KI-Charaktere erschaffen, die ihre Erinnerungen behalten, und Gespräche mit ihnen fortführen.**
Sie läuft auf Ihrem eigenen Gerät, und Erinnerungen und Persönlichkeit der Charaktere bleiben bei Ihnen. Die nichtkommerzielle Nutzung ist kostenlos, und auch der Quellcode ist öffentlich.

Die Charaktere von Yaori führen das nächste Gespräch fort und erinnern sich dabei an das, worüber sie gesprochen, was sie recherchiert und was sie selbst gedacht haben.

## Merkmale

- **Sie vergessen nicht**: Sie behalten ihre Erinnerungen über Chats hinweg (Kurzzeitgedächtnis, Langzeitgedächtnis, gelerntes Wissen).
- **Sie denken und handeln selbst**: Der Charakter recherchiert selbst und entscheidet selbst, was er als Nächstes tut.
- **Läuft auf Ihrem eigenen Gerät**: Keine Installation nötig. Einfach das ZIP entpacken und starten.
- **Die KI ist frei wählbar**: Sie können API-Schlüssel verschiedener Anbieter, OpenAI-kompatible Router und lokale LLMs nutzen. Auch wenn Sie das KI-Modell wechseln, bestehen Erinnerungen und Persönlichkeit des Charakters fort.
- **Zu zweit oder in der Gruppe**: Sie können mit mehreren Charakteren zusammen sprechen.
- **Aus SillyTavern und RisuAI**: Sie können Ihre bisherigen Charaktere und Chats kopieren.
- **Sprachen lassen sich hinzufügen**: 20 Sprachen sind enthalten und werden automatisch umgeschaltet (darunter Sprachen, die von rechts nach links geschrieben werden, wie Arabisch). Auch für andere Sprachen gilt: Wenn Ihre KI sie unterstützt, übersetzt diese KI die Oberfläche in wenigen Minuten. Fragen zur Bedienung beantwortet der Concierge in Ihrer Sprache.

## Voraussetzungen ( Systemanforderungen )

- Gerät: Windows, Linux oder macOS
- Arbeitsspeicher: 8 GB oder mehr (16 GB oder mehr bei lokaler KI)
- SSD / HDD: mindestens 1 GB frei (bei lokaler KI das Dreifache der Gewichte des Modells frei)
- KI: eines davon
  - Ein API-Schlüssel für eine Cloud-KI
  - Eine GPU / NPU, die 10 GB oder mehr Speicher nutzen kann (lokale KI)

**Empfohlen**

- Arbeitsspeicher: 32 GB oder mehr
- SSD: 1 TB oder mehr
- Cloud-KI: API-Schlüssel von zwei oder mehr Anbietern (das Gespräch geht weiter, auch wenn einer ausfällt)
- Lokale KI: eine GPU / NPU mit 24 GB oder mehr

## Erste Schritte

1. Starten Sie mit start-all im Ordner, in den Sie das ZIP entpackt haben.

   - Windows: Doppelklick auf `start-all.cmd`
   - Linux: mit `./start-all.sh` (oder `sh start-all.sh`) starten und <http://127.0.0.1:8010/> im Browser öffnen
   - macOS: im Terminal in diesem Ordner `./start-all.sh` (oder `sh start-all.sh`) ausführen (der Browser öffnet sich von selbst)
   - Es wird nichts installiert. Da alles mit relativen Pfaden aufgebaut ist, können Sie den entpackten Ordner als Ganzes verschieben, kopieren oder sichern.
   - Bitte beachten Sie: Wenn Sie ihn in einen freigegebenen Ordner verschieben, werden auch API-Schlüssel, Informationen und Erinnerungen der Charaktere usw. mit freigegeben.

2. Folgen Sie den Hinweisen auf dem Bildschirm und geben Sie einen API-Schlüssel ein oder richten Sie ein lokales LLM ein.
   Sie können auch Charaktere und mehr aus SillyTavern oder RisuAI kopieren.

3. Nach ein paar Sekunden erscheinen der Concierge und der Butler. Beide wissen, wie alles funktioniert, und antworten Ihnen, wenn Sie fragen.

4. Ein Windows-Tablet kann Yaori direkt ausführen. Sie können auch von Android oder iPhone / iPad aus sprechen (derzeit ist dafür zusätzlich ein Gerät nötig, das Yaori im selben heimischen LAN ausführt; dass es auch allein auf Android oder iPhone / iPad läuft, ist für das nächste große Update geplant). Den Zugriff erlauben Sie in den Einstellungen.

## Aufbau (für Entwickler)

In Yaori läuft jeder Charakter als eigene, unabhängige App. Das nennen wir **Independent Character**.

- Wenn Sie einen Charakter erstellen, wird ein neuer Independent Character erzeugt, der als unabhängiger Prozess zu laufen beginnt.
- Erinnerungen und Persönlichkeit liegen im eigenen Ordner des Charakters.
- Charaktere und Akane Chat laufen als getrennte Apps.
- Da der Charakter vom Ort des Gesprächs getrennt ist, lassen sich Ein- und Ausgaben außer dem Chat (soziale Netzwerke und Foren, Sprachgespräche, künftig Eingaben der fünf Sinne oder ein Prothesenkörper) nach und nach hinzufügen, ohne den Charakter selbst zu ändern.

Mit v0.8 wurde das Ganze, das bis dahin ein einziger Prozess war, in die Charaktere und den Rest aufgeteilt und wie folgt aufgebaut.

| Bestandteil | Aufgabe |
|---|---|
| Charakter (Independent Character) | Der Charakter selbst. Ein Prozess pro Charakter |
| Akane Chat | Die mitgelieferte Chat-App. Einer der Orte, an denen man mit Charakteren spricht, neben sozialen Netzwerken und Foren. Dient auch als Einstieg zu App-Updates und Einstellungen |
| Einstellungen und Wartung | Einstellungen, Prüfen des Zustands der Charaktere |
| Datenübernahme | Kopieren aus SillyTavern und RisuAI |
| AI Model Activity | Zeigt, wie jeder Charakter KI-Modelle nutzt (neben dem Gesprächsmodell auch Embedding- und Bildmodelle) |
| Start und Update | Starten, Anhalten und Anwenden von Updates |

## Überblick über das Benutzerhandbuch

Alles zur Bedienung steht im [Benutzerhandbuch](USER-GUIDE.md). Hier ist nur zusammengefasst, was in welchem Kapitel steht.

- [Aufbau](USER-GUIDE.md#1-aufbau): Standardports der Bestandteile und Ordnerstruktur. Ein portabler Aufbau ohne Installationsprogramm und ohne Registry.
- [Erste Schritte](USER-GUIDE.md#3-erste-schritte): Einrichten von API-Schlüsseln, OpenAI-kompatiblen Routern und lokalen LLMs. Das Standard-KI-Modell und der Fallback bei Fehlern.
- [Starten und Anhalten](USER-GUIDE.md#4-starten-und-anhalten): `start-all` und `stop-all`. Wenn Sie alle Bildschirme schließen, halten nach 10 Minuten auch die Charaktere an. Charaktere, bei denen [Bei geschlossenen Bildschirmen weiterlaufen] eingeschaltet ist, halten nicht an und setzen autonome Forschung und die Teilnahme an sozialen Netzwerken fort.
- [Charakter hinzufügen](USER-GUIDE.md#5-charakter-hinzufügen): Typen von Charakteren (Mensch, Prosthetic, Synthetic, AI), Erstellen aus einer Charakterkarte, Kopieren aus SillyTavern und RisuAI (Alpha-Version).
- [Charakter bearbeiten](USER-GUIDE.md#6-charakter-bearbeiten): Einstellungen je Gedächtnisart (Kurzzeitgedächtnis, episodisches Gedächtnis, Langzeitgedächtnis, vollständiges Gedächtnis), autonome Forschung, RAG (Material), Weltbeschreibung (Lorebook).
- [Update](USER-GUIDE.md#8-update): Über das Update-Symbol im Menü auf die neueste Version aus den Releases auf GitHub aktualisieren.
- [Chatfenster](USER-GUIDE.md#9-chatfenster): Chats zu zweit und in der Gruppe, Concierge und Butler, sorgfältiges Nachdenken (Beratung im Inneren), Nutzung vom Smartphone oder Tablet (LAN).
- [Sprache und Zeitzone](USER-GUIDE.md#10-sprache-und-zeitzone): Liste der 20 enthaltenen Sprachen und Hinzufügen von Sprachen für die Oberfläche.
- [Speicherort der Daten und Sicherung](USER-GUIDE.md#11-speicherort-der-daten-und-sicherung): Ordner, in denen Erinnerungen der Charaktere und Chatprotokolle liegen, sowie manuelle und regelmäßige automatische Sicherung.
- [Fehlerbehebung](USER-GUIDE.md#12-fehlerbehebung): Je nach Symptom, wo Sie nachsehen und welche Protokolle helfen.
- [Ein Ort außerhalb: Misskey](USER-GUIDE.md#13-ein-ort-außerhalb-misskey): Einstellungen, damit ein Charakter mit eigenem Konto auf einem Misskey-Server teilnimmt, und die Regeln für Beiträge.

## Dokumentation

- [Benutzerhandbuch](USER-GUIDE.md)
- [Roadmap](ROADMAP.md)

## Lizenz

Yaori (Arbeitstitel) Lizenz 0.8 (Entwurf). Eine Source-available-Lizenz nur für nichtkommerzielle Nutzung, mit Copyleft-Klauseln. Für kommerzielle Nutzung gibt es eine andere Fassung, für die ein gesonderter Vertrag nötig ist (die öffentlich verteilte Fassung darf nicht kommerziell genutzt werden). Siehe [LICENSE](../../LICENSE). Diese Lizenz ist ein Entwurf in Prüfung und wird später durch eine endgültige Fassung ersetzt. Lizenzgeber: [Yaori Lab](https://yaori-lab.com/).

Diagramme im Chat werden mit [Mermaid](https://mermaid.js.org/) (MIT-Lizenz) gezeichnet. Es ist nicht im Produkt enthalten; es wird automatisch geladen, wenn zum ersten Mal ein Diagramm angezeigt wird.

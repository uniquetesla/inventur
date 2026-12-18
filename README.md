# Lagerblick

Node.js 24 verwenden. Im Projektordner `npm ci` und danach `npm start` ausführen.
Der Server lauscht auf Port 3000 (änderbar über PORT). Die SQLite-Datei
`lager.db` liegt im Arbeitsverzeichnis. Über DB lässt sich ein persistenter Pfad setzen.
Die erste Datenbank enthält 12 Beispielartikel. Vor einem Listenwechsel als Excel sichern.

## Zählen

- Scanner mit Enter oder Tab als Abschluss konfigurieren. Im aktiven Browser-Tab kann direkt gescannt werden, auch wenn ein Button oder eine Tabellenzeile fokussiert ist. In der Suche werden bekannte Artikelnummern ab drei Zeichen mit höchstens 80 ms Abstand je Taste inklusive Abschluss erkannt. Der bisherige Suchtext bleibt erhalten. Bei geöffnetem Dialog bleibt die Tastatur für den Dialog reserviert.
- Kamera und Bildauswahl erkennen Barcodes und QR-Codes automatisch. Der Code muss die Artikelnummer einschließlich führender Nullen enthalten. Bilder werden lokal im Browser verarbeitet. QR-Links werden nicht geöffnet.
- Die Zählung ersetzt den Wert. Bei erneutem Aufruf ist der Dialog rötlich und eine leere Bestätigung behält die Menge bei. Null zählt als erfasst.
- Die geführte Zählung arbeitet offene Zeilen in Importreihenfolge ab. Escape beendet sie.
- Jeder Tab reserviert den geöffneten, noch ungezählten Artikel. Die Führung überspringt reservierte Artikel und wartet bei Bedarf auf die nächste Freigabe. Direkte Scans bleiben möglich. Nach Abbruch oder Speichern wird die Reservierung freigegeben. Ohne Erneuerung läuft sie nach 90 Sekunden ab.
- XLSX im ersten Blatt mit Überschriften Artikelnummer und Artikelname. Der Export ergänzt die Menge. Beim Import werden optional vorhandene Mengen übernommen. Für führende Nullen Artikelnummer als Text speichern. Menge leer lassen für eine neue Inventur. Ein bestätigter Import ersetzt alle Artikel. Die Vorlage ist im Importdialog verfügbar.

## Betrieb

Alle Geräte benötigen dieselbe Serveradresse. Für die Kamera auf dem Handy HTTPS bereitstellen.
Die Anwendung hat keine eigene Anmeldung. Nur für vertrauenswürdige Nutzer hinter einer Zugangskontrolle betreiben.
Eine Serverinstanz nutzen und beim Reverse Proxy das Puffern für /events ausschalten (Server-Sent Events).
Die Datenbank regelmäßig sichern.

## Browserprüfung

`python tests/smoke.py` benötigt Playwright, Chromium, openpyxl und reportlab.
Der Test startet einen eigenen Server auf Port 3100 mit temporärer Datenbank.

# chartrunner-market-facts: Regeln für Agenten

Stand: 20.12.2026. Datenschicht `market-facts` (market-facts.vercel.app): Funding über Börsen, Haltekosten eines Perps, Radar über 7 Chains. In der ChartRunner-App steckt dasselbe Paket hinter dem Schalter `market_facts`.

Teil von ChartRunner (gamifiziertes Trading auf Solana, app.chartrunner.xyz). Für alles, was die App betrifft, gelten
die Regeln im privaten App-Repo; bei Widerspruch gilt die App.

## Arbeitsweise

- Branch von `main`, PR nach `main`. Nie direkt auf `main` pushen. **Julian** (`ssjjul3`) reviewt und merged.
- Prüfen: `pnpm test` (ohne Netz). Geheimnis-Scan in `.github/workflows/secret-scan.yml`.
- Keinen Test abschalten oder abschwächen, damit CI grün wird. Neue Abhängigkeiten nur nach Rückfrage.
- Dieses Repo ist öffentlich: keine Namen oder Inhalte privater Repos, keine internen Hosts, Projekt-IDs oder App-Pfade hineinschreiben, auch nicht in Commit-Nachrichten.

## Für dieses Repo

- Jeder Wert ist ein `Fact` mit `source` und `asOf`; fehlt die Quelle, ist `value` `null` mit Grund. Nie einen Rückfallwert einsetzen, nie ein `asOf` jünger als die Daten.
- Nichts hier handelt, signiert oder bewegt Geld.

## Immer

- Ein Agent handelt nie: kein Swap, keine Order, keine Überweisung, keine Signatur mit echtem Geld.
- Schlüssel und `.env`-Werte nie ins Repo, in Logs oder in den Chat. Variablennamen lesen ist in Ordnung, Werte nicht.
- Ein Bericht über Code ist eine Beschreibung, keine Messung. Lieber ein Strich als eine Zahl ohne Quelle.

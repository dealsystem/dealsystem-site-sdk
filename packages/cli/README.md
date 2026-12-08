# dealsystem

CLI für Self-Service-Websites auf DealSystem. Ausgeführt wird sie vom KI-Agenten des Kunden: alles läuft
ohne Rückfragen über Flags, jede Ausgabe gibt es mit `--json`, jede Meldung hat die Form
„Datei:Zeile – Problem – so behebst du es“. Ein Mensch macht nur zwei Dinge: Er bestätigt den Login im
Browser und stimmt dem Live-Schalten zu.

## Für KI-Agenten

Diese CLI gehört zu einer Website aus `npm create dealsystem-site@latest`. Stehst du in einem leeren Ordner
und sollst eine Website „mit DealSystem“ bauen, lege zuerst damit das Projekt an und lies dann `AGENTS.md`
im neuen Ordner: Dort steht der feste Ablauf (anmelden, bauen, prüfen, hochladen, Vorschau zeigen,
veröffentlichen nur nach ausdrücklichem Ja). In einem bestehenden Projekt gilt dasselbe: erst `AGENTS.md`,
dann die Detailseiten unter `node_modules/@dealsystem/site/docs/`.

Quelltext: [github.com/dealsystem/dealsystem-site-sdk](https://github.com/dealsystem/dealsystem-site-sdk).

## Befehle

| Befehl                                                              | Tut                                                                                                                   |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `login [--start \| --wait] [--no-browser]`                          | Gerätecode-Login. Der Token liegt im Benutzerprofil (0600), nie im Projekt                                            |
| `logout`                                                            | Token widerrufen und löschen                                                                                          |
| `init [--site <id\|slug>] [--create --name … --slug …]`             | Seite wählen oder anlegen, `siteId` in `dealsystem.config.ts` eintragen                                               |
| `sync [--offline] [--fix-config]`                                   | Schnappschuss → `.dealsystem/content.json`, Abgleich CRM ↔ Config, `src/dealsystem.d.ts` anlegen, AGENTS.md-Block     |
| `dev [--port] [--media-origin <url>]`                               | Vite des Projekts; `…/leads` → `dev/leads` (`dryRun`), `/_ds/media/*` durchgereicht                                   |
| `check [--output build] [--allowed] [--rules]`                      | Regelkatalog lokal, Exit-Code 1 bei Fehlern                                                                           |
| `deploy [-m …] [--publish [--confirm]] [--no-wait] [--timeout <s>]` | check → lokal bauen → packen → hochladen → Build abwarten → Vorschau-URL                                              |
| `publish [--version <id\|nummer>] [--confirm]`                      | fertige Version live schalten                                                                                         |
| `rollback [--version <id\|nummer>] [--confirm]`                     | auf eine frühere Version zurück                                                                                       |
| `image add <datei> [--name …] [--key …] [--alt …]`                  | Foto ins Projekt: verkleinern, EXIF/GPS entfernen, Baustein ausgeben                                                  |
| `image push <datei> --slot … --alt …`                               | Foto als eigenes Bild eines Bild-Platzes in DealSystem setzen (geht ohne Freigabe live), danach Inhalte für dev holen |
| `status`                                                            | Seite, Live-Version, Rechtstexte, Terminbuchungen, letzte Versionen, Domains                                          |
| `upgrade [--tag <tag>]`                                             | SDK und CLI auf die neueste Version (auch neue Hauptversion), dann `sync --fix-config` und `check` mit der neuen CLI  |

Allgemein: `--json`, `--dir <ordner>`, `--site <id>`, `--api-url <url>` (oder `DEALSYSTEM_API_URL`),
`--quiet`. Für eigene CI: API-Schlüssel in `DEALSYSTEM_TOKEN`.

**Aktualisieren:** `npx dealsystem@latest upgrade` installiert `@dealsystem/site@latest` und `dealsystem@latest`
im Projekt, auch über eine Hauptversion hinweg, und ruft danach die neu installierte CLI mit
`sync --fix-config` und `check` auf (`--tag next` für Vorabversionen). Warnungen der Prüfung zählt `upgrade` nur;
einzeln nennt sie `npx dealsystem check --output build` im nächsten Schritt. Der Befehl ruft die DealSystem-API nicht
auf; `sync` läuft ohne Anmeldung offline. Was sich mit einer Hauptversion ändert, steht in
`node_modules/@dealsystem/site/docs/upgrade.md`.

**`--json`** ändert sich nur additiv. Jede Antwort hat `ok`, `command`, `cliVersion`, `notices` und `data` bzw.
`error: { code, message, fix }`. `notices` ist immer eine Liste: Hinweise, die DealSystem im Antwort-Header
`X-Dealsystem-Notices` mitschickt (`{ level: "info" | "warning", code, message, fix? }`); ohne `--json` stehen sie
am Ende der Ausgabe. Jede Anfrage an DealSystem trägt `X-Dealsystem-Cli` (Version der CLI) und, falls im Projekt
installiert, `X-Dealsystem-Sdk`. Ist die CLI zu alt, lehnt DealSystem mit `client_outdated` ab; die CLI sagt dann
„Aktualisiere: `npx dealsystem@latest upgrade`“. Nennt der Server ein `fix`, gilt seins.

`deploy` und `status` melden in `data.site` den Stand der Seite: `{ status, live, liveVersionNumber,
liveVersionTrigger, legalMissing, publicUrl }` (`liveVersionNumber`: Nummer oder `null`; `liveVersionTrigger`: wie
die Live-Version entstand, genau der Wert des Servers (`upload` = hochgeladener Stand, `content` = automatisch mit
den Inhalten aus dem CRM neu gebaut, `patch` = Texte im CRM ohne Neubau übernommen; ein neuer Server kann weitere
Werte liefern, die die CLI unverändert durchreicht), `null`, wenn nichts live ist; `publicUrl`: Hauptadresse, bei älterem Server
aus Hauptdomain oder Standard-Host). Im Text steht der Anlass hinter der Live-Version. Live-Schalten, Domain und
Inhalte ändert der Inhaber auch selbst im CRM; dabei entstehen neue Versionen, und eine höhere Live-Nummer als die
zuletzt hochgeladene ist normal. Jede Vorschau baut DealSystem mit den aktuellen Inhalten aus dem CRM. `sync` meldet in `data.site`
Anrede (`salutation`: `sie`, `du` oder `null`) und Firmendaten aus dem Schnappschuss (`name`, `primaryHost`, `locale`,
`company`, `email`, `phone`, `address`; leer = `null`; ohne Schnappschuss `site: null`) und schreibt „Anrede der
Website: Sie.“ bzw. „… du.“. Dateien direkt im Projektordner, die nicht hochgeladen werden, nennt `deploy` als Hinweis
(`data.notUploadedRootFiles`). `status` nennt je Terminbuchung die zugeordnete Buchungsseite und „buchbar“, sonst den
Grund (Zeile „Terminbuchungen“), in `data.bookings` als Liste `{ key, label, eventType: { id, name, slug, isActive } | null,
accepting, unavailableReason }` (`inactive`, `no_event_type`, `event_type_inactive`, `termine_app_disabled` oder ein neuer
Wert); `null` und „Terminbuchungen: unbekannt“, wenn DealSystem den Stand nicht liefert (älterer Server, fehlende Rechte). Welche Dateien hochgehen, sagt `@dealsystem/site/project.json` im installierten SDK.

Exit-Codes: `0` ok · `1` Prüfung oder Build fehlgeschlagen · `2` falscher Aufruf oder Bestätigung nötig ·
`3` nicht angemeldet · `4` API nicht erreichbar.

**Live schalten:** `deploy --publish` und `publish`/`rollback` fragen am Terminal nach. Ohne Terminal
(Agent) brechen sie mit Exit-Code 2 und `confirmation_required` ab. Der Agent fragt dann den Nutzer und
wiederholt den Befehl mit `--confirm`.

## Regelkatalog als Bibliothek

Der Build-Host ruft dieselben Regeln auf. Sie laufen ohne Netz und ohne Browser und führen nichts aus dem
Projekt aus: Konfigurationen werden statisch gelesen.

```ts
import { runCheck, toBuildReportCheck, RULE_SET_VERSION } from 'dealsystem/check';

const source = await runCheck({
	projectDir: '/job/src',
	stages: ['source'],
	sdkRange: job.sdkRange,
	ruleSetVersion: job.ruleSetVersion,
});
const output = await runCheck({
	outputDir: '/job/build',
	stages: ['output'],
	siteUrl: job.env.PUBLIC_DEALSYSTEM_SITE_URL,
});
const check = toBuildReportCheck([source, output]); // → report.check
const pages = output.pages; // → report.pages: [{ path, title, description }]
```

- **`sdkRange`**: Der Build-Host gibt seinen Bereich immer mit (Uploads `>=1.0.0 <2.0.0`, Inhalts-Rebuilds
  `>=0.2.0 <2.0.0`). Ohne Angabe gilt `DEFAULT_SDK_RANGE` (`>=1.0.0 <2.0.0`) für `npx dealsystem check`.
- **`lenient: true`** (Inhalts-Rebuild): Fehler nicht harter Regeln werden Warnungen mit `downgraded: true`,
  Regel-ID und Meldung bleiben. Hart (`RULES[].hard`, `isHardRule(id)`): alle `SEC-*` und `BLD-*`, dazu
  `QUA-001`, `STR-001`, `STR-002`. `toBuildReportCheck` lässt `downgraded` weg.
- **`pages`**: nur wenn die Stufe `output` lief, je Seite ohne 404 `{ path, title, description }` (fehlende
  Angabe `null`), nach Pfad sortiert, höchstens 500, Pfad ≤ 2000, Titel ≤ 300, Beschreibung ≤ 1000 Zeichen
  (`PAGE_META_LIMITS`). Dieselbe Quelle wie A11Y-008.

Phase 2 (axe-core, Lighthouse) dockt über `plugins: CheckPlugin[]` an.

// Die Anleitungen für Agenten werden aus dem Code erzeugt. Dieser Test wird rot,
// wenn sie nicht mehr zum Code passen oder der Block in AGENTS.md zu groß wird.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMMANDS, RULES } from 'dealsystem';
import {
	AGENTS_BLOCK_MAX_BYTES,
	AGENTS_MD_WARN_BYTES,
	agentsMdSizeWarning,
	diffAgentDocs,
} from '../../../scripts/build-agent-docs.mjs';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const docs = (file: string) => readFile(join(ROOT, 'packages/site/docs', file), 'utf8');

interface Diff {
	stale: string[];
	extra: string[];
	bytes: number;
	agentsMdBytes: number;
	version: string;
}

let diff: Diff;
let block: string;

beforeAll(async () => {
	diff = (await diffAgentDocs()) as Diff;
	block = await docs('agents-block.md');
});

describe('erzeugte Anleitungen', () => {
	it('passen zum Code (sonst: npm run docs)', () => {
		expect(diff.stale).toEqual([]);
		expect(diff.extra).toEqual([]);
	});

	it('der Block für AGENTS.md bleibt unter 8 KB', () => {
		expect(AGENTS_BLOCK_MAX_BYTES).toBe(8192);
		expect(diff.bytes).toBeLessThanOrEqual(AGENTS_BLOCK_MAX_BYTES);
		expect(Buffer.byteLength(block.trim(), 'utf8')).toBe(diff.bytes);
	});

	it('die ganze AGENTS.md des Starters bleibt unter 8 KB', async () => {
		const agents = await readFile(join(ROOT, 'packages/create/template/AGENTS.md'));
		expect(agents.byteLength).toBe(diff.agentsMdBytes);
		expect(agents.byteLength).toBeLessThanOrEqual(AGENTS_BLOCK_MAX_BYTES);
	});

	it('warnt ab 7500 Bytes, bevor die Grenze erreicht ist', () => {
		expect(AGENTS_MD_WARN_BYTES).toBe(7500);
		expect(agentsMdSizeWarning(7500)).toBeNull();
		expect(agentsMdSizeWarning(7501)).toMatch(
			/Warnung: AGENTS\.md des Starters hat 7501 Bytes.*Skill oder nach docs\//,
		);
		// Heute ist Platz: Die Datei liegt unter der Warnschwelle.
		expect(agentsMdSizeWarning(diff.agentsMdBytes)).toBeNull();
	});

	it('AGENTS.md des Starters trägt den Block mit der Version des Pakets zwischen den Markern', async () => {
		const agents = await readFile(join(ROOT, 'packages/create/template/AGENTS.md'), 'utf8');
		const site = JSON.parse(await readFile(join(ROOT, 'packages/site/package.json'), 'utf8'));
		expect(diff.version).toBe(site.version);
		const match = /<!-- dealsystem:begin (\S+) -->\n([\s\S]*?)\n<!-- dealsystem:end -->/.exec(agents);
		expect(match).not.toBeNull();
		expect(match![1]).toBe(site.version);
		expect(match![2]).toBe(block.trim());
	});
});

describe('Inhalt des Blocks', () => {
	it('verlangt, die lokalen Anleitungen statt des Vorwissens zu nutzen', () => {
		expect(block).toMatch(
			/Lies vor jeder Aufgabe die passende Datei unter `node_modules\/@dealsystem\/site\/docs\/`/,
		);
		expect(block).toContain('nicht nach deinem Vorwissen');
	});

	it('legt den Kunden auf keine Branche fest', () => {
		expect(block).not.toMatch(/meist Immobilien|Investor/);
		expect(block).toMatch(/Handwerk, Praxis, Agentur/);
	});

	it('nennt die Gesprächsregeln für Laien', () => {
		expect(block).toContain('Eine Nachricht, höchstens eine Frage');
		expect(block).toContain('nie eine Frage neben einer Bitte');
		expect(block).toContain('ohne Fachbegriffe');
		expect(block).toMatch(/Melde nach jedem größeren Schritt in einem Satz/);
		expect(block).toContain('Erfinde nichts über das Unternehmen');
		expect(block).toContain('keine Leistungsversprechen');
		expect(block).toContain('erfinde keine Bereiche');
	});

	it('beschreibt den festen Ablauf in der richtigen Reihenfolge', () => {
		const steps = [
			// Zuerst fragen, wie der Kunde vorgehen will; dann anmelden, lokal zeigen, erst danach hochladen.
			'Wie möchtest du vorgehen',
			'login --start',
			'login --wait',
			'dealsystem init',
			'dealsystem sync',
			'npm run dev',
			'dealsystem check',
			'Okay zum lokalen Stand',
			'dealsystem deploy',
			'publish --confirm',
		];
		// `sync` steht zusätzlich am Anfang (zu Beginn jeder Sitzung); die Schritte suchen der Reihe nach.
		const positions: number[] = [];
		for (const step of steps) positions.push(block.indexOf(step, (positions.at(-1) ?? -1) + 1));
		expect(positions.every((p) => p >= 0)).toBe(true);
		expect(block).toContain('Zu Beginn jeder Sitzung `npx dealsystem sync` ausführen');
		expect(block).toMatch(/nur nach einem ausdrücklichen Ja/);
		// Die Zustimmung gilt nur der Vorschau, die der Mensch gesehen hat.
		expect(block).toContain('Jede neue Vorschau braucht ein neues Ja');
		// „Geprüft“ ist an die eine Erfolgszeile von check gebunden.
		expect(block).toContain('Prüfung bestanden: Quelltext und fertige Seite geprüft');
	});

	it('nennt, was nur der Mensch kann', () => {
		const section = block.slice(
			block.indexOf('### Was nur der Mensch kann'),
			block.indexOf('### Regeln, die immer gelten'),
		);
		for (const text of [
			'Anmeldung im Browser',
			'Veröffentlichen zustimmen',
			'Impressum und Datenschutzerklärung',
			'Domain-Anbieter',
		]) {
			expect(section).toContain(text);
		}
		expect(section).toContain('Diese Texte schreibst du nicht');
	});

	it('führt jeden Baustein, jeden Befehl und jede Detailseite auf, die es wirklich gibt', async () => {
		const site = await import('@dealsystem/site/package.json', { with: { type: 'json' } });
		expect(site.default.name).toBe('@dealsystem/site');
		const index = await readFile(join(ROOT, 'packages/site/src/lib/index.ts'), 'utf8');
		const exported = [...index.matchAll(/export \{ default as (\w+)/g)].map((m) => m[1]!);
		expect(exported.length).toBeGreaterThan(10);
		for (const name of exported) expect(block, name).toContain(`\`<${name}>\``);
		const befehle = block.slice(block.indexOf('### Befehle'), block.indexOf('### Nachschlagen'));
		expect(befehle).toContain('`npx dealsystem <befehl>`');
		expect(befehle).toContain('`befehle.md`');
		for (const name of Object.keys(COMMANDS)) expect(befehle, name).toContain(`\`${name}\``);
		for (const file of [...block.matchAll(/^- `([a-z-]+\.md)`/gm)].map((m) => m[1]!)) {
			expect((await docs(file)).length, file).toBeGreaterThan(500);
		}
	});
});

describe('Wegweiser', () => {
	it('nennt jeden Skill des Starters mit Pfad', async () => {
		const skills = await readdir(join(ROOT, 'packages/create/template/.claude/skills'));
		expect(skills.length).toBeGreaterThan(4);
		expect(block).toContain('.claude/skills/<name>/SKILL.md');
		const section = block.slice(block.indexOf('### Skills'), block.indexOf('### Bausteine'));
		for (const name of skills) expect(section, name).toMatch(new RegExp(`^- \`${name}\` – `, 'm'));
	});

	it('verweist für ausgelagerte Einzelheiten auf die Stelle, wo sie stehen', async () => {
		// Slot-Schlüssel: Regel im Skill und in komponenten.md, in AGENTS.md nur der Verweis.
		expect(block).toContain('Schlüssel-Regeln: `komponenten.md`');
		expect(await docs('komponenten.md')).toContain('`ueberuns.team.titel`');
		const neueSeite = await readFile(
			join(ROOT, 'packages/create/template/.claude/skills/neue-seite/SKILL.md'),
			'utf8',
		);
		expect(neueSeite).toContain('`ueberuns.team.titel`');
		// Fotos zum Selbst-Tauschen: gestaltung.md.
		expect(block).toContain('Eigene Website → Inhalte');
		expect(await docs('gestaltung.md')).toContain('Eigene Website → Inhalte');
		// Ausnahmen beim Server-Code, Barrierefreiheit, Anmelden mit init-Optionen.
		expect(await docs('regeln.md')).toContain('außer sitemap.xml/robots.txt');
		expect(await docs('gestaltung.md')).toContain('Tastatur');
		expect(await docs('ablauf.md')).toContain('--create --name');
	});

	it('nennt die Rechtstexte nur unter „Eigene Website → Rechtliches“', () => {
		expect(block).toContain('unter Eigene Website → Rechtliches eintragen');
		expect(block).not.toMatch(/Website → Einstellungen ein/);
	});
});

// Kunden-Testlauf 12/2026 (frischer Mac, Claude Code): Git-Download, gemischte Anrede, Statusnotizen auf
// Englisch, Verdacht wegen CRM-Änderungen des Inhabers, minutenlanges Durchklicken, überlaufende Karten.
describe('Befunde aus dem Kunden-Testlauf', () => {
	const skill = (name: string) =>
		readFile(join(ROOT, `packages/create/template/.claude/skills/${name}/SKILL.md`), 'utf8');
	/** Umbrüche innerhalb eines Absatzes (auch eingerückte Folgezeilen) als Leerzeichen; Absätze bleiben. */
	const flat = (text: string) => text.replace(/([^\n])\n[ \t]*(?=[^\s])/g, '$1 ');

	// Kernsätze, wörtlich wie in der Bauanleitung des Core bzw. aus dem Dreh 08.12.2026 (SDK 1.0.2).
	const MAC_RULE =
		'Auf dem Mac: Gelingt `xcode-select -p` nicht oder liegt unter dem genannten Pfad kein `usr/bin/git`, ' +
		'ruf weder `git` noch `python3`, `make`, `clang` oder `cc` auf, auch nicht mit `--version`; ' +
		'jedes davon öffnet den Apple-Dialog „Befehlszeilen-Entwicklerwerkzeuge“. JSON liest du mit `node -e`.';
	const SPEAK_RULE =
		'Sprich mit dem Menschen in seiner Sprache und seiner Anrede, auch in Auswahl-Optionen und kurzen ' +
		"Zwischenmeldungen. Beispiel: „Ich lade jetzt die Vorschau hoch.“ – nicht „I'm uploading now.“ und, " +
		'wenn er dich duzt, nicht „Ich lade Ihnen …“. Die Anrede der Website (`npx dealsystem sync`) gilt nur für ' +
		'die Texte der Website.';
	const STATUS_RULE =
		'Aussagen zum Stand im CRM (Terminbuchung, Live-Version, Domain, Rechtliches) nur nach frischem ' +
		'`npx dealsystem status`; was die Vorschau oder `npm run dev` anzeigt, ist kein Beweis.';
	/** Skills, die den Ablauf steuern und Nachrichten an den Menschen erzeugen. */
	const FLOW_SKILLS = [
		'website-planen',
		'erster-entwurf',
		'veroeffentlichen',
		'aktualisieren',
		'domain-verbinden',
		'termin-buchung',
		'formular-anbinden',
	];

	it('git nur in einem bestehenden Repository; auf dem Mac ohne Befehlszeilen-Werkzeuge kein git, python3, make, clang, cc', async () => {
		expect(block).toContain(`\`git\` nur in einem bestehenden Git-Repository. ${MAC_RULE}`);
		const aktualisieren = flat(await skill('aktualisieren'));
		expect(aktualisieren).toMatch(
			/schon ein Git-Repository, zuerst den aktuellen Stand committen\. Auf dem Mac: /,
		);
		expect(aktualisieren).toContain(MAC_RULE);
		const ablauf = flat(await docs('ablauf.md'));
		expect(ablauf).toContain(MAC_RULE);
		// Dreh 08.12.: `python3` ist auf einem frischen Mac derselbe Platzhalter wie `git`. Wer eines davon nennt,
		// nennt auch die Prüfung; kein Beispiel liest JSON mit python3 oder jq.
		const texts: [string, string][] = [['AGENTS-Block', block]];
		for (const name of await readdir(join(ROOT, 'packages/create/template/.claude/skills')))
			texts.push([name, await skill(name)]);
		for (const name of await readdir(join(ROOT, 'packages/site/docs')))
			if (name.endsWith('.md')) texts.push([name, await docs(name)]);
		for (const [name, text] of texts) {
			if (/\bgit\b|Git-Repository|\bpython3?\b|`(make|clang|cc|xcrun)`/.test(text))
				expect(text, name).toContain('xcode-select -p');
			expect(text, name).not.toMatch(/\bpython3? -c\b|\|\s*(jq|python3?)\b/);
		}
	});

	it('Sprache und Anrede des Menschen: erste Regel im Block und ganz oben in den Skills des Ablaufs', async () => {
		// Ganz oben im Block, gleich nach der Überschrift; der Agent befolgt, was oben steht.
		const paragraphs = block.split('\n\n');
		expect(paragraphs[0]).toBe('## DealSystem-Website: Anleitung für KI-Agenten');
		expect(paragraphs[1]!.replaceAll('**', '')).toBe(SPEAK_RULE);
		// Nicht zusätzlich weiter unten.
		expect(block).not.toContain('Sprich in seiner Sprache');
		// Der erste Satz verlangt die Anrede auch in Auswahl-Optionen und kurzen Zwischenmeldungen.
		expect(SPEAK_RULE.split('. ')[0]).toContain('auch in Auswahl-Optionen und kurzen Zwischenmeldungen');
		expect(paragraphs[1]!.split('**')[1]).toBe(
			'Sprich mit dem Menschen in seiner Sprache und seiner Anrede, auch in Auswahl-Optionen und kurzen Zwischenmeldungen.',
		);
		for (const name of FLOW_SKILLS) {
			const text = flat(await skill(name)).replaceAll('**', '');
			const body = text.slice(text.indexOf('\n# '));
			// Erster Absatz nach der Überschrift des Skills.
			expect(body.split('\n\n')[1], name).toBe(SPEAK_RULE);
		}
		expect(flat(await docs('ablauf.md'))).toContain(SPEAK_RULE);
		for (const text of [await docs('ablauf.md'), await skill('erster-entwurf')]) {
			expect(text).toMatch(/„Anrede\s+der Website: /);
			expect(text).toContain('`site.salutation` bzw. `legal.*` in `.dealsystem/content.json`');
		}
		expect(await skill('erster-entwurf')).toMatch(
			/Frage-Karten deines Werkzeugs\) stehen in \*\*seiner\*\* Anrede/,
		);
	});

	it('vor Rückfragen und Aussagen zum CRM frisch `status` lesen; CRM-Änderungen des Inhabers sind normal', async () => {
		expect(block).toContain(
			'vor Rückfragen und Aussagen zum CRM frisch `status` lesen, nicht die Vorschau; was er im CRM schon tat, ist normal',
		);
		const text = await skill('veroeffentlichen');
		expect(text).toMatch(/Vor jeder Rückfrage den Stand lesen/);
		expect(text).toMatch(/ist das normal/);
		expect(text).toMatch(/Nicht nachforschen, nicht fragen, wer das war/);
		expect(text.indexOf('Vor jeder Rückfrage den Stand lesen')).toBeLessThan(
			text.indexOf('Soll ich die Seite so'),
		);
		// Dreh 08.12.: „Terminbuchung zurzeit nicht verfügbar“ behauptet, obwohl sie längst buchbar war.
		for (const [name, page] of [
			['veroeffentlichen', text],
			['termin-buchung', await skill('termin-buchung')],
			['ablauf.md', await docs('ablauf.md')],
		]) {
			expect(flat(page!).replaceAll('**', ''), name).toContain(STATUS_RULE);
		}
		expect(flat(await skill('termin-buchung'))).toContain('„Die Terminbuchung ist zurzeit nicht verfügbar“');
		expect(flat(await docs('termine.md'))).toContain('die Vorschau ist dafür kein Sonderfall');
	});

	it('Vorschau: höchstens die Startseite laden, kein Durchklicken', async () => {
		expect(block).toContain('von der Vorschau nur die Startseite laden (Menü sichtbar, fertig)');
		expect(flat(await skill('veroeffentlichen'))).toContain(
			'**Von der Vorschau lädst du höchstens eine Seite: die Startseite.** Prüf, dass sie lädt und das Menü sichtbar ist, fertig. Kein Durchklicken, keine weiteren Seiten',
		);
		expect(flat(await docs('ablauf.md'))).toContain(
			'Von der Vorschau lädst du höchstens eine Seite, die Startseite: Sie lädt, das Menü ist sichtbar, fertig. Kein Durchklicken',
		);
		// Die alte, zu weiche Regel aus 1.0.1 ist ersetzt.
		for (const text of [block, await skill('veroeffentlichen'), await docs('ablauf.md')]) {
			expect(text).not.toMatch(/Vorschau nur kurz prüfen|Prüf sie nur kurz|eine Stichprobe/);
		}
	});

	it('lange Wörter umbrechen, Anschrift mehrzeilig', async () => {
		const html = await readFile(join(ROOT, 'packages/create/template/src/app.html'), 'utf8');
		expect(html).toContain('<html lang="de">');
		const css = await readFile(join(ROOT, 'packages/create/template/src/app.css'), 'utf8');
		expect(css).toMatch(/hyphens: auto;\s*overflow-wrap: break-word;/);
		expect(css).not.toContain('anywhere');
		const funnel = await readFile(
			join(ROOT, 'packages/create/template/.claude/skills/funnel-mehrstufig/BewertungFunnel.svelte'),
			'utf8',
		);
		expect(funnel).toMatch(/hyphens: auto;\s*overflow-wrap: break-word;/);
		expect(funnel).not.toContain('anywhere');
		for (const name of ['erster-entwurf', 'neue-seite', 'funnel-mehrstufig']) {
			expect(await skill(name), name).toMatch(/hyphens: auto/);
		}
		for (const text of [
			await skill('erster-entwurf'),
			await skill('neue-seite'),
			await docs('gestaltung.md'),
		]) {
			expect(text).toContain('white-space: pre-line');
		}
	});

	it('Skills schicken nicht pauschal in die großen Nachschlage-Seiten', async () => {
		expect(block).toContain('von `komponenten.md` nur den Abschnitt des Bausteins');
		for (const name of ['website-planen', 'erster-entwurf', 'veroeffentlichen']) {
			expect(await skill(name), name).toMatch(/^Nur bei Bedarf: /m);
		}
	});
});

describe('Detailseiten', () => {
	it('regeln.md nennt jede Regel des Katalogs mit ihrer Korrektur', async () => {
		const page = await docs('regeln.md');
		for (const rule of RULES) expect(page, rule.id).toContain(`\`${rule.id}\``);
	});

	it('komponenten.md nennt zu jedem Baustein Beschreibung, Beispiel und Eigenschaften', async () => {
		const page = await docs('komponenten.md');
		for (const name of ['LeadForm', 'MediaImage', 'Text', 'RichText', 'CollectionList', 'ConsentGate']) {
			const start = page.indexOf(`## ${name}\n`);
			expect(start, name).toBeGreaterThanOrEqual(0);
			const section = page.slice(start, page.indexOf('\n## ', start + 5));
			expect(section, name).toContain('```svelte');
			expect(section, name).toContain(`${name}Props`);
		}
	});

	it('gibt auch verzweigte Typen vollständig wieder', async () => {
		const page = await docs('komponenten.md');
		const richText = page.slice(page.indexOf('## RichText\n'), page.indexOf('## Link\n'));
		expect(richText).toContain('content: SafeHtml | null | undefined;');
		expect(richText).toContain('default: string;');
		const image = page.slice(page.indexOf('## MediaImage\n'), page.indexOf('## MediaVideo\n'));
		for (const part of [
			'src: EnhancedPicture | string;',
			'media: MediaRef | null | undefined;',
			'decorative: true;',
		]) {
			expect(image).toContain(part);
		}
	});

	it('llms.txt verweist nur auf vorhandene Seiten', async () => {
		const index = await docs('llms.txt');
		const links = [...index.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]!);
		expect(links.length).toBeGreaterThan(5);
		for (const link of links) expect((await docs(link)).length, link).toBeGreaterThan(100);
	});

	it('Ablauf und Skills: erst eine Frage, dann lokal zeigen, hochladen erst nach dem Okay; Ausnahme ohne localhost', async () => {
		const skill = (name: string) =>
			readFile(join(ROOT, `packages/create/template/.claude/skills/${name}/SKILL.md`), 'utf8');
		const ablauf = await docs('ablauf.md');
		const entwurf = await skill('erster-entwurf');
		for (const text of [ablauf, entwurf]) {
			expect(text).toContain('Wie möchtest du vorgehen? (a) Wir besprechen kurz deine Seite');
			expect(text).toMatch(/je eine pro Nachricht/);
			expect(text).toMatch(/sichtbare[rn]? Platzhalter/);
			expect(text).toMatch(/nur wenn er die Adresse nennt/);
			expect(text).toMatch(/andere[rn]? Chats/);
			expect(text).toContain('http://localhost:5173');
			expect(text).toMatch(/nicht auf seinem Rechner/i);
			expect(text).toContain('<name>.dealsystem.site');
		}
		for (const text of [ablauf, entwurf, await skill('veroeffentlichen')]) {
			expect(text).toMatch(/ausdrücklichen Okay|ausdrücklich Ja sagt/);
			expect(text).toContain('„passt, zeig es online“');
		}
		// Zuerst das Ziel, dann das Vorgehen; branchenneutral, mit Strukturvorschlag aus `website-planen`.
		const planen = await skill('website-planen');
		const goal = 'Was bietest du an, für wen, und was soll ein Besucher auf deiner Seite tun';
		for (const text of [ablauf, entwurf, planen]) expect(text).toContain(goal);
		for (const text of [ablauf, entwurf]) {
			expect(text.indexOf(goal)).toBeLessThan(text.indexOf('Wie möchtest du vorgehen?'));
			expect(text).toContain('website-planen');
		}
		// Nur Quellen, die es gibt; jede Ziel-Zeile nennt ihre Bausteine.
		// Jede URL im Skill, unabhängig davon, ob sie einzeln in Klammern oder als Liste steht.
		const urls = [...planen.matchAll(/https?:\/\/[^\s),]+/g)].map((m) => m[0]);
		expect(urls.length).toBeGreaterThanOrEqual(5);
		for (const url of urls) {
			expect(url).toMatch(/^https:\/\/(www\.nngroup\.com|developers\.google\.com)\//);
		}
		for (const ziel of [
			'Anfragen',
			'Termine',
			'Verkauf über Anfrage',
			'Mitarbeiter finden',
			'Arbeiten zeigen',
		]) {
			expect(planen).toContain(`**${ziel}**`);
		}
		// Im Ablauf steht die erste Frage vor dem Anlegen, das lokale Zeigen vor dem Hochladen.
		expect(ablauf.indexOf('## 0. Erste Nachricht')).toBeLessThan(ablauf.indexOf('## 1. Neues Projekt'));
		expect(ablauf.indexOf('## 4. Bauen und lokal zeigen')).toBeLessThan(ablauf.indexOf('## 6. Hochladen'));
	});

	it('sagt in Ablauf, Rechtstexten und Skill gleichlautend: jede neue Vorschau braucht ein neues Ja', async () => {
		const skill = await readFile(
			join(ROOT, 'packages/create/template/.claude/skills/veroeffentlichen/SKILL.md'),
			'utf8',
		);
		for (const text of [await docs('ablauf.md'), skill]) {
			expect(text).toMatch(/Jede neue Vorschau braucht ein neues ausdrückliches Ja/);
		}
		expect(await docs('rechtstexte.md')).toMatch(/Jede neue Vorschau braucht ein neues ausdrückliches Ja/);
	});

	it('die Erfolgszeile, die die Anleitung zitiert, ist die der CLI', async () => {
		const { formatCheckText, RULE_SET_VERSION } = await import('dealsystem/check');
		const line = formatCheckText({
			passed: true,
			ruleSetVersion: RULE_SET_VERSION,
			stages: ['source', 'output'],
			errors: [],
			warnings: [],
		});
		expect(line).toContain('Prüfung bestanden: Quelltext und fertige Seite geprüft');
		expect(await docs('ablauf.md')).toContain('Prüfung bestanden: Quelltext und fertige Seite geprüft');
	});

	it('nennt die Karte ohne Eintrag und den Weg für andere fremde Dienste', async () => {
		const gestaltung = await docs('gestaltung.md');
		expect(gestaltung).toContain('<MapEmbed lat=');
		expect(gestaltung).toContain('extern.md');
		const extern = await docs('extern.md');
		expect(extern).toContain("external: { video: { preset: 'youtube' } }");
		expect(extern).toContain('<ExternalScript');
		expect(extern).toContain('csp: dealsystemCsp()');
		expect(await docs('komponenten.md')).toContain('## Embed');
		expect(await docs('komponenten.md')).toContain('## MapEmbed');
		expect(await docs('regeln.md')).toContain('`SEC-008`');
	});

	it('enthält keine vorformulierten Rechtstexte', async () => {
		const page = await docs('rechtstexte.md');
		expect(page).toContain('du schreibst auch\nkeine');
		expect(page).not.toMatch(/Art\. 6 Abs\.|§ 5 DDG|Verantwortlicher im Sinne/);
	});
});

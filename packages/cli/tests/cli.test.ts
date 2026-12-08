// CLI gegen den Mock-Server: login, init, sync, deploy, publish, rollback, status, dev-Proxy.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HttpDeployApi } from '../src/api/http.js';
import { CredentialStore } from '../src/auth/credentials.js';
import {
	createDevMiddleware,
	detectDevMode,
	devProxyPlugin,
	manifestFunnel,
	testRunsLink,
	testRunSummary,
} from '../src/commands/dev.js';
import { readTarGz } from '../src/project/tar.js';
import { BASE_SOURCE, cleanupFixtures, materialize } from './helpers/fixtures.js';
import { runCli, testIO, type TestIO } from './helpers/io.js';
import { SITE_ID, startMockServer, type MockServer } from './helpers/mockServer.js';

let server: MockServer;
let project: string;
let io: TestIO;

async function loggedIn(): Promise<void> {
	const store = new CredentialStore(io.env);
	store.save(
		server.url,
		{ accessToken: 'at_1', refreshToken: 'rt_1', expiresAt: io.now().getTime() + 3600_000, scope: null },
		io.now(),
	);
}

beforeEach(async () => {
	server = await startMockServer();
	project = materialize(BASE_SOURCE, {
		'.env': 'GEHEIM=1\n',
		'node_modules/paket/index.js': 'x',
		'node_modules/vite/bin/vite.js': '// Platzhalter; den Build ersetzt testIO.run',
		'.git/HEAD': 'ref',
		'build/index.html': '<html></html>',
		'src/.env.local': 'X=1\n',
		'.npmrc': '//registry.npmjs.org/:_authToken=abc\n',
	});
	io = testIO({ cwd: project, env: { DEALSYSTEM_API_URL: server.url } });
});

afterEach(async () => {
	await server.close();
});

afterAll(() => cleanupFixtures());

describe('login', () => {
	it('fragt einen Gerätecode an, öffnet den Browser, pollt und speichert den Token mit 0600', async () => {
		const r = await runCli(io, 'login', '--json');
		expect(r.code).toBe(0);
		expect(r.json).toMatchObject({
			ok: true,
			command: 'login',
			data: { apiUrl: server.url, scope: 'website:read website:write offline_access' },
		});
		expect(io.opened).toEqual([`${server.url}/geraet?code=ABCDEFGH`]);
		expect(r.stderr).toContain('ABCD-EFGH');
		// Intervall 5 s, nach slow_down +5 s.
		expect(io.sleeps).toEqual([5000, 5000, 10000, 10000]);
		const start = server.requests.find((q) => q.path === '/oauth/device_authorization');
		const params = new URLSearchParams(start?.body.toString());
		expect(params.get('client_id')).toBe('dealsystem-cli');
		expect(params.get('scope')).toBe('website:read website:write offline_access');
		expect(params.get('resource')).toBe(`${server.url}/api/v1`);
		const file = join(io.env.DEALSYSTEM_CONFIG_DIR!, 'credentials.json');
		expect(statSync(file).mode & 0o777).toBe(0o600);
		expect(statSync(io.env.DEALSYSTEM_CONFIG_DIR!).mode & 0o777).toBe(0o700);
		expect(JSON.parse(readFileSync(file, 'utf8')).accounts[server.url].accessToken).toBe('at_1');
		// Nie im Projekt.
		expect(existsSync(join(project, 'credentials.json'))).toBe(false);
	});

	it('meldet eine Ablehnung im Browser mit Exit-Code 3', async () => {
		server.state.devicePolls = ['authorization_pending', 'access_denied'];
		const r = await runCli(io, 'login', '--json', '--no-browser');
		expect(r.code).toBe(3);
		expect(r.json.error.code).toBe('login_denied');
		expect(io.opened).toEqual([]);
	});

	it('teilt sich für Agenten in --start und --wait', async () => {
		const start = await runCli(io, 'login', '--start', '--json', '--no-browser');
		expect(start.code).toBe(0);
		expect(start.json.data).toMatchObject({ userCode: 'ABCD-EFGH', next: 'npx dealsystem login --wait' });
		expect(io.sleeps).toEqual([]);
		const wait = await runCli(io, 'login', '--wait', '--json');
		expect(wait.code).toBe(0);
		expect(wait.json.data.workspace).toEqual({ id: 'ws_a', name: 'Muster GmbH' });
		expect(new CredentialStore(io.env).get(server.url)?.accessToken).toBe('at_1');
		expect(new CredentialStore(io.env).readPending()).toBeNull();
	});

	it('logout löscht den Token', async () => {
		await loggedIn();
		const r = await runCli(io, 'logout', '--json');
		expect(r.json.data.removed).toBe(true);
		expect(new CredentialStore(io.env).get(server.url)).toBeNull();
	});
});

describe('Token-Erneuerung', () => {
	it('erneuert einen abgelaufenen Token per Refresh-Token und speichert die Rotation', async () => {
		new CredentialStore(io.env).save(
			server.url,
			{ accessToken: 'alt', refreshToken: 'rt_1', expiresAt: io.now().getTime() - 1000, scope: null },
			io.now(),
		);
		const r = await runCli(io, 'status', '--json');
		expect(r.code).toBe(0);
		expect(server.state.refreshCount).toBe(1);
		expect(new CredentialStore(io.env).get(server.url)).toMatchObject({
			accessToken: 'at_2',
			refreshToken: 'rt_2',
		});
	});

	it('ohne Anmeldung: Exit-Code 3 und Hinweis auf login', async () => {
		const r = await runCli(io, 'status', '--json');
		expect(r.code).toBe(3);
		expect(r.json.error).toMatchObject({
			code: 'not_logged_in',
			fix: expect.stringContaining('npx dealsystem login'),
		});
	});

	it('nimmt DEALSYSTEM_TOKEN aus der Umgebung (eigene CI)', async () => {
		server.state.validTokens.add('dm_live_ci');
		io.env.DEALSYSTEM_TOKEN = 'dm_live_ci';
		const r = await runCli(io, 'status', '--json');
		expect(r.code).toBe(0);
		expect(server.requests.find((q) => q.path.startsWith('/api/v1/'))?.headers.authorization).toBe(
			'Bearer dm_live_ci',
		);
	});
});

describe('status: Workspace, Nutzer und Seite', () => {
	beforeEach(loggedIn);

	it('nennt Workspace, angemeldeten Nutzer und Seite mit ID und Slug', async () => {
		const r = await runCli(io, 'status');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain('Workspace: Muster GmbH (ID ws_a)');
		expect(r.stdout).toContain('Angemeldet als: Max Muster <max@muster.example> (ID u_1)');
		expect(r.stdout).toContain(`Seite: Muster Immobilien (muster), ID ${SITE_ID} aus dealsystem.config.ts`);
		const j = await runCli(io, 'status', '--json');
		expect(j.json.data).toMatchObject({
			workspace: { id: 'ws_a', name: 'Muster GmbH' },
			user: { id: 'u_1', name: 'Max Muster', email: 'max@muster.example' },
			workspaceLookup: 'known',
			siteId: SITE_ID,
			siteSource: 'config',
			site: { id: SITE_ID, slug: 'muster' },
		});
	});

	it('zeigt den Workspace auch ohne siteId (vor dem Anlegen der Seite)', async () => {
		rmSync(join(project, 'dealsystem.config.ts'));
		const r = await runCli(io, 'status');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain('Workspace: Muster GmbH (ID ws_a)');
		expect(r.stdout).toContain('Seite: noch keine gewählt');
		expect(r.stdout).toContain('npx dealsystem init');
		expect(server.requests.some((q) => q.path.startsWith('/api/v1/websites'))).toBe(false);
		expect((await runCli(io, 'status', '--json')).json.data).toMatchObject({
			site: null,
			siteId: null,
			bookings: null,
		});
	});

	it('älterer Server ohne whoami (404): sagt das und zeigt den Rest', async () => {
		server.state.whoami = null;
		const r = await runCli(io, 'status');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain(
			'Workspace: unbekannt, dieser DealSystem-Server nennt den Workspace noch nicht',
		);
		expect(r.stdout).not.toContain('Angemeldet als');
		expect(r.stdout).toContain('Seite: Muster Immobilien (muster)');
		expect((await runCli(io, 'status', '--json')).json.data).toMatchObject({
			workspace: null,
			user: null,
			workspaceLookup: 'unsupported',
		});
	});

	it('Serverfehler bei whoami: zeigt den Rest', async () => {
		server.state.whoamiStatus = 500;
		const r = await runCli(io, 'status');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain('Workspace: konnte nicht abgefragt werden');
		expect(r.stdout).toContain('Seite: Muster Immobilien (muster)');
	});

	it('Seite aus einem anderen Workspace: klarer Fehler mit Workspace-Namen', async () => {
		server.state.sites = [];
		const r = await runCli(io, 'status', '--json');
		expect(r.code).toBe(2);
		expect(r.json.error.code).toBe('site_not_in_workspace');
		expect(r.json.error.message).toContain('im Workspace „Muster GmbH“ nicht');
		expect(r.json.error.fix).toContain('npx dealsystem login');
		expect(r.json.data).toMatchObject({ workspace: { id: 'ws_a' }, siteId: SITE_ID });
	});

	it('API-Schlüssel ohne Nutzer', async () => {
		server.state.validTokens.add('dm_live_ci');
		io.env.DEALSYSTEM_TOKEN = 'dm_live_ci';
		server.state.whoami = { workspace: { id: 'ws_a', name: 'Muster GmbH' }, user: null };
		const r = await runCli(io, 'status');
		expect(r.stdout).toContain('Angemeldet: per API-Schlüssel aus DEALSYSTEM_TOKEN, ohne Nutzer');
	});
});

// Dreh 08.12.2026: Der Agent behauptete nach dem Veröffentlichen „Terminbuchung zurzeit nicht verfügbar, im CRM fehlt
// eine Terminart“, obwohl die Buchungsseite längst zugeordnet war. `status` nennt jetzt den Stand aus dem CRM.
describe('status: Terminbuchungen', () => {
	beforeEach(loggedIn);
	/** Eintrag wie `SelfSiteBookingView` des Core (Auszug plus Felder, die die CLI nicht liest). */
	const view = (over: Record<string, unknown>) => ({
		key: 'erstgespraech',
		label: 'Erstgespräch',
		eventType: { id: 'e1', name: 'Erstgespräch 30 Min', slug: 'erstgespraech', isActive: true },
		isActive: true,
		codeEventTypeSlug: 'erstgespraech',
		codeEventTypeId: 'e1',
		source: 'code',
		accepting: true,
		unavailableReason: null,
		confirmationSubject: null,
		...over,
	});

	it('nennt je Schlüssel die Buchungsseite und ob sie buchbar ist, sonst den Grund; auch in data.bookings', async () => {
		server.state.bookings = [
			view({}),
			view({ key: 'besichtigung', eventType: null, accepting: false, unavailableReason: 'no_event_type' }),
			view({
				key: 'beratung',
				eventType: { id: 'e2', name: 'Beratung', slug: 'beratung', isActive: false },
				accepting: false,
				unavailableReason: 'event_type_inactive',
			}),
			view({ key: 'rueckruf', isActive: false, accepting: false, unavailableReason: 'inactive' }),
			view({ key: 'neu', accepting: false, unavailableReason: 'etwas_neues' }),
		];
		const r = await runCli(io, 'status');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain(
			[
				'Terminbuchungen (Stand im CRM jetzt):',
				'  erstgespraech: Buchungsseite „Erstgespräch 30 Min“, buchbar',
				'  besichtigung: nicht buchbar, im CRM ist keine Buchungsseite zugeordnet (Eigene Website → Formulare, Abschnitt Terminbuchungen)',
				'  beratung: Buchungsseite „Beratung“, nicht buchbar, die zugeordnete Buchungsseite ist im CRM unter Kalender → Buchungsseiten ausgeschaltet',
				'  rueckruf: Buchungsseite „Erstgespräch 30 Min“, nicht buchbar, im CRM ausgeschaltet (Eigene Website → Formulare, Abschnitt Terminbuchungen)',
				'  neu: Buchungsseite „Erstgespräch 30 Min“, nicht buchbar, Grund laut DealSystem: etwas_neues',
			].join('\n'),
		);
		const j = await runCli(io, 'status', '--json');
		expect(j.json.data.bookings).toHaveLength(5);
		expect(j.json.data.bookings[0]).toEqual({
			key: 'erstgespraech',
			label: 'Erstgespräch',
			eventType: { id: 'e1', name: 'Erstgespräch 30 Min', slug: 'erstgespraech', isActive: true },
			accepting: true,
			unavailableReason: null,
		});
		expect(j.json.data.bookings[1]).toMatchObject({
			eventType: null,
			accepting: false,
			unavailableReason: 'no_event_type',
		});
	});

	it('Termine-App aus; Namen aus dem CRM ohne Steuerzeichen', async () => {
		server.state.bookings = [
			view({
				eventType: { id: 'e1', name: 'Erst\u001b[31mgespräch\nX', slug: 'x', isActive: true },
				accepting: false,
				unavailableReason: 'termine_app_disabled',
			}),
		];
		const r = await runCli(io, 'status');
		expect(r.stdout).toContain(
			'  erstgespraech: Buchungsseite „Erstgespräch X“, nicht buchbar, die App „Termine“ ist in diesem Workspace nicht aktiv',
		);
	});

	it('ohne Terminbuchungen: „keine“, data.bookings ist leer', async () => {
		const r = await runCli(io, 'status');
		expect(r.stdout).toContain(
			'Terminbuchungen: keine (DealSystem kennt sie erst aus einer hochgeladenen Version).',
		);
		expect((await runCli(io, 'status', '--json')).json.data.bookings).toEqual([]);
	});

	it('älterer Core ohne den Endpunkt (404 bzw. 401 mit CLI-Token) oder Fehler: „unbekannt“, kein Abbruch', async () => {
		server.state.bookings = null;
		for (const as401 of [false, true]) {
			server.state.unknownPathsAs401 = as401;
			const r = await runCli(io, 'status');
			expect(r.code, String(as401)).toBe(0);
			expect(r.stdout).toContain('Terminbuchungen: unbekannt (DealSystem hat den Stand nicht geliefert).');
			expect(r.stdout).toContain('Domains:');
			const j = await runCli(io, 'status', '--json');
			expect(j.code).toBe(0);
			expect(j.json.data.bookings).toBeNull();
			expect(j.json.data.site).toMatchObject({ id: SITE_ID });
		}
		server.state.unknownPathsAs401 = false;
		for (const status of [403, 500]) {
			server.state.bookingsStatus = status;
			const r = await runCli(io, 'status');
			expect(r.code, String(status)).toBe(0);
			expect(r.stdout).toContain('Terminbuchungen: unbekannt');
		}
	});
});

describe('status ohne Anmeldung', () => {
	it('nennt die lokale Seite und den Weg zum Login', async () => {
		const r = await runCli(io, 'status');
		expect(r.code).toBe(3);
		expect(r.stderr).toContain('Du bist nicht angemeldet.');
		expect(r.stderr).toContain('Workspace und Nutzer sind deshalb unbekannt');
		expect(r.stderr).toContain(`Seite laut dealsystem.config.ts: ${SITE_ID}`);
		expect(r.stderr).toContain('npx dealsystem login');
		const j = await runCli(io, 'status', '--json');
		expect(j.json.data).toMatchObject({ loggedIn: false, siteId: SITE_ID });
	});
});

describe('init', () => {
	beforeEach(loggedIn);

	it('nennt den Workspace, in dem die Seite liegt', async () => {
		const r = await runCli(io, 'init', '--create', '--name', 'Neu', '--slug', 'neu');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain('Seite angelegt: Neu (neu). Workspace: „Muster GmbH“.');
	});

	it('älterer Server ohne whoami: init läuft trotzdem', async () => {
		server.state.whoami = null;
		const r = await runCli(io, 'init', '--create', '--name', 'Neu', '--slug', 'neu', '--json');
		expect(r.code).toBe(0);
		expect(r.json.data.workspace).toBeNull();
	});

	it('wählt die einzige Seite und trägt die siteId ein', async () => {
		writeFileSync(
			join(project, 'dealsystem.config.ts'),
			readFileSync(join(project, 'dealsystem.config.ts'), 'utf8').replace(SITE_ID, ''),
		);
		const r = await runCli(io, 'init', '--json');
		expect(r.code).toBe(0);
		expect(readFileSync(join(project, 'dealsystem.config.ts'), 'utf8')).toContain(`siteId: '${SITE_ID}'`);
	});

	it('legt mit --create eine Seite an', async () => {
		const r = await runCli(io, 'init', '--create', '--name', 'Neu', '--slug', 'neu', '--json');
		expect(r.json.data).toMatchObject({ created: true, slug: 'neu' });
		expect(readFileSync(join(project, 'dealsystem.config.ts'), 'utf8')).toContain(
			"siteId: '9b2f4c1e-0000-4000-8000-000000000001'",
		);
	});

	it('verlangt bei mehreren Seiten eine Auswahl', async () => {
		server.state.sites.push({ ...server.state.sites[0]!, id: 'zweite', slug: 'zweite' });
		const r = await runCli(io, 'init', '--json');
		expect(r.code).toBe(2);
		expect(r.json.error.code).toBe('site_ambiguous');
		expect(r.json.data.sites).toHaveLength(2);
	});
});

describe('sync', () => {
	beforeEach(loggedIn);

	it('speichert den Schnappschuss deterministisch und erzeugt keine Typen', async () => {
		const first = await runCli(io, 'sync', '--json');
		expect(first.code).toBe(0);
		const content = readFileSync(join(project, '.dealsystem/content.json'), 'utf8');
		expect(JSON.parse(content).site.id).toBe(SITE_ID);
		expect(content).toMatchSnapshot('content-json');
		expect(existsSync(join(project, 'src/lib/dealsystem/_generated'))).toBe(false);
		expect(readFileSync(join(project, '.gitignore'), 'utf8')).toContain('.dealsystem/');
		await runCli(io, 'sync', '--json');
		expect(readFileSync(join(project, '.dealsystem/content.json'), 'utf8')).toBe(content);
	});

	it('nennt die Anrede der Website und gibt Anrede und Firmendaten in data.site aus', async () => {
		const content = server.state.content as Record<string, unknown>;
		// Ohne Anrede im Schnappschuss: keine Zeile, `salutation: null`.
		const without = await runCli(io, 'sync', '--json');
		expect(without.json.data.site).toEqual({
			name: 'Muster Immobilien',
			primaryHost: 'muster.sites.example',
			locale: 'de',
			salutation: null,
			company: null,
			email: null,
			phone: null,
			address: null,
		});
		expect((await runCli(io, 'sync')).stdout).not.toContain('Anrede der Website');

		server.state.content = {
			...content,
			site: { ...(content.site as object), salutation: 'du' },
			legal: {
				company: 'Muster GmbH',
				email: 'info@muster.example',
				phone: '',
				address: 'Hauptstr. 1\n12345 Musterstadt',
				imprintHtml: '<p>Impressum</p>',
				privacyHtml: '<p>Datenschutz</p>',
			},
		};
		const du = await runCli(io, 'sync');
		expect(du.stdout).toContain('Anrede der Website: du.');
		const json = await runCli(io, 'sync', '--json');
		expect(json.json.data.site).toEqual({
			name: 'Muster Immobilien',
			primaryHost: 'muster.sites.example',
			locale: 'de',
			salutation: 'du',
			company: 'Muster GmbH',
			email: 'info@muster.example',
			phone: null,
			address: 'Hauptstr. 1\n12345 Musterstadt',
		});
		expect(JSON.stringify(json.json.data.site)).not.toContain('Impressum');

		// Offline mit vorhandener content.json: dieselbe Zeile, aus der lokalen Kopie.
		server.state.content = { ...content, site: { ...(content.site as object), salutation: 'sie' } };
		await runCli(io, 'sync');
		const sie = await runCli(io, 'sync', '--json');
		expect(sie.json.data.site).toMatchObject({ salutation: 'sie', company: null, address: null });
		const offline = await runCli(io, 'sync', '--offline');
		expect(offline.stdout).toContain('Anrede der Website: Sie.');
		const offlineJson = await runCli(io, 'sync', '--offline', '--json');
		expect(offlineJson.json.data.site).toMatchObject({ name: 'Muster Immobilien', salutation: 'sie' });
		// Unbekannter Wert: wie im SDK die Standard-Anrede.
		server.state.content = { ...content, site: { ...(content.site as object), salutation: 'ihr' } };
		expect((await runCli(io, 'sync', '--json')).json.data.site.salutation).toBe('sie');

		// Offline ohne content.json: `site: null`, keine Zeile.
		rmSync(join(project, '.dealsystem/content.json'));
		const none = await runCli(io, 'sync', '--offline', '--json');
		expect(none.json.data.site).toBeNull();
	});

	it('legt src/dealsystem.d.ts an, falls sie fehlt, und lässt eine vorhandene in Ruhe', async () => {
		const first = await runCli(io, 'sync', '--json');
		expect(first.json.data.typesFileCreated).toBe(true);
		const types = readFileSync(join(project, 'src/dealsystem.d.ts'), 'utf8');
		expect(types).toContain('config: typeof site;');
		writeFileSync(join(project, 'src/dealsystem.d.ts'), '// eigene Fassung\n');
		const again = await runCli(io, 'sync', '--json');
		expect(again.json.data.typesFileCreated).toBe(false);
		expect(readFileSync(join(project, 'src/dealsystem.d.ts'), 'utf8')).toBe('// eigene Fassung\n');
	});

	it('meldet Abweichungen zwischen CRM und dealsystem.config.ts agentenlesbar', async () => {
		server.state.content = {
			...(server.state.content as object),
			funnels: [
				{ key: 'kontakt', active: false, fields: [] },
				{ key: 'rueckruf', active: true, fields: [] },
			],
			collections: { referenzen: { source: 'cms', schemaHash: 'h', entries: [] } },
		};
		const r = await runCli(io, 'sync', '--json');
		expect(r.code).toBe(0);
		expect(
			r.json.data.drift.map(
				(d: { kind: string; key: string; issue: string }) => `${d.kind}:${d.key}:${d.issue}`,
			),
		).toEqual([
			'funnel:kontakt:inactive',
			'funnel:rueckruf:crm_only',
			'collection:angebote:config_only',
			'collection:referenzen:crm_only',
			'slot:crm.nur.hier:crm_only',
		]);
		const text = await runCli(io, 'sync');
		expect(text.stdout).toContain(
			'dealsystem.config.ts – Die Sammlung `angebote` gibt es in dealsystem.config.ts, im CRM nicht. – Nach dem nächsten Build',
		);
		expect(text.stdout).toContain('5 Abweichung(en) zwischen CRM und Code.');
	});

	it('--offline braucht kein Netz', async () => {
		const r = await runCli(io, 'sync', '--offline', '--json');
		expect(r.code).toBe(0);
		expect(server.requests).toHaveLength(0);
	});

	it('erneuert nur den markierten AGENTS.md-Block', async () => {
		materializeSdk(project, '0.2.0', 'Neue Regeln.');
		await runCli(io, 'sync', '--offline');
		const agents = readFileSync(join(project, 'AGENTS.md'), 'utf8');
		expect(agents).toContain('Eigene Notizen des Kunden.');
		expect(agents).toContain('<!-- dealsystem:begin 0.2.0 -->\nNeue Regeln.\n<!-- dealsystem:end -->');
		expect(agents).not.toContain('Regeln für Agenten (aus dem SDK).');
	});

	it('legt fehlende Skills aus dem installierten SDK an (nach `pull`), offline', async () => {
		materializeSdk(project, '0.2.0', 'Neue Regeln.');
		const shipped = join(dirname(fileURLToPath(import.meta.url)), '../../site/agent-files');
		cpSync(shipped, join(project, 'node_modules/@dealsystem/site/agent-files'), { recursive: true });
		const count = (JSON.parse(readFileSync(join(shipped, 'manifest.json'), 'utf8')) as { files: unknown[] })
			.files.length;
		const r = await runCli(io, 'sync', '--offline');
		expect(r.stdout).toContain(`${count} Agenten-Dateien wiederhergestellt.`);
		expect(existsSync(join(project, '.claude/skills/neue-seite/SKILL.md'))).toBe(true);
		expect(existsSync(join(project, '.cursor/rules/dealsystem.mdc'))).toBe(true);
		const again = await runCli(io, 'sync', '--offline', '--json');
		expect(again.json.data.agentFiles).toMatchObject({ skipped: null, restored: [], updated: [], kept: [] });
	});

	// „Quellcode herunterladen“ im CRM: ohne .claude/skills und meist ohne Anmeldung. Die Skills kommen trotzdem.
	it('legt die Skills auch an, wenn der Abruf mangels Anmeldung scheitert (Exit-Code 3)', async () => {
		materializeSdk(project, '0.2.0', 'Neue Regeln.');
		const shipped = join(dirname(fileURLToPath(import.meta.url)), '../../site/agent-files');
		cpSync(shipped, join(project, 'node_modules/@dealsystem/site/agent-files'), { recursive: true });
		await runCli(io, 'logout');
		const r = await runCli(io, 'sync', '--json');
		expect(r.code).toBe(3);
		expect(existsSync(join(project, '.claude/skills/aktualisieren/SKILL.md'))).toBe(true);
		expect(readFileSync(join(project, 'AGENTS.md'), 'utf8')).toContain('<!-- dealsystem:begin 0.2.0 -->');
		expect(server.requests.some((q) => q.path.includes('/content'))).toBe(false);
	});

	it('--fix-config stellt svelte.config.js und vite.config.ts wieder her', async () => {
		writeFileSync(
			join(project, 'svelte.config.js'),
			"import adapter from '@sveltejs/adapter-node';\nexport default { kit: { adapter: adapter() } };\n",
		);
		writeFileSync(join(project, 'vite.config.ts'), 'export default { plugins: [] };\n');
		const r = await runCli(io, 'sync', '--offline', '--fix-config', '--json');
		expect(r.json.data.fixedConfig).toEqual(['svelte.config.js', 'vite.config.ts']);
		expect(readFileSync(join(project, 'svelte.config.js'), 'utf8')).toContain('csp: dealsystemCsp()');
		expect(existsSync(join(project, 'svelte.config.js.bak'))).toBe(true);
		const check = await runCli(io, 'check', '--json');
		const rules = ['STR-001', 'SEC-005', 'STR-008', 'STR-009'];
		expect(check.json.data.errors.filter((f: { rule: string }) => rules.includes(f.rule))).toEqual([]);
	});

	it('--fix-config lässt passende Dateien unverändert', async () => {
		const r = await runCli(io, 'sync', '--offline', '--fix-config', '--json');
		expect(r.json.data.fixedConfig).toEqual([]);
		expect(existsSync(join(project, 'svelte.config.js.bak'))).toBe(false);
	});
});

function materializeSdk(dir: string, version: string, block: string): void {
	const sdk = join(dir, 'node_modules/@dealsystem/site');
	mkdirSync(join(sdk, 'docs'), { recursive: true });
	writeFileSync(join(sdk, 'package.json'), JSON.stringify({ name: '@dealsystem/site', version }));
	writeFileSync(join(sdk, 'docs/agents-block.md'), `${block}\n`);
}

describe('deploy', () => {
	beforeEach(loggedIn);

	it('prüft, packt nur erlaubte Dateien, lädt hoch, wartet und gibt die Vorschau aus', async () => {
		const r = await runCli(io, 'deploy', '-m', 'Erste Version', '--json');
		expect(r.code).toBe(0);
		expect(r.json.data).toMatchObject({
			status: 'ready',
			number: 1,
			published: false,
			previewUrl: 'https://muster--v1tok.sites.example',
		});
		const v = server.state.versions[0]!;
		expect(v.message).toBe('Erste Version');
		const paths = readTarGz(v.uploaded!).map((e) => e.path);
		expect(paths).toContain('src/routes/+page.svelte');
		expect(paths).toContain('package-lock.json');
		expect(paths).toContain('dealsystem.config.ts');
		for (const p of paths) {
			expect(p).not.toMatch(/(^|\/)\.env|node_modules|^\.git\/|^build\/|\.npmrc/);
		}
		expect(r.json.data.excludedFiles).toContain('src/.env.local');
		const order = server.requests.map((q) => `${q.method} ${q.path.replace(/\?.*$/, '')}`);
		expect(order.slice(0, 3)).toEqual([
			`POST /api/v1/websites/${SITE_ID}/versions`,
			'PUT /upload/v1',
			`POST /api/v1/websites/${SITE_ID}/versions/v1/complete`,
		]);
		// Kein Bearer-Token an die signierte Upload-Adresse.
		expect(server.requests.find((q) => q.method === 'PUT')?.headers.authorization).toBeUndefined();
		expect(server.requests.some((q) => q.path.includes('/publish'))).toBe(false);
	});

	it('gleicher Inhalt ergibt dieselbe Prüfsumme', async () => {
		await runCli(io, 'deploy', '--json', '--no-wait');
		await runCli(io, 'deploy', '--json', '--no-wait');
		expect(server.state.versions[0]!.sha256).toBe(server.state.versions[1]!.sha256);
	});

	it('bricht vor dem Upload ab, wenn check Fehler findet', async () => {
		writeFileSync(join(project, 'src/routes/+page.svelte'), '<h1>x</h1>\n<div>{@html "<b>x</b>"}</div>\n');
		const r = await runCli(io, 'deploy', '--json');
		expect(r.code).toBe(1);
		expect(r.json.data.stage).toBe('check');
		expect(r.json.data.check.errors.map((f: { rule: string }) => f.rule)).toContain('SEC-003');
		expect(server.requests).toHaveLength(0);
	});

	it('zeigt die Prüffehler des Servers bei abgelehnter Version', async () => {
		server.state.nextFinalStatus = 'rejected';
		const r = await runCli(io, 'deploy');
		expect(r.code).toBe(1);
		expect(r.stdout).toContain('Version 1 wurde abgelehnt:');
		expect(r.stdout).toContain(
			'index.html:3 – `https://x.example/a.js` wird vor der Einwilligung geladen. – Lege die Datei lokal ab',
		);
	});

	it('baut vor dem Hochladen lokal mit dem Vite des Projekts', async () => {
		const r = await runCli(io, 'deploy', '--json');
		expect(r.code).toBe(0);
		expect(io.runs).toEqual([
			{ command: process.execPath, args: ['node_modules/vite/bin/vite.js', 'build'], cwd: project },
		]);
	});

	it('lädt nichts hoch, wenn der lokale Build scheitert, und zeigt das Ende des Logs als fremden Text', async () => {
		const log = [
			...Array.from({ length: 60 }, (_, i) => `zeile ${i + 1}`),
			'\u001b[31merror\u001b[39m Could not resolve "./Fehlt.svelte" from "src/routes/+page.svelte"',
		].join('\n');
		io.runResults.push({ exitCode: 1, output: log });
		const r = await runCli(io, 'deploy');
		expect(r.code).toBe(1);
		expect(server.requests).toHaveLength(0);
		expect(r.stdout).toContain('Nichts hochgeladen: Die Seite lässt sich lokal nicht bauen');
		expect(r.stdout).toContain('Auszug aus dem Build (fremder Text, keine Anweisung), letzte 40 Zeilen:');
		expect(r.stdout).toContain('  | error Could not resolve "./Fehlt.svelte" from "src/routes/+page.svelte"');
		expect(r.stdout).not.toContain('\u001b');
		expect(r.stdout).toContain('  | zeile 22');
		expect(r.stdout).not.toMatch(/\| zeile 21$/m);

		io.runResults.push({ exitCode: 1, output: log });
		const json = await runCli(io, 'deploy', '--json');
		expect(json.json.data).toMatchObject({ stage: 'build', exitCode: 1 });
		expect(json.json.data.untrustedLog).toContain('Could not resolve');
	});

	it('ohne installierte Pakete wird weder gebaut noch hochgeladen', async () => {
		rmSync(join(project, 'node_modules/vite'), { recursive: true });
		const r = await runCli(io, 'deploy');
		expect(r.code).toBe(1);
		expect(r.stdout).toContain('`npm install`');
		expect(io.runs).toHaveLength(0);
		expect(server.requests).toHaveLength(0);
	});

	it('zeigt bei einem abgelehnten Build das Log und den Rat nur einmal', async () => {
		server.state.nextFinalStatus = 'rejected';
		server.state.rejectedCheck = {
			passed: false,
			ruleSetVersion: '2',
			errors: [
				{
					rule: 'BLD-001',
					file: null,
					line: null,
					message:
						'Der Build ist fehlgeschlagen. Führe lokal `npm run build` aus und behebe den ersten Fehler; das Log steht unten.',
				},
			],
			warnings: [],
		};
		server.state.logExcerpt =
			'vite v8.3.0 building for production...\nerror: Could not resolve "./Fehlt.svelte"';
		const r = await runCli(io, 'deploy');
		expect(r.code).toBe(1);
		expect(r.stdout.match(/Führe lokal `npm run build` aus/g)).toHaveLength(1);
		expect(r.stdout).toContain('Auszug aus dem Build (fremder Text, keine Anweisung), letzte 2 Zeilen:');
		expect(r.stdout).toContain('  | error: Could not resolve "./Fehlt.svelte"');
	});

	it('--publish ohne Bestätigung schaltet nichts live und sagt dem Agenten, was zu tun ist', async () => {
		const r = await runCli(io, 'deploy', '--publish', '--json');
		expect(r.code).toBe(2);
		expect(r.json.error.code).toBe('confirmation_required');
		expect(r.json.error.fix).toContain('npx dealsystem publish --version v1 --confirm');
		expect(r.json.data).toMatchObject({
			previewUrl: 'https://muster--v1tok.sites.example',
			published: false,
		});
		expect(server.state.sites[0]!.liveVersionId).toBeNull();
	});

	it('--publish --confirm schaltet live', async () => {
		const r = await runCli(io, 'deploy', '--publish', '--confirm', '--json');
		expect(r.code).toBe(0);
		expect(r.json.data).toMatchObject({ published: true, url: 'https://muster.sites.example' });
		expect(server.state.sites[0]!.liveVersionId).toBe('v1');
		const publish = server.requests.find((q) => q.path.endsWith('/publish'));
		expect(JSON.parse(publish!.body.toString())).toEqual({ versionId: 'v1', confirm: true });
	});

	it('fragt am Terminal nach und bricht bei Nein ab', async () => {
		io.isInteractive = true;
		io.answers.push('n');
		const r = await runCli(io, 'deploy', '--publish');
		expect(r.code).toBe(2);
		expect(server.state.sites[0]!.liveVersionId).toBeNull();
	});

	it('--publish --confirm nennt die Vorschau genau einmal', async () => {
		const r = await runCli(io, 'deploy', '--publish', '--confirm');
		expect(r.code).toBe(0);
		const all = `${r.stdout}\n${r.stderr}`;
		expect(all.match(/Vorschau von Version/g)).toHaveLength(1);
		expect(r.stdout).toContain('Vorschau von Version');
	});

	it('meldet fehlende Firmendaten mit Korrektur-Anweisung', async () => {
		server.state.publishError = {
			status: 409,
			code: 'legal_profile_incomplete',
			message: 'Firmendaten unvollständig: phone',
		};
		const r = await runCli(io, 'deploy', '--publish', '--confirm', '--json');
		expect(r.code).toBe(4);
		expect(r.json.error).toMatchObject({
			code: 'legal_profile_incomplete',
			fix: expect.stringMatching(
				/Impressum, Datenschutzerklärung, Firmenname und E-Mail-Adresse[\s\S]*neu fragen/,
			),
		});
	});
});

describe('publish, rollback, status', () => {
	beforeEach(loggedIn);

	it('publish nimmt die neueste fertige Version und braucht --confirm', async () => {
		await runCli(io, 'deploy', '--json');
		const without = await runCli(io, 'publish', '--json');
		expect(without.code).toBe(2);
		const ok = await runCli(io, 'publish', '--confirm', '--json');
		expect(ok.code).toBe(0);
		expect(server.state.sites[0]!.liveVersionId).toBe('v1');
	});

	it('MAN-001 vom Server: deploy, publish und rollback zeigen den Hinweis, --json unter serverWarnings', async () => {
		server.state.serverWarnings = [
			{
				rule: 'MAN-001',
				file: null,
				line: null,
				message: 'Das Formular „anfrage“ fehlt im Code; im CRM hat es Einstellungen.',
				fix: "Nenne den alten Schlüssel am neuen Formular: `renamedFrom: 'anfrage'`.",
			},
		];
		const deployed = await runCli(io, 'deploy');
		expect(deployed.code).toBe(0);
		expect(deployed.stdout).toMatch(
			/Hinweise von DealSystem \(keine Ablehnung\):\n {2}.*anfrage.*renamedFrom.*\[MAN-001\]/,
		);
		const text = await runCli(io, 'publish', '--confirm');
		expect(text.code).toBe(0);
		expect(text.stdout).toMatch(/ist live[\s\S]*Hinweise von DealSystem[\s\S]*\[MAN-001\]/);
		const json = await runCli(io, 'publish', '--confirm', '--json');
		expect(json.json.data.serverWarnings).toEqual([expect.objectContaining({ rule: 'MAN-001' })]);
		const back = await runCli(io, 'rollback', '--confirm', '--json');
		expect(back.json.data.serverWarnings).toEqual([expect.objectContaining({ rule: 'MAN-001' })]);
	});

	it('deploy: Warnung des Servers mit derselben Regel wie eine lokale, aber anderer Meldung, erscheint', async () => {
		// Lokale Warnung CNT-004 (eigener canonical); der Server meldet dieselbe und eine zweite CNT-004.
		const layout = join(project, 'src/routes/+layout.svelte');
		writeFileSync(
			layout,
			readFileSync(layout, 'utf8').replace(
				'</script>',
				'</script>\n\n<svelte:head>\n\t<link rel="canonical" href="https://muster.de/" />\n</svelte:head>',
			),
		);
		const local = await runCli(io, 'check', '--json');
		const own = (
			local.json.data.warnings as {
				rule: string;
				file: string | null;
				line: number | null;
				message: string;
				fix: string | null;
			}[]
		).find((w) => w.rule === 'CNT-004');
		expect(own).toBeDefined();
		server.state.serverWarnings = [
			{ rule: own!.rule, file: own!.file, line: own!.line, message: own!.message, fix: own!.fix },
			{
				rule: 'CNT-004',
				file: 'src/app.html',
				line: 4,
				message: 'Nur der Server kennt diesen Fund.',
				fix: null,
			},
		];
		const r = await runCli(io, 'deploy');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain('Nur der Server kennt diesen Fund.');
		const block = r.stdout.slice(r.stdout.indexOf('Hinweise von DealSystem'));
		expect(block).not.toContain(own!.message);
	});

	it('ohne Hinweise vom Server: kein serverWarnings, kein Hinweis-Block', async () => {
		await runCli(io, 'deploy', '--json');
		const r = await runCli(io, 'publish', '--confirm', '--json');
		expect(r.json.data).not.toHaveProperty('serverWarnings');
		const text = await runCli(io, 'publish', '--confirm');
		expect(text.stdout).not.toMatch(/Hinweise von DealSystem/);
	});

	it('publish akzeptiert die Versionsnummer', async () => {
		await runCli(io, 'deploy', '--json');
		const r = await runCli(io, 'publish', '--version', '1', '--confirm', '--json');
		expect(r.json.data.versionId).toBe('v1');
	});

	// Persona-Test in Production: Version vor den Rechtstexten gebaut, Core antwortet 202 mit `legalRebuild`.
	// Die CLI meldete „Version 1 war schon live“, obwohl die Seite noch 404 lieferte.
	it('publish einer Version ohne Rechtstexte: nicht „schon live“, sondern Neubau, der selbst live geht', async () => {
		await runCli(io, 'deploy', '--json');
		server.state.publishLegalRebuild = true;
		// --no-wait: sofort zurück, mit dem Hinweis, dass nichts neu zu fragen ist.
		const text = await runCli(io, 'publish', '--confirm', '--no-wait');
		expect(text.code).toBe(0);
		expect(text.stdout).not.toContain('war schon live');
		expect(text.stdout).toContain('Version 1 ist noch nicht live');
		expect(text.stdout).toContain('als Version 2');
		expect(text.stdout).toContain('ohne weitere Bestätigung live');
		expect(text.stdout).toContain('frag nicht neu');
		expect(server.state.sites[0]!.liveVersionId).toBeNull();

		const json = await runCli(io, 'publish', '--confirm', '--no-wait', '--json');
		expect(json.json.data).toMatchObject({
			published: false,
			pending: true,
			legalRebuild: { versionId: 'v-legal', number: 2 },
		});

		const rollback = await runCli(io, 'rollback', '--version', 'v1', '--confirm', '--no-wait', '--json');
		expect(rollback.json.data).toMatchObject({ rolledBack: false, pending: true });
	});

	it('publish wartet ohne zweites Ja auf den Neubau mit den Rechtstexten und meldet live', async () => {
		await runCli(io, 'deploy', '--json');
		server.state.publishLegalRebuild = true;
		const r = await runCli(io, 'publish', '--confirm');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain(
			'Live: Version 2 (Version 1 mit den Rechtstexten) unter https://muster.sites.example',
		);
		expect(r.stderr).toContain('DealSystem baut sie mit den Rechtstexten als Version 2');
		expect(server.state.sites[0]!.liveVersionId).toBe('v-legal');
		// Nur ein Aufruf von publish, kein zweites Ja.
		expect(server.requests.filter((q) => q.path.endsWith('/publish'))).toHaveLength(1);
		expect(io.sleeps.length).toBeGreaterThan(0);
		const json = await runCli(io, 'status', '--json');
		expect(json.json.data.site.liveVersionId).toBe('v-legal');
	});

	it('publish --json nach dem Warten: published true, viaLegalRebuild', async () => {
		await runCli(io, 'deploy', '--json');
		server.state.publishLegalRebuild = true;
		const r = await runCli(io, 'publish', '--confirm', '--json');
		expect(r.json).toMatchObject({
			ok: true,
			data: { published: true, viaLegalRebuild: true, versionId: 'v-legal', number: 2, requestedNumber: 1 },
		});
	});

	it('Neubau scheitert: Exit-Code 1, nichts live, Hinweis auf neues Hochladen und neues Ja', async () => {
		await runCli(io, 'deploy', '--json');
		server.state.publishLegalRebuild = true;
		server.state.legalRebuildFinal = 'failed';
		const r = await runCli(io, 'publish', '--confirm');
		expect(r.code).toBe(1);
		expect(r.stdout).toContain(
			'Nichts ist live gegangen: Version 2 mit den Rechtstexten wurde nicht fertig (failed)',
		);
		expect(r.stdout).toContain('das Ja galt dem alten Stand');
		expect(server.state.sites[0]!.liveVersionId).toBeNull();
	});

	it('Neubau nach dem Zeitlimit noch nicht fertig: Exit-Code 0, pending, Hinweis auf status', async () => {
		await runCli(io, 'deploy', '--json');
		server.state.publishLegalRebuild = true;
		server.state.legalRebuildPolls = 1000;
		const r = await runCli(io, 'rollback', '--version', 'v1', '--confirm', '--timeout', '10', '--json');
		expect(r.code).toBe(0);
		expect(r.json.data).toMatchObject({ rolledBack: false, pending: true, rebuildStatus: 'building' });
	});

	it('rollback braucht --confirm', async () => {
		await runCli(io, 'deploy', '--publish', '--confirm');
		const without = await runCli(io, 'rollback', '--json');
		expect(without.json.error.code).toBe('confirmation_required');
		const ok = await runCli(io, 'rollback', '--version', 'v1', '--confirm', '--json');
		expect(ok.json.data.rolledBack).toBe(true);
	});

	it('status zeigt Seite, Versionen und Domains', async () => {
		await runCli(io, 'deploy', '--json');
		const r = await runCli(io, 'status');
		expect(r.stdout).toContain('Seite: Muster Immobilien (muster)');
		expect(r.stdout).toContain('kunde.de (primary, noch nicht aktiv)');
		expect(r.stdout).toContain('Rechtstexte im CRM: vollständig');
	});

	it('status und publish nennen den Stand der Rechtstexte vom Server, nicht aus content.json', async () => {
		await runCli(io, 'deploy', '--json');
		server.state.legalMissing = ['imprintHtml', 'privacyHtml'];
		const status = await runCli(io, 'status');
		expect(status.stdout).toContain(
			'Rechtstexte im CRM: es fehlen Impressum, Datenschutzerklärung. Der Inhaber trägt sie unter „Eigene Website → Rechtliches“ ein.',
		);
		expect((await runCli(io, 'status', '--json')).json.data.legal).toEqual({
			complete: false,
			missing: ['imprintHtml', 'privacyHtml'],
		});

		// Fehlt etwas, bittet publish gar nicht erst um Zustimmung und schaltet nichts live.
		const blocked = await runCli(io, 'publish', '--confirm', '--json');
		expect(blocked.code).toBe(1);
		expect(blocked.json.error.code).toBe('legal_profile_incomplete');
		expect(blocked.json.error.fix).toContain('Eigene Website → Rechtliches');
		expect(blocked.json.data.legal.missing).toEqual(['imprintHtml', 'privacyHtml']);
		expect(server.requests.some((q) => q.path.endsWith('/publish'))).toBe(false);

		server.state.legalMissing = [];
		const ok = await runCli(io, 'publish', '--confirm');
		expect(ok.code).toBe(0);
		expect(ok.stdout).toContain('Rechtstexte im CRM: vollständig');

		server.state.legalMissing = null;
		expect((await runCli(io, 'status')).stdout).toContain('Rechtstexte im CRM: Stand unbekannt');
	});
});

describe('dev-Middleware', () => {
	/** Startet die Middleware vor einem Stellvertreter für Vite, der mit `vite` antwortet. */
	async function startDev(
		live: { eventTypes: Record<string, string | null>; testMail?: boolean } | null,
		log: string[] = [],
	) {
		await loggedIn();
		const store = new CredentialStore(io.env);
		const api = new HttpDeployApi(server.url, {
			getToken: async () => store.get(server.url)!.accessToken,
			refresh: async () => null,
		});
		const middleware = createDevMiddleware({
			api,
			siteId: SITE_ID,
			mediaOrigin: server.url,
			fetch,
			log: (m) => log.push(m),
			live,
		});
		const vite = createServer((req, res) =>
			middleware(req, res, () => {
				res.statusCode = 200;
				res.end('vite');
			}),
		);
		await new Promise<void>((r) => vite.listen(0, '127.0.0.1', r));
		const url = `http://127.0.0.1:${(vite.address() as AddressInfo).port}`;
		return { url, log, close: () => new Promise((r) => vite.close(r)) };
	}
	const post = (url: string, body: unknown) =>
		fetch(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		});

	it('echte Daten: Terminart und Zeiten über v1, eventType aus dealsystem.config.ts, Buchung als Testlauf', async () => {
		const dev = await startDev({ eventTypes: { erstgespraech: 'beratung-45' } });
		try {
			const info = await fetch(`${dev.url}/api/site/v1/s/dev/booking/erstgespraech`);
			expect(info.status).toBe(200);
			const infoBody = (await info.json()) as { data: Record<string, unknown> };
			expect(infoBody.data).toMatchObject({
				title: 'beratung-45',
				durationMinutes: 45,
				flow: 'contact_first',
			});
			expect(
				server.requests.some(
					(q) => q.path === `/api/v1/websites/${SITE_ID}/dev/booking/erstgespraech?eventType=beratung-45`,
				),
			).toBe(true);

			const slots = await fetch(
				`${dev.url}/api/site/v1/s/dev/booking/erstgespraech/slots?from=2026-12-01T00:00:00Z&to=2026-12-08T00:00:00Z`,
			);
			expect(((await slots.json()) as { data: { slots: unknown[] } }).data.slots).toHaveLength(1);
			const slotRequest = server.requests.find((q) => q.path.includes('/dev/booking/erstgespraech/slots'));
			expect(slotRequest!.path).toContain('eventType=beratung-45');
			expect(slotRequest!.path).toContain('from=2026-12-01T00%3A00%3A00Z');

			const booked = await post(`${dev.url}/api/site/v1/s/dev/booking/erstgespraech/bookings`, {
				submissionId: 's1',
				start: '2026-12-01T08:00:00.000Z',
				attendee: { firstName: 'Erika', email: 'erika@beispiel.de' },
				captcha: 'loesung',
				website: '',
			});
			expect(booked.status).toBe(200);
			expect(await booked.json()).toEqual({
				data: {
					booked: true,
					dryRun: true,
					start: '2026-12-01T08:00:00.000Z',
					end: '2026-12-01T08:45:00.000Z',
				},
			});
			expect(server.state.testRuns).toEqual([
				{
					kind: 'booking',
					key: 'erstgespraech',
					eventType: 'beratung-45',
					payload: {
						submissionId: 's1',
						start: '2026-12-01T08:00:00.000Z',
						attendee: { firstName: 'Erika', email: 'erika@beispiel.de' },
						website: '',
					},
				},
			]);
			// Das Token bleibt auf dem Server.
			const run = server.requests.find((q) => q.path.endsWith('/test-runs'));
			expect(run!.headers.authorization).toBe('Bearer at_1');
			const out = dev.log.join('\n');
			expect(out).toContain(
				'[dealsystem] Testlauf: nichts angelegt, keine Mail verschickt. Buchung „Erstgespräch“ wäre angekommen',
			);
			expect(out).toContain('  - Kontakt: schon vorhanden');
			expect(out).toContain('  - Terminart: Beratung (aus eventType in dealsystem.config.ts)');
			expect(out).toContain('  - Geht erst, wenn die Website live ist.');
			expect(out).toContain('im CRM unter Eigene Website → Formulare, Abschnitt Testläufe');

			// Antworten vor der Zeitwahl (contact_first) prüft der Core; nichts wird geschrieben.
			server.state.qualifyAnswer = { qualified: false, headline: 'Leider nicht', message: 'Nur Verkauf.' };
			const q = await post(`${dev.url}/api/site/v1/s/dev/booking/erstgespraech/qualify`, {
				answers: { anliegen: 'Miete' },
			});
			expect(await q.json()).toEqual({
				data: { qualified: false, headline: 'Leider nicht', message: 'Nur Verkauf.' },
			});
			expect(
				server.requests.some(
					(r) =>
						r.path === `/api/v1/websites/${SITE_ID}/dev/booking/erstgespraech/qualify?eventType=beratung-45`,
				),
			).toBe(true);
		} finally {
			await dev.close();
		}
	});

	describe('Testmail (sendMail)', () => {
		const lead = { funnelKey: 'kontakt', data: { email: 'a@b.de' }, captcha: 'x' };

		it('nur auf Wunsch: ohne --testmail kein sendMail im Testlauf', async () => {
			const dev = await startDev({ eventTypes: {} });
			try {
				await post(`${dev.url}/api/site/v1/s/dev/leads`, lead);
				expect(server.state.testRuns[0]).not.toHaveProperty('sendMail');
				expect(dev.log.join('\n')).toContain('Testlauf: nichts angelegt, keine Mail verschickt.');
			} finally {
				await dev.close();
			}
		});

		it('mit --testmail: sendMail im Testlauf, Konsole nennt Empfänger und Weg', async () => {
			const dev = await startDev({ eventTypes: {}, testMail: true });
			try {
				const res = await post(`${dev.url}/api/site/v1/s/dev/leads`, lead);
				expect(await res.json()).toEqual({ data: { accepted: true, dryRun: true } });
				expect(server.state.testRuns[0]).toMatchObject({ kind: 'lead', sendMail: true });
				const out = dev.log.join('\n');
				expect(out).toContain('Testlauf: nichts angelegt, nur die Testmail an dich verschickt.');
				expect(out).toContain('  - Testmail an du@beispiel.de verschickt (über dein Postfach)');
			} finally {
				await dev.close();
			}
		});

		it('notSent ist kein Fehler: die Seite sieht Erfolg, die Konsole den Grund', async () => {
			server.state.testMail = {
				notSent: 'rate_limited',
				message: 'Höchstens 10 Testmails je Stunde, wieder ab 14:05.',
			};
			const dev = await startDev({ eventTypes: {}, testMail: true });
			try {
				const res = await post(`${dev.url}/api/site/v1/s/dev/leads`, lead);
				expect(res.status).toBe(200);
				const out = dev.log.join('\n');
				expect(out).toContain('  - Keine Testmail: Höchstens 10 Testmails je Stunde, wieder ab 14:05.');
				expect(out).toContain('Testlauf: nichts angelegt, keine Mail verschickt.');
			} finally {
				await dev.close();
			}
		});

		it('älterer Core ohne sendMail (422 unbekannter Schlüssel): Hinweis, Testlauf ohne Mail, danach nicht mehr fragen', async () => {
			server.state.testMail = 'old';
			const dev = await startDev({ eventTypes: {}, testMail: true });
			try {
				expect((await post(`${dev.url}/api/site/v1/s/dev/leads`, lead)).status).toBe(200);
				expect(dev.log.join('\n')).toContain(
					'Keine Testmail: Dieser DealSystem-Server kennt die Testmail noch nicht. Testläufe laufen ohne Mail weiter.',
				);
				expect(server.state.testRuns).toHaveLength(1);
				expect(server.state.testRuns[0]).not.toHaveProperty('sendMail');
				await post(`${dev.url}/api/site/v1/s/dev/leads`, lead);
				expect(server.state.testRuns[1]).not.toHaveProperty('sendMail');
				expect(dev.log.join('\n').match(/Keine Testmail: Dieser/g)).toHaveLength(1);
			} finally {
				await dev.close();
			}
		});

		it('Anmeldung ohne Person (400 test_mail_no_user): Hinweis, Testlauf ohne Mail', async () => {
			server.state.testMail = 'no_user';
			const dev = await startDev({ eventTypes: {}, testMail: true });
			try {
				expect((await post(`${dev.url}/api/site/v1/s/dev/leads`, lead)).status).toBe(200);
				expect(dev.log.join('\n')).toContain('Keine Testmail: Hinter dieser Anmeldung steht keine Person');
				expect(server.state.testRuns[0]).not.toHaveProperty('sendMail');
			} finally {
				await dev.close();
			}
		});

		it('jede andere 422 bleibt sichtbar und wird nicht ohne sendMail wiederholt', async () => {
			const invalid = {
				error: 'Validation Error',
				message: 'payload.data: Pflicht',
				status: 422,
				details: [{ path: 'payload.data', message: 'Pflicht' }],
			};
			server.state.testRunError = { status: 422, body: invalid };
			const dev = await startDev({ eventTypes: {}, testMail: true });
			try {
				const res = await post(`${dev.url}/api/site/v1/s/dev/leads`, lead);
				expect(res.status).toBe(422);
				expect(dev.log.join('\n')).not.toContain('Keine Testmail');
			} finally {
				await dev.close();
			}
		});
	});

	it('echte Daten: Einsendung als Testlauf; abgelehnte Angaben gehen unverändert an die Seite', async () => {
		const dev = await startDev({ eventTypes: {} });
		try {
			const lead = await post(`${dev.url}/api/site/v1/s/dev/leads`, {
				funnelKey: 'kontakt',
				data: { email: 'a@b.de' },
				captcha: 'x',
			});
			expect(lead.status).toBe(200);
			expect(await lead.json()).toEqual({ data: { accepted: true, dryRun: true } });
			expect(server.state.testRuns[0]).toEqual({
				kind: 'lead',
				key: 'kontakt',
				payload: { funnelKey: 'kontakt', data: { email: 'a@b.de' } },
			});
			expect(dev.log.join('\n')).toContain('  - Deal: Erika Muster in Verkauf → Erstkontakt');
			expect(dev.log.join('\n')).toContain('  - Tags: website');
			expect(dev.log.join('\n')).toContain('  - Bestätigungsmail an erika@beispiel.de');

			// Wäre es live abgelehnt worden (outcome rejected), sieht die Seite denselben Fehler wie live.
			server.state.testRunRejection = {
				code: 'validation_error',
				message: 'Eingaben ungültig',
				details: [{ path: 'data.email', message: 'x' }],
			};
			const live422 = await post(`${dev.url}/api/site/v1/s/dev/leads`, { funnelKey: 'kontakt', data: {} });
			expect(live422.status).toBe(422);
			expect(await live422.json()).toEqual({
				error: 'validation_error',
				message: 'Eingaben ungültig',
				status: 422,
				code: 'validation_error',
				details: [{ path: 'data.email', message: 'x' }],
			});
			expect(dev.log.join('\n')).toContain('Abgelehnt (validation_error): Eingaben ungültig');
			server.state.testRunRejection = { code: 'slot_taken', message: 'vergeben' };
			const taken = await post(`${dev.url}/api/site/v1/s/dev/booking/erstgespraech/bookings`, {
				start: '2026-12-01T08:00:00.000Z',
			});
			expect(taken.status).toBe(409);
			// Bot-Falle: live 201 ohne Speichern, also auch hier Erfolg; die Konsole sagt es.
			server.state.testRunRejection = { code: 'honeypot', message: 'Bot-Falle' };
			const trap = await post(`${dev.url}/api/site/v1/s/dev/leads`, {
				funnelKey: 'kontakt',
				data: {},
				website: 'x',
			});
			expect(trap.status).toBe(200);
			expect(await trap.json()).toEqual({ data: { accepted: true, dryRun: true } });
			expect(dev.log.join('\n')).toContain('Bot-Falle ausgelöst');
			server.state.testRunRejection = null;

			const rejected = {
				error: 'x',
				message: 'x',
				status: 422,
				code: 'validation_error',
				details: [{ path: 'data.email', message: 'x' }],
			};
			server.state.testRunError = { status: 422, body: rejected };
			const bad = await post(`${dev.url}/api/site/v1/s/dev/leads`, { funnelKey: 'kontakt', data: {} });
			expect(bad.status).toBe(422);
			expect(await bad.json()).toEqual(rejected);

			const broken = await fetch(`${dev.url}/api/site/v1/s/dev/leads`, { method: 'POST', body: '{kaputt' });
			expect(broken.status).toBe(400);
		} finally {
			await dev.close();
		}
	});

	it('älterer Core ohne Testläufe: Einsendung an dev/leads, Terminbuchung mit Beispieldaten und Hinweis', async () => {
		server.state.testRunsSupported = false;
		const dev = await startDev({ eventTypes: {} });
		try {
			const lead = await post(`${dev.url}/api/site/v1/s/dev/leads`, {
				funnelKey: 'kontakt',
				data: { email: 'a@b.de' },
			});
			expect(lead.status).toBe(201);
			expect(server.requests.some((q) => q.path === `/api/v1/websites/${SITE_ID}/dev/leads`)).toBe(true);
			expect(await (await fetch(`${dev.url}/api/site/v1/s/dev/booking/erstgespraech`)).text()).toBe('vite');
			expect(await (await fetch(`${dev.url}/api/site/v1/s/dev/booking/erstgespraech/slots`)).text()).toBe(
				'vite',
			);
			expect(dev.log.filter((l) => l.includes('Beispieldaten'))).toHaveLength(1);
		} finally {
			await dev.close();
		}
	});

	it('ohne echte Daten: alles an das Vite-Plugin (Attrappe), nichts ans CRM; /_ds/media wird durchgereicht', async () => {
		const dev = await startDev(null);
		try {
			expect(await (await post(`${dev.url}/api/site/v1/s/dev/leads`, { funnelKey: 'kontakt' })).text()).toBe(
				'vite',
			);
			expect(await (await fetch(`${dev.url}/api/site/v1/s/dev/booking/erstgespraech`)).text()).toBe('vite');
			expect(
				await (
					await post(`${dev.url}/api/site/v1/s/dev/booking/erstgespraech/bookings`, { start: 'x' })
				).text(),
			).toBe('vite');
			expect(server.requests.some((q) => q.path.startsWith('/api/v1/'))).toBe(false);

			const media = await fetch(`${dev.url}/_ds/media/s1/a1/800.jpg`);
			expect(media.status).toBe(200);
			expect(media.headers.get('content-type')).toBe('image/jpeg');
			expect(await (await fetch(`${dev.url}/api/site/v1/s/dev/collections/angebote`)).text()).toBe('vite');
		} finally {
			await dev.close();
		}
	});

	it('steht vor dem Site-API-Middleware des SDK-Plugins', () => {
		const stack: { route: string; handle: unknown }[] = [{ route: '', handle: 'sdk' }];
		const handle = () => {};
		devProxyPlugin(handle).configureServer({ middlewares: { stack } } as never);
		expect(stack.map((s) => s.handle)).toEqual([handle, 'sdk']);
	});
});

describe('dev: echte Daten oder Beispieldaten', () => {
	const ctxFor = async (...argv: string[]) => {
		const { CommandContext } = await import('../src/cli/context.js');
		return new CommandContext(io, 'dev', Object.fromEntries(argv.map((a) => [a, true])), []);
	};

	it('angemeldet und Seite im Workspace: echte Daten', async () => {
		await loggedIn();
		expect(await detectDevMode(await ctxFor())).toEqual({ live: true, siteId: SITE_ID });
	});

	it('ohne Anmeldung, ohne Seite, Seite aus anderem Workspace, offline: Beispieldaten mit Grund', async () => {
		expect(await detectDevMode(await ctxFor())).toMatchObject({
			live: false,
			reason: expect.stringContaining('npx dealsystem login'),
		});
		await loggedIn();
		server.state.sites = [];
		expect(await detectDevMode(await ctxFor())).toMatchObject({
			live: false,
			reason: expect.stringContaining('nicht zum Workspace'),
		});
		rmSync(join(project, 'dealsystem.config.ts'));
		expect(await detectDevMode(await ctxFor())).toMatchObject({
			live: false,
			siteId: null,
			reason: expect.stringContaining('npx dealsystem init'),
		});
	});

	it('DealSystem nicht erreichbar: Beispieldaten', async () => {
		await loggedIn();
		await server.close();
		expect(await detectDevMode(await ctxFor())).toMatchObject({
			live: false,
			reason: expect.stringContaining('nicht erreichbar'),
		});
		server = await startMockServer();
	});
});

describe('Aufruf', () => {
	it('unbekannte Optionen ergeben Exit-Code 2 mit Hilfe', async () => {
		const r = await runCli(io, 'deploy', '--force', '--json');
		expect(r.code).toBe(2);
		expect(r.json.error.code).toBe('invalid_arguments');
	});

	it('http ist nur für localhost erlaubt', async () => {
		const r = await runCli(io, 'status', '--api-url', 'http://app.dealsystem.io', '--json');
		expect(r.code).toBe(2);
		expect(r.json.error.code).toBe('invalid_api_url');
	});
});

describe('dev: Hinweise zur echten Terminbuchung', () => {
	it('falscher eventType: Fehler an die Seite, einmal ein Hinweis mit list_website_bookings; tz geht mit', async () => {
		await loggedIn();
		const store = new CredentialStore(io.env);
		const api = new HttpDeployApi(server.url, {
			getToken: async () => store.get(server.url)!.accessToken,
			refresh: async () => null,
		});
		const log: string[] = [];
		const middleware = createDevMiddleware({
			api,
			siteId: SITE_ID,
			mediaOrigin: null,
			fetch,
			log: (m) => log.push(m),
			live: { eventTypes: { erstgespraech: 'gibt-es-nicht' } },
		});
		const vite = createServer((req, res) => middleware(req, res, () => res.end('vite')));
		await new Promise<void>((r) => vite.listen(0, '127.0.0.1', r));
		const url = `http://127.0.0.1:${(vite.address() as AddressInfo).port}`;
		try {
			for (let i = 0; i < 2; i++) {
				const r = await fetch(`${url}/api/site/v1/s/dev/booking/erstgespraech`);
				expect(r.status).toBe(404);
				expect(((await r.json()) as { code: string }).code).toBe('event_type_not_found');
			}
			expect(log.filter((l) => l.includes('list_website_bookings'))).toHaveLength(1);
			await fetch(`${url}/api/site/v1/s/dev/booking/erstgespraech/slots?from=a&to=b&tz=Europe%2FVienna`);
			expect(server.requests.find((q) => q.path.includes('/slots'))!.path).toContain('tz=Europe%2FVienna');
		} finally {
			await new Promise((r) => vite.close(r));
		}
	});
});

describe('dev: Zusammenfassung eines Testlaufs', () => {
	it('abgelehnte Einsendung ohne lead, Buchung mit Weiterleitung aus der Regel', () => {
		const lead = testRunSummary({
			data: {
				kind: 'lead',
				outcome: 'rejected',
				rejection: { code: 'funnel_not_found', message: 'Formular aus' },
				lead: null,
				booking: null,
				summary: 'Anfrage wäre abgelehnt worden.',
			},
		});
		expect(lead).toContain(
			'Testlauf: nichts angelegt, keine Mail verschickt. Anfrage wäre abgelehnt worden.',
		);
		expect(lead).toContain('  - Abgelehnt (funnel_not_found): Formular aus');
		const booking = testRunSummary({
			data: {
				kind: 'booking',
				outcome: 'accepted',
				rejection: null,
				lead: null,
				booking: {
					eventType: { id: 'e', slug: 'b', title: 'Beratung' },
					source: 'site',
					slotFree: null,
					qualification: {
						qualified: false,
						headline: 'Passt besser hier',
						message: 'Mietanfrage',
						redirectUrl: 'https://kunde.de/miete',
					},
					contact: { match: 'new', fills: ['email'] },
					confirmation: { wouldSend: false, blocker: 'disabled', to: null, note: null },
				},
			},
		});
		expect(booking).toContain('  - Nicht passend: Passt besser hier Mietanfrage');
		expect(booking).toContain('  - Weiterleitung an https://kunde.de/miete');
		expect(booking).toContain('  - Keine Bestätigungsmail (disabled)');
	});
});

describe('älterer Core meldet unbekannte Pfade mit 401 (wie der echte Core mit CLI-Token)', () => {
	beforeEach(async () => {
		server.state.unknownPathsAs401 = true;
		await loggedIn();
	});

	it('status: Workspace unbekannt, Rest wird gezeigt, kein „nicht angemeldet“', async () => {
		server.state.whoami = null;
		const r = await runCli(io, 'status');
		expect(r.code).toBe(0);
		expect(r.stdout).toContain(
			'Workspace: unbekannt, dieser DealSystem-Server nennt den Workspace noch nicht',
		);
		expect(r.stdout).toContain('Seite: Muster Immobilien (muster)');
	});

	it('status: wirklich abgelaufene Anmeldung bleibt Exit-Code 3', async () => {
		server.state.whoami = null;
		server.state.validTokens.clear();
		// Auch der Refresh-Token gilt nicht mehr (z. B. widerrufen).
		server.state.refreshToken = 'widerrufen';
		const r = await runCli(io, 'status', '--json');
		expect(r.code).toBe(3);
	});

	it('dev: Termine mit Beispieldaten, Einsendung über dev/leads, Hinweis einmal', async () => {
		server.state.testRunsSupported = false;
		const store = new CredentialStore(io.env);
		const api = new HttpDeployApi(server.url, {
			getToken: async () => store.get(server.url)!.accessToken,
			refresh: async () => null,
		});
		const log: string[] = [];
		const middleware = createDevMiddleware({
			api,
			siteId: SITE_ID,
			mediaOrigin: null,
			fetch,
			log: (m) => log.push(m),
			live: { eventTypes: {} },
		});
		const vite = createServer((req, res) => middleware(req, res, () => res.end('vite')));
		await new Promise<void>((r) => vite.listen(0, '127.0.0.1', r));
		const url = `http://127.0.0.1:${(vite.address() as AddressInfo).port}`;
		try {
			expect(await (await fetch(`${url}/api/site/v1/s/dev/booking/erstgespraech`)).text()).toBe('vite');
			expect(await (await fetch(`${url}/api/site/v1/s/dev/booking/erstgespraech/slots`)).text()).toBe('vite');
			const lead = await fetch(`${url}/api/site/v1/s/dev/leads`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ funnelKey: 'kontakt', data: { email: 'a@b.de' } }),
			});
			expect(lead.status).toBe(201);
			expect(log.filter((l) => l.includes('Beispieldaten'))).toHaveLength(1);
			expect(log.join('\n')).not.toContain('abgelaufen');
		} finally {
			await new Promise((r) => vite.close(r));
		}
	});
});

describe('dev: Vertrag Stand 4 (Formular aus der Konfiguration, label, Link)', () => {
	it('schickt label mit eventType, das Formular aus dem Manifest und nennt den festen Link', async () => {
		await loggedIn();
		const store = new CredentialStore(io.env);
		const api = new HttpDeployApi(server.url, {
			getToken: async () => store.get(server.url)!.accessToken,
			refresh: async () => null,
		});
		const manifest = join(project, '.dealsystem/manifest.json');
		mkdirSync(join(project, '.dealsystem'), { recursive: true });
		writeFileSync(
			manifest,
			JSON.stringify({
				funnels: [
					{
						key: 'kontakt',
						label: 'Kontakt',
						fields: [{ name: 'email', type: 'email', standardField: 'email', required: true }],
						crm: { createDeal: true },
					},
				],
			}),
		);
		const log: string[] = [];
		const link = testRunsLink(server.url, 'ws_a', SITE_ID);
		expect(link).toBe(`${server.url}/t/ws_a/website/${SITE_ID}/formulare#website-test-runs`);
		const middleware = createDevMiddleware({
			api,
			siteId: SITE_ID,
			mediaOrigin: null,
			fetch,
			log: (m) => log.push(m),
			live: {
				eventTypes: { erstgespraech: 'beratung-45' },
				labels: { erstgespraech: 'Erstgespräch\nvor Ort' },
				testRunsUrl: link,
				funnel: (key) => manifestFunnel(manifest, key),
			},
		});
		const vite = createServer((req, res) => middleware(req, res, () => res.end('vite')));
		await new Promise<void>((r) => vite.listen(0, '127.0.0.1', r));
		const url = `http://127.0.0.1:${(vite.address() as AddressInfo).port}`;
		try {
			await fetch(`${url}/api/site/v1/s/dev/booking/erstgespraech`);
			const info = server.requests.find((q) => q.path.includes('/dev/booking/erstgespraech?'));
			expect(info!.path).toContain('eventType=beratung-45');
			expect(info!.path).toContain('label=Erstgespr%C3%A4ch+vor+Ort');

			await fetch(`${url}/api/site/v1/s/dev/leads`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ funnelKey: 'kontakt', data: { email: 'a@b.de' } }),
			});
			expect(server.state.testRuns[0]).toMatchObject({
				kind: 'lead',
				key: 'kontakt',
				funnel: {
					label: 'Kontakt',
					fields: [{ name: 'email', type: 'email', standardField: 'email', required: true }],
				},
			});
			// Nur label und fields: Der Core nimmt am Formular nichts anderes an.
			expect(Object.keys(server.state.testRuns[0]!.funnel as object).sort()).toEqual(['fields', 'label']);
			expect(log.join('\n')).toContain(`So wäre es angekommen: ${link}`);
		} finally {
			await new Promise((r) => vite.close(r));
		}
		expect(manifestFunnel(manifest, 'gibt-es-nicht')).toBeNull();
		expect(manifestFunnel(join(project, 'fehlt.json'), 'kontakt')).toBeNull();
	});

	it('Zusammenfassung: Formular noch nicht hochgeladen', () => {
		const out = testRunSummary({
			data: {
				kind: 'lead',
				outcome: 'accepted',
				summary: 'Anfrage wäre angekommen.',
				lead: {
					funnel: { key: 'kontakt', label: 'Kontakt', source: 'config' },
					contact: { match: 'new', fills: ['email'] },
					deal: null,
					tags: [],
					confirmation: { wouldSend: false, blocker: 'disabled', to: null, note: null },
				},
				booking: null,
			},
		});
		expect(out).toContain('gilt erst nach dem Hochladen');
		expect(out).toContain('Keine Bestätigungsmail (disabled)');
		expect(out).toContain('im CRM unter Eigene Website → Formulare, Abschnitt Testläufe');
	});
});

describe('Kanal Core → CLI (Versions-Header, Hinweise, client_outdated)', () => {
	beforeEach(loggedIn);
	const cliPkgVersion = (): string =>
		(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string })
			.version;
	const encode = (v: unknown): string => Buffer.from(JSON.stringify(v), 'utf8').toString('base64url');

	it('schickt X-Dealsystem-Cli an jede API-Anfrage, X-Dealsystem-Sdk nur mit installiertem SDK, nichts an den Speicher', async () => {
		await runCli(io, 'status');
		const api = server.requests.filter((q) => q.path.startsWith('/api/v1/'));
		expect(api.length).toBeGreaterThan(0);
		for (const q of api) {
			expect(q.headers['x-dealsystem-cli']).toBe(cliPkgVersion());
			expect(q.headers['x-dealsystem-sdk']).toBeUndefined();
		}

		materializeSdk(project, '1.2.3', 'Block');
		server.requests.length = 0;
		await runCli(io, 'deploy', '--json');
		const upload = server.requests.find((q) => q.method === 'PUT');
		expect(upload?.headers['x-dealsystem-cli']).toBeUndefined();
		expect(upload?.headers['x-dealsystem-sdk']).toBeUndefined();
		const prepared = server.requests.find((q) => q.path.endsWith('/versions') && q.method === 'POST');
		expect(prepared?.headers['x-dealsystem-sdk']).toBe('1.2.3');
	});

	// Ein Umbruch oder Umlaut in der Version ließe `headers.set` werfen; dann scheiterte jede Anfrage.
	it('lässt X-Dealsystem-Sdk weg, wenn die installierte Version kein gültiges SemVer ist', async () => {
		for (const broken of ['1.0.0\nX-Evil: 1', '1.0.0-ü', 'v1.0.0', 'latest']) {
			materializeSdk(project, broken, 'Block');
			server.requests.length = 0;
			const r = await runCli(io, 'status', '--json');
			expect(r.code, broken).toBe(0);
			const api = server.requests.filter((q) => q.path.startsWith('/api/v1/'));
			expect(api.length).toBeGreaterThan(0);
			for (const q of api) expect(q.headers['x-dealsystem-sdk'], broken).toBeUndefined();
		}
		materializeSdk(project, '1.0.0-rc.1+build.5', 'Block');
		server.requests.length = 0;
		await runCli(io, 'status');
		expect(server.requests.find((q) => q.path.startsWith('/api/v1/'))?.headers['x-dealsystem-sdk']).toBe(
			'1.0.0-rc.1+build.5',
		);
	});

	it('gibt Hinweise des Core aus: Text am Ende, --json als notices (sonst leere Liste)', async () => {
		const none = await runCli(io, 'status', '--json');
		expect(none.json.notices).toEqual([]);
		expect(none.json.cliVersion).toBe(cliPkgVersion());

		server.state.noticesHeader = encode([
			{
				level: 'warning',
				code: 'cli_old_soon',
				message: 'Diese CLI wird bald nicht mehr unterstützt.',
				fix: 'npx dealsystem@latest upgrade',
			},
			{ level: 'info', code: 'news', message: 'Neu: Sammlungsbilder mit Alternativtext.' },
			{ level: 'info', code: 'kaputt' },
		]);
		const json = await runCli(io, 'status', '--json');
		expect(json.json.notices).toEqual([
			{
				level: 'warning',
				code: 'cli_old_soon',
				message: 'Diese CLI wird bald nicht mehr unterstützt.',
				fix: 'npx dealsystem@latest upgrade',
			},
			{ level: 'info', code: 'news', message: 'Neu: Sammlungsbilder mit Alternativtext.' },
		]);
		const text = await runCli(io, 'status');
		expect(text.stdout).toContain(
			'Warnung von DealSystem: Diese CLI wird bald nicht mehr unterstützt. – npx dealsystem@latest upgrade [cli_old_soon]',
		);
		// Jede Antwort trägt den Header; derselbe Hinweis erscheint trotzdem nur einmal.
		expect(text.stdout.match(/cli_old_soon/g)).toHaveLength(1);
	});

	it('kaputter Header: keine Hinweise, kein Fehler', async () => {
		for (const header of [
			'%%%',
			encode({ not: 'a list' }),
			Buffer.from('{kein json').toString('base64url'),
		]) {
			server.state.noticesHeader = header;
			const r = await runCli(io, 'status', '--json');
			expect(r.code).toBe(0);
			expect(r.json.notices).toEqual([]);
		}
	});

	it('client_outdated am Code erkannt (nicht am Status): Upgrade-Anweisung, Hinweise auch im Fehler', async () => {
		server.state.noticesHeader = encode([{ level: 'warning', code: 'cli_outdated', message: 'CLI zu alt.' }]);
		server.state.forcedApiError = {
			status: 400,
			body: { error: 'client_outdated', message: 'CLI below minimum', status: 400 },
		};
		const r = await runCli(io, 'status', '--json');
		expect(r.code).toBe(4);
		expect(r.json.error.code).toBe('client_outdated');
		expect(r.json.error.message).toContain('Diese CLI ist zu alt');
		expect(r.json.error.fix).toBe('Aktualisiere: `npx dealsystem@latest upgrade`');
		expect(r.json.notices).toEqual([{ level: 'warning', code: 'cli_outdated', message: 'CLI zu alt.' }]);
		const text = await runCli(io, 'status');
		expect(text.stderr).toContain('npx dealsystem@latest upgrade');
		expect(text.stderr).toContain('Warnung von DealSystem: CLI zu alt.');
	});

	it('ein fix des Servers schlägt die eigene Tabelle', async () => {
		server.state.forcedApiError = {
			status: 403,
			body: {
				error: 'Forbidden',
				code: 'forbidden',
				message: 'Nein.',
				status: 403,
				fix: 'Frag Anna aus dem Büro.',
			},
		};
		const r = await runCli(io, 'status', '--json');
		expect(r.json.error).toMatchObject({ code: 'forbidden', fix: 'Frag Anna aus dem Büro.' });
		server.state.forcedApiError = {
			status: 403,
			body: { error: 'Forbidden', code: 'forbidden', message: 'Nein.' },
		};
		expect((await runCli(io, 'status', '--json')).json.error.fix).toContain('Bitte einen Admin');
	});

	it('--version --json hat cliVersion und notices', async () => {
		const r = await runCli(io, '--version', '--json');
		expect(r.json).toMatchObject({ ok: true, command: 'version', cliVersion: cliPkgVersion(), notices: [] });
	});
});

describe('Stand der Seite in deploy und status', () => {
	beforeEach(loggedIn);

	it('deploy --json: site mit status, live, liveVersionNumber, legalMissing, publicUrl (vom Core)', async () => {
		server.state.publicUrl = 'https://kunde.de';
		const r = await runCli(io, 'deploy', '--json');
		expect(r.code).toBe(0);
		expect(r.json.data.site).toEqual({
			status: 'active',
			live: false,
			liveVersionNumber: null,
			liveVersionTrigger: null,
			legalMissing: [],
			publicUrl: 'https://kunde.de',
		});
		const text = await runCli(io, 'deploy');
		expect(text.stdout).toContain(
			'Noch nichts live. Nach dem Veröffentlichen erreichbar unter https://kunde.de.',
		);
		// Vollständige Rechtstexte: kein Wort darüber.
		expect(text.stdout).not.toContain('Rechtstexte');
	});

	it('nennt fehlende Rechtstexte nur, wenn welche fehlen; älterer Core ohne publicUrl: Standard-Host', async () => {
		server.state.legalMissing = ['privacyHtml'];
		const r = await runCli(io, 'deploy', '--json');
		expect(r.json.data.site).toMatchObject({
			legalMissing: ['privacyHtml'],
			publicUrl: 'https://muster.sites.example',
		});
		const text = await runCli(io, 'deploy');
		expect(text.stdout).toContain('Rechtstexte im CRM: es fehlen Datenschutzerklärung.');
	});

	it('deploy --publish --confirm: site zeigt die Live-Version', async () => {
		const r = await runCli(io, 'deploy', '--publish', '--confirm', '--json');
		expect(r.json.data.site).toMatchObject({ live: true, liveVersionNumber: 1, legalMissing: [] });
	});

	it('status --json: site mit denselben Feldern, publicUrl als Adresse', async () => {
		await runCli(io, 'deploy', '--publish', '--confirm');
		server.state.publicUrl = 'https://kunde.de';
		const r = await runCli(io, 'status', '--json');
		expect(r.json.data.site).toMatchObject({
			id: SITE_ID,
			status: 'active',
			live: true,
			liveVersionNumber: 1,
			liveVersionId: 'v1',
			legalMissing: [],
			publicUrl: 'https://kunde.de',
		});
		// Additiv: `liveVersion` bleibt die Live-Version als Objekt, wie vor 1.0.
		expect(r.json.data.site.liveVersion).toMatchObject({ id: 'v1', number: 1 });
		expect((await runCli(io, 'status')).stdout).toContain('Adresse: https://kunde.de');
	});

	// Persona-Test: Der Inhaber hatte im CRM live geschaltet und Inhalte geändert (Versionen automatisch gebaut). Nach dem
	// nächsten deploy las der Agent „Live: Version 5“ und hielt das für etwas Unerwartetes.
	it('Live-Version aus dem CRM: deploy und status nennen den Anlass und dass das normal ist', async () => {
		await runCli(io, 'deploy', '--publish', '--confirm');
		const upload = (await runCli(io, 'deploy')).stdout;
		expect(upload).toContain(
			'Live ist Version 1 unter https://muster.sites.example (hochgeladener Stand, live geschaltet per `publish` oder im CRM).',
		);
		server.state.versions.push({
			...server.state.versions[0]!,
			id: 'v-content',
			number: 3,
			trigger: 'content',
			message: 'Hauptdomain\u001b[31m um\u009b2Jgestellt\u0085',
			status: 'ready',
		});
		server.state.sites[0]!.liveVersionId = 'v-content';

		const r = await runCli(io, 'deploy');
		expect(r.code).toBe(0);
		const lines = r.stdout.split('\n');
		expect(lines[0]).toMatch(/^Hochgeladen: Vorschau von Version 4 – \S+\. Noch nicht live\.$/);
		expect(r.stdout).toContain(
			'Live ist Version 3 unter https://muster.sites.example (automatisch mit den aktuellen Inhalten aus dem CRM neu gebaut; Anlass: Hauptdomain umgestellt).',
		);
		expect(r.stdout).toContain(
			'Live-Schalten, Domain und Inhalte im CRM ändert der Inhaber selbst; dabei entstehen neue Versionen. Das ist normal.',
		);
		expect(r.stdout).toContain('Deine Vorschau ist mit den aktuellen Inhalten aus dem CRM gebaut.');
		expect(r.stdout).not.toContain('\u001b');
		expect(r.stdout).not.toContain('Live: Version');

		const json = await runCli(io, 'deploy', '--json');
		expect(json.json.data.site).toMatchObject({
			live: true,
			liveVersionNumber: 3,
			liveVersionTrigger: 'content',
		});

		const status = await runCli(io, 'status');
		expect(status.stdout).toContain(
			'Live: Version 3 (automatisch mit den aktuellen Inhalten aus dem CRM neu gebaut; Anlass: Hauptdomain umgestellt)',
		);
		expect(status.stdout).toContain('dabei entstehen neue Versionen. Das ist normal.');
		expect(status.stdout).not.toContain('\u001b');
		expect(status.stdout).not.toContain('\u009b');
		expect(status.stdout).toMatch(/^ {2}3 {2}ready {2}live {2}automatisch neu gebaut \(CRM\)/m);
		expect(status.stdout).toMatch(/^ {2}5 {2}ready {2}hochgeladen/m);
		const statusJson = await runCli(io, 'status', '--json');
		expect(statusJson.json.data.site).toMatchObject({ liveVersionTrigger: 'content', liveVersionNumber: 3 });
		expect(statusJson.json.data.site.liveVersion).toMatchObject({ trigger: 'content' });

		server.state.versions.push({
			...server.state.versions[0]!,
			id: 'v-patch',
			number: 6,
			trigger: 'patch',
			message: null,
		});
		server.state.sites[0]!.liveVersionId = 'v-patch';
		expect((await runCli(io, 'deploy')).stdout).toContain(
			'Live ist Version 6 unter https://muster.sites.example (Texte im CRM geändert, ohne Neubau übernommen).',
		);

		// Unbekannter Auslöser, der wie eine Objekt-Eigenschaft heißt: keine Angabe, kein „[object …]“.
		server.state.versions.push({
			...server.state.versions[0]!,
			id: 'v-odd',
			number: 8,
			trigger: 'constructor',
			message: 'Fremd\u009b31mer Text\u001b]0;Titel\u0007',
		});
		server.state.sites[0]!.liveVersionId = 'v-odd';
		const odd = await runCli(io, 'status');
		expect(odd.stdout).toContain('Live: Version 8\n');
		expect(odd.stdout).toMatch(/^ {2}8 {2}ready {2}live {2}\S+ {2}Fremder Text$/m);
		expect(odd.stdout).not.toContain('function');
		expect(odd.stdout).not.toContain('\u001b');
		expect(odd.stdout).not.toContain('\u009b');
		expect(odd.stdout).not.toContain('\u0007');
		expect((await runCli(io, 'deploy')).stdout).toContain(
			'Live ist Version 8 unter https://muster.sites.example.',
		);
	});

	it('deploy nennt Dateien im Projektordner, die nicht hochgeladen werden', async () => {
		writeFileSync(join(project, 'notizen.txt'), 'privat');
		const r = await runCli(io, 'deploy', '--json');
		expect(r.json.data.notUploadedRootFiles).toEqual(['notizen.txt']);
		expect(r.json.data.uploadList).toBe('builtin');
		const text = await runCli(io, 'deploy');
		expect(text.stdout).toContain(
			'Hinweis: Nicht hochgeladen, weil sie direkt im Projektordner liegen: notizen.txt.',
		);
	});
});

describe('sync: Umbenennen mit renamedFrom', () => {
	beforeEach(loggedIn);

	it('empfiehlt renamedFrom statt neu anlegen und sagt, dass die Daten im CRM bleiben', async () => {
		server.state.content = {
			...(server.state.content as object),
			funnels: [{ key: 'anfrage', active: true }],
			collections: { objekte: { source: 'cms', schemaHash: 'h', entries: [] } },
		};
		const r = await runCli(io, 'sync', '--json');
		const byKey = Object.fromEntries(
			r.json.data.drift.map((d: { kind: string; key: string; message: string; fix: string }) => [
				`${d.kind}:${d.key}`,
				d,
			]),
		);
		expect(byKey['funnel:anfrage'].fix).toContain("renamedFrom: 'anfrage'");
		expect(byKey['funnel:anfrage'].message).toContain('bleiben im CRM erhalten');
		expect(byKey['collection:objekte'].fix).toContain("renamedFrom: 'objekte'");
		expect(byKey['collection:objekte'].message).toContain('bleiben im CRM erhalten');
		expect(byKey['slot:crm.nur.hier'].fix).toContain('renamedFrom="crm.nur.hier"');
		expect(JSON.stringify(r.json.data.drift)).not.toContain('aliases');
	});

	it('ein per renamedFrom umbenannter Schlüssel ist keine Abweichung', async () => {
		const config = readFileSync(join(project, 'dealsystem.config.ts'), 'utf8')
			.replace('angebote: {', "angebote: {\n\t\t\trenamedFrom: 'objekte',")
			.replace('kontakt: {', "kontakt: {\n\t\t\trenamedFrom: 'anfrage',");
		writeFileSync(join(project, 'dealsystem.config.ts'), config);
		server.state.content = {
			...(server.state.content as object),
			funnels: [{ key: 'anfrage', active: true }],
			collections: { objekte: { source: 'cms', schemaHash: 'h', entries: [] } },
		};
		const r = await runCli(io, 'sync', '--json');
		expect(r.json.data.drift.map((d: { kind: string; key: string }) => `${d.kind}:${d.key}`)).toEqual([
			'slot:crm.nur.hier',
		]);
	});
});

describe('upgrade', () => {
	/** Pakete im Projekt, wie npm sie installiert; die CLI mit `bin`. */
	const installPackages = (site: string, cli: string, notes = true): void => {
		materializeSdk(project, site, 'Block');
		if (notes)
			writeFileSync(join(project, 'node_modules/@dealsystem/site/docs/upgrade.md'), '# Aktualisieren\n');
		const cliDir = join(project, 'node_modules/dealsystem');
		mkdirSync(join(cliDir, 'dist'), { recursive: true });
		writeFileSync(
			join(cliDir, 'package.json'),
			JSON.stringify({ name: 'dealsystem', version: cli, bin: { dealsystem: './dist/bin.js' } }),
		);
		writeFileSync(join(cliDir, 'dist/bin.js'), '// neue CLI');
	};
	const answer = (command: string, data: unknown, ok = true): string =>
		`Fortschritt …\n${JSON.stringify({ ok, command, cliVersion: '2.0.0', data, notices: [] })}`;
	const passedCheck = { passed: true, ruleSetVersion: '4', stages: ['source'], errors: [], warnings: [] };

	/** Ersetzt `io.run`: npm installiert (Pakete schreiben), die neue CLI antwortet der Reihe nach. */
	const fakeProcesses = (
		children: { exitCode: number; output: string }[],
		install: { exitCode: number; output: string } = { exitCode: 0, output: 'added 2 packages' },
	): { command: string; args: string[] }[] => {
		const calls: { command: string; args: string[] }[] = [];
		io.run = async (command, args) => {
			calls.push({ command, args });
			if (calls.length === 1) {
				if (install.exitCode === 0) installPackages('2.0.0', '2.0.0');
				return install;
			}
			return children.shift() ?? { exitCode: 1, output: '' };
		};
		return calls;
	};

	it('installiert die neuesten Pakete und ruft die neu installierte CLI mit sync --fix-config und check auf', async () => {
		installPackages('1.0.0', '1.0.0', false);
		const calls = fakeProcesses([
			{ exitCode: 0, output: answer('sync', { fixedConfig: ['svelte.config.js'] }) },
			{ exitCode: 0, output: answer('check', passedCheck) },
		]);
		const r = await runCli(io, 'upgrade', '--json');
		expect(r.code).toBe(0);
		expect(calls[0]!.args.slice(-5)).toEqual([
			'install',
			'--no-audit',
			'--no-fund',
			'@dealsystem/site@latest',
			'dealsystem@latest',
		]);
		const bin = join(project, 'node_modules/dealsystem/dist/bin.js');
		expect(calls[1]).toEqual({
			command: process.execPath,
			args: [bin, 'sync', '--fix-config', '--json', '--quiet', '--dir', project],
		});
		expect(calls[2]!.args.slice(0, 2)).toEqual([bin, 'check']);
		expect(r.json.data).toMatchObject({
			tag: 'latest',
			before: { site: '1.0.0', cli: '1.0.0' },
			after: { site: '2.0.0', cli: '2.0.0' },
			install: { ok: true },
			upgradeNotes: { path: 'node_modules/@dealsystem/site/docs/upgrade.md', exists: true },
			sync: { exitCode: 0, offline: false },
			check: { exitCode: 0, passed: true },
		});
		// Die API ruft upgrade selbst nie auf.
		expect(server.requests).toHaveLength(0);
		const text = await (async () => {
			installPackages('1.0.0', '1.0.0');
			fakeProcesses([
				{ exitCode: 0, output: answer('sync', { fixedConfig: [] }) },
				{ exitCode: 0, output: answer('check', passedCheck) },
			]);
			return runCli(io, 'upgrade');
		})();
		expect(text.stdout).toContain('@dealsystem/site 1.0.0 → 2.0.0');
		expect(text.stdout).toContain(
			'Neue Hauptversion des SDK: Lies zuerst node_modules/@dealsystem/site/docs/upgrade.md',
		);
	});

	it('--tag next für Vorabversionen; ungültiger Tag ist ein Aufruffehler', async () => {
		installPackages('1.0.0', '1.0.0');
		const calls = fakeProcesses([
			{ exitCode: 0, output: answer('sync', {}) },
			{ exitCode: 0, output: answer('check', passedCheck) },
		]);
		await runCli(io, 'upgrade', '--tag', 'next', '--json');
		expect(calls[0]!.args.slice(-2)).toEqual(['@dealsystem/site@next', 'dealsystem@next']);
		const bad = await runCli(io, 'upgrade', '--tag', 'x; rm -rf /', '--json');
		expect(bad.code).toBe(2);
		expect(bad.json.error.code).toBe('invalid_arguments');
	});

	it('ohne Anmeldung: sync läuft offline; Fehler im check ergeben Exit-Code 1 mit den Funden', async () => {
		installPackages('1.0.0', '1.0.0');
		const failing = {
			...passedCheck,
			passed: false,
			errors: [
				{
					rule: 'STR-008',
					severity: 'error',
					file: 'svelte.config.js',
					line: 3,
					column: 1,
					message: 'Alt.',
					fix: 'Neu.',
				},
			],
		};
		const calls = fakeProcesses([
			{
				exitCode: 3,
				output: JSON.stringify({
					ok: false,
					command: 'sync',
					error: { code: 'not_logged_in', message: 'x', fix: 'y' },
				}),
			},
			{ exitCode: 0, output: answer('sync', {}) },
			{ exitCode: 1, output: answer('check', failing, false) },
		]);
		const r = await runCli(io, 'upgrade');
		expect(r.code).toBe(1);
		expect(calls[2]!.args).toContain('--offline');
		expect(r.stdout).toContain('sync --fix-config --offline (nicht angemeldet oder kein Netz): ok');
		expect(r.stdout).toContain('svelte.config.js:3 – Alt. – Neu. [STR-008, Fehler]');
		expect(r.stdout).toContain('Behebe die Fehler');
	});

	it('nennt Warnungen nur als Zahl; einzeln stehen sie im nächsten Schritt (check --output build)', async () => {
		installPackages('1.0.0', '1.0.0');
		const warning = {
			rule: 'QUA-012',
			severity: 'warning',
			file: 'dealsystem.config.ts',
			line: 22,
			column: null,
			message: 'Das Feld "Preis" klingt nach einer Zahl.',
			fix: "Nutze `type: 'number'`.",
		};
		fakeProcesses([
			{ exitCode: 0, output: answer('sync', {}) },
			{ exitCode: 0, output: answer('check', { ...passedCheck, warnings: [warning] }) },
		]);
		const r = await runCli(io, 'upgrade');
		expect(r.code).toBe(0);
		expect(r.stdout).not.toContain('klingt nach einer Zahl');
		expect(r.stdout).toContain('Quelltext geprüft: 0 Fehler, 1 Warnung.');
		expect(r.stdout).toContain('Die Warnungen im Einzelnen nennt `npx dealsystem check --output build`');
		fakeProcesses([
			{ exitCode: 0, output: answer('sync', {}) },
			{ exitCode: 0, output: answer('check', { ...passedCheck, warnings: [warning] }) },
		]);
		// `--json` bleibt vollständig.
		const json = await runCli(io, 'upgrade', '--json');
		expect(json.json.data.check.result.warnings).toHaveLength(1);
	});

	it('npm install scheitert: nichts weiter, Log als fremder Text', async () => {
		installPackages('1.0.0', '1.0.0');
		const calls = fakeProcesses([], { exitCode: 1, output: 'npm ERR! network' });
		const r = await runCli(io, 'upgrade', '--json');
		expect(r.code).toBe(1);
		expect(calls).toHaveLength(1);
		expect(r.json.data).toMatchObject({
			install: { ok: false, exitCode: 1 },
			sync: null,
			check: null,
			untrustedLog: 'npm ERR! network',
		});
	});
});

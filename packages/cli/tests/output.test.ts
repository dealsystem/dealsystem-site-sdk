// Snapshot der Ausgabe von `check` (Text und JSON) und Stabilität der Bibliotheks-Schnittstelle.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CheckResult } from '../src/check/types.js';
import { afterAll, describe, expect, it } from 'vitest';
import {
	checkResultToJson,
	createMemoryFileSet,
	formatCheckText,
	RULE_SET_VERSION,
	RuleSetMismatchError,
	runCheck,
	toBuildReportCheck,
	type CheckPlugin,
} from '../src/check/index.js';
import {
	BUILTIN_LAYOUT,
	isUploadPath,
	projectLayout,
	selectUploadFiles,
	UPLOAD_DIRS,
	UPLOAD_ROOT_FILES,
} from '../src/project/uploadFiles.js';
import { createTarGz, readTarGz } from '../src/project/tar.js';
import { BASE_OUTPUT, BASE_SOURCE, cleanupFixtures, homePage, materialize } from './helpers/fixtures.js';
import { runCli, testIO } from './helpers/io.js';

afterAll(() => cleanupFixtures());

const BROKEN: Record<string, string | null> = {
	'src/routes/+page.svelte': homePage(
		'<h1>Hallo</h1>\n<img src="https://bilder.example.com/haus.jpg" />\n<div>{@html text}</div>',
		"\tconst text = '<b>x</b>';\n",
	),
	'src/hooks.server.ts': 'export const handle = ({ event, resolve }) => resolve(event);\n',
	'src/lib/merken.ts': "export const merken = (v: string) => localStorage.setItem('x', v);\n",
};

describe('Ausgabe von check', () => {
	it('Text: „Datei:Zeile – Problem – Korrektur“ je Fund, stabil sortiert', async () => {
		const dir = materialize(BASE_SOURCE, BROKEN);
		const io = testIO({ cwd: dir });
		const r = await runCli(io, 'check');
		expect(r.code).toBe(1);
		expect(r.stdout).toMatchSnapshot();
	});

	it('JSON: feste Feldreihenfolge und Form', async () => {
		const dir = materialize(BASE_SOURCE, BROKEN);
		const io = testIO({ cwd: dir });
		const r = await runCli(io, 'check', '--json');
		expect(r.code).toBe(1);
		// `--json` wächst nur additiv: `cliVersion` und `notices` (Hinweise des Core) seit 1.0.
		expect(Object.keys(r.json)).toEqual(['ok', 'command', 'cliVersion', 'data', 'notices']);
		expect(r.json.cliVersion).toBe(
			JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version,
		);
		expect(r.json.notices).toEqual([]);
		expect(Object.keys(r.json.data)).toEqual(['passed', 'ruleSetVersion', 'stages', 'errors', 'warnings']);
		expect(Object.keys(r.json.data.errors[0])).toEqual([
			'rule',
			'severity',
			'file',
			'line',
			'column',
			'message',
			'fix',
		]);
		// Die Version der CLI steht oben geprüft; im Schnappschuss würde sie mit jedem Release brechen.
		expect(
			r.stdout.replace(`"cliVersion":"${r.json.cliVersion}"`, '"cliVersion":"<version>"'),
		).toMatchSnapshot();
	});

	it('bestandene Prüfung mit Ausgabe-Ordner', async () => {
		const io = testIO({ cwd: BASE_SOURCE });
		const r = await runCli(io, 'check', '--output', BASE_OUTPUT, '--json');
		expect(r.code).toBe(0);
		expect(r.json.data).toEqual({
			passed: true,
			ruleSetVersion: RULE_SET_VERSION,
			stages: ['source', 'output'],
			errors: [],
			warnings: [],
			// Nur mit Ausgabe: Titel und Beschreibung je Seite (ohne 404).
			pages: expect.arrayContaining([
				{ path: '/', title: expect.any(String), description: expect.any(String) },
			]),
		});
		expect(r.json.data.pages.map((p: { path: string }) => p.path)).not.toContain('/404');
	});

	it('--rules und --allowed listen Katalog und Positiv-Liste', async () => {
		const io = testIO({ cwd: BASE_SOURCE });
		const rules = await runCli(io, 'check', '--rules', '--json');
		expect(rules.json.data.rules.map((r: { id: string }) => r.id)).toContain('SEC-003');
		const allowed = await runCli(io, 'check', '--allowed');
		expect(allowed.stdout).toContain('@dealsystem/site');
	});
});

describe('Bibliothek für den Build-Host', () => {
	it('läuft auf Dateimengen im Speicher, Quelle und Ausgabe getrennt', async () => {
		const output = createMemoryFileSet({
			'index.html': '<html><head><title>x</title></head><body><img src="a.jpg"></body></html>',
		});
		const result = await runCheck({ output, stages: ['output'] });
		expect(result.stages).toEqual(['output']);
		expect(result.errors.map((f) => f.rule)).toEqual(
			expect.arrayContaining(['A11Y-001', 'A11Y-002', 'PRV-004', 'QUA-004']),
		);
	});

	it('lehnt einen abweichenden Regelkatalog ab', async () => {
		await expect(runCheck({ source: createMemoryFileSet({}), ruleSetVersion: '99' })).rejects.toBeInstanceOf(
			RuleSetMismatchError,
		);
	});

	it('Schweregrad überschreibbar (neue Regel erst als Warnung)', async () => {
		const dir = materialize(BASE_SOURCE, {
			'src/routes/+page.svelte': homePage('<h1>A</h1>\n<form action="/danke"></form>'),
		});
		const result = await runCheck({ projectDir: dir, severityOverrides: { 'SEC-007': 'warning' } });
		expect(result.passed).toBe(true);
		expect(result.warnings.map((f) => f.rule)).toContain('SEC-007');
	});

	it('Andockpunkt für Phase 2: Browser-Prüfungen als Plugin', async () => {
		const axe: CheckPlugin = {
			meta: [
				{
					id: 'AXE-001',
					severity: 'error',
					stages: ['browser'],
					title: 'axe-core',
					fix: 'Behebe den axe-Fund.',
				},
			],
			run: ({ output }) =>
				output ? [{ rule: 'AXE-001', file: 'index.html', message: 'Kontrast zu gering (axe).' }] : [],
		};
		const result = await runCheck({ outputDir: BASE_OUTPUT, plugins: [axe] });
		expect(result.errors).toEqual([
			{
				rule: 'AXE-001',
				severity: 'error',
				file: 'index.html',
				line: null,
				column: null,
				message: 'Kontrast zu gering (axe).',
				fix: 'Behebe den axe-Fund.',
			},
		]);
	});

	it('Build-Report: Quelle und Ausgabe zusammengeführt, mit Korrektur je Fund', async () => {
		const dir = materialize(BASE_SOURCE, BROKEN);
		const source = await runCheck({ projectDir: dir });
		const output = await runCheck({ outputDir: BASE_OUTPUT });
		const report = toBuildReportCheck([source, output]);
		expect(report.ruleSetVersion).toBe(RULE_SET_VERSION);
		expect(Object.keys(report.errors[0]!)).toEqual(['rule', 'file', 'line', 'message', 'fix']);
		expect(report.errors.every((f) => f.fix.length > 0)).toBe(true);
		expect(checkResultToJson(source).passed).toBe(false);
		expect(formatCheckText(output)).toBe(
			'Fertige Seite geprüft: 0 Fehler, 0 Warnungen. Der Quelltext ist nicht geprüft.',
		);
	});

	it('„Prüfung bestanden“ steht nur da, wenn Quelltext und fertige Seite geprüft sind', () => {
		const result = (stages: CheckResult['stages']): CheckResult => ({
			passed: true,
			ruleSetVersion: RULE_SET_VERSION,
			stages,
			errors: [],
			warnings: [],
		});
		expect(formatCheckText(result(['source', 'output']))).toBe(
			'Prüfung bestanden: Quelltext und fertige Seite geprüft, 0 Fehler, 0 Warnungen.',
		);
		const sourceOnly = formatCheckText(result(['source']));
		expect(sourceOnly).not.toContain('bestanden');
		expect(sourceOnly).toContain('Die fertige Seite ist noch NICHT geprüft');
		expect(sourceOnly).toContain('npx dealsystem check --output build');
	});

	it('listWarnings: false zählt Warnungen nur, nennt herabgestufte (beim Hochladen Fehler) aber einzeln', () => {
		const warning = (rule: string, downgraded: boolean): CheckResult['warnings'][number] => ({
			rule,
			severity: 'warning',
			file: 'dealsystem.config.ts',
			line: 3,
			column: null,
			message: `Meldung ${rule}.`,
			fix: 'So beheben.',
			...(downgraded ? { downgraded: true as const } : {}),
		});
		const text = formatCheckText(
			{
				passed: true,
				ruleSetVersion: RULE_SET_VERSION,
				stages: ['source'],
				errors: [],
				warnings: [warning('QUA-012', false), warning('STR-001', true)],
			},
			{ listWarnings: false },
		);
		expect(text).not.toContain('Meldung QUA-012');
		expect(text).toContain('Meldung STR-001. – So beheben. [STR-001, Warnung, beim Hochladen ein Fehler]');
		expect(text).toContain('0 Fehler, 2 Warnungen');
	});
});

describe('Upload', () => {
	it('Positiv-Liste der Dateien', () => {
		for (const ok of [
			'package.json',
			'package-lock.json',
			'svelte.config.js',
			'dealsystem.config.ts',
			'src/app.html',
			'static/bild.jpg',
			'static/.well-known/security.txt',
			'AGENTS.md',
			'CLAUDE.md',
		]) {
			expect(isUploadPath(ok), ok).toBe(true);
		}
		for (const no of [
			'.env',
			'src/.env',
			'src/.env.production',
			'.npmrc',
			'node_modules/a/index.js',
			'src/node_modules/x.js',
			'.git/HEAD',
			'build/index.html',
			'.svelte-kit/x',
			'.dealsystem/content.json',
			'notizen.txt',
			'src/.DS_Store',
			'static/.htaccess',
			'svelte.config.js.bak',
			'../x',
		]) {
			expect(isUploadPath(no), no).toBe(false);
		}
	});

	it('Tarball ist deterministisch und lesbar', () => {
		const entries = [
			{ path: 'b.txt', data: Buffer.from('b') },
			{ path: `src/${'x'.repeat(120)}/datei.svelte`, data: Buffer.from('<h1>x</h1>') },
			{ path: 'a.txt', data: Buffer.from('a') },
		];
		const one = createTarGz(entries);
		const two = createTarGz([...entries].reverse());
		expect(one.equals(two)).toBe(true);
		expect(readTarGz(one).map((e) => [e.path, Buffer.from(e.data).toString()])).toEqual([
			['a.txt', 'a'],
			['b.txt', 'b'],
			[`src/${'x'.repeat(120)}/datei.svelte`, '<h1>x</h1>'],
		]);
		expect(() => createTarGz([{ path: '../boese', data: Buffer.from('') }])).toThrow();
	});
});

describe('Upload-Liste aus dem SDK des Projekts', () => {
	const sdkList = JSON.parse(readFileSync(new URL('../../site/project.json', import.meta.url), 'utf8')) as {
		rootFiles: string[];
		dirs: string[];
	};

	it('der Rückfall der CLI gleicht der Liste im SDK (mit CLAUDE.md)', () => {
		expect([...UPLOAD_ROOT_FILES].sort()).toEqual([...sdkList.rootFiles].sort());
		expect([...UPLOAD_DIRS]).toEqual(sdkList.dirs);
	});

	/** Projekt mit eigenem `node_modules/@dealsystem/site` (Liste nach Wahl) und ein paar Dateien. */
	const projectWith = (list: unknown): string => {
		const dir = materialize(BASE_SOURCE, {
			'notizen.txt': 'privat',
			'logo.png': 'x',
			'.prettierrc': '{}',
			'EXTRA.md': '# extra',
		});
		const sdk = join(dir, 'node_modules', '@dealsystem', 'site');
		mkdirSync(sdk, { recursive: true });
		const exportsField = list === undefined ? {} : { './project.json': './project.json' };
		writeFileSync(
			join(sdk, 'package.json'),
			JSON.stringify({
				name: '@dealsystem/site',
				version: '1.0.0',
				exports: { './package.json': './package.json', ...exportsField },
			}),
		);
		if (list !== undefined)
			writeFileSync(join(sdk, 'project.json'), typeof list === 'string' ? list : JSON.stringify(list));
		return dir;
	};

	it('liest rootFiles und dirs aus dem installierten SDK', () => {
		const dir = projectWith({ rootFiles: [...sdkList.rootFiles, 'EXTRA.md'], dirs: sdkList.dirs });
		const layout = projectLayout(dir);
		expect(layout.source).toBe('sdk');
		const selection = selectUploadFiles(dir);
		expect(selection.files.map((f) => f.path)).toContain('EXTRA.md');
		expect(selection.layout.source).toBe('sdk');
	});

	it('Rückfall auf die eigene Liste: SDK ohne project.json, kaputtes JSON, unsichere Einträge', () => {
		for (const list of [
			undefined,
			'{kaputt',
			{ rootFiles: ['package.json', '../x'], dirs: ['src'] },
			{ rootFiles: ['package.json', '.env'], dirs: ['src'] },
			{ rootFiles: ['package.json'], dirs: ['node_modules'] },
			{ rootFiles: [], dirs: ['src'] },
		]) {
			expect(projectLayout(projectWith(list)), JSON.stringify(list)).toBe(BUILTIN_LAYOUT);
		}
		const selection = selectUploadFiles(projectWith(undefined));
		expect(selection.files.map((f) => f.path)).not.toContain('EXTRA.md');
	});

	it('nennt Dateien im Projektordner, die nicht mitgehen, ohne Punkt-Dateien', () => {
		const selection = selectUploadFiles(projectWith(sdkList));
		expect(selection.notUploadedRootFiles).toEqual(['EXTRA.md', 'logo.png', 'notizen.txt']);
	});
});

// `dealsystem upgrade` (Vertrag ab SDK 1.0, Abschnitt 4 „Aktualisieren“): installiert die neuesten Pakete, auch über
// eine Hauptversion hinweg, und ruft danach die NEU installierte CLI des Projekts mit `sync --fix-config` und `check`
// auf. Die laufende CLI (oft aus dem npx-Cache) prüft nicht selbst: Regeln und Vorlagen gehören zur neuen Version.
// Ruft die API nicht auf; nur `sync` darf ins Netz und weicht ohne Anmeldung auf `--offline` aus.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CliError, EXIT } from '../api/errors.js';
import { formatCheckText } from '../check/format.js';
import type { CheckResult } from '../check/types.js';
import type { CommandContext, CommandResult } from '../cli/context.js';
import type { ProcessResult } from '../cli/io.js';
import { logExcerptLines } from './deploy.js';

const SDK_PACKAGE = '@dealsystem/site';
const CLI_PACKAGE = 'dealsystem';
/** Hinweise zum Aktualisieren im installierten SDK (schreibt das SDK, je Hauptversion). */
export const UPGRADE_NOTES = 'node_modules/@dealsystem/site/docs/upgrade.md';
/** npm-Dist-Tag oder Version: `latest`, `next`, `1.2.0`. */
const TAG = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

interface Versions {
	site: string | null;
	cli: string | null;
}

/** Ein Schritt der neuen CLI: Exit-Code und, falls lesbar, ihre `--json`-Antwort. */
interface ChildStep {
	exitCode: number | null;
	/** `data` aus der JSON-Antwort der neuen CLI; `null`, wenn keine kam. */
	result: unknown;
	/** Fehler aus der JSON-Antwort, falls der Schritt scheiterte. */
	error: { code: string; message: string; fix: string } | null;
}

function readJson(path: string): Record<string, unknown> | null {
	try {
		const data = JSON.parse(readFileSync(path, 'utf8')) as unknown;
		return data && typeof data === 'object' && !Array.isArray(data)
			? (data as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

/** Version eines Pakets genau im `node_modules` des Projekts. */
function projectVersion(ctx: CommandContext, name: string): string | null {
	const version = readJson(ctx.path(`node_modules/${name}/package.json`))?.version;
	return typeof version === 'string' ? version : null;
}

function versions(ctx: CommandContext): Versions {
	return { site: projectVersion(ctx, SDK_PACKAGE), cli: projectVersion(ctx, CLI_PACKAGE) };
}

/**
 * Wie npm gestartet wird. Unter `npx` zeigt `npm_execpath` auf die CLI von npm (oder npx daneben): dann mit
 * demselben Node, ohne Shell. Sonst `npm` aus dem PATH (Windows: über `cmd`, `.cmd` startet nicht ohne Shell).
 */
export function npmCommand(env: NodeJS.ProcessEnv): [string, string[]] {
	const execPath = env.npm_execpath;
	if (execPath) {
		const npmCli = execPath.replace(/npx-cli\.(c?js)$/, 'npm-cli.$1');
		if (/npm-cli\.c?js$/.test(npmCli) && existsSync(npmCli)) return [process.execPath, [npmCli]];
	}
	if (process.platform === 'win32') return ['cmd.exe', ['/d', '/s', '/c', 'npm']];
	return ['npm', []];
}

/** Datei der CLI aus `bin` ihrer package.json im Projekt; `null`, wenn sie fehlt. */
function projectCliBin(ctx: CommandContext): string | null {
	const pkgFile = ctx.path(`node_modules/${CLI_PACKAGE}/package.json`);
	const bin = readJson(pkgFile)?.bin;
	const rel =
		typeof bin === 'string'
			? bin
			: bin && typeof bin === 'object'
				? (bin as Record<string, unknown>)[CLI_PACKAGE]
				: null;
	if (typeof rel !== 'string') return null;
	const file = join(dirname(pkgFile), rel);
	return existsSync(file) ? file : null;
}

/** Letzte Zeile der Ausgabe, die eine JSON-Antwort der CLI ist (`{ ok, command, … }`). */
function parseChild(result: ProcessResult): ChildStep {
	const lines = result.output.split('\n').reverse();
	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed.startsWith('{')) continue;
		try {
			const o = JSON.parse(trimmed) as Record<string, unknown>;
			if (typeof o.command !== 'string') continue;
			const err = o.error && typeof o.error === 'object' ? (o.error as Record<string, unknown>) : null;
			return {
				exitCode: result.exitCode,
				result: o.data ?? null,
				error: err
					? { code: String(err.code ?? ''), message: String(err.message ?? ''), fix: String(err.fix ?? '') }
					: null,
			};
		} catch {
			// weiter suchen
		}
	}
	return { exitCode: result.exitCode, result: null, error: null };
}

function isCheckResult(v: unknown): v is CheckResult {
	const o = v as Partial<CheckResult> | null;
	return !!o && Array.isArray(o.errors) && Array.isArray(o.warnings) && Array.isArray(o.stages);
}

function versionLine(name: string, before: string | null, after: string | null): string {
	if (before === after) return `${name} ${after ?? 'nicht installiert'} (unverändert)`;
	return `${name} ${before ?? 'nicht installiert'} → ${after ?? 'nicht installiert'}`;
}

const major = (v: string | null): string | null => (v ? (v.split('.')[0] ?? null) : null);

export async function upgradeCommand(ctx: CommandContext): Promise<CommandResult> {
	if (!existsSync(ctx.path('package.json'))) {
		throw new CliError(
			'not_a_project',
			`${ctx.projectDir} ist kein Website-Projekt (package.json fehlt).`,
			'Wechsle in den Projektordner oder gib ihn mit `--dir <ordner>` an.',
			EXIT.usage,
		);
	}
	const tag = ctx.str('tag') ?? 'latest';
	if (!TAG.test(tag)) {
		throw new CliError(
			'invalid_arguments',
			`\`--tag ${tag}\` ist kein gültiger npm-Tag.`,
			'Lass `--tag` weg (neueste Version) oder nimm z. B. `--tag next`.',
			EXIT.usage,
		);
	}
	const before = versions(ctx);
	const env = { ...ctx.io.env };

	// 1. Pakete installieren (bewusst auch über eine Hauptversion hinweg).
	const [npm, npmArgs] = npmCommand(env);
	const installArgs = [
		'install',
		'--no-audit',
		'--no-fund',
		`${SDK_PACKAGE}@${tag}`,
		`${CLI_PACKAGE}@${tag}`,
	];
	ctx.progress(`Installiere ${SDK_PACKAGE}@${tag} und ${CLI_PACKAGE}@${tag} …`);
	const install = await ctx.io.run(npm, [...npmArgs, ...installArgs], { cwd: ctx.projectDir, env });
	const after = versions(ctx);
	const notesExists = existsSync(ctx.path(UPGRADE_NOTES));
	const base = {
		tag,
		before,
		after,
		install: { ok: install.exitCode === 0, exitCode: install.exitCode },
		upgradeNotes: { path: UPGRADE_NOTES, exists: notesExists },
	};
	if (install.exitCode !== 0) {
		return {
			exitCode: EXIT.failed,
			data: { ...base, sync: null, check: null, untrustedLog: install.output.slice(-4000) },
			text: [
				`\`npm install ${installArgs.slice(3).join(' ')}\` ist gescheitert. Nichts weiter geändert.`,
				...logExcerptLines(install.output),
				'Behebe den ersten Fehler im Auszug (oft Netz oder Rechte) und führe `npx dealsystem@latest upgrade` erneut aus.',
			].join('\n'),
		};
	}

	// 2. Die neu installierte CLI des Projekts.
	const bin = projectCliBin(ctx);
	if (!bin) {
		throw new CliError(
			'cli_missing',
			`Nach \`npm install\` fehlt die CLI \`${CLI_PACKAGE}\` im Projekt.`,
			`Führe \`npm install -D ${CLI_PACKAGE}@${tag}\` aus und danach \`npx dealsystem sync --fix-config\` und \`npx dealsystem check\`.`,
			EXIT.failed,
			base,
		);
	}
	const forward = [
		'--json',
		'--quiet',
		'--dir',
		ctx.projectDir,
		...(ctx.str('api-url') ? ['--api-url', ctx.str('api-url')!] : []),
		...(ctx.str('site') ? ['--site', ctx.str('site')!] : []),
	];
	const runChild = async (args: string[]): Promise<ChildStep> =>
		parseChild(await ctx.io.run(process.execPath, [bin, ...args, ...forward], { cwd: ctx.projectDir, env }));

	ctx.progress('Gleiche Konfiguration und Inhalte ab (sync --fix-config) …');
	let sync = await runChild(['sync', '--fix-config']);
	let syncOffline = false;
	// Ohne Anmeldung (3) oder ohne Netz (4): Abgleich mit der vorhandenen Kopie der Inhalte.
	if (sync.exitCode === EXIT.auth || sync.exitCode === EXIT.api) {
		syncOffline = true;
		sync = await runChild(['sync', '--fix-config', '--offline']);
	}
	ctx.progress('Prüfe das Projekt mit den neuen Regeln (check) …');
	const check = await runChild(['check']);
	const checkResult = isCheckResult(check.result) ? check.result : null;
	const passed = check.exitCode === 0 && checkResult !== null ? checkResult.passed : false;

	const fixed = (sync.result as { fixedConfig?: unknown } | null)?.fixedConfig;
	const fixedFiles = Array.isArray(fixed) ? fixed.filter((f): f is string => typeof f === 'string') : [];
	const crossedMajor = major(before.site) !== null && major(before.site) !== major(after.site);
	const lines = [
		`Aktualisiert: ${versionLine(SDK_PACKAGE, before.site, after.site)}, ${versionLine(CLI_PACKAGE, before.cli, after.cli)}.`,
		...(crossedMajor
			? [
					`Neue Hauptversion des SDK: Lies zuerst ${UPGRADE_NOTES}${notesExists ? '' : ' (fehlt in dieser Version; dann CHANGELOG des SDK)'} und setze um, was dort für ${after.site} steht.`,
				]
			: []),
		sync.exitCode === 0
			? `sync --fix-config${syncOffline ? ' --offline (nicht angemeldet oder kein Netz)' : ''}: ok${fixedFiles.length ? `, wiederhergestellt: ${fixedFiles.join(', ')} (alte Fassung als .bak)` : ''}.`
			: `sync --fix-config ist gescheitert${sync.error ? `: ${sync.error.message} – ${sync.error.fix}` : ` (Exit-Code ${sync.exitCode ?? '–'})`}.`,
		...(checkResult
			? [
					// Die Warnungen einzeln nennt der nächste Schritt (`check --output build`); hier stünden sie doppelt.
					formatCheckText(checkResult, { listWarnings: false }),
					...(checkResult.warnings.some((w) => !w.downgraded)
						? [
								'Die Warnungen im Einzelnen nennt `npx dealsystem check --output build` (nach `npm run build`).',
							]
						: []),
				]
			: [
					`check lieferte kein Ergebnis${check.error ? `: ${check.error.message} – ${check.error.fix}` : ` (Exit-Code ${check.exitCode ?? '–'})`}.`,
				]),
		passed
			? `Fertig. Hinweise zum Aktualisieren: ${UPGRADE_NOTES}.`
			: `Behebe die Fehler (Hinweise zum Aktualisieren: ${UPGRADE_NOTES}) und prüfe erneut mit \`npx dealsystem check\`.`,
	];
	return {
		exitCode: passed && sync.exitCode === 0 ? EXIT.ok : EXIT.failed,
		data: {
			...base,
			sync: { exitCode: sync.exitCode, offline: syncOffline, result: sync.result, error: sync.error },
			check: { exitCode: check.exitCode, passed, result: checkResult, error: check.error },
		},
		text: lines.join('\n'),
	};
}

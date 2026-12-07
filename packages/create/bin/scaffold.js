// Legt aus der Vorlage ein neues Projekt an. Ohne Abhängigkeiten, ohne Netz.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Ordner mit der Vorlage. */
export const TEMPLATE_DIR = fileURLToPath(new URL('../template', import.meta.url));

/** `.gitignore`, falls die Vorlage keine mitbringt (npm lässt sie beim Veröffentlichen weg). */
export const DEFAULT_GITIGNORE = [
	'node_modules/',
	'build/',
	'.svelte-kit/',
	'.dealsystem/',
	'.env',
	'.env.*',
	'.DS_Store',
	'',
].join('\n');

/** Einträge, die jede `.gitignore` eines Projekts haben muss: Abhängigkeiten, Build, Geheimnisse, Inhalte. */
const REQUIRED_IGNORES = ['node_modules/', '.svelte-kit/', 'build/', '.env', '.env.*', '.dealsystem/'];

/** Ein Fehler, den der Aufrufer dem Menschen so zeigen kann. */
export class ScaffoldError extends Error {}

/** Macht aus einem Ordnernamen einen gültigen Paketnamen. */
export function packageNameFrom(dir) {
	const name = basename(resolve(dir))
		.toLowerCase()
		.replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c])
		.replace(/[^a-z0-9-]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return name || 'meine-website';
}

/**
 * Stellt sicher, dass `.gitignore` alle Pflicht-Einträge hat: aus `_gitignore` der Vorlage, sonst die Standard-Liste;
 * Fehlendes wird angehängt.
 *
 * @param {string} dir
 */
async function ensureGitignore(dir) {
	const target = join(dir, '.gitignore');
	const fromTemplate = join(dir, '_gitignore');
	if (existsSync(fromTemplate)) await rename(fromTemplate, target);
	const current = existsSync(target) ? await readFile(target, 'utf8') : DEFAULT_GITIGNORE;
	const lines = new Set(current.split(/\r?\n/).map((l) => l.trim()));
	const missing = REQUIRED_IGNORES.filter(
		(entry) => !lines.has(entry) && !lines.has(entry.replace(/\/$/, '')),
	);
	const next = missing.length ? `${current.replace(/\s*$/, '')}\n${missing.join('\n')}\n` : current;
	await writeFile(target, next);
}

/**
 * @typedef {{ initialized: boolean; committed: boolean; reason: string | null }} GitResult
 * `reason`: warum kein Repository oder kein erster Commit entstand (Text für den Menschen), sonst `null`.
 */

/**
 * @typedef {(args: string[], options: { cwd: string }) => { status: number | null; stdout: string; error?: Error }} GitRunner
 */

/** @type {GitRunner} */
export const defaultGit = (args, { cwd }) => {
	const r = spawnSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	return { status: r.status, stdout: r.stdout ?? '', ...(r.error ? { error: r.error } : {}) };
};

/**
 * Legt im neuen Projekt ein Git-Repository an und macht den ersten Commit. Scheitert nie: Ohne Git, in einem
 * bestehenden Repository oder ohne Name und E-Mail in der Git-Konfiguration wird übersprungen, mit Grund. Ändert keine
 * Git-Konfiguration.
 *
 * @param {string} dir
 * @param {GitRunner} [git]
 * @returns {GitResult}
 */
export function initGit(dir, git = defaultGit) {
	const version = git(['--version'], { cwd: dir });
	if (version.error || version.status !== 0) {
		return {
			initialized: false,
			committed: false,
			reason: 'Git ist nicht installiert; kein Repository angelegt.',
		};
	}
	const inside = git(['rev-parse', '--is-inside-work-tree'], { cwd: dir });
	if (inside.status === 0 && inside.stdout.trim() === 'true') {
		return {
			initialized: false,
			committed: false,
			reason: 'Der Ordner liegt schon in einem Git-Repository; kein eigenes angelegt.',
		};
	}
	if (git(['init', '--quiet'], { cwd: dir }).status !== 0) {
		return {
			initialized: false,
			committed: false,
			reason: '`git init` ist gescheitert; kein Repository angelegt.',
		};
	}
	const name = git(['config', 'user.name'], { cwd: dir }).stdout.trim();
	const email = git(['config', 'user.email'], { cwd: dir }).stdout.trim();
	if (!name || !email) {
		return {
			initialized: true,
			committed: false,
			reason:
				'Git kennt noch keinen Namen und keine E-Mail-Adresse; der erste Commit fehlt. Einmal `git config --global user.name "…"` und `git config --global user.email "…"`, dann `git add -A && git commit -m "Start"`.',
		};
	}
	const added = git(['add', '-A'], { cwd: dir });
	const commit =
		added.status === 0
			? git(['commit', '--quiet', '-m', 'Start aus create-dealsystem-site'], { cwd: dir })
			: added;
	if (commit.status !== 0) {
		return {
			initialized: true,
			committed: false,
			reason: 'Der erste Commit ist gescheitert; das Repository ist leer.',
		};
	}
	return { initialized: true, committed: true, reason: null };
}

/**
 * Kopiert die Vorlage nach `targetDir`. Der Ordner muss leer sein oder fehlen;
 * vorhandene Dateien werden nie überschrieben.
 *
 * @param {string} targetDir
 * @param {{ git?: GitRunner | false }} [options] `git: false` legt kein Repository an (Tests).
 * @returns {Promise<{ dir: string; name: string; git: GitResult }>}
 */
export async function scaffold(targetDir, options = {}) {
	const dir = resolve(targetDir);
	let existing = [];
	try {
		existing = await readdir(dir);
	} catch {
		// Ordner fehlt: wird angelegt.
	}
	const blocking = existing.filter((entry) => entry !== '.git');
	if (blocking.length > 0) {
		throw new ScaffoldError(
			`Der Ordner ${dir} ist nicht leer (${blocking.slice(0, 3).join(', ')}${blocking.length > 3 ? ', …' : ''}). ` +
				'Wähle einen neuen Ordnernamen, z. B. `npm create dealsystem-site@latest meine-website`.',
		);
	}
	await mkdir(dir, { recursive: true });
	await cp(TEMPLATE_DIR, dir, { recursive: true });
	// npm lässt `.gitignore` beim Veröffentlichen weg, deshalb liegt sie unter anderem Namen in der Vorlage.
	await ensureGitignore(dir);

	const name = packageNameFrom(dir);
	const packageFile = join(dir, 'package.json');
	const pkg = JSON.parse(await readFile(packageFile, 'utf8'));
	pkg.name = name;
	await writeFile(packageFile, `${JSON.stringify(pkg, null, '\t')}\n`);

	/** @type {GitResult} */
	const git =
		options.git === false
			? { initialized: false, committed: false, reason: null }
			: existing.includes('.git')
				? {
						initialized: false,
						committed: false,
						reason: 'Im Ordner liegt schon ein Git-Repository; nichts geändert.',
					}
				: initGit(dir, options.git ?? defaultGit);
	return { dir, name, git };
}

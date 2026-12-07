// Welche Dateien hochgeladen werden: Positiv-Liste. Alles andere bleibt lokal
// (insbesondere `.env*`, `node_modules`, `.git`, `.svelte-kit`, `build`, `.npmrc`).
// `check` prüft lokal genau diese Menge, damit lokal und auf dem Build-Host dasselbe Ergebnis entsteht.
// Die Liste gehört zum SDK (`@dealsystem/site/project.json`, Vertrag ab SDK 1.0, Abschnitt 6): Die CLI liest sie
// aus dem installierten SDK des Projekts; die eigene Liste hier ist nur der Rückfall (älteres SDK, nichts
// installiert) und gleicht der des SDK.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createDirFileSet, IGNORED_DIRS, walkDir } from '../check/fileset.js';
import type { FileEntry, FileSet } from '../check/types.js';

/** Einzelne Dateien im Projektordner (Rückfall, gleich `rootFiles` in `@dealsystem/site/project.json`). */
export const UPLOAD_ROOT_FILES: ReadonlySet<string> = new Set([
	'package.json',
	'package-lock.json',
	'svelte.config.js',
	'svelte.config.ts',
	'vite.config.js',
	'vite.config.ts',
	'dealsystem.config.ts',
	'tsconfig.json',
	'jsconfig.json',
	'AGENTS.md',
	'CLAUDE.md',
	'README.md',
]);

/** Ordner, die vollständig mitgehen (Rückfall, gleich `dirs` in `@dealsystem/site/project.json`). */
export const UPLOAD_DIRS: readonly string[] = ['src', 'static'];

/** Was hochgeladen wird und woher die Liste stammt. */
export interface ProjectLayout {
	rootFiles: ReadonlySet<string>;
	dirs: readonly string[];
	/** `sdk`: aus dem installierten `@dealsystem/site`; `builtin`: eigene Liste der CLI. */
	source: 'sdk' | 'builtin';
}

export const BUILTIN_LAYOUT: ProjectLayout = {
	rootFiles: UPLOAD_ROOT_FILES,
	dirs: UPLOAD_DIRS,
	source: 'builtin',
};

/** Ein Name im Projektordner: keine Pfade, keine Punkt-Dateien, nichts, was nie mitgehen darf. */
const PLAIN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function nameList(v: unknown, isDir: boolean): string[] | null {
	if (!Array.isArray(v) || v.length === 0 || v.length > 100) return null;
	const names = v.filter(
		(n): n is string =>
			typeof n === 'string' && PLAIN_NAME.test(n) && !(isDir && IGNORED_DIRS.has(n)) && !n.startsWith('.env'),
	);
	return names.length === v.length ? names : null;
}

/**
 * Upload-Liste aus `@dealsystem/site/project.json` des Projekts (`{ rootFiles, dirs }`), so wie Node das Paket vom
 * Projektordner aus findet. Fehlt sie (SDK vor 1.0) oder ist sie ungültig: die eigene Liste.
 */
export function projectLayout(projectDir: string): ProjectLayout {
	try {
		const require = createRequire(join(projectDir, 'package.json'));
		const raw = JSON.parse(readFileSync(require.resolve('@dealsystem/site/project.json'), 'utf8')) as Record<
			string,
			unknown
		>;
		const rootFiles = nameList(raw.rootFiles, false);
		const dirs = nameList(raw.dirs, true);
		if (rootFiles && dirs) return { rootFiles: new Set(rootFiles), dirs, source: 'sdk' };
	} catch {
		// Kein SDK, ein SDK ohne die Liste oder kaputtes JSON: Rückfall.
	}
	return BUILTIN_LAYOUT;
}

/** Grenzen laut Konzept 5.2. */
export const UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

/** Punkt-Dateien und -Ordner gehen nicht mit; `.well-known` unter `static/` ist die Ausnahme. */
function isAllowedDotSegment(segments: string[]): boolean {
	return segments.every(
		(seg, i) => !seg.startsWith('.') || (seg === '.well-known' && i === 1 && segments[0] === 'static'),
	);
}

export function isUploadPath(path: string, layout: ProjectLayout = BUILTIN_LAYOUT): boolean {
	const segments = path.split('/');
	if (segments.some((s) => s === '' || s === '..' || s === '.')) return false;
	if (segments.some((s) => s.startsWith('.env'))) return false;
	if (segments.length === 1) return layout.rootFiles.has(path);
	if (!layout.dirs.includes(segments[0] ?? '')) return false;
	if (segments.some((s) => IGNORED_DIRS.has(s))) return false;
	return isAllowedDotSegment(segments);
}

export interface UploadSelection {
	files: FileEntry[];
	/** Dateien, die nicht mitgehen, obwohl sie in einem Upload-Ordner liegen (Symlinks, Punkt-Dateien, `.env`). */
	excluded: string[];
	/**
	 * Dateien direkt im Projektordner, die nicht hochgeladen werden (ohne Punkt-Dateien), z. B. `notizen.txt` oder
	 * `logo.png`. `deploy` nennt sie als Hinweis: Was die Seite braucht, gehört nach `static/` oder `src/`.
	 */
	notUploadedRootFiles: string[];
	totalBytes: number;
	layout: ProjectLayout;
}

export function selectUploadFiles(
	projectDir: string,
	layout: ProjectLayout = projectLayout(projectDir),
): UploadSelection {
	const all = walkDir(projectDir, { ignoreDirs: IGNORED_DIRS });
	const upload = (path: string): boolean => isUploadPath(path, layout);
	const files = all.files.filter((f) => upload(f.path));
	const excluded = [
		...all.skipped,
		...all.files
			.filter((f) => !upload(f.path) && layout.dirs.includes(f.path.split('/')[0] ?? ''))
			.map((f) => f.path),
	].sort();
	const notUploadedRootFiles = all.files
		.map((f) => f.path)
		.filter((p) => !p.includes('/') && !p.startsWith('.') && !upload(p))
		.sort();
	return { files, excluded, notUploadedRootFiles, totalBytes: files.reduce((n, f) => n + f.size, 0), layout };
}

/** Dateimenge genau der Upload-Dateien (für `check` lokal). */
export function createUploadFileSet(
	projectDir: string,
	layout: ProjectLayout = projectLayout(projectDir),
): FileSet {
	return createDirFileSet(projectDir, { ignoreDirs: IGNORED_DIRS, include: (p) => isUploadPath(p, layout) });
}

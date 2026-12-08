import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import {
	gitReady,
	initGit,
	MAC_WITHOUT_GIT,
	packageNameFrom,
	scaffold,
	ScaffoldError,
} from '../bin/scaffold.js';
import { createStarter, type StarterProject } from './helpers.js';

let project: StarterProject;

beforeAll(async () => {
	project = await createStarter();
});

afterAll(() => project.remove());

describe('npm create dealsystem-site', () => {
	it('legt alle Dateien des Starters an', async () => {
		const files = await readdir(project.dir, { recursive: true });
		expect(files).toEqual(
			expect.arrayContaining([
				'AGENTS.md',
				'CLAUDE.md',
				'README.md',
				'.gitignore',
				'package.json',
				'dealsystem.config.ts',
				'svelte.config.js',
				'vite.config.ts',
				join('.cursor', 'rules', 'dealsystem.mdc'),
				join('.claude', 'skills', 'neue-seite', 'SKILL.md'),
				join('src', 'dealsystem.d.ts'),
				join('src', 'routes', '+layout.svelte'),
				join('src', 'routes', 'kontakt', '+page.svelte'),
				join('src', 'routes', 'impressum', '+page.svelte'),
				join('src', 'routes', 'datenschutz', '+page.svelte'),
				join('src', 'routes', 'angebote', '[slug]', '+page.server.ts'),
				join('src', 'routes', 'sitemap.xml', '+server.ts'),
				join('src', 'routes', 'robots.txt', '+server.ts'),
			]),
		);
		expect(files).not.toContain('_gitignore');
	});

	it('benennt das Paket nach dem Ordner und hält Geheimnisse aus dem Repository', async () => {
		const pkg = JSON.parse(await readFile(join(project.dir, 'package.json'), 'utf8'));
		expect(pkg.name).toBe('meine-website');
		expect(pkg.private).toBe(true);
		const ignore = await readFile(join(project.dir, '.gitignore'), 'utf8');
		for (const entry of ['node_modules/', '.svelte-kit/', 'build/', '.env', '.env.*', '.dealsystem/'])
			expect(ignore.split('\n')).toContain(entry);
	});

	it('überschreibt nie einen Ordner mit Inhalt', async () => {
		const dir = join(project.dir, '..', 'belegt');
		await mkdir(dir);
		await writeFile(join(dir, 'notiz.txt'), 'wichtig');
		await expect(scaffold(dir)).rejects.toThrow(ScaffoldError);
		await expect(scaffold(dir)).rejects.toThrow(/nicht leer \(notiz\.txt\)/);
		expect(await readdir(dir)).toEqual(['notiz.txt']);
	});

	it('macht aus jedem Ordnernamen einen gültigen Paketnamen', () => {
		expect(packageNameFrom('/x/Müller & Söhne Immobilien')).toBe('mueller-soehne-immobilien');
		expect(packageNameFrom('/x/---')).toBe('meine-website');
	});
});

/** Git-Attrappe: zeichnet Aufrufe auf, antwortet je Befehl. */
function fakeGit(answers: Record<string, { status?: number | null; stdout?: string; error?: Error }>) {
	const calls: string[] = [];
	const run = (args: string[]) => {
		const key = args.join(' ');
		calls.push(key);
		const hit = Object.entries(answers).find(([prefix]) => key.startsWith(prefix))?.[1] ?? {};
		return {
			status: hit.status === undefined ? 0 : hit.status,
			stdout: hit.stdout ?? '',
			...(hit.error ? { error: hit.error } : {}),
		};
	};
	return { run, calls };
}

/** Vorab-Prüfung „git darf laufen“ für Tests, die nur den Ablauf mit git prüfen (unabhängig vom Testrechner). */
const ready = () => true;

describe('Git im neuen Projekt', () => {
	const configured = {
		'rev-parse': { status: 128 },
		'config user.name': { stdout: 'Muster\n' },
		'config user.email': { stdout: 'm@example.org\n' },
	};

	it('legt ein Repository mit erstem Commit an, ohne die Git-Konfiguration zu ändern', () => {
		const git = fakeGit(configured);
		expect(initGit('/x', git.run, ready)).toEqual({ initialized: true, committed: true, reason: null });
		expect(git.calls).toEqual([
			'--version',
			'rev-parse --is-inside-work-tree',
			'init --quiet',
			'config user.name',
			'config user.email',
			'add -A',
			'commit --quiet -m Start aus create-dealsystem-site',
		]);
		expect(git.calls.some((c) => /config (--global )?user\.\w+ \S/.test(c))).toBe(false);
	});

	it('ohne Git: kein Repository, Anlegen gelingt trotzdem', async () => {
		const git = fakeGit({ '--version': { status: null, error: new Error('spawn git ENOENT') } });
		expect(initGit('/x', git.run, ready)).toMatchObject({ initialized: false, committed: false });
		expect(git.calls).toEqual(['--version']);

		const parent = await mkdtemp(join(tmpdir(), 'ds-create-'));
		try {
			const result = await scaffold(join(parent, 'ohne-git'), { git: git.run, gitReady: ready });
			expect(result.git.reason).toMatch(/Git ist nicht installiert; für die Website nicht nötig/);
			expect(await readdir(result.dir)).toContain('package.json');
		} finally {
			await rm(parent, { recursive: true, force: true });
		}
	});

	it('ohne Name oder E-Mail: Repository ja, Commit nein, mit Anleitung', () => {
		const git = fakeGit({ ...configured, 'config user.email': { status: 1, stdout: '' } });
		const result = initGit('/x', git.run, ready);
		expect(result).toMatchObject({ initialized: true, committed: false });
		expect(result.reason).toMatch(/git config --global user\.email/);
		expect(git.calls).not.toContain('add -A');
	});

	it('Mac ohne Command Line Tools: git wird nie aufgerufen, Anlegen gelingt trotzdem', async () => {
		const git = fakeGit(configured);
		expect(initGit('/x', git.run, () => false)).toEqual({
			initialized: false,
			committed: false,
			reason: MAC_WITHOUT_GIT,
		});
		expect(git.calls).toEqual([]);

		const parent = await mkdtemp(join(tmpdir(), 'ds-create-'));
		try {
			const result = await scaffold(join(parent, 'mac'), { git: git.run, gitReady: () => false });
			expect(result.git.reason).toMatch(/auf diesem Mac nicht eingerichtet; für die Website nicht nötig/);
			expect(await readdir(result.dir)).toContain('package.json');
			expect(await readdir(result.dir)).not.toContain('.git');
			expect(git.calls).toEqual([]);
		} finally {
			await rm(parent, { recursive: true, force: true });
		}
	});

	it('in einem bestehenden Repository: nichts anlegen', () => {
		const git = fakeGit({ 'rev-parse': { stdout: 'true\n' } });
		expect(initGit('/x', git.run, ready).reason).toMatch(/schon in einem Git-Repository/);
		expect(git.calls).not.toContain('init --quiet');
	});
});

describe('Vorab-Prüfung, ob git ohne Apple-Dialog läuft', () => {
	const noClt = () => ({ status: 2, stdout: '' });
	const cltDir = join('/Library', 'Developer', 'CommandLineTools');
	const clt = () => ({ status: 0, stdout: `${cltDir}\n` });
	const shim = join('/usr', 'bin', 'git');
	const brewBin = join('/opt', 'homebrew', 'bin');
	const brewGit = join(brewBin, 'git');
	const brewReal = join('/opt', 'homebrew', 'Cellar', 'git', '2.47.0', 'bin', 'git');
	const usrBin = join('/usr', 'bin');
	const pathOf = (...dirs: string[]) => dirs.join(delimiter);
	/**
	 * Ausführbare Dateien (Pfad → echter Pfad) und Datei-Kennungen; nichts davon fragt das Dateisystem des
	 * Testrechners.
	 */
	const fs = (files: Record<string, string>, ids: Record<string, string> = { [shim]: 'shim' }) => ({
		executable: (file: string): string | null => files[file] ?? null,
		fileId: (file: string): string | null => ids[file] ?? null,
	});

	it('außerhalb von macOS: immer, ohne etwas zu starten', () => {
		const xcodeSelect = vi.fn(noClt);
		const executable = vi.fn(() => null);
		expect(gitReady({ platform: 'linux', xcodeSelect, executable })).toBe(true);
		expect(gitReady({ platform: 'win32', xcodeSelect, executable })).toBe(true);
		expect(xcodeSelect).not.toHaveBeenCalled();
		expect(executable).not.toHaveBeenCalled();
	});

	it('Mac mit Command Line Tools: ja', () => {
		const git = join(cltDir, 'usr', 'bin', 'git');
		expect(gitReady({ platform: 'darwin', path: usrBin, xcodeSelect: clt, ...fs({ [git]: git }) })).toBe(
			true,
		);
	});

	it('Mac, xcode-select nennt einen gelöschten Ordner: nur der Platzhalter, also nein', () => {
		expect(
			gitReady({
				platform: 'darwin',
				path: pathOf(usrBin, join('/bin')),
				xcodeSelect: clt,
				...fs({ [shim]: shim }),
			}),
		).toBe(false);
	});

	it('Mac ohne Command Line Tools: nur der Platzhalter heißt nein', () => {
		expect(
			gitReady({
				platform: 'darwin',
				path: pathOf(usrBin, join('/bin')),
				xcodeSelect: noClt,
				...fs({ [shim]: shim }),
			}),
		).toBe(false);
		expect(
			gitReady({
				platform: 'darwin',
				path: usrBin,
				xcodeSelect: () => ({ status: null, stdout: '', error: new Error('spawn ENOENT') }),
				...fs({}),
			}),
		).toBe(false);
	});

	it('Mac ohne Command Line Tools, Homebrew-git zuerst im PATH: ja', () => {
		expect(
			gitReady({
				platform: 'darwin',
				path: pathOf(brewBin, usrBin),
				xcodeSelect: noClt,
				...fs({ [brewGit]: brewReal, [shim]: shim }, { [shim]: 'shim', [brewReal]: 'brew' }),
			}),
		).toBe(true);
	});

	it('Mac ohne Command Line Tools: /usr/bin vor Homebrew startet den Platzhalter, also nein', () => {
		expect(
			gitReady({
				platform: 'darwin',
				path: pathOf(usrBin, brewBin),
				xcodeSelect: noClt,
				...fs({ [brewGit]: brewGit, [shim]: shim }),
			}),
		).toBe(false);
	});

	it('Mac ohne Command Line Tools: Verknüpfung auf den Platzhalter zählt als Platzhalter', () => {
		const local = join('/usr', 'local', 'bin');
		expect(
			gitReady({
				platform: 'darwin',
				path: pathOf(local, usrBin),
				xcodeSelect: noClt,
				...fs({ [join(local, 'git')]: shim, [shim]: shim }),
			}),
		).toBe(false);
	});

	it('Mac ohne Command Line Tools: dieselbe Datei unter anderer Schreibweise ist der Platzhalter (Gerät + Inode)', () => {
		// Dateisystem ohne Groß-/Kleinschreibung: `/USR/BIN/git` und eine harte Verknüpfung sind dieselbe Datei.
		const upper = join('/USR', 'BIN');
		const hard = join('/opt', 'tools');
		const ids = { [shim]: 'shim', [join(upper, 'git')]: 'shim', [join(hard, 'git')]: 'shim' };
		for (const dir of [upper, hard]) {
			const git = join(dir, 'git');
			expect(
				gitReady({
					platform: 'darwin',
					path: pathOf(dir, brewBin),
					xcodeSelect: noClt,
					...fs({ [git]: git }, ids),
				}),
			).toBe(false);
		}
		// Gibt es /usr/bin/git gar nicht (keine Kennung), zählt nur der Pfad.
		expect(
			gitReady({
				platform: 'darwin',
				path: hard,
				xcodeSelect: noClt,
				...fs({ [join(hard, 'git')]: join(hard, 'git') }, {}),
			}),
		).toBe(true);
	});
});

describe('Dateien für KI-Agenten', () => {
	it('CLAUDE.md und die Cursor-Regel verweisen nur auf AGENTS.md', async () => {
		expect(await readFile(join(project.dir, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n');
		const cursor = await readFile(join(project.dir, '.cursor/rules/dealsystem.mdc'), 'utf8');
		expect(cursor).toContain('alwaysApply: true');
		expect(cursor).toContain('AGENTS.md');
		// Keine zweite Fassung der Regeln, die veralten könnte.
		expect(cursor.length).toBeLessThan(600);
	});

	it('jeder Skill hat Namen und Beschreibung, und der Name passt zum Ordner', async () => {
		const root = join(project.dir, '.claude/skills');
		const skills = (await readdir(root)).sort();
		expect(skills).toEqual([
			'aktualisieren',
			'angebote-einbauen',
			'bild-einbauen',
			'domain-verbinden',
			'erster-entwurf',
			'extern-einbinden',
			'formular-anbinden',
			'funnel-mehrstufig',
			'neue-seite',
			'prueffehler-beheben',
			'termin-buchung',
			'veroeffentlichen',
			'website-planen',
		]);
		for (const skill of skills) {
			const text = await readFile(join(root, skill, 'SKILL.md'), 'utf8');
			const front = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(text);
			expect(front, skill).not.toBeNull();
			expect(front![1]).toBe(skill);
			expect(front![2]!.length).toBeGreaterThan(60);
			expect(text).toContain('node_modules/@dealsystem/site/docs/');
		}
	});

	it('der Skill zum Veröffentlichen verlangt das ausdrückliche Ja', async () => {
		const text = await readFile(join(project.dir, '.claude/skills/veroeffentlichen/SKILL.md'), 'utf8');
		expect(text).toMatch(/Nur bei einem ausdrücklichen Ja/);
		expect(text).toContain('publish --confirm');
	});
});

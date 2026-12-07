import pkg from '../package.json' with { type: 'json' };
import { SDK_VERSION } from '../src/lib/version.js';

it('SDK_VERSION stimmt mit package.json überein', () => {
	expect(SDK_VERSION).toBe(pkg.version);
});

it('project.json: Upload-Liste für die CLI, als Export im Paket', async () => {
	const project = (await import('../project.json', { with: { type: 'json' } })).default as {
		rootFiles: string[];
		dirs: string[];
	};
	expect(project.dirs).toEqual(['src', 'static']);
	expect(project.rootFiles).toEqual(
		expect.arrayContaining(['package.json', 'dealsystem.config.ts', 'AGENTS.md', 'CLAUDE.md']),
	);
	// Keine Punkt-Dateien, keine Pfade: nur Dateien im Hauptordner.
	for (const file of project.rootFiles) expect(file).toMatch(/^[A-Za-z0-9][\w.-]*$/);
	expect(pkg.exports['./project.json']).toBe('./project.json');
	expect(pkg.files).toContain('project.json');
});

// Versionen, die die CLI kennt: ihre eigene und die des installierten SDK im Projekt.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

/** Version dieser CLI aus ihrer package.json (`0.0.0`, wenn sie sich nicht lesen lässt). */
export function cliVersion(): string {
	try {
		const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
			version?: string;
		};
		return pkg.version ?? '0.0.0';
	} catch {
		return '0.0.0';
	}
}

/**
 * Version eines Pakets, wie Node es vom Projektordner aus findet (`node_modules` des Projekts, dann aufwärts).
 * `null`, wenn es nicht installiert ist oder sich nicht lesen lässt.
 */
export function installedVersion(projectDir: string, name: string): string | null {
	try {
		const require = createRequire(join(projectDir, 'package.json'));
		const file = require.resolve(`${name}/package.json`);
		const version = (JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown }).version;
		return typeof version === 'string' && version.length <= 64 ? version : null;
	} catch {
		return null;
	}
}

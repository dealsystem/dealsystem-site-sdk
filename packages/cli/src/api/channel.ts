// Kanal Core → CLI (Vertrag ab SDK 1.0, Abschnitt 5). Jede Anfrage an den Core trägt die Version der CLI und,
// falls im Projekt installiert, die des SDK. Der Core kann in jeder Antwort Hinweise mitschicken
// (`X-Dealsystem-Notices`, base64url-JSON); die CLI sammelt sie und gibt sie bei jedem Befehl aus.
// Signierte Speicher-Adressen (Upload, Download) bekommen keine Header: Sie gehören nicht zum Core.

import type { FetchLike } from './http.js';

export const CLI_VERSION_HEADER = 'X-Dealsystem-Cli';
export const SDK_VERSION_HEADER = 'X-Dealsystem-Sdk';
export const NOTICES_HEADER = 'X-Dealsystem-Notices';

/** Ein Hinweis des Core an die CLI, z. B. „Neue Version verfügbar“. */
export interface Notice {
	level: 'info' | 'warning';
	code: string;
	message: string;
	/** Was zu tun ist; fehlt, wenn der Core nichts vorschlägt. */
	fix?: string;
}

/** Grenzen beim Lesen. Der Core schickt höchstens 4 KB; mehr ist kaputt und wird verworfen. */
const MAX_HEADER_CHARS = 8 * 1024;
const MAX_NOTICES = 10;
const MAX_CODE = 100;
const MAX_TEXT = 2000;
// Steuerzeichen aus fremdem Text, sie könnten das Terminal verstellen.
// eslint-disable-next-line no-control-regex -- genau diese Zeichen sollen raus
const CONTROL_CHARS = /[\u0000-\u0008\u000b-\u001f\u007f\u009b]/g;

const clean = (text: string, max: number): string => text.replace(CONTROL_CHARS, '').trim().slice(0, max);

/**
 * Liest `X-Dealsystem-Notices`. Fail-open: Was sich nicht lesen lässt, ergibt keine Hinweise statt eines Fehlers;
 * ungültige Einträge fallen einzeln weg.
 */
export function parseNotices(header: string | null | undefined): Notice[] {
	if (!header || header.length > MAX_HEADER_CHARS || !/^[A-Za-z0-9_-]+={0,2}$/.test(header.trim())) return [];
	let raw: unknown;
	try {
		raw = JSON.parse(Buffer.from(header.trim(), 'base64url').toString('utf8')) as unknown;
	} catch {
		return [];
	}
	if (!Array.isArray(raw)) return [];
	const out: Notice[] = [];
	for (const item of raw) {
		if (out.length >= MAX_NOTICES) break;
		if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
		const o = item as Record<string, unknown>;
		if (typeof o.message !== 'string') continue;
		const message = clean(o.message, MAX_TEXT);
		if (!message) continue;
		const code = typeof o.code === 'string' && clean(o.code, MAX_CODE) ? clean(o.code, MAX_CODE) : 'notice';
		const fix = typeof o.fix === 'string' ? clean(o.fix, MAX_TEXT) : '';
		out.push({ level: o.level === 'warning' ? 'warning' : 'info', code, message, ...(fix ? { fix } : {}) });
	}
	return out;
}

/** Eine Zeile je Hinweis für die Textausgabe. */
export function formatNotice(n: Notice): string {
	const tag = n.level === 'warning' ? 'Warnung von DealSystem' : 'Hinweis von DealSystem';
	return `${tag}: ${n.message}${n.fix ? ` – ${n.fix}` : ''} [${n.code}]`;
}

function urlOf(input: Parameters<FetchLike>[0]): string {
	if (typeof input === 'string') return input;
	if (input instanceof URL) return input.href;
	return input.url;
}

/**
 * Header und Hinweise für alle Anfragen eines Befehls an den Core. Gilt für `<api>/api/v1/…` und `<api>/oauth/…`,
 * nicht für andere Adressen (signierte Speicher-URLs, Medien).
 */
export class ClientChannel {
	readonly notices: Notice[] = [];
	private readonly prefixes: string[];
	private sdk: string | null | undefined;

	constructor(
		apiUrl: string,
		readonly cliVersion: string,
		/** Liefert die SDK-Version erst bei der ersten Anfrage (liest das Projekt nur, wenn es nötig ist). */
		private readonly sdkVersion: () => string | null,
	) {
		const base = apiUrl.replace(/\/+$/, '');
		this.prefixes = [`${base}/api/v1/`, `${base}/oauth/`];
	}

	/** Hinweise aufnehmen; derselbe Hinweis (Code und Text) erscheint nur einmal. */
	record(header: string | null | undefined): void {
		for (const n of parseNotices(header)) {
			if (this.notices.length >= MAX_NOTICES) return;
			if (this.notices.some((m) => m.code === n.code && m.message === n.message)) continue;
			this.notices.push(n);
		}
	}

	/** `fetch`, das an den Core die Versions-Header schickt und Hinweise aus der Antwort liest. */
	wrap(inner: FetchLike): FetchLike {
		return async (input, init) => {
			const url = urlOf(input);
			if (!this.prefixes.some((p) => url.startsWith(p))) return inner(input, init);
			const headers = new Headers(init?.headers);
			headers.set(CLI_VERSION_HEADER, this.cliVersion);
			if (this.sdk === undefined) this.sdk = this.sdkVersion();
			if (this.sdk) headers.set(SDK_VERSION_HEADER, this.sdk);
			const res = await inner(input, { ...init, headers });
			// Test-Attrappen liefern manchmal keine Header; dann eben keine Hinweise.
			this.record(typeof res?.headers?.get === 'function' ? res.headers.get(NOTICES_HEADER) : null);
			return res;
		};
	}
}

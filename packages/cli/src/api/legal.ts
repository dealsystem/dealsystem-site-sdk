// Stand der Rechtstexte, wie ihn der Server jetzt meldet (`legalProfileMissing`). `publish` und `status` geben
// ihn aus, damit der Agent nicht aus einer veralteten `.dealsystem/content.json` rät.

import { oneLine } from '../cli/untrusted.js';
import type { WebsiteDetails } from './types.js';

const LABELS: Record<string, string> = {
	imprintHtml: 'Impressum',
	privacyHtml: 'Datenschutzerklärung',
	company: 'Firmenname',
	email: 'E-Mail-Adresse',
};

export interface LegalStatus {
	/** `null`: Der Server liefert keinen Stand. */
	complete: boolean | null;
	/** Fehlende Pflichtangaben als Schlüssel des Servers (`imprintHtml` …). */
	missing: string[] | null;
}

export function legalStatus(site: Pick<WebsiteDetails, 'legalProfileMissing'>): LegalStatus {
	const missing = site.legalProfileMissing;
	return { complete: missing === null ? null : missing.length === 0, missing };
}

export function legalStatusLine(status: LegalStatus): string {
	if (status.missing === null) return 'Rechtstexte im CRM: Stand unbekannt (der Server meldet ihn nicht).';
	if (status.missing.length === 0)
		return 'Rechtstexte im CRM: vollständig (Impressum, Datenschutzerklärung, Firmenname, E-Mail-Adresse).';
	const names = status.missing.map((key) => LABELS[key] ?? key).join(', ');
	return `Rechtstexte im CRM: es fehlen ${names}. Der Inhaber trägt sie unter „Eigene Website → Rechtliches“ ein.`;
}

/**
 * Stand der Seite für `deploy` und `status` (`--json`: `site`), aus `GET /websites/{id}` (Vertrag ab SDK 1.0,
 * Abschnitt 6). Der Agent liest ihn hier, statt ihn anzunehmen.
 */
export interface SiteState {
	/** Zustand der Seite im Core (`active` …). */
	status: string;
	/** Ist eine Version live? */
	live: boolean;
	/**
	 * Nummer der Live-Version, sonst `null`. Eigener Name: `status` meldet unter `site.liveVersion` weiter die
	 * Live-Version als Objekt (`--json` ändert sich nur additiv).
	 */
	liveVersionNumber: number | null;
	/**
	 * Wie die Live-Version entstand: genau der `trigger` des Core, auch ein Wert, den diese CLI nicht kennt; `null`, wenn
	 * nichts live ist. `upload` = hochgeladener Stand (live geschaltet per `publish` oder im CRM), `content` = automatisch
	 * mit den Inhalten aus dem CRM neu gebaut, `patch` = Texte im CRM ohne Neubau übernommen. Additiv seit 1.0.1.
	 */
	liveVersionTrigger: string | null;
	/** Fehlende Pflichtangaben für die Rechtstexte (`imprintHtml` …); leer = vollständig oder Stand unbekannt. */
	legalMissing: string[];
	/** Hauptadresse: vom Core (`publicUrl`), bei einem älteren Core `https://` + Hauptdomain bzw. Standard-Host. */
	publicUrl: string | null;
}

export function siteState(site: WebsiteDetails): SiteState {
	const host = site.primaryHost ?? site.defaultHost;
	return {
		status: site.status,
		live: site.liveVersionId !== null,
		liveVersionNumber: site.liveVersion?.number ?? null,
		liveVersionTrigger: site.liveVersion?.trigger ?? null,
		legalMissing: [...(site.legalProfileMissing ?? [])],
		publicUrl: site.publicUrl ?? (host ? `https://${host}` : null),
	};
}

/**
 * Anlass der Live-Version in Klammern, aus `trigger` (und bei Inhalts-Versionen dem Anlass, den der Core als
 * `message` mitgibt). Leer bei einem unbekannten Auslöser.
 */
export function liveVersionOrigin(version: { trigger: string; message: string | null } | null): string {
	if (!version) return '';
	const reason = version.message ? oneLine(version.message, 120) : '';
	const because = reason ? `; Anlass: ${reason}` : '';
	switch (version.trigger) {
		case 'upload':
			return ' (hochgeladener Stand, live geschaltet per `publish` oder im CRM)';
		case 'content':
			return ` (automatisch mit den aktuellen Inhalten aus dem CRM neu gebaut${because})`;
		case 'patch':
			return ` (Texte im CRM geändert, ohne Neubau übernommen${because})`;
		default:
			return '';
	}
}

/** Kurzer Anlass je Version für die Versionsliste von `status`; unbekannte Auslöser ohne Angabe. */
export const VERSION_ORIGIN: Readonly<Record<string, string>> = {
	upload: 'hochgeladen',
	content: 'automatisch neu gebaut (CRM)',
	patch: 'Texte aus dem CRM, ohne Neubau',
};

/** Satz, dass Änderungen des Inhabers im CRM neue Versionen erzeugen; steht unter dem Live-Stand. */
export const OWNER_CHANGES_LINE =
	'Live-Schalten, Domain und Inhalte im CRM ändert der Inhaber selbst; dabei entstehen neue Versionen. Das ist normal.';

/**
 * Textzeilen zum Stand: Adresse und Live-Stand mit Anlass; Rechtstexte nur, wenn wirklich etwas fehlt.
 * `message`: Anlass der Live-Version (`liveVersion.message`), falls bekannt.
 */
export function siteStateLines(state: SiteState, message: string | null = null): string[] {
	const address = state.publicUrl ?? '(keine Adresse gemeldet)';
	const origin =
		state.liveVersionTrigger !== null
			? liveVersionOrigin({ trigger: state.liveVersionTrigger, message })
			: '';
	return [
		...(state.live
			? [`Live ist Version ${state.liveVersionNumber ?? '?'} unter ${address}${origin}.`, OWNER_CHANGES_LINE]
			: [`Noch nichts live. Nach dem Veröffentlichen erreichbar unter ${address}.`]),
		...(state.legalMissing.length ? [legalStatusLine({ complete: false, missing: state.legalMissing })] : []),
	];
}

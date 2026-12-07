// Stand der Rechtstexte, wie ihn der Server jetzt meldet (`legalProfileMissing`). `publish` und `status` geben
// ihn aus, damit der Agent nicht aus einer veralteten `.dealsystem/content.json` rät.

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
		legalMissing: [...(site.legalProfileMissing ?? [])],
		publicUrl: site.publicUrl ?? (host ? `https://${host}` : null),
	};
}

/** Textzeilen zum Stand: Adresse und Live-Stand; Rechtstexte nur, wenn wirklich etwas fehlt. */
export function siteStateLines(state: SiteState): string[] {
	const address = state.publicUrl ?? '(keine Adresse gemeldet)';
	return [
		state.live
			? `Live: Version ${state.liveVersionNumber ?? '?'} unter ${address}.`
			: `Noch nichts live. Nach dem Veröffentlichen erreichbar unter ${address}.`,
		...(state.legalMissing.length ? [legalStatusLine({ complete: false, missing: state.legalMissing })] : []),
	];
}

// Vertrag der Verwaltungs- und Deploy-API (Konzept 5.2, `/api/v1/websites/…`). Die CLI hängt nur an
// diesem Interface; `HttpDeployApi` ist die einzige Implementierung gegen HTTP, Tests nutzen einen Mock-Server.

export interface Website {
	id: string;
	name: string;
	slug: string;
	status: string;
	liveVersionId: string | null;
	/** Standard-Host `<slug>.<SITES_DOMAIN>`, falls der Core ihn mitliefert. */
	defaultHost: string | null;
	/** Aktive Hauptdomain, sonst `null`. */
	primaryHost: string | null;
	/**
	 * Öffentliche Adresse der Seite (`https://<Hauptdomain>`, sonst Standard-Host), wie der Core sie meldet (v1 ab
	 * SDK 1.0, additiv). `null`, wenn ein älterer Core das Feld nicht liefert; dann gilt `siteState().publicUrl`.
	 */
	publicUrl: string | null;
}

export interface WebsiteDomain {
	host: string;
	kind: string;
	active: boolean;
}

export interface WebsiteDetails extends Website {
	domains: WebsiteDomain[];
	liveVersion: VersionSummary | null;
	/**
	 * Pflichtangaben für Rechtstexte, die im CRM noch fehlen (`legalProfileMissing`: `company`, `email`,
	 * `imprintHtml`, `privacyHtml`); leer = vollständig. `null`, wenn der Server das Feld nicht liefert.
	 */
	legalProfileMissing: string[] | null;
}

export interface CheckFinding {
	rule: string;
	file: string | null;
	line: number | null;
	message: string;
	fix: string | null;
}

export interface VersionCheckResult {
	passed: boolean;
	ruleSetVersion: string;
	errors: CheckFinding[];
	warnings: CheckFinding[];
}

export interface VersionSummary {
	id: string;
	number: number;
	status: string;
	trigger: string;
	message: string | null;
	createdAt: string | null;
	previewUrl: string | null;
}

export interface Version extends VersionSummary {
	checkResult: VersionCheckResult | null;
	/** Auszug aus dem Build-Log; fremder Text, nur anzeigen. */
	logExcerpt: string | null;
}

export interface PreparedUpload {
	versionId: string;
	uploadUrl: string;
	/** Laut Vertrag immer `PUT`. */
	uploadMethod: string;
	expiresAt: string | null;
	/** Header, die der signierte Upload genau so verlangt (`Content-Length` ist mitsigniert). */
	uploadHeaders: Record<string, string>;
}

/** Quellpaket einer Version (`GET …/versions/{id}/source`). */
export interface SourceDownload {
	versionId: string;
	versionNumber: number;
	/** `content` = Inhalts-Version; geliefert wird dann der Code von `codeVersion*`. */
	trigger: string;
	codeVersionId: string;
	codeVersionNumber: number | null;
	sha256: string;
	bytes: number;
	/** Signierte Adresse, kurz gültig; ohne Anmelde-Header abrufen. */
	url: string;
	expiresAt: string | null;
}

export interface ReleaseResult {
	liveVersionId: string;
	/** `true`, wenn der Live-Stand jetzt umgestellt wurde (`release` gesetzt). */
	changed: boolean;
	url: string | null;
	/**
	 * Gesetzt, wenn die Version vor den Rechtstexten gebaut wurde (Core antwortet 202): Nichts ist live gegangen.
	 * Der Core baut denselben Code als neue Version mit den Rechtstexten, und die geht nach dem Build ohne
	 * weitere Bestätigung live. Ohne `release` und ohne `legalRebuild` war die Version schon live.
	 */
	legalRebuild: { versionId: string; number: number | null; message: string | null } | null;
	/**
	 * Hinweise des Servers zum Live-Stand, keine Ablehnung (`MAN-001`: ein Schlüssel mit Daten im CRM fehlt im Code,
	 * ohne `renamedFrom`). Ältere Server senden keine: `[]`.
	 */
	warnings: CheckFinding[];
}

/**
 * Eine Terminbuchung der Seite, wie `GET /websites/{id}/bookings` sie liefert (nur, was die CLI braucht). Je Schlüssel
 * unter `booking` in `dealsystem.config.ts`, den DealSystem aus einer hochgeladenen Version kennt.
 */
export interface WebsiteBooking {
	key: string;
	/** Bezeichnung aus dem Code; fremder Text. */
	label: string | null;
	/** Zugeordnete Terminart (im CRM „Buchungsseite“); `name` ist fremder Text. `null` = keine zugeordnet. */
	eventType: { id: string; name: string; slug: string; isActive: boolean } | null;
	/** Nimmt die Seite unter diesem Schlüssel jetzt Buchungen an? */
	accepting: boolean;
	/**
	 * Grund, wenn nicht: `inactive`, `no_event_type`, `event_type_inactive`, `termine_app_disabled` oder ein Wert, den
	 * diese CLI noch nicht kennt. `null`, wenn sie annimmt.
	 */
	unavailableReason: string | null;
}

/** Workspace und Nutzer hinter dem Token (`GET /api/v1/meta/whoami`). */
export interface WhoAmI {
	workspace: { id: string; name: string };
	/** `null` bei einem API-Schlüssel ohne Nutzer. */
	user: { id: string; name: string | null; email: string | null } | null;
}

export interface DeployApi {
	/** `null`, wenn der Server den Endpunkt noch nicht kennt (älterer Core). */
	whoami(): Promise<WhoAmI | null>;
	/** Gilt die Anmeldung? (Ein älterer Core meldet unbekannte Pfade mit 401 statt 404.) */
	tokenWorks(): Promise<boolean>;
	listWebsites(): Promise<Website[]>;
	createWebsite(input: { name: string; slug: string }): Promise<Website>;
	getWebsite(id: string): Promise<WebsiteDetails>;
	getContent(id: string): Promise<unknown>;
	listVersions(id: string, limit?: number): Promise<VersionSummary[]>;
	prepareUpload(
		id: string,
		input: { sha256: string; bytes: number; message?: string },
	): Promise<PreparedUpload>;
	uploadSource(upload: PreparedUpload, body: Uint8Array): Promise<void>;
	completeUpload(id: string, versionId: string): Promise<Version>;
	getVersion(id: string, versionId: string): Promise<Version>;
	publish(id: string, versionId: string): Promise<ReleaseResult>;
	rollback(id: string, versionId?: string): Promise<ReleaseResult>;
	/** Signierte Download-Adresse des Quellpakets (Recht „Website verwalten“). */
	getSourceDownload(id: string, versionId: string): Promise<SourceDownload>;
	/** Lädt das Quellpaket; bricht ab, sobald mehr als `maxBytes` kommen. */
	downloadSource(source: SourceDownload, maxBytes: number): Promise<Uint8Array>;
	/**
	 * Terminbuchungen der Seite mit Zuordnung und ob sie Buchungen annehmen (`GET /websites/{id}/bookings`, Scope
	 * `website:read`). `null`, wenn die Antwort keine Liste enthält. Ein älterer Core kennt den Pfad nicht (Fehler).
	 */
	listBookings(id: string): Promise<WebsiteBooking[] | null>;
	/** Website-Texte und Bild-Plätze der Seite (`GET /websites/{id}/slots`). */
	listSlots(id: string): Promise<WebsiteSlot[]>;
	/** Foto für einen Bild-Platz, Schritt 1: signierte PUT-Adresse (`POST /websites/{id}/media`). */
	prepareImageUpload(id: string, input: { slotKey: string; bytes: number }): Promise<PreparedImageUpload>;
	/** Lädt das Foto an die signierte Adresse (ohne Authorization-Header). */
	uploadImage(upload: PreparedImageUpload, body: Uint8Array): Promise<void>;
	/** Schritt 2: Foto auf den Bild-Platz setzen (`POST /websites/{id}/media/{uploadId}/complete`). */
	completeImageUpload(
		id: string,
		uploadId: string,
		input: { slotKey: string; alt: string },
	): Promise<WebsiteSlot | null>;
	/** Probe-Einsendung aus `dealsystem dev` (immer `dryRun` im Core). Antwort wird unverändert durchgereicht. */
	devLead(id: string, body: unknown): Promise<{ status: number; body: unknown }>;
	/**
	 * Terminart für `dealsystem dev` mit echten Daten (`GET /websites/{id}/dev/booking/{key}`), vor dem ersten Build
	 * über `eventType` (Slug). Antwort unverändert, in der Form der Site-API.
	 */
	devBooking(id: string, key: string, eventType: string | null, label?: string | null): Promise<RawResponse>;
	/** Freie Zeiten dazu (`…/dev/booking/{key}/slots?from=&to=`). */
	devBookingSlots(
		id: string,
		key: string,
		range: { from: string; to: string; tz?: string },
		eventType: string | null,
	): Promise<RawResponse>;
	/** Passen die Antworten zur Terminart (`POST …/dev/booking/{key}/qualify`)? Schreibt nichts. */
	devBookingQualify(id: string, key: string, body: unknown, eventType: string | null): Promise<RawResponse>;
	/** Testlauf: Einsendung oder Buchung, die nichts anlegt, im CRM festhalten (`POST /websites/{id}/test-runs`). */
	createTestRun(id: string, input: TestRunInput): Promise<RawResponse>;
}

/** Antwort der API ohne Deutung: Status und JSON-Body. */
export interface RawResponse {
	status: number;
	body: unknown;
}

/** Was `dealsystem dev` als Testlauf schickt. `payload` ist der Body der Seite ohne Captcha und Bot-Falle. */
export interface TestRunInput {
	kind: 'lead' | 'booking';
	/** Formular- bzw. Buchungsschlüssel. */
	key: string;
	eventType?: string;
	/**
	 * Formular aus der Konfiguration (Felder wie im Manifest). Der Core nutzt es nur, solange die Seite das Formular
	 * noch nicht kennt (vor dem ersten Hochladen), mit den Standard-Einstellungen eines neuen Formulars.
	 */
	funnel?: { label?: string; fields: unknown[] };
	payload: Record<string, unknown>;
	/**
	 * Echte Bestätigung als „[Test]“-Mail an die Person hinter der Anmeldung (Core #1026). Nur auf ausdrücklichen
	 * Wunsch; ein älterer Core lehnt das Feld mit 422 ab.
	 */
	sendMail?: boolean;
}

/** Endzustände einer Version. */
export const SETTLED_VERSION_STATUSES: ReadonlySet<string> = new Set([
	'ready',
	'rejected',
	'failed',
	'expired',
]);

/** Ein Website-Text oder Bild-Platz, wie `GET /websites/{id}/slots` ihn liefert (nur, was die CLI braucht). */
export interface WebsiteSlot {
	key: string;
	type: string;
	label: string;
	inUse: boolean;
	overridden: boolean;
	mediaId: string | null;
}

export interface PreparedImageUpload {
	uploadId: string;
	url: string;
	method: string;
	headers: Record<string, string>;
	expiresAt: string | null;
}

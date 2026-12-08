// Inhalts-Schnappschuss für `sync`/`dev` und der Abgleich CRM ↔ dealsystem.config.ts.
// Typen erzeugt die CLI nicht: das SDK leitet sie aus `typeof site` ab (`src/dealsystem.d.ts`).

import { scanSlots } from '@dealsystem/site/vite';
import type { FileSet } from '../check/types.js';
import type { SiteConfigData } from './siteConfig.js';

export const CONTENT_FILE = '.dealsystem/content.json';
export const GLOBAL_TYPES_FILE = 'src/dealsystem.d.ts';

/** Feste Datei aus dem SDK-README: macht Formular- und Sammlungs-Schlüssel zu geprüften Typen. */
export const GLOBAL_TYPES_CONTENT = `// src/dealsystem.d.ts — macht funnel- und collection-Schlüssel zu geprüften Typen
import type site from '../dealsystem.config';

declare global {
	interface DealsystemSiteTypes {
		config: typeof site;
	}
}

export {};
`;

/** JSON mit sortierten Schlüsseln und Tabs, Zeilenumbruch am Ende: gleiche Daten → gleiche Bytes. */
export function canonicalJson(value: unknown): string {
	const sort = (v: unknown): unknown => {
		if (Array.isArray(v)) return v.map(sort);
		if (v && typeof v === 'object') {
			return Object.fromEntries(
				Object.keys(v as Record<string, unknown>)
					.sort()
					.map((k) => [k, sort((v as Record<string, unknown>)[k])]),
			);
		}
		return v;
	};
	return `${JSON.stringify(sort(value), null, '\t')}\n`;
}

/** Slot-Schlüssel, die der Code meldet (mit Aliasen), über den Scanner des SDK. Fehlerhafte Dateien zählen nicht. */
export function codeSlotKeys(files: FileSet): Set<string> {
	const keys = new Set<string>();
	for (const { path } of files.list()) {
		if (!path.startsWith('src/') || !path.endsWith('.svelte')) continue;
		try {
			for (const slot of scanSlots(files.readText(path) ?? '', path)) {
				keys.add(slot.key);
				for (const alias of slot.aliases ?? []) keys.add(alias);
			}
		} catch {
			// `check` (QUA-006) meldet den Fehler mit Fundstelle.
		}
	}
	return keys;
}

export interface DriftItem {
	/** `funnel` | `collection` | `slot` */
	kind: 'funnel' | 'collection' | 'slot';
	key: string;
	/** `config_only`, `crm_only`, `inactive` */
	issue: 'config_only' | 'crm_only' | 'inactive';
	message: string;
	fix: string;
}

type Json = Record<string, unknown>;

/** Alte Namen aus `renamedFrom` einer Liste (Formulare, Sammlungen). */
function renamedTargets(items: readonly { key: string; renamedFrom: readonly string[] }[]): {
	olds: Set<string>;
	/** Der alte Name von `key`, den `existing` noch kennt; sonst `null`. */
	oldKeyIn(key: string, existing: { has(k: string): boolean }): string | null;
} {
	const byKey = new Map(items.map((i) => [i.key, i.renamedFrom ?? []]));
	return {
		olds: new Set(items.flatMap((i) => i.renamedFrom ?? [])),
		oldKeyIn: (key, existing) => (byKey.get(key) ?? []).find((old) => existing.has(old)) ?? null,
	};
}
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});

/**
 * Angaben zur Website aus dem Schnappschuss für `sync` (`--json`: `data.site`). Positivliste: `name`, `primaryHost`,
 * `locale`, `salutation` aus `site`; Firmendaten (`company`, `email`, `phone`, `address`) aus `legal`. Die Rechtstexte
 * selbst nicht. Werte unverändert (die Anschrift mit Zeilenumbrüchen); leere oder fehlende sind `null`.
 */
export interface SnapshotSite {
	name: string | null;
	primaryHost: string | null;
	locale: string | null;
	/** Anrede der Besucher; `null`, wenn der Schnappschuss keine nennt. Unbekannte Werte gelten wie im SDK als `sie`. */
	salutation: 'sie' | 'du' | null;
	company: string | null;
	email: string | null;
	phone: string | null;
	address: string | null;
}

export function snapshotSite(snapshot: unknown): SnapshotSite {
	const s = obj(snapshot);
	const site = obj(s.site);
	const legal = obj(s.legal);
	// Unverändert weitergeben (die Anschrift kann Zeilenumbrüche haben); nur leer wird `null`.
	const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
	const salutation = site.salutation;
	return {
		name: text(site.name),
		primaryHost: text(site.primaryHost),
		locale: text(site.locale),
		salutation: salutation === undefined || salutation === null ? null : salutation === 'du' ? 'du' : 'sie',
		company: text(legal.company),
		email: text(legal.email),
		phone: text(legal.phone),
		address: text(legal.address),
	};
}

/** Textzeile zur Anrede für `sync`; `null`, wenn der Schnappschuss keine nennt. */
export function salutationLine(site: SnapshotSite | null): string | null {
	if (!site?.salutation) return null;
	return `Anrede der Website: ${site.salutation === 'du' ? 'du' : 'Sie'}.`;
}

/**
 * Vergleicht den Stand im CRM (Schnappschuss) mit der Konfiguration und den Slots im Code. Ein Schlüssel, den das
 * CRM noch unter altem Namen kennt und den die Konfiguration per `renamedFrom` nennt, ist keine Abweichung: Das CRM
 * zieht Einstellungen und Einträge mit, sobald die Version live ist.
 */
export function compareSnapshot(
	snapshot: unknown,
	config: SiteConfigData,
	slotKeys: Set<string>,
): DriftItem[] {
	const s = obj(snapshot);
	const out: DriftItem[] = [];
	const crmFunnels = new Map<string, boolean>();
	for (const f of Array.isArray(s.funnels) ? s.funnels : []) {
		const key = obj(f).key;
		if (typeof key === 'string') crmFunnels.set(key, obj(f).active !== false);
	}
	const configFunnels = new Set(config.funnels.map((f) => f.key));
	const renamedFunnels = renamedTargets(config.funnels);
	for (const key of [...configFunnels].sort()) {
		const active = crmFunnels.get(key);
		const oldKey = renamedFunnels.oldKeyIn(key, crmFunnels);
		if (active === undefined && oldKey) continue;
		if (active === undefined) {
			out.push({
				kind: 'funnel',
				key,
				issue: 'config_only',
				message: `Das Formular \`${key}\` gibt es in dealsystem.config.ts, im CRM noch nicht.`,
				fix: 'Nichts zu tun: Es entsteht im CRM beim nächsten Build (`npx dealsystem deploy`) mit Standardverhalten.',
			});
		} else if (!active) {
			out.push({
				kind: 'funnel',
				key,
				issue: 'inactive',
				message: `Das Formular \`${key}\` ist im CRM abgeschaltet; Einsendungen werden abgelehnt.`,
				fix: 'Bitte den Inhaber, das Formular im CRM unter „Eigene Website → Formulare“ einzuschalten, oder entferne `<LeadForm>` von der Seite.',
			});
		}
	}
	for (const key of [...crmFunnels.keys()]
		.filter((k) => !configFunnels.has(k) && !renamedFunnels.olds.has(k))
		.sort()) {
		out.push({
			kind: 'funnel',
			key,
			issue: 'crm_only',
			message: `Das Formular \`${key}\` gibt es im CRM, aber nicht in dealsystem.config.ts. Seine Einstellungen und Zuordnungen bleiben im CRM erhalten.`,
			fix: `Wurde es umbenannt, schreib an das neue Formular \`renamedFrom: '${key}'\` (umbenannte Felder ebenso, am Feld): Das CRM zieht Einstellungen und Zuordnungen mit, sobald die Version live ist. Soll die Seite es unter diesem Namen weiter anbieten, lege \`funnels['${key}']\` wieder an. Sonst nichts zu tun.`,
		});
	}

	const crmCollections = new Set(Object.keys(obj(s.collections)));
	const configCollections = new Set(config.collections.map((c) => c.key));
	const renamedCollections = renamedTargets(config.collections);
	for (const key of [...configCollections]
		.filter((k) => !crmCollections.has(k) && !renamedCollections.oldKeyIn(k, crmCollections))
		.sort()) {
		out.push({
			kind: 'collection',
			key,
			issue: 'config_only',
			message: `Die Sammlung \`${key}\` gibt es in dealsystem.config.ts, im CRM nicht.`,
			fix: 'Nach dem nächsten Build (`npx dealsystem deploy`) erscheint sie im CRM unter „Eigene Website → Inhalte“. Dort Einträge anlegen und veröffentlichen.',
		});
	}
	for (const key of [...crmCollections]
		.filter((k) => !configCollections.has(k) && !renamedCollections.olds.has(k))
		.sort()) {
		out.push({
			kind: 'collection',
			key,
			issue: 'crm_only',
			message: `Die Sammlung \`${key}\` gibt es im CRM, aber nicht in dealsystem.config.ts. Ihre Einträge bleiben im CRM erhalten.`,
			fix: `Wurde sie umbenannt, schreib an die neue Sammlung \`renamedFrom: '${key}'\` (umbenannte Felder ebenso, am Feld): Die Einträge ziehen mit, sobald die Version live ist. Soll die Seite sie unter diesem Namen zeigen, lege \`collections['${key}']\` in dealsystem.config.ts an. Sonst nichts zu tun.`,
		});
	}

	for (const key of Object.keys(obj(s.slots))
		.filter((k) => !slotKeys.has(k))
		.sort()) {
		out.push({
			kind: 'slot',
			key,
			issue: 'crm_only',
			message: `Der Text \`${key}\` ist im CRM gepflegt, wird im Code aber nicht verwendet. Er bleibt im CRM erhalten.`,
			fix: `Wurde der Schlüssel umbenannt, gib dem Slot \`renamedFrom="${key}"\`, dann gilt der Text aus dem CRM für den neuen Schlüssel. Sonst nichts zu tun.`,
		});
	}
	return out;
}

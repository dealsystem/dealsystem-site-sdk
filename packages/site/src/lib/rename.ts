// Umbenennen per `renamedFrom`: Der Core zieht die Daten erst um, wenn die Code-Version live geht. Bis dahin (Vorschau,
// lokaler Schnappschuss) liegen Einträge und Felder noch unter dem alten Namen. Das SDK löst sie beim Lesen selbst auf.
import type { CollectionFieldDef, ContentSnapshot, RawCollectionEntry, RenamedFrom } from './types.js';

const MEDIA_TYPES: readonly string[] = ['image', 'gallery', 'file'];

/** `renamedFrom` als Liste: `'a'` → `['a']`, fehlend → `[]`. Nur Zeichenketten. */
export function renamedFromList(value: RenamedFrom | null | undefined): string[] {
	if (typeof value === 'string') return [value];
	if (!Array.isArray(value)) return [];
	return (value as readonly unknown[]).filter((v): v is string => typeof v === 'string');
}

/**
 * Ob ein Formular aktiv ist, laut Schnappschuss: der eigene Schlüssel, sonst der erste frühere (`renamedFrom`), den
 * der Core kennt. Ein Formular, das der Core noch gar nicht kennt (erster Build), ist aktiv.
 */
export function funnelActive(
	funnels: ContentSnapshot['funnels'],
	key: string,
	renamedFrom?: RenamedFrom,
): boolean {
	for (const candidate of [key, ...renamedFromList(renamedFrom)]) {
		const hit = funnels.find((funnel) => funnel.key === candidate);
		if (hit) return hit.active;
	}
	return true;
}

function isEmpty(value: unknown): boolean {
	return value === undefined || value === null || (Array.isArray(value) && value.length === 0);
}

/** Einträge mit Feldern unter altem Namen: Wert unter dem neuen Namen, wenn der fehlt. */
function renameFields(entry: RawCollectionEntry, fields: readonly CollectionFieldDef[]): RawCollectionEntry {
	let data = entry.data;
	let media = entry.media;
	for (const field of fields) {
		const isMedia = MEDIA_TYPES.includes(field.type);
		const bucket: Record<string, unknown> = isMedia ? media : data;
		if (!isEmpty(bucket[field.name])) continue;
		const from = renamedFromList(field.renamedFrom).find((old) => !isEmpty(bucket[old]));
		if (from === undefined) continue;
		const { [from]: value, ...rest } = bucket;
		if (isMedia) media = { ...rest, [field.name]: value } as RawCollectionEntry['media'];
		else data = { ...rest, [field.name]: value };
	}
	return data === entry.data && media === entry.media ? entry : { ...entry, data, media };
}

/**
 * Einträge einer Sammlung aus dem Schnappschuss, mit aufgelösten Umbenennungen: Liegen unter dem Schlüssel keine
 * Einträge, aber unter einem früheren (`renamedFrom`), gelten diese. Felder unter einem früheren Namen erscheinen
 * unter dem neuen, solange der neue leer ist.
 */
export function collectionEntriesOf(
	collections: ContentSnapshot['collections'],
	key: string,
	def: { readonly renamedFrom?: RenamedFrom; readonly fields: readonly CollectionFieldDef[] } | undefined,
): RawCollectionEntry[] {
	let entries = collections[key]?.entries ?? [];
	if (entries.length === 0) {
		for (const old of renamedFromList(def?.renamedFrom)) {
			const found = collections[old]?.entries ?? [];
			if (found.length > 0) {
				entries = found;
				break;
			}
		}
	}
	const fields = def?.fields ?? [];
	if (!fields.some((field) => renamedFromList(field.renamedFrom).length > 0)) return entries;
	return entries.map((entry) => renameFields(entry, fields));
}

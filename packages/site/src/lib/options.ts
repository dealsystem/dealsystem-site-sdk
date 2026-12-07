// Auswahlwerte von `select` und `multiselect`: Kurzform (`'Wohnung'`) oder Objekt (`{ value, label }`). Eine
// Stelle, die beides liest; Formular, Manifest, Prüfung und Anzeige nutzen sie.
import type { FieldOption, FieldOptionObject } from './types.js';

/** `value` der Objektform: Kleinbuchstaben, Ziffern, `_` und `-`, höchstens 64 Zeichen (wie im Core). */
export const OPTION_VALUE_PATTERN = /^[a-z0-9_-]{1,64}$/;
/** Länge einer Beschriftung (auch der Kurzform, sie ist zugleich Beschriftung). */
export const OPTION_LABEL_MAX_LENGTH = 200;
/** Höchstzahl der Auswahlwerte je Feld (mehr übernimmt der Core nicht). */
export const MAX_OPTIONS = 100;

/**
 * Vereinheitlicht die Auswahlwerte eines Feldes zu `{ value, label }`. Die Kurzform wird zu `value = label`.
 * Unbrauchbare Einträge fallen weg (die Prüfung von `dealsystem.config.ts` meldet sie).
 *
 * @example
 * normalizeOptions(['Wohnung', { value: 'haus', label: 'Haus' }]);
 * // [{ value: 'Wohnung', label: 'Wohnung' }, { value: 'haus', label: 'Haus' }]
 */
export function normalizeOptions(options: readonly FieldOption[] | null | undefined): FieldOptionObject[] {
	if (!Array.isArray(options)) return [];
	const out: FieldOptionObject[] = [];
	for (const option of options as readonly unknown[]) {
		if (typeof option === 'string') out.push({ value: option, label: option });
		else if (
			typeof option === 'object' &&
			option !== null &&
			typeof (option as { value?: unknown }).value === 'string' &&
			typeof (option as { label?: unknown }).label === 'string'
		) {
			const { value, label } = option as FieldOptionObject;
			out.push({ value, label });
		}
	}
	return out;
}

/**
 * Beschriftung eines Auswahlwerts, z. B. für einen Status aus dem CMS. Gespeichert ist immer `value`; angezeigt wird
 * `label`. Ein Wert, den das Feld nicht (mehr) kennt, kommt unverändert zurück.
 *
 * @example
 * import site from '../../dealsystem.config';
 * const status = site.collections.objekte.fields.find((f) => f.name === 'status');
 * optionLabel(status, objekt.data.status); // 'Verfügbar' für 'verfuegbar'
 */
export function optionLabel(
	field: { readonly options?: readonly FieldOption[] } | null | undefined,
	value: string,
): string {
	return normalizeOptions(field?.options).find((option) => option.value === value)?.label ?? value;
}

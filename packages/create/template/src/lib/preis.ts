// Preise stehen im CRM als Zahl (Feldtyp `number`), damit sich danach sortieren und filtern lässt.
// Einheit und Tausenderpunkte setzt erst die Ausgabe: 320000 → „320.000 €“.

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/**
 * Preis zum Anzeigen; leer, wenn keiner eingetragen ist. Ein Text kommt unverändert zurück: Wird ein Feld mit
 * Einträgen von `text` auf `number` umgestellt, bleibt der gespeicherte Text, bis der Eintrag im CRM neu
 * gespeichert wird.
 */
export function preisText(preis: number | string | null | undefined): string {
	if (typeof preis === 'string') return preis.trim();
	return typeof preis === 'number' && Number.isFinite(preis) ? euro.format(preis) : '';
}

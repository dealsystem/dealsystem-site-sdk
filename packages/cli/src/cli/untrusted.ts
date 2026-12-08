// Fremder Text vom Server (Anlass einer Version, Nachricht, Build-Log): Steuerzeichen und Farbcodes raus, bevor er
// im Terminal steht. Sie könnten die Anzeige verstellen oder Text verstecken.

/**
 * Escape-Folgen: CSI (`ESC [` oder das 8-Bit-`\u009b`, z. B. Farben), OSC (`ESC ]` … bis BEL oder `ESC \`) und
 * sonstige `ESC`-Folgen aus einem Zeichen.
 */
export const ANSI_ESCAPE =
	// eslint-disable-next-line no-control-regex -- genau diese Zeichen sollen raus
	/(?:\u001b\[|\u009b)[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[@-_]/g;
/** Übrige Steuerzeichen C0 und C1 außer Tabulator und Zeilenumbruch. */
// eslint-disable-next-line no-control-regex -- genau diese Zeichen sollen raus
export const CONTROL_CHARS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/** Mehrzeiliger fremder Text: Escape-Folgen und Steuerzeichen raus, Zeilenumbrüche bleiben. */
export function stripControl(text: string): string {
	return text.replace(ANSI_ESCAPE, '').replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '');
}

/** Fremder Text für eine Zeile: wie `stripControl`, Leerraum zusammengefasst, höchstens `max` Zeichen. */
export function oneLine(text: string, max = 200): string {
	return stripControl(text).replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Odpověď OCR, která říká jen „na straně nic není“ (model to občas napíše
 * větou místo prázdné odpovědi) – taková strana se bere jako bez textu.
 */
export const NO_TEXT_PATTERN = "(žádn[ýé]\\s+(čiteln[ýé]\\s+)?text|prázdn[áé]\\s+stran|není\\s+čiteln|nelze\\s+přečíst|\\[prázdná\\])";

const NO_TEXT_RE = new RegExp(NO_TEXT_PATTERN, "i");

export function isNoTextAnswer(text: string) {
  const t = text.trim();
  return !t || (t.length < 200 && NO_TEXT_RE.test(t));
}

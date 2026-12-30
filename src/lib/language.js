// Tells Spanish from English by common words, because feeds do not mark the language of each article.

/** A pattern for whole words. Unlike \b, it treats accented letters as letters. */
export const wholeWords = (words, flags = 'i') => new RegExp(`(?<![\\p{L}\\d])(?:${words})(?![\\p{L}\\d])`, `${flags}u`);

// Lower case only for short words. "El Salvador", "Los Angeles" and "De la Rosa" are names, not Spanish text.
const SPANISH = wholeWords(`el|la|los|las|del|de|en|una?|unos|unas|por|para|con|que|y|e|se|su|sus|al|más|sin|entre|sobre|tras|contra|según|desde|hasta|pero|ante|bajo|hacia|es|son|fue|han|hay|esta|este|estos|estas|qué|cómo|años?|personas?|país(?:es)?
  |deja|dice|dicen|dijo|afirma|afirman|asegura|niega|niegan|denuncia|anuncia|advierte|confirma|muert[oa]s?|fallecid[oa]s?|heridos?|detenidos?|desplazados?|víctimas?|gobierno|presidente|ataques?|guerra|protestas?|policía|ministro|ejército|tropas?|frontera|aranceles|alza|cientos|decenas|millones|evacuar|evacúan|\\p{L}+ci(?:ón|ones)
  |[Tt]erremoto|[Ss]ismo|[Ii]nundaciones|[Ii]ncendios?|[Hh]urac[áa]n|[Tt]ormenta|[Ss]anciones|[Ee]lecciones|[Pp]rotestas|[Gg]uerra|[Aa]taques?|[Tt]regua|[Aa]ranceles|[Cc]risis|[Tt]ensión`.replace(/\s+/g, ''), 'g');
const ENGLISH = wholeWords('the|of|in|to|and|an?|on|for|as|is|are|was|after|with|at|by|from|over|its?|says?|said|has|have', 'gi');
// Portuguese, French and Italian share many short words with Spanish. These they do not share.
const OTHER = wholeWords('não|uma|em|pelo|pela|foi|ao|governo|les|des|du|une|et|est|dans|pour|sur|avec|aux?|il|di|che|gli|della|nel|sono');

export function isSpanish(text) {
  const start = text.slice(0, 400);
  if (OTHER.test(start)) return false;
  const spanish = start.match(SPANISH)?.length ?? 0;
  return /[¿¡]/.test(start) || (spanish >= 2 && spanish > (start.match(ENGLISH)?.length ?? 0));
}

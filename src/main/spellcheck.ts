import type { Session } from 'electron';

/** The languages the editor of a note checks together, each with the variant preferred. */
const wantedLanguages = [
  { preferred: 'de-DE', language: 'de' },
  { preferred: 'en-US', language: 'en' },
] as const;

/**
 * Lets the session check the spelling with the system's spellchecker, or not, and in German and
 * English at once. The session decides for all of its pages: only the editor of a note allows the
 * check in the page (`spellcheck`), so turning it off and on works at once, without the page
 * knowing of it.
 */
export function startSpellcheck(session: Session, on: boolean): void {
  session.setSpellCheckerEnabled(on);
  // macOS detects the language of each text itself and takes no languages.
  if (process.platform === 'darwin') return;
  const languages = spellcheckLanguagesOf(session.availableSpellCheckerLanguages);
  // The session refuses languages the system cannot check; without German or English it keeps
  // the language of the system.
  if (languages.length > 0) session.setSpellCheckerLanguages(languages);
}

/** Of the languages the system can check, German and English: the preferred variant, or another. */
function spellcheckLanguagesOf(available: readonly string[]): string[] {
  return wantedLanguages.flatMap(({ preferred, language }) => {
    const variant =
      available.find((code) => code === preferred) ??
      available.find((code) => code === language || code.startsWith(`${language}-`));
    return variant === undefined ? [] : [variant];
  });
}

// Output languages: what the user can pick, how the run tells Claude, what the
// exercise view says in that language, and a cheap check that the files came
// back in it. The pack's language decides all four; the app's own UI stays
// English like Dash, Lingo and Flashcards.

export type Lang = {
  code: string; // BCP 47, as written into request.json
  name: string; // in its own language, shown in pickers and sent to Claude
  base: Base;
  /** One sentence in the language itself, first line of the prompt. */
  instruction: string;
};
export type Base = 'de' | 'en' | 'fr' | 'it' | 'es';

export const LANGUAGES: Lang[] = [
  { code: 'de-CH', name: 'Deutsch (Schweiz)', base: 'de', instruction: 'Schreibe alle Dateien auf Deutsch, in Schweizer Rechtschreibung: immer «ss», nie «ß»; Zahlen wie 1\'000 und CHF 18\'000.' },
  { code: 'de-DE', name: 'Deutsch (Deutschland)', base: 'de', instruction: 'Schreibe alle Dateien auf Deutsch (deutsche Rechtschreibung mit «ß»).' },
  { code: 'en-GB', name: 'English (UK)', base: 'en', instruction: 'Write every file in British English.' },
  { code: 'en-US', name: 'English (US)', base: 'en', instruction: 'Write every file in American English.' },
  { code: 'fr-CH', name: 'Français (Suisse)', base: 'fr', instruction: 'Rédige tous les fichiers en français (usage suisse : 1\'000, CHF 18\'000).' },
  { code: 'it-CH', name: 'Italiano (Svizzera)', base: 'it', instruction: 'Scrivi tutti i file in italiano (uso svizzero: 1\'000, CHF 18\'000).' },
  { code: 'es', name: 'Español', base: 'es', instruction: 'Escribe todos los archivos en español.' },
];

export const AUTO = { code: 'auto', name: 'Same as the materials' } as const;

export const langByCode = (code: string): Lang | undefined =>
  LANGUAGES.find((l) => l.code === code) ?? LANGUAGES.find((l) => l.base === code.slice(0, 2));

/**
 * The language lines the runner puts at the top of the prompt and into
 * --append-system-prompt (so they survive compaction). Said in English and in
 * the language itself: the instruction is unmissable either way.
 */
export function languageDirective(code: string, termsCode: string | null): string {
  const terms = termsCode ? langByCode(termsCode) : undefined;
  if (code === 'auto') {
    return [
      'OUTPUT LANGUAGE: the language most of the course materials are written in (the learning objectives decide a tie).',
      'Detect it first, write its code into out/result.json → language, and write every file in it.',
      terms ? `Add technical terms in ${terms.name} as {{term}} (see the skill).` : 'No second language for terms.',
    ].join('\n');
  }
  const l = langByCode(code);
  const name = l?.name ?? code;
  return [
    `OUTPUT LANGUAGE: ${name} [${code}]. Every file you write (guide, exercises, glossary, coverage texts, result) is in ${name}, even where the sources are in another language.`,
    l?.instruction ?? '',
    terms ? `Technical terms additionally in ${terms.name} [${terms.code}] as {{term}}, never whole sentences.` : 'No second language for terms: do not write {{…}}.',
  ]
    .filter(Boolean)
    .join('\n');
}

// ------------------------------------------------------------ exercise UI words

export type UiWords = {
  check: string; showSolution: string; hideSolution: string; reset: string; resetAll: string;
  correctOf: (got: number, max: number) => string; points: (n: number) => string;
  choose: string; yourAnswer: string; model: string; selfGrade: string;
  selfRight: string; selfPartly: string; selfWrong: string; explanation: string;
  true: string; false: string; examTip: string; formula: string; checklist: string;
  score: (got: number, max: number, done: number, all: number) => string;
  onlyMistakes: string; rubric: string;
  /** The second click of "Reset all" in the exported HTML. */
  resetSure: string;
  /** In the names of exported files. */
  guideName: string; exercisesName: string;
  /** In the overlay: on to the next question, and some more of them. */
  next: string; newRound: string;
  /** Only in the app: opens the chat about the exercise. */
  ask: string;
  /** The exported HTML, where a viewer runs no script (a phone's preview). */
  noScript: string;
};

const de: UiWords = {
  check: 'Prüfen', showSolution: 'Lösung anzeigen', hideSolution: 'Lösung ausblenden', reset: 'Zurücksetzen', resetAll: 'Alles zurücksetzen',
  correctOf: (g, m) => `${g} / ${m} richtig`, points: (n) => (n === 1 ? '1 Punkt' : `${n} Punkte`),
  choose: '– wählen –', yourAnswer: 'Deine Antwort …', model: 'Musterlösung', selfGrade: 'Selbstbewertung:',
  selfRight: 'richtig (2)', selfPartly: 'teilweise (1)', selfWrong: 'falsch (0)', explanation: 'Erklärung',
  true: 'R', false: 'F', examTip: 'Prüfungstipp', formula: 'Formel', checklist: 'Kann ich …',
  score: (g, m, d, a) => `${g} / ${m} Punkte · ${d}/${a} Aufgaben geprüft`, onlyMistakes: 'Nur Fehler', rubric: 'Eine volle Antwort enthält',
  resetSure: 'Wirklich alles? Nochmals klicken', guideName: 'Lerndoku', exercisesName: 'Übungen',
  next: 'Weiter', newRound: 'Neue Runde', ask: 'Claude fragen',
  noScript: 'Hier kannst du nur die Lösungen anschauen. Zum Prüfen öffne die Datei in einem Browser (Safari, Chrome …).',
};
const en: UiWords = {
  check: 'Check', showSolution: 'Show solution', hideSolution: 'Hide solution', reset: 'Reset', resetAll: 'Reset all',
  correctOf: (g, m) => `${g} / ${m} correct`, points: (n) => (n === 1 ? '1 point' : `${n} points`),
  choose: '– choose –', yourAnswer: 'Your answer …', model: 'Model answer', selfGrade: 'Grade yourself:',
  selfRight: 'right (2)', selfPartly: 'partly (1)', selfWrong: 'wrong (0)', explanation: 'Explanation',
  true: 'T', false: 'F', examTip: 'Exam tip', formula: 'Formula', checklist: 'Can I …',
  score: (g, m, d, a) => `${g} / ${m} points · ${d}/${a} exercises checked`, onlyMistakes: 'Mistakes only', rubric: 'A full answer contains',
  resetSure: 'Really all? Click again', guideName: 'Study guide', exercisesName: 'Exercises',
  next: 'Next', newRound: 'New round', ask: 'Ask Claude',
  noScript: 'This viewer only shows the solutions. To check your answers, open the file in a browser (Safari, Chrome …).',
};
const fr: UiWords = {
  check: 'Vérifier', showSolution: 'Afficher la solution', hideSolution: 'Masquer la solution', reset: 'Réinitialiser', resetAll: 'Tout réinitialiser',
  correctOf: (g, m) => `${g} / ${m} juste`, points: (n) => (n === 1 ? '1 point' : `${n} points`),
  choose: '– choisir –', yourAnswer: 'Ta réponse …', model: 'Corrigé', selfGrade: 'Auto-évaluation :',
  selfRight: 'juste (2)', selfPartly: 'en partie (1)', selfWrong: 'faux (0)', explanation: 'Explication',
  true: 'V', false: 'F', examTip: 'Conseil pour l’examen', formula: 'Formule', checklist: 'Est-ce que je sais …',
  score: (g, m, d, a) => `${g} / ${m} points · ${d}/${a} exercices vérifiés`, onlyMistakes: 'Erreurs seulement', rubric: 'Une réponse complète contient',
  resetSure: 'Vraiment tout ? Clique encore', guideName: 'Guide d’étude', exercisesName: 'Exercices',
  next: 'Suivant', newRound: 'Nouvelle série', ask: 'Demander à Claude',
  noScript: 'Ici, tu peux seulement voir les solutions. Pour vérifier tes réponses, ouvre le fichier dans un navigateur (Safari, Chrome …).',
};
const it: UiWords = {
  check: 'Verifica', showSolution: 'Mostra soluzione', hideSolution: 'Nascondi soluzione', reset: 'Azzera', resetAll: 'Azzera tutto',
  correctOf: (g, m) => `${g} / ${m} giuste`, points: (n) => (n === 1 ? '1 punto' : `${n} punti`),
  choose: '– scegli –', yourAnswer: 'La tua risposta …', model: 'Soluzione modello', selfGrade: 'Autovalutazione:',
  selfRight: 'giusto (2)', selfPartly: 'in parte (1)', selfWrong: 'sbagliato (0)', explanation: 'Spiegazione',
  true: 'V', false: 'F', examTip: 'Consiglio per l’esame', formula: 'Formula', checklist: 'So …',
  score: (g, m, d, a) => `${g} / ${m} punti · ${d}/${a} esercizi verificati`, onlyMistakes: 'Solo errori', rubric: 'Una risposta completa contiene',
  resetSure: 'Davvero tutto? Clicca ancora', guideName: 'Guida di studio', exercisesName: 'Esercizi',
  next: 'Avanti', newRound: 'Nuova serie', ask: 'Chiedi a Claude',
  noScript: 'Qui puoi solo vedere le soluzioni. Per verificare le risposte, apri il file in un browser (Safari, Chrome …).',
};
const es: UiWords = {
  check: 'Comprobar', showSolution: 'Ver solución', hideSolution: 'Ocultar solución', reset: 'Reiniciar', resetAll: 'Reiniciar todo',
  correctOf: (g, m) => `${g} / ${m} correctas`, points: (n) => (n === 1 ? '1 punto' : `${n} puntos`),
  choose: '– elegir –', yourAnswer: 'Tu respuesta …', model: 'Respuesta modelo', selfGrade: 'Autoevaluación:',
  selfRight: 'bien (2)', selfPartly: 'en parte (1)', selfWrong: 'mal (0)', explanation: 'Explicación',
  true: 'V', false: 'F', examTip: 'Consejo para el examen', formula: 'Fórmula', checklist: '¿Sé …',
  score: (g, m, d, a) => `${g} / ${m} puntos · ${d}/${a} ejercicios comprobados`, onlyMistakes: 'Solo errores', rubric: 'Una respuesta completa contiene',
  resetSure: '¿Seguro? Haz clic otra vez', guideName: 'Guía de estudio', exercisesName: 'Ejercicios',
  next: 'Siguiente', newRound: 'Nueva ronda', ask: 'Preguntar a Claude',
  noScript: 'Aquí solo puedes ver las soluciones. Para comprobar tus respuestas, abre el archivo en un navegador (Safari, Chrome …).',
};
const WORDS: Record<Base, UiWords> = { de, en, fr, it, es };

/** The pack's language; what Claude wrote in settles "auto". */
export function settledLanguage(language: string, exercises: { language: string } | null): string {
  return language === 'auto' ? (exercises?.language ?? 'auto') : language;
}

/** A language as a request has it. */
export const languageRefOf = (code: string) => ({
  code,
  name: code === AUTO.code ? AUTO.name : (langByCode(code)?.name ?? code),
});

/** The exercise view's words for a pack's language; English for anything unknown. */
export const uiWords = (code: string): UiWords => WORDS[(code.slice(0, 2) as Base)] ?? en;

// ------------------------------------------------------------- language check

const STOP: Record<Base, string[]> = {
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'mit', 'ein', 'eine', 'den', 'von', 'zu', 'auf', 'für', 'wird', 'bei', 'oder', 'wenn', 'auch', 'sich'],
  en: ['the', 'and', 'is', 'of', 'to', 'a', 'in', 'that', 'it', 'for', 'with', 'are', 'on', 'be', 'or', 'by', 'this', 'not', 'if', 'you'],
  fr: ['le', 'la', 'les', 'et', 'est', 'des', 'une', 'un', 'du', 'en', 'que', 'qui', 'pour', 'dans', 'pas', 'sur', 'au', 'par', 'avec', 'ou'],
  it: ['il', 'la', 'che', 'di', 'e', 'non', 'per', 'una', 'un', 'del', 'della', 'sono', 'con', 'si', 'le', 'gli', 'da', 'nel', 'alla', 'anche'],
  es: ['el', 'la', 'de', 'que', 'y', 'en', 'los', 'las', 'por', 'una', 'un', 'con', 'para', 'es', 'no', 'del', 'se', 'al', 'lo', 'como'],
};

export type Detection = { base: Base | null; share: number; scores: Record<Base, number>; eszett: number; words: number };

/**
 * Which language a text is mostly in, by stop-word counts. Good enough to tell
 * German from English at paragraph length; not a general detector. `share` is
 * the winner's part of all stop-word hits (0–1). `eszett` counts "ß" (a de-CH
 * file must have none).
 */
export function detectLanguage(text: string): Detection {
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  const scores = { de: 0, en: 0, fr: 0, it: 0, es: 0 } as Record<Base, number>;
  const sets = Object.fromEntries(Object.entries(STOP).map(([k, v]) => [k, new Set(v)])) as Record<Base, Set<string>>;
  for (const w of words) for (const b of Object.keys(sets) as Base[]) if (sets[b].has(w)) scores[b]++;
  const sum = Object.values(scores).reduce((a, b) => a + b, 0);
  const best = (Object.keys(scores) as Base[]).sort((a, b) => scores[b] - scores[a])[0];
  return {
    base: sum >= 8 ? best : null,
    share: sum ? scores[best] / sum : 0,
    scores,
    eszett: (text.match(/ß/g) ?? []).length,
    words: words.length,
  };
}

/** Problems with a text that should be in `code`; empty when it looks right. */
export function languageProblems(where: string, text: string, code: string): string[] {
  const want = langByCode(code)?.base;
  if (!want) return [];
  const d = detectLanguage(text);
  const out: string[] = [];
  if (d.base && d.base !== want && d.share > 0.45)
    out.push(`${where} reads as "${d.base}" but must be ${langByCode(code)?.name} [${code}]. Rewrite it in ${langByCode(code)?.name}.`);
  if (code === 'de-CH' && d.eszett > 0) out.push(`${where} contains "ß" ${d.eszett}×: Swiss spelling uses "ss".`);
  return out;
}

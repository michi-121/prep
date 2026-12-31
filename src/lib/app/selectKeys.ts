// While a dropdown is open its keys are its own: Escape closes the list and not
// the overlay behind it, arrows and letters choose in it. The focus is then on
// an <option>, so checks for "is a field focused" would miss it. The browser
// still acts on the key. The same file in Flashcards and Prep.

export function keepSelectKeys(): void {
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.target instanceof HTMLOptionElement) e.stopImmediatePropagation();
    },
    true,
  );
}

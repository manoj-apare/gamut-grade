/**
 * theme.ts — dark/light theme toggle.
 *
 * On module load, reads the saved preference from localStorage and applies it
 * to `document.documentElement` immediately so the correct theme is in place
 * before any rendering occurs (Requirement 12.4). The inline script in
 * index.html provides the same guard for the very first paint before this
 * module is parsed; having both ensures correctness regardless of load order.
 *
 * Exports `init(button)` to bind a native <button> as the toggle control
 * (Requirement 12.3). The button label reflects the theme we will switch
 * *to* (e.g. "Light mode" when dark is active).
 *
 * If no saved preference exists in localStorage the attribute is left unset
 * so `prefers-color-scheme` governs (Requirement 12.2).
 */

const STORAGE_KEY = 'gamut-grade-theme';
const THEMES = ['dark', 'light'] as const;
type Theme = (typeof THEMES)[number];

// ---------------------------------------------------------------------------
// Module-load side-effect: apply saved theme immediately (Requirement 12.4)
// ---------------------------------------------------------------------------

(function applyStoredTheme(): void {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      document.documentElement.setAttribute('data-theme', saved);
    }
    // No saved preference → leave the attribute unset (prefers-color-scheme governs).
  } catch {
    // localStorage unavailable — carry on without it.
  }
})();

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Return the currently active theme, inferred from the data-theme attribute
 *  or from prefers-color-scheme when no attribute is set (Requirement 12.2). */
function currentTheme(): Theme {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark' || attr === 'light') return attr;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** Apply `theme` to the document and persist it (Requirement 12.3). */
function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // localStorage unavailable — carry on without persisting.
  }
}

/** Update the button label to reflect the theme we will switch *to* next. */
function updateLabel(btn: HTMLButtonElement, activeTheme: Theme): void {
  btn.textContent = activeTheme === 'dark' ? 'Light mode' : 'Dark mode';
  btn.setAttribute('aria-label', `Switch to ${activeTheme === 'dark' ? 'light' : 'dark'} theme`);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Bind a native <button> as the theme toggle control (Requirement 12.3).
 *
 * Sets the initial label to reflect the already-active theme, then toggles
 * between "dark" and "light" on each click, persisting the choice to
 * localStorage.
 *
 * @param button  A native HTMLButtonElement rendered into the page.
 */
export function init(button: HTMLButtonElement): void {
  // Set the initial label based on the already-applied theme.
  updateLabel(button, currentTheme());

  button.addEventListener('click', () => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    updateLabel(button, next);
  });
}

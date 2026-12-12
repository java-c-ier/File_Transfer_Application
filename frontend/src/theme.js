const KEY = 'theme';
const DARK_BAR = '#161616';
const LIGHT_BAR = '#fafafa';

const stored = () => {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
};

const prefersLight = () => window.matchMedia?.('(prefers-color-scheme: light)');

export function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? LIGHT_BAR : DARK_BAR);
}

export function toggleTheme() {
  const next = currentTheme() === 'light' ? 'dark' : 'light';
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Storage is blocked (private window): the choice lasts for this visit only.
  }
  applyTheme(next);
  return next;
}

// Until someone picks a mode, follow the device. index.html normally applies it before first paint.
export function initTheme() {
  applyTheme(stored() ?? (prefersLight()?.matches ? 'light' : 'dark'));
  prefersLight()?.addEventListener?.('change', (e) => {
    if (!stored()) applyTheme(e.matches ? 'light' : 'dark');
  });
}

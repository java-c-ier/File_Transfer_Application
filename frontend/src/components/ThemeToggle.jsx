import { useState } from 'react';
import { currentTheme, toggleTheme } from '../theme';

// The icon shows the mode you will switch to, which is what the button does.
export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useState(currentTheme);
  const next = theme === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      className={`btn btn-ghost theme-toggle ${className}`.trim()}
      onClick={() => setTheme(toggleTheme())}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
    >
      <span className="material-icons-round" aria-hidden="true">{next === 'light' ? 'light_mode' : 'dark_mode'}</span>
    </button>
  );
}

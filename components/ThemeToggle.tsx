'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export default function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));

    // Follow the OS theme live as long as the user hasn't picked one explicitly.
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      if (localStorage.getItem('sp:theme')) {
        return;
      }
      document.documentElement.classList.toggle('dark', e.matches);
      setDark(e.matches);
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('sp:theme', next ? 'dark' : 'light');
  };

  return (
    <button
      type="button"
      onClick={toggle}
      className="flex items-center gap-1.5 text-xs text-slate-500 transition-colors hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
    >
      {dark ? <Sun className="h-3.5 w-3.5 text-indigo-500" /> : <Moon className="h-3.5 w-3.5 text-indigo-500" />}
      {dark ? 'Light mode' : 'Dark mode'}
    </button>
  );
}

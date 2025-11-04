'use client';
import { useEffect, useState } from 'react';

export default function ThemeToggle(){
  const [theme, setTheme] = useState('theme-mint');
  useEffect(() => {
    const saved = localStorage.getItem('theme') || 'theme-mint';
    setTheme(saved);
    document.documentElement.classList.remove('theme-mint','theme-earth');
    document.documentElement.classList.add(saved);
  }, []);
  const flip = () => {
    const next = theme === 'theme-mint' ? 'theme-earth' : 'theme-mint';
    setTheme(next);
    localStorage.setItem('theme', next);
    document.documentElement.classList.remove('theme-mint','theme-earth');
    document.documentElement.classList.add(next);
  };
  return (
    <button onClick={flip} className='nav-link' aria-label='Toggle theme'>
      {theme === 'theme-mint' ? 'Mint •' : 'Earth •'}
    </button>
  );
}

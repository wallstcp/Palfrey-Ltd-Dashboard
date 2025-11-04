'use client';

import { useEffect, useId, useRef, useState } from 'react';

export default function ContextHelp({ title = 'Details', children }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function handleClick(event) {
      if (!ref.current) return;
      if (ref.current.contains(event.target)) return;
      setOpen(false);
    }
    function handleKey(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <span className='context-help' ref={ref}>
      <button
        type='button'
        className='context-help__trigger'
        aria-haspopup='dialog'
        aria-expanded={open ? 'true' : 'false'}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((prev) => !prev)}
      >
        ?
      </button>
      {open && (
        <div className='context-help__panel' id={id} role='dialog' aria-label={title}>
          <div className='context-help__title'>{title}</div>
          <div className='context-help__body'>{children}</div>
        </div>
      )}
    </span>
  );
}

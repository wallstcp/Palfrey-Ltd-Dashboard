'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useFeedController } from '../FeedStatusContext';
import { pushToast } from '../Toast';

let openExternal;
let toggleExternal;

export function openCommandPalette() {
  openExternal?.(true);
}

export function toggleCommandPalette() {
  toggleExternal?.();
}

function matchCommand(command, query) {
  if (!query) return true;
  const needle = query.toLowerCase();
  return (
    command.label.toLowerCase().includes(needle) ||
    (command.description && command.description.toLowerCase().includes(needle))
  );
}

export default function CommandPalette({ navItems }) {
  const router = useRouter();
  const { triggerRefresh, toggleAuto, autoMode } = useFeedController();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    function handleKey(e) {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (key === 'escape') {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 16);
    } else {
      setQuery('');
    }
  }, [open]);

  const commands = useMemo(() => {
    const base = navItems.map((item) => ({
      type: 'nav',
      key: item.href,
      label: item.label,
      description: item.meta,
      perform: () => {
        router.push(item.href);
        setOpen(false);
      },
    }));
    base.push(
      {
        type: 'action',
        key: 'refresh',
        label: 'Trigger manual refresh',
        description: 'Request immediate data sync',
        perform: () => {
          triggerRefresh();
          pushToast('Manual refresh triggered', 'info');
          setOpen(false);
        },
      },
      {
        type: 'action',
        key: 'toggle-auto',
        label: autoMode ? 'Switch to manual mode' : 'Switch to auto mode',
        description: 'Toggle auto data polling',
        perform: () => {
          toggleAuto();
          pushToast(`Auto mode ${autoMode ? 'disabled' : 'enabled'}`, 'info');
          setOpen(false);
        },
      },
    );
    return base;
  }, [navItems, router, triggerRefresh, toggleAuto, autoMode]);

  useEffect(() => {
    openExternal = (value) => setOpen(Boolean(value));
    toggleExternal = () => setOpen((prev) => !prev);
    return () => {
      openExternal = undefined;
      toggleExternal = undefined;
    };
  }, []);

  const filtered = commands.filter((cmd) => matchCommand(cmd, query));

  const handleSubmit = useCallback(
    (cmd) => {
      if (!cmd) return;
      cmd.perform();
    },
    [],
  );

  if (typeof document === 'undefined') return null;
  if (!open) return null;

  return createPortal(
    <div className='cmd-root' role='dialog' aria-modal='true'>
      <div className='cmd-backdrop' onClick={() => setOpen(false)} />
      <div className='cmd-panel'>
        <div className='cmd-search'>
          <span className='cmd-shortcut'>⌘K</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Jump to page or run a command'
            aria-label='Command palette'
          />
          {query && (
            <button type='button' className='cmd-clear' onClick={() => setQuery('')}>
              ×
            </button>
          )}
        </div>
        <div className='cmd-results' role='listbox'>
          {filtered.length === 0 ? (
            <div className='cmd-empty'>No matches</div>
          ) : (
            filtered.map((cmd) => (
              <button
                key={cmd.key}
                type='button'
                className='cmd-item'
                onClick={() => handleSubmit(cmd)}
              >
                <div className='cmd-item__label'>{cmd.label}</div>
                {cmd.description && <div className='cmd-item__desc'>{cmd.description}</div>}
                <span className='cmd-item__type'>{cmd.type === 'nav' ? 'Go' : 'Action'}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

'use client';

import { useEffect, useState } from 'react';

let pushExternal;

const KIND_DEFAULTS = {
  info: { title: 'Update', icon: '⟁' },
  success: { title: 'Success', icon: '✓' },
  warning: { title: 'Warning', icon: '!' },
  error: { title: 'Error', icon: '⚠' },
};

function normalizePayload(message, kind) {
  if (message && typeof message === 'object' && !Array.isArray(message)) {
    const payload = { ...message };
    payload.kind = payload.kind || kind || 'info';
    const defaults = KIND_DEFAULTS[payload.kind] ?? KIND_DEFAULTS.info;
    payload.title = payload.title || defaults.title;
    payload.icon = payload.icon || defaults.icon;
    return payload;
  }
  const defaults = KIND_DEFAULTS[kind] ?? KIND_DEFAULTS.info;
  return {
    kind: kind ?? 'info',
    title: defaults.title,
    icon: defaults.icon,
    body: typeof message === 'string' ? message : String(message ?? ''),
  };
}

export function pushToast(message, kind = 'info') {
  const payload = normalizePayload(message, kind);
  pushExternal?.(payload);
}

export default function ToastHost() {
  const [items, setItems] = useState([]); // [{id,title,body,kind,icon}]

  useEffect(() => {
    pushExternal = (payload) => {
      const item = normalizePayload(payload, payload?.kind);
      const id = Math.random().toString(36).slice(2);
      const duration = Number.isFinite(item?.duration) ? item.duration : 3600;
      setItems((prev) => [...prev, { ...item, id }]);
      const timer = setTimeout(() => {
        setItems((prev) => prev.filter((entry) => entry.id !== id));
      }, duration);
      return () => clearTimeout(timer);
    };
    return () => {
      pushExternal = undefined;
    };
  }, []);

  if (!items.length) return null;

  return (
    <div className='activity-tray' role='status' aria-live='polite'>
      {items.map((item) => (
        <div key={item.id} className={`activity-card activity-card--${item.kind}`}>
          <div className='activity-card__header'>
            <span className='activity-card__icon' aria-hidden='true'>
              {item.icon}
            </span>
            <span className='activity-card__title'>{item.title}</span>
          </div>
          {item.body && <div className='activity-card__body'>{item.body}</div>}
        </div>
      ))}
    </div>
  );
}

'use client';

export default function StatusTag({ color = 'var(--mint-base)', label, muted }) {
  const danger = !muted && color && color !== 'var(--mint-base)';
  const bg = muted
    ? 'rgba(148,163,184,0.18)'
    : danger
    ? 'rgba(248,113,113,0.16)'
    : 'rgba(34,197,94,0.18)';
  const border = muted
    ? 'rgba(148,163,184,0.35)'
    : danger
    ? 'rgba(248,113,113,0.42)'
    : 'rgba(34,197,94,0.35)';
  const text = muted ? 'rgba(226,232,240,0.85)' : color;
  return (
    <span
      className='status-tag'
      style={{
        color: text,
        background: bg,
        borderColor: border,
      }}
    >
      {label}
    </span>
  );
}

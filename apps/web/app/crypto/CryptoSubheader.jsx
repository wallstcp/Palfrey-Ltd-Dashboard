'use client';
import { useBtcLive } from './BtcLiveContext.js';

function SubHeader({ left, right, note }) {
  return (
    <div className='subhdr'>
      <div className='flex items-center justify-between gap-3'>
        <div className='flex items-center gap-3'>
          {left}
          {note ? <div className='text-xs' style={{ color: 'var(--muted)' }}>{note}</div> : null}
        </div>
        <div className='text-xs' style={{ color: 'var(--muted)' }}>{right}</div>
      </div>
    </div>
  );
}

export default function CryptoSubheader() {
  const { updatedAt } = useBtcLive() || {};
  const left = (
    <div className='flex items-center gap-2'>
      <span className='dot pulse' />
      <span>Live feed: Binance</span>
    </div>
  );
  const right = updatedAt ? ('Updated ' + updatedAt) : 'Connecting…';
  return <SubHeader left={left} right={right} />;
}

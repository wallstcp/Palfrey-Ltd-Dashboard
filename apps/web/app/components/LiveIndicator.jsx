'use client';
export default function LiveIndicator({ active=true, label='Feed live' }) {
  return (
    <div className='flex items-center space-x-2 text-sm'>
      <span className={'h-2.5 w-2.5 rounded-full ' + (active ? 'bg-emerald-400' : 'bg-rose-500')}></span>
      <span className='text-white/70'>{label}</span>
    </div>
  );
}

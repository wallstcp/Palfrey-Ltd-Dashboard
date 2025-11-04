export default function SubHeader({ left, right }) {
  return (
    <div className='subhdr header-glass' style={{ borderBottom: '1px solid var(--border)' }}>
      <div className='max-w-7xl mx-auto px-4 py-2 flex items-center justify-between'>
        <div className='flex items-center gap-3'>{left}</div>
        <div className='flex items-center gap-2'>{right}</div>
      </div>
    </div>
  );
}

'use client';
import { useFeedController } from './FeedStatusContext';
import { pushToast } from './Toast';

export default function ActionBar(){
  const { triggerRefresh, refreshing, autoMode, toggleAuto } = useFeedController();

  const handleRefresh = () => {
    triggerRefresh();
    pushToast({ title: 'Manual refresh', body: 'Pipeline sync requested.', kind: 'info' });
  };

  const handleToggle = () => {
    toggleAuto();
    pushToast({
      title: 'Auto mode',
      body: autoMode ? 'Switched to manual control.' : 'Auto polling enabled.',
      kind: 'info',
    });
  };

  return (
    <div className='action-bar flex items-center gap-2 text-sm text-white/70'>
      <button
        className='action-btn'
        type='button'
        onClick={handleRefresh}
        disabled={refreshing}
        aria-busy={refreshing}
      >
        {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>
      <button
        className={`action-btn ${autoMode ? '' : 'action-btn--off'}`}
        type='button'
        onClick={handleToggle}
        aria-pressed={autoMode ? 'true' : 'false'}
      >
        Auto · {autoMode ? 'On' : 'Off'}
      </button>
    </div>
  );
}

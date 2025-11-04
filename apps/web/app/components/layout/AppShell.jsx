'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ToastHost from '../Toast';
import { useFeedController, useFeedStatus } from '../FeedStatusContext';
import CommandPalette, { openCommandPalette } from './CommandPalette';

function formatRefresh(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

export default function AppShell({ children, navItems, footMetrics }) {
  const pathname = usePathname() || '/';
  const tickerStatus = useFeedStatus('ticker');
  const alertsStatus = useFeedStatus('alerts');
  const { autoMode, refreshing, lastManualRefresh } = useFeedController();
  const year = new Date().getFullYear();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const tickerLive = Boolean(tickerStatus?.live);
  const alertsLive = Boolean(alertsStatus?.live);
  const modeLabel = autoMode ? 'Auto Mode' : 'Manual Mode';
  const lastRefreshDisplay = refreshing
    ? 'Refreshing…'
    : lastManualRefresh
    ? `Manual @ ${formatRefresh(lastManualRefresh)}`
    : 'Awaiting trigger';

  return (
    <>
      <ToastHost />
      <CommandPalette navItems={navItems} />
      <div className={`min-h-screen flex shell ${sidebarOpen ? '' : 'shell--collapsed'}`}>
        <aside
          id='app-sidebar'
          className={`border-r border-[var(--border)] sidebar-glass pro-sidebar ${
            sidebarOpen ? '' : 'sidebar-hidden'
          }`}
          aria-hidden={!sidebarOpen}
        >
          <div className='sidebar-inner'>
            <Link href='/' className='sidebar-brand lift'>
              <div className='brand-mark' aria-hidden='true'>
                <span className='brand-core' />
              </div>
              <div>
                <div className='brand-title'>Palfrey Ltd.</div>
                <div className='brand-sub'>Economic Command Console</div>
              </div>
            </Link>

            <div className='sidebar-status-group'>
              <span className='status-pill status-pill--live'>Console Live</span>
              <span
                className={`status-pill ${
                  autoMode ? 'status-pill--live' : 'status-pill--stale'
                }`}
              >
                {modeLabel}
              </span>
              <span className='status-pill status-pill--mock'>{lastRefreshDisplay}</span>
            </div>

            <button
              type='button'
              className='sidebar-command lift'
              onClick={() => openCommandPalette()}
              aria-label='Open command palette'
            >
              <span className='sidebar-command__label'>Command Palette</span>
              <span className='sidebar-command__shortcut' aria-hidden='true'>
                ⌘K
              </span>
            </button>

            <section className='sidebar-section'>
              <div className='sidebar-section__label'>Navigation</div>
              <nav className='sidebar-nav'>
                {navItems.map(({ href, label, meta }, idx) => {
                  const active =
                    pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={`sidebar-link${active ? ' sidebar-link--active' : ''}`}
                    >
                      <div className='sidebar-link__left'>
                        <span className='sidebar-link__index'>
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div>
                          <div className='sidebar-link__label'>{label}</div>
                          <div className='sidebar-link__meta'>{meta}</div>
                        </div>
                      </div>
                      <span className='sidebar-link__arrow' aria-hidden='true'>
                        ↗
                      </span>
                    </Link>
                  );
                })}
              </nav>
            </section>

            <section className='sidebar-section'>
              <div className='sidebar-section__label'>Systems Health</div>
              <div className='sidebar-health'>
                <div className='sidebar-health__row'>
                  <div className='sidebar-health__label'>
                    <span className={`dot ${tickerLive ? 'dot--live' : 'dot--down'}`} aria-hidden='true' />
                    <span>Tickers</span>
                  </div>
                  <span
                    className={`sidebar-health__value ${
                      tickerLive ? 'sidebar-health__value--live' : 'sidebar-health__value--down'
                    }`}
                  >
                    {tickerLive ? 'Streaming' : 'Offline'}
                  </span>
                </div>
                <div className='sidebar-health__row'>
                  <div className='sidebar-health__label'>
                    <span className={`dot ${alertsLive ? 'dot--live' : 'dot--down'}`} aria-hidden='true' />
                    <span>Alerts</span>
                  </div>
                  <span
                    className={`sidebar-health__value ${
                      alertsLive ? 'sidebar-health__value--live' : 'sidebar-health__value--down'
                    }`}
                  >
                    {alertsLive ? 'Armed' : 'Idle'}
                  </span>
                </div>
              </div>
            </section>

            <section className='sidebar-section sidebar-section--foot'>
              <div className='sidebar-section__label'>Operations Pulse</div>
              <div className='sidebar-footgrid'>
                {footMetrics.map(({ label, value }) => (
                  <div key={label} className='sidebar-footgrid__item'>
                    <span className='sidebar-footgrid__label'>{label}</span>
                    <span className='sidebar-footgrid__value'>{value}</span>
                  </div>
                ))}
              </div>
            </section>

            <div className='sidebar-copy'>© {year} Palfrey Ltd.</div>
          </div>
        </aside>

        <main className='flex-1 flex flex-col'>
          <header className='hdr-offset header-glass'>
            <div className='max-w-7xl mx-auto px-4 py-3 flex items-center justify-between'>
              <div className='flex items-center gap-3'>
                <button
                  type='button'
                  className='sidebar-toggle'
                  onClick={() => setSidebarOpen((prev) => !prev)}
                  aria-pressed={sidebarOpen}
                  aria-expanded={sidebarOpen}
                  aria-controls='app-sidebar'
                  aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
                >
                  {sidebarOpen ? 'Hide' : 'Show'}
                  <span aria-hidden='true'>{sidebarOpen ? '⟨' : '⟩'}</span>
                </button>
                <div className='font-medium'>Dashboard</div>
                <button
                  type='button'
                  className='cmd-launch'
                  onClick={() => openCommandPalette()}
                  aria-label='Open command palette'
                >
                  <span>⌘K</span>
                </button>
              </div>
              <div className='text-xs hidden sm:flex gap-4' style={{ color: 'var(--muted)' }}>
                <span>Mode: {autoMode ? 'Auto' : 'Manual'}</span>
                <span>
                  Last refresh:{' '}
                  {refreshing ? 'Refreshing…' : formatRefresh(lastManualRefresh)}
                </span>
              </div>
            </div>
          </header>

          <div className='max-w-7xl mx-auto w-full px-4 py-6 page-fade'>{children}</div>
        </main>
      </div>
    </>
  );
}

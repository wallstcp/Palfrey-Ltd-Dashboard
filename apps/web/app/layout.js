import './globals.css';
import { FeedStatusProvider } from './components/FeedStatusContext';
import AppShell from './components/layout/AppShell';
const NAV_ITEMS = [
  { href: '/liquidity', label: 'Liquidity', meta: 'Global flows & policy' },
  { href: '/crypto', label: 'Crypto', meta: 'Live digital assets' },
  { href: '/canada', label: 'Canada', meta: 'Regional macro suite' },
];

const FOOT_METRICS = [
  { label: 'Environment', value: 'Staging' },
  { label: 'Pipelines', value: '3 active' },
  { label: 'Latency', value: '< 120 ms' },
];

export default function RootLayout({ children }) {
  return (
    <html lang='en'>
      <body style={{ fontFamily: 'var(--font-sans), ui-sans-serif, system-ui' }}>
        <FeedStatusProvider>
          <AppShell navItems={NAV_ITEMS} footMetrics={FOOT_METRICS}>
            {children}
          </AppShell>
        </FeedStatusProvider>
      </body>
    </html>
  );
}

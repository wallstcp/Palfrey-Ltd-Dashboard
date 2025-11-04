'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import ActionBar from './components/ActionBar';
import StatusTag from './components/StatusTag';
import KPI from './components/KPI';
import { useFeedController, useFeedStatus } from './components/FeedStatusContext';
import { fmtUsd } from './lib/btc_vs_m2';

const STATUS_COLORS = {
  stale: 'rgba(250,204,21,0.95)', // amber
  mock: 'rgba(129,140,248,0.95)', // indigo
  offline: 'rgba(248,113,113,0.95)', // rose
};

export default function Home() {
  const { autoMode, refreshing, lastManualRefresh } = useFeedController();
  const liquidityComposite = useFeedStatus('liquidity-composite');
  const globalM2 = useFeedStatus('global-m2');
  const btcStatus = useFeedStatus('btc-live');
  const ethStatus = useFeedStatus('eth-live');
  const solStatus = useFeedStatus('sol-live');
  const cadUsdStatus = useFeedStatus('cad-usd');
  const canada10yStatus = useFeedStatus('canada-10y');
  const bocBalanceStatus = useFeedStatus('boc-balance-sheet');

  const refreshLabel = refreshing ? 'Refreshing…' : formatRefresh(lastManualRefresh);

  const trackedFeeds = [
    liquidityComposite,
    globalM2,
    btcStatus,
    ethStatus,
    solStatus,
    cadUsdStatus,
    canada10yStatus,
    bocBalanceStatus,
  ];

  const liveFeeds = trackedFeeds.filter((entry) => entry?.live).length;
  const mockFeeds = trackedFeeds.filter((entry) => isMockStatus(entry)).length;

  const heroOps = useMemo(
    () => [
      buildHeroOps('Liquidity', [liquidityComposite, globalM2]),
      buildHeroOps('Crypto', [btcStatus, ethStatus, solStatus]),
      buildHeroOps('Canada', [cadUsdStatus, canada10yStatus, bocBalanceStatus]),
    ],
    [
      liquidityComposite,
      globalM2,
      btcStatus,
      ethStatus,
      solStatus,
      cadUsdStatus,
      canada10yStatus,
      bocBalanceStatus,
    ],
  );

  const kpiCards = useMemo(
    () =>
      [
        {
          key: 'liquidity-composite',
          label: 'Liquidity Navigator',
          value: formatLiquidityValue(liquidityComposite),
          hint: buildStatusHint(liquidityComposite),
        },
        {
          key: 'global-m2',
          label: 'Global M2 (YoY)',
          value: formatGlobalM2Value(globalM2),
          hint: buildStatusHint(globalM2),
        },
        {
          key: 'btc-live',
          label: 'BTC Spot',
          value: formatUsdValue(btcStatus?.value),
          delta: cryptoDelta(btcStatus),
          hint: buildStatusHint(btcStatus),
        },
        {
          key: 'cad-usd',
          label: 'CAD/USD',
          value: formatFxValue(cadUsdStatus?.value),
          hint: buildStatusHint(cadUsdStatus),
        },
        {
          key: 'canada-10y',
          label: 'Canada 10Y',
          value: formatPercentValue(canada10yStatus?.value),
          hint: buildStatusHint(canada10yStatus),
        },
        {
          key: 'boc-balance-sheet',
          label: 'BoC Balance Sheet',
          value: formatCadBillionsValue(bocBalanceStatus?.value),
          hint: buildStatusHint(bocBalanceStatus),
        },
      ].filter(Boolean),
    [
      liquidityComposite,
      globalM2,
      btcStatus,
      cadUsdStatus,
      canada10yStatus,
      bocBalanceStatus,
    ],
  );

  const quickLinks = useMemo(() => {
    const liquidityPrimary = selectPrimaryStatus([liquidityComposite, globalM2]).status;
    const cryptoPrimary = selectPrimaryStatus([btcStatus, ethStatus, solStatus]).status;
    const canadaPrimary = selectPrimaryStatus([cadUsdStatus, canada10yStatus, bocBalanceStatus]).status;

    return [
      buildQuickLink({
        href: '/liquidity',
        tag: 'Macro',
        title: 'Global Liquidity',
        body: 'Composite regimes, policy pivots, and headline aggregates in one console.',
        status: liquidityPrimary,
        metaParts: [
          formatStatusValue(liquidityPrimary),
          formatAsOf(liquidityPrimary?.updatedAt ?? liquidityPrimary?.asOf),
          liquidityPrimary?.source ? formatSourceLabel(liquidityPrimary.source) : null,
        ],
      }),
      buildQuickLink({
        href: '/crypto',
        tag: 'Digital Assets',
        title: 'Crypto Metrics',
        body: 'BTC, ETH, SOL live spot telemetry plus dual-axis overlays and liquidity context.',
        status: cryptoPrimary,
        metaParts: [
          formatStatusValue(cryptoPrimary),
          formatPercentText(cryptoPrimary?.delta),
          formatAsOf(cryptoPrimary?.updatedAt ?? cryptoPrimary?.asOf),
        ],
      }),
      buildQuickLink({
        href: '/canada',
        tag: 'Regional',
        title: 'Canada Suite',
        body: 'Bank of Canada balance sheet, CAD FX, and sovereign curve snapshots.',
        status: canadaPrimary,
        metaParts: [
          formatStatusValue(canadaPrimary),
          formatAsOf(canadaPrimary?.updatedAt ?? canadaPrimary?.asOf),
          canadaPrimary?.source ? formatSourceLabel(canadaPrimary.source) : null,
        ],
      }),
    ];
  }, [
    liquidityComposite,
    globalM2,
    btcStatus,
    ethStatus,
    solStatus,
    cadUsdStatus,
    canada10yStatus,
    bocBalanceStatus,
  ]);

  const activity = useMemo(
    () => [
      buildActivityRow('Liquidity navigator', liquidityComposite, 'liquidity', refreshLabel),
      buildActivityRow('Global M2 feed', globalM2, 'm2', refreshLabel),
      buildActivityRow('BTC websocket', btcStatus, 'btc', refreshLabel),
      buildActivityRow('CAD/USD channel', cadUsdStatus, 'cadusd', refreshLabel),
      buildActivityRow('BoC balance adapter', bocBalanceStatus, 'boc', refreshLabel),
    ],
    [liquidityComposite, globalM2, btcStatus, cadUsdStatus, bocBalanceStatus, refreshLabel],
  );

  const liveBadgeColor =
    liveFeeds === 0
      ? STATUS_COLORS.offline
      : liveFeeds === trackedFeeds.length
      ? undefined
      : STATUS_COLORS.stale;

  return (
    <div className='terminal-grid home-grid'>
      <section className='terminal-panel hero-panel home-hero'>
        <div className='home-hero__header'>
          <div>
            <span className='hero-kicker'>Mission Control</span>
            <div className='terminal-heading hero-heading'>
              <span className='cursor-dot' aria-hidden='true' />
              <h1 className='home-hero__title'>Palfrey Ltd.</h1>
            </div>
          </div>
          <ActionBar />
        </div>
        <p className='hero-subhead text-white/70 max-w-3xl'>
          Economics command center for Palfrey Ltd. Track composite liquidity, digital assets, and the
          Canada macro suite from a single operational dashboard.
        </p>
        <div className='status-strip hero-status'>
          <StatusTag label='Cluster: Atlas-01' />
          <StatusTag label={`Mode: ${autoMode ? 'Auto' : 'Manual'}`} muted={!autoMode} />
          <StatusTag label={`Last refresh ${refreshLabel}`} muted />
          <StatusTag label={`${liveFeeds}/${trackedFeeds.length} feeds live`} color={liveBadgeColor} />
          {mockFeeds > 0 && (
            <StatusTag
              label={`${mockFeeds} mock feed${mockFeeds > 1 ? 's' : ''}`}
              color={STATUS_COLORS.mock}
            />
          )}
        </div>
        <div className='home-hero__ops'>
          {heroOps.map(({ label, badge, value, detail, time }) => (
            <div key={label} className='home-hero__ops-item'>
              <div className='home-hero__ops-label'>
                <span>{label}</span>
                {badge && (
                  <StatusTag label={badge.label} color={badge.color} muted={badge.muted} />
                )}
              </div>
              <div className='home-hero__ops-value'>{value}</div>
              <div className='home-hero__ops-meta'>{detail}</div>
              <div className='home-hero__ops-time'>{time}</div>
            </div>
          ))}
        </div>
      </section>

      <section className='terminal-panel home-kpi-panel'>
        <div className='home-section-head'>
          <div>
            <div className='home-section-kicker'>Operational Snapshot</div>
            <h2 className='home-section-title'>Feeds At A Glance</h2>
            <p className='home-section-copy'>
              Live signals across liquidity, crypto, and Canada pipelines. Values update with each feed
              poll — tap through for full analytics.
            </p>
          </div>
        </div>
        <div className='kpi-row home-kpi-grid'>
          {kpiCards.map((card) => (
            <KPI
              key={card.key}
              label={card.label}
              value={card.value}
              delta={card.delta}
              hint={card.hint}
            />
          ))}
        </div>
      </section>

      <section className='terminal-panel home-links-panel'>
        <div className='home-section-head'>
          <div>
            <div className='home-section-kicker'>Dashboards</div>
            <h2 className='home-section-title'>Navigate Modules</h2>
            <p className='home-section-copy'>
              Jump straight into the core focus areas — each route carries deeper diagnostics, charts, and
              policy context.
            </p>
          </div>
        </div>
        <div className='grid gap-4 md:grid-cols-3'>
          {quickLinks.map((item) => (
            <Link key={item.href} href={item.href} className='home-card lift'>
              <div className='home-card__top'>
                <span className='home-card__pill'>{item.tag}</span>
                <span className='home-card__arrow' aria-hidden='true'>
                  →
                </span>
              </div>
              <h3 className='home-card__title'>{item.title}</h3>
              <p className='home-card__body'>{item.body}</p>
              <div className='home-card__meta'>
                <StatusTag
                  label={item.badge.label}
                  color={item.badge.color}
                  muted={item.badge.muted}
                />
                <span className='home-card__meta-text'>{item.meta}</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className='terminal-panel home-activity-panel'>
        <div className='home-section-head'>
          <div>
            <div className='home-section-kicker'>Live Operations</div>
            <h2 className='home-section-title'>Recent Telemetry</h2>
            <p className='home-section-copy'>
              Status pulses from the feeds that matter most. Monitor when data was last seen and which
              adapters are in play.
            </p>
          </div>
        </div>
        <div className='home-activity'>
          {activity.map((item) => (
            <div key={item.label} className='home-activity__row'>
              <div className='home-activity__info'>
                <div className='home-activity__top'>
                  <span className='home-activity__label'>{item.label}</span>
                  {item.badge && (
                    <span className='home-activity__badge'>
                      <StatusTag
                        label={item.badge.label}
                        color={item.badge.color}
                        muted={item.badge.muted}
                      />
                    </span>
                  )}
                </div>
                <div className='home-activity__detail'>{item.detail}</div>
              </div>
              <div className='home-activity__time'>{item.when}</div>
            </div>
          ))}
        </div>
      </section>

      <div className='terminal-footer home-footer'>
        <span>Release v0.4-pre</span>
        <span>Ops channel · #palfrey-ops</span>
        <span>Support · ops@palfrey.ltd</span>
      </div>
    </div>
  );
}

function buildHeroOps(label, statuses = []) {
  const { status } = selectPrimaryStatus(statuses);
  const badge = resolveFeedBadge(status);
  const value = formatStatusValue(status);
  const sourceLabel = status?.source ? formatSourceLabel(status.source) : 'Awaiting source routing';
  const time = formatAsOf(status?.updatedAt ?? status?.asOf);
  return {
    label,
    badge,
    value,
    detail: sourceLabel,
    time: time !== '—' ? time : 'No recent timestamp',
  };
}

function buildQuickLink({ href, tag, title, body, status, metaParts }) {
  const badge = resolveFeedBadge(status);
  const meta = buildMetaString(metaParts);
  return { href, tag, title, body, badge, meta };
}

function buildActivityRow(label, status, type, fallbackWhen) {
  const badge = resolveFeedBadge(status);
  const detail = buildActivityDetail(status, type);
  const when = formatAsOf(status?.updatedAt ?? status?.asOf);
  return {
    label,
    badge,
    detail,
    when: when !== '—' ? when : fallbackWhen ?? 'Awaiting update',
  };
}

function buildActivityDetail(status, type) {
  if (!status) return 'No telemetry connected';
  if (status.lastError) return `Error · ${status.lastError}`;
  if (status.live) {
    switch (type) {
      case 'liquidity':
        return `Signal ${formatStatusValue(status)} · ${status.stale ? 'Stale cache' : 'Live composite'}`;
      case 'm2':
        return `Latest ${formatStatusValue(status)} · ${formatSourceLabel(status.source ?? 'global-m2')}`;
      case 'btc': {
        const value = formatUsdValue(status.value);
        const delta = formatPercentText(status.delta);
        return buildMetaString([`BTC ${value}`, delta, formatSourceLabel(status.source ?? 'binance')]);
      }
      case 'cadusd':
        return buildMetaString([
          `Spot ${formatFxValue(status.value)}`,
          status.stale ? 'Stale cache' : 'Live',
          formatSourceLabel(status.source ?? 'cad-usd'),
        ]);
      case 'boc':
        return buildMetaString([
          `Balance ${formatCadBillionsValue(status.value)}`,
          status.stale ? 'Stale cache' : 'Live adapter',
          formatSourceLabel(status.source ?? 'boc'),
        ]);
      default:
        break;
    }
  }
  if (isMockStatus(status)) return 'Placeholder feed engaged';
  if (status.stale) return 'Stale cache in use';
  return 'Awaiting data handshake';
}

function formatAsOf(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    hour12: false,
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRefresh(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatSigmaValue(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return '—';
  const formatted = Math.abs(value).toFixed(2);
  if (value > 0) return `+${formatted} σ`;
  if (value < 0) return `-${formatted} σ`;
  return `${formatted} σ`;
}

function formatLiquidityValue(status) {
  if (!status) return 'Standby';
  const value = Number(status.value);
  if (Number.isFinite(value)) return formatSigmaValue(value);
  if (status.live) return '—';
  if (isMockStatus(status)) return 'Mock';
  return 'Standby';
}

function formatGlobalM2Value(status) {
  if (!status) return 'Standby';
  const value = Number(status.value);
  if (Number.isFinite(value)) return formatCompactNumber(value);
  if (status.live) return '—';
  return isMockStatus(status) ? 'Mock' : 'Standby';
}

function formatUsdValue(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return '—';
  return fmtUsd(value);
}

function formatFxValue(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

function formatPercentValue(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return '—';
  return `${value.toFixed(2)}%`;
}

function formatPercentText(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  const abs = Math.abs(value);
  const decimals =
    abs >= 1 ? 2 : abs >= 0.1 ? 3 : abs >= 0.01 ? 4 : abs >= 0.001 ? 5 : 6;
  const formatted = abs.toFixed(decimals);
  const prefix = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${prefix}${formatted}%`;
}

function formatCadBillionsValue(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return '—';
  return `C$ ${value.toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}B`;
}

function formatCompactNumber(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return '—';
  const formatted = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(Math.abs(value));
  return value < 0 ? `-${formatted}` : formatted;
}

const STATUS_FORMATTERS = {
  'liquidity-composite': formatLiquidityValue,
  'global-m2': formatGlobalM2Value,
  'btc-live': (status) => formatUsdValue(status?.value),
  'eth-live': (status) => formatUsdValue(status?.value),
  'sol-live': (status) => formatUsdValue(status?.value),
  'cad-usd': (status) => formatFxValue(status?.value),
  'canada-10y': (status) => formatPercentValue(status?.value),
  'boc-balance-sheet': (status) => formatCadBillionsValue(status?.value),
};

function formatStatusValue(status) {
  if (!status) return 'Standby';
  const formatter = STATUS_FORMATTERS[status.id];
  if (formatter) return formatter(status);
  const value = Number(status.value);
  if (Number.isFinite(value)) {
    return value.toLocaleString(undefined, {
      maximumFractionDigits: Math.abs(value) < 10 ? 2 : 0,
    });
  }
  if (status.live) return '—';
  return isMockStatus(status) ? 'Mock' : 'Standby';
}

function buildStatusHint(status) {
  if (!status) return 'No feed registered';
  if (status.live) return streamHint(status);
  if (isMockStatus(status)) return 'Placeholder feed in standby';
  if (status.stale) return 'Stale cache (awaiting refresh)';
  if (status.lastError) return `Offline · ${status.lastError}`;
  return 'Offline · awaiting data';
}

function streamHint(status) {
  if (!status) return 'Feed live';
  const parts = [];
  if (status.source) parts.push(`Source: ${formatSourceLabel(status.source)}`);
  const asOf = formatAsOf(status.asOf ?? status.updatedAt);
  if (asOf !== '—') parts.push(`As of ${asOf}`);
  if (status.stale) parts.push('Stale cache');
  if (isMockStatus(status)) parts.push('Placeholder');
  return parts.length ? parts.join(' · ') : 'Feed live';
}

function cryptoDelta(status) {
  if (!Number.isFinite(status?.delta)) return undefined;
  const pct = Number(status.delta);
  return {
    sign: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
    pct,
  };
}

function isMockStatus(status) {
  if (!status) return false;
  if (status.placeholder) return true;
  const source = String(status.source ?? '').toLowerCase();
  return source.includes('mock') || source.includes('placeholder') || source.includes('bootstrap');
}

function resolveFeedBadge(status) {
  if (!status) return { label: 'Standby', muted: true };
  if (status.live) {
    if (status.stale) return { label: 'Stale', color: STATUS_COLORS.stale };
    if (isMockStatus(status)) return { label: 'Mock', color: STATUS_COLORS.mock };
    return { label: 'Live' };
  }
  if (isMockStatus(status)) return { label: 'Mock', color: STATUS_COLORS.mock };
  if (status.stale) return { label: 'Stale', color: STATUS_COLORS.stale };
  if (status.lastError) return { label: 'Error', color: STATUS_COLORS.offline };
  if (status.updatedAt) return { label: 'Offline', color: STATUS_COLORS.offline };
  return { label: 'Standby', muted: true };
}

function selectPrimaryStatus(statuses = []) {
  const flat = statuses.filter(Boolean);
  if (!flat.length) return { status: null };
  const live = flat.find((entry) => entry.live);
  if (live) return { status: live };
  const withValue = flat.find((entry) => Number.isFinite(entry.value));
  if (withValue) return { status: withValue };
  return { status: flat[0] };
}

function formatSourceLabel(source) {
  if (!source) return 'Unknown source';
  return String(source)
    .split('+')
    .map((part) =>
      part
        .trim()
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase()),
    )
    .join(' · ');
}

function buildMetaString(parts = []) {
  return parts
    .map((part) => (typeof part === 'string' ? part.trim() : part))
    .filter((part) => typeof part === 'string' && part.length > 0 && part !== '—')
    .join(' · ') || 'Awaiting data handshake';
}

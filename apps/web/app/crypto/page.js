import ActionBar from '../components/ActionBar';
import StatusTag from '../components/StatusTag';
import ContextHelp from '../components/ContextHelp';
import BtcLiveKpi from './BtcLiveKpi';
import EthLiveKpi from './EthLiveKpi';
import SolLiveKpi from './SolLiveKpi';
import LiveBtcChart from './LiveBtcChart';
import LiveEthChart from './LiveEthChart';
import LiveSolChart from './LiveSolChart';
import { BtcLiveProvider } from './BtcLiveContext.js';
import { EthLiveProvider } from './EthLiveContext.js';
import { SolLiveProvider } from './SolLiveContext.js';
import { BtcRangeProvider } from './BtcRangeContext.js';
import { EthRangeProvider } from './EthRangeContext.js';
import { SolRangeProvider } from './SolRangeContext.js';

export default function CryptoPage() {
  const asOf = new Date().toLocaleString('en-US', {
    hour12: false,
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <BtcLiveProvider>
      <EthLiveProvider>
        <SolLiveProvider>
          <BtcRangeProvider>
            <EthRangeProvider>
              <SolRangeProvider>
                <div className='p-6 grid gap-6 terminal-grid'>
              <div className='flex flex-col gap-4 terminal-panel'>
                <div className='flex flex-wrap items-center justify-between gap-4'>
                  <div className='terminal-heading'>
                    <span className='cursor-dot' aria-hidden='true' />
                    <h1 className='text-2xl font-semibold tracking-tight text-white'>Crypto Metrics</h1>
                    <ContextHelp title='Digital asset coverage'>
                      <p>
                        BTC, ETH, and SOL stream live ticks sourced from CoinGecko with Binance fallbacks.
                        Use the timeframe chips for quick 24h, 7d, and 30d comparisons.
                      </p>
                    </ContextHelp>
                  </div>
                  <div className='flex items-center gap-3'>
                    <ActionBar />
                  </div>
                </div>
                <div className='status-strip'>
                  <StatusTag label='Connected' />
                  <StatusTag label='Feed: CoinGecko Spot' />
                  <StatusTag label={`As of ${asOf}`} muted />
                </div>
              </div>

                  <div className='terminal-panel'>
                    <div className='kpi-row kpi-row--with-chart'>
                      <BtcLiveKpi />
                      <EthLiveKpi />
                      <SolLiveKpi />
                      <LiveBtcChart />
                      <LiveEthChart />
                      <LiveSolChart />
                    </div>
                  </div>

              <div className='terminal-footer'>
                <span>Exchange link · ws://binance/btcusdt</span>
                <span>Last heartbeat &lt; 4s</span>
                <span>ENV: staging</span>
              </div>
                </div>
              </SolRangeProvider>
            </EthRangeProvider>
          </BtcRangeProvider>
        </SolLiveProvider>
      </EthLiveProvider>
    </BtcLiveProvider>
  );
}

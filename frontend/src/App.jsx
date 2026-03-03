import useWebSocket from './hooks/useWebSocket';
import PriceChart from './components/PriceChart';
import PnLPanel from './components/PnLPanel';
import TradeLog from './components/TradeLog';
import BotControls from './components/BotControls';
import RiskConfig from './components/RiskConfig';
import AISignal from './components/AISignal';

export default function App() {
  const {
    isConnected,
    priceData,
    pnlData,
    statusData,
    errorData,
    aiSignalData,
    trades,
    priceHistory,
    pnlHistory,
  } = useWebSocket();

  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-bg-primary)' }}>
      {/* ───── Top Header Bar ───── */}
      <header style={{
        background: 'linear-gradient(180deg, rgba(17, 24, 39, 0.95), rgba(10, 14, 23, 0.98))',
        backdropFilter: 'blur(20px)',
        borderBottom: '1px solid var(--color-border)',
        padding: '14px 28px',
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          maxWidth: 1680,
          margin: '0 auto',
        }}>
          {/* Logo & Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 40, height: 40, borderRadius: 12,
              background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 20, fontWeight: 700, color: 'white',
              boxShadow: '0 4px 15px rgba(59, 130, 246, 0.3)',
            }}>
              ₿
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>
                Binance Trading Bot
              </h1>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-muted)' }}>
                V2 — Spot Trading Dashboard
              </p>
            </div>
          </div>

          {/* Status Chips */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Connection */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 14px', borderRadius: 8,
              background: isConnected ? 'rgba(16, 185, 129, 0.1)' : 'rgba(244, 63, 94, 0.1)',
              border: `1px solid ${isConnected ? 'rgba(16, 185, 129, 0.2)' : 'rgba(244, 63, 94, 0.2)'}`,
            }}>
              <span className="pulse-dot" style={{
                width: 8, height: 8, borderRadius: '50%',
                background: isConnected ? '#10b981' : '#f43f5e',
              }} />
              <span style={{ fontSize: 12, fontWeight: 600, color: isConnected ? '#10b981' : '#f43f5e' }}>
                {isConnected ? 'LIVE' : 'OFFLINE'}
              </span>
            </div>

            {/* Mode Badge */}
            <span className={statusData?.mode === 'real' ? 'badge badge-live' : 'badge badge-sim'}>
              {statusData?.mode === 'real' ? '🔴 REAL' : '🧪 SIM'}
            </span>

            {/* Current Price */}
            {priceData?.price && (
              <div style={{
                padding: '6px 14px', borderRadius: 8,
                background: 'var(--color-bg-secondary)',
                border: '1px solid var(--color-border)',
                fontSize: 14, fontWeight: 700, fontFamily: 'monospace',
                color: 'var(--color-text-primary)',
              }}>
                {priceData.symbol}: ${priceData.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ───── Error Banner ───── */}
      {errorData && (
        <div style={{
          background: 'rgba(244, 63, 94, 0.1)',
          border: '1px solid rgba(244, 63, 94, 0.3)',
          borderRadius: 10,
          padding: '12px 20px',
          margin: '16px 28px 0',
          maxWidth: 1680,
          marginLeft: 'auto',
          marginRight: 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 14,
          color: '#f43f5e',
        }}>
          <span>⚠️</span>
          <span>{errorData.message}</span>
        </div>
      )}

      {/* ───── Dashboard Grid ───── */}
      <main style={{
        maxWidth: 1680,
        margin: '0 auto',
        padding: '20px 28px 40px',
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gridTemplateRows: 'auto auto auto',
        gap: 20,
      }}>
        {/* Row 1: Price Chart (spans full width) */}
        <div style={{ gridColumn: '1 / -1', minHeight: 420 }}>
          <PriceChart
            priceHistory={priceHistory}
            currentPrice={priceData?.price}
            symbol={priceData?.symbol || statusData?.symbol}
            trades={trades}
          />
        </div>

        {/* Row 2: P&L + AI Signal + Controls Layout */}
        <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 20 }}>
          {/* P&L Panel */}
          <div style={{ minHeight: 380 }}>
            <PnLPanel pnlData={pnlData} pnlHistory={pnlHistory} trades={trades} />
          </div>

          {/* AI Signal */}
          <div style={{ minHeight: 380 }}>
            <AISignal aiSignalData={aiSignalData} />
          </div>

          {/* Bot Controls + Risk Config stacked */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <BotControls
              statusData={statusData}
              isConnected={isConnected}
            />
            <RiskConfig statusData={statusData} />
          </div>
        </div>

        {/* Row 3: Trade Log (spans full width) */}
        <div style={{ gridColumn: '1 / -1', minHeight: 300, maxHeight: 500 }}>
          <TradeLog trades={trades} />
        </div>
      </main>
    </div>
  );
}

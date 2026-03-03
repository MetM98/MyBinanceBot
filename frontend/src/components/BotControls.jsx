import { useState } from 'react';

const STRATEGIES = [
    { value: 'scalping', label: '⚡ Scalping — RSI + BB', desc: 'Fast trades with RSI & Bollinger' },
    { value: 'trend_following', label: '📈 Trend Following — EMA', desc: 'Follow trends with EMA crossover' },
    { value: 'arbitrage', label: '🔄 Arbitrage — Spread', desc: 'Monitor spread between pairs' },
];

const PAIRS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'ADAUSDT'];

export default function BotControls({ statusData, isConnected }) {
    const [strategy, setStrategy] = useState(statusData?.strategy || 'scalping');
    const [pair, setPair] = useState(statusData?.symbol || 'BTCUSDT');
    const [loading, setLoading] = useState(false);
    const [showRealWarning, setShowRealWarning] = useState(false);

    const isRunning = statusData?.running || false;
    const mode = statusData?.mode || 'simulation';

    const handleToggleBot = async () => {
        setLoading(true);
        try {
            if (isRunning) {
                await fetch('/api/bot/stop', { method: 'POST' });
            } else {
                await fetch(`/api/bot/start?strategy=${strategy}&symbol=${pair}`, { method: 'POST' });
            }
        } catch (err) {
            console.error('Bot toggle failed:', err);
        }
        setLoading(false);
    };

    const handleModeToggle = async () => {
        const newMode = mode === 'simulation' ? 'real' : 'simulation';

        if (newMode === 'real') {
            setShowRealWarning(true);
            return;
        }

        await switchMode(newMode);
    };

    const switchMode = async (newMode) => {
        try {
            await fetch('/api/config', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ trading_mode: newMode }),
            });
        } catch (err) {
            console.error('Mode switch failed:', err);
        }
        setShowRealWarning(false);
    };

    return (
        <div className="glass-card" style={{ padding: '24px', height: '100%' }}>
            <div style={{ marginBottom: 16 }}>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>🤖 Bot Controls</h2>
                <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 13 }}>Manage your trading bot</p>
            </div>

            {/* Connection + Bot Status */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <StatusIndicator
                    label={isConnected ? 'Connected' : 'Disconnected'}
                    color={isConnected ? '#10b981' : '#f43f5e'}
                    pulse={isConnected}
                />
                <StatusIndicator
                    label={isRunning ? 'Running' : 'Stopped'}
                    color={isRunning ? '#10b981' : '#64748b'}
                    pulse={isRunning}
                />
            </div>

            {/* Mode Toggle */}
            <div style={{
                marginBottom: 16, padding: '12px 14px', borderRadius: 10,
                background: mode === 'real' ? 'rgba(244,63,94,0.08)' : 'rgba(245,158,11,0.08)',
                border: `1px solid ${mode === 'real' ? 'rgba(244,63,94,0.2)' : 'rgba(245,158,11,0.2)'}`,
            }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                        <span style={{
                            fontSize: 12, fontWeight: 700,
                            color: mode === 'real' ? '#f43f5e' : '#f59e0b',
                        }}>
                            {mode === 'real' ? '🔴 REAL TRADING' : '🧪 SIMULATION'}
                        </span>
                        <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginTop: 2 }}>
                            {mode === 'real' ? 'Using real funds' : 'Paper trading — no real money'}
                        </div>
                    </div>
                    <button
                        onClick={handleModeToggle}
                        disabled={isRunning}
                        style={{
                            width: 48, height: 26, borderRadius: 13, border: 'none', cursor: isRunning ? 'not-allowed' : 'pointer',
                            background: mode === 'real' ? '#f43f5e' : 'rgba(42,53,72,0.8)',
                            position: 'relative', transition: 'background 0.3s',
                            opacity: isRunning ? 0.5 : 1,
                        }}
                    >
                        <div style={{
                            width: 20, height: 20, borderRadius: '50%', background: 'white',
                            position: 'absolute', top: 3, left: mode === 'real' ? 25 : 3,
                            transition: 'left 0.3s', boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                        }} />
                    </button>
                </div>
            </div>

            {/* Real Mode Warning Modal */}
            {showRealWarning && (
                <div style={{
                    marginBottom: 16, padding: '16px', borderRadius: 10,
                    background: 'rgba(244,63,94,0.1)', border: '1px solid rgba(244,63,94,0.3)',
                }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#f43f5e', marginBottom: 8 }}>
                        ⚠️ Switch to Real Trading?
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 12px', lineHeight: 1.5 }}>
                        This will use <strong>real funds</strong> from your Binance account.
                        Make sure your API keys are configured and you understand the risks.
                        You can lose money.
                    </p>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button
                            onClick={() => switchMode('real')}
                            style={{
                                padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
                                background: '#f43f5e', color: 'white', fontWeight: 700, fontSize: 12,
                            }}
                        >
                            I understand, switch to REAL
                        </button>
                        <button
                            onClick={() => setShowRealWarning(false)}
                            style={{
                                padding: '8px 16px', borderRadius: 8, border: '1px solid var(--color-border)',
                                background: 'transparent', color: 'var(--color-text-secondary)', fontWeight: 600,
                                fontSize: 12, cursor: 'pointer',
                            }}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            {/* Strategy Selector */}
            <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 600, display: 'block', marginBottom: 6 }}>
                    Strategy
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {STRATEGIES.map(s => (
                        <button
                            key={s.value}
                            onClick={() => !isRunning && setStrategy(s.value)}
                            disabled={isRunning}
                            style={{
                                padding: '10px 12px', borderRadius: 8, border: '1px solid',
                                borderColor: strategy === s.value ? '#3b82f6' : 'var(--color-border)',
                                background: strategy === s.value ? 'rgba(59,130,246,0.1)' : 'var(--color-bg-secondary)',
                                cursor: isRunning ? 'not-allowed' : 'pointer',
                                textAlign: 'left', transition: 'all 0.2s',
                                opacity: isRunning ? 0.6 : 1,
                            }}
                        >
                            <div style={{ fontSize: 13, fontWeight: 600, color: strategy === s.value ? '#60a5fa' : 'var(--color-text-primary)' }}>
                                {s.label}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--color-text-muted)', marginTop: 2 }}>{s.desc}</div>
                        </button>
                    ))}
                </div>
            </div>

            {/* Trading Pair */}
            <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 600, display: 'block', marginBottom: 6 }}>
                    Trading Pair
                </label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {PAIRS.map(p => (
                        <button
                            key={p}
                            onClick={() => !isRunning && setPair(p)}
                            disabled={isRunning}
                            style={{
                                padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                                border: '1px solid',
                                borderColor: pair === p ? '#3b82f6' : 'var(--color-border)',
                                background: pair === p ? 'rgba(59,130,246,0.15)' : 'var(--color-bg-secondary)',
                                color: pair === p ? '#60a5fa' : 'var(--color-text-secondary)',
                                cursor: isRunning ? 'not-allowed' : 'pointer',
                                transition: 'all 0.2s',
                                opacity: isRunning ? 0.6 : 1,
                            }}
                        >
                            {p}
                        </button>
                    ))}
                </div>
            </div>

            {/* START / STOP Button */}
            <button
                onClick={handleToggleBot}
                disabled={loading || !isConnected}
                style={{
                    width: '100%', padding: '14px 0', borderRadius: 12, border: 'none',
                    fontSize: 15, fontWeight: 800, cursor: loading || !isConnected ? 'not-allowed' : 'pointer',
                    letterSpacing: '0.05em',
                    background: isRunning
                        ? 'linear-gradient(135deg, #f43f5e, #e11d48)'
                        : 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: isRunning
                        ? '0 4px 20px rgba(244,63,94,0.3)'
                        : '0 4px 20px rgba(16,185,129,0.3)',
                    transition: 'all 0.3s',
                    opacity: loading || !isConnected ? 0.5 : 1,
                }}
            >
                {loading ? '⏳ ...' : isRunning ? '⏹ STOP BOT' : '▶ START BOT'}
            </button>
        </div>
    );
}

function StatusIndicator({ label, color, pulse }) {
    return (
        <div style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8,
            background: `${color}11`, border: `1px solid ${color}33`,
        }}>
            <span className={pulse ? 'pulse-dot' : ''} style={{
                width: 8, height: 8, borderRadius: '50%', background: color,
            }} />
            <span style={{ fontSize: 12, fontWeight: 600, color }}>{label}</span>
        </div>
    );
}

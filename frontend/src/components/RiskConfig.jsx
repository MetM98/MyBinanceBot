import { useState, useEffect } from 'react';

export default function RiskConfig({ statusData }) {
    // Position sizing
    const [maxPosition, setMaxPosition] = useState(0.1);
    const [riskPerTrade, setRiskPerTrade] = useState(1.0);

    // Stop loss
    const [stopLoss, setStopLoss] = useState(2.0);
    const [useAtrSl, setUseAtrSl] = useState(true);
    const [atrMultiplier, setAtrMultiplier] = useState(1.5);
    const [atrPeriod, setAtrPeriod] = useState(14);

    // Take profit
    const [tpRatio, setTpRatio] = useState(2.0);

    // Drawdown
    const [maxDailyLoss, setMaxDailyLoss] = useState(100.0);
    const [maxDrawdown, setMaxDrawdown] = useState(5.0);

    // Concurrent trades
    const [maxConcurrent, setMaxConcurrent] = useState(3);

    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    // Sync with server
    useEffect(() => {
        if (statusData?.risk_params) {
            const rp = statusData.risk_params;
            setMaxPosition(rp.max_position_size ?? 0.1);
            setRiskPerTrade(rp.risk_per_trade_pct ?? 1.0);
            setStopLoss(rp.stop_loss_pct ?? 2.0);
            setUseAtrSl(rp.use_atr_stop_loss ?? true);
            setAtrMultiplier(rp.atr_multiplier ?? 1.5);
            setAtrPeriod(rp.atr_period ?? 14);
            setTpRatio(rp.take_profit_ratio ?? 2.0);
            setMaxDailyLoss(rp.max_daily_loss ?? 100.0);
            setMaxDrawdown(rp.max_drawdown_pct ?? 5.0);
            setMaxConcurrent(rp.max_concurrent_trades ?? 3);
        }
    }, [statusData?.risk_params]);

    const handleSave = async () => {
        setSaving(true);
        try {
            await fetch('/api/config/risk', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    max_position_size: parseFloat(maxPosition),
                    risk_per_trade_pct: parseFloat(riskPerTrade),
                    stop_loss_pct: parseFloat(stopLoss),
                    use_atr_stop_loss: useAtrSl,
                    atr_multiplier: parseFloat(atrMultiplier),
                    atr_period: parseInt(atrPeriod),
                    take_profit_ratio: parseFloat(tpRatio),
                    max_daily_loss: parseFloat(maxDailyLoss),
                    max_drawdown_pct: parseFloat(maxDrawdown),
                    max_concurrent_trades: parseInt(maxConcurrent),
                }),
            });
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
        } catch (err) {
            console.error('Failed to save risk config:', err);
        }
        setSaving(false);
    };

    const rp = statusData?.risk_params || {};
    const dailyLossUsed = rp.daily_loss_used || 0;
    const dailyLossPct = maxDailyLoss > 0 ? (dailyLossUsed / maxDailyLoss) * 100 : 0;
    const openTrades = rp.open_trades || 0;
    const currentAtr = rp.current_atr;
    const dailyLimitHit = rp.daily_limit_hit || false;

    return (
        <div className="glass-card" style={{ padding: '24px', height: '100%', overflow: 'auto' }}>
            <div style={{ marginBottom: 16 }}>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>⚙️ Risk Configuration</h2>
                <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 13 }}>
                    Advanced risk management
                </p>
            </div>

            {/* Status Badges */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
                {dailyLimitHit && (
                    <span style={{ ...badgeStyle, background: 'rgba(244,63,94,0.15)', color: '#f43f5e', border: '1px solid rgba(244,63,94,0.3)' }}>
                        🛑 Daily Limit Hit
                    </span>
                )}
                {currentAtr && (
                    <span style={{ ...badgeStyle, background: 'rgba(59,130,246,0.12)', color: '#60a5fa', border: '1px solid rgba(59,130,246,0.25)' }}>
                        ATR: {currentAtr}
                    </span>
                )}
                <span style={{ ...badgeStyle, background: 'rgba(139,92,246,0.12)', color: '#a78bfa', border: '1px solid rgba(139,92,246,0.25)' }}>
                    Trades: {openTrades}/{maxConcurrent}
                </span>
            </div>

            {/* Daily Loss Progress */}
            <div style={{
                marginBottom: 16, padding: '12px 14px', borderRadius: 10,
                background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)',
            }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 600 }}>DAILY LOSS</span>
                    <span style={{ fontSize: 12, color: dailyLossPct > 75 ? '#f43f5e' : 'var(--color-text-secondary)', fontWeight: 600 }}>
                        ${dailyLossUsed.toFixed(2)} / ${parseFloat(maxDailyLoss).toFixed(2)}
                    </span>
                </div>
                <div style={{ height: 6, borderRadius: 3, background: 'rgba(42,53,72,0.8)', overflow: 'hidden' }}>
                    <div style={{
                        width: `${Math.min(dailyLossPct, 100)}%`, height: '100%', borderRadius: 3,
                        background: dailyLossPct > 75 ? 'linear-gradient(90deg,#f59e0b,#f43f5e)' : 'linear-gradient(90deg,#3b82f6,#06b6d4)',
                        transition: 'width 0.5s ease',
                    }} />
                </div>
            </div>

            {/* ── Section: Stop Loss ── */}
            <SectionTitle icon="🛡️" title="Stop Loss" />
            <div style={{ marginBottom: 16 }}>
                {/* ATR Toggle */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <button
                        onClick={() => setUseAtrSl(!useAtrSl)}
                        style={{
                            width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
                            background: useAtrSl ? '#3b82f6' : 'rgba(42,53,72,0.8)',
                            position: 'relative', transition: 'background 0.3s',
                        }}
                    >
                        <div style={{
                            width: 18, height: 18, borderRadius: '50%', background: 'white',
                            position: 'absolute', top: 3, left: useAtrSl ? 23 : 3,
                            transition: 'left 0.3s', boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                        }} />
                    </button>
                    <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                        Dynamic ATR Stop Loss
                    </span>
                </div>

                {useAtrSl ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <SliderInput label="ATR Multiplier" value={atrMultiplier} onChange={setAtrMultiplier}
                            min={0.5} max={4} step={0.1} unit="×" />
                        <SliderInput label="ATR Period" value={atrPeriod} onChange={setAtrPeriod}
                            min={5} max={50} step={1} unit="bars" />
                    </div>
                ) : (
                    <SliderInput label="Fixed Stop Loss" value={stopLoss} onChange={setStopLoss}
                        min={0.1} max={10} step={0.1} unit="%" />
                )}
            </div>

            {/* ── Section: Take Profit ── */}
            <SectionTitle icon="🎯" title="Take Profit" />
            <div style={{ marginBottom: 16 }}>
                <SliderInput label="TP:SL Ratio" value={tpRatio} onChange={setTpRatio}
                    min={1} max={5} step={0.5} unit=":1"
                    hint={`SL distance × ${tpRatio} = TP distance`} />
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    {[1.5, 2, 3].map(r => (
                        <button key={r} onClick={() => setTpRatio(r)} style={{
                            ...presetBtnStyle,
                            background: tpRatio === r ? 'rgba(59,130,246,0.2)' : 'rgba(42,53,72,0.5)',
                            borderColor: tpRatio === r ? '#3b82f6' : 'var(--color-border)',
                            color: tpRatio === r ? '#60a5fa' : 'var(--color-text-muted)',
                        }}>
                            1:{r}
                        </button>
                    ))}
                </div>
            </div>

            {/* ── Section: Position Sizing ── */}
            <SectionTitle icon="📏" title="Position Sizing" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <SliderInput label="Max Position" value={maxPosition} onChange={setMaxPosition}
                    min={0.001} max={1} step={0.01} unit="BTC" />
                <SliderInput label="Risk per Trade" value={riskPerTrade} onChange={setRiskPerTrade}
                    min={0.1} max={5} step={0.1} unit="%" />
            </div>

            {/* ── Section: Drawdown & Limits ── */}
            <SectionTitle icon="🚧" title="Drawdown & Limits" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20 }}>
                <SliderInput label="Max Daily Loss" value={maxDailyLoss} onChange={setMaxDailyLoss}
                    min={10} max={1000} step={10} unit="USDT" />
                <SliderInput label="Max Drawdown" value={maxDrawdown} onChange={setMaxDrawdown}
                    min={1} max={20} step={0.5} unit="%" />
                <SliderInput label="Max Concurrent" value={maxConcurrent} onChange={setMaxConcurrent}
                    min={1} max={10} step={1} unit="trades" />
            </div>

            {/* Save */}
            <button
                className={saved ? 'btn-success' : 'btn-primary'}
                onClick={handleSave}
                disabled={saving}
                style={{ width: '100%', opacity: saving ? 0.6 : 1 }}
            >
                {saving ? '⏳ Saving...' : saved ? '✓ Saved!' : '💾 Save Configuration'}
            </button>
        </div>
    );
}

// ──────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────

function SectionTitle({ icon, title }) {
    return (
        <div style={{
            fontSize: 13, fontWeight: 700,
            color: 'var(--color-text-secondary)',
            marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6,
            borderBottom: '1px solid var(--color-border)', paddingBottom: 6,
        }}>
            <span>{icon}</span> {title}
        </div>
    );
}

function SliderInput({ label, value, onChange, min, max, step, unit, hint }) {
    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <label style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 500 }}>{label}</label>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-primary)', fontFamily: 'monospace' }}>
                    {typeof value === 'number' ? (Number.isInteger(step) ? value : parseFloat(value).toFixed(step < 1 ? (step < 0.1 ? 3 : 1) : 0)) : value} {unit}
                </span>
            </div>
            <input
                type="range"
                min={min} max={max} step={step}
                value={value}
                onChange={e => onChange(parseFloat(e.target.value))}
                style={{
                    width: '100%', height: 6, appearance: 'none', borderRadius: 3,
                    background: `linear-gradient(90deg, #3b82f6 ${((value - min) / (max - min)) * 100}%, rgba(42,53,72,0.8) ${((value - min) / (max - min)) * 100}%)`,
                    cursor: 'pointer', outline: 'none',
                }}
            />
            {hint && <div style={{ fontSize: 10, color: 'var(--color-text-muted)', marginTop: 2 }}>{hint}</div>}
        </div>
    );
}

const badgeStyle = {
    padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
};

const presetBtnStyle = {
    padding: '6px 14px', borderRadius: 8, border: '1px solid var(--color-border)',
    fontSize: 12, fontWeight: 600, cursor: 'pointer', background: 'rgba(42,53,72,0.5)',
    transition: 'all 0.2s',
};

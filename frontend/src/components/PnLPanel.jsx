import { useMemo } from 'react';
import { AreaChart, Area, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export default function PnLPanel({ pnlData, pnlHistory, trades }) {
    // Calculate stats from trades
    const stats = useMemo(() => {
        if (!trades || trades.length === 0) {
            return { totalTrades: 0, wins: 0, losses: 0, winRate: 0, todayPnl: 0, todayTrades: 0 };
        }

        const today = new Date().toDateString();
        let wins = 0, losses = 0, todayPnl = 0, todayTrades = 0;

        trades.forEach(t => {
            if (t.side === 'SELL' && t.pnl !== undefined) {
                if (t.pnl > 0) wins++;
                else if (t.pnl < 0) losses++;
            }

            const tradeDate = t.timestamp ? new Date(t.timestamp).toDateString() : '';
            if (tradeDate === today) {
                todayPnl += (t.pnl || 0);
                todayTrades++;
            }
        });

        const totalClosed = wins + losses;
        const winRate = totalClosed > 0 ? (wins / totalClosed) * 100 : 0;

        return { totalTrades: trades.length, wins, losses, winRate, todayPnl, todayTrades };
    }, [trades]);

    const realized = pnlData?.realized_pnl || 0;
    const unrealized = pnlData?.unrealized_pnl || 0;
    const total = pnlData?.total_pnl || 0;
    const balance = pnlData?.balance || 0;
    const initialBalance = 10000;
    const balanceChange = balance > 0 ? ((balance - initialBalance) / initialBalance) * 100 : 0;

    return (
        <div className="glass-card" style={{ padding: '24px', height: '100%', display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>💰 Profit & Loss</h2>
                <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 13 }}>Performance overview</p>
            </div>

            {/* Main P&L Display */}
            <div style={{
                background: total >= 0
                    ? 'linear-gradient(135deg, rgba(16,185,129,0.08), rgba(16,185,129,0.02))'
                    : 'linear-gradient(135deg, rgba(244,63,94,0.08), rgba(244,63,94,0.02))',
                border: `1px solid ${total >= 0 ? 'rgba(16,185,129,0.2)' : 'rgba(244,63,94,0.2)'}`,
                borderRadius: 12, padding: '16px 18px', marginBottom: 14, textAlign: 'center',
            }}>
                <div style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: 4 }}>TOTAL P&L</div>
                <div style={{
                    fontSize: 30, fontWeight: 900, fontFamily: 'monospace',
                    color: total >= 0 ? '#10b981' : '#f43f5e',
                }}>
                    {total >= 0 ? '+' : ''}${total.toFixed(2)}
                </div>
            </div>

            {/* Stat Cards Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
                <StatCard label="Today P&L" value={`${stats.todayPnl >= 0 ? '+' : ''}$${stats.todayPnl.toFixed(2)}`}
                    color={stats.todayPnl >= 0 ? '#10b981' : '#f43f5e'} />
                <StatCard label="Win Rate" value={`${stats.winRate.toFixed(1)}%`}
                    color={stats.winRate >= 50 ? '#10b981' : stats.winRate > 0 ? '#f59e0b' : '#64748b'} />
                <StatCard label="Realized" value={`${realized >= 0 ? '+' : ''}$${realized.toFixed(2)}`}
                    color={realized >= 0 ? '#10b981' : '#f43f5e'} />
                <StatCard label="Unrealized" value={`${unrealized >= 0 ? '+' : ''}$${unrealized.toFixed(2)}`}
                    color={unrealized >= 0 ? '#10b981' : '#f43f5e'} />
            </div>

            {/* Wins/Losses Bar */}
            <div style={{
                display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14,
                padding: '10px 14px', borderRadius: 10,
                background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)',
            }}>
                <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontSize: 11, color: '#10b981', fontWeight: 600 }}>W {stats.wins}</span>
                        <span style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 600 }}>{stats.totalTrades} trades</span>
                        <span style={{ fontSize: 11, color: '#f43f5e', fontWeight: 600 }}>L {stats.losses}</span>
                    </div>
                    <div style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: 'rgba(42,53,72,0.8)' }}>
                        <div style={{
                            width: `${stats.wins + stats.losses > 0 ? (stats.wins / (stats.wins + stats.losses)) * 100 : 50}%`,
                            background: '#10b981', borderRadius: '3px 0 0 3px', transition: 'width 0.5s',
                        }} />
                        <div style={{
                            flex: 1, background: '#f43f5e', borderRadius: '0 3px 3px 0',
                        }} />
                    </div>
                </div>
            </div>

            {/* Capital Comparison */}
            <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '10px 14px', borderRadius: 10,
                background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)', marginBottom: 14,
            }}>
                <div>
                    <div style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 600 }}>Initial</div>
                    <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'monospace' }}>${initialBalance.toLocaleString()}</div>
                </div>
                <div style={{ fontSize: 18, color: 'var(--color-text-muted)' }}>→</div>
                <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 600 }}>Current</div>
                    <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'monospace', color: balanceChange >= 0 ? '#10b981' : '#f43f5e' }}>
                        ${balance > 0 ? balance.toLocaleString(undefined, { maximumFractionDigits: 2 }) : initialBalance.toLocaleString()}
                        <span style={{ fontSize: 10, marginLeft: 4 }}>({balanceChange >= 0 ? '+' : ''}{balanceChange.toFixed(2)}%)</span>
                    </div>
                </div>
            </div>

            {/* P&L History Chart */}
            <div style={{ flex: 1, minHeight: 80 }}>
                {pnlHistory && pnlHistory.length > 1 ? (
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={pnlHistory}>
                            <defs>
                                <linearGradient id="pnlGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor={total >= 0 ? '#10b981' : '#f43f5e'} stopOpacity={0.3} />
                                    <stop offset="100%" stopColor={total >= 0 ? '#10b981' : '#f43f5e'} stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <XAxis dataKey="time" hide />
                            <YAxis hide domain={['auto', 'auto']} />
                            <Tooltip
                                contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }}
                                labelStyle={{ color: '#94a3b8' }}
                            />
                            <Area type="monotone" dataKey="total_pnl" stroke={total >= 0 ? '#10b981' : '#f43f5e'}
                                fill="url(#pnlGrad)" strokeWidth={2} dot={false} />
                        </AreaChart>
                    </ResponsiveContainer>
                ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--color-text-muted)', fontSize: 12 }}>
                        P&L chart will appear when the bot is running
                    </div>
                )}
            </div>
        </div>
    );
}

function StatCard({ label, value, color }) {
    return (
        <div style={{
            padding: '10px 12px', borderRadius: 10,
            background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)',
        }}>
            <div style={{ fontSize: 10, color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: 2 }}>{label}</div>
            <div style={{ fontSize: 16, fontWeight: 800, fontFamily: 'monospace', color }}>{value}</div>
        </div>
    );
}

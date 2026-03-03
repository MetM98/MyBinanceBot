import { useState, useMemo } from 'react';

export default function TradeLog({ trades }) {
    const [symbolFilter, setSymbolFilter] = useState('all');
    const [dateFilter, setDateFilter] = useState('all'); // all, today, week
    const [sortField, setSortField] = useState('timestamp');
    const [sortDir, setSortDir] = useState('desc');

    // Get unique symbols
    const symbols = useMemo(() => {
        const s = new Set(trades?.map(t => t.symbol) || []);
        return ['all', ...Array.from(s)];
    }, [trades]);

    // Filter and sort
    const filteredTrades = useMemo(() => {
        if (!trades || trades.length === 0) return [];

        let result = [...trades];

        // Symbol filter
        if (symbolFilter !== 'all') {
            result = result.filter(t => t.symbol === symbolFilter);
        }

        // Date filter
        if (dateFilter !== 'all') {
            const now = new Date();
            const cutoff = dateFilter === 'today'
                ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
                : new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

            result = result.filter(t => {
                if (!t.timestamp) return false;
                return new Date(t.timestamp) >= cutoff;
            });
        }

        // Sort
        result.sort((a, b) => {
            let valA = a[sortField], valB = b[sortField];
            if (sortField === 'timestamp') {
                valA = new Date(valA || 0).getTime();
                valB = new Date(valB || 0).getTime();
            }
            if (typeof valA === 'string') return sortDir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
            return sortDir === 'asc' ? (valA || 0) - (valB || 0) : (valB || 0) - (valA || 0);
        });

        return result;
    }, [trades, symbolFilter, dateFilter, sortField, sortDir]);

    const handleSort = (field) => {
        if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
        else { setSortField(field); setSortDir('desc'); }
    };

    const totalCount = trades?.length || 0;

    return (
        <div className="glass-card" style={{ padding: '20px 24px', height: '100%', display: 'flex', flexDirection: 'column' }}>
            {/* Header + Filters */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>📋 Trade Log</h2>
                    <span style={{ ...badgeStyle, background: 'rgba(139,92,246,0.12)', color: '#a78bfa' }}>
                        {filteredTrades.length}/{totalCount}
                    </span>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                    {/* Date filter */}
                    <select value={dateFilter} onChange={e => setDateFilter(e.target.value)} style={selectStyle}>
                        <option value="all">All Time</option>
                        <option value="today">Today</option>
                        <option value="week">Last 7 Days</option>
                    </select>

                    {/* Symbol filter */}
                    <select value={symbolFilter} onChange={e => setSymbolFilter(e.target.value)} style={selectStyle}>
                        {symbols.map(s => (
                            <option key={s} value={s}>{s === 'all' ? 'All Symbols' : s}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Table */}
            <div style={{ flex: 1, overflow: 'auto', borderRadius: 10 }}>
                {filteredTrades.length === 0 ? (
                    <div style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                        height: '100%', padding: 40, color: 'var(--color-text-muted)', gap: 12,
                    }}>
                        <div style={{ fontSize: 48 }}>📝</div>
                        <div>No trades yet</div>
                        <div style={{ fontSize: 12 }}>Trades will appear here when the bot starts trading</div>
                    </div>
                ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                        <thead>
                            <tr>
                                {columns.map(col => (
                                    <th key={col.key} onClick={() => handleSort(col.key)} style={{
                                        ...thStyle,
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                    }}>
                                        {col.label}
                                        {sortField === col.key && (
                                            <span style={{ marginLeft: 4 }}>{sortDir === 'asc' ? '↑' : '↓'}</span>
                                        )}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {filteredTrades.map((trade, i) => (
                                <tr key={i} style={{
                                    borderBottom: '1px solid var(--color-border)',
                                    transition: 'background 0.15s',
                                }}
                                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(59,130,246,0.05)'}
                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                >
                                    {/* Symbol */}
                                    <td style={tdStyle}>
                                        <span style={{ fontWeight: 600 }}>{trade.symbol}</span>
                                    </td>

                                    {/* Side */}
                                    <td style={tdStyle}>
                                        <span style={{
                                            padding: '3px 8px', borderRadius: 5, fontSize: 11, fontWeight: 700,
                                            background: trade.side === 'BUY' ? 'rgba(16,185,129,0.12)' : 'rgba(244,63,94,0.12)',
                                            color: trade.side === 'BUY' ? '#10b981' : '#f43f5e',
                                        }}>
                                            {trade.side}
                                        </span>
                                    </td>

                                    {/* Entry Price */}
                                    <td style={{ ...tdStyle, fontFamily: 'monospace', fontWeight: 600 }}>
                                        ${trade.price?.toFixed(2) || '—'}
                                    </td>

                                    {/* Exit Price (entry + pnl/qty gives approx exit) */}
                                    <td style={{ ...tdStyle, fontFamily: 'monospace' }}>
                                        {trade.side === 'SELL' && trade.price ? `$${trade.price.toFixed(2)}` : '—'}
                                    </td>

                                    {/* Quantity */}
                                    <td style={{ ...tdStyle, fontFamily: 'monospace' }}>
                                        {trade.quantity?.toFixed(6) || '—'}
                                    </td>

                                    {/* P&L */}
                                    <td style={{
                                        ...tdStyle, fontFamily: 'monospace', fontWeight: 700,
                                        color: (trade.pnl || 0) > 0 ? '#10b981' : (trade.pnl || 0) < 0 ? '#f43f5e' : 'var(--color-text-muted)',
                                    }}>
                                        {trade.pnl !== undefined && trade.pnl !== 0
                                            ? `${trade.pnl > 0 ? '+' : ''}$${trade.pnl.toFixed(2)}`
                                            : '—'}
                                    </td>

                                    {/* Strategy */}
                                    <td style={tdStyle}>
                                        <span style={{
                                            padding: '2px 8px', borderRadius: 4, fontSize: 10, fontWeight: 600,
                                            background: 'rgba(59,130,246,0.1)', color: '#60a5fa',
                                        }}>
                                            {trade.strategy || '—'}
                                        </span>
                                    </td>

                                    {/* Timestamp */}
                                    <td style={{ ...tdStyle, color: 'var(--color-text-muted)', fontSize: 11 }}>
                                        {trade.timestamp ? new Date(trade.timestamp).toLocaleString() : '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}

const columns = [
    { key: 'symbol', label: 'Symbol' },
    { key: 'side', label: 'Type' },
    { key: 'price', label: 'Entry Price' },
    { key: 'price', label: 'Exit Price' },
    { key: 'quantity', label: 'Qty' },
    { key: 'pnl', label: 'P&L' },
    { key: 'strategy', label: 'Strategy' },
    { key: 'timestamp', label: 'Timestamp' },
];

const badgeStyle = {
    padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
    border: '1px solid rgba(139,92,246,0.25)',
};

const selectStyle = {
    background: 'var(--color-bg-secondary)', color: 'var(--color-text-primary)',
    border: '1px solid var(--color-border)', borderRadius: 8,
    padding: '6px 10px', fontSize: 12, fontWeight: 500, cursor: 'pointer',
    outline: 'none',
};

const thStyle = {
    padding: '10px 12px', textAlign: 'left',
    color: 'var(--color-text-muted)', fontWeight: 600, fontSize: 11, textTransform: 'uppercase',
    letterSpacing: '0.05em',
    borderBottom: '2px solid var(--color-border)',
    position: 'sticky', top: 0,
    background: 'var(--color-bg-secondary)',
};

const tdStyle = {
    padding: '10px 12px',
    whiteSpace: 'nowrap',
};

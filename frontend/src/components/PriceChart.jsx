import { useEffect, useRef, useMemo } from 'react';
import { createChart, CandlestickSeries, LineSeries } from 'lightweight-charts';

export default function PriceChart({ priceHistory, currentPrice, symbol, trades }) {
    const chartContainerRef = useRef(null);
    const chartRef = useRef(null);
    const candleSeriesRef = useRef(null);
    const bbUpperRef = useRef(null);
    const bbLowerRef = useRef(null);
    const bbMiddleRef = useRef(null);
    const markersRef = useRef([]);
    const initDone = useRef(false);

    // Build candles from tick data (aggregate into 10-second candles)
    const candles = useMemo(() => {
        if (!priceHistory || priceHistory.length === 0) return [];

        const bucketSize = 10000; // 10 seconds in ms
        const buckets = {};

        priceHistory.forEach(tick => {
            const ts = new Date(tick.time).getTime();
            const bucket = Math.floor(ts / bucketSize) * bucketSize;

            if (!buckets[bucket]) {
                buckets[bucket] = { time: bucket / 1000, open: tick.price, high: tick.price, low: tick.price, close: tick.price };
            } else {
                buckets[bucket].high = Math.max(buckets[bucket].high, tick.price);
                buckets[bucket].low = Math.min(buckets[bucket].low, tick.price);
                buckets[bucket].close = tick.price;
            }
        });

        return Object.values(buckets).sort((a, b) => a.time - b.time);
    }, [priceHistory]);

    // Calculate Bollinger Bands
    const bollingerBands = useMemo(() => {
        if (candles.length < 20) return { upper: [], middle: [], lower: [] };

        const period = 20;
        const upper = [], middle = [], lower = [];

        for (let i = period - 1; i < candles.length; i++) {
            const slice = candles.slice(i - period + 1, i + 1);
            const closes = slice.map(c => c.close);
            const mean = closes.reduce((a, b) => a + b, 0) / period;
            const std = Math.sqrt(closes.reduce((sum, v) => sum + (v - mean) ** 2, 0) / period);

            middle.push({ time: candles[i].time, value: mean });
            upper.push({ time: candles[i].time, value: mean + 2 * std });
            lower.push({ time: candles[i].time, value: mean - 2 * std });
        }

        return { upper, middle, lower };
    }, [candles]);

    // Init chart
    useEffect(() => {
        if (!chartContainerRef.current || initDone.current) return;
        initDone.current = true;

        try {
            const chart = createChart(chartContainerRef.current, {
                layout: {
                    background: { color: 'transparent' },
                    textColor: '#94a3b8',
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 11,
                },
                grid: {
                    vertLines: { color: 'rgba(42, 53, 72, 0.4)' },
                    horzLines: { color: 'rgba(42, 53, 72, 0.4)' },
                },
                rightPriceScale: { borderColor: 'rgba(42, 53, 72, 0.6)' },
                timeScale: {
                    borderColor: 'rgba(42, 53, 72, 0.6)',
                    timeVisible: true,
                    secondsVisible: true,
                },
                width: chartContainerRef.current.clientWidth,
                height: 360,
            });

            const candleSeries = chart.addSeries(CandlestickSeries, {
                upColor: '#10b981',
                downColor: '#f43f5e',
                borderUpColor: '#10b981',
                borderDownColor: '#f43f5e',
                wickUpColor: '#10b98188',
                wickDownColor: '#f43f5e88',
            });

            const bbUpper = chart.addSeries(LineSeries, {
                color: 'rgba(59, 130, 246, 0.35)',
                lineWidth: 1,
                lineStyle: 2,
                crosshairMarkerVisible: false,
                priceLineVisible: false,
                lastValueVisible: false,
            });
            const bbMiddle = chart.addSeries(LineSeries, {
                color: 'rgba(139, 92, 246, 0.5)',
                lineWidth: 1,
                crosshairMarkerVisible: false,
                priceLineVisible: false,
                lastValueVisible: false,
            });
            const bbLower = chart.addSeries(LineSeries, {
                color: 'rgba(59, 130, 246, 0.35)',
                lineWidth: 1,
                lineStyle: 2,
                crosshairMarkerVisible: false,
                priceLineVisible: false,
                lastValueVisible: false,
            });

            chartRef.current = chart;
            candleSeriesRef.current = candleSeries;
            bbUpperRef.current = bbUpper;
            bbMiddleRef.current = bbMiddle;
            bbLowerRef.current = bbLower;

            const handleResize = () => {
                if (chartContainerRef.current) {
                    chart.applyOptions({ width: chartContainerRef.current.clientWidth });
                }
            };
            window.addEventListener('resize', handleResize);

            return () => {
                window.removeEventListener('resize', handleResize);
                chart.remove();
                initDone.current = false;
            };
        } catch (err) {
            console.error('Error creating chart:', err);
            initDone.current = false;
        }
    }, []);

    // Update data
    useEffect(() => {
        if (!candleSeriesRef.current || candles.length === 0) return;

        try {
            candleSeriesRef.current.setData(candles);

            if (bollingerBands.upper.length > 0) {
                bbUpperRef.current?.setData(bollingerBands.upper);
                bbMiddleRef.current?.setData(bollingerBands.middle);
                bbLowerRef.current?.setData(bollingerBands.lower);
            }

            // Order markers
            if (trades && trades.length > 0) {
                const markers = trades
                    .filter(t => t.timestamp)
                    .map(t => ({
                        time: Math.floor(new Date(t.timestamp).getTime() / 1000),
                        position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
                        color: t.side === 'BUY' ? '#10b981' : '#f43f5e',
                        shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown',
                        text: `${t.side}`,
                    }))
                    .sort((a, b) => a.time - b.time);

                const key = JSON.stringify(markers);
                if (key !== JSON.stringify(markersRef.current)) {
                    candleSeriesRef.current.setMarkers(markers);
                    markersRef.current = markers;
                }
            }

            chartRef.current?.timeScale().fitContent();
        } catch (err) {
            console.error('Error updating chart data:', err);
        }
    }, [candles, bollingerBands, trades]);

    // Price change
    const firstPrice = priceHistory?.[0]?.price || 0;
    const change = currentPrice && firstPrice ? currentPrice - firstPrice : 0;
    const changePct = firstPrice ? (change / firstPrice) * 100 : 0;
    const isPositive = change >= 0;

    return (
        <div className="glass-card" style={{ padding: '20px 24px', height: '100%', display: 'flex', flexDirection: 'column' }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>📈 {symbol || 'BTCUSDT'}</h2>
                        <span className="badge badge-live" style={{ fontSize: 10 }}>LIVE</span>
                    </div>
                    <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 12 }}>
                        Candlestick chart with Bollinger Bands
                    </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 24, fontWeight: 800, fontFamily: 'monospace', color: 'var(--color-text-primary)' }}>
                        ${currentPrice ? currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                    </div>
                    <div style={{
                        fontSize: 13, fontWeight: 600, fontFamily: 'monospace',
                        color: isPositive ? '#10b981' : '#f43f5e',
                    }}>
                        {isPositive ? '▲' : '▼'} {change >= 0 ? '+' : ''}{change.toFixed(2)} ({changePct.toFixed(3)}%)
                    </div>
                </div>
            </div>

            {/* Legend */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 8, fontSize: 11, color: 'var(--color-text-muted)' }}>
                <span><span style={{ display: 'inline-block', width: 10, height: 3, background: 'rgba(139,92,246,0.5)', borderRadius: 1, marginRight: 4 }} />BB Middle</span>
                <span><span style={{ display: 'inline-block', width: 10, height: 3, background: 'rgba(59,130,246,0.35)', borderRadius: 1, marginRight: 4 }} />BB Upper/Lower</span>
                <span><span style={{ color: '#10b981', marginRight: 4 }}>▲</span>BUY</span>
                <span><span style={{ color: '#f43f5e', marginRight: 4 }}>▼</span>SELL</span>
            </div>

            {/* Chart */}
            <div ref={chartContainerRef} style={{ flex: 1, minHeight: 360 }}>
                {candles.length === 0 && (
                    <div style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                        height: '100%', color: 'var(--color-text-muted)', gap: 12,
                    }}>
                        <div style={{ fontSize: 48 }}>📊</div>
                        <div>Waiting for price data...</div>
                        <div style={{ fontSize: 12 }}>Start the bot to see the live candlestick chart</div>
                    </div>
                )}
            </div>
        </div>
    );
}

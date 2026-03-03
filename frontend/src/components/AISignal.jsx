import { useState, useEffect } from 'react';

const signalStyles = {
    BUY: {
        bg: 'linear-gradient(135deg, rgba(16, 185, 129, 0.15), rgba(16, 185, 129, 0.05))',
        border: 'rgba(16, 185, 129, 0.3)',
        color: '#10b981',
        glow: '0 0 30px rgba(16, 185, 129, 0.15)',
        icon: '🟢',
        label: 'BUY',
    },
    SELL: {
        bg: 'linear-gradient(135deg, rgba(244, 63, 94, 0.15), rgba(244, 63, 94, 0.05))',
        border: 'rgba(244, 63, 94, 0.3)',
        color: '#f43f5e',
        glow: '0 0 30px rgba(244, 63, 94, 0.15)',
        icon: '🔴',
        label: 'SELL',
    },
    HOLD: {
        bg: 'linear-gradient(135deg, rgba(245, 158, 11, 0.15), rgba(245, 158, 11, 0.05))',
        border: 'rgba(245, 158, 11, 0.3)',
        color: '#f59e0b',
        glow: '0 0 30px rgba(245, 158, 11, 0.15)',
        icon: '🟡',
        label: 'HOLD',
    },
};

export default function AISignal({ aiSignalData }) {
    const signal = aiSignalData?.signal || 'HOLD';
    const confidence = aiSignalData?.confidence || 0;
    const accuracy = aiSignalData?.accuracy || 0;
    const trained = aiSignalData?.trained || false;
    const reason = aiSignalData?.reason || '';
    const features = aiSignalData?.features || {};

    const style = signalStyles[signal] || signalStyles.HOLD;

    // Confidence bar color
    const getConfidenceColor = (pct) => {
        if (pct >= 70) return '#10b981';
        if (pct >= 50) return '#f59e0b';
        return '#f43f5e';
    };

    return (
        <div className="glass-card" style={{ padding: '24px', height: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>🧠 AI Signal</h2>
                    <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 13 }}>
                        Random Forest prediction
                    </p>
                </div>
                <span style={{
                    padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                    background: trained ? 'rgba(16, 185, 129, 0.12)' : 'rgba(100, 116, 139, 0.15)',
                    color: trained ? '#10b981' : '#64748b',
                }}>
                    {trained ? `✓ Trained (${accuracy}%)` : '⏳ Training...'}
                </span>
            </div>

            {/* Main Signal Display */}
            <div style={{
                background: style.bg,
                border: `1px solid ${style.border}`,
                borderRadius: 14,
                padding: '20px 24px',
                boxShadow: style.glow,
                marginBottom: 16,
                textAlign: 'center',
                transition: 'all 0.5s ease',
            }}>
                <div style={{ fontSize: 32, marginBottom: 4 }}>{style.icon}</div>
                <div style={{
                    fontSize: 28, fontWeight: 900, color: style.color,
                    letterSpacing: '0.05em', marginBottom: 4,
                }}>
                    {style.label}
                </div>

                {/* Confidence Bar */}
                <div style={{ marginTop: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 600 }}>CONFIDENCE</span>
                        <span style={{
                            fontSize: 14, fontWeight: 800,
                            color: getConfidenceColor(confidence),
                        }}>
                            {confidence.toFixed(1)}%
                        </span>
                    </div>
                    <div style={{
                        height: 8, borderRadius: 4,
                        background: 'rgba(42, 53, 72, 0.8)', overflow: 'hidden',
                    }}>
                        <div style={{
                            width: `${Math.min(confidence, 100)}%`,
                            height: '100%', borderRadius: 4,
                            background: `linear-gradient(90deg, ${style.color}88, ${style.color})`,
                            transition: 'width 0.6s ease',
                        }} />
                    </div>
                </div>
            </div>

            {/* Feature Indicators */}
            {features && Object.keys(features).length > 0 && (
                <div style={{
                    background: 'var(--color-bg-secondary)',
                    borderRadius: 10,
                    padding: '12px 14px',
                    border: '1px solid var(--color-border)',
                    marginBottom: 12,
                }}>
                    <div style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: 8 }}>
                        FEATURE VALUES
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        {features.rsi !== undefined && (
                            <FeatureItem
                                label="RSI"
                                value={features.rsi}
                                color={features.rsi > 70 ? '#f43f5e' : features.rsi < 30 ? '#10b981' : '#94a3b8'}
                            />
                        )}
                        {features.macd !== undefined && (
                            <FeatureItem
                                label="MACD"
                                value={features.macd.toFixed(2)}
                                color={features.macd > 0 ? '#10b981' : '#f43f5e'}
                            />
                        )}
                        {features.macd_signal !== undefined && (
                            <FeatureItem
                                label="MACD Sig"
                                value={features.macd_signal.toFixed(2)}
                                color="#94a3b8"
                            />
                        )}
                        {features.bb_pct_b !== undefined && (
                            <FeatureItem
                                label="BB %B"
                                value={(features.bb_pct_b * 100).toFixed(1) + '%'}
                                color={features.bb_pct_b > 0.8 ? '#f43f5e' : features.bb_pct_b < 0.2 ? '#10b981' : '#94a3b8'}
                            />
                        )}
                    </div>
                </div>
            )}

            {/* Reason */}
            {reason && (
                <div style={{
                    fontSize: 12, color: 'var(--color-text-muted)',
                    padding: '8px 12px', borderRadius: 8,
                    background: 'rgba(42, 53, 72, 0.3)',
                    lineHeight: 1.5,
                }}>
                    💬 {reason}
                </div>
            )}
        </div>
    );
}

function FeatureItem({ label, value, color }) {
    return (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{label}</span>
            <span style={{ fontSize: 13, fontWeight: 700, fontFamily: 'monospace', color }}>
                {value}
            </span>
        </div>
    );
}

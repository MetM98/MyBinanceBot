import { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Custom hook for managing WebSocket connection to the trading bot backend.
 * Features auto-reconnect and message dispatching by type.
 */
export default function useWebSocket(url = 'ws://localhost:8000/ws') {
    const wsRef = useRef(null);
    const reconnectTimer = useRef(null);
    const [isConnected, setIsConnected] = useState(false);
    const [lastMessage, setLastMessage] = useState(null);

    // Separate state channels
    const [priceData, setPriceData] = useState(null);
    const [pnlData, setPnlData] = useState(null);
    const [tradeData, setTradeData] = useState(null);
    const [statusData, setStatusData] = useState(null);
    const [errorData, setErrorData] = useState(null);
    const [aiSignalData, setAiSignalData] = useState(null);
    const [trades, setTrades] = useState([]);
    const [priceHistory, setPriceHistory] = useState([]);
    const [pnlHistory, setPnlHistory] = useState([]);

    const connect = useCallback(() => {
        try {
            const ws = new WebSocket(url);
            wsRef.current = ws;

            ws.onopen = () => {
                console.log('WebSocket connected');
                setIsConnected(true);
                setErrorData(null);
            };

            ws.onmessage = (event) => {
                try {
                    const message = JSON.parse(event.data);
                    setLastMessage(message);

                    switch (message.type) {
                        case 'price':
                            setPriceData(message.data);
                            if (message.data?.history) {
                                setPriceHistory(message.data.history);
                            }
                            break;

                        case 'pnl':
                            setPnlData(message.data);
                            setPnlHistory(prev => {
                                const updated = [...prev, { ...message.data, time: new Date().toLocaleTimeString() }];
                                return updated.slice(-60);
                            });
                            break;

                        case 'trade':
                            setTradeData(message.data);
                            setTrades(prev => {
                                const updated = [message.data, ...prev];
                                return updated.slice(0, 100);
                            });
                            break;

                        case 'status':
                            setStatusData(message.data);
                            break;

                        case 'error':
                            setErrorData(message.data);
                            break;

                        case 'ai_signal':
                            setAiSignalData(message.data);
                            break;

                        case 'heartbeat':
                        case 'pong':
                            break;

                        default:
                            console.log('Unknown message type:', message.type);
                    }
                } catch (err) {
                    console.error('Error parsing WS message:', err);
                }
            };

            ws.onclose = () => {
                console.log('WebSocket disconnected');
                setIsConnected(false);
                // Auto-reconnect after 3 seconds
                reconnectTimer.current = setTimeout(() => {
                    console.log('Attempting reconnect...');
                    connect();
                }, 3000);
            };

            ws.onerror = (error) => {
                console.error('WebSocket error:', error);
                ws.close();
            };
        } catch (err) {
            console.error('Failed to create WebSocket:', err);
            reconnectTimer.current = setTimeout(connect, 3000);
        }
    }, [url]);

    useEffect(() => {
        connect();
        return () => {
            if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
            if (wsRef.current) wsRef.current.close();
        };
    }, [connect]);

    const sendMessage = useCallback((data) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(data));
        }
    }, []);

    return {
        isConnected,
        lastMessage,
        priceData,
        pnlData,
        tradeData,
        statusData,
        errorData,
        aiSignalData,
        trades,
        priceHistory,
        pnlHistory,
        sendMessage,
    };
}

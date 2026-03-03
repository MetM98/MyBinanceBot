"""
API Routes for the Trading Bot.
REST endpoints + WebSocket for real-time streaming.
"""

import asyncio
import json
import logging
from typing import List

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_session
from db.models import Order, PnLSnapshot
from bot.engine import bot
from config import settings

logger = logging.getLogger(__name__)

router = APIRouter()


# ──────────────────────────────────────────────
# WebSocket Connection Manager
# ──────────────────────────────────────────────

class ConnectionManager:
    """Manages active WebSocket connections."""

    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
        logger.info(f"WebSocket client connected. Total: {len(self.active_connections)}")

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)
        logger.info(f"WebSocket client disconnected. Total: {len(self.active_connections)}")

    async def broadcast(self, data: dict):
        """Send data to all connected WebSocket clients."""
        disconnected = []
        for connection in self.active_connections:
            try:
                await connection.send_json(data)
            except Exception:
                disconnected.append(connection)

        for conn in disconnected:
            self.active_connections.remove(conn)


manager = ConnectionManager()


# Set the broadcast callback on the bot
async def broadcast_to_ws(data: dict):
    await manager.broadcast(data)

bot.set_broadcast_callback(broadcast_to_ws)


# ──────────────────────────────────────────────
# WebSocket Endpoint
# ──────────────────────────────────────────────

@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """WebSocket endpoint for real-time updates."""
    await manager.connect(websocket)
    try:
        # Send initial status
        await websocket.send_json({
            "type": "status",
            "data": bot.get_status(),
        })

        # Keep connection alive and listen for client messages
        while True:
            try:
                data = await asyncio.wait_for(websocket.receive_text(), timeout=30)
                # Handle client commands via WebSocket
                msg = json.loads(data)
                msg_type = msg.get("type", "")

                if msg_type == "ping":
                    await websocket.send_json({"type": "pong"})

            except asyncio.TimeoutError:
                # Send heartbeat
                try:
                    await websocket.send_json({"type": "heartbeat"})
                except Exception:
                    break

    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        manager.disconnect(websocket)


# ──────────────────────────────────────────────
# REST API Endpoints
# ──────────────────────────────────────────────

@router.get("/api/status")
async def get_status():
    """Get current bot status."""
    return bot.get_status()


@router.post("/api/bot/start")
async def start_bot(strategy: str = None, symbol: str = None):
    """Start the trading bot."""
    try:
        await bot.start(strategy_name=strategy, symbol=symbol)
        return {"status": "started", "strategy": bot.strategy_name, "symbol": bot.symbol}
    except Exception as e:
        return {"status": "error", "message": str(e)}


@router.post("/api/bot/stop")
async def stop_bot():
    """Stop the trading bot."""
    await bot.stop()
    return {"status": "stopped"}


@router.get("/api/trades")
async def get_trades(
    limit: int = 50,
    session: AsyncSession = Depends(get_session),
):
    """Get recent trades from database."""
    result = await session.execute(
        select(Order).order_by(desc(Order.id)).limit(limit)
    )
    orders = result.scalars().all()
    return [order.to_dict() for order in orders]


@router.get("/api/trades/live")
async def get_live_trades():
    """Get recent trades from memory (current session)."""
    return bot.recent_trades[-50:]


@router.get("/api/pnl")
async def get_pnl(
    limit: int = 100,
    session: AsyncSession = Depends(get_session),
):
    """Get PnL history from database."""
    result = await session.execute(
        select(PnLSnapshot).order_by(desc(PnLSnapshot.id)).limit(limit)
    )
    snapshots = result.scalars().all()
    return [snap.to_dict() for snap in snapshots]


@router.get("/api/pnl/current")
async def get_current_pnl():
    """Get current PnL (live)."""
    if bot.running:
        return bot._calculate_pnl()
    return {
        "realized_pnl": 0,
        "unrealized_pnl": 0,
        "total_pnl": 0,
        "balance": settings.SIM_STARTING_BALANCE,
        "position": 0,
        "entry_price": 0,
        "current_price": 0,
    }


@router.get("/api/config")
async def get_config():
    """Get current configuration."""
    return {
        "trading_pair": bot.symbol,
        "trading_mode": bot.mode,
        "strategy": bot.strategy_name,
        "available_pairs": settings.AVAILABLE_PAIRS,
        "available_strategies": list(bot.__class__.__mro__[0].__module__ and ["scalping", "trend_following", "arbitrage"]),
        "risk": bot.risk_manager.get_params(),
        "sim_starting_balance": settings.SIM_STARTING_BALANCE,
    }


@router.put("/api/config")
async def update_config(config: dict):
    """Update bot configuration."""
    if "trading_pair" in config:
        bot.symbol = config["trading_pair"]
    if "strategy" in config:
        bot.strategy_name = config["strategy"]
    if "trading_mode" in config:
        bot.mode = config["trading_mode"]

    # Forward any risk params to the risk manager
    risk_keys = [
        "max_position_size", "risk_per_trade_pct", "stop_loss_pct",
        "use_atr_stop_loss", "atr_multiplier", "atr_period",
        "take_profit_ratio", "max_daily_loss", "max_drawdown_pct",
        "max_concurrent_trades",
    ]
    risk_updates = {k: config[k] for k in risk_keys if k in config}
    if risk_updates:
        bot.risk_manager.update_params(**risk_updates)

    return {"status": "updated", "config": await get_config()}


@router.get("/api/config/risk")
async def get_risk_config():
    """Get current risk parameters."""
    return bot.risk_manager.get_params()


@router.put("/api/config/risk")
async def update_risk_config(config: dict):
    """Update risk configuration."""
    bot.risk_manager.update_params(**config)
    return {"status": "updated", "risk": bot.risk_manager.get_params()}


@router.get("/api/price/history")
async def get_price_history():
    """Get price history from current session."""
    return bot.price_history


# ──────────────────────────────────────────────
# AI Signal Endpoints
# ──────────────────────────────────────────────

@router.get("/api/ai/signal/{symbol}")
async def get_ai_signal(symbol: str):
    """Get current AI signal with confidence score for a symbol."""
    from bot.ai_signal import ai_signal_generator
    signal = ai_signal_generator.predict(symbol.upper())
    return signal


@router.get("/api/ai/status")
async def get_ai_status():
    """Get AI model status."""
    from bot.ai_signal import ai_signal_generator
    return {
        "trained": ai_signal_generator.is_trained,
        "accuracy": round(ai_signal_generator.accuracy * 100, 1),
        "last_train_time": ai_signal_generator.last_train_time,
        "enabled": bot.ai_enabled,
    }

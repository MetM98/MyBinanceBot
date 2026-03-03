"""
Trading Bot Engine.
Central orchestrator: connects to Binance, runs selected strategy,
processes signals through risk manager, executes trades (sim or real).
"""

import asyncio
import logging
import random
from datetime import datetime, timezone
from typing import Optional, Callable, Any

from binance import AsyncClient
from binance.exceptions import BinanceAPIException

from config import settings
from bot.risk_manager import RiskManager, Signal
from bot.ai_signal import ai_signal_generator
from strategies.scalping import ScalpingStrategy
from strategies.trend_following import TrendFollowingStrategy
from strategies.arbitrage import ArbitrageStrategy
from db.database import async_session
from db.models import Order, PnLSnapshot

logger = logging.getLogger(__name__)

STRATEGIES = {
    "scalping": ScalpingStrategy,
    "trend_following": TrendFollowingStrategy,
    "arbitrage": ArbitrageStrategy,
}


class TradingBot:
    """Main trading bot engine."""

    def __init__(self):
        self.running = False
        self.strategy_name = settings.DEFAULT_STRATEGY
        self.strategy = None
        self.risk_manager = RiskManager(
            max_position_size=settings.MAX_POSITION_SIZE,
            stop_loss_pct=settings.STOP_LOSS_PCT,
            max_daily_loss=settings.MAX_DAILY_LOSS,
        )
        self.symbol = settings.TRADING_PAIR
        self.mode = settings.TRADING_MODE
        self.client: Optional[AsyncClient] = None

        # Simulation state
        self.sim_balance = settings.SIM_STARTING_BALANCE
        self.sim_position = 0.0  # Current position in base currency
        self.sim_entry_price = 0.0
        self.sim_realized_pnl = 0.0

        # Market data
        self.current_price = 0.0
        self.price_history: list[dict] = []

        # Trade log
        self.recent_trades: list[dict] = []

        # AI signal generator
        self.ai = ai_signal_generator
        self.ai_enabled = True

        # Callbacks for WebSocket broadcasting
        self._broadcast_callback: Optional[Callable] = None
        self._task: Optional[asyncio.Task] = None

    def set_broadcast_callback(self, callback: Callable):
        """Set callback function for broadcasting updates to WebSocket clients."""
        self._broadcast_callback = callback

    async def _broadcast(self, data: dict):
        """Send data to all connected WebSocket clients."""
        if self._broadcast_callback:
            await self._broadcast_callback(data)

    async def start(self, strategy_name: str = None, symbol: str = None):
        """Start the trading bot."""
        if self.running:
            logger.warning("Bot is already running")
            return

        if strategy_name:
            self.strategy_name = strategy_name
        if symbol:
            self.symbol = symbol

        # Initialize strategy
        strategy_class = STRATEGIES.get(self.strategy_name)
        if not strategy_class:
            raise ValueError(f"Unknown strategy: {self.strategy_name}")
        self.strategy = strategy_class()

        # Connect to Binance
        try:
            if settings.BINANCE_API_KEY and settings.BINANCE_SECRET_KEY:
                self.client = await AsyncClient.create(
                    api_key=settings.BINANCE_API_KEY,
                    api_secret=settings.BINANCE_SECRET_KEY,
                )
            else:
                self.client = await AsyncClient.create()
                logger.info("Connected to Binance without API keys (public data only)")
        except Exception as e:
            logger.warning(f"Could not connect to Binance API: {e}. Using simulation data.")
            self.client = None

        self.running = True
        self.sim_balance = settings.SIM_STARTING_BALANCE
        self.sim_position = 0.0
        self.sim_entry_price = 0.0
        self.sim_realized_pnl = 0.0
        self.price_history = []
        self.recent_trades = []

        logger.info(f"Bot started: strategy={self.strategy_name}, symbol={self.symbol}, mode={self.mode}")

        # Initialize AI model (train in background)
        if self.ai_enabled:
            await self.ai.start_auto_retrain(self.client, self.symbol)

        await self._broadcast({
            "type": "status",
            "data": {"running": True, "strategy": self.strategy_name, "symbol": self.symbol, "mode": self.mode}
        })

        # Start the main loop
        self._task = asyncio.create_task(self._run_loop())

    async def stop(self):
        """Stop the trading bot."""
        self.running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

        # Stop AI retrain
        if self.ai_enabled:
            self.ai.stop_auto_retrain()

        if self.client:
            await self.client.close_connection()
            self.client = None

        logger.info("Bot stopped")
        await self._broadcast({
            "type": "status",
            "data": {"running": False, "strategy": self.strategy_name, "symbol": self.symbol, "mode": self.mode}
        })

    async def _run_loop(self):
        """Main bot loop: fetch price → analyze → trade → broadcast."""
        try:
            while self.running:
                try:
                    # 1. Fetch current price
                    price = await self._get_price()
                    if price <= 0:
                        await asyncio.sleep(1)
                        continue

                    self.current_price = price
                    now = datetime.now(timezone.utc)

                    # Store price history
                    self.price_history.append({
                        "time": now.isoformat(),
                        "price": price,
                    })
                    if len(self.price_history) > 500:
                        self.price_history = self.price_history[-500:]

                    # 2. Broadcast price update
                    await self._broadcast({
                        "type": "price",
                        "data": {
                            "symbol": self.symbol,
                            "price": price,
                            "time": now.isoformat(),
                            "history": self.price_history[-60:],  # Last 60 data points
                        }
                    })

                    # 3. Feed risk manager ATR data + AI model
                    volume = random.uniform(100, 1000)  # Simplified
                    # Simulate high/low around close for ATR
                    high = price * (1 + random.uniform(0, 0.003))
                    low = price * (1 - random.uniform(0, 0.003))
                    self.risk_manager.feed_price(high, low, price)

                    if self.ai_enabled:
                        self.ai.feed_price(self.symbol, price, volume)

                    # 4. Check if bot should auto-stop (drawdown)
                    current_capital = self.sim_balance + (self.sim_position * self.current_price)
                    if self.risk_manager.check_drawdown(current_capital, settings.SIM_STARTING_BALANCE):
                        logger.warning("🛑 Max drawdown exceeded — auto-stopping bot")
                        await self._broadcast({"type": "error", "data": {"message": "Max drawdown limit exceeded. Bot auto-stopped."}})
                        await self.stop()
                        return

                    # 5. Run strategy analysis
                    market_data = {
                        "symbol": self.symbol,
                        "price": price,
                        "volume": volume,
                    }
                    signal = await self.strategy.analyze(market_data)

                    # 6. If signal, apply AI filter + risk manager, then execute
                    if signal:
                        # AI filter: check if AI agrees with the strategy
                        if self.ai_enabled and self.strategy_name != "arbitrage":
                            ai_allowed, ai_reason = self.ai.should_allow_trade(signal.side, self.symbol)
                            if not ai_allowed:
                                logger.info(f"🧠 {ai_reason}")
                                signal = None  # Block the trade

                    if signal:
                        decision = self.risk_manager.evaluate_trade(
                            signal, self.sim_position,
                            capital=current_capital,
                            starting_balance=settings.SIM_STARTING_BALANCE,
                        )
                        if decision.approved:
                            await self._execute_trade(signal, decision.quantity)

                    # 6. Calculate and broadcast PnL
                    pnl_data = self._calculate_pnl()
                    await self._broadcast({"type": "pnl", "data": pnl_data})

                    # 7. Broadcast AI signal
                    if self.ai_enabled:
                        ai_signal_data = self.ai.predict(self.symbol)
                        await self._broadcast({"type": "ai_signal", "data": ai_signal_data})

                    # 8. Save PnL snapshot periodically
                    if len(self.price_history) % 30 == 0:
                        await self._save_pnl_snapshot(pnl_data)

                    # Check stop-loss / take-profit
                    await self._check_sl_tp()

                except asyncio.CancelledError:
                    raise
                except Exception as e:
                    logger.error(f"Error in bot loop: {e}")
                    await self._broadcast({"type": "error", "data": {"message": str(e)}})

                await asyncio.sleep(settings.WS_UPDATE_INTERVAL)

        except asyncio.CancelledError:
            logger.info("Bot loop cancelled")

    async def _get_price(self) -> float:
        """Get current price from Binance or generate simulated price."""
        try:
            if self.client:
                ticker = await self.client.get_symbol_ticker(symbol=self.symbol)
                return float(ticker["price"])
        except Exception as e:
            logger.warning(f"Error fetching price from Binance: {e}")

        # Fallback: simulated price
        return self._generate_sim_price()

    def _generate_sim_price(self) -> float:
        """Generate a realistic simulated price with random walk."""
        base_prices = {
            "BTCUSDT": 65000.0,
            "ETHUSDT": 3500.0,
            "BNBUSDT": 580.0,
            "SOLUSDT": 140.0,
            "ADAUSDT": 0.65,
        }
        base = base_prices.get(self.symbol, 100.0)

        if self.price_history:
            last_price = self.price_history[-1]["price"]
            # Random walk with mean reversion
            change_pct = random.gauss(0, 0.002)  # 0.2% std deviation
            mean_reversion = (base - last_price) / base * 0.01
            return last_price * (1 + change_pct + mean_reversion)
        return base * (1 + random.uniform(-0.01, 0.01))

    async def _execute_trade(self, signal: Signal, quantity: float):
        """Execute a trade in simulation or real mode."""
        if self.mode == "real" and self.client:
            await self._execute_real_trade(signal, quantity)
        else:
            await self._execute_sim_trade(signal, quantity)

    async def _execute_sim_trade(self, signal: Signal, quantity: float):
        """Execute a simulated trade."""
        pnl = 0.0

        if signal.side == "BUY":
            cost = signal.price * quantity
            if cost > self.sim_balance:
                quantity = self.sim_balance / signal.price
                cost = self.sim_balance

            self.sim_balance -= cost
            if self.sim_position == 0:
                self.sim_entry_price = signal.price
            else:
                # Average entry price
                total_value = self.sim_entry_price * self.sim_position + signal.price * quantity
                self.sim_position += quantity
                self.sim_entry_price = total_value / self.sim_position if self.sim_position > 0 else 0
                quantity = 0  # Already added above

            if quantity > 0:
                self.sim_position += quantity

        elif signal.side == "SELL":
            if self.sim_position <= 0:
                return  # Nothing to sell in simulation

            sell_qty = min(quantity, self.sim_position)
            pnl = (signal.price - self.sim_entry_price) * sell_qty
            self.sim_realized_pnl += pnl
            self.sim_balance += signal.price * sell_qty
            self.sim_position -= sell_qty

            if pnl < 0:
                self.risk_manager.record_loss(abs(pnl))

            if self.sim_position <= 0:
                self.sim_position = 0
                self.sim_entry_price = 0

        # Save trade to database
        trade_record = {
            "symbol": signal.symbol,
            "side": signal.side,
            "price": signal.price,
            "quantity": quantity,
            "strategy": signal.strategy,
            "pnl": pnl,
            "mode": "simulation",
            "status": "FILLED",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "reason": signal.reason,
        }

        self.recent_trades.append(trade_record)
        if len(self.recent_trades) > 100:
            self.recent_trades = self.recent_trades[-100:]

        await self._save_order(trade_record)

        # Broadcast trade event
        await self._broadcast({"type": "trade", "data": trade_record})
        logger.info(f"[SIM] {signal.side} {quantity:.6f} {signal.symbol} @ {signal.price:.2f} | PnL: {pnl:.2f}")

    async def _execute_real_trade(self, signal: Signal, quantity: float):
        """Execute a real trade on Binance."""
        try:
            if signal.side == "BUY":
                order = await self.client.create_order(
                    symbol=signal.symbol,
                    side="BUY",
                    type="MARKET",
                    quantity=f"{quantity:.6f}",
                )
            else:
                order = await self.client.create_order(
                    symbol=signal.symbol,
                    side="SELL",
                    type="MARKET",
                    quantity=f"{quantity:.6f}",
                )

            trade_record = {
                "symbol": signal.symbol,
                "side": signal.side,
                "price": float(order.get("fills", [{}])[0].get("price", signal.price)),
                "quantity": float(order.get("executedQty", quantity)),
                "strategy": signal.strategy,
                "pnl": 0,
                "mode": "real",
                "status": order.get("status", "FILLED"),
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "reason": signal.reason,
                "order_id": str(order.get("orderId", "")),
            }

            self.recent_trades.append(trade_record)
            await self._save_order(trade_record)
            await self._broadcast({"type": "trade", "data": trade_record})
            logger.info(f"[REAL] {signal.side} {quantity:.6f} {signal.symbol} | Order ID: {order.get('orderId')}")

        except BinanceAPIException as e:
            logger.error(f"Binance API error: {e}")
            await self._broadcast({"type": "error", "data": {"message": f"Binance error: {e.message}"}})

    async def _check_sl_tp(self):
        """Check stop-loss and take-profit for open positions."""
        if self.sim_position <= 0 or self.sim_entry_price <= 0:
            return

        sl_price = self.risk_manager.get_stop_loss_price(self.sim_entry_price, "BUY")
        tp_price = self.risk_manager.get_take_profit_price(self.sim_entry_price, "BUY")

        if self.current_price <= sl_price:
            logger.info(f"Stop-loss triggered: price={self.current_price:.2f} <= SL={sl_price:.2f}")
            signal = Signal(
                side="SELL",
                price=self.current_price,
                quantity=self.sim_position,
                symbol=self.symbol,
                strategy=self.strategy_name,
                reason="Stop-loss triggered",
            )
            await self._execute_sim_trade(signal, self.sim_position)

        elif self.current_price >= tp_price:
            logger.info(f"Take-profit triggered: price={self.current_price:.2f} >= TP={tp_price:.2f}")
            signal = Signal(
                side="SELL",
                price=self.current_price,
                quantity=self.sim_position,
                symbol=self.symbol,
                strategy=self.strategy_name,
                reason="Take-profit triggered",
            )
            await self._execute_sim_trade(signal, self.sim_position)

    def _calculate_pnl(self) -> dict:
        """Calculate current PnL."""
        unrealized = 0.0
        if self.sim_position > 0 and self.sim_entry_price > 0:
            unrealized = (self.current_price - self.sim_entry_price) * self.sim_position

        total = self.sim_realized_pnl + unrealized

        return {
            "realized_pnl": round(self.sim_realized_pnl, 2),
            "unrealized_pnl": round(unrealized, 2),
            "total_pnl": round(total, 2),
            "balance": round(self.sim_balance + (self.sim_position * self.current_price), 2),
            "position": round(self.sim_position, 6),
            "entry_price": round(self.sim_entry_price, 2),
            "current_price": round(self.current_price, 2),
        }

    async def _save_order(self, trade: dict):
        """Save trade to database."""
        try:
            async with async_session() as session:
                order = Order(
                    symbol=trade["symbol"],
                    side=trade["side"],
                    price=trade["price"],
                    quantity=trade["quantity"],
                    strategy=trade["strategy"],
                    pnl=trade.get("pnl", 0),
                    mode=trade["mode"],
                    status=trade.get("status", "FILLED"),
                    order_id=trade.get("order_id"),
                )
                session.add(order)
                await session.commit()
        except Exception as e:
            logger.error(f"Error saving order: {e}")

    async def _save_pnl_snapshot(self, pnl_data: dict):
        """Save PnL snapshot to database."""
        try:
            async with async_session() as session:
                snapshot = PnLSnapshot(
                    total_pnl=pnl_data["total_pnl"],
                    unrealized_pnl=pnl_data["unrealized_pnl"],
                    realized_pnl=pnl_data["realized_pnl"],
                    balance=pnl_data["balance"],
                )
                session.add(snapshot)
                await session.commit()
        except Exception as e:
            logger.error(f"Error saving PnL snapshot: {e}")

    def get_status(self) -> dict:
        """Get current bot status."""
        return {
            "running": self.running,
            "strategy": self.strategy_name,
            "symbol": self.symbol,
            "mode": self.mode,
            "current_price": self.current_price,
            "position": self.sim_position,
            "balance": self.sim_balance,
            "pnl": self._calculate_pnl() if self.running else {},
            "risk_params": self.risk_manager.get_params(),
            "ai_signal": self.ai.get_cached_signal(self.symbol) if self.ai_enabled else None,
            "ai_enabled": self.ai_enabled,
        }


# Singleton bot instance
bot = TradingBot()

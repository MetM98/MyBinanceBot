"""
Advanced Risk Manager module.
Features:
- ATR-based dynamic stop loss
- Configurable take-profit ratios (1:2, 1:3 vs stop loss)
- Percentage-based position sizing (never risk more than X% of capital)
- Max daily drawdown with auto-stop
- Max concurrent operations limit
"""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional
import logging
import math

logger = logging.getLogger(__name__)


@dataclass
class Signal:
    """Trading signal produced by a strategy."""
    side: str          # "BUY" or "SELL"
    price: float
    quantity: float
    symbol: str
    strategy: str
    reason: str = ""
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


@dataclass
class RiskDecision:
    """Result of risk evaluation."""
    approved: bool
    quantity: float
    reason: str
    stop_loss_price: float = 0.0
    take_profit_price: float = 0.0


class RiskManager:
    def __init__(
        self,
        # Position sizing
        max_position_size: float = 0.1,
        risk_per_trade_pct: float = 1.0,      # Max % of capital risked per trade
        # Stop loss
        stop_loss_pct: float = 2.0,            # Fallback fixed SL %
        use_atr_stop_loss: bool = True,        # Use ATR-based dynamic SL
        atr_multiplier: float = 1.5,           # ATR multiplier for SL distance
        atr_period: int = 14,                  # ATR calculation period
        # Take profit
        take_profit_ratio: float = 2.0,        # TP:SL ratio (e.g. 2.0 = 1:2)
        # Daily drawdown
        max_daily_loss: float = 100.0,         # Max daily loss in quote currency
        max_drawdown_pct: float = 5.0,         # Max drawdown as % of starting balance
        # Concurrent operations
        max_concurrent_trades: int = 3,        # Max open trades at once
    ):
        # Position sizing
        self.max_position_size = max_position_size
        self.risk_per_trade_pct = risk_per_trade_pct

        # Stop loss
        self.stop_loss_pct = stop_loss_pct
        self.use_atr_stop_loss = use_atr_stop_loss
        self.atr_multiplier = atr_multiplier
        self.atr_period = atr_period

        # Take profit
        self.take_profit_ratio = take_profit_ratio

        # Daily drawdown
        self.max_daily_loss = max_daily_loss
        self.max_drawdown_pct = max_drawdown_pct

        # Concurrent operations
        self.max_concurrent_trades = max_concurrent_trades
        self._open_trades: list[dict] = []  # Track open trades

        # Daily loss tracking
        self._daily_losses: list[dict] = []
        self._current_day = None

        # ATR data buffer
        self._price_buffer: list[dict] = []  # [{high, low, close}, ...]

        # Auto-stop flag
        self.daily_limit_hit = False

    def update_params(self, **kwargs):
        """Update risk parameters dynamically."""
        param_map = {
            "max_position_size": "max_position_size",
            "risk_per_trade_pct": "risk_per_trade_pct",
            "stop_loss_pct": "stop_loss_pct",
            "use_atr_stop_loss": "use_atr_stop_loss",
            "atr_multiplier": "atr_multiplier",
            "atr_period": "atr_period",
            "take_profit_ratio": "take_profit_ratio",
            "max_daily_loss": "max_daily_loss",
            "max_drawdown_pct": "max_drawdown_pct",
            "max_concurrent_trades": "max_concurrent_trades",
        }
        updated = []
        for key, attr in param_map.items():
            if key in kwargs and kwargs[key] is not None:
                setattr(self, attr, kwargs[key])
                updated.append(f"{key}={kwargs[key]}")

        if updated:
            logger.info(f"Risk params updated: {', '.join(updated)}")

    # ──────────────────────────────────────────────
    # ATR Calculation
    # ──────────────────────────────────────────────

    def feed_price(self, high: float, low: float, close: float):
        """Feed OHLC data for ATR calculation."""
        self._price_buffer.append({"high": high, "low": low, "close": close})
        if len(self._price_buffer) > 200:
            self._price_buffer = self._price_buffer[-200:]

    def calculate_atr(self) -> Optional[float]:
        """Calculate Average True Range from buffered price data."""
        if len(self._price_buffer) < self.atr_period + 1:
            return None

        true_ranges = []
        for i in range(1, len(self._price_buffer)):
            bar = self._price_buffer[i]
            prev_close = self._price_buffer[i - 1]["close"]
            tr = max(
                bar["high"] - bar["low"],
                abs(bar["high"] - prev_close),
                abs(bar["low"] - prev_close),
            )
            true_ranges.append(tr)

        if len(true_ranges) < self.atr_period:
            return None

        # Smoothed ATR (Wilder's method)
        atr = sum(true_ranges[:self.atr_period]) / self.atr_period
        for tr in true_ranges[self.atr_period:]:
            atr = (atr * (self.atr_period - 1) + tr) / self.atr_period

        return atr

    def get_dynamic_stop_loss(self, entry_price: float, side: str) -> float:
        """Calculate stop-loss price using ATR or fallback to fixed %."""
        if self.use_atr_stop_loss:
            atr = self.calculate_atr()
            if atr is not None and atr > 0:
                sl_distance = atr * self.atr_multiplier
                if side == "BUY":
                    return entry_price - sl_distance
                return entry_price + sl_distance

        # Fallback: fixed percentage
        if side == "BUY":
            return entry_price * (1 - self.stop_loss_pct / 100)
        return entry_price * (1 + self.stop_loss_pct / 100)

    def get_dynamic_take_profit(self, entry_price: float, stop_loss_price: float, side: str) -> float:
        """Calculate take-profit based on SL distance × ratio."""
        sl_distance = abs(entry_price - stop_loss_price)
        tp_distance = sl_distance * self.take_profit_ratio

        if side == "BUY":
            return entry_price + tp_distance
        return entry_price - tp_distance

    # ──────────────────────────────────────────────
    # Position Sizing
    # ──────────────────────────────────────────────

    def calculate_position_size(self, entry_price: float, stop_loss_price: float, capital: float) -> float:
        """
        Calculate position size based on % risk per trade.
        Risk amount = capital × risk_per_trade_pct / 100
        Position size = risk_amount / SL_distance
        """
        sl_distance = abs(entry_price - stop_loss_price)
        if sl_distance <= 0 or entry_price <= 0:
            return 0.0

        risk_amount = capital * (self.risk_per_trade_pct / 100)
        position_size = risk_amount / sl_distance

        # Cap to max position size
        position_size = min(position_size, self.max_position_size)

        return position_size

    # ──────────────────────────────────────────────
    # Daily Loss / Drawdown Tracking
    # ──────────────────────────────────────────────

    def record_loss(self, loss_amount: float):
        """Record a realized loss for daily tracking."""
        now = datetime.now(timezone.utc)
        self._reset_daily_if_needed(now)
        self._daily_losses.append({"amount": abs(loss_amount), "time": now})
        self._check_daily_limit()

    def _reset_daily_if_needed(self, now: datetime):
        """Reset daily loss tracking at midnight UTC."""
        today = now.date()
        if self._current_day != today:
            self._daily_losses = []
            self._current_day = today
            self.daily_limit_hit = False

    def _get_daily_loss_total(self) -> float:
        """Sum of all losses today."""
        self._reset_daily_if_needed(datetime.now(timezone.utc))
        return sum(item["amount"] for item in self._daily_losses)

    def _check_daily_limit(self):
        """Check if daily loss limit has been hit."""
        total = self._get_daily_loss_total()
        if total >= self.max_daily_loss:
            self.daily_limit_hit = True
            logger.warning(f"🛑 Daily loss limit reached: ${total:.2f} >= ${self.max_daily_loss:.2f}")

    def check_drawdown(self, current_balance: float, starting_balance: float) -> bool:
        """Check if max drawdown % has been exceeded. Returns True if exceeded."""
        if starting_balance <= 0:
            return False
        drawdown_pct = ((starting_balance - current_balance) / starting_balance) * 100
        return drawdown_pct >= self.max_drawdown_pct

    # ──────────────────────────────────────────────
    # Concurrent Trades Tracking
    # ──────────────────────────────────────────────

    def open_trade(self, trade_id: str, symbol: str, side: str, entry_price: float, quantity: float):
        """Register an open trade."""
        self._open_trades.append({
            "id": trade_id,
            "symbol": symbol,
            "side": side,
            "entry_price": entry_price,
            "quantity": quantity,
            "time": datetime.now(timezone.utc).isoformat(),
        })

    def close_trade(self, trade_id: str = None, symbol: str = None):
        """Close a trade by ID or symbol."""
        if trade_id:
            self._open_trades = [t for t in self._open_trades if t["id"] != trade_id]
        elif symbol:
            self._open_trades = [t for t in self._open_trades if t["symbol"] != symbol]

    def get_open_trade_count(self) -> int:
        """Get number of currently open trades."""
        return len(self._open_trades)

    # ──────────────────────────────────────────────
    # Main Evaluation
    # ──────────────────────────────────────────────

    def evaluate_trade(
        self,
        signal: Signal,
        current_position: float = 0.0,
        capital: float = 10000.0,
        starting_balance: float = 10000.0,
    ) -> RiskDecision:
        """
        Full risk evaluation pipeline:
        1. Check daily loss limit / drawdown
        2. Check max concurrent trades
        3. Calculate ATR-based SL
        4. Calculate risk-based position size
        5. Cap by max position size
        """
        # 1. Daily loss / drawdown check
        daily_loss = self._get_daily_loss_total()
        if self.daily_limit_hit or daily_loss >= self.max_daily_loss:
            self.daily_limit_hit = True
            return RiskDecision(
                approved=False,
                quantity=0.0,
                reason=f"🛑 Daily loss limit reached: ${daily_loss:.2f} >= ${self.max_daily_loss:.2f}",
            )

        if self.check_drawdown(capital, starting_balance):
            drawdown = ((starting_balance - capital) / starting_balance) * 100
            return RiskDecision(
                approved=False,
                quantity=0.0,
                reason=f"🛑 Max drawdown exceeded: {drawdown:.1f}% >= {self.max_drawdown_pct:.1f}%",
            )

        # 2. Max concurrent trades check (only for BUY / new positions)
        if signal.side == "BUY" and self.get_open_trade_count() >= self.max_concurrent_trades:
            return RiskDecision(
                approved=False,
                quantity=0.0,
                reason=f"Max concurrent trades reached: {self.get_open_trade_count()} >= {self.max_concurrent_trades}",
            )

        # 3. Calculate SL and TP
        sl_price = self.get_dynamic_stop_loss(signal.price, signal.side)
        tp_price = self.get_dynamic_take_profit(signal.price, sl_price, signal.side)

        # 4. Calculate risk-based position size
        if signal.side == "BUY":
            adjusted_qty = self.calculate_position_size(signal.price, sl_price, capital)
        else:
            adjusted_qty = min(signal.quantity, current_position) if current_position > 0 else signal.quantity

        # 5. Cap by max position size
        adjusted_qty = min(adjusted_qty, self.max_position_size)

        # BUY: check total position
        if signal.side == "BUY":
            new_position = current_position + adjusted_qty
            if new_position > self.max_position_size:
                adjusted_qty = max(0, self.max_position_size - current_position)

        if adjusted_qty <= 0:
            return RiskDecision(approved=False, quantity=0.0, reason="Position size is zero after risk adjustment")

        atr = self.calculate_atr()
        atr_info = f", ATR={atr:.2f}" if atr else ""
        sl_dist_pct = abs(signal.price - sl_price) / signal.price * 100

        logger.info(
            f"✅ Trade approved: {signal.side} {adjusted_qty:.6f} @ {signal.price:.2f} "
            f"| SL={sl_price:.2f} ({sl_dist_pct:.2f}%{atr_info}) "
            f"| TP={tp_price:.2f} (ratio {self.take_profit_ratio}:1)"
        )

        return RiskDecision(
            approved=True,
            quantity=adjusted_qty,
            reason=f"Approved — SL: ${sl_price:.2f}, TP: ${tp_price:.2f}, ratio {self.take_profit_ratio}:1",
            stop_loss_price=sl_price,
            take_profit_price=tp_price,
        )

    # ──────────────────────────────────────────────
    # Legacy-compatible helpers
    # ──────────────────────────────────────────────

    def get_stop_loss_price(self, entry_price: float, side: str) -> float:
        """Calculate stop-loss price (backward-compatible)."""
        return self.get_dynamic_stop_loss(entry_price, side)

    def get_take_profit_price(self, entry_price: float, side: str) -> float:
        """Calculate take-profit price (backward-compatible)."""
        sl = self.get_dynamic_stop_loss(entry_price, side)
        return self.get_dynamic_take_profit(entry_price, sl, side)

    def get_params(self) -> dict:
        """Return all current risk parameters."""
        atr = self.calculate_atr()
        return {
            # Position sizing
            "max_position_size": self.max_position_size,
            "risk_per_trade_pct": self.risk_per_trade_pct,
            # Stop loss
            "stop_loss_pct": self.stop_loss_pct,
            "use_atr_stop_loss": self.use_atr_stop_loss,
            "atr_multiplier": self.atr_multiplier,
            "atr_period": self.atr_period,
            "current_atr": round(atr, 4) if atr else None,
            # Take profit
            "take_profit_ratio": self.take_profit_ratio,
            # Drawdown
            "max_daily_loss": self.max_daily_loss,
            "max_drawdown_pct": self.max_drawdown_pct,
            "daily_loss_used": self._get_daily_loss_total(),
            "daily_limit_hit": self.daily_limit_hit,
            # Concurrent trades
            "max_concurrent_trades": self.max_concurrent_trades,
            "open_trades": self.get_open_trade_count(),
        }

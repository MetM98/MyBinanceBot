"""
Scalping Strategy.
Uses RSI + Bollinger Bands on short timeframes for quick entries and exits.
"""

import logging
from typing import Optional
from bot.risk_manager import Signal

logger = logging.getLogger(__name__)


class ScalpingStrategy:
    """
    Scalping strategy based on RSI and Bollinger Bands.
    - BUY when price touches lower Bollinger Band and RSI < 30 (oversold)
    - SELL when price touches upper Bollinger Band and RSI > 70 (overbought)
    """

    def __init__(self, rsi_period: int = 14, bb_period: int = 20, bb_std: float = 2.0):
        self.rsi_period = rsi_period
        self.bb_period = bb_period
        self.bb_std = bb_std
        self.prices: list[float] = []
        self.name = "scalping"

    def _calculate_rsi(self) -> Optional[float]:
        """Calculate RSI from stored prices."""
        if len(self.prices) < self.rsi_period + 1:
            return None

        deltas = [self.prices[i] - self.prices[i - 1] for i in range(-self.rsi_period, 0)]
        gains = [d for d in deltas if d > 0]
        losses = [-d for d in deltas if d < 0]

        avg_gain = sum(gains) / self.rsi_period if gains else 0
        avg_loss = sum(losses) / self.rsi_period if losses else 0.0001

        rs = avg_gain / avg_loss
        return 100 - (100 / (1 + rs))

    def _calculate_bollinger_bands(self) -> Optional[tuple[float, float, float]]:
        """Calculate Bollinger Bands (middle, upper, lower)."""
        if len(self.prices) < self.bb_period:
            return None

        window = self.prices[-self.bb_period:]
        middle = sum(window) / len(window)
        std = (sum((p - middle) ** 2 for p in window) / len(window)) ** 0.5

        upper = middle + self.bb_std * std
        lower = middle - self.bb_std * std
        return middle, upper, lower

    async def analyze(self, market_data: dict) -> Optional[Signal]:
        """
        Analyze market data and produce a signal.
        market_data: {"symbol": str, "price": float, "volume": float, ...}
        """
        price = market_data.get("price", 0)
        symbol = market_data.get("symbol", "BTCUSDT")

        if price <= 0:
            return None

        self.prices.append(price)
        # Keep a rolling window
        if len(self.prices) > 200:
            self.prices = self.prices[-200:]

        rsi = self._calculate_rsi()
        bb = self._calculate_bollinger_bands()

        if rsi is None or bb is None:
            return None

        middle, upper, lower = bb
        quantity = 0.001  # Base quantity, will be adjusted by risk manager

        # Oversold → BUY signal
        if price <= lower and rsi < 30:
            logger.info(f"[Scalping] BUY signal: price={price:.2f}, RSI={rsi:.1f}, lower_BB={lower:.2f}")
            return Signal(
                side="BUY",
                price=price,
                quantity=quantity,
                symbol=symbol,
                strategy=self.name,
                reason=f"RSI={rsi:.1f} (oversold), price at lower BB",
            )

        # Overbought → SELL signal
        if price >= upper and rsi > 70:
            logger.info(f"[Scalping] SELL signal: price={price:.2f}, RSI={rsi:.1f}, upper_BB={upper:.2f}")
            return Signal(
                side="SELL",
                price=price,
                quantity=quantity,
                symbol=symbol,
                strategy=self.name,
                reason=f"RSI={rsi:.1f} (overbought), price at upper BB",
            )

        return None

    def reset(self):
        """Reset strategy state."""
        self.prices = []

"""
Trend Following Strategy.
Uses EMA crossover (fast/slow) to identify trend direction.
"""

import logging
from typing import Optional
from bot.risk_manager import Signal

logger = logging.getLogger(__name__)


class TrendFollowingStrategy:
    """
    Trend following strategy based on EMA crossover.
    - BUY when fast EMA crosses above slow EMA (golden cross)
    - SELL when fast EMA crosses below slow EMA (death cross)
    """

    def __init__(self, fast_period: int = 9, slow_period: int = 21):
        self.fast_period = fast_period
        self.slow_period = slow_period
        self.prices: list[float] = []
        self.prev_fast_ema: Optional[float] = None
        self.prev_slow_ema: Optional[float] = None
        self.name = "trend_following"

    def _calculate_ema(self, period: int) -> Optional[float]:
        """Calculate EMA for given period."""
        if len(self.prices) < period:
            return None

        multiplier = 2 / (period + 1)
        # Start with SMA
        ema = sum(self.prices[:period]) / period
        for price in self.prices[period:]:
            ema = (price - ema) * multiplier + ema
        return ema

    async def analyze(self, market_data: dict) -> Optional[Signal]:
        """
        Analyze market data and produce a signal on EMA crossover.
        """
        price = market_data.get("price", 0)
        symbol = market_data.get("symbol", "BTCUSDT")

        if price <= 0:
            return None

        self.prices.append(price)
        if len(self.prices) > 500:
            self.prices = self.prices[-500:]

        fast_ema = self._calculate_ema(self.fast_period)
        slow_ema = self._calculate_ema(self.slow_period)

        if fast_ema is None or slow_ema is None:
            return None

        signal = None
        quantity = 0.001

        # Check for crossover
        if self.prev_fast_ema is not None and self.prev_slow_ema is not None:
            # Golden cross: fast crosses above slow
            if self.prev_fast_ema <= self.prev_slow_ema and fast_ema > slow_ema:
                logger.info(f"[Trend] BUY signal: golden cross, fast_EMA={fast_ema:.2f} > slow_EMA={slow_ema:.2f}")
                signal = Signal(
                    side="BUY",
                    price=price,
                    quantity=quantity,
                    symbol=symbol,
                    strategy=self.name,
                    reason=f"Golden cross: EMA{self.fast_period}={fast_ema:.2f} > EMA{self.slow_period}={slow_ema:.2f}",
                )

            # Death cross: fast crosses below slow
            elif self.prev_fast_ema >= self.prev_slow_ema and fast_ema < slow_ema:
                logger.info(f"[Trend] SELL signal: death cross, fast_EMA={fast_ema:.2f} < slow_EMA={slow_ema:.2f}")
                signal = Signal(
                    side="SELL",
                    price=price,
                    quantity=quantity,
                    symbol=symbol,
                    strategy=self.name,
                    reason=f"Death cross: EMA{self.fast_period}={fast_ema:.2f} < EMA{self.slow_period}={slow_ema:.2f}",
                )

        self.prev_fast_ema = fast_ema
        self.prev_slow_ema = slow_ema

        return signal

    def reset(self):
        """Reset strategy state."""
        self.prices = []
        self.prev_fast_ema = None
        self.prev_slow_ema = None

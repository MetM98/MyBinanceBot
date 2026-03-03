"""
Arbitrage Strategy.
Monitors spread between correlated pairs (e.g., BTC/USDT vs BTC/BUSD).
"""

import logging
from typing import Optional
from bot.risk_manager import Signal

logger = logging.getLogger(__name__)


class ArbitrageStrategy:
    """
    Simple spread arbitrage between two correlated pairs.
    Detects when the price difference exceeds a threshold and generates
    a signal to capitalize on the spread.
    """

    def __init__(
        self,
        primary_pair: str = "BTCUSDT",
        secondary_pair: str = "BTCBUSD",
        spread_threshold_pct: float = 0.15,
    ):
        self.primary_pair = primary_pair
        self.secondary_pair = secondary_pair
        self.spread_threshold_pct = spread_threshold_pct
        self.latest_prices: dict[str, float] = {}
        self.spread_history: list[float] = []
        self.name = "arbitrage"

    async def analyze(self, market_data: dict) -> Optional[Signal]:
        """
        Analyze market data for arbitrage opportunities.
        market_data should contain: {"symbol": str, "price": float}
        In simulation mode, we synthesize a secondary price with noise.
        """
        symbol = market_data.get("symbol", "BTCUSDT")
        price = market_data.get("price", 0)

        if price <= 0:
            return None

        self.latest_prices[symbol] = price

        # In simulation, generate a synthetic secondary price
        if self.secondary_pair not in self.latest_prices:
            import random
            noise = random.uniform(-0.003, 0.003)  # ±0.3% noise
            self.latest_prices[self.secondary_pair] = price * (1 + noise)

        primary_price = self.latest_prices.get(self.primary_pair)
        secondary_price = self.latest_prices.get(self.secondary_pair)

        if primary_price is None or secondary_price is None:
            return None

        # Calculate spread
        spread_pct = ((primary_price - secondary_price) / secondary_price) * 100
        self.spread_history.append(spread_pct)
        if len(self.spread_history) > 100:
            self.spread_history = self.spread_history[-100:]

        quantity = 0.001

        # Primary is expensive → SELL primary (buy secondary)
        if spread_pct > self.spread_threshold_pct:
            logger.info(f"[Arbitrage] SELL signal: spread={spread_pct:.3f}% > threshold={self.spread_threshold_pct}%")
            # Update secondary price with new noise for next iteration
            import random
            self.latest_prices[self.secondary_pair] = price * (1 + random.uniform(-0.003, 0.003))
            return Signal(
                side="SELL",
                price=primary_price,
                quantity=quantity,
                symbol=self.primary_pair,
                strategy=self.name,
                reason=f"Spread={spread_pct:.3f}% (>{self.spread_threshold_pct}%), sell overpriced pair",
            )

        # Primary is cheap → BUY primary (sell secondary)
        if spread_pct < -self.spread_threshold_pct:
            logger.info(f"[Arbitrage] BUY signal: spread={spread_pct:.3f}% < -{self.spread_threshold_pct}%")
            import random
            self.latest_prices[self.secondary_pair] = price * (1 + random.uniform(-0.003, 0.003))
            return Signal(
                side="BUY",
                price=primary_price,
                quantity=quantity,
                symbol=self.primary_pair,
                strategy=self.name,
                reason=f"Spread={spread_pct:.3f}% (<-{self.spread_threshold_pct}%), buy underpriced pair",
            )

        # Update secondary price with noise for next iteration
        import random
        self.latest_prices[self.secondary_pair] = price * (1 + random.uniform(-0.003, 0.003))

        return None

    def reset(self):
        """Reset strategy state."""
        self.latest_prices = {}
        self.spread_history = []

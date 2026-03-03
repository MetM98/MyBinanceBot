"""
AI Signal Module.
Uses scikit-learn Random Forest to predict price direction (BUY/SELL/HOLD).
Features: RSI, MACD, Bollinger Bands, volume average from OHLCV data.
Auto-retrains every 24 hours with historical data from Binance.
"""

import asyncio
import logging
import time
import random
import numpy as np
from datetime import datetime, timezone
from typing import Optional

from sklearn.ensemble import RandomForestClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import train_test_split

logger = logging.getLogger(__name__)


class AISignalGenerator:
    """
    Random Forest-based AI signal generator.
    Produces BUY / SELL / HOLD predictions with a confidence score.
    """

    RETRAIN_INTERVAL = 86400  # 24 hours in seconds

    def __init__(self):
        self.model: Optional[RandomForestClassifier] = None
        self.scaler: Optional[StandardScaler] = None
        self.last_train_time: float = 0
        self.is_trained: bool = False
        self.accuracy: float = 0.0

        # Latest signal cache per symbol
        self._signals: dict[str, dict] = {}

        # OHLCV buffer for live feature computation
        self._price_buffers: dict[str, list[dict]] = {}

        # Background retrain task
        self._retrain_task: Optional[asyncio.Task] = None

    # ──────────────────────────────────────────────
    # Feature Engineering
    # ──────────────────────────────────────────────

    @staticmethod
    def compute_rsi(closes: np.ndarray, period: int = 14) -> np.ndarray:
        """Compute Relative Strength Index."""
        deltas = np.diff(closes)
        gains = np.where(deltas > 0, deltas, 0.0)
        losses = np.where(deltas < 0, -deltas, 0.0)

        avg_gain = np.zeros_like(closes)
        avg_loss = np.zeros_like(closes)

        # Initial SMA
        avg_gain[period] = np.mean(gains[:period])
        avg_loss[period] = np.mean(losses[:period])

        # Smoothed averages
        for i in range(period + 1, len(closes)):
            avg_gain[i] = (avg_gain[i - 1] * (period - 1) + gains[i - 1]) / period
            avg_loss[i] = (avg_loss[i - 1] * (period - 1) + losses[i - 1]) / period

        rs = np.divide(avg_gain, avg_loss, out=np.ones_like(avg_gain), where=avg_loss != 0)
        rsi = 100 - (100 / (1 + rs))
        return rsi

    @staticmethod
    def compute_macd(closes: np.ndarray, fast: int = 12, slow: int = 26, signal_period: int = 9):
        """Compute MACD line, signal line, and histogram."""
        def ema(data, period):
            multiplier = 2 / (period + 1)
            result = np.zeros_like(data)
            result[0] = data[0]
            for i in range(1, len(data)):
                result[i] = (data[i] - result[i - 1]) * multiplier + result[i - 1]
            return result

        ema_fast = ema(closes, fast)
        ema_slow = ema(closes, slow)
        macd_line = ema_fast - ema_slow
        signal_line = ema(macd_line, signal_period)
        histogram = macd_line - signal_line
        return macd_line, signal_line, histogram

    @staticmethod
    def compute_bollinger_bands(closes: np.ndarray, period: int = 20, std_mult: float = 2.0):
        """Compute Bollinger Bands (middle, upper, lower, %B)."""
        middle = np.zeros_like(closes)
        upper = np.zeros_like(closes)
        lower = np.zeros_like(closes)
        pct_b = np.zeros_like(closes)

        for i in range(period - 1, len(closes)):
            window = closes[i - period + 1:i + 1]
            m = np.mean(window)
            s = np.std(window)
            middle[i] = m
            upper[i] = m + std_mult * s
            lower[i] = m - std_mult * s
            band_width = upper[i] - lower[i]
            pct_b[i] = (closes[i] - lower[i]) / band_width if band_width > 0 else 0.5

        return middle, upper, lower, pct_b

    @staticmethod
    def compute_volume_ma(volumes: np.ndarray, period: int = 20) -> np.ndarray:
        """Compute volume moving average ratio (current / MA)."""
        vol_ma = np.zeros_like(volumes)
        for i in range(period - 1, len(volumes)):
            ma = np.mean(volumes[i - period + 1:i + 1])
            vol_ma[i] = volumes[i] / ma if ma > 0 else 1.0
        return vol_ma

    def build_features(self, closes: np.ndarray, volumes: np.ndarray) -> np.ndarray:
        """
        Build feature matrix from OHLCV data.
        Features: RSI, MACD line, MACD signal, MACD hist, BB %B, volume ratio,
                  price change %, 5-bar momentum, 10-bar momentum.
        """
        n = len(closes)
        if n < 30:
            return np.array([])

        rsi = self.compute_rsi(closes)
        macd_line, macd_signal, macd_hist = self.compute_macd(closes)
        _, _, _, pct_b = self.compute_bollinger_bands(closes)
        vol_ratio = self.compute_volume_ma(volumes)

        # Price change percentage
        pct_change = np.zeros(n)
        pct_change[1:] = (closes[1:] - closes[:-1]) / closes[:-1] * 100

        # Momentum (5-bar and 10-bar)
        mom5 = np.zeros(n)
        mom10 = np.zeros(n)
        for i in range(5, n):
            mom5[i] = (closes[i] - closes[i - 5]) / closes[i - 5] * 100
        for i in range(10, n):
            mom10[i] = (closes[i] - closes[i - 10]) / closes[i - 10] * 100

        # Stack features: start from index 26 (slowest indicator warm-up)
        start = 26
        features = np.column_stack([
            rsi[start:],
            macd_line[start:],
            macd_signal[start:],
            macd_hist[start:],
            pct_b[start:],
            vol_ratio[start:],
            pct_change[start:],
            mom5[start:],
            mom10[start:],
        ])

        return features

    def build_labels(self, closes: np.ndarray, threshold_pct: float = 0.3) -> np.ndarray:
        """
        Build labels: BUY (0), SELL (1), HOLD (2).
        Based on next-bar price change > threshold.
        """
        n = len(closes)
        labels = np.full(n, 2)  # Default HOLD

        for i in range(n - 1):
            change_pct = (closes[i + 1] - closes[i]) / closes[i] * 100
            if change_pct > threshold_pct:
                labels[i] = 0  # BUY
            elif change_pct < -threshold_pct:
                labels[i] = 1  # SELL

        return labels

    # ──────────────────────────────────────────────
    # Training
    # ──────────────────────────────────────────────

    async def fetch_training_data(self, client, symbol: str = "BTCUSDT") -> tuple[np.ndarray, np.ndarray]:
        """
        Fetch historical klines from Binance for training.
        Falls back to synthetic data if API unavailable.
        """
        try:
            if client:
                klines = await client.get_historical_klines(
                    symbol, "1h", "30 days ago UTC"
                )
                closes = np.array([float(k[4]) for k in klines])  # Close price
                volumes = np.array([float(k[5]) for k in klines])  # Volume
                logger.info(f"Fetched {len(closes)} klines from Binance for {symbol}")
                return closes, volumes
        except Exception as e:
            logger.warning(f"Could not fetch Binance klines: {e}. Using synthetic data.")

        # Synthetic training data for simulation mode
        return self._generate_synthetic_data(symbol)

    def _generate_synthetic_data(self, symbol: str) -> tuple[np.ndarray, np.ndarray]:
        """Generate realistic synthetic OHLCV data for training."""
        base_prices = {
            "BTCUSDT": 65000.0, "ETHUSDT": 3500.0,
            "BNBUSDT": 580.0, "SOLUSDT": 140.0, "ADAUSDT": 0.65,
        }
        base = base_prices.get(symbol, 100.0)
        n_points = 720  # 30 days of hourly data

        closes = np.zeros(n_points)
        volumes = np.zeros(n_points)
        closes[0] = base

        for i in range(1, n_points):
            change = random.gauss(0, 0.008)  # 0.8% hourly std
            closes[i] = closes[i - 1] * (1 + change)
            volumes[i] = random.uniform(50, 500) * base / 100

        volumes[0] = volumes[1]
        logger.info(f"Generated {n_points} synthetic klines for {symbol}")
        return closes, volumes

    async def train(self, client=None, symbol: str = "BTCUSDT"):
        """Train or retrain the Random Forest model."""
        try:
            logger.info(f"🧠 Training AI model for {symbol}...")
            closes, volumes = await self.fetch_training_data(client, symbol)

            if len(closes) < 50:
                logger.warning("Not enough data to train AI model")
                return

            features = self.build_features(closes, volumes)
            labels = self.build_labels(closes)[26:]  # Align with feature start

            if len(features) == 0 or len(features) != len(labels):
                logger.warning("Feature/label mismatch, skipping training")
                return

            # Remove last label (no future price to compare)
            features = features[:-1]
            labels = labels[:-1]

            # Scale features
            self.scaler = StandardScaler()
            X_scaled = self.scaler.fit_transform(features)

            # Split
            X_train, X_test, y_train, y_test = train_test_split(
                X_scaled, labels, test_size=0.2, random_state=42, shuffle=False
            )

            # Train Random Forest
            self.model = RandomForestClassifier(
                n_estimators=100,
                max_depth=10,
                min_samples_split=5,
                min_samples_leaf=2,
                class_weight="balanced",
                random_state=42,
                n_jobs=-1,
            )
            self.model.fit(X_train, y_train)

            # Evaluate
            self.accuracy = self.model.score(X_test, y_test)
            self.is_trained = True
            self.last_train_time = time.time()

            logger.info(f"✅ AI model trained — accuracy: {self.accuracy:.2%}")

        except Exception as e:
            logger.error(f"Error training AI model: {e}")

    async def start_auto_retrain(self, client=None, symbol: str = "BTCUSDT"):
        """Start background auto-retrain loop (every 24h)."""
        async def retrain_loop():
            while True:
                await self.train(client, symbol)
                await asyncio.sleep(self.RETRAIN_INTERVAL)

        # Initial train
        await self.train(client, symbol)
        self._retrain_task = asyncio.create_task(retrain_loop())

    def stop_auto_retrain(self):
        """Stop the background retrain task."""
        if self._retrain_task:
            self._retrain_task.cancel()
            self._retrain_task = None

    # ──────────────────────────────────────────────
    # Prediction
    # ──────────────────────────────────────────────

    def feed_price(self, symbol: str, price: float, volume: float):
        """Feed a new price tick into the buffer for live prediction."""
        if symbol not in self._price_buffers:
            self._price_buffers[symbol] = []

        self._price_buffers[symbol].append({"close": price, "volume": volume})

        # Keep rolling window
        if len(self._price_buffers[symbol]) > 200:
            self._price_buffers[symbol] = self._price_buffers[symbol][-200:]

    def predict(self, symbol: str) -> dict:
        """
        Produce an AI signal for the given symbol.
        Returns: {"signal": "BUY"|"SELL"|"HOLD", "confidence": float, "features": dict}
        """
        if not self.is_trained or self.model is None or self.scaler is None:
            return {
                "signal": "HOLD",
                "confidence": 0.0,
                "trained": False,
                "reason": "Model not yet trained",
            }

        buffer = self._price_buffers.get(symbol, [])
        if len(buffer) < 30:
            return {
                "signal": "HOLD",
                "confidence": 0.0,
                "trained": True,
                "reason": f"Insufficient data — need 30 ticks, have {len(buffer)}",
            }

        closes = np.array([p["close"] for p in buffer])
        volumes = np.array([p["volume"] for p in buffer])

        features = self.build_features(closes, volumes)
        if len(features) == 0:
            return {
                "signal": "HOLD",
                "confidence": 0.0,
                "trained": True,
                "reason": "Feature extraction failed",
            }

        # Use the latest feature row
        latest = features[-1:]
        X = self.scaler.transform(latest)

        # Prediction + probabilities
        prediction = self.model.predict(X)[0]
        probas = self.model.predict_proba(X)[0]

        label_map = {0: "BUY", 1: "SELL", 2: "HOLD"}
        signal = label_map.get(prediction, "HOLD")
        confidence = float(max(probas))

        # Feature values for transparency
        rsi_val = float(self.compute_rsi(closes)[-1])
        macd_l, macd_s, macd_h = self.compute_macd(closes)
        _, _, _, pct_b = self.compute_bollinger_bands(closes)

        result = {
            "signal": signal,
            "confidence": round(confidence * 100, 1),
            "trained": True,
            "accuracy": round(self.accuracy * 100, 1),
            "reason": f"RF prediction with {confidence:.1%} confidence",
            "features": {
                "rsi": round(rsi_val, 1),
                "macd": round(float(macd_l[-1]), 4),
                "macd_signal": round(float(macd_s[-1]), 4),
                "bb_pct_b": round(float(pct_b[-1]), 3),
            },
            "symbol": symbol,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

        # Cache
        self._signals[symbol] = result
        return result

    def get_cached_signal(self, symbol: str) -> dict:
        """Get the most recently computed signal for a symbol."""
        return self._signals.get(symbol, {
            "signal": "HOLD",
            "confidence": 0.0,
            "trained": self.is_trained,
            "reason": "No signal computed yet",
        })

    def should_allow_trade(self, strategy_signal_side: str, symbol: str, min_confidence: float = 40.0) -> tuple[bool, str]:
        """
        AI filter for existing strategy signals.
        Returns (allowed, reason).
        A trade is allowed if:
          - AI model is not trained yet (don't block trades before training)
          - AI signal agrees with the strategy direction
          - AI signal is HOLD with low confidence (uncertain → allow strategy)
        """
        if not self.is_trained:
            return True, "AI model not trained — deferring to strategy"

        ai = self.predict(symbol)
        ai_signal = ai["signal"]
        confidence = ai["confidence"]

        # AI agrees with strategy → allow
        if ai_signal == strategy_signal_side:
            return True, f"AI confirms {strategy_signal_side} ({confidence:.0f}%)"

        # AI says HOLD with low confidence → allow strategy
        if ai_signal == "HOLD" and confidence < min_confidence:
            return True, f"AI uncertain HOLD ({confidence:.0f}%) — deferring to strategy"

        # AI disagrees → block
        return False, f"AI filter blocked: AI says {ai_signal} ({confidence:.0f}%) vs strategy {strategy_signal_side}"


# Singleton instance
ai_signal_generator = AISignalGenerator()

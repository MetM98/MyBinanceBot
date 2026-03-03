"""
Configuration module for the Binance Trading Bot.
Uses pydantic-settings to load from environment variables / .env file.
Default mode: simulation (paper trading).
"""

from pydantic_settings import BaseSettings
from typing import Literal


class Settings(BaseSettings):
    # Binance API credentials
    BINANCE_API_KEY: str = ""
    BINANCE_SECRET_KEY: str = ""

    # Trading mode: "simulation" (paper trading) or "real"
    TRADING_MODE: Literal["simulation", "real"] = "simulation"

    # Default trading pair
    TRADING_PAIR: str = "BTCUSDT"

    # Available trading pairs for the UI
    AVAILABLE_PAIRS: list[str] = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "ADAUSDT"]

    # Risk management defaults
    MAX_POSITION_SIZE: float = 0.1       # Max position size in base currency
    STOP_LOSS_PCT: float = 2.0           # Stop loss percentage
    TAKE_PROFIT_PCT: float = 3.0         # Take profit percentage
    MAX_DAILY_LOSS: float = 100.0        # Max daily loss in quote currency (USDT)

    # Simulation starting balance
    SIM_STARTING_BALANCE: float = 10000.0

    # Database
    DATABASE_URL: str = "sqlite+aiosqlite:///./trading_bot.db"

    # Strategy: "scalping", "trend_following", "arbitrage"
    DEFAULT_STRATEGY: str = "scalping"

    # WebSocket
    WS_UPDATE_INTERVAL: float = 1.0  # seconds between WS pushes

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
    }


settings = Settings()

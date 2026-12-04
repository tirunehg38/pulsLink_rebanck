import numpy as np
import pandas as pd
from typing import List, Tuple, Dict, Any

class BaselineForecaster:
    """
    Baseline statistical model using recency-weighted moving average and historical daily rates.
    Provides predictable, transparent benchmark forecasts.
    """

    def __init__(self, window: int = 7, alpha: float = 0.3):
        self.window = window
        self.alpha = alpha
        self.daily_mean = 0.0
        self.std_dev = 0.0
        self.trained = False

    def fit(self, daily_series: pd.Series):
        if len(daily_series) == 0:
            self.daily_mean = 0.0
            self.std_dev = 0.0
            self.trained = True
            return self

        # Use exponential smoothing or rolling weighted average
        if len(daily_series) >= self.window:
            rolling_window = daily_series.iloc[-self.window:]
            # Weighted average giving more weight to recent days
            weights = np.linspace(0.5, 1.0, len(rolling_window))
            weights /= weights.sum()
            self.daily_mean = float(np.sum(rolling_window.values * weights))
        else:
            self.daily_mean = float(daily_series.mean())

        # Residual std dev
        residuals = daily_series.values - self.daily_mean
        self.std_dev = float(np.std(residuals)) if len(residuals) > 1 else max(0.5, self.daily_mean * 0.3)
        self.trained = True
        return self

    def predict(self, horizon: int) -> Tuple[List[float], float]:
        """
        Returns (daily_forecasts, total_predicted_demand)
        """
        daily = [max(0.0, round(float(self.daily_mean), 2)) for _ in range(horizon)]
        total = round(sum(daily), 1)
        return daily, total

    def evaluate(self, y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, float]:
        if len(y_true) == 0:
            return {"mae": 0.0, "rmse": 0.0}
        mae = float(np.mean(np.abs(y_true - y_pred)))
        rmse = float(np.sqrt(np.mean((y_true - y_pred) ** 2)))
        return {"mae": round(mae, 3), "rmse": round(rmse, 3)}

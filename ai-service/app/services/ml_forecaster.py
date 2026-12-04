import numpy as np
import pandas as pd
from typing import List, Tuple, Dict, Any, Optional
from sklearn.linear_model import Ridge

class MLForecaster:
    """
    Supervised machine-learning demand forecaster.
    Employs Ridge regression with temporal and lag-demand features.
    Only trained when historical volume and duration satisfy data sufficiency.
    """

    def __init__(self, alpha: float = 1.0):
        self.alpha = alpha
        self.model = Ridge(alpha=alpha, positive=False)
        self.trained = False
        self.feature_names = [
            "day_of_week",
            "is_weekend",
            "lag_1",
            "lag_7",
            "rolling_mean_3",
            "rolling_mean_7",
            "urgency_score"
        ]
        self.std_dev = 0.0

    def _build_features(self, df_daily: pd.DataFrame) -> Tuple[np.ndarray, np.ndarray]:
        """
        Builds feature matrix X and target y from a continuous daily time series DataFrame.
        DataFrame must contain columns: ['units', 'urgency_score', 'date']
        """
        df = df_daily.copy()
        df["day_of_week"] = df["date"].dt.dayofweek
        df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)
        df["lag_1"] = df["units"].shift(1).fillna(df["units"].mean())
        df["lag_7"] = df["units"].shift(7).fillna(df["lag_1"])
        df["rolling_mean_3"] = df["units"].rolling(window=3, min_periods=1).mean().shift(1).fillna(df["units"].mean())
        df["rolling_mean_7"] = df["units"].rolling(window=7, min_periods=1).mean().shift(1).fillna(df["rolling_mean_3"])

        # Target is current day units
        X = df[self.feature_names].values
        y = df["units"].values
        return X, y

    def fit(self, df_daily: pd.DataFrame):
        if len(df_daily) < 10:
            raise ValueError("Insufficient daily observations to fit ML model (minimum 10 required).")

        X, y = self._build_features(df_daily)
        self.model.fit(X, y)
        self.trained = True

        y_pred = np.clip(self.model.predict(X), 0, None)
        residuals = y - y_pred
        self.std_dev = float(np.std(residuals)) if len(residuals) > 1 else 0.5
        return self

    def predict_forward(self, df_daily: pd.DataFrame, horizon: int) -> Tuple[List[float], float]:
        """
        Recursive multi-step forward prediction for the next `horizon` days.
        """
        if not self.trained:
            raise RuntimeError("Model has not been trained.")

        last_date = df_daily["date"].max()
        history = df_daily[["date", "units", "urgency_score"]].copy()

        daily_predictions: List[float] = []

        for h in range(1, horizon + 1):
            next_date = last_date + pd.Timedelta(days=h)
            dow = next_date.dayofweek
            is_wknd = 1 if dow >= 5 else 0

            # Lags from existing history + predictions
            lag_1 = float(history["units"].iloc[-1])
            lag_7 = float(history["units"].iloc[-7]) if len(history) >= 7 else lag_1

            roll_3 = float(history["units"].iloc[-3:].mean()) if len(history) >= 3 else lag_1
            roll_7 = float(history["units"].iloc[-7:].mean()) if len(history) >= 7 else roll_3

            urgency_score = float(history["urgency_score"].iloc[-3:].mean()) if len(history) >= 3 else 1.0

            x_vec = np.array([[dow, is_wknd, lag_1, lag_7, roll_3, roll_7, urgency_score]])
            pred_val = float(np.clip(self.model.predict(x_vec)[0], 0, None))
            daily_predictions.append(round(pred_val, 2))

            # Append to history for recursive lags
            new_row = pd.DataFrame([{
                "date": next_date,
                "units": pred_val,
                "urgency_score": urgency_score
            }])
            history = pd.concat([history, new_row], ignore_index=True)

        total_demand = round(sum(daily_predictions), 1)
        return daily_predictions, total_demand

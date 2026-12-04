import numpy as np
import pandas as pd
from typing import Dict, Any, Tuple
from app.services.baseline_forecaster import BaselineForecaster
from app.services.ml_forecaster import MLForecaster

class ModelEvaluator:
    """
    Executes chronological validation (time-series backtest) to compare
    the Baseline statistical model against the Machine Learning model.
    Guarantees no data leakage by strictly partitioning chronologically.
    """

    @staticmethod
    def evaluate_chronological(df_daily: pd.DataFrame) -> Dict[str, Any]:
        """
        Splits data chronologically into train and holdout validation sets.
        Compares BaselineForecaster vs MLForecaster.
        Returns evaluation metrics, comparison, and selected model name.
        """
        n = len(df_daily)
        # Check minimum data sufficiency for ML
        non_zero_count = int((df_daily["units"] > 0).sum())

        if n < 14 or non_zero_count < 5:
            # Fit baseline on all available data
            baseline = BaselineForecaster()
            baseline.fit(df_daily["units"])
            return {
                "selected_model": "baseline_moving_average",
                "is_ml_used": False,
                "reason": "Insufficient chronological time steps for ML training (minimum 14 days and 5 demand events required).",
                "baseline_metrics": {"mae": 0.0, "rmse": 0.0},
                "ml_metrics": None,
                "model_instance": baseline
            }

        # Holdout horizon: last 7 days or 25% of history
        val_size = min(7, max(3, n // 4))
        train_df = df_daily.iloc[:-val_size].copy()
        val_df = df_daily.iloc[-val_size:].copy()

        y_val = val_df["units"].values

        # 1. Baseline Evaluation
        baseline = BaselineForecaster()
        baseline.fit(train_df["units"])
        base_preds, _ = baseline.predict(val_size)
        base_mae = float(np.mean(np.abs(y_val - np.array(base_preds))))
        base_rmse = float(np.sqrt(np.mean((y_val - np.array(base_preds)) ** 2)))

        # 2. ML Evaluation
        ml_mae = float("inf")
        ml_rmse = float("inf")
        ml_fit_success = False

        ml = MLForecaster()
        try:
            ml.fit(train_df)
            ml_preds, _ = ml.predict_forward(train_df, val_size)
            ml_mae = float(np.mean(np.abs(y_val - np.array(ml_preds))))
            ml_rmse = float(np.sqrt(np.mean((y_val - np.array(ml_preds)) ** 2)))
            ml_fit_success = True
        except Exception:
            ml_fit_success = False

        comparison = {
            "validation_window_days": val_size,
            "baseline": {"mae": round(base_mae, 3), "rmse": round(base_rmse, 3)},
            "machine_learning": {
                "mae": round(ml_mae, 3) if ml_fit_success else None,
                "rmse": round(ml_rmse, 3) if ml_fit_success else None,
                "trained": ml_fit_success
            }
        }

        # Decision rule: ML is selected only if it improves over baseline MAE
        if ml_fit_success and ml_mae < base_mae:
            # Retrain ML on full dataset for forward inference
            full_ml = MLForecaster()
            full_ml.fit(df_daily)
            return {
                "selected_model": "ml_ridge_regression",
                "is_ml_used": True,
                "reason": f"ML demonstrated superior chronological validation accuracy (MAE: {round(ml_mae, 3)} vs Baseline: {round(base_mae, 3)}).",
                "comparison": comparison,
                "model_instance": full_ml
            }
        else:
            # Baseline was superior or ML did not converge/beat baseline
            full_baseline = BaselineForecaster()
            full_baseline.fit(df_daily["units"])
            reason = (
                f"Baseline model outperformed or matched ML during chronological validation "
                f"(Baseline MAE: {round(base_mae, 3)} vs ML MAE: {round(ml_mae, 3)})."
                if ml_fit_success
                else "Baseline model chosen as ML did not meet fitting criteria."
            )
            return {
                "selected_model": "baseline_moving_average",
                "is_ml_used": False,
                "reason": reason,
                "comparison": comparison,
                "model_instance": full_baseline
            }

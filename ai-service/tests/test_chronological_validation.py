import pytest
import numpy as np
import pandas as pd
from datetime import datetime, timedelta
from app.services.model_evaluator import ModelEvaluator
from app.services.baseline_forecaster import BaselineForecaster
from app.services.ml_forecaster import MLForecaster

def test_chronological_evaluator_selects_baseline_on_sparse_data():
    """
    Requirement 7: Implement a machine-learning model only when the available data supports it.
    With < 14 days or < 5 demand events, evaluator must automatically select baseline.
    """
    dates = pd.date_range("2026-01-01", periods=8, freq="D")
    df = pd.DataFrame({
        "date": dates,
        "units": [0.0, 1.0, 0.0, 2.0, 0.0, 0.0, 1.0, 0.0],
        "urgency_score": [1.0] * 8
    })

    result = ModelEvaluator.evaluate_chronological(df)
    assert result["selected_model"] == "baseline_moving_average"
    assert result["is_ml_used"] is False
    assert "Insufficient" in result["reason"]

def test_chronological_evaluator_evaluates_and_compares_models():
    """
    Requirement 8: Evaluate model performance using chronological validation
    and compare it with the baseline.
    """
    # 28 days of synthetic daily blood requests with cyclical weekend surge
    dates = pd.date_range("2026-01-01", periods=28, freq="D")
    units = []
    for d in dates:
        # Higher emergency trauma demand on weekends
        base = 4.0 if d.dayofweek in (4, 5, 6) else 1.5
        noise = (d.day % 3) * 0.5
        units.append(base + noise)

    df = pd.DataFrame({
        "date": dates,
        "units": units,
        "urgency_score": [1.5] * len(dates)
    })

    result = ModelEvaluator.evaluate_chronological(df)
    assert result["selected_model"] in ("ml_ridge_regression", "baseline_moving_average")
    assert "comparison" in result
    comp = result["comparison"]
    assert "baseline" in comp
    assert "mae" in comp["baseline"]
    assert "rmse" in comp["baseline"]
    assert "machine_learning" in comp
    assert comp["machine_learning"]["trained"] is True

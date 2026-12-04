import math
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Tuple, Any, Optional
import numpy as np
import pandas as pd

from app.models.schemas import (
    VALID_BLOOD_TYPES,
    VALID_BLOOD_COMPONENTS,
    HistoricalEmergencyRequest,
    InventoryItem,
    ExpectedIncomingItem,
    StockReservationItem,
    DailyForecast,
    UncertaintyInterval,
    ModelInfo,
    ShortageRiskInfo,
    GroupComponentForecast,
    HospitalDemandPredictionResponse
)
from app.services.baseline_forecaster import BaselineForecaster
from app.services.ml_forecaster import MLForecaster
from app.services.model_evaluator import ModelEvaluator
from app.services.risk_calculator import RiskCalculator

class DemandPredictionService:
    """
    Core Blood Demand Prediction Engine.
    Processes authorized historical emergency alerts, runs chronological validation,
    computes uncertainty bounds, and produces 7-day and 14-day forecasts partitioned
    by hospital, blood group, and component.
    """

    MIN_SAMPLES_FOR_SUFFICIENT = 4  # Minimum historical requests required to declare sufficient data
    MIN_DAYS_SPAN_FOR_SUFFICIENT = 5 # Minimum observation date span

    @classmethod
    def generate_forecast(
        cls,
        hospital_id: str,
        forecast_days: int,
        historical_requests: List[HistoricalEmergencyRequest],
        inventory: List[InventoryItem],
        expected_incoming: List[ExpectedIncomingItem],
        stock_reservations: List[StockReservationItem]
    ) -> HospitalDemandPredictionResponse:
        """
        Orchestrates demand prediction across all standard blood types and components.
        """
        # Index inventory, incoming, and reservations by (blood_type, blood_component)
        inventory_map: Dict[Tuple[str, str], int] = {}
        for item in inventory:
            inventory_map[(item.blood_type.upper(), item.blood_component.lower())] = item.units_available

        incoming_map: Dict[Tuple[str, str], int] = {}
        for item in expected_incoming:
            incoming_map[(item.blood_type.upper(), item.blood_component.lower())] = (
                incoming_map.get((item.blood_type.upper(), item.blood_component.lower()), 0) + item.units_expected
            )

        reservations_map: Dict[Tuple[str, str], int] = {}
        for item in stock_reservations:
            reservations_map[(item.blood_type.upper(), item.blood_component.lower())] = (
                reservations_map.get((item.blood_type.upper(), item.blood_component.lower()), 0) + item.units_reserved
            )

        # Parse historical requests into structured records
        parsed_requests = []
        for req in historical_requests:
            try:
                # Support ISO timestamps with or without timezone
                ts_str = req.created_at.replace("Z", "+00:00")
                dt = datetime.fromisoformat(ts_str)
            except Exception:
                dt = datetime.now(timezone.utc)

            urgency_weight = {
                "critical": 3.0,
                "high": 2.0,
                "medium": 1.0,
                "low": 0.5
            }.get((req.urgency or "medium").lower(), 1.0)

            parsed_requests.append({
                "blood_type": req.blood_type.upper(),
                "blood_component": req.blood_component.lower(),
                "units_needed": req.units_needed,
                "urgency_score": urgency_weight,
                "timestamp": dt,
                "date": dt.date()
            })

        df_requests = pd.DataFrame(parsed_requests)

        group_forecasts: List[GroupComponentForecast] = []
        seven_day_hospital_total = 0.0
        fourteen_day_hospital_total = 0.0

        # We evaluate forecasts for all 8 standard blood groups (primary component: whole_blood, plus any others present)
        components_to_evaluate = set(["whole_blood"])
        if not df_requests.empty and "blood_component" in df_requests.columns:
            components_to_evaluate.update(df_requests["blood_component"].unique())

        now_utc = datetime.now(timezone.utc)

        for blood_type in VALID_BLOOD_TYPES:
            for component in sorted(components_to_evaluate):
                inv_units = inventory_map.get((blood_type, component), 0)
                inc_units = incoming_map.get((blood_type, component), 0)
                res_units = reservations_map.get((blood_type, component), 0)

                # Filter requests for this specific group and component
                group_df = (
                    df_requests[
                        (df_requests["blood_type"] == blood_type) &
                        (df_requests["blood_component"] == component)
                    ]
                    if not df_requests.empty
                    else pd.DataFrame()
                )

                forecast_result = cls._forecast_group(
                    blood_type=blood_type,
                    component=component,
                    group_df=group_df,
                    forecast_days=forecast_days,
                    inv_units=inv_units,
                    inc_units=inc_units,
                    res_units=res_units,
                    anchor_date=now_utc
                )

                group_forecasts.append(forecast_result)
                seven_day_hospital_total += forecast_result.seven_day_predicted_demand
                fourteen_day_hospital_total += forecast_result.fourteen_day_predicted_demand

        # Hospital-wide risk aggregation
        max_risk_score = max((f.shortage_risk.risk_score for f in group_forecasts), default=0.0)
        has_critical = any(f.shortage_risk.risk_level == "CRITICAL" for f in group_forecasts)
        has_high = any(f.shortage_risk.risk_level == "HIGH" for f in group_forecasts)
        has_medium = any(f.shortage_risk.risk_level == "MEDIUM" for f in group_forecasts)

        if has_critical:
            overall_risk = "CRITICAL"
        elif has_high:
            overall_risk = "HIGH"
        elif has_medium:
            overall_risk = "MEDIUM"
        else:
            overall_risk = "LOW"

        # Check overall hospital data sufficiency
        hospital_sufficiency = "sufficient" if any(f.data_sufficiency == "sufficient" for f in group_forecasts) else "insufficient"

        # Global recommendations
        global_recommendations = []
        critical_groups = [f.blood_type for f in group_forecasts if f.shortage_risk.risk_level == "CRITICAL"]
        if critical_groups:
            global_recommendations.append(
                f"Critical alert: {', '.join(set(critical_groups))} projected stockouts detected. "
                "Mobilize regional blood bank dispatch and emergency donor notifications immediately."
            )
        elif has_high:
            global_recommendations.append(
                "High shortage risk detected in one or more blood groups. Prepare donor recruitment campaign."
            )
        else:
            global_recommendations.append(
                "Overall hospital blood reserves are within safe projected operational thresholds."
            )

        return HospitalDemandPredictionResponse(
            hospital_id=hospital_id,
            forecast_days=forecast_days,
            generated_at=now_utc.isoformat(),
            seven_day_total_predicted_demand=round(seven_day_hospital_total, 1),
            fourteen_day_total_predicted_demand=round(fourteen_day_hospital_total, 1),
            overall_shortage_risk=overall_risk,
            overall_risk_score=round(max_risk_score, 2),
            data_sufficiency=hospital_sufficiency,
            group_forecasts=group_forecasts,
            global_recommendations=global_recommendations
        )

    @classmethod
    def _forecast_group(
        cls,
        blood_type: str,
        component: str,
        group_df: pd.DataFrame,
        forecast_days: int,
        inv_units: int,
        inc_units: int,
        res_units: int,
        anchor_date: datetime
    ) -> GroupComponentForecast:
        sample_count = len(group_df)
        days_span = 0

        if sample_count > 0:
            min_date = group_df["date"].min()
            max_date = group_df["date"].max()
            days_span = (max_date - min_date).days + 1

        is_sufficient = (
            sample_count >= cls.MIN_SAMPLES_FOR_SUFFICIENT and
            days_span >= cls.MIN_DAYS_SPAN_FOR_SUFFICIENT
        )

        # Build continuous daily time series if data exists
        if is_sufficient:
            # Construct continuous date range from min_date to max_date
            idx = pd.date_range(min_date, max_date, freq="D")
            daily_agg = group_df.groupby("date").agg({
                "units_needed": "sum",
                "urgency_score": "mean"
            }).reindex(idx.date, fill_value=0)

            df_daily = pd.DataFrame({
                "date": pd.to_datetime(idx),
                "units": daily_agg["units_needed"].values.astype(float),
                "urgency_score": daily_agg["urgency_score"].values.astype(float)
            })
            # Default missing urgency score to 1.0
            df_daily["urgency_score"] = df_daily["urgency_score"].replace(0.0, 1.0)

            # Chronological evaluation and model selection
            eval_result = ModelEvaluator.evaluate_chronological(df_daily)
            selected_model = eval_result["selected_model"]
            is_ml_used = eval_result["is_ml_used"]
            model_instance = eval_result["model_instance"]
            comparison = eval_result.get("comparison")

            # Forecast 14 days forward to cover both 7-day and 14-day demands
            if is_ml_used and isinstance(model_instance, MLForecaster):
                daily_14, _ = model_instance.predict_forward(df_daily, 14)
                std_err = model_instance.std_dev
            else:
                daily_14, _ = model_instance.predict(14)
                std_err = model_instance.std_dev

            # Slice according to requested forecast_days
            active_daily_values = daily_14[:forecast_days]
            active_predicted_demand = round(sum(active_daily_values), 1)

            seven_day_pred = round(sum(daily_14[:7]), 1)
            fourteen_day_pred = round(sum(daily_14[:14]), 1)

            # Uncertainty calculation (95% confidence interval for aggregate forecast)
            # Total variance over H steps: H * (std_err^2)
            total_se = round(float(std_err * math.sqrt(forecast_days)), 2)
            ci_margin = round(1.96 * total_se, 1)
            ci_lower = max(0.0, round(active_predicted_demand - ci_margin, 1))
            ci_upper = round(active_predicted_demand + ci_margin, 1)

            daily_forecasts: List[DailyForecast] = []
            for i, val in enumerate(active_daily_values):
                f_date = (anchor_date + timedelta(days=i + 1)).strftime("%Y-%m-%d")
                daily_forecasts.append(DailyForecast(
                    day_offset=i + 1,
                    date=f_date,
                    predicted_units=val
                ))

            sufficiency_status = "sufficient"
            sufficiency_reason = None
            model_info = ModelInfo(
                model_type=selected_model,
                baseline_model="baseline_moving_average",
                is_ml_used=is_ml_used,
                chronological_validation=comparison
            )

        else:
            # INSUFFICIENT DATA
            # Do NOT invent false predictions; return explicit insufficient status
            sufficiency_status = "insufficient"
            if sample_count == 0:
                sufficiency_reason = "No historical emergency blood requests recorded for this blood group and component."
            else:
                sufficiency_reason = (
                    f"Only {sample_count} historical emergency request(s) recorded across {days_span} day(s). "
                    f"A minimum of {cls.MIN_SAMPLES_FOR_SUFFICIENT} requests over {cls.MIN_DAYS_SPAN_FOR_SUFFICIENT} days is required for reliable statistical forecasting."
                )

            # When minimal records exist, calculate conservative non-zero mean or zero
            if sample_count > 0:
                total_units = float(group_df["units_needed"].sum())
                # Conservative average daily rate spread over observation window
                daily_rate = round(total_units / max(7, days_span), 2)
            else:
                daily_rate = 0.0

            daily_14 = [daily_rate for _ in range(14)]
            active_daily_values = daily_14[:forecast_days]
            active_predicted_demand = round(sum(active_daily_values), 1)

            seven_day_pred = round(sum(daily_14[:7]), 1)
            fourteen_day_pred = round(sum(daily_14[:14]), 1)

            std_err = max(1.0, daily_rate * 0.8)
            total_se = round(float(std_err * math.sqrt(forecast_days)), 2)
            ci_margin = round(1.96 * total_se, 1)
            ci_lower = max(0.0, round(active_predicted_demand - ci_margin, 1))
            ci_upper = round(active_predicted_demand + ci_margin, 1)

            daily_forecasts = []
            for i, val in enumerate(active_daily_values):
                f_date = (anchor_date + timedelta(days=i + 1)).strftime("%Y-%m-%d")
                daily_forecasts.append(DailyForecast(
                    day_offset=i + 1,
                    date=f_date,
                    predicted_units=val
                ))

            model_info = ModelInfo(
                model_type="none_insufficient_data",
                baseline_model="baseline_historical_mean",
                is_ml_used=False,
                chronological_validation={
                    "status": "skipped",
                    "reason": sufficiency_reason
                }
            )

        # Calculate shortage risk
        risk_result = RiskCalculator.calculate_shortage_risk(
            predicted_demand=active_predicted_demand,
            usable_inventory=inv_units,
            expected_incoming=inc_units,
            stock_reservations=res_units,
            blood_type=blood_type,
            blood_component=component,
            forecast_days=forecast_days
        )

        shortage_risk = ShortageRiskInfo(
            risk_level=risk_result["risk_level"],
            risk_score=risk_result["risk_score"],
            usable_inventory=risk_result["usable_inventory"],
            expected_incoming=risk_result["expected_incoming"],
            stock_reservations=risk_result["stock_reservations"],
            net_available=risk_result["net_available"],
            projected_shortage=risk_result["projected_shortage"],
            status_label=risk_result["status_label"]
        )

        recommended_actions = risk_result["recommended_actions"]
        if not is_sufficient:
            recommended_actions.insert(
                0,
                "Advisory: Historical data is insufficient for machine learning. Estimates reflect conservative historical volume."
            )

        return GroupComponentForecast(
            blood_type=blood_type,
            blood_component=component,
            forecast_days=forecast_days,
            predicted_demand=active_predicted_demand,
            seven_day_predicted_demand=seven_day_pred,
            fourteen_day_predicted_demand=fourteen_day_pred,
            daily_forecasts=daily_forecasts,
            data_sufficiency=sufficiency_status,
            sufficiency_reason=sufficiency_reason,
            historical_sample_count=sample_count,
            uncertainty=UncertaintyInterval(
                lower=ci_lower,
                upper=ci_upper,
                standard_error=total_se,
                confidence_level=0.95
            ),
            shortage_risk=shortage_risk,
            model_info=model_info,
            recommended_actions=recommended_actions
        )

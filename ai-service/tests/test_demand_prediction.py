import pytest
from datetime import datetime, timedelta, timezone
from app.services.demand_prediction import DemandPredictionService
from app.services.baseline_forecaster import BaselineForecaster
from app.services.risk_calculator import RiskCalculator
from app.models.schemas import (
    HistoricalEmergencyRequest,
    InventoryItem,
    ExpectedIncomingItem,
    StockReservationItem
)

def test_missing_historical_data_returns_insufficient_status():
    """
    Requirement 11: Do not invent predictions when historical data is insufficient.
    Return an explicit insufficient-data status and an appropriate baseline or no-prediction response.
    """
    hospital_id = "22222222-2222-2222-2222-222222222222"
    inventory = [
        InventoryItem(blood_type="O-", blood_component="whole_blood", units_available=3),
        InventoryItem(blood_type="A+", blood_component="whole_blood", units_available=5),
    ]

    # Zero historical requests
    response = DemandPredictionService.generate_forecast(
        hospital_id=hospital_id,
        forecast_days=7,
        historical_requests=[],
        inventory=inventory,
        expected_incoming=[],
        stock_reservations=[]
    )

    assert response.hospital_id == hospital_id
    assert response.forecast_days == 7
    assert response.data_sufficiency == "insufficient"
    assert response.seven_day_total_predicted_demand == 0.0

    # Every blood group must be marked as insufficient
    for forecast in response.group_forecasts:
        assert forecast.data_sufficiency == "insufficient"
        assert forecast.sufficiency_reason is not None
        assert "No historical emergency blood requests" in forecast.sufficiency_reason
        assert forecast.model_info.model_type == "none_insufficient_data"
        assert len(forecast.daily_forecasts) == 7

def test_sparse_historical_data_flagged_as_insufficient():
    """
    When historical data exists but is below the minimum threshold (e.g. only 1 or 2 events),
    it must still flag data_sufficiency as 'insufficient' without inventing false trends.
    """
    now = datetime.now(timezone.utc)
    historical_requests = [
        HistoricalEmergencyRequest(
            alert_id="alert-1",
            blood_type="O+",
            blood_component="whole_blood",
            units_needed=2,
            urgency="high",
            created_at=(now - timedelta(days=1)).isoformat()
        )
    ]

    response = DemandPredictionService.generate_forecast(
        hospital_id="22222222-2222-2222-2222-222222222222",
        forecast_days=7,
        historical_requests=historical_requests,
        inventory=[InventoryItem(blood_type="O+", blood_component="whole_blood", units_available=4)],
        expected_incoming=[],
        stock_reservations=[]
    )

    o_plus_forecast = next(f for f in response.group_forecasts if f.blood_type == "O+" and f.blood_component == "whole_blood")
    assert o_plus_forecast.data_sufficiency == "insufficient"
    assert "Only 1 historical emergency request" in o_plus_forecast.sufficiency_reason

def test_prediction_calculations_with_sufficient_data():
    """
    Tests forecasting when historical series is sufficient.
    Verifies 7-day and 14-day forecasts and daily breakdown.
    """
    now = datetime.now(timezone.utc)
    historical_requests = []

    # Create 14 days of realistic emergency requests for O-
    for i in range(14, 0, -1):
        historical_requests.append(
            HistoricalEmergencyRequest(
                alert_id=f"alert-o-{i}",
                blood_type="O-",
                blood_component="whole_blood",
                units_needed=2 if i % 2 == 0 else 3,
                urgency="high" if i % 3 == 0 else "critical",
                created_at=(now - timedelta(days=i)).isoformat()
            )
        )

    response = DemandPredictionService.generate_forecast(
        hospital_id="22222222-2222-2222-2222-222222222222",
        forecast_days=7,
        historical_requests=historical_requests,
        inventory=[InventoryItem(blood_type="O-", blood_component="whole_blood", units_available=10)],
        expected_incoming=[ExpectedIncomingItem(blood_type="O-", blood_component="whole_blood", units_expected=2)],
        stock_reservations=[StockReservationItem(blood_type="O-", blood_component="whole_blood", units_reserved=1)]
    )

    o_minus = next(f for f in response.group_forecasts if f.blood_type == "O-" and f.blood_component == "whole_blood")
    assert o_minus.data_sufficiency == "sufficient"
    assert o_minus.predicted_demand > 0
    assert o_minus.seven_day_predicted_demand > 0
    assert o_minus.fourteen_day_predicted_demand > o_minus.seven_day_predicted_demand
    assert len(o_minus.daily_forecasts) == 7
    assert o_minus.uncertainty.lower <= o_minus.predicted_demand <= o_minus.uncertainty.upper
    assert o_minus.model_info.model_type in ("baseline_moving_average", "ml_ridge_regression")

def test_different_blood_groups_and_components():
    """
    Requirement 5: Forecast separately by hospital, blood group and blood component.
    """
    now = datetime.now(timezone.utc)
    historical_requests = [
        # O- red blood cells
        HistoricalEmergencyRequest(
            blood_type="O-", blood_component="red_blood_cells", units_needed=3,
            urgency="critical", created_at=(now - timedelta(days=6)).isoformat()
        ),
        HistoricalEmergencyRequest(
            blood_type="O-", blood_component="red_blood_cells", units_needed=4,
            urgency="critical", created_at=(now - timedelta(days=4)).isoformat()
        ),
        HistoricalEmergencyRequest(
            blood_type="O-", blood_component="red_blood_cells", units_needed=2,
            urgency="high", created_at=(now - timedelta(days=2)).isoformat()
        ),
        HistoricalEmergencyRequest(
            blood_type="O-", blood_component="red_blood_cells", units_needed=3,
            urgency="critical", created_at=(now - timedelta(days=1)).isoformat()
        ),
        # A+ platelets
        HistoricalEmergencyRequest(
            blood_type="A+", blood_component="platelets", units_needed=1,
            urgency="medium", created_at=(now - timedelta(days=5)).isoformat()
        ),
        HistoricalEmergencyRequest(
            blood_type="A+", blood_component="platelets", units_needed=2,
            urgency="high", created_at=(now - timedelta(days=3)).isoformat()
        ),
        HistoricalEmergencyRequest(
            blood_type="A+", blood_component="platelets", units_needed=1,
            urgency="medium", created_at=(now - timedelta(days=2)).isoformat()
        ),
        HistoricalEmergencyRequest(
            blood_type="A+", blood_component="platelets", units_needed=2,
            urgency="high", created_at=(now - timedelta(days=1)).isoformat()
        ),
    ]

    response = DemandPredictionService.generate_forecast(
        hospital_id="22222222-2222-2222-2222-222222222222",
        forecast_days=7,
        historical_requests=historical_requests,
        inventory=[
            InventoryItem(blood_type="O-", blood_component="red_blood_cells", units_available=2),
            InventoryItem(blood_type="A+", blood_component="platelets", units_available=1)
        ],
        expected_incoming=[],
        stock_reservations=[]
    )

    components_found = set(f.blood_component for f in response.group_forecasts)
    assert "red_blood_cells" in components_found
    assert "platelets" in components_found
    assert "whole_blood" in components_found

    o_neg_rbc = next(f for f in response.group_forecasts if f.blood_type == "O-" and f.blood_component == "red_blood_cells")
    assert o_neg_rbc.data_sufficiency == "sufficient"
    assert o_neg_rbc.shortage_risk.risk_level in ("CRITICAL", "HIGH")
    assert any("platelet" in act.lower() for f in response.group_forecasts if f.blood_component == "platelets" for act in f.recommended_actions)

def test_insufficient_inventory_triggers_critical_shortage_risk():
    """
    Requirement 10: Calculate shortage risk using predicted demand, usable inventory,
    expected incoming units and relevant stock reservations.
    """
    risk = RiskCalculator.calculate_shortage_risk(
        predicted_demand=15.0,
        usable_inventory=2,
        expected_incoming=1,
        stock_reservations=2,
        blood_type="O-",
        blood_component="whole_blood",
        forecast_days=7
    )

    # net_available = 2 + 1 - 2 = 1
    assert risk["net_available"] == 1
    assert risk["projected_shortage"] == 14
    assert risk["risk_level"] == "CRITICAL"
    assert risk["risk_score"] >= 0.8
    assert any("urgent" in act.lower() or "emergency" in act.lower() for act in risk["recommended_actions"])

def test_safe_inventory_has_low_shortage_risk():
    risk = RiskCalculator.calculate_shortage_risk(
        predicted_demand=5.0,
        usable_inventory=20,
        expected_incoming=5,
        stock_reservations=0,
        blood_type="A+",
        blood_component="whole_blood",
        forecast_days=7
    )

    # net_available = 25
    assert risk["net_available"] == 25
    assert risk["projected_shortage"] == 0
    assert risk["risk_level"] == "LOW"
    assert risk["risk_score"] <= 0.25

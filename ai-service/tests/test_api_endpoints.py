import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.config import AI_SERVICE_SECRET_KEY

client = TestClient(app)

def test_home_and_health():
    res = client.get("/")
    assert res.status_code == 200
    assert res.json()["status"] == "success"

    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"

def test_predict_endpoint_unauthorized_without_token():
    payload = {
        "hospital_id": "22222222-2222-2222-2222-222222222222",
        "forecast_days": 7,
        "historical_requests": [],
        "inventory": []
    }
    # No auth header
    res = client.post("/api/predict/demand", json=payload)
    assert res.status_code == 401

    # Wrong token
    res = client.post(
        "/api/predict/demand",
        json=payload,
        headers={"Authorization": "Bearer invalid-token"}
    )
    assert res.status_code == 401

def test_predict_endpoint_authorized_with_bearer_or_x_key():
    payload = {
        "hospital_id": "22222222-2222-2222-2222-222222222222",
        "forecast_days": 7,
        "historical_requests": [],
        "inventory": [{"blood_type": "O+", "blood_component": "whole_blood", "units_available": 10}]
    }

    # Bearer header
    res = client.post(
        "/api/predict/demand",
        json=payload,
        headers={"Authorization": f"Bearer {AI_SERVICE_SECRET_KEY}"}
    )
    assert res.status_code == 200
    data = res.json()
    assert data["hospital_id"] == "22222222-2222-2222-2222-222222222222"
    assert data["forecast_days"] == 7
    assert "advisory_disclaimer" in data

    # X-AI-Service-Key header
    res = client.post(
        "/api/predict/demand",
        json=payload,
        headers={"X-AI-Service-Key": AI_SERVICE_SECRET_KEY}
    )
    assert res.status_code == 200

def test_predict_endpoint_invalid_forecast_days():
    # 5 days is invalid (must be 7 or 14)
    payload = {
        "hospital_id": "22222222-2222-2222-2222-222222222222",
        "forecast_days": 5,
        "historical_requests": [],
        "inventory": []
    }
    res = client.post(
        "/api/predict/demand",
        json=payload,
        headers={"Authorization": f"Bearer {AI_SERVICE_SECRET_KEY}"}
    )
    assert res.status_code in (400, 422)

def test_predict_endpoint_fourteen_day_forecast():
    payload = {
        "hospital_id": "22222222-2222-2222-2222-222222222222",
        "forecast_days": 14,
        "historical_requests": [],
        "inventory": []
    }
    res = client.post(
        "/api/predict/demand",
        json=payload,
        headers={"Authorization": f"Bearer {AI_SERVICE_SECRET_KEY}"}
    )
    assert res.status_code == 200
    data = res.json()
    assert data["forecast_days"] == 14
    for group in data["group_forecasts"]:
        assert len(group["daily_forecasts"]) == 14

from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from app.config import AI_SERVICE_SECRET_KEY
from app.utils.auth import verify_service_token
from app.models.schemas import (
    PredictionRequest,
    HospitalDemandPredictionResponse,
    RegionalIntelligenceRequest,
    RegionalIntelligenceResponse
)
from app.services.demand_prediction import DemandPredictionService
from app.services.regional_intelligence import RegionalIntelligenceService

app = FastAPI(
    title="PulseLink AI Service",
    description="AI-powered blood demand prediction, donor matching and dispatch optimization",
    version="1.0.0"
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def home():
    return {
        "message": "PulseLink AI Service is running!",
        "status": "success",
        "service": "ai-demand-prediction"
    }

@app.get("/health")
def health():
    return {
        "status": "healthy",
        "service": "PulseLink AI Demand Prediction"
    }

@app.post(
    "/api/predict/demand",
    response_model=HospitalDemandPredictionResponse,
    dependencies=[Depends(verify_service_token)],
    summary="Predict Hospital Blood Demand & Evaluate Shortage Risk",
    description="Generates 7-day and 14-day blood demand forecasts with chronological validation, uncertainty bounds, and shortage risk analysis."
)
def predict_blood_demand(request: PredictionRequest):
    try:
        if request.forecast_days not in (7, 14):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="forecast_days must be either 7 or 14."
            )

        response = DemandPredictionService.generate_forecast(
            hospital_id=request.hospital_id,
            forecast_days=request.forecast_days,
            historical_requests=request.historical_requests,
            inventory=request.inventory,
            expected_incoming=request.expected_incoming,
            stock_reservations=request.stock_reservations
        )
        return response

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Demand prediction failed: {str(exc)}"
        )

@app.post(
    "/api/predict/regional-intelligence",
    response_model=RegionalIntelligenceResponse,
    dependencies=[Depends(verify_service_token)],
    summary="Predict Regional Blood Demand & Recommend Inter-Hospital Transfers",
    description="Analyzes multi-facility network data, predicts 24h, 3d, 7d demand, calculates regional shortage score, and ranks smart blood transfers."
)
def predict_regional_intelligence(request: RegionalIntelligenceRequest):
    try:
        response = RegionalIntelligenceService.analyze_region(request)
        return response
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Regional intelligence analysis failed: {str(exc)}"
        )

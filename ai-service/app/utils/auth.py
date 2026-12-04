import secrets
from fastapi import Header, HTTPException, status
from app.config import AI_SERVICE_SECRET_KEY

def verify_service_token(
    authorization: str = Header(None),
    x_ai_service_key: str = Header(None)
) -> bool:
    """
    Validates service-to-service authentication between Express backend and FastAPI AI service.
    Accepts either:
      - Authorization: Bearer <AI_SERVICE_SECRET_KEY>
      - X-AI-Service-Key: <AI_SERVICE_SECRET_KEY>
    """
    token = None
    if x_ai_service_key:
        token = x_ai_service_key.strip()
    elif authorization:
        parts = authorization.strip().split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            token = parts[1]
        elif len(parts) == 1:
            token = parts[0]

    if not token or not secrets.compare_digest(token, AI_SERVICE_SECRET_KEY):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized: Invalid or missing private service authentication token."
        )
    return True

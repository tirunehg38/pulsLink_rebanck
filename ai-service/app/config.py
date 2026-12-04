import os
from dotenv import load_dotenv

load_dotenv()

AI_SERVICE_PORT = int(os.getenv("AI_SERVICE_PORT", "8000"))
AI_SERVICE_SECRET_KEY = os.getenv("AI_SERVICE_SECRET_KEY", "pulselink-ai-service-secret-key-internal-2025")
AI_SERVICE_ENV = os.getenv("AI_SERVICE_ENV", "development")

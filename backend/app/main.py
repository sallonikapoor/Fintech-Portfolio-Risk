from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import settings
from app.api.llm_routes import router as llm_router
from app.api.portfolio_routes import router as portfolio_router
from app.api.routes import router
from app.api.stress_routes import router as stress_router

app = FastAPI(title="Portfolio Risk Room API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)
app.include_router(portfolio_router)
app.include_router(stress_router)
app.include_router(llm_router)

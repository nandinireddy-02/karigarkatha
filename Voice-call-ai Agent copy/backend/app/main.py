import asyncio
from contextlib import asynccontextmanager
import logging
import os

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import auth, calls, customers, dashboard, karigar_voice, media_ws, ops_agent, otp, security, settings as settings_routes, vault, webhooks
from app.core.config import settings
from app.core.logging import setup_logging
from app.core.rate_limit import rate_limit_middleware
from app.database.session import SessionLocal
from app.integrations.telephony.asterisk_ari_listener import ari_event_manager
from app.integrations.telephony.rtp_bridge import rtp_echo_server
from app.services.ops_agent.autonomous_loop import (
    start_call_completion_watcher,
    stop_call_completion_watcher,
)
from app.services.ops_agent.scheduler import ops_daily_scheduler
from app.services.seed_service import ensure_default_admin_and_agent

setup_logging(debug=settings.DEBUG)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        ensure_default_admin_and_agent(db)
    except Exception:
        logger.exception("Failed during startup initialization")
    finally:
        db.close()

    if not os.getenv("PYTEST_CURRENT_TEST"):
        tts_provider = os.getenv("TTS_PROVIDER", "edge").strip().lower()
        if tts_provider == "kokoro":
            try:
                from app.services.speech.kokoro_tts import kokoro_tts_engine

                await asyncio.to_thread(kokoro_tts_engine.preload)
            except Exception:
                logger.exception("Failed to preload Kokoro-82M TTS engine")
        else:
            try:
                from app.services.speech.lyzr_voice_pipeline import lyzr_voice_pipeline

                await lyzr_voice_pipeline.tts.prewarm_phrase_cache()
            except Exception:
                logger.warning("Edge-TTS phrase pre-warm skipped/failed")
        try:
            rtp_echo_server.listen_host = settings.ASTERISK_RTP_LISTEN_HOST
            rtp_echo_server.listen_port = settings.ASTERISK_RTP_LISTEN_PORT
            await rtp_echo_server.start()
            await ari_event_manager.start()
            await ops_daily_scheduler.start()
            start_call_completion_watcher()
            from app.services.rag.call_memory_rag import call_memory_rag

            rag_stats = call_memory_rag.backfill_from_call_logs()
            logger.info("[CALL_RAG] startup backfill complete | indexed=%s total=%s", rag_stats.get("indexed"), rag_stats.get("total_indexed_calls"))
        except Exception:
            logger.exception("Failed to start local RTP echo server / ARI listener")

    yield

    if not os.getenv("PYTEST_CURRENT_TEST"):
        stop_call_completion_watcher()
        await ops_daily_scheduler.stop()
        await ari_event_manager.stop()
        rtp_echo_server.stop()


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in settings.cors_origins_list if o != "*"] or ["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
app.middleware("http")(rate_limit_middleware)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = []
    for err in exc.errors():
        loc = ".".join(str(part) for part in err.get("loc", []) if part != "body")
        errors.append({"field": loc or "request", "message": err.get("msg", "Invalid value")})
    first_msg = errors[0]["message"] if errors else "Validation error"
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "detail": first_msg,
            "errors": errors,
        },
    )


@app.get("/health", tags=["Health"])
def health_check() -> dict:
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "telephony_provider": settings.TELEPHONY_PROVIDER,
        "allow_live_calls": settings.ALLOW_LIVE_CALLS,
    }


api_prefix = settings.API_PREFIX.rstrip("/")
app.include_router(auth.router, prefix=api_prefix)
app.include_router(customers.router, prefix=api_prefix)
app.include_router(calls.router, prefix=api_prefix)
app.include_router(webhooks.router, prefix=api_prefix)
app.include_router(dashboard.router, prefix=api_prefix)
app.include_router(settings_routes.router, prefix=api_prefix)
app.include_router(karigar_voice.router, prefix=api_prefix)
app.include_router(otp.router, prefix=api_prefix)
app.include_router(ops_agent.router, prefix=api_prefix)
app.include_router(security.router, prefix=api_prefix)
app.include_router(vault.router, prefix=api_prefix)
app.include_router(media_ws.router)

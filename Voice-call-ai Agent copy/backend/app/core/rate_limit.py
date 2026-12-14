from collections import defaultdict, deque
import os
from threading import Lock
import time

from fastapi import Request
from fastapi.responses import JSONResponse


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check_and_consume(self, key: str, max_requests: int, window_seconds: int = 60) -> tuple[bool, int]:
        """
        Returns (allowed, retry_after_seconds).
        """
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


call_rate_limiter = SlidingWindowRateLimiter()
api_rate_limiter = SlidingWindowRateLimiter()


def _rate_rule_for_path(path: str) -> tuple[str, int] | None:
    if path == "/api/otp/send":
        return ("otp_send", 20)
    if path == "/api/karigar-voice/local-call":
        return ("voice_call", 20)
    if path.startswith("/api/ops-agent/"):
        return ("ops_agent", 60)
    return None


async def rate_limit_middleware(request: Request, call_next):
    if os.getenv("PYTEST_CURRENT_TEST") and os.getenv("ENFORCE_RATE_LIMIT_IN_TEST") != "1":
        return await call_next(request)
    rule = _rate_rule_for_path(request.url.path)
    if rule is not None:
        bucket, limit = rule
        client_ip = request.client.host if request.client else "local"
        allowed, retry_after = api_rate_limiter.check_and_consume(f"{client_ip}:{bucket}", limit, 60)
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": f"Rate limit exceeded. Retry after {retry_after}s."},
                headers={"Retry-After": str(retry_after)},
            )
    return await call_next(request)

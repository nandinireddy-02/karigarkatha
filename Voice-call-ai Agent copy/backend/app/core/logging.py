import logging
import re
import sys

_PHONE_RE = re.compile(r"(?:\+?91[\s-]*)?([6-9]\d{5})(\d{4})\b")
_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._-]+", re.IGNORECASE)


class PiiMaskingFilter(logging.Filter):
    """Mask 10-digit phone numbers and Bearer JWTs in application logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            msg = record.getMessage()
            masked = _PHONE_RE.sub(r"***\2", msg)
            masked = _BEARER_RE.sub(r"\1[REDACTED]", masked)
            if masked != msg:
                record.msg = masked
                record.args = ()
        except Exception:
            pass
        return True


def setup_logging(debug: bool = False) -> None:
    level = logging.DEBUG if debug else logging.INFO
    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(PiiMaskingFilter())
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        handlers=[handler],
        force=True,
    )
    # Reduce noisy third-party logs
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)

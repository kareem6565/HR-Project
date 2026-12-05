"""In-memory throttle and temporary lockout for POST /auth/login.

Failures are counted per (email, client IP) pair and per client IP inside a
sliding window. When a limit is reached the caller gets a lockout until the
oldest counted failure leaves the window. State lives in the API process (one
uvicorn process in the shipped compose file) and resets on restart; the audit
log is the durable record.
"""

from __future__ import annotations

import threading
import time
from collections import deque
from collections.abc import Callable


class LoginThrottle:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._lock = threading.Lock()
        self._pair: dict[tuple[str, str], deque[float]] = {}
        self._ip: dict[str, deque[float]] = {}

    @staticmethod
    def _prune(events: deque[float], now: float, window: float) -> None:
        while events and now - events[0] >= window:
            events.popleft()

    def check(
        self,
        email: str,
        ip: str,
        *,
        max_attempts: int,
        ip_max_attempts: int,
        window_seconds: int,
    ) -> tuple[str, int] | None:
        """Return (category, retry_after_seconds) when blocked, else None."""
        now = self._clock()
        with self._lock:
            pair = self._pair.get((email, ip))
            if pair is not None:
                self._prune(pair, now, window_seconds)
                if len(pair) >= max_attempts:
                    return "account_locked", max(1, int(window_seconds - (now - pair[0])))
            ip_events = self._ip.get(ip)
            if ip_events is not None:
                self._prune(ip_events, now, window_seconds)
                if len(ip_events) >= ip_max_attempts:
                    return "rate_limited", max(1, int(window_seconds - (now - ip_events[0])))
        return None

    def record_failure(self, email: str, ip: str) -> None:
        now = self._clock()
        with self._lock:
            self._pair.setdefault((email, ip), deque()).append(now)
            self._ip.setdefault(ip, deque()).append(now)

    def reset_pair(self, email: str, ip: str) -> None:
        with self._lock:
            self._pair.pop((email, ip), None)

    def clear(self) -> None:
        with self._lock:
            self._pair.clear()
            self._ip.clear()


login_throttle = LoginThrottle()

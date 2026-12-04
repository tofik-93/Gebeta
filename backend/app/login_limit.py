"""Slow down password guessing at sign-in.

Failed sign-ins are counted per (address, username) and per address over a sliding window.
Past either limit, that address gets 429 until its oldest failure leaves the window. Locks are
tied to the address, so a stranger guessing at "staff1" cannot lock the real staff member out
from another network.

Counts live in this process's memory: they reset on restart and are not shared between workers
(the app runs as one process; see realtime.py). Behind a proxy, run uvicorn with
--forwarded-allow-ips set to the proxy so the client address comes from X-Forwarded-For.
"""

import math
import time
from collections import deque
from threading import Lock

from . import settings

_failures: dict[tuple[str, str], deque[float]] = {}
_lock = Lock()
_MAX_KEYS = 10_000  # bound memory under a flood of made-up usernames


def _prune(key: tuple[str, str], now: float) -> deque[float]:
    times = _failures.get(key)
    if times is None:
        return deque()
    while times and times[0] <= now - settings.LOGIN_WINDOW_SECONDS:
        times.popleft()
    if not times:
        del _failures[key]
    return times


def _keys(address: str, username: str) -> list[tuple[tuple[str, str], int]]:
    return [((address, username), settings.LOGIN_MAX_PER_USER),
            ((address, ""), settings.LOGIN_MAX_PER_ADDRESS)]


def retry_after(address: str, username: str) -> int:
    """Seconds this address must wait before trying this username again; 0 if it may try now."""
    now = time.monotonic()
    wait = 0.0
    with _lock:
        for key, limit in _keys(address, username):
            times = _prune(key, now)
            if len(times) >= limit:
                wait = max(wait, times[-limit] + settings.LOGIN_WINDOW_SECONDS - now)
    return math.ceil(wait) if wait > 0 else 0


def record_failure(address: str, username: str) -> None:
    now = time.monotonic()
    with _lock:
        if len(_failures) >= _MAX_KEYS:
            for key in list(_failures):
                _prune(key, now)
            if len(_failures) >= _MAX_KEYS:  # still full: drop the oldest-inserted entries
                for key in list(_failures)[: _MAX_KEYS // 10]:
                    del _failures[key]
        for key, _ in _keys(address, username):
            _failures.setdefault(key, deque()).append(now)


def record_success(address: str, username: str) -> None:
    """A correct password clears that username's count from this address (not the address total)."""
    with _lock:
        _failures.pop((address, username), None)


def reset() -> None:
    with _lock:
        _failures.clear()

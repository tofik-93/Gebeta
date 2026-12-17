"""In-process publish/subscribe for WebSocket clients (FR5, FR6).

Channels: "shop:<id>" for staff screens, "order:<public_id>" for a customer's status page.
publish() may be called from any thread (sync endpoints run in a thread pool).

This works for a single backend process. Running several workers would need a shared
broker such as PostgreSQL LISTEN/NOTIFY or Redis behind the same interface.
"""

import asyncio
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect

PING_SECONDS = 25


class Hub:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subs: dict[str, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}

    @contextmanager
    def subscribe(self, channel: str) -> Iterator[asyncio.Queue]:
        entry = (asyncio.get_running_loop(), asyncio.Queue(maxsize=100))
        with self._lock:
            self._subs.setdefault(channel, set()).add(entry)
        try:
            yield entry[1]
        finally:
            with self._lock:
                subs = self._subs.get(channel)
                if subs is not None:
                    subs.discard(entry)
                    if not subs:
                        del self._subs[channel]

    def publish(self, channel: str, message: dict[str, Any]) -> None:
        with self._lock:
            targets = list(self._subs.get(channel, ()))
        for loop, queue in targets:
            loop.call_soon_threadsafe(_offer, queue, message)


def _offer(queue: asyncio.Queue, message: dict[str, Any]) -> None:
    try:
        queue.put_nowait(message)
    except asyncio.QueueFull:
        pass  # a stuck client; it reloads the full list when it reconnects


hub = Hub()


async def pump(websocket: WebSocket, queue: asyncio.Queue) -> None:
    """Forward queued messages to the client until it disconnects; ping to keep proxies open."""

    async def wait_for_close() -> None:
        try:
            while (await websocket.receive())["type"] != "websocket.disconnect":
                pass
        except (WebSocketDisconnect, RuntimeError):
            pass

    closed = asyncio.create_task(wait_for_close())
    try:
        while True:
            get = asyncio.create_task(queue.get())
            done, _ = await asyncio.wait({get, closed}, timeout=PING_SECONDS,
                                         return_when=asyncio.FIRST_COMPLETED)
            if closed in done:
                get.cancel()
                return
            if get in done:
                await websocket.send_json(get.result())
            else:
                get.cancel()
                await websocket.send_json({"type": "ping"})
    except (WebSocketDisconnect, RuntimeError):
        return
    finally:
        closed.cancel()

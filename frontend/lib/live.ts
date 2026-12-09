"use client";

import { useEffect, useRef, useState } from "react";
import type { Order, TableCall } from "./api";

export type LiveMessage =
  | { type: "ready" }
  | { type: "ping" }
  | { type: "order"; order: Order }
  | { type: "call"; call: TableCall };
export type LiveState = "connecting" | "live" | "offline";

/**
 * WebSocket address. Next.js rewrites do not carry WebSockets, so the browser connects
 * to the API directly: NEXT_PUBLIC_WS_URL in production (e.g. wss://menu.example.com/api),
 * otherwise the same host on port 8000 for development.
 */
function wsBase(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL;
  if (configured) return configured.replace(/\/$/, "");
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.hostname}:8000`;
}

/**
 * Subscribe to a feed and reconnect with backoff when the connection drops.
 * onConnect runs on every (re)connection so the caller can reload anything missed while offline.
 */
export function useLiveFeed(
  path: string | null,
  onMessage: (msg: LiveMessage) => void,
  onConnect?: () => void,
): LiveState {
  const [state, setState] = useState<LiveState>("connecting");
  const handlers = useRef({ onMessage, onConnect });
  handlers.current = { onMessage, onConnect };

  useEffect(() => {
    if (!path) return;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false;

    const connect = () => {
      setState("connecting");
      socket = new WebSocket(wsBase() + path);
      socket.onopen = () => {
        attempts = 0;
        setState("live");
        handlers.current.onConnect?.();
      };
      socket.onmessage = (event) => {
        try {
          handlers.current.onMessage(JSON.parse(event.data));
        } catch {}
      };
      socket.onclose = () => {
        if (stopped) return;
        setState("offline");
        attempts += 1;
        retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(attempts, 5)));
      };
    };
    // Come back straight away when the phone or tablet wakes up.
    const onVisible = () => {
      if (document.visibilityState === "visible" && socket?.readyState === WebSocket.CLOSED) {
        clearTimeout(retry);
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", onVisible);
      socket?.close();
    };
  }, [path]);

  return state;
}

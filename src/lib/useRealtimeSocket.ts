import { useEffect, useRef, useState, useCallback } from 'react';
import { authFetch, getAuthToken } from './apiClient.ts';

export interface RealtimeMessage {
  event: string;
  payload: Record<string, unknown>;
  actorEmail?: string;
  timestamp: string;
}

export function useRealtimeSocket(enabled: boolean, role: string, onMessage?: (msg: RealtimeMessage) => void) {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<RealtimeMessage | null>(null);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  useEffect(() => {
    if (!enabled) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closed = false;

    const connect = () => {
      try {
        const token = getAuthToken();
        if (!token || closed) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/ws`);

        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: 'auth', token, role }));
        };

        ws.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(String(ev.data)) as RealtimeMessage;
            if (parsed.event === 'ws:connected') {
              setConnected(true);
            }
            setLastEvent(parsed);
            onMessageRef.current?.(parsed);
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          setConnected(false);
          if (!closed) {
            reconnectTimer = window.setTimeout(() => connect(), 3000);
          }
        };
      } catch {
        setConnected(false);
      }
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [enabled, role]);

  const broadcast = useCallback(async (event: string, payload: Record<string, unknown>) => {
    try {
      await authFetch('/api/events/broadcast', {
        method: 'POST',
        body: JSON.stringify({ event, payload }),
      });
    } catch {
      // Non-blocking broadcast
    }
  }, []);

  return { connected, lastEvent, broadcast };
}

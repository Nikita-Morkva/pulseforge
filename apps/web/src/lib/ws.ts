import type { WsServerEvent } from '@/types/api';

const WS_BASE = (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.replace(/\/$/, '') || '';

export type WsStatus = 'connecting' | 'live' | 'reconnecting' | 'disconnected';

interface WsClientOptions {
  dashboardId: string;
  onEvent: (event: WsServerEvent) => void;
  onStatusChange: (status: WsStatus) => void;
}

export class LiveDashboardSocket {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private attempts = 0;
  private closedManually = false;
  private readonly options: WsClientOptions;

  constructor(options: WsClientOptions) {
    this.options = options;
  }

  public connect(): void {
    this.closedManually = false;
    this.clearTimers();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const base = WS_BASE || `${protocol}//${window.location.host}`;
    const url = `${base}/ws/live/${this.options.dashboardId}`;

    this.options.onStatusChange(this.attempts > 0 ? 'reconnecting' : 'connecting');

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.attempts = 0;
        this.options.onStatusChange('live');
        this.startHeartbeat();
      };

      socket.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data) as WsServerEvent;
          this.options.onEvent(parsed);
        } catch {
          // ignore malformed frames
        }
      };

      socket.onerror = () => {
        socket.close();
      };

      socket.onclose = () => {
        this.clearHeartbeat();
        if (!this.closedManually) {
          this.scheduleReconnect();
        } else {
          this.options.onStatusChange('disconnected');
        }
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  public sendZThreshold(zThreshold: number): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          action: 'set_z_threshold',
          z_threshold: zThreshold,
        }),
      );
    }
  }

  public disconnect(): void {
    this.closedManually = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.options.onStatusChange('disconnected');
  }

  private startHeartbeat(): void {
    this.clearHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ action: 'ping' }));
      }
    }, 30000);
  }

  private scheduleReconnect(): void {
    this.attempts += 1;
    this.options.onStatusChange('reconnecting');
    const delayMs = Math.min(1000 * Math.pow(2, this.attempts - 1), 10000);
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.closedManually) {
        this.connect();
      }
    }, delayMs);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}

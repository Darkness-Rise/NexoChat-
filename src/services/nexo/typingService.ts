import mqtt, { type MqttClient } from 'mqtt';

const TYPING_WS_URL =
  import.meta.env.VITE_TYPING_WS_URL || 'wss://broker.hivemq.com:8884/mqtt';
const TYPING_PREFIX =
  import.meta.env.VITE_TYPING_PREFIX || 'nexochat-6b231741';

export interface TypingPayload {
  userId: string;
  username: string;
  isTyping: boolean;
  ts: number;
}

let client: MqttClient | null = null;
const clientSubscribers = new Map<string, Set<(payload: TypingPayload) => void>>();

function getClient(): MqttClient | null {
  if (client) return client;
  if (typeof window === 'undefined') return null;

  try {
    client = mqtt.connect(TYPING_WS_URL, {
      clean: true,
      connectTimeout: 5000,
      reconnectPeriod: 3000,
      protocolId: 'MQTT',
      protocolVersion: 4,
    });

    client.on('connect', () => {
      if (client) {
        for (const topic of clientSubscribers.keys()) {
          client.subscribe(topic, { qos: 0 }, () => {});
        }
      }
    });

    client.on('message', (topic, payloadBuffer) => {
      const subs = clientSubscribers.get(topic);
      if (!subs || subs.size === 0) return;

      try {
        const text = payloadBuffer.toString('utf8');
        const data = JSON.parse(text) as TypingPayload;
        if (!data || typeof data.userId !== 'string' || typeof data.ts !== 'number') {
          return;
        }

        if (Date.now() - data.ts > 5000) return;

        for (const cb of subs) {
          try {
            cb(data);
          } catch {
            // Ignore callback error
          }
        }
      } catch {
        // Ignore parse error
      }
    });

    client.on('error', () => {
      // Best-effort suppress
    });
  } catch {
    client = null;
  }

  return client;
}

function getTopic(scope: 'dm' | 'channel', targetId: string): string {
  const cleanTarget = targetId.trim().replace(/[/+#]/g, '_');
  return `${TYPING_PREFIX}/typing/${scope}/${cleanTarget}`;
}

export function subscribeTyping(
  scope: 'dm' | 'channel',
  targetId: string,
  onUpdate: (payload: TypingPayload) => void
): () => void {
  if (!targetId) return () => {};
  const topic = getTopic(scope, targetId);

  if (!clientSubscribers.has(topic)) {
    clientSubscribers.set(topic, new Set());
  }
  clientSubscribers.get(topic)?.add(onUpdate);

  const activeClient = getClient();
  if (activeClient && activeClient.connected) {
    try {
      activeClient.subscribe(topic, { qos: 0 }, () => {});
    } catch {
      // Ignore
    }
  }

  return () => {
    const subs = clientSubscribers.get(topic);
    if (subs) {
      subs.delete(onUpdate);
      if (subs.size === 0) {
        clientSubscribers.delete(topic);
        if (client && client.connected) {
          try {
            client.unsubscribe(topic, () => {});
          } catch {
            // Ignore
          }
        }
      }
    }
  };
}

export function sendTyping(
  scope: 'dm' | 'channel',
  targetId: string,
  userId: string,
  username: string,
  isTyping: boolean
): void {
  if (!targetId || !userId) return;
  const activeClient = getClient();
  if (!activeClient || !activeClient.connected) return;

  const topic = getTopic(scope, targetId);
  const payload: TypingPayload = {
    userId,
    username: username || 'usuario',
    isTyping,
    ts: Date.now(),
  };

  try {
    activeClient.publish(topic, JSON.stringify(payload), { qos: 0, retain: false }, () => {});
  } catch {
    // Best-effort silent fail
  }
}

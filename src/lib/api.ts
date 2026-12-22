const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function buildApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  let res: Response;
  try {
    res = await fetch(buildApiUrl(path), {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new Error(
      'Unable to reach the server. The backend service may be offline, suspended, or waking up — please try again shortly.'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const data = await res.json().catch(() => ({}));
      if (data?.error) message = data.error;
    }
    throw new Error(message);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export async function fetchAuthenticatedBlobUrl(path: string): Promise<string> {
  const headers = new Headers();
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  const res = await fetch(buildApiUrl(path), { headers, credentials: 'include' });
  if (!res.ok) {
    throw new Error(`Failed to fetch image (${res.status})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export const MAX_UPLOAD_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

export async function compressImageFileToDataUrl(file: File, maxDimension = 640): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Only JPG, PNG, and WebP images are supported.');
  }
  if (file.size > MAX_UPLOAD_PHOTO_BYTES) {
    throw new Error('Selected photo exceeds the 5 MB maximum file size.');
  }

  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image file.'));
      el.src = imageUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.82;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 480_000 && quality > 0.45) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

let sseCapableValue: boolean | null = null;
let sseCapableCheckedAt = 0;

async function isSseSupported(): Promise<boolean> {
  const now = Date.now();
  if (sseCapableValue === true && now - sseCapableCheckedAt < 120_000) {
    return true;
  }
  if (sseCapableValue === false && now - sseCapableCheckedAt < 8_000) {
    return false;
  }
  sseCapableCheckedAt = now;
  try {
    const res = await fetch(buildApiUrl('/api/health'), { credentials: 'include' });
    if (!res.ok) {
      sseCapableValue = false;
      return false;
    }
    const data = (await res.json().catch(() => null)) as { sse?: boolean } | null;
    sseCapableValue = Boolean(data?.sse);
    return sseCapableValue;
  } catch {
    sseCapableValue = false;
    return false;
  }
}

export function subscribeSse(
  path: string,
  onEvent: (payload: { topic: string; timestamp?: number }) => void
): () => void {
  let closed = false;
  let controller: AbortController | null = null;
  let retryTimer: number | null = null;

  const connect = async () => {
    if (closed) return;
    const supported = await isSseSupported();
    if (!supported || closed) return;

    controller = new AbortController();
    const headers = new Headers();
    headers.set('Accept', 'text/event-stream');
    if (inMemoryAuthToken) {
      headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
    }

    try {
      const res = await fetch(buildApiUrl(path), {
        headers,
        credentials: 'include',
        signal: controller.signal,
      });
      if (res.status === 404 || res.status === 401 || res.status === 403) {
        closed = true;
        return;
      }
      if (!res.ok || !res.body) {
        throw new Error(`SSE HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const chunk of parts) {
          for (const line of chunk.split('\n')) {
            if (line.startsWith('data:')) {
              const raw = line.slice(5).trim();
              if (!raw) continue;
              try {
                const parsed = JSON.parse(raw) as { topic: string; timestamp?: number };
                onEvent(parsed);
              } catch {
                // Ignore malformed keepalive frames
              }
            }
          }
        }
      }
    } catch {
      // Reconnect on network blip unless closed
    }

    if (!closed) {
      retryTimer = window.setTimeout(connect, 5000);
    }
  };

  void connect();

  return () => {
    closed = true;
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    controller?.abort();
  };
}


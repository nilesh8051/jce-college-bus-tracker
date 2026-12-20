export type AnalyticsAppId = 'student' | 'driver' | 'admin';

// Unified zero-cost Umami Cloud website ID (same dashboard already used on PWA)
export const UMAMI_CONFIG = {
  endpoint: 'https://cloud.umami.is/api/send',
  websiteId: '2acdfe33-08f4-457b-9ae2-9bbba2f98a4d',
} as const;

type Ga4EventHandler = (
  eventName: string,
  params: Record<string, string | number | boolean>
) => void | Promise<void>;

let ga4Handler: Ga4EventHandler | null = null;

export function registerGa4EventHandler(handler: Ga4EventHandler | null): void {
  ga4Handler = handler;
}

const BLOCKED_PII_KEYS = new Set([
  'email',
  'password',
  'token',
  'idtoken',
  'refreshtoken',
  'phone',
  'mobile',
  'usn',
  'uid',
  'latitude',
  'longitude',
  'lat',
  'lng',
  'coords',
  'photo',
  'photourl',
  'name',
]);

/**
 * Strips any PII, credentials, tokens, or raw GPS coordinates before sending
 * product analytics events to Umami.
 */
export function sanitizeAnalyticsData(
  appId: AnalyticsAppId,
  data?: Record<string, string | number | boolean | null | undefined>
): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = { app: appId };
  if (!data) return clean;

  Object.entries(data).forEach(([key, val]) => {
    const lower = key.toLowerCase();
    if (BLOCKED_PII_KEYS.has(lower)) return;
    if (
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean'
    ) {
      clean[key] = typeof val === 'string' ? val.slice(0, 80) : val;
    }
  });
  return clean;
}

export async function trackAppEvent(
  appId: AnalyticsAppId,
  eventName: string,
  screenPath: string,
  data?: Record<string, string | number | boolean | null | undefined>
): Promise<boolean> {
  const cleanEvent = String(eventName || 'event')
    .trim()
    .slice(0, 50);
  const safePath = screenPath.startsWith('/') ? screenPath : `/${screenPath}`;
  const cleanData = sanitizeAnalyticsData(appId, data);

  if (ga4Handler) {
    Promise.resolve(ga4Handler(cleanEvent, { ...cleanData, screen_path: safePath })).catch(() => {});
  }

  if (typeof fetch !== 'function') return false;

  try {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), 3500)
      : null;

    try {
      const res = await fetch(UMAMI_CONFIG.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          type: 'event',
          payload: {
            website: UMAMI_CONFIG.websiteId,
            hostname: `${appId}.jce-bustracker.app`,
            language: 'en-IN',
            screen: '390x844',
            title: `JCE ${appId.toUpperCase()}`,
            url: `/${appId}${safePath}`,
            name: cleanEvent,
            data: cleanData,
          },
        }),
        signal: controller?.signal,
      });
      return res.ok;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

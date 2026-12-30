const { onValueCreated } = require('firebase-functions/v2/database');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');

initializeApp();

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';

/**
 * Dispatches high-priority push notifications to all registered Fleet Admin
 * devices whenever a driver records a rush-driving alert—even when the
 * Admin app is completely closed or swiped away.
 *
 * Deployment note: Firebase Cloud Functions v2 outbound requests require the
 * Firebase Blaze (pay-as-you-go) plan; within free monthly invocation quotas
 * small fleets typically stay within free limits, while Spark-only users can
 * continue relying on the zero-cost in-app RTDB listener.
 */
exports.dispatchRushDrivingPushToAdmins = onValueCreated(
  {
    ref: '/alerts/rushDriving/{alertId}',
    region: 'asia-southeast1',
  },
  async (event) => {
    const alertVal = event.data.val();
    if (!alertVal || typeof alertVal !== 'object') return null;

    const busLabel = String(alertVal.busId || 'BUS').replace(/_/g, ' ');
    const speed = Number(alertVal.speedKmh || 0);
    const limit = Number(alertVal.limitKmh || 60);
    const driverName = String(alertVal.driverName || 'Driver');

    const db = getDatabase();
    const tokensSnap = await db.ref('/adminTokens').get();
    if (!tokensSnap.exists()) return null;

    const messages = [];
    const tokenPaths = [];
    const tokensByAdmin = tokensSnap.val() || {};

    for (const [uid, devices] of Object.entries(tokensByAdmin)) {
      if (!devices || typeof devices !== 'object') continue;
      for (const [deviceId, entry] of Object.entries(devices)) {
        const token = entry && typeof entry.token === 'string' ? entry.token.trim() : '';
        if (!token || (!token.startsWith('ExponentPushToken[') && !token.startsWith('ExpoPushToken['))) {
          continue;
        }
        messages.push({
          to: token,
          title: 'Rush Driving Alert',
          body: `${busLabel} • ${speed} km/h (Limit ${limit} km/h) • ${driverName}`,
          sound: 'default',
          priority: 'high',
          channelId: 'rush-driving-alerts',
          data: {
            type: 'rush_driving',
            alertId: event.params.alertId,
            busId: alertVal.busId || '',
            speedKmh: speed,
            limitKmh: limit,
          },
        });
        tokenPaths.push({ path: `/adminTokens/${uid}/${deviceId}` });
      }
    }

    if (messages.length === 0) return null;

    const res = await fetch(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });

    if (!res.ok) {
      throw new Error(`Expo push API returned HTTP ${res.status}`);
    }

    const result = await res.json().catch(() => ({}));
    const tickets = Array.isArray(result.data) ? result.data : [];
    const staleDeletes = {};
    tickets.forEach((ticket, idx) => {
      if (
        ticket &&
        ticket.status === 'error' &&
        ticket.details &&
        ticket.details.error === 'DeviceNotRegistered' &&
        tokenPaths[idx]
      ) {
        staleDeletes[tokenPaths[idx].path] = null;
      }
    });

    if (Object.keys(staleDeletes).length > 0) {
      await db.ref().update(staleDeletes);
    }

    return null;
  }
);

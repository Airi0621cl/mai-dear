const SW_VERSION = "maidear-v4";

const DB_NAME = "maidear-push";
const DB_VERSION = 1;
const STORE_NAME = "device";
const ACTIVE_REGISTRATION_KEY = "active-registration";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function getActivePushRegistration() {
  return new Promise((resolve) => {
    const request = indexedDB.open(
      DB_NAME,
      DB_VERSION
    );

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);

    request.onsuccess = () => {
      const db = request.result;

      try {
        let result = null;

        const transaction = db.transaction(
          STORE_NAME,
          "readonly"
        );

        const readRequest = transaction
          .objectStore(STORE_NAME)
          .get(ACTIVE_REGISTRATION_KEY);

        readRequest.onsuccess = () => {
          result = readRequest.result ?? null;
        };

        transaction.oncomplete = () => {
          db.close();
          resolve(result);
        };

        transaction.onabort = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    };
  });
}

function isUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function isValidRegistration(value) {
  return (
    value &&
    isUuid(value.userId) &&
    isUuid(value.subscriptionId) &&
    typeof value.registrationVersion === "string" &&
    /^[1-9][0-9]*$/.test(
      value.registrationVersion
    )
  );
}

function matchesRegistration(payload, active) {
  return (
    isValidRegistration(payload) &&
    isValidRegistration(active) &&
    payload.userId === active.userId &&
    payload.subscriptionId === active.subscriptionId &&
    payload.registrationVersion ===
      active.registrationVersion
  );
}

function getNotificationBody(eventType) {
  switch (eventType) {
    case "letter_published":
    case "user_reply":
    case "admin_reply":
      return "郵便車がお届けしました。🚐";

    case "letter_resolved":
      return "お手紙がアルバムにしまわれました。";

    default:
      return null;
  }
}

function getNotificationPath(payload) {
  if (!isUuid(payload.letterId)) {
    return null;
  }

  switch (payload.eventType) {
    case "letter_published":
    case "user_reply":
    case "letter_resolved":
      return `/admin/letters/${payload.letterId}`;

    case "admin_reply":
      return `/mypage/letters/${payload.letterId}`;

    default:
      return null;
  }
}

// Shared with the foreground badge updater (STEP 7-5).
const BADGE_LOCK = "maidear-push-operation";
const BADGE_STATE_KEY = "badge-snapshot";
let badgeQueue = Promise.resolve();

function badgeState(value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onerror = () => reject(new Error("BADGE_DB_OPEN"));
    request.onblocked = () => reject(new Error("BADGE_DB_BLOCKED"));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction(STORE_NAME, value === undefined ? "readonly" : "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const operation = value === undefined
          ? store.get(BADGE_STATE_KEY)
          : store.put(value, BADGE_STATE_KEY);
        tx.oncomplete = () => { db.close(); resolve(operation.result); };
        tx.onabort = () => { db.close(); reject(new Error("BADGE_DB_ABORT")); };
      } catch (error) { db.close(); reject(error); }
    };
  });
}

async function applyPushBadge(payload) {
  const count = payload.unreadLetterCount;
  const at = payload.badgeSnapshotAt;
  if (!Number.isSafeInteger(count) || count < 0 ||
      !Number.isSafeInteger(at) || at <= 0) return;
  if (typeof self.navigator.setAppBadge !== "function" ||
      typeof self.navigator.clearAppBadge !== "function") return;

  async function update() {
    const active = await getActivePushRegistration();
    if (!matchesRegistration(payload, active)) return;
    const previous = await badgeState();
    if (matchesRegistration(payload, previous) &&
        previous.badgeSnapshotAt >= at) return;
    if (!matchesRegistration(payload, await getActivePushRegistration())) return;
    if (count === 0) await self.navigator.clearAppBadge();
    else await self.navigator.setAppBadge(count);
    const latest = await getActivePushRegistration();
    if (!matchesRegistration(payload, latest)) {
      // Do not erase a new account's badge.
      if (!latest) await self.navigator.clearAppBadge();
      return;
    }
    await badgeState({
      userId: payload.userId,
      subscriptionId: payload.subscriptionId,
      registrationVersion: payload.registrationVersion,
      badgeSnapshotAt: at,
    });
  }

  try {
    if (self.navigator.locks?.request) {
      await self.navigator.locks.request(BADGE_LOCK, update);
    } else {
      const task = badgeQueue.then(update);
      badgeQueue = task.catch(() => {});
      await task;
    }
  } catch {
    // Badge failures must not prevent notification delivery.
  }
}

async function handlePush(event) {
  let payload;

  try {
    payload = event.data?.json();
  } catch {
    return;
  }

  if (!payload || typeof payload !== "object") {
    return;
  }

  const body = getNotificationBody(
    payload.eventType
  );

  const path = getNotificationPath(payload);

  if (!body || !path) {
    return;
  }

  const active =
    await getActivePushRegistration();

  if (!matchesRegistration(payload, active)) {
    return;
  }

  await self.registration.showNotification(
    "maidear",
    {
      body,
      icon: "/icons/icon-192.png",
      tag: `maidear-${payload.letterId}`,
      data: {
        userId: payload.userId,
        subscriptionId: payload.subscriptionId,
        registrationVersion:
          payload.registrationVersion,
        eventType: payload.eventType,
        letterId: payload.letterId,
      },
    }
  );

  await applyPushBadge(payload);

  // 表示処理中にログアウトなどが発生して
  // いないか、もう一度確認する
  const latest =
    await getActivePushRegistration();

  if (!matchesRegistration(payload, latest)) {
    const notifications =
      await self.registration.getNotifications({
        tag: `maidear-${payload.letterId}`,
      });

    for (const notification of notifications) {
      if (
        matchesRegistration(
          notification.data,
          payload
        )
      ) {
        notification.close();
      }
    }
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil(handlePush(event));
});

async function handleNotificationClick(event) {
  const payload = event.notification.data;

  event.notification.close();

  if (!payload) {
    return;
  }

  const active =
    await getActivePushRegistration();

  if (!matchesRegistration(payload, active)) {
    return;
  }

  const path = getNotificationPath(payload);

  if (!path) {
    return;
  }

  const url = new URL(
    path,
    self.location.origin
  ).href;

  const windows = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });

  for (const client of windows) {
    if (client.url === url) {
      await client.focus();
      return;
    }
  }

  await self.clients.openWindow(url);
}

self.addEventListener(
  "notificationclick",
  (event) => {
    event.waitUntil(
      handleNotificationClick(event)
    );
  }
);

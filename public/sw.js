const SW_VERSION = "maidear-v2";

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
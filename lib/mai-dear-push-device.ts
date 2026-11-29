const DB_NAME = "maidear-push";
const DB_VERSION = 1;
const STORE_NAME = "device";

const TOKEN_KEY = "device-token";
const PREFERENCE_KEY_PREFIX = "push-preference:";
const ACTIVE_REGISTRATION_KEY = "active-registration";

export type ActivePushRegistration = {
  userId: string;
  subscriptionId: string;
  registrationVersion: string;
};

function openDeviceDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    let settled = false;

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => {
      const db = request.result;

      if (settled) {
        db.close();
        return;
      }

      settled = true;

      db.onversionchange = () => {
        db.close();
      };

      resolve(db);
    };

    request.onerror = () => {
      settled = true;

      reject(
        request.error ??
          new Error("端末情報を開けませんでした。")
      );
    };

    request.onblocked = () => {
      settled = true;

      reject(
        new Error(
          "端末情報を開けませんでした。他の画面を閉じて再度お試しください。"
        )
      );
    };
  });
}

async function readDeviceValue(
  key: string
): Promise<unknown> {
  const db = await openDeviceDatabase();

  return new Promise((resolve, reject) => {
    let result: unknown;

    try {
      const transaction = db.transaction(
        STORE_NAME,
        "readonly"
      );

      const request = transaction
        .objectStore(STORE_NAME)
        .get(key);

      request.onsuccess = () => {
        result = request.result;
      };

      transaction.oncomplete = () => {
        db.close();
        resolve(result);
      };

      transaction.onabort = () => {
        db.close();

        reject(
          transaction.error ??
            new Error("端末情報を読み込めませんでした。")
        );
      };
    } catch (error) {
      db.close();
      reject(error);
    }
  });
}

async function writeDeviceValue(
  key: string,
  value: unknown
): Promise<void> {
  const db = await openDeviceDatabase();

  return new Promise((resolve, reject) => {
    try {
      const transaction = db.transaction(
        STORE_NAME,
        "readwrite"
      );

      const store = transaction.objectStore(STORE_NAME);

      if (value === undefined) {
        store.delete(key);
      } else {
        store.put(value, key);
      }

      transaction.oncomplete = () => {
        db.close();
        resolve();
      };

      transaction.onabort = () => {
        db.close();

        reject(
          transaction.error ??
            new Error("端末情報を保存できませんでした。")
        );
      };
    } catch (error) {
      db.close();
      reject(error);
    }
  });
}

function isDeviceToken(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{64}$/.test(value)
  );
}

function generateDeviceToken(): string {
  const bytes = new Uint8Array(32);

  crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function getOrCreateDeviceToken():
  Promise<string> {
  const db = await openDeviceDatabase();

  return new Promise((resolve, reject) => {
    let token: string | null = null;

    try {
      const transaction = db.transaction(
        STORE_NAME,
        "readwrite"
      );

      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(TOKEN_KEY);

      request.onsuccess = () => {
        const existing = request.result;

        if (isDeviceToken(existing)) {
          token = existing;
          return;
        }

        token = generateDeviceToken();

        store.delete(ACTIVE_REGISTRATION_KEY);
        store.put(token, TOKEN_KEY);
      };

      transaction.oncomplete = () => {
        db.close();

        if (!token) {
          reject(
            new Error("端末情報を取得できませんでした。")
          );
          return;
        }

        resolve(token);
      };

      transaction.onabort = () => {
        db.close();

        reject(
          transaction.error ??
            new Error("端末情報を保存できませんでした。")
        );
      };
    } catch (error) {
      db.close();
      reject(error);
    }
  });
}

export async function getExistingDeviceToken():
  Promise<string | null> {
  const value = await readDeviceValue(TOKEN_KEY);

  return isDeviceToken(value) ? value : null;
}

export async function getPushPreference(
  userId: string
): Promise<boolean> {
  const value = await readDeviceValue(
    PREFERENCE_KEY_PREFIX + userId
  );

  return value === true;
}

export async function savePushPreference(
  userId: string,
  enabled: boolean
): Promise<void> {
  await writeDeviceValue(
    PREFERENCE_KEY_PREFIX + userId,
    enabled
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

function isActivePushRegistration(
  value: unknown
): value is ActivePushRegistration {
  if (!value || typeof value !== "object") {
    return false;
  }

  const registration =
    value as Partial<ActivePushRegistration>;

  return (
    isUuid(registration.userId) &&
    isUuid(registration.subscriptionId) &&
    typeof registration.registrationVersion === "string" &&
    /^[1-9][0-9]*$/.test(
      registration.registrationVersion
    )
  );
}

export async function getActivePushRegistration():
  Promise<ActivePushRegistration | null> {
  const value = await readDeviceValue(
    ACTIVE_REGISTRATION_KEY
  );

  return isActivePushRegistration(value)
    ? value
    : null;
}

export async function saveActivePushRegistration(
  registration: ActivePushRegistration
): Promise<void> {
  if (!isActivePushRegistration(registration)) {
    throw new Error(
      "通知登録情報が正しくありません。"
    );
  }

  await writeDeviceValue(
    ACTIVE_REGISTRATION_KEY,
    registration
  );
}

export async function clearActivePushRegistration():
  Promise<void> {
  await writeDeviceValue(
    ACTIVE_REGISTRATION_KEY,
    undefined
  );
}

export async function saveBadgeSnapshot(
  registration: ActivePushRegistration,
  badgeSnapshotAt: number
): Promise<void> {
  await writeDeviceValue("badge-snapshot", {
    ...registration,
    badgeSnapshotAt,
  });
}

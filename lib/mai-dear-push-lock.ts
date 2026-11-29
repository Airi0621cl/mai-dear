const LOCK_NAME = "maidear-push-operation";

let operationQueue: Promise<void> =
  Promise.resolve();

export async function withPushLock<T>(
  operation: () => Promise<T>
): Promise<T> {
  if (
    typeof navigator !== "undefined" &&
    navigator.locks &&
    typeof navigator.locks.request === "function"
  ) {
    return navigator.locks.request(
      LOCK_NAME,
      { mode: "exclusive" },
      async () => operation()
    );
  }

  const result = operationQueue.then(
    operation,
    operation
  );

  operationQueue = result.then(
    () => undefined,
    () => undefined
  );

  return result;
}
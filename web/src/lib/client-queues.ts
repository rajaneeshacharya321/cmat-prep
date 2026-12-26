import type { AnswerChange } from "./attempt-run";
import { type KeyStore, readUnsent, writeUnsent } from "./pending-store";

// Each client writes a separate key. Enumeration avoids a shared index whose
// read/modify/write could itself lose a concurrently registered queue.
export type QueueStore = KeyStore & Pick<Storage, "length" | "key">;
export type ClientQueue = { client: string; changes: AnswerChange[] };
export type TabClientIdentity = { clientId: string; release: () => void };
type ClaimChannel = {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage: (message: unknown) => void;
  close: () => void;
};
type ClaimOptions = {
  session?: Pick<Storage, "getItem" | "setItem"> | null;
  channelFactory?: ((name: string) => ClaimChannel) | null;
  randomId?: () => string;
  wait?: (ms: number) => Promise<void>;
};
const prefix = (attempt: string) =>
  `cmat-queue:${encodeURIComponent(attempt)}:`;
const validId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const key = (attempt: string, client: string) => `${prefix(attempt)}${client}`;
const validChange = (change: AnswerChange) =>
  (change.baseRevision === undefined ||
    (Number.isSafeInteger(change.baseRevision) && change.baseRevision >= 0)) &&
  (change.clientId === undefined || validId(change.clientId)) &&
  (change.operationId === undefined || validId(change.operationId)) &&
  (change.inFlight === undefined || typeof change.inFlight === "boolean");
const randomId = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`.replace(/[xy]/g, (c) => {
        const r = Math.floor(Math.random() * 16);
        return (c === "x" ? r : (r & 3) | 8).toString(16);
      });
const browserSession = (): Pick<Storage, "getItem" | "setItem"> | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};
const browserChannel = (name: string): ClaimChannel | null => {
  try {
    return typeof BroadcastChannel === "undefined"
      ? null
      : (new BroadcastChannel(name) as unknown as ClaimChannel);
  } catch {
    return null;
  }
};

export function browserQueueStore(): QueueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// sessionStorage keeps identity stable across reloads. A short-lived
// BroadcastChannel handshake detects duplicated tabs that cloned that storage;
// an established tab keeps its ID and the newcomer receives a fresh one.
export async function claimTabClientId(
  attempt: string,
  options: ClaimOptions = {},
): Promise<TabClientIdentity> {
  const session =
    options.session === undefined ? browserSession() : options.session;
  const sessionKey = `cmat-client-id:${encodeURIComponent(attempt)}`;
  const makeId = options.randomId ?? randomId;
  let clientId = "";
  try {
    const existing = session?.getItem(sessionKey);
    clientId = existing && validId(existing) ? existing : makeId();
    if (!existing || !validId(existing)) session?.setItem(sessionKey, clientId);
  } catch {
    clientId = makeId();
  }

  const makeChannel =
    options.channelFactory === undefined
      ? (name: string) => browserChannel(name) ?? undefined
      : (options.channelFactory ?? undefined);
  if (!makeChannel) {
    // Without a cross-tab channel, prefer a fresh identity over a duplicated
    // writer. The previous tab's queue remains discoverable for recovery.
    clientId = makeId();
    try {
      session?.setItem(sessionKey, clientId);
    } catch {
      // Keep the in-memory identity for this page lifetime.
    }
    return { clientId, release: () => undefined };
  }

  const channelName = `cmat-client-claim:${encodeURIComponent(attempt)}`;
  const nonce = makeId();
  let established = false;
  let duplicate = false;
  let channel = makeChannel(channelName);
  if (!channel) return { clientId, release: () => undefined };
  const attach = (
    target: ClaimChannel,
    id: string,
    ownNonce: string,
    establishedRef: { value: boolean },
    duplicateRef: { value: boolean },
  ) => {
    target.onmessage = (event) => {
      const message = event.data as {
        type?: unknown;
        clientId?: unknown;
        nonce?: unknown;
      } | null;
      if (!message || message.clientId !== id || message.nonce === ownNonce)
        return;
      if (message.type === "hello") {
        if (establishedRef.value) {
          target.postMessage({
            type: "occupied",
            clientId: id,
            nonce: ownNonce,
          });
        } else {
          duplicateRef.value = true;
        }
      } else if (message.type === "occupied") {
        duplicateRef.value = true;
      }
    };
  };
  const establishedRef = { value: false };
  const duplicateRef = { value: false };
  attach(channel, clientId, nonce, establishedRef, duplicateRef);
  channel.postMessage({ type: "hello", clientId, nonce });
  await (
    options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  )(80);
  duplicate = duplicateRef.value;
  if (duplicate) {
    channel.close();
    clientId = makeId();
    try {
      session?.setItem(sessionKey, clientId);
    } catch {
      // The new in-memory ID is still unique for this page lifetime.
    }
    const nextNonce = makeId();
    const replacement = makeChannel(channelName);
    if (replacement) {
      channel = replacement;
      established = true;
      attach(
        channel,
        clientId,
        nextNonce,
        { value: established },
        { value: false },
      );
      channel.postMessage({ type: "hello", clientId, nonce: nextNonce });
    } else {
      return { clientId, release: () => undefined };
    }
  } else {
    established = true;
    establishedRef.value = established;
  }
  return { clientId, release: () => channel.close() };
}

// Migrate the pre-client-key queue once. If storage is unavailable, keep the
// legacy data untouched so a later online session can still recover it.
export function migrateLegacyQueue(
  store: QueueStore | null,
  attempt: string,
  client: string,
): AnswerChange[] {
  const current = readClientQueue(store, attempt, client);
  if (current.length || !store) return current;
  const legacy = readUnsent(store, attempt).filter(validChange);
  if (!legacy.length) return [];
  writeClientQueue(store, attempt, client, legacy);
  const migrated = readClientQueue(store, attempt, client);
  if (JSON.stringify(migrated) === JSON.stringify(legacy)) {
    try {
      store.removeItem(`cmat-unsent:${attempt}`);
    } catch {
      // Leave the original copy available if the browser denies deletion.
    }
  }
  return migrated.length ? migrated : legacy;
}

// Reuse the existing answer validator and blocked-storage handling. The
// namespace passed to it is unique to this attempt and client.
export function writeClientQueue(
  store: QueueStore | null,
  attempt: string,
  client: string,
  changes: readonly AnswerChange[],
): void {
  if (!validId(client)) return;
  writeUnsent(store, key(attempt, client), changes.filter(validChange));
}

export function readClientQueue(
  store: QueueStore | null,
  attempt: string,
  client: string,
): AnswerChange[] {
  if (!validId(client)) return [];
  return readUnsent(store, key(attempt, client)).filter(validChange);
}

// A late response must not erase a newer edit made while the request was in
// flight. Only the owning client may acknowledge its own queue.
export function acknowledgeClientQueue(
  store: QueueStore | null,
  attempt: string,
  client: string,
  accepted: readonly {
    position: number;
    seq: number;
    operationId?: string;
  }[],
): void {
  const remaining = readClientQueue(store, attempt, client).filter(
    (change) =>
      !accepted.some((receipt) =>
        receipt.operationId && change.operationId
          ? receipt.operationId === change.operationId
          : receipt.position === change.position && receipt.seq === change.seq,
      ),
  );
  writeClientQueue(store, attempt, client, remaining);
}

// Return all queues separately. Recovery UI must not collapse two clients'
// edits to the same question into a single winner.
export function mergeIndependentQueues(
  own: readonly AnswerChange[],
  others: readonly ClientQueue[],
): {
  changes: AnswerChange[];
  recoveries: ClientQueue[];
  mergedClients: string[];
} {
  const queues = [{ client: "own", changes: [...own] }, ...others];
  const counts = new Map<number, number>();
  for (const queue of queues) {
    for (const change of queue.changes) {
      counts.set(change.position, (counts.get(change.position) ?? 0) + 1);
    }
  }
  const changes = [...own];
  const recoveries: ClientQueue[] = [];
  const mergedClients: string[] = [];
  for (const queue of others) {
    if (queue.changes.every((change) => counts.get(change.position) === 1)) {
      changes.push(...queue.changes);
      mergedClients.push(queue.client);
    } else {
      recoveries.push(queue);
    }
  }
  return { changes, recoveries, mergedClients };
}

export function listClientQueues(
  store: QueueStore | null,
  attempt: string,
): { client: string; changes: AnswerChange[] }[] {
  if (!store) return [];
  try {
    const start = `cmat-unsent:${prefix(attempt)}`;
    const clients: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const name = store.key(i);
      if (name?.startsWith(start)) {
        const client = name.slice(start.length);
        if (validId(client)) clients.push(client);
      }
    }
    return clients.sort().map((client) => ({
      client,
      changes: readClientQueue(store, attempt, client),
    }));
  } catch {
    return [];
  }
}

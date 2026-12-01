import type { OfflineQueuedEvent, RecoveryCase } from "../types";

const CASES_CACHE_KEY = "recoveriq_cached_cases_v1";
const OFFLINE_QUEUE_KEY = "recoveriq_offline_queue_v1";

export function cacheCasesLocally(cases: RecoveryCase[]): void {
  try {
    localStorage.setItem(CASES_CACHE_KEY, JSON.stringify(cases));
  } catch {
    /* ignore storage quota */
  }
}

export function getCachedCases(): RecoveryCase[] {
  try {
    const raw = localStorage.getItem(CASES_CACHE_KEY);
    return raw ? (JSON.parse(raw) as RecoveryCase[]) : [];
  } catch {
    return [];
  }
}

export function getOfflineQueue(): OfflineQueuedEvent[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineQueuedEvent[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineEvent(ev: OfflineQueuedEvent): OfflineQueuedEvent[] {
  const queue = getOfflineQueue();
  queue.push(ev);
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  return queue;
}

export function clearOfflineQueue(): void {
  localStorage.removeItem(OFFLINE_QUEUE_KEY);
}

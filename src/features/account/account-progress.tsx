"use client";

import { useEffect, useSyncExternalStore } from "react";
import { isUuid } from "../daily-challenge/challenge-contracts";
import { localKeys, localObject, readLocal, removeLocal, writeLocal } from "../daily-challenge/local-storage";
import { answerKey, validateSavedAnswer, type SavedAnswer, type StudyAnswer } from "../daily-challenge/student-progress";
import type { AccountAnswer } from "./progress-input";

type Profile = { id: string; email: string; deletionVerified: boolean };
type Snapshot = {
  status: "checking" | "disabled" | "anonymous" | "expired" | "synced" | "pending" | "unavailable";
  profile: Profile | null;
  expiredOwner?: string;
  answers: Map<string, StudyAnswer>;
  solutions: Map<string, SavedAnswer>;
  rejected: boolean;
  generation: number;
};
type Remote = { status: "disabled" | "anonymous" | "unavailable" } | { status: "expired"; owner: string } | {
  status: "unavailable"; profile: Profile;
} | { status: "synced"; profile: Profile; answers: AccountAnswer[]; today: SavedAnswer[]; studyUnavailable: boolean };
type Pending = { answer: SavedAnswer; receipt: string | null };

const accountData = "ensinamath:account-data:";
export const accountStorageKey = (key: string, owner: string | null) => owner ? accountData + owner + ":" + key : key;
const ownerKey = "ensinamath:account-owner";
const signalKey = "ensinamath:account-changed";
const outboxPrefix = (owner: string) => accountStorageKey("pending:", owner);
const queueLock = "ensinamath:account-queue";
const initial: Snapshot = { status: "checking", profile: null, answers: new Map(), solutions: new Map(),
  generation: 0, rejected: false };
let snapshot = initial;
let epoch = 0;
let requests = new AbortController();
let inFlight: Promise<void> | null = null;
let dirty = false;
let channel: BroadcastChannel | null = null;
let markedOwner: string | null = null;
const listeners = new Set<() => void>();
const outbox = new Map<string, Pending>();
const volatile = new Set<string>();
const volatileLocks = new Map<string, () => void>();

function releaseVolatile(owner: string) {
  if ([...volatile].some((key) => key.startsWith(outboxPrefix(owner)))) return;
  volatileLocks.get(owner)?.();
  volatileLocks.delete(owner);
}

function forgetPending(owner: string, key: string) {
  outbox.delete(key);
  volatile.delete(key);
  releaseVolatile(owner);
}

async function withQueueLock<T>(task: () => T | Promise<T>): Promise<T> {
  if (!navigator.locks) return task();
  let started = false;
  try {
    return await navigator.locks.request(queueLock, () => {
      started = true;
      return task();
    });
  } catch (error) {
    if (started) throw error;
    return task();
  }
}

function emit(next: Snapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getAccountProgress() {
  return snapshot;
}

export function useAccountProgress() {
  return useSyncExternalStore(subscribe, getAccountProgress, () => initial);
}

export function accountReady() {
  return snapshot.status !== "checking" &&
    (snapshot.status !== "unavailable" || !isUuid(readLocal(ownerKey)));
}

function clearScope(owner: string, keepPending = false) {
  if (!isUuid(owner)) return;
  const prefix = accountStorageKey("", owner);
  const pending = outboxPrefix(owner);
  for (const key of localKeys(prefix) ?? []) {
    if (!keepPending || !key.startsWith(pending)) removeLocal(key);
  }
  if (!keepPending) {
    for (const key of outbox.keys()) {
      if (key.startsWith(pending)) forgetPending(owner, key);
    }
    if (readLocal(ownerKey) === owner) removeLocal(ownerKey);
  }
}

function invalidate() {
  epoch++;
  requests.abort();
  requests = new AbortController();
  emit({ ...initial, generation: snapshot.generation + 1 });
  void refreshAccountProgress();
}

function accountEvent(event: unknown) {
  if (event === "flush") {
    void refreshAccountProgress();
    return;
  }
  const owner = localObject(event)?.left;
  if (isUuid(owner)) clearScope(owner);
  invalidate();
}

function notifyTabs(event: "flush" | { left?: string }) {
  if (channel) channel.postMessage(event);
  else writeLocal(signalKey, { event, id: crypto.randomUUID() });
}

export function announceAccountChange(owner?: string) {
  const event = { left: owner };
  accountEvent(event);
  notifyTabs(event);
}

export async function accountRequest(path: string, body?: object) {
  const signal = AbortSignal.any([requests.signal, AbortSignal.timeout(15_000)]);
  const request = () => fetch(path, {
    credentials: "same-origin", cache: "no-store", signal,
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  // A single browser session shares refresh cookies across all its tabs.
  if (navigator.locks) {
    let started = false;
    try {
      return await navigator.locks.request("ensinamath:auth-request", { signal }, () => {
        started = true;
        return request();
      });
    } catch (error) {
      if (started || signal.aborted) throw error;
    }
  }
  return request();
}

function applyRemote(remote: Remote, currency: number) {
  if (currency !== epoch) return;
  if (remote.status === "disabled" || remote.status === "anonymous" || remote.status === "expired") {
    const previous = snapshot.profile?.id ?? readLocal(ownerKey);
    const expiredOwner = remote.status === "expired" && isUuid(remote.owner) ? remote.owner : isUuid(previous) ? previous : undefined;
    if (expiredOwner) clearScope(expiredOwner, true);
    emit({ ...initial, status: expiredOwner && remote.status !== "disabled" ? "expired" : remote.status,
      expiredOwner, generation: snapshot.generation + Number(snapshot.profile !== null) });
    return;
  }
  const profile = "profile" in remote ? remote.profile : snapshot.profile;
  const owner = profile?.id;
  const changed = owner !== snapshot.profile?.id;
  if (owner && (readLocal(ownerKey) === owner || writeLocal(ownerKey, owner))) markedOwner = owner;
  const base = changed ? { ...initial, generation: snapshot.generation + 1 } : snapshot;
  const answers = remote.status === "synced" ? new Map(remote.answers.map(({ correct, ...entry }) => [
    answerKey(entry), { ...entry, result: { correct } },
  ])) : new Map(base.answers);
  const solutions = remote.status === "synced" ? new Map(remote.today.map((answer) => [answerKey(answer), answer])) : new Map(base.solutions);
  let count = 0;
  for (const [key, pending] of outbox) {
    if (!owner || !key.startsWith(outboxPrefix(owner))) continue;
    const id = answerKey(pending.answer);
    count++;
    if (!answers.has(id)) answers.set(id, pending.answer);
    if (!solutions.has(id) && answers.get(id)?.alternativeId === pending.answer.alternativeId) solutions.set(id, pending.answer);
  }
  emit({ ...base, profile, answers, solutions, status: remote.status === "synced"
    ? remote.studyUnavailable ? "unavailable" : count ? "pending" : "synced"
    : remote.status });
}

async function fetchRemote() {
  const response = await accountRequest("/api/study-progress");
  return await response.json() as Remote;
}

async function synchronize() {
  const currency = epoch;
  try {
    let remote = await fetchRemote();
    if (currency !== epoch) return;
    const previous = readLocal(ownerKey);
    if ("profile" in remote && isUuid(previous) && previous !== remote.profile.id) {
      if (await hasPending(previous)) {
        // The browser may have cleared its cookies while retaining the previous queue.
        if (currency !== epoch) return;
        applyRemote({ status: "expired", owner: previous }, currency);
        await accountRequest("/api/account", { action: "logout", expected: remote.profile.id, confirmed: true });
        return;
      }
      if (currency !== epoch) return;
      clearScope(previous);
    }
    applyRemote(remote, currency);
    if (remote.status !== "synced") return;
    const owner = remote.profile.id;
    const prefix = outboxPrefix(owner);
    for (const key of localKeys(prefix) ?? []) {
      const pending = localObject(readLocal(key));
      const answer = validateSavedAnswer(key.slice(prefix.length), pending?.answer);
      if (answer && (typeof pending?.receipt === "string" || pending?.receipt === null) && !outbox.has(key)) {
        outbox.set(key, { answer, receipt: pending.receipt });
      }
    }
    const uploaded: string[] = [];
    let rejected = false;
    let failed = false;
    for (const [key, entry] of outbox) {
      if (currency !== epoch || snapshot.profile?.id !== owner) return;
      if (!key.startsWith(prefix)) continue;
      if (!entry.receipt) { rejected = true; continue; }
      const response = await accountRequest("/api/study-progress", { action: "retry", expected: owner, receipt: entry.receipt });
      if (currency !== epoch || snapshot.profile?.id !== owner) return;
      if (response.status === 401) { invalidate(); return; }
      if (response.ok) uploaded.push(key);
      else if (response.status === 400 || response.status === 422) rejected = true;
      else failed = true;
    }
    if (uploaded.length) {
      remote = await fetchRemote();
      if (currency !== epoch) return;
      if (remote.status === "synced" && remote.profile.id === owner) {
        for (const key of uploaded) {
          forgetPending(owner, key);
          removeLocal(key);
        }
      }
    }
    applyRemote(remote, currency);
    if (snapshot.profile?.id === owner && (failed || rejected || snapshot.rejected)) {
      emit({ ...snapshot, ...(failed || rejected ? { status: "unavailable" } : {}), rejected });
    }
  } catch {
    applyRemote({ status: "unavailable" }, currency);
  }
}

export function refreshAccountProgress() {
  dirty = true;
  if (!inFlight) {
    inFlight = (async () => {
      while (dirty) {
        dirty = false;
        await synchronize();
      }
    })().finally(() => { inFlight = null; });
  }
  return inFlight;
}

export function queueAccountAnswer(owner: string, answer: SavedAnswer, receipt: string | null) {
  const generation = snapshot.generation;
  return withQueueLock(() => {
    if (snapshot.profile?.id !== owner || snapshot.generation !== generation ||
      (markedOwner === owner && readLocal(ownerKey) !== owner)) return;
    const id = answerKey(answer);
    const key = outboxPrefix(owner) + id;
    if (snapshot.answers.has(id) || outbox.has(key) || readLocal(key)) return;
    const entry = { answer, receipt };
    outbox.set(key, entry);
    if (!writeLocal(key, entry) &&
      !writeLocal(key, { ...entry, answer: { ...answer, result: { ...answer.result, images: {} } } })) {
      volatile.add(key);
      if (navigator.locks && !volatileLocks.has(owner)) {
        // A sleeping tab can have progress that did not fit in shared storage.
        const lease = Promise.withResolvers<void>();
        volatileLocks.set(owner, lease.resolve);
        void navigator.locks.request(outboxPrefix(owner), { mode: "shared" }, () => lease.promise).catch(() => {});
      }
    }
    emit({ ...snapshot, status: "pending",
      answers: new Map(snapshot.answers).set(id, answer), solutions: new Map(snapshot.solutions).set(id, answer) });
    void refreshAccountProgress();
  });
}

async function hasPending(owner: string) {
  const prefix = outboxPrefix(owner);
  const keys = localKeys(prefix);
  if (!keys || !navigator.locks || keys.length || [...outbox.keys()].some((key) => key.startsWith(prefix))) return true;
  try {
    const locks = await navigator.locks.query();
    return [...(locks.held ?? []), ...(locks.pending ?? [])].some(({ name }) => name === prefix);
  } catch {
    return true;
  }
}

export async function leaveAccount(owner: string, discard: boolean) {
  if (!discard && snapshot.profile?.id === owner) {
    notifyTabs("flush");
    const deadline = AbortSignal.timeout(8_000);
    await Promise.race([refreshAccountProgress(), new Promise<void>((done) => {
      deadline.addEventListener("abort", () => done(), { once: true });
    })]);
  }
  return withQueueLock(async () => {
    if (snapshot.profile?.id !== owner && snapshot.expiredOwner !== owner) return "session";
    if (!discard && await hasPending(owner)) return "pending";
    const response = await accountRequest("/api/account", { action: "logout", expected: owner, confirmed: discard });
    const { status } = await response.json();
    if (status === "signed_out") announceAccountChange(owner);
    return status as string;
  });
}

export function AccountSync() {
  useEffect(() => {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(signalKey);
      channel.onmessage = (event) => accountEvent(event.data);
    }
    const refresh = () => {
      if (document.visibilityState === "visible" && snapshot.status !== "disabled") void refreshAccountProgress();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === signalKey) accountEvent(localObject(readLocal(signalKey))?.event);
      else if (event.key === null) invalidate();
      else if (event.key?.startsWith(accountData)) {
        const owner = snapshot.profile?.id ?? snapshot.expiredOwner;
        if (!event.newValue && owner && event.key.startsWith(outboxPrefix(owner)) && !volatile.has(event.key)) {
          forgetPending(owner, event.key);
        } else if (event.newValue && owner && event.key.startsWith(outboxPrefix(owner))) {
          refresh();
        }
      }
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) invalidate(); };
    const timer = window.setInterval(() => {
      if (snapshot.profile || snapshot.status === "unavailable") refresh();
    }, 30_000);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", refresh);
    refresh();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", refresh);
      channel?.close();
      channel = null;
    };
  }, []);
  return null;
}

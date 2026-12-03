"use client";

import { useSyncExternalStore } from "react";
import { accountReady, useAccountProgress } from "@/features/account/account-progress";
import { localKeys, readLocal } from "../local-storage";
import { answerKey, answerPrefix, persistAnswer, validateSavedAnswer, type SavedAnswer } from "../student-progress";

const initial = { answers: new Map<string, SavedAnswer>(), ready: false, writeFailed: false };
let snapshot = initial;
let officialDate: string | undefined;
const listeners = new Set<() => void>();
const unpersisted = new Map<string, SavedAnswer>();

function publish(answers: Map<string, SavedAnswer>) {
  snapshot = { answers, ready: true, writeFailed: unpersisted.size > 0 };
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === null) {
    refresh();
  } else if (event.key.startsWith(answerPrefix)) {
    const answers = new Map(snapshot.answers);
    const saved = validateSavedAnswer(event.key, readLocal(event.key));
    if (saved) {
      unpersisted.delete(event.key);
      answers.set(event.key, saved);
    } else if (!unpersisted.has(event.key)) {
      answers.delete(event.key);
    }
    publish(answers);
  }
}

function refresh() {
  const keys = localKeys(answerPrefix);
  if (!keys) {
    publish(snapshot.answers);
    return;
  }
  const answers = new Map(unpersisted);
  for (const key of keys) {
    const answer = validateSavedAnswer(key, readLocal(key));
    if (answer) {
      unpersisted.delete(key);
      answers.set(key, answer);
    }
  }
  publish(answers);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("storage", onStorage);
    refresh();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

export function useAnonymousProgress() {
  return useSyncExternalStore(subscribe, () => snapshot, () => initial);
}

export function observeOfficialStudyDate(date: string) {
  if (date === officialDate) return;
  officialDate = date;
  for (const listener of listeners) listener();
}

export function useOfficialStudyDate() {
  return useSyncExternalStore(subscribe, () => officialDate, () => undefined);
}

export function useStudentProgress() {
  const anonymous = useAnonymousProgress();
  const account = useAccountProgress();
  return account.profile
    ? { ready: true, answers: account.answers, solutions: account.solutions, writeFailed: false, account }
    : { ...anonymous, ready: anonymous.ready && accountReady(), solutions: anonymous.answers, account };
}

export function getAnonymousProgress() {
  return snapshot;
}

export async function saveAnswer(answer: SavedAnswer, alternativeIds: readonly string[], active: () => boolean) {
  const key = answerKey(answer);
  const save = () => {
    if (!active()) return;
    const previous = validateSavedAnswer(key, readLocal(key));
    const saved = previous?.difficulty === answer.difficulty && alternativeIds.includes(previous.alternativeId) &&
      alternativeIds.includes(previous.result.correctAlternativeId) ? previous : null;
    if (saved) unpersisted.delete(key);
    else if (persistAnswer(answer)) unpersisted.delete(key);
    else unpersisted.set(key, answer);
    publish(new Map(snapshot.answers).set(key, saved ?? answer));
  };

  // Serialize competing corrections for the same item where Web Locks are available.
  // Independent item keys keep writes for different questions isolated in every browser.
  if (navigator.locks) {
    try {
      await navigator.locks.request(key, save);
      return;
    } catch {
      // Browsers may expose Web Locks but restrict its use.
    }
  }
  save();
}


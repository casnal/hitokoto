// A small state machine store: state changes only through a pure transition function, and asynchronous work is started
// by `effects`, which see each change (previous state, next state, the event) and may dispatch further events.
// It lives outside React so that work can finish while its screen is not shown, and so non-React code can read it.
import { useSyncExternalStore } from "react";

export interface Machine<S, E> {
  get(): S;
  dispatch(event: E): void;
  subscribe(listener: () => void): () => void;
  /** React hook: the current state, re-rendering on every change. */
  use(): S;
}

export function createMachine<S, E>(initial: S, transition: (state: S, event: E) => S,
  effects: (prev: S, next: S, event: E, dispatch: (event: E) => void) => void): Machine<S, E> {
  let state = initial;
  const listeners = new Set<() => void>();
  const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
  const get = () => state;
  function dispatch(event: E) {
    const prev = state, next = transition(prev, event);
    if (next === prev) return;                 // the event does not apply in this state
    state = next;
    listeners.forEach((f) => f());
    effects(prev, next, event, dispatch);
  }
  return { get, dispatch, subscribe, use: () => useSyncExternalStore(subscribe, get) };
}

let runs = 0;
/** A fresh number for one piece of asynchronous work. Its result carries the number back, and is ignored if another run has started since. */
export const newRun = () => ++runs;

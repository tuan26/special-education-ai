"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toApiError } from "./forms";

export type LoadState<T> =
  { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };

/** Loads data on mount; `reload()` refetches quietly (keeps showing the old data), `setData` edits it locally. */
export function useLoader<T>(load: () => Promise<T>) {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(async () => {
    try {
      const data = await loadRef.current();
      setState({ status: "ready", data });
    } catch (error) {
      setState({ status: "error", message: toApiError(error).message });
    }
  }, []);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    void reload();
  }, [reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setData = useCallback((update: (data: T) => T) => {
    setState((s) => (s.status === "ready" ? { status: "ready", data: update(s.data) } : s));
  }, []);

  return { state, reload, retry, setData };
}

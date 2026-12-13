import { useEffect, useState } from "react";

export function useEmailToken() {
  const [token, setToken] = useState<string>();
  useEffect(() => {
    if (!window.location.hash) {
      queueMicrotask(() => setToken((previous) => previous ?? ""));
      return;
    }
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    window.history.replaceState(window.history.state, "", window.location.pathname);
    queueMicrotask(() => setToken(/^[a-f0-9]{64}$/.test(value) ? value : ""));
  }, []);
  return token;
}

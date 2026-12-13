"use client";

import { useRef, useState } from "react";
import { errorText } from "@/shared/api";

export function useAction() {
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function run(work: () => Promise<void>, success = "") {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await work();
      setMessage(success);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const feedback = error ? (
    <p className="notice error" role="alert">
      {error}
    </p>
  ) : (
    message && (
      <p className="notice" role="status">
        {message}
      </p>
    )
  );
  return { busy, feedback, run };
}

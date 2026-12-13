"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { authService } from "../api/auth.service";
import { CodeForm } from "./CodeForm";

export function OAuthCallback() {
  const [status, setStatus] = useState<string | null>(null);
  const complete = useMutation({
    mutationFn: authService.completeGoogle,
    onSuccess: () => window.location.replace("/workspace"),
  });
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("status");
    if (result === "signedIn" || result === "linked") window.location.replace("/workspace");
    else queueMicrotask(() => setStatus(result ?? "error"));
  }, []);
  return (
    <>
      <h1>Вход через Google</h1>
      {status === null && <p>Проверяем сеанс…</p>}
      {status === "twoFactorRequired" ? (
        <CodeForm
          busy={complete.isPending}
          error={complete.error}
          submit={(values) => complete.mutate(values)}
        />
      ) : (
        status && (
          <p>
            {status === "verificationRequired"
              ? "Подтвердите адрес по ссылке в письме и повторите вход."
              : status === "cancelled"
                ? "Вход отменён."
                : "Не удалось завершить вход. Попробуйте ещё раз."}
          </p>
        )
      )}
      <Link href="/">Вернуться ко входу</Link>
    </>
  );
}

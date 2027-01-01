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
      ) : status === "registrationRequired" ? (
        <>
          <p>Для входа нужна подключённая компания.</p>
          <Link href="/auth/register">Подать заявку</Link>
        </>
      ) : status === "pendingReview" ? (
        <p>Заявка на рассмотрении. Войти можно будет после одобрения модератора.</p>
      ) : status === "organizationInactive" ? (
        <p>Доступ компании закрыт. Уточните причину у модератора.</p>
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
      <Link href="/auth/login">Вернуться ко входу</Link>
    </>
  );
}

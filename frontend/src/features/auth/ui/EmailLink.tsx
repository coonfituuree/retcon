"use client";

import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PasswordField, Submit } from "@/shared/ui";
import { verificationService } from "../api/verification.service";
import { passwordRecoveryService } from "../api/password-recovery.service";
import { useEmailToken } from "../model/useEmailToken";
import { newPasswordSchema, type NewPassword } from "../model/schemas";
import { FormFeedback } from "./FormFeedback";

function NewPasswordForm({ token }: { token: string }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm({ resolver: zodResolver(newPasswordSchema) });
  const save = useMutation({
    mutationFn: (values: NewPassword) => passwordRecoveryService.reset(token, values),
    onSuccess: () => reset(),
  });
  if (save.isSuccess) return <h1>Пароль изменён</h1>;
  return (
    <>
      <h1>Новый пароль</h1>
      <form method="post" noValidate onSubmit={handleSubmit((values) => save.mutate(values))}>
        <PasswordField
          fresh
          label="Новый пароль"
          {...register("password")}
          error={errors.password?.message}
        />
        <PasswordField
          fresh
          label="Повторите пароль"
          {...register("passwordRepeat")}
          error={errors.passwordRepeat?.message}
        />
        <FormFeedback error={save.error} />
        <Submit busy={save.isPending}>Сохранить пароль</Submit>
      </form>
      {save.isError && <Link href="/auth/forgot-password">Запросить новую ссылку</Link>}
    </>
  );
}

function VerificationForm({ token, change }: { token: string; change: boolean }) {
  const verify = useMutation({
    mutationFn: change ? verificationService.confirmChange : verificationService.confirm,
  });
  if (verify.isSuccess) return <h1>{change ? "Почта изменена" : "Почта подтверждена"}</h1>;
  return (
    <>
      <h1>{change ? "Смена почты" : "Подтверждение почты"}</h1>
      <FormFeedback error={verify.error} />
      <button className="primary" disabled={verify.isPending} onClick={() => verify.mutate(token)}>
        {change ? "Подтвердить новый адрес" : "Подтвердить почту"}
      </button>
    </>
  );
}

export function EmailLink({ action }: { action: "reset" | "verify" | "change" }) {
  const token = useEmailToken();
  if (token === undefined) return <p role="status">Читаем ссылку…</p>;
  return (
    <>
      {!token ? (
        <>
          <p role="alert">Откройте полную ссылку из письма.</p>
          {action === "reset" && <Link href="/auth/forgot-password">Запросить новую ссылку</Link>}
        </>
      ) : action === "reset" ? (
        <NewPasswordForm token={token} />
      ) : (
        <VerificationForm token={token} change={action === "change"} />
      )}
      <Link href="/auth/login">Перейти ко входу</Link>
    </>
  );
}

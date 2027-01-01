"use client";

import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { EmailField, Submit } from "@/shared/ui";
import { passwordRecoveryService } from "../api/password-recovery.service";
import { recoverySchema } from "../model/schemas";
import { FormFeedback } from "./FormFeedback";

export function RecoveryForm() {
  const request = useMutation({ mutationFn: passwordRecoveryService.request });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(recoverySchema) });
  return (
    <>
      <h1>Восстановление пароля</h1>
      <form method="post" noValidate onSubmit={handleSubmit((values) => request.mutate(values))}>
        <EmailField {...register("email")} error={errors.email?.message} />
        {request.isSuccess && (
          <p role="status">
            Если для этой почты задан пароль, вы получите ссылку. Она действует 30 минут.
          </p>
        )}
        <FormFeedback error={request.error} />
        <Submit busy={request.isPending}>Получить ссылку</Submit>
      </form>
      <Link href="/auth/login">Вернуться ко входу</Link>
    </>
  );
}

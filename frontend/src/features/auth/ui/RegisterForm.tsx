"use client";

import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { EmailField, PasswordField, Submit } from "@/shared/ui";
import { registerSchema } from "../model/schemas";
import { useRegisterMutation } from "../model/useRegisterMutation";
import { VerifyNotice } from "./VerifyNotice";
import { FormFeedback } from "./FormFeedback";

export function RegisterForm() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(registerSchema) });
  const { registerUser, busy, error, verificationEmail } = useRegisterMutation();
  if (verificationEmail) return <VerifyNotice email={verificationEmail} />;

  return (
    <>
      <h1>Регистрация</h1>
      <p>Вы станете администратором новой организации.</p>
      <form method="post" noValidate onSubmit={handleSubmit((values) => registerUser(values))}>
        <label>
          Название организации
          <input
            {...register("organizationName")}
            autoComplete="organization"
            maxLength={160}
            placeholder="Например, ТОО «Алма»"
            aria-invalid={!!errors.organizationName}
          />
          {errors.organizationName && (
            <span className="field-error" role="alert">
              {errors.organizationName.message}
            </span>
          )}
        </label>
        <label>
          Имя и фамилия
          <input
            {...register("name")}
            autoComplete="name"
            maxLength={160}
            aria-invalid={!!errors.name}
          />
          {errors.name && (
            <span className="field-error" role="alert">
              {errors.name.message}
            </span>
          )}
        </label>
        <EmailField {...register("email")} error={errors.email?.message} />
        <PasswordField fresh {...register("password")} error={errors.password?.message} />
        <PasswordField
          fresh
          label="Повторите пароль"
          {...register("passwordRepeat")}
          error={errors.passwordRepeat?.message}
        />
        <FormFeedback error={error} />
        <Submit busy={busy}>Создать организацию</Submit>
      </form>
      <p className="switch">
        Уже есть аккаунт? <Link href="/">Войти</Link>
      </p>
    </>
  );
}

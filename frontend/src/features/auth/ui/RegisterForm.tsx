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
  const { registerUser, busy, error, step, email } = useRegisterMutation();
  if (step === "verify" && email) return <VerifyNotice email={email} />;
  if (step === "review")
    return (
      <>
        <h1>Заявка принята</h1>
        <p>
          Модератор свяжется с вами по телефону или почте. Войти в кабинет можно будет после
          одобрения заявки.
        </p>
        <Link href="/">На главную</Link>
        <Link href="/auth/login">Перейти ко входу</Link>
      </>
    );

  return (
    <>
      <h1>Регистрация</h1>
      <p>Модератор свяжется с вами, чтобы подключить компанию.</p>
      <form method="post" noValidate onSubmit={handleSubmit((values) => registerUser(values))}>
        <label>
          Форма организации
          <select {...register("legalForm")}>
            <option>ИП</option>
            <option>ТОО</option>
            <option>АО</option>
          </select>
        </label>
        <label>
          Название организации
          <input
            {...register("organizationName")}
            autoComplete="organization"
            maxLength={160}
            placeholder="Например, «Алма»"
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
        <label>
          Телефон для связи
          <input
            {...register("phone")}
            type="tel"
            autoComplete="tel"
            placeholder="+7 700 000 00 00"
            aria-invalid={!!errors.phone}
          />
          {errors.phone && (
            <span className="field-error" role="alert">
              {errors.phone.message}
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
        <Submit busy={busy}>Отправить заявку</Submit>
      </form>
      <p className="switch">
        Уже есть аккаунт? <Link href="/auth/login">Войти</Link>
      </p>
    </>
  );
}

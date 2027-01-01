"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { googleEnabled, startGoogle } from "@/entities/session";
import { userService } from "@/entities/user";
import { EmailField, PasswordField, Submit } from "@/shared/ui";
import { loginSchema, type Login } from "../model/schemas";
import { useLoginMutation } from "../model/useLoginMutation";
import { FormFeedback } from "./FormFeedback";
import { CodeForm } from "./CodeForm";
import { VerifyNotice } from "./VerifyNotice";

export function LoginForm() {
  const [expired, setExpired] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(loginSchema) });
  const auth = useLoginMutation();
  const google = useMutation({ mutationFn: () => startGoogle() });
  const [credentials, setCredentials] = useState<Login>();
  const busy = auth.busy || google.isPending;

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("expired")) {
      queueMicrotask(() => setExpired(true));
      return;
    }
    const controller = new AbortController();
    userService
      .me(controller.signal)
      .then(() => {
        if (!controller.signal.aborted) window.location.replace("/workspace");
      })
      .catch(() => {
        // An anonymous visitor can sign in even when the session check fails.
      });
    return () => controller.abort();
  }, []);

  function back() {
    auth.back();
    setCredentials(undefined);
  }

  if (auth.step === "review" || auth.step === "inactive") {
    const pending = auth.step === "review";
    return (
      <>
        <h1>{pending ? "Заявка на рассмотрении" : "Доступ закрыт"}</h1>
        <p>
          {pending
            ? "Войти в кабинет можно будет после одобрения заявки модератором."
            : "Компания не подключена к Retcon. Уточните причину у модератора."}
        </p>
        <button type="button" className="text-button" onClick={back}>
          Вернуться ко входу
        </button>
      </>
    );
  }

  if (auth.step === "verify" && credentials)
    return <VerifyNotice email={credentials.email} back={back} />;
  if (auth.step === "code" && credentials)
    return (
      <>
        <h1>Проверка входа</h1>
        <p>Введите шесть цифр из письма для {credentials.email}. Код действует 10 минут.</p>
        <CodeForm
          submit={({ code }) => auth.login(credentials, code)}
          busy={busy}
          error={auth.error}
        />
        <button className="text-button" disabled={busy} onClick={back}>
          Вернуться к паролю
        </button>
      </>
    );

  return (
    <>
      <h1>Вход в Retcon</h1>
      {expired && <p role="status">Сеанс завершён. Войдите снова.</p>}
      <form
        method="post"
        noValidate
        onSubmit={handleSubmit((values) => {
          setExpired(false);
          google.reset();
          setCredentials(values);
          auth.login(values);
        })}
      >
        <EmailField {...register("email")} error={errors.email?.message} />
        <PasswordField
          {...register("password")}
          error={errors.password?.message}
          aside={<Link href="/auth/forgot-password">Забыли пароль?</Link>}
        />
        <FormFeedback error={google.error ?? auth.error} />
        <Submit busy={busy}>Войти</Submit>
      </form>
      {googleEnabled && (
        <button className="secondary" disabled={busy} onClick={() => google.mutate()}>
          Войти через Google
        </button>
      )}
      <p className="switch">
        Нет аккаунта? <Link href="/auth/register">Зарегистрироваться</Link>
      </p>
    </>
  );
}

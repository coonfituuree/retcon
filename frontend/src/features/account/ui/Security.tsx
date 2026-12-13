"use client";

import { useState } from "react";
import { googleEnabled, startGoogle } from "@/entities/session";
import { CodeField, PasswordField, Submit } from "@/shared/ui";
import { userService } from "@/entities/user";
import { useAction } from "@/shared/lib";
import type { AccountProps } from "../model/types";

export function Security({ user, update }: AccountProps) {
  const [challenge, setChallenge] = useState<boolean | null>(null);
  const factor = useAction();
  const password = useAction();
  const google = useAction();
  const enabled = user.twoFactorEnabled;

  return (
    <>
      <form
        className="block"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          const code = String(new FormData(event.currentTarget).get("code") ?? "") || undefined;
          const target = challenge ?? !enabled;
          void factor.run(async () => {
            const result = await userService.twoFactor(target, code);
            if (result.twoFactorRequired) {
              setChallenge(target);
            } else {
              setChallenge(null);
              update({ ...user, twoFactorEnabled: target });
            }
          });
        }}
      >
        <h2>Двухэтапный вход</h2>
        <p>
          {enabled ? "При входе требуется код из письма." : "Дополнительная проверка отключена."}
        </p>
        {!user.emailVerified ? (
          <p>Сначала подтвердите почту в профиле.</p>
        ) : challenge === null ? (
          <Submit busy={factor.busy}>{enabled ? "Отключить" : "Включить"}</Submit>
        ) : (
          <>
            <p>Код отправлен на {user.email}. После подтверждения другие сеансы завершатся.</p>
            <CodeField />
            <div className="actions">
              <Submit busy={factor.busy}>
                {challenge ? "Подтвердить включение" : "Подтвердить отключение"}
              </Submit>
              <button
                type="button"
                className="text-button"
                disabled={factor.busy}
                onClick={() => setChallenge(null)}
              >
                Отмена
              </button>
            </div>
          </>
        )}
        {factor.feedback}
      </form>
      <form
        className="block"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          void password.run(async () => {
            await userService.changePassword(
              String(fields.get("currentPassword")),
              String(fields.get("newPassword")),
            );
            form.reset();
          }, "Пароль изменён. Другие сеансы завершены.");
        }}
      >
        <h2>Смена пароля</h2>
        <PasswordField name="currentPassword" label="Текущий пароль" />
        <PasswordField name="newPassword" label="Новый пароль" fresh />
        {password.feedback}
        <Submit busy={password.busy}>Изменить пароль</Submit>
      </form>
      {googleEnabled && (
        <section className="block">
          <h2>Вход через Google</h2>
          <button
            className="secondary"
            disabled={google.busy}
            onClick={() => google.run(() => startGoogle(true))}
          >
            Привязать аккаунт Google
          </button>
          {google.feedback}
        </section>
      )}
    </>
  );
}

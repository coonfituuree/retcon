"use client";

import { EmailField, PasswordField, Submit } from "@/shared/ui";
import { userService } from "@/entities/user";
import { useAction } from "@/shared/lib";
import type { AccountProps } from "../model/types";

export function Profile({ user, update }: AccountProps) {
  const name = useAction();
  const verification = useAction();
  const email = useAction();

  return (
    <>
      <form
        className="block"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          const displayName = String(new FormData(event.currentTarget).get("displayName"));
          void name.run(async () => {
            const result = await userService.updateName(displayName);
            update(result);
          }, "Имя сохранено.");
        }}
      >
        <label>
          Имя и фамилия
          <input
            name="displayName"
            required
            maxLength={160}
            pattern=".*\S.*"
            autoComplete="name"
            defaultValue={user.displayName ?? ""}
            placeholder="Как к вам обращаться?"
          />
        </label>
        {name.feedback}
        <Submit busy={name.busy}>Сохранить имя</Submit>
      </form>
      <section className="block">
        <h2>Электронная почта</h2>
        <strong>{user.email}</strong>
        {user.emailVerified ? (
          <p>Адрес подтверждён</p>
        ) : (
          <>
            <button
              className="secondary"
              disabled={verification.busy}
              onClick={() =>
                verification.run(async () => {
                  await userService.requestVerification(user.email);
                }, "Проверьте почту и откройте ссылку из письма.")
              }
            >
              Подтвердить адрес
            </button>
            {verification.feedback}
          </>
        )}
        <details>
          <summary>Изменить адрес</summary>
          <form
            method="post"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const fields = new FormData(form);
              void email.run(async () => {
                await userService.changeEmail(
                  String(fields.get("email")),
                  String(fields.get("currentPassword") ?? "") || undefined,
                );
                form.reset();
              }, "Откройте ссылку на новой почте и войдите заново.");
            }}
          >
            <EmailField label="Новая почта" />
            <PasswordField name="currentPassword" label="Текущий пароль" optional />
            <p>Если у вас только вход через Google, оставьте пароль пустым.</p>
            {email.feedback}
            <Submit busy={email.busy}>Отправить ссылку</Submit>
          </form>
        </details>
      </section>
    </>
  );
}

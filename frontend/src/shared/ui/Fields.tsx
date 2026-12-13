"use client";

import { useState, type ComponentProps, type ReactNode } from "react";

type InputProps = ComponentProps<"input"> & { error?: string };

export function EmailField({
  label = "Электронная почта",
  error,
  ...input
}: InputProps & { label?: string }) {
  return (
    <label>
      {label}
      <input
        type="email"
        name="email"
        autoComplete="email"
        placeholder="name@company.kz"
        required
        maxLength={254}
        aria-invalid={!!error}
        {...input}
      />
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

type PasswordProps = InputProps & {
  label?: string;
  fresh?: boolean;
  optional?: boolean;
  aside?: ReactNode;
};

export function PasswordField({
  name = "password",
  label = "Пароль",
  fresh,
  optional,
  aside,
  error,
  ...input
}: PasswordProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <div className="row">
        <label htmlFor={name}>{label}</label>
        {aside}
      </div>
      <div className="secret">
        <input
          id={name}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={fresh ? "new-password" : "current-password"}
          placeholder={fresh ? "Не менее 12 символов" : "Введите пароль"}
          required={!optional}
          minLength={fresh ? 12 : 1}
          aria-invalid={!!error}
          aria-describedby={error ? name + "-error" : undefined}
          {...input}
          onInput={({ currentTarget: input }) => {
            const bytes = new TextEncoder().encode(input.value).length;
            const short = fresh && Array.from(input.value).length < 12;
            input.setCustomValidity(
              bytes > 72
                ? "Пароль превышает 72 байта. Сократите его."
                : short
                  ? "Используйте не менее 12 символов."
                  : "",
            );
          }}
        />
        <button
          type="button"
          aria-label={visible ? "Скрыть пароль" : "Показать пароль"}
          onClick={() => setVisible(!visible)}
          className="reveal"
        >
          <span className={visible ? "eye shown" : "eye"} aria-hidden="true" />
        </button>
      </div>
      {error && (
        <span id={name + "-error"} className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function CodeField({ error, ...input }: InputProps) {
  return (
    <label>
      Код из письма
      <input
        className="code"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        placeholder="000000"
        maxLength={6}
        required
        aria-invalid={!!error}
        {...input}
      />
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button type="submit" className="primary" disabled={busy}>
      {busy ? "Подождите…" : children}
    </button>
  );
}

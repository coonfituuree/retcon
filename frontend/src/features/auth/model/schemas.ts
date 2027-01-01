import { z } from "zod";

const email = z
  .string()
  .trim()
  .max(254, "Адрес слишком длинный")
  .pipe(z.email("Проверьте адрес почты"));
const password = z
  .string()
  .min(1, "Введите пароль")
  .refine((value) => new TextEncoder().encode(value).length <= 72, "Пароль превышает 72 байта");
const freshPassword = password.refine(
  (value) => Array.from(value).length >= 12,
  "Используйте не менее 12 символов",
);
const repeat = z.string().min(1, "Повторите пароль");
const match = (fields: { password: string; passwordRepeat: string }) =>
  fields.password === fields.passwordRepeat;
const mismatch = { message: "Пароли не совпадают", path: ["passwordRepeat"] };

export const loginSchema = z.object({ email, password });
export const codeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Введите 6 цифр из письма"),
});
export const registerSchema = z
  .object({
    name: z.string().trim().min(1, "Введите имя").max(160, "Имя слишком длинное"),
    legalForm: z.enum(["ИП", "ТОО", "АО"]),
    phone: z
      .string()
      .trim()
      .refine(
        (value) => /^\+[1-9]\d{7,14}$/.test(value.replace(/[ ()-]/g, "")),
        "Укажите номер с кодом страны, например +7 700 000 00 00",
      ),
    organizationName: z
      .string()
      .trim()
      .min(2, "Введите название организации")
      .max(160, "Название слишком длинное"),
    email,
    password: freshPassword,
    passwordRepeat: repeat,
  })
  .refine(match, mismatch);
export const recoverySchema = z.object({ email });
export const newPasswordSchema = z
  .object({ password: freshPassword, passwordRepeat: repeat })
  .refine(match, mismatch);

export type Login = z.infer<typeof loginSchema>;
export type Registration = z.infer<typeof registerSchema>;
export type NewPassword = z.infer<typeof newPasswordSchema>;

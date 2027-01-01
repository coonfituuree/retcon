import { recaptcha, type Challenge } from "./recaptcha";

const errors: Record<string, string> = {
  "Invalid credentials": "Проверьте адрес почты и пароль.",
  "Invalid credentials or two-factor code":
    "Проверьте код из письма. Если прошло 10 минут, войдите заново.",
  "Invalid or expired two-factor code": "Код неверен или истёк. Проверьте последнее письмо.",
  "Current password is invalid": "Проверьте текущий пароль.",
  "New password must differ from current password":
    "Выберите пароль, который отличается от текущего.",
  "Invalid or expired email token":
    "Срок действия ссылки истёк или она уже использована. Запросите новое письмо.",
  "Enter a different email address": "Введите новый адрес почты.",
  "Registration disabled": "Регистрация организаций закрыта.",
  "Email delivery is not configured":
    "Отправка писем ещё не настроена. Обратитесь к администратору.",
  "Email delivery is temporarily unavailable": "Не удалось отправить письмо. Попробуйте позже.",
  "OAuth provider is unavailable": "Вход через Google недоступен.",
  "Google sign-in challenge expired": "Время входа истекло. Войдите через Google ещё раз.",
  "reCAPTCHA verification failed": "Обновите страницу и повторите проверку.",
  "reCAPTCHA unavailable": "Проверка Google не ответила. Проверьте подключение и попробуйте снова.",
  "Untrusted request origin": "Для этого адреса сайта доступ закрыт. Обратитесь к администратору.",
};

const statusErrors: Record<number, string> = {
  400: "Проверьте введённые данные.",
  401: "Сеанс истёк. Войдите снова.",
  403: "Недостаточно прав для этого действия.",
  404: "Запись недоступна. Обновите страницу.",
  409: "Такая запись уже существует. Проверьте адрес почты.",
  429: "Слишком много запросов. Подождите немного и повторите.",
  504: "Сервер не ответил вовремя. Попробуйте ещё раз.",
};

export class ApiError extends Error {
  readonly sessionExpired: boolean;

  public constructor(
    readonly status: number,
    detail: string,
  ) {
    super(
      errors[detail] ?? statusErrors[status] ?? "Сервис временно недоступен. Попробуйте позже.",
    );
    this.sessionExpired = status === 401 && !errors[detail];
  }
}

type Options = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: object;
  challenge?: Challenge;
  signal?: AbortSignal;
};

export async function api<T = void>(path: string, options: Options = {}): Promise<T> {
  const gateway = process.env.NEXT_PUBLIC_API_URL;
  const local = window.location.hostname === "localhost";
  const port = path === "/workspace" ? 3002 : 3001;
  const base = gateway ?? (local ? `http://localhost:${port}/api/v1` : "/api/v1");
  const headers = new Headers();
  if (options.body) headers.set("Content-Type", "application/json");
  if (options.challenge) {
    const token = await recaptcha(options.challenge).catch(() => {
      throw new ApiError(503, "reCAPTCHA unavailable");
    });
    if (token) headers.set("recaptcha", token);
  }

  const response = await fetch(base.replace(/\/$/, "") + path, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    credentials: "include",
    cache: "no-store",
    headers,
    body: JSON.stringify(options.body),
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(12000)])
      : AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const detail = data?.error?.message ?? data?.error;
    const failure = new ApiError(response.status, typeof detail === "string" ? detail : "");
    if (failure.sessionExpired && window.location.pathname === "/workspace") {
      window.location.replace("/auth/login?expired");
    }
    throw failure;
  }
  if (response.status === 204) return undefined as T;
  if (response.status === 202) {
    const body = await response.text();
    return (body ? JSON.parse(body) : undefined) as T;
  }
  return response.json();
}

export function errorText(error: unknown) {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return statusErrors[504];
  }
  return error instanceof ApiError
    ? error.message
    : "Нет связи с сервером. Проверьте подключение и повторите попытку.";
}

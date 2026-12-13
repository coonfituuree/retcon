export type Challenge =
  "register" | "login" | "password_reset" | "new_password" | "email_confirmation";

type Recaptcha = {
  ready: (callback: () => void) => void;
  execute: (key: string, options: { action: Challenge }) => Promise<string>;
};

let loading: Promise<Recaptcha> | undefined;

function load(key: string) {
  return new Promise<Recaptcha>((resolve, reject) => {
    const script = document.createElement("script");
    const timer = window.setTimeout(() => {
      script.remove();
      reject(new DOMException("reCAPTCHA load timeout", "TimeoutError"));
    }, 10000);
    script.src = "https://www.google.com/recaptcha/api.js?render=" + encodeURIComponent(key);
    script.onload = () => {
      const client = (window as Window & { grecaptcha?: Recaptcha }).grecaptcha;
      client?.ready(() => {
        window.clearTimeout(timer);
        resolve(client);
      });
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error("reCAPTCHA unavailable"));
    };
    document.head.appendChild(script);
  });
}

export async function recaptcha(action: Challenge) {
  const key = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  if (!key) return;
  loading ??= load(key).catch((error) => {
    loading = undefined;
    throw error;
  });
  const client = await loading;
  let timer: number | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        reject(new DOMException("reCAPTCHA execution timeout", "TimeoutError"));
      }, 10000);
    });
    return await Promise.race([client.execute(key, { action }), timeout]);
  } finally {
    window.clearTimeout(timer);
  }
}

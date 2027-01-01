import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { userService } from "@/entities/user";
import { FormFeedback } from "./FormFeedback";

export function VerifyNotice({ email, back }: { email: string; back?: () => void }) {
  const resend = useMutation({ mutationFn: userService.requestVerification });
  return (
    <>
      <h1>Подтвердите почту</h1>
      <p>
        Откройте ссылку в письме для {email}.{" "}
        {!back && "Для доступа в кабинет также потребуется одобрение модератора."}
      </p>
      <button
        className="secondary"
        disabled={resend.isPending}
        onClick={() => resend.mutate(email)}
      >
        Запросить письмо повторно
      </button>
      {resend.isSuccess && (
        <p role="status">Проверьте почту. Повторный запрос доступен раз в минуту.</p>
      )}
      <FormFeedback error={resend.error} />
      {back ? (
        <button className="text-button" onClick={back}>
          Вернуться ко входу
        </button>
      ) : (
        <Link href="/auth/login">Вернуться ко входу</Link>
      )}
    </>
  );
}

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CodeField, Submit } from "@/shared/ui";
import { codeSchema } from "../model/schemas";
import { FormFeedback } from "./FormFeedback";

export function CodeForm({
  submit,
  busy,
  error,
}: {
  submit: (data: { code: string }) => void;
  busy: boolean;
  error: unknown;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(codeSchema) });
  return (
    <form method="post" noValidate onSubmit={handleSubmit(submit)}>
      <CodeField {...register("code")} error={errors.code?.message} />
      <FormFeedback error={error} />
      <Submit busy={busy}>Подтвердить вход</Submit>
    </form>
  );
}

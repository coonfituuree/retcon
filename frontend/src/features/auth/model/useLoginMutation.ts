import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { authService } from "../api/auth.service";
import type { Login } from "./schemas";

export function useLoginMutation() {
  const [step, setStep] = useState<"login" | "code" | "verify">("login");
  const mutation = useMutation({
    mutationFn: authService.login,
    onSuccess(result) {
      if (result === "signedIn") window.location.replace("/workspace");
      else {
        setStep(result);
        mutation.reset();
      }
    },
  });

  return {
    step,
    login: (values: Login, code?: string) => mutation.mutate({ ...values, code }),
    back() {
      mutation.reset();
      setStep("login");
    },
    busy: mutation.isPending,
    error: mutation.error,
  };
}

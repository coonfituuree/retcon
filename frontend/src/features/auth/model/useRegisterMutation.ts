import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { authService } from "../api/auth.service";

export function useRegisterMutation() {
  const [verificationEmail, setVerificationEmail] = useState("");
  const mutation = useMutation({
    mutationFn: authService.register,
    onSuccess(result, values) {
      if (result === "signedIn") window.location.replace("/workspace");
      else {
        setVerificationEmail(values.email);
        mutation.reset();
      }
    },
  });
  return {
    registerUser: mutation.mutate,
    busy: mutation.isPending,
    error: mutation.error,
    verificationEmail,
  };
}

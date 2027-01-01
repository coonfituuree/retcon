import { useMutation } from "@tanstack/react-query";
import { authService } from "../api/auth.service";

export function useRegisterMutation() {
  const mutation = useMutation({ mutationFn: authService.register });
  return {
    registerUser: mutation.mutate,
    busy: mutation.isPending,
    error: mutation.error,
    step: mutation.data,
    email: mutation.variables?.email,
  };
}

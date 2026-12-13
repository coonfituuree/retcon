import { errorText } from "@/shared/api";

export function FormFeedback({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="notice error" role="alert">
      {errorText(error)}
    </p>
  );
}

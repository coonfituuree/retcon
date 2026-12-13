import { LoginForm } from "@/features/auth";
import { AuthShell } from "@/widgets/auth-shell";

export default function Home() {
  return (
    <AuthShell>
      <LoginForm />
    </AuthShell>
  );
}

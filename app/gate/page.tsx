import { AuthGuard } from "@/components/auth/auth-guard";
import { GateCheckInPage } from "@/features/gate/gate-check-in-page";

export default function GatePage() {
  return (
    <AuthGuard>
      <GateCheckInPage />
    </AuthGuard>
  );
}

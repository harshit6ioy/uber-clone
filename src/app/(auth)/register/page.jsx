import { AuthCard } from "@/components/auth/AuthCard";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const metadata = { title: "Create account · RideX" };

export default function RegisterPage() {
  return (
    <AuthCard title="Create your account" subtitle="One account per role: rider or driver.">
      <RegisterForm />
    </AuthCard>
  );
}

import { UserManager } from "@/components/admin/UserManager";

export const metadata = { title: "Users · RideX Admin" };

export default function AdminUsers() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-ink">Users</h1>
      <UserManager />
    </div>
  );
}

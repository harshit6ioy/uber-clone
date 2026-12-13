"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";

const HOME = { DRIVER: "/driver", ADMIN: "/admin", RIDER: "/rider" };

/** Every sign-in method (password, email code, Google) lands here, then moves on to the right home screen. */
export default function Continue() {
  const { data, status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "authenticated") router.replace(HOME[data.user.role] ?? "/rider");
    if (status === "unauthenticated") router.replace("/login");
  }, [status, data, router]);
  return (
    <div className="grid min-h-[60vh] place-items-center text-mute" role="status">
      Taking you to your dashboard…
    </div>
  );
}

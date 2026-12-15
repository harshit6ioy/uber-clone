"use client";

import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/Button";

export function GoogleButton({ callbackUrl = "/" }: { callbackUrl?: string }) {
  return (
    <>
      <div className="my-5 flex items-center gap-3 text-xs text-faint">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>
      <Button
        type="button"
        variant="secondary"
        className="w-full"
        onClick={() => signIn("google", { callbackUrl })}
      >
        Continue with Google (riders)
      </Button>
    </>
  );
}

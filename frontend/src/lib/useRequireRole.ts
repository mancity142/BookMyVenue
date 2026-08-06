"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser, roleHome, Role } from "./auth";

export function useRequireRole(allowed: Role[]) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<ReturnType<typeof getCurrentUser>>(null);

  useEffect(() => {
    const current = getCurrentUser();
    if (!current) {
      router.replace("/login");
      return;
    }
    if (!allowed.includes(current.role)) {
      router.replace(roleHome(current.role));
      return;
    }
    setUser(current);
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { ready, user };
}

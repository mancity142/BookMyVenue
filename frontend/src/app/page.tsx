"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getCurrentUser, roleHome } from "@/lib/auth";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    const user = getCurrentUser();
    if (user) router.replace(roleHome(user.role));
  }, [router]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <h1 className="text-3xl font-semibold text-slate-900 mb-2">BookMyVenue</h1>
      <p className="text-slate-500 mb-8">Find and book the perfect venue, or list your own space.</p>
      <div className="flex gap-3 flex-wrap justify-center">
        <Link href="/login" className="bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium px-5 py-2.5 rounded-md">
          Sign in
        </Link>
        <Link href="/register" className="bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-sm font-medium px-5 py-2.5 rounded-md">
          Create account
        </Link>
        <Link href="/register-owner" className="bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-5 py-2.5 rounded-md">
          List your venue
        </Link>
      </div>
    </div>
  );
}

"use client";

import { UserRound } from "lucide-react";
import Link from "next/link";

import { useSignedIn } from "@/lib/supabase/use-signed-in";

// The way to /account for someone signed in: their header shows "Sign out", so
// they have no reason to open the sign-in page, the only other link to it.
// Guests see the rail as before.
export function AccountRailItem() {
  if (!useSignedIn()) return null;
  return (
    <Link className="rail-item" href="/account">
      <UserRound aria-hidden="true" />
      Your account
    </Link>
  );
}

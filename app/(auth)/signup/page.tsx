import { redirect } from "next/navigation";
import { Suspense } from "react";
import { authMode } from "@/lib/config";
import { AuthCard } from "@/components/app/auth-card";
import { SignupForm } from "./form";

export const metadata = { title: "Create your account" };
export default function Page() {
  return <AuthCard title="Start with Plainsail" subtitle="One minute to sign up. Then you name your team, and you’re in."><Suspense><Gate /></Suspense></AuthCard>;
}
async function Gate() {
  if (authMode() !== "supabase") redirect("/login");
  return <SignupForm />;
}

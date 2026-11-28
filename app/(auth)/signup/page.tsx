import { redirect } from "next/navigation";
import { Suspense } from "react";
import { authMode } from "@/lib/config";
import { AuthCard } from "@/components/app/auth-card";
import { SignupForm } from "./form";

export const metadata = { title: "Create your account · App" };
export default function Page() {
  return <AuthCard title="Create your account" subtitle="It takes a minute. You’ll set up your team next."><Suspense><Gate /></Suspense></AuthCard>;
}
async function Gate() {
  if (authMode() !== "supabase") redirect("/login");
  return <SignupForm />;
}

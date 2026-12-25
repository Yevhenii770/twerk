"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { emailUnsubscribes } from "@/db/schema";
import { validUnsubscribe } from "@/lib/unsubscribe";

export async function unsubscribeEmail(formData: FormData) {
  const e = String(formData.get("e") || "").trim().toLowerCase();
  const t = String(formData.get("t") || "");
  if (!e || !validUnsubscribe(e, t)) redirect("/unsubscribe");
  await db.insert(emailUnsubscribes).values({ email: e }).onConflictDoNothing();
  redirect("/unsubscribe?done=1");
}

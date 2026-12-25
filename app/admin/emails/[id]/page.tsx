import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { emailLog } from "@/db/schema";
import { getCurrentUser } from "@/lib/dal";

export const dynamic = "force-dynamic";

/** One logged email, shown exactly as it was sent (sandboxed: no scripts, links open in a new tab). */
export default async function AdminEmailPage({ params }: { params: Promise<{ id: string }> }) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") redirect("/");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [e] = await db.select().from(emailLog).where(eq(emailLog.id, id)).limit(1);
  if (!e) notFound();

  return (
    <div style={{ color: "#111" }}>
      <Link href="/admin/emails" style={{ fontSize: 12, color: "#111" }}>← All emails</Link>
      <h1 style={{ fontSize: 20, fontWeight: 700, margin: "14px 0 6px" }}>{e.subject}</h1>
      <p style={{ fontSize: 13, color: "#666" }}>
        To {e.to} · {e.createdAt.toLocaleString("en-US", { timeZone: "America/Los_Angeles" })} ·{" "}
        {e.status === "sent" ? "Sent ✓" : <b style={{ color: "#B5005B" }}>Not sent{e.error ? `: ${e.error}` : ""}</b>}
      </p>
      <iframe
        title="Email"
        sandbox="allow-popups"
        srcDoc={`<base target="_blank">${e.html ?? "<p style='font-family:sans-serif;color:#666'>No content saved.</p>"}`}
        style={{ width: "100%", height: "75vh", border: "1px solid #E0E0E0", marginTop: 16, background: "#fff" }}
      />
    </div>
  );
}

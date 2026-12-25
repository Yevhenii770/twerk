import { redirect } from "next/navigation";
import Link from "next/link";
import { desc, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { emailLog } from "@/db/schema";
import { getCurrentUser } from "@/lib/dal";
import EmailLogList from "@/components/admin/EmailLogList";

export const dynamic = "force-dynamic";

/** Admin: every email the site sent — to whom, what, when, and whether it went out. */
export default async function AdminEmailsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") redirect("/");
  const { q = "" } = await searchParams;
  const term = q.trim();

  let rows: { id: number; createdAt: Date; to: string; subject: string; status: string; error: string | null }[] = [];
  let missing = false;
  try {
    rows = await db.select({ id: emailLog.id, createdAt: emailLog.createdAt, to: emailLog.to, subject: emailLog.subject, status: emailLog.status, error: emailLog.error })
      .from(emailLog)
      .where(term ? or(ilike(emailLog.to, `%${term}%`), ilike(emailLog.subject, `%${term}%`)) : undefined)
      .orderBy(desc(emailLog.createdAt))
      .limit(300);
  } catch {
    missing = true; // table not created yet
  }

  return (
    <div style={{ color: "#111" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Emails</h1>
          <p style={{ fontSize: 13, color: "#666", marginTop: 4 }}>Every email the site sends: confirmations, reminders, cancellations, challenge emails, notices to you.</p>
        </div>
        <Link href="/admin" style={{ fontSize: 12, color: "#111", border: "1px solid #CCC", padding: "6px 14px", textDecoration: "none" }}>← Admin</Link>
      </div>

      <form style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input name="q" defaultValue={term} placeholder="Search by email or subject" style={{ flex: 1, border: "1px solid #CCC", padding: "10px 12px", fontSize: 14 }} />
        <button style={{ background: "#111", color: "#fff", border: "none", padding: "0 18px", fontSize: 13, fontWeight: 700 }}>Search</button>
      </form>

      <EmailLogList rows={rows} missing={missing} term={term} />
    </div>
  );
}

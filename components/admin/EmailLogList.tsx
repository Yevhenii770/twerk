import Link from "next/link";

export type EmailRow = { id: number; createdAt: Date; to: string; subject: string; status: string; error: string | null };

const fmt = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function EmailLogList({ rows, missing, term }: { rows: EmailRow[]; missing: boolean; term: string }) {
  return (
    <>
      {missing ? (
        <p style={{ color: "#B5005B", fontSize: 14 }}>The email log isn’t set up in the database yet.</p>
      ) : rows.length === 0 ? (
        <p style={{ color: "#666", fontSize: 14 }}>{term ? "Nothing found." : "No emails logged yet. New emails will appear here."}</p>
      ) : (
        <div style={{ border: "1px solid #E0E0E0" }}>
          {rows.map(r => (
            <Link key={r.id} href={`/admin/emails/${r.id}`} style={{ display: "grid", gridTemplateColumns: "minmax(0,110px) minmax(0,1fr)", gap: 12, padding: "12px 14px", borderBottom: "1px solid #EEE", color: "#111", textDecoration: "none" }}>
              <span style={{ fontSize: 12, color: "#666" }}>{fmt(r.createdAt)}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.subject}</span>
                <span style={{ display: "block", fontSize: 12, color: "#666", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  to {r.to}{r.status === "failed" && <b style={{ color: "#B5005B" }}> · NOT SENT{r.error ? `: ${r.error}` : ""}</b>}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRequireRole } from "@/lib/useRequireRole";
import { logout } from "@/lib/auth";
import api from "@/lib/api";

interface Venue {
  id: number;
  name: string;
  city: string;
  venue_type: string;
  owner_email: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
}

interface Booking {
  id: number;
  venue_name: string;
  user_email: string;
  date: string;
  status: string;
}

interface Dispute {
  id: number;
  booking_id: number | null;
  stripe_dispute_id: string;
  amount: string;
  reason: string;
  status: string;
  created_at: string;
}

const statusColor: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  APPROVED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-red-100 text-red-700",
  AWAITING_PAYMENT: "bg-blue-100 text-blue-700",
  CONFIRMED: "bg-emerald-100 text-emerald-700",
  DECLINED: "bg-red-100 text-red-700",
  CANCELLED: "bg-slate-100 text-slate-600",
};

export default function AdminDashboard() {
  const { ready, user } = useRequireRole(["ADMIN"]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [tab, setTab] = useState<"pending" | "all-venues" | "bookings" | "disputes">("pending");

  async function refresh() {
    const [v, b, d] = await Promise.all([
      api.get("/venues/admin/"),
      api.get("/bookings/"),
      api.get("/payments/disputes/"),
    ]);
    setVenues(v.data.results ?? v.data);
    setBookings(b.data.results ?? b.data);
    setDisputes(d.data.results ?? d.data);
  }

  useEffect(() => {
    if (ready) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  async function approve(id: number) {
    await api.post(`/venues/admin/${id}/approve/`);
    await refresh();
  }

  async function reject(id: number) {
    const reason = prompt("Reason for rejection?") || "";
    await api.post(`/venues/admin/${id}/reject/`, { reason });
    await refresh();
  }

  if (!ready) return null;

  const pending = venues.filter((v) => v.status === "PENDING");

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex justify-between items-center">
        <h1 className="font-semibold text-slate-900">BookMyVenue <span className="text-slate-500 text-sm font-normal">Admin</span></h1>
        <div className="flex items-center gap-4 text-sm text-slate-500">
          <span>{user?.email}</span>
          <button onClick={logout} className="text-slate-500 hover:text-slate-900">Sign out</button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8">
        <div className="flex gap-2 mb-6 flex-wrap">
          {(["pending", "all-venues", "bookings", "disputes"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm rounded-md ${tab === t ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>
              {t === "pending" ? `Pending approval (${pending.length})` : t === "all-venues" ? "All venues" : t === "bookings" ? "All bookings" : `Disputes (${disputes.length})`}
            </button>
          ))}
        </div>

        {tab === "pending" && (
          <div className="space-y-3">
            {pending.length === 0 && <p className="text-slate-500 text-sm">No venues awaiting approval.</p>}
            {pending.map((v) => (
              <div key={v.id} className="bg-white border border-slate-200 rounded-lg p-4 flex justify-between items-center">
                <div>
                  <p className="font-medium text-slate-900">{v.name}</p>
                  <p className="text-sm text-slate-500">{v.city} · {v.venue_type} · owner: {v.owner_email}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => approve(v.id)} className="text-xs bg-emerald-600 text-white px-3 py-1.5 rounded-md">Approve</button>
                  <button onClick={() => reject(v.id)} className="text-xs bg-red-600 text-white px-3 py-1.5 rounded-md">Reject</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "all-venues" && (
          <div className="space-y-3">
            {venues.map((v) => (
              <div key={v.id} className="bg-white border border-slate-200 rounded-lg p-4 flex justify-between items-center">
                <div>
                  <p className="font-medium text-slate-900">{v.name}</p>
                  <p className="text-sm text-slate-500">{v.city} · {v.venue_type} · owner: {v.owner_email}</p>
                </div>
                <span className={`text-xs font-medium px-2 py-1 rounded-full ${statusColor[v.status]}`}>{v.status}</span>
              </div>
            ))}
          </div>
        )}

        {tab === "bookings" && (
          <div className="space-y-3">
            {bookings.map((b) => (
              <div key={b.id} className="bg-white border border-slate-200 rounded-lg p-4 flex justify-between items-center">
                <div>
                  <p className="font-medium text-slate-900">{b.venue_name}</p>
                  <p className="text-sm text-slate-500">{b.user_email} · {b.date}</p>
                </div>
                <span className={`text-xs font-medium px-2 py-1 rounded-full ${statusColor[b.status]}`}>{b.status.replace("_", " ")}</span>
              </div>
            ))}
          </div>
        )}

        {tab === "disputes" && (
          <div className="space-y-3">
            {disputes.length === 0 && <p className="text-slate-500 text-sm">No payment disputes flagged. (Populated automatically once Stripe is configured and a dispute webhook fires.)</p>}
            {disputes.map((d) => (
              <div key={d.id} className="bg-white border border-slate-200 rounded-lg p-4 flex justify-between items-center">
                <div>
                  <p className="font-medium text-slate-900">Booking #{d.booking_id ?? "—"}</p>
                  <p className="text-sm text-slate-500">{d.reason || "No reason given"} · ₹{d.amount}</p>
                </div>
                <span className="text-xs font-medium px-2 py-1 rounded-full bg-red-100 text-red-700">{d.status}</span>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

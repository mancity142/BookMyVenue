"use client";

import { useEffect, useState } from "react";
import { useRequireRole } from "@/lib/useRequireRole";
import { logout } from "@/lib/auth";
import api from "@/lib/api";

interface VenueImage {
  id: number;
  image: string;
}

interface Venue {
  id: number;
  name: string;
  city: string;
  venue_type: string;
  price_per_hour: string;
  capacity: number;
  status: "PENDING" | "APPROVED" | "REJECTED";
  images: VenueImage[];
}

interface Booking {
  id: number;
  venue_name: string;
  user_email: string;
  date: string;
  start_time: string;
  end_time: string;
  status: string;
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

export default function OwnerDashboard() {
  const { ready, user } = useRequireRole(["VENUE_OWNER"]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tab, setTab] = useState<"listings" | "bookings" | "new">("listings");
  const [form, setForm] = useState({ name: "", venue_type: "", city: "", price_per_hour: "", capacity: "", latitude: "", longitude: "" });
  const [locating, setLocating] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [uploadingFor, setUploadingFor] = useState<number | null>(null);
  const [refundingId, setRefundingId] = useState<number | null>(null);
  const [approvingRefundId, setApprovingRefundId] = useState<number | null>(null);
  const [denyingRefundId, setDenyingRefundId] = useState<number | null>(null);

  async function refresh() {
    const [v, b] = await Promise.all([api.get("/venues/owner/"), api.get("/bookings/")]);
    setVenues(v.data.results ?? v.data);
    setBookings(b.data.results ?? b.data);
  }

  useEffect(() => {
    if (ready) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  function useMyLocation() {
    if (!navigator.geolocation) {
      alert("Geolocation isn't supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({ ...f, latitude: pos.coords.latitude.toFixed(6), longitude: pos.coords.longitude.toFixed(6) }));
        setLocating(false);
      },
      () => {
        alert("Couldn't get your location — check browser permissions and try again.");
        setLocating(false);
      }
    );
  }

  async function submitVenue(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post("/venues/owner/", {
        ...form,
        capacity: Number(form.capacity),
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
      });
      setForm({ name: "", venue_type: "", city: "", price_per_hour: "", capacity: "", latitude: "", longitude: "" });
      await refresh();
      setTab("listings");
    } catch {
      alert("Could not create the venue — check the fields and try again.");
    }
  }

  async function uploadImage(venueId: number, file: File) {
    setUploadingFor(venueId);
    const formData = new FormData();
    formData.append("image", file);
    try {
      await api.post(`/venues/owner/${venueId}/upload_image/`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      await refresh();
    } catch {
      alert("Image upload failed. Make sure it's a valid image file.");
    } finally {
      setUploadingFor(null);
    }
  }

  async function respond(bookingId: number, action: "accept" | "decline") {
    await api.post(`/bookings/${bookingId}/${action}/`);
    await refresh();
  }

  async function refundBooking(bookingId: number) {
    setRefundingId(bookingId);
    try {
      await api.post(`/payments/checkout/${bookingId}/refund/`);
      await refresh();
      alert("Refund processed successfully.");
    } catch (err: any) {
      if (err?.response?.status === 501) {
        alert("Stripe isn't configured yet on the server. Add STRIPE_SECRET_KEY to backend/.env to enable refunds.");
      } else if (err?.response?.status === 403) {
        alert("You are not permitted to refund this booking.");
      } else {
        alert(err?.response?.data?.detail || "Could not process refund. Please try again.");
      }
    } finally {
      setRefundingId(null);
    }
  }

  async function approveRefund(bookingId: number) {
    setApprovingRefundId(bookingId);
    try {
      await api.post(`/bookings/${bookingId}/approve_refund/`);
      await refresh();
      alert("Refund approved and processed.");
    } catch (err: any) {
      alert(err?.response?.data?.detail || "Could not approve refund. Please try again.");
    } finally {
      setApprovingRefundId(null);
    }
  }

  async function denyRefund(bookingId: number) {
    setDenyingRefundId(bookingId);
    try {
      await api.post(`/bookings/${bookingId}/deny_refund/`);
      await refresh();
      alert("Refund request denied.");
    } catch (err: any) {
      alert(err?.response?.data?.detail || "Could not deny refund request. Please try again.");
    } finally {
      setDenyingRefundId(null);
    }
  }

  async function connectStripe() {
    setConnecting(true);
    try {
      const res = await api.post("/payments/connect/onboard/");
      window.location.href = res.data.url;
    } catch (err: any) {
      if (err?.response?.status === 501) {
        alert("Stripe isn't configured yet on the server. Add STRIPE_SECRET_KEY to backend/.env to enable payouts.");
      } else {
        alert("Couldn't start Stripe onboarding.");
      }
    } finally {
      setConnecting(false);
    }
  }

  if (!ready) return null;

  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const getVenueImageUrl = (imagePath: string) => {
    if (!imagePath) return "";
    if (imagePath.startsWith("http://") || imagePath.startsWith("https://")) {
      return imagePath;
    }
    return `${API_URL}${imagePath.startsWith("/") ? "" : "/"}${imagePath}`;
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex justify-between items-center">
        <h1 className="font-semibold text-slate-900">BookMyVenue <span className="text-orange-500 text-sm font-normal">Owner</span></h1>
        <div className="flex items-center gap-4 text-sm text-slate-500">
          <button onClick={connectStripe} disabled={connecting} className="text-orange-600 hover:underline disabled:opacity-50">
            {connecting ? "Redirecting..." : "Set up payouts"}
          </button>
          <span>{user?.email}</span>
          <button onClick={logout} className="text-slate-500 hover:text-slate-900">Sign out</button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8">
        <div className="flex gap-2 mb-6">
          {(["listings", "bookings", "new"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm rounded-md ${tab === t ? "bg-orange-500 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>
              {t === "listings" ? "My venues" : t === "bookings" ? "Bookings" : "Add venue"}
            </button>
          ))}
        </div>

        {tab === "listings" && (
          <div className="grid gap-4 sm:grid-cols-2">
            {venues.length === 0 && <p className="text-slate-500 text-sm">No venues yet — add your first one.</p>}
            {venues.map((v) => (
              <div key={v.id} className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="flex justify-between items-start">
                  <h3 className="font-medium text-slate-900">{v.name}</h3>
                  <span className={`text-xs font-medium px-2 py-1 rounded-full ${statusColor[v.status]}`}>{v.status}</span>
                </div>
                <p className="text-sm text-slate-500">{v.city} · {v.venue_type}</p>
                <p className="text-sm text-slate-500 mt-1">Up to {v.capacity} guests · ₹{v.price_per_hour}/hr</p>

                {v.images.length > 0 && (
                  <div className="flex gap-2 mt-3 overflow-x-auto">
                    {v.images.map((img) => (
                      <img key={img.id} src={getVenueImageUrl(img.image)} alt={v.name} className="h-16 w-16 object-cover rounded-md border border-slate-200" />
                    ))}
                  </div>
                )}

                <label className="mt-3 block text-xs text-orange-600 hover:underline cursor-pointer">
                  {uploadingFor === v.id ? "Uploading..." : "+ Add photo"}
                  <input type="file" accept="image/*" className="hidden"
                    onChange={(e) => e.target.files?.[0] && uploadImage(v.id, e.target.files[0])} />
                </label>
              </div>
            ))}
          </div>
        )}

        {tab === "bookings" && (
          <div className="space-y-3">
            {bookings.length === 0 && <p className="text-slate-500 text-sm">No bookings yet.</p>}
            {bookings.map((b) => (
              <div key={b.id} className="bg-white border border-slate-200 rounded-lg p-4 flex justify-between items-center">
                <div>
                  <p className="font-medium text-slate-900">{b.venue_name}</p>
                  <p className="text-sm text-slate-500">{b.user_email} · {b.date} · {b.start_time}–{b.end_time}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-medium px-2 py-1 rounded-full ${statusColor[b.status]}`}>{b.status.replace("_", " ")}</span>
                  {b.status === "PENDING" && (
                    <>
                      <button onClick={() => respond(b.id, "accept")} className="text-xs bg-emerald-600 text-white px-2 py-1 rounded-md">Accept</button>
                      <button onClick={() => respond(b.id, "decline")} className="text-xs bg-red-600 text-white px-2 py-1 rounded-md">Decline</button>
                    </>
                  )}
                  {b.status === "REFUND_REQUESTED" && (
                    <>
                      <button onClick={() => approveRefund(b.id)} disabled={approvingRefundId === b.id} className="text-xs bg-red-600 text-white px-2 py-1 rounded-md">
                        {approvingRefundId === b.id ? "Approving..." : "Approve refund"}
                      </button>
                      <button onClick={() => denyRefund(b.id)} disabled={denyingRefundId === b.id} className="text-xs bg-slate-500 text-white px-2 py-1 rounded-md">
                        {denyingRefundId === b.id ? "Denying..." : "Deny"}
                      </button>
                    </>
                  )}
                  {b.status === "CONFIRMED" && (
                    <span className="text-xs bg-emerald-100 text-emerald-700 px-3 py-1 rounded-md">Paid</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "new" && (
          <form onSubmit={submitVenue} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 max-w-md">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Venue name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Venue type</label>
              <input required placeholder="banquet_hall, conference_room..." value={form.venue_type} onChange={(e) => setForm({ ...form, venue_type: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">City</label>
              <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Price/hour</label>
                <input required type="number" value={form.price_per_hour} onChange={(e) => setForm({ ...form, price_per_hour: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Capacity</label>
                <input required type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700">Location (for "near me" search)</label>
                <button type="button" onClick={useMyLocation} disabled={locating} className="text-xs text-orange-600 hover:underline disabled:opacity-50">
                  {locating ? "Locating..." : "Use my current location"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <input type="number" step="any" placeholder="Latitude" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                <input type="number" step="any" placeholder="Longitude" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <button type="submit" className="w-full bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium py-2 rounded-md">
              Submit for approval
            </button>
          </form>
        )}
      </main>
    </div>
  );
}

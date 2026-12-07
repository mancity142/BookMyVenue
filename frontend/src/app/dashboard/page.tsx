"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  images: VenueImage[];
  distance_km?: number;
}

interface Booking {
  id: number;
  venue_name: string;
  venue_price_per_hour: string;
  date: string;
  start_time: string;
  end_time: string;
  status: string;
}

const statusColor: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  AWAITING_PAYMENT: "bg-blue-100 text-blue-700",
  CONFIRMED: "bg-emerald-100 text-emerald-700",
  DECLINED: "bg-red-100 text-red-700",
  CANCELLED: "bg-slate-100 text-slate-600",
  REFUNDED: "bg-slate-100 text-slate-600",
};

export default function UserDashboard() {
  const { ready, user } = useRequireRole(["USER"]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tab, setTab] = useState<"browse" | "bookings">("browse");
  const [locating, setLocating] = useState(false);
  const [nearMeActive, setNearMeActive] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [payingId, setPayingId] = useState<number | null>(null);
  const [requestingRefundId, setRequestingRefundId] = useState<number | null>(null);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingVenueId, setBookingVenueId] = useState<number | null>(null);
  const [bookingDate, setBookingDate] = useState("");
  const [filterVenueType, setFilterVenueType] = useState("");
  const [filterMinPrice, setFilterMinPrice] = useState("");
  const [filterMaxPrice, setFilterMaxPrice] = useState("");
  const [filterMinCapacity, setFilterMinCapacity] = useState("");
  const [filterMaxCapacity, setFilterMaxCapacity] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [venueTypes, setVenueTypes] = useState<string[]>([]);
  const [filtersApplied, setFiltersApplied] = useState(false);
  const [filterError, setFilterError] = useState("");
  const router = useRouter();
  const searchParams = useSearchParams();
  const [bookingStart, setBookingStart] = useState("10:00");
  const [bookingEnd, setBookingEnd] = useState("12:00");
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const getVenueImageUrl = (imagePath: string) => {
    if (!imagePath) return "";
    if (imagePath.startsWith("http://") || imagePath.startsWith("https://")) {
      return imagePath;
    }
    return `${API_URL}${imagePath.startsWith("/") ? "" : "/"}${imagePath}`;
  };

  async function loadAllVenues(params: Record<string, string | number | undefined> = {}) {
    const res = await api.get("/venues/public/", { params });
    setVenues(res.data.results ?? res.data);
    setNearMeActive(false);
  }

  async function loadVenueTypes() {
    try {
      const res = await api.get("/venues/public/types/");
      setVenueTypes(res.data);
    } catch {
      setVenueTypes([]);
    }
  }

  function buildVenueFilters() {
    const filters: Record<string, string | number> = {};
    if (filterVenueType) filters.venue_type = filterVenueType;

    const minPrice = filterMinPrice.trim();
    if (minPrice !== "" && !Number.isNaN(Number(minPrice))) {
      filters.min_price = Number(minPrice);
    }

    const maxPrice = filterMaxPrice.trim();
    if (maxPrice !== "" && !Number.isNaN(Number(maxPrice))) {
      filters.max_price = Number(maxPrice);
    }

    const minCapacity = filterMinCapacity.trim();
    if (minCapacity !== "" && !Number.isNaN(Number(minCapacity))) {
      filters.min_capacity = Number(minCapacity);
    }

    const maxCapacity = filterMaxCapacity.trim();
    if (maxCapacity !== "" && !Number.isNaN(Number(maxCapacity))) {
      filters.max_capacity = Number(maxCapacity);
    }

    if (filterDate) filters.date = filterDate;
    return filters;
  }

  async function applyFilters() {
    const filters = buildVenueFilters();
    if (Object.keys(filters).length === 0) {
      setFilterError("Enter at least one filter value before applying.");
      return;
    }
    setFilterError("");
    await loadAllVenues(filters);
    setFiltersApplied(true);
  }

  async function clearFilters() {
    setFilterVenueType("");
    setFilterMinPrice("");
    setFilterMaxPrice("");
    setFilterMinCapacity("");
    setFilterMaxCapacity("");
    setFilterDate("");
    setFilterError("");
    await loadAllVenues();
    setFiltersApplied(true);
  }

  async function loadBookings() {
    const res = await api.get("/bookings/");
    setBookings(res.data.results ?? res.data);
  }

  useEffect(() => {
    if (!ready) return;
    loadBookings();
    loadVenueTypes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const paymentStatus = searchParams.get("payment");
    const paymentBookingId = searchParams.get("booking_id");

    async function confirmPayment() {
      if (!paymentBookingId) {
        loadBookings();
        router.replace("/dashboard", { scroll: false });
        return;
      }

      try {
        await api.post(`/payments/checkout/${paymentBookingId}/verify/`);
      } catch {
        // ignore failures; the webhook may still process the payment
      } finally {
        loadBookings();
        router.replace("/dashboard", { scroll: false });
      }
    }

    if (paymentStatus === "success") {
      void confirmPayment();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, searchParams]);

  function searchNearMe() {
    if (!navigator.geolocation) {
      setLocationError("Geolocation isn't supported in this browser.");
      return;
    }
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await api.get("/venues/public/nearby/", {
            params: { lat: pos.coords.latitude, lng: pos.coords.longitude, radius_km: 25 },
          });
          setVenues(res.data.results ?? res.data);
          setNearMeActive(true);
        } catch {
          setLocationError("Couldn't load nearby venues. Try again.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocationError("Location permission denied — enable it in your browser to search nearby.");
        setLocating(false);
      }
    );
  }

  function bookVenue(venueId: number) {
    setBookingVenueId(venueId);
    setBookingDate("");
    setBookingStart("10:00");
    setBookingEnd("12:00");
    setBookingError("");
    setBookingModalOpen(true);
  }

  async function confirmBooking() {
    if (!bookingVenueId || !bookingDate) return;
    setBookingLoading(true);
    setBookingError("");
    try {
      await api.post("/bookings/", { venue: bookingVenueId, date: bookingDate, start_time: `${bookingStart}:00`, end_time: `${bookingEnd}:00` });
      await loadBookings();
      setTab("bookings");
      setBookingModalOpen(false);
    } catch (err: any) {
      setBookingError("Could not book that slot — it may already be taken.");
    } finally {
      setBookingLoading(false);
    }
  }

  // ⚡ UPDATED: Calls Next.js Checkout API route to initiate Stripe Checkout
  async function payForBooking(booking: Booking) {
    setPayingId(booking.id);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: booking.id,
          venueName: booking.venue_name,
          amount: parseFloat(booking.venue_price_per_hour) || 10000,
        }),
      });

      const data = await response.json();

      if (data.url) {
        window.location.href = data.url; // Redirects user directly to Stripe
      } else {
        alert(`Payment error: ${data.error || "Could not start checkout"}`);
      }
    } catch (err: any) {
      alert("Couldn't start checkout. Please check your connection and try again.");
    } finally {
      setPayingId(null);
    }
  }

  async function cancelBooking(bookingId: number) {
    setPayingId(bookingId);
    try {
      await api.post(`/bookings/${bookingId}/cancel/`);
      await loadBookings();
    } catch (err: any) {
      alert(err?.response?.data?.detail || "Could not cancel the booking. Please try again.");
    } finally {
      setPayingId(null);
    }
  }

  async function requestRefund(bookingId: number) {
    setRequestingRefundId(bookingId);
    try {
      await api.post(`/bookings/${bookingId}/request_refund/`);
      await loadBookings();
      alert("Refund request submitted. The owner will review it.");
    } catch (err: any) {
      alert(err?.response?.data?.detail || "Could not submit refund request. Please try again.");
    } finally {
      setRequestingRefundId(null);
    }
  }

  if (!ready) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex justify-between items-center">
        <h1 className="font-semibold text-slate-900">BookMyVenue</h1>
        <div className="flex items-center gap-4 text-sm text-slate-500">
          <span>{user?.email}</span>
          <button onClick={logout} className="text-slate-500 hover:text-slate-900">Sign out</button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8">
        <div className="flex gap-2 mb-4">
          <button onClick={() => setTab("browse")} className={`px-4 py-2 text-sm rounded-md ${tab === "browse" ? "bg-teal-600 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>
            Browse venues
          </button>
          <button onClick={() => setTab("bookings")} className={`px-4 py-2 text-sm rounded-md ${tab === "bookings" ? "bg-teal-600 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>
            My bookings
          </button>
        </div>

        {tab === "browse" && (
          <>
            <div className="flex items-center gap-3 mb-6">
              <button onClick={searchNearMe} disabled={locating}
                className="text-sm bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 px-3 py-1.5 rounded-md flex items-center gap-1.5">
                📍 {locating ? "Finding your location..." : "Search near me"}
              </button>
              {nearMeActive && (
                <button onClick={() => loadAllVenues()} className="text-sm text-teal-600 hover:underline">Clear (show all)</button>
              )}
              {locationError && <span className="text-sm text-red-600">{locationError}</span>}
            </div>

            <div className="grid gap-4 mb-6 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <h2 className="text-sm font-semibold text-slate-900">Filter venues</h2>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                  <div className="space-y-3 rounded-2xl bg-slate-50 p-4 shadow-sm">
                    <label className="block text-sm font-medium text-slate-700">Type</label>
                    <select
                      value={filterVenueType}
                      onChange={(e) => setFilterVenueType(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                    >
                      <option value="">All types</option>
                      {venueTypes.map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-3 rounded-2xl bg-slate-50 p-4 shadow-sm">
                    <label className="block text-sm font-medium text-slate-700">Date</label>
                    <input
                      type="date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                    />
                  </div>

                  <div className="space-y-3 rounded-2xl bg-slate-50 p-4 shadow-sm">
                    <label className="block text-sm font-medium text-slate-700">Min price</label>
                    <input
                      type="number"
                      min="0"
                      value={filterMinPrice}
                      onChange={(e) => setFilterMinPrice(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                    />
                  </div>

                  <div className="space-y-3 rounded-2xl bg-slate-50 p-4 shadow-sm">
                    <label className="block text-sm font-medium text-slate-700">Max price</label>
                    <input
                      type="number"
                      min="0"
                      value={filterMaxPrice}
                      onChange={(e) => setFilterMaxPrice(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                    />
                  </div>

                  <div className="space-y-3 rounded-2xl bg-slate-50 p-4 shadow-sm">
                    <label className="block text-sm font-medium text-slate-700">Min capacity</label>
                    <input
                      type="number"
                      min="0"
                      value={filterMinCapacity}
                      onChange={(e) => setFilterMinCapacity(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                    />
                  </div>

                  <div className="space-y-3 rounded-2xl bg-slate-50 p-4 shadow-sm">
                    <label className="block text-sm font-medium text-slate-700">Max capacity</label>
                    <input
                      type="number"
                      min="0"
                      value={filterMaxCapacity}
                      onChange={(e) => setFilterMaxCapacity(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                    />
                  </div>
                </div>

                <div className="flex gap-2 pt-3">
                  <button
                    onClick={applyFilters}
                    className="flex-1 rounded-md bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700"
                  >
                    Apply
                  </button>
                  <button
                    onClick={clearFilters}
                    className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Clear filters
                  </button>
                </div>
                {filterError && <p className="text-sm text-red-600 pt-2">{filterError}</p>}
              </div>
            </div>

            {(!filtersApplied && !nearMeActive) ? (
              <p className="text-slate-500 text-sm">
                Enter one or more filter values and click Apply to see matching venues with photos.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {venues.length === 0 ? (
                  <p className="text-slate-500 text-sm">
                    {nearMeActive ? "No approved venues within 25km." : "No approved venues yet — check back soon."}
                  </p>
                ) : (
                  venues.map((v) => (
                    <div key={v.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
                      <div className="h-72 overflow-hidden bg-slate-100">
                        {v.images?.[0]?.image ? (
                          <img
                            src={getVenueImageUrl(v.images[0].image)}
                            alt={v.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-slate-400">
                            No photo available
                          </div>
                        )}
                      </div>
                      <div className="p-4">
                        <div className="flex justify-between items-start gap-3">
                          <div>
                            <h3 className="font-semibold text-slate-900">{v.name}</h3>
                            <p className="text-sm text-slate-500 mt-1">{v.city} · {v.venue_type}</p>
                          </div>
                          {v.distance_km !== undefined && (
                            <span className="text-xs font-medium px-2 py-1 rounded-full bg-teal-50 text-teal-700">{v.distance_km} km away</span>
                          )}
                        </div>
                        <div className="mt-4 grid gap-2 sm:grid-cols-2">
                          <div className="rounded-md bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">
                            ₹{v.price_per_hour}/hr
                          </div>
                          <div className="rounded-md bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">
                            Up to {v.capacity} guests
                          </div>
                        </div>
                        <button onClick={() => bookVenue(v.id)} className="mt-4 w-full bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium py-2 rounded-md">
                          Book this venue
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}

        {tab === "bookings" && (
          <div className="space-y-3">
            {bookings.length === 0 && <p className="text-slate-500 text-sm">No bookings yet.</p>}
            {bookings.map((b) => (
              <div key={b.id} className="bg-white border border-slate-200 rounded-lg p-4 flex justify-between items-center">
                <div>
                  <p className="font-medium text-slate-900">{b.venue_name}</p>
                  <p className="text-sm text-slate-500">{b.date} · {b.start_time}–{b.end_time} · ₹{b.venue_price_per_hour}/hr</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-medium px-2 py-1 rounded-full ${statusColor[b.status]}`}>{b.status.replace("_", " ")}</span>
                  {b.status === "AWAITING_PAYMENT" && (
                    <>
                      <button onClick={() => payForBooking(b)} disabled={payingId === b.id}
                        className="text-xs bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white px-3 py-1.5 rounded-md">
                        {payingId === b.id ? "Redirecting..." : "Pay now"}
                      </button>
                      <button onClick={() => cancelBooking(b.id)} disabled={payingId === b.id}
                        className="text-xs bg-slate-500 hover:bg-slate-600 disabled:opacity-50 text-white px-3 py-1.5 rounded-md">
                        {payingId === b.id ? "Processing..." : "Cancel"}
                      </button>
                    </>
                  )}
                  {b.status === "PENDING" && (
                    <button onClick={() => cancelBooking(b.id)} disabled={payingId === b.id}
                      className="text-xs bg-slate-500 hover:bg-slate-600 disabled:opacity-50 text-white px-3 py-1.5 rounded-md">
                      {payingId === b.id ? "Processing..." : "Cancel"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {bookingModalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 w-full max-w-sm">
            <h3 className="font-medium text-slate-900 mb-2">Book venue</h3>
            <label className="block text-sm text-slate-700">Date</label>
            <input type="date" value={bookingDate} onChange={(e) => setBookingDate(e.target.value)} className="w-full rounded-md border px-3 py-2 mb-2" />
            <label className="block text-sm text-slate-700">Start time</label>
            <input type="time" value={bookingStart} onChange={(e) => setBookingStart(e.target.value)} className="w-full rounded-md border px-3 py-2 mb-2" />
            <label className="block text-sm text-slate-700">End time</label>
            <input type="time" value={bookingEnd} onChange={(e) => setBookingEnd(e.target.value)} className="w-full rounded-md border px-3 py-2 mb-3" />
            {bookingError && <p className="text-sm text-red-600 mb-2">{bookingError}</p>}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setBookingModalOpen(false)} className="px-3 py-1.5 rounded-md bg-white border">Cancel</button>
              <button onClick={confirmBooking} disabled={bookingLoading} className="px-3 py-1.5 rounded-md bg-teal-600 text-white">
                {bookingLoading ? "Booking..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
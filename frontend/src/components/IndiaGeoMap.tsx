import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { Navigation, Layers } from "lucide-react";

export interface GeoBorrowerPin {
  case_id: string;
  loan_account_number: string;
  borrower_name: string;
  city: string;
  state: string;
  pin_code: string;
  overdue_amount: number;
  emi_amount: number;
  dpd_days: number;
  missed_emis: number;
  is_default: boolean;
  risk_score: number;
  risk_tier: string;
  status: string;
  recommended_channel: string;
  sentiment_label: string;
  latitude: number;
  longitude: number;
  coord_source: string;
}

export interface GeoVisitPin {
  id: string;
  actor_name: string;
  location_label: string;
  latitude: number | null;
  longitude: number | null;
  note_text: string;
  created_at: string;
}

type FilterMode = "all" | "high_default" | "gps_visits" | "paid";

const QUICK_VIEWS: { label: string; center: [number, number]; zoom: number }[] = [
  { label: "All India", center: [21.15, 79.09], zoom: 5 },
  { label: "Mumbai / Pune", center: [18.85, 73.3], zoom: 8 },
  { label: "Bengaluru", center: [12.97, 77.59], zoom: 10 },
  { label: "Delhi NCR", center: [28.58, 77.2], zoom: 10 },
  { label: "Hyderabad", center: [17.39, 78.48], zoom: 11 },
  { label: "Chennai", center: [13.06, 80.25], zoom: 11 },
];

export function IndiaGeoMap({
  borrowers = [],
  visits = [],
  onOpenCase,
}: {
  borrowers?: GeoBorrowerPin[];
  visits?: GeoVisitPin[];
  onOpenCase?: (caseId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [filter, setFilter] = useState<FilterMode>("all");

  // Initialize Leaflet + OpenStreetMap once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [21.15, 79.09],
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Re-plot markers whenever data or filter changes
  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();

    if (filter !== "gps_visits") {
      const filteredBorrowers = borrowers.filter((b) => {
        if (filter === "high_default") return b.risk_tier === "high" || b.is_default;
        if (filter === "paid") return b.status === "paid";
        return true;
      });

      filteredBorrowers.forEach((b) => {
        const fillColor =
          b.status === "paid"
            ? "#10b981"
            : b.is_default || b.risk_tier === "high"
              ? "#f43f5e"
              : b.risk_tier === "medium"
                ? "#f59e0b"
                : "#38bdf8";

        const marker = L.circleMarker([b.latitude, b.longitude], {
          radius: b.is_default ? 10 : 8,
          color: "#0f172a",
          weight: 2,
          fillColor,
          fillOpacity: 0.9,
        });

        const popupEl = document.createElement("div");
        popupEl.style.fontFamily = "Inter, sans-serif";
        popupEl.style.minWidth = "210px";
        popupEl.innerHTML = `
          <div style="font-weight:800;font-size:13px;color:#0f172a">${b.borrower_name}</div>
          <div style="font-size:11px;color:#475569;margin-bottom:6px">${b.loan_account_number} · ${b.city}, ${b.state} (${b.pin_code})</div>
          <div style="font-size:12px;line-height:1.5">
            <div><strong>Overdue:</strong> ₹${b.overdue_amount.toLocaleString("en-IN")} (EMI ₹${b.emi_amount.toLocaleString("en-IN")})</div>
            <div><strong>DPD:</strong> ${b.dpd_days}d · <strong>Missed EMIs:</strong> ${b.missed_emis} ${b.is_default ? "<span style='color:#be123c;font-weight:800'>[DEFAULT]</span>" : ""}</div>
            <div><strong>Risk:</strong> ${b.risk_score}/100 · <strong>Mood:</strong> ${b.sentiment_label}</div>
            <div><strong>Channel:</strong> ${b.recommended_channel} · <strong>Status:</strong> ${b.status}</div>
          </div>
        `;

        if (onOpenCase) {
          const btn = document.createElement("button");
          btn.textContent = "Open Borrower Case →";
          btn.style.cssText =
            "margin-top:8px;width:100%;padding:6px 10px;border:2px solid #0f172a;border-radius:8px;background:#bef264;color:#0f172a;font-weight:800;font-size:11px;cursor:pointer;";
          btn.onclick = () => onOpenCase(b.case_id);
          popupEl.appendChild(btn);
        }

        marker.bindPopup(popupEl);
        marker.addTo(group);
      });
    }

    if (filter === "all" || filter === "gps_visits") {
      visits.forEach((v) => {
        if (v.latitude == null || v.longitude == null) return;
        const pin = L.circleMarker([v.latitude, v.longitude], {
          radius: 6,
          color: "#0f172a",
          weight: 2,
          fillColor: "#fde047",
          fillOpacity: 1,
        });
        pin.bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;max-width:220px">` +
            `<div style="font-weight:800">GPS Field Visit · ${v.actor_name}</div>` +
            `<div style="color:#475569;font-size:11px">${v.location_label || "Verified GPS"} · ${new Date(v.created_at).toLocaleString()}</div>` +
            `<div style="margin-top:4px">${v.note_text || ""}</div>` +
            `<div style="margin-top:4px;font-size:10px;color:#b91c1c;font-weight:700">${v.latitude}, ${v.longitude}</div>` +
            `</div>`
        );
        pin.addTo(group);
      });
    }
  }, [borrowers, visits, filter, onOpenCase]);

  return (
    <div className="nb-card p-4 bg-[#fffdf7] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 flex items-center gap-1.5">
            <Navigation className="w-4 h-4 text-rose-600" />
            Live OpenStreetMap — Loan Accounts &amp; Field GPS Pins ({borrowers.length})
          </h3>
          <p className="text-[11px] font-medium text-slate-600">
            Interactive OpenStreetMap via Leaflet: pan, zoom, and click any borrower or GPS check-in marker.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {(
            [
              ["all", "All Loans"],
              ["high_default", "High Risk / Default"],
              ["gps_visits", "GPS Field Visits"],
              ["paid", "Paid"],
            ] as [FilterMode, string][]
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-2.5 py-1 nb-btn cursor-pointer ${
                filter === k ? "bg-lime-300 text-slate-950" : "bg-white text-slate-700"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Quick City Zoom Bar */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-bold text-slate-600 inline-flex items-center gap-1 mr-1">
          <Layers className="w-3.5 h-3.5" /> Zoom:
        </span>
        {QUICK_VIEWS.map((qv) => (
          <button
            key={qv.label}
            type="button"
            onClick={() => mapRef.current?.setView(qv.center, qv.zoom, { animate: true })}
            className="px-2 py-0.5 rounded-md border border-slate-950 bg-white hover:bg-amber-100 font-bold cursor-pointer"
          >
            {qv.label}
          </button>
        ))}
      </div>

      {/* Real Leaflet Map Container */}
      <div
        ref={containerRef}
        className="w-full h-[380px] rounded-xl border-2 border-slate-950 overflow-hidden z-0"
      />

      {/* Legend */}
      <div className="flex flex-wrap gap-3 text-[11px] font-bold text-slate-800">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-rose-500 border border-slate-950 inline-block" /> High Risk / Default
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-amber-500 border border-slate-950 inline-block" /> Medium Risk
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-sky-400 border border-slate-950 inline-block" /> Low Risk (Self-Cure)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-emerald-500 border border-slate-950 inline-block" /> Paid
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-yellow-300 border border-slate-950 inline-block" /> Agent GPS Visit Check-in
        </span>
      </div>
    </div>
  );
}

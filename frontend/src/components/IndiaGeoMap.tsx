import React, { useState } from "react";
import { MapPin, Navigation } from "lucide-react";

export interface GeoCityPoint {
  city: string;
  state: string;
  mood: string;
  avg_score: number;
  case_count: number;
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

// Reference coordinates for Indian cities so city sentiment points plot accurately offline
const CITY_COORDS: Record<string, [number, number]> = {
  Mumbai: [19.076, 72.8777],
  Pune: [18.5204, 73.8567],
  Bengaluru: [12.9716, 77.5946],
  Mysuru: [12.2958, 76.6394],
  Chennai: [13.0827, 80.2707],
  Coimbatore: [11.0168, 76.9558],
  Hyderabad: [17.385, 78.4867],
  "New Delhi": [28.6139, 77.209],
  Gurugram: [28.4595, 77.0266],
  Noida: [28.5355, 77.391],
  Ahmedabad: [23.0225, 72.5714],
  Surat: [21.1702, 72.8311],
  Ludhiana: [30.901, 75.8573],
  Kochi: [9.9312, 76.2673],
};

// Equirectangular projection tuned to India bounding box: lat 7..36, lng 68..97
const LAT_MIN = 7.0;
const LAT_MAX = 36.5;
const LNG_MIN = 68.0;
const LNG_MAX = 96.5;
const W = 440;
const H = 480;

function project(lat: number, lng: number): [number, number] {
  const x = ((lng - LNG_MIN) / (LNG_MAX - LNG_MIN)) * (W - 60) + 30;
  const y = ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * (H - 50) + 25;
  return [x, y];
}

// Simplified crisp India silhouette polygon in (lat, lng) converted via project()
const INDIA_OUTLINE_LATLNG: [number, number][] = [
  [35.5, 74.5], [34.5, 77.8], [32.3, 79.0], [30.5, 79.8], [28.8, 81.0],
  [27.5, 88.2], [28.2, 95.5], [26.8, 96.0], [23.5, 93.2], [22.0, 92.6],
  [24.0, 89.8], [21.8, 88.5], [20.2, 86.6], [17.6, 83.2], [15.5, 80.2],
  [13.0, 80.3], [10.3, 79.9], [8.1, 77.5], [9.9, 76.2], [12.9, 74.8],
  [15.4, 73.8], [19.0, 72.8], [21.0, 72.6], [20.8, 70.4], [22.5, 69.0],
  [23.8, 68.4], [24.7, 71.0], [27.0, 69.5], [29.5, 73.5], [32.4, 74.5],
];

const INDIA_PATH =
  INDIA_OUTLINE_LATLNG.map(([lat, lng], i) => {
    const [x, y] = project(lat, lng);
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ") + " Z";

export function IndiaGeoMap({
  cities,
  visits,
}: {
  cities?: GeoCityPoint[];
  visits?: GeoVisitPin[];
}) {
  const [hovered, setHovered] = useState<string>("");

  return (
    <div className="nb-card p-4 bg-[#fffdf7]">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 flex items-center gap-1.5">
            <Navigation className="w-4 h-4 text-rose-600" />
            Live India Geo-Map (City Mood &amp; GPS Field Pins)
          </h3>
          <p className="text-[11px] font-medium text-slate-600">
            Zero-dependency offline-ready vector projection of city repayment moods &amp; GPS-verified check-ins.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-[10px] font-bold">
          <span className="nb-pill bg-emerald-300 px-2 py-0.5">Positive Mood</span>
          <span className="nb-pill bg-slate-200 px-2 py-0.5">Neutral</span>
          <span className="nb-pill bg-rose-300 px-2 py-0.5">Negative Mood</span>
          <span className="nb-pill bg-amber-300 px-2 py-0.5">GPS Visit Pin</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
        <div className="md:col-span-3 flex justify-center bg-[#f6f4ee] border-2 border-slate-950 rounded-xl p-2">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[360px] h-auto">
            {/* Subtle grid lines */}
            {[100, 200, 300, 400].map((y) => (
              <line key={`h-${y}`} x1={0} y1={y} x2={W} y2={y} stroke="#cbd5e1" strokeDasharray="3 3" />
            ))}
            {[100, 200, 300].map((x) => (
              <line key={`v-${x}`} x1={x} y1={0} x2={x} y2={H} stroke="#cbd5e1" strokeDasharray="3 3" />
            ))}

            {/* India outline */}
            <path d={INDIA_PATH} fill="#fffef7" stroke="#0f172a" strokeWidth={2.5} strokeLinejoin="round" />

            {/* City sentiment bubbles */}
            {(cities || []).map((c) => {
              const coords = CITY_COORDS[c.city];
              if (!coords) return null;
              const [cx, cy] = project(coords[0], coords[1]);
              const fill =
                c.mood === "positive" ? "#6ee7b7" : c.mood === "negative" ? "#fda4af" : "#cbd5e1";
              return (
                <g
                  key={`${c.city}-${c.state}`}
                  onMouseEnter={() =>
                    setHovered(`${c.city}, ${c.state} · Mood: ${c.mood.toUpperCase()} (${c.avg_score}) · ${c.case_count} cases`)
                  }
                  className="cursor-pointer"
                >
                  <circle cx={cx} cy={cy} r={10 + Math.min(8, c.case_count * 2)} fill={fill} stroke="#0f172a" strokeWidth={2} />
                  <text x={cx + 12} y={cy + 3} fontSize="10" fontWeight="800" fill="#0f172a">
                    {c.city}
                  </text>
                </g>
              );
            })}

            {/* Live GPS field visit pins */}
            {(visits || []).map((v) => {
              if (v.latitude == null || v.longitude == null) return null;
              const [vx, vy] = project(v.latitude, v.longitude);
              return (
                <g
                  key={v.id}
                  onMouseEnter={() =>
                    setHovered(`GPS Check-in: ${v.actor_name} @ ${v.location_label || "Field"} (${v.latitude}, ${v.longitude})`)
                  }
                  className="cursor-pointer"
                >
                  <circle cx={vx} cy={vy} r={5.5} fill="#fde047" stroke="#0f172a" strokeWidth={2} />
                </g>
              );
            })}
          </svg>
        </div>

        <div className="md:col-span-2 space-y-2.5 text-xs">
          <div className="nb-card-sm p-3 bg-amber-100 font-bold text-slate-950 min-h-[56px] flex items-center gap-2">
            <MapPin className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{hovered || "Hover over any city bubble or GPS pin on the map to inspect details."}</span>
          </div>
          <div className="text-[11px] font-medium text-slate-600 space-y-1">
            <p>• <strong>City Bubbles:</strong> Size reflects case volume; color shows borrower repayment mood.</p>
            <p>• <strong>Yellow Pins:</strong> Real latitude/longitude stamps captured from field agent check-ins.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

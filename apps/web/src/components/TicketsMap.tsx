"use client";

import { useEffect, useRef } from "react";

export interface MapPoint {
  n: number;
  lat: number;
  lng: number;
  title: string;
  detail: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Leaflet = any;

const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

let loading: Promise<Leaflet> | null = null;
function loadLeaflet(): Promise<Leaflet> {
  const w = window as unknown as { L?: Leaflet };
  if (w.L) return Promise.resolve(w.L);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = LEAFLET_CSS;
      document.head.appendChild(css);
    }
    const s = document.createElement("script");
    s.src = LEAFLET_JS;
    s.onload = () => resolve((window as unknown as { L: Leaflet }).L);
    s.onerror = () => {
      loading = null;
      reject(new Error("No se pudo cargar el mapa"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Mapa (OpenStreetMap) con un punto numerado por cada boleto cobrado. */
export function TicketsMap({ points }: { points: MapPoint[] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: Leaflet;
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !ref.current) return;
        map = L.map(ref.current, { scrollWheelZoom: false });
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "© OpenStreetMap",
        }).addTo(map);

        const bounds: [number, number][] = [];
        for (const p of points) {
          const icon = L.divIcon({
            className: "",
            iconSize: [26, 26],
            iconAnchor: [13, 13],
            html: `<div style="width:26px;height:26px;border-radius:9999px;background:#0f8a7d;color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);font:700 11px/22px system-ui;text-align:center">${p.n}</div>`,
          });
          L.marker([p.lat, p.lng], { icon })
            .addTo(map)
            .bindPopup(`<strong>${esc(p.title)}</strong><br>${esc(p.detail)}`);
          bounds.push([p.lat, p.lng]);
        }
        if (bounds.length === 1) map.setView(bounds[0], 16);
        else map.fitBounds(bounds, { padding: [30, 30], maxZoom: 17 });
      })
      .catch(() => {
        if (ref.current) ref.current.textContent = "No se pudo cargar el mapa (revisa la conexión).";
      });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [points]);

  return <div ref={ref} className="h-80 w-full overflow-hidden rounded-xl bg-slate-100 text-sm text-slate-500 sm:h-96" />;
}

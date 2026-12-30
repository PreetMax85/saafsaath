"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import type { Map as MapT, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { faceSvg } from "@/lib/art";
import { BRAND } from "@/lib/brand";
import { groundFor } from "./avatar";

export type Pin = { id: string; lat: number; lng: number; type: "live" | "drive" | "spot" | "hazard" | "place"; label: string; count?: number; tag?: string; face?: string | null; name?: string };
type Props = {
  pins?: Pin[]; selected?: string | null; onSelect?: (id: string) => void;
  /** With onPick the map becomes a location picker: drag the map under a fixed pin. */
  onPick?: (p: { lat: number; lng: number }) => void;
  center?: { lat: number; lng: number }; zoom?: number; className?: string; fit?: boolean;
  /** Fills the screen behind a sheet: no page scroll to protect, and the page shows its own credit and buttons. */
  full?: boolean; you?: { lat: number; lng: number } | null;
};

/** Zoomed in this far, every place gets its own pin. */
const CLOSE = 15;

/** Room for the header above, and for the sheet below (phones) or beside (wider screens). */
const padding = (full: boolean) => !full ? { top: 90, bottom: 40, left: 70, right: 70 }
  : innerWidth >= 640 ? { top: 130, bottom: 60, left: 490, right: 70 } : { top: 130, bottom: 350, left: 70, right: 70 };

export function MapView({ pins = [], selected, onSelect, onPick, center = BRAND.center, zoom = 11.5, className = "", fit, full, you }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapT | null>(null);
  const markers = useRef<Marker[]>([]);
  const fitted = useRef("");
  const cb = useRef({ onSelect, onPick });
  const latest = useRef(pins);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [locError, setLocError] = useState("");
  const [zoomed, setZoomed] = useState(0);
  useEffect(() => { cb.current = { onSelect, onPick }; latest.current = pins; });

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const gl = await import("maplibre-gl");
        if (dead || !box.current) return;
        gl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
        const m = new gl.Map({
          container: box.current, style: "https://tiles.openfreemap.org/styles/liberty",
          center: [center.lng, center.lat], zoom, attributionControl: full ? false : { compact: true }, dragRotate: false, pitchWithRotate: false,
          cooperativeGestures: !cb.current.onPick && !full,
        });
        m.touchZoomRotate.disableRotation();
        if (!full) m.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
        m.once("load", () => {
          setState("ready");
          // On a phone the open credit covers pins, so start with it folded behind its "i" button.
          const credit = box.current?.querySelector(".maplibregl-ctrl-attrib");
          if (m.getContainer().clientWidth < 640) { credit?.classList.remove("maplibregl-compact-show"); credit?.removeAttribute("open"); }
        });
        m.on("error", () => setState((s) => (s === "loading" ? "failed" : s)));
        m.on("moveend", () => { const c = m.getCenter(); cb.current.onPick?.({ lat: c.lat, lng: c.lng }); });
        // Which pins overlap depends on the zoom.
        m.on("zoomend", () => setZoomed(Math.round(m.getZoom() * 4)));
        map.current = m;
      } catch { setState("failed"); }
    })();
    return () => { dead = true; map.current?.remove(); map.current = null; };
    // The map is created once; later changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state !== "ready") return;
    let dead = false;
    (async () => {
      const gl = await import("maplibre-gl");
      const m = map.current;
      if (dead || !m) return;
      markers.current.forEach((x) => x.remove());
      const phone = m.getContainer().clientWidth < 640;
      const at = new Map(pins.map((p) => [p.id, m.project([p.lng, p.lat])]));
      // On a phone, places that would cover each other become one circle with a number. Close in, they separate.
      const groups: Pin[][] = [];
      for (const p of [...pins].sort((a, b) => Number(b.type === "live") - Number(a.type === "live"))) {
        const g = phone && cb.current.onSelect && p.id !== selected && m.getZoom() < CLOSE - 0.5
          ? groups.find(([o]) => o.id !== selected && at.get(o.id)!.dist(at.get(p.id)!) < 46) : undefined;
        if (g) g.push(p); else groups.push([p]);
      }
      const tags = groups.length <= (phone ? 10 : 30);
      const stacked = new Map<string, number>();
      markers.current = groups.map((g) => {
        const [p] = g;
        const el = document.createElement(cb.current.onSelect ? "button" : "div");
        el.className = "pin-hit";
        const pin = document.createElement("div");
        if (g.length > 1) {
          el.setAttribute("aria-label", `${g.length} places close together. Zoom in`);
          pin.className = `pin-many ${g.some((x) => x.type === "live") ? "pin-now" : ""}`;
          pin.textContent = String(g.length);
          el.onclick = () => {
            const b = new gl.LngLatBounds();
            g.forEach((x) => b.extend([x.lng, x.lat]));
            m.fitBounds(b, { padding: padding(!!full), maxZoom: CLOSE, animate: false });
          };
          el.append(pin);
          return new gl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(m);
        }
        el.setAttribute("aria-label", p.label);
        el.title = p.label;
        const small = p.type === "spot" || p.type === "hazard";
        // MapLibre positions the outer element with a transform, so the pin is styled on an inner one.
        if (p.tag !== undefined) {
          pin.className = `pin-tag ${p.type === "live" ? "pin-now" : ""} ${p.id === selected ? "pin-on" : ""}`;
          // Only our own drawings go in as markup. Names are added as text.
          if (p.face) pin.innerHTML = faceSvg(p.face, 34);
          else { const i = document.createElement("i"); i.style.background = groundFor(p.name ?? ""); i.textContent = [...(p.name ?? "?")][0].toUpperCase(); pin.append(i); }
          // A crowded city shows faces only, so pins don't cover each other.
          if (tags) { const b = document.createElement("b"); b.textContent = p.tag; pin.append(b); } else pin.style.paddingRight = "3px";
        } else pin.className = `pin ${p.type === "live" ? "pin-live" : p.type === "spot" ? "pin-spot" : p.type === "hazard" ? "pin-spot pin-hazard" : ""} ${p.id === selected ? "pin-on" : ""}`;
        if (p.count !== undefined) { const s = document.createElement("span"); s.textContent = String(p.count); pin.append(s); }
        el.append(pin);
        if (cb.current.onSelect) el.onclick = () => {
          // The pin you touch is always the one you get. If others crowd it, move closer as well.
          cb.current.onSelect?.(p.id);
          const crowded = pins.some((o) => o.id !== p.id && at.get(p.id)!.dist(at.get(o.id)!) < (p.tag ? 60 : 30));
          if (!phone && crowded && m.getZoom() < CLOSE) m.easeTo({ center: [p.lng, p.lat], zoom: Math.min(m.getZoom() + 2, CLOSE), offset: full ? [210, 35] : [0, 0], duration: 0 });
        };
        // Public places sit on a coarse grid, so neighbours can share a point. Those are stacked, live ones lowest.
        const spot = `${p.lat},${p.lng}`, level = stacked.get(spot) ?? 0;
        stacked.set(spot, level + 1);
        const marker = new gl.Marker({ element: el, anchor: small ? "center" : "bottom", offset: [0, -46 * level] }).setLngLat([p.lng, p.lat]).addTo(m);
        if (p.id === selected) el.style.zIndex = "2"; else if (p.type === "live") el.style.zIndex = "1";
        return marker;
      });
      // Only when the set of places changes, so refreshes and taps keep the person's own view.
      const ids = pins.map((p) => p.id).sort().join();
      if (fit && pins.length > 0 && ids !== fitted.current) {
        fitted.current = ids;
        const b = new gl.LngLatBounds();
        pins.forEach((p) => b.extend([p.lng, p.lat]));
        m.fitBounds(b, { padding: padding(!!full), maxZoom: 13.5, animate: false });
      }
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, JSON.stringify(pins), selected, zoomed]);

  useEffect(() => {
    if (state !== "ready" || !you) return;
    let dot: Marker | undefined, dead = false;
    import("maplibre-gl").then((gl) => {
      if (dead || !map.current) return;
      const el = document.createElement("div");
      el.className = "pin-you"; el.setAttribute("role", "img"); el.setAttribute("aria-label", "You are here");
      dot = new gl.Marker({ element: el }).setLngLat([you.lng, you.lat]).addTo(map.current);
      // Show the person together with the closest cleanup, so there's always something to go to.
      const far = (p: { lat: number; lng: number }) => Math.hypot(p.lat - you.lat, p.lng - you.lng);
      const next = latest.current.filter((p) => p.tag !== undefined).sort((a, b) => far(a) - far(b))[0];
      const b = new gl.LngLatBounds([you.lng, you.lat], [you.lng, you.lat]);
      if (next) b.extend([next.lng, next.lat]);
      map.current.fitBounds(b, { padding: padding(!!full), maxZoom: 14, animate: false });
    });
    return () => { dead = true; dot?.remove(); };
  }, [state, you, full]);

  const locate = () => {
    setLocError("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        // Report the position directly, so picking a place works even if the map never loaded.
        cb.current.onPick?.({ lat: p.coords.latitude, lng: p.coords.longitude });
        map.current?.jumpTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 16 });
      },
      () => setLocError(`We couldn't get your location. ${state === "ready" ? "Drag the map instead." : "Allow location access and try again."}`),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className={`relative overflow-hidden bg-[#e6edf8] ${className}`}>
      <div ref={box} className="size-full" role="region" aria-label="Map" />
      {state !== "ready" && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-mute">
          {state === "loading" ? "Loading map…" : onPick ? "The map can't load on this device. Use “Near me” while standing at the spot." : "The map can't load right now. Use the list instead."}
        </p>
      )}
      {onPick && state === "ready" && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full pb-1" aria-hidden><div className="pin pin-live" /></div>
      )}
      {!full && onPick && state !== "loading" && (
        <button type="button" onClick={locate} className="btn btn-sm absolute left-3 top-3 !bg-white shadow-md"><LocateFixed size={18} aria-hidden /> Near me</button>
      )}
      {locError && <p role="alert" className="absolute inset-x-3 top-16 rounded-lg bg-white p-2 text-sm shadow">{locError}</p>}
    </div>
  );
}

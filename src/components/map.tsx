"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import type { Map as MapT, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { BRAND } from "@/lib/brand";

export type Pin = { id: string; lat: number; lng: number; type: "live" | "drive" | "spot" | "hazard" | "place"; label: string; count?: number };
type Props = {
  pins?: Pin[]; selected?: string | null; onSelect?: (id: string) => void;
  /** With onPick the map becomes a location picker: drag the map under a fixed pin. */
  onPick?: (p: { lat: number; lng: number }) => void;
  center?: { lat: number; lng: number }; zoom?: number; className?: string; fit?: boolean;
};

export function MapView({ pins = [], selected, onSelect, onPick, center = BRAND.center, zoom = 11.5, className = "", fit }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapT | null>(null);
  const markers = useRef<Marker[]>([]);
  const fitted = useRef("");
  const cb = useRef({ onSelect, onPick });
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [locError, setLocError] = useState("");
  useEffect(() => { cb.current = { onSelect, onPick }; });

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const gl = await import("maplibre-gl");
        if (dead || !box.current) return;
        gl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
        const m = new gl.Map({
          container: box.current, style: "https://tiles.openfreemap.org/styles/positron",
          center: [center.lng, center.lat], zoom, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
          cooperativeGestures: !cb.current.onPick,
        });
        m.touchZoomRotate.disableRotation();
        m.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
        m.once("load", () => {
          setState("ready");
          // On a phone the open credit covers pins, so start with it folded behind its "i" button.
          const credit = box.current?.querySelector(".maplibregl-ctrl-attrib");
          if (m.getContainer().clientWidth < 640) { credit?.classList.remove("maplibregl-compact-show"); credit?.removeAttribute("open"); }
        });
        m.on("error", () => setState((s) => (s === "loading" ? "failed" : s)));
        m.on("moveend", () => { const c = m.getCenter(); cb.current.onPick?.({ lat: c.lat, lng: c.lng }); });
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
      markers.current = pins.map((p) => {
        const el = document.createElement(cb.current.onSelect ? "button" : "div");
        el.setAttribute("aria-label", p.label);
        el.title = p.label;
        el.className = "pin-hit";
        const small = p.type === "spot" || p.type === "hazard";
        // MapLibre positions the outer element with a transform, so the pin is styled on an inner one.
        const pin = document.createElement("div");
        pin.className = `pin ${p.type === "live" ? "pin-live" : p.type === "spot" ? "pin-spot" : p.type === "hazard" ? "pin-spot pin-hazard" : ""} ${p.id === selected ? "pin-on" : ""}`;
        if (p.count !== undefined) { const s = document.createElement("span"); s.textContent = String(p.count); pin.append(s); }
        el.append(pin);
        if (cb.current.onSelect) el.onclick = () => {
          // Pins on top of each other: zoom in until they separate, then select.
          const at = m.project([p.lng, p.lat]);
          const crowded = pins.some((o) => o.id !== p.id && at.dist(m.project([o.lng, o.lat])) < 34);
          if (crowded && m.getZoom() < 15) m.jumpTo({ center: [p.lng, p.lat], zoom: Math.min(m.getZoom() + 2, 15) });
          else cb.current.onSelect?.(p.id);
        };
        return new gl.Marker({ element: el, anchor: small ? "center" : "bottom" }).setLngLat([p.lng, p.lat]).addTo(m);
      });
      // Only when the set of places changes, so refreshes and taps keep the person's own view.
      const ids = pins.map((p) => p.id).sort().join();
      if (fit && pins.length > 0 && ids !== fitted.current) {
        fitted.current = ids;
        const b = new gl.LngLatBounds();
        pins.forEach((p) => b.extend([p.lng, p.lat]));
        m.fitBounds(b, { padding: 60, maxZoom: 13.5, animate: false });
      }
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, JSON.stringify(pins), selected]);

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
    <div className={`relative overflow-hidden bg-[#e4e9e1] ${className}`}>
      <div ref={box} className="size-full" role="region" aria-label="Map" />
      {state !== "ready" && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-mute">
          {state === "loading" ? "Loading map…" : onPick ? "The map can't load on this device. Use “Near me” while standing at the spot." : "The map can't load right now. Use the list instead."}
        </p>
      )}
      {onPick && state === "ready" && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full pb-1" aria-hidden><div className="pin pin-live" /></div>
      )}
      {(state === "ready" || (onPick && state === "failed")) && (
        <button type="button" onClick={locate} className="btn btn-sm absolute left-3 top-3"><LocateFixed size={18} aria-hidden /> Near me</button>
      )}
      {locError && <p role="alert" className="absolute inset-x-3 top-16 rounded-lg bg-white p-2 text-sm shadow">{locError}</p>}
    </div>
  );
}

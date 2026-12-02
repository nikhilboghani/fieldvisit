import { useEffect, useRef } from "react";
import { circle, circleMarker, map, latLng, tileLayer, type Circle, type CircleMarker, type Map } from "leaflet";
import "leaflet/dist/leaflet.css";

export type SitePoint = { latitude: number; longitude: number };

export default function SitePinMap({ point, focus, radius, onSelect }: {
  point?: SitePoint;
  focus?: SitePoint;
  radius?: number;
  onSelect?: (point: SitePoint) => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const instance = useRef<Map | null>(null);
  const marker = useRef<CircleMarker | null>(null);
  const zone = useRef<Circle | null>(null);
  const initial = useRef(point);
  const select = useRef(onSelect);
  const editable = Boolean(onSelect);

  useEffect(() => { select.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!node.current) return;
    const start = initial.current;
    const view = map(node.current, { scrollWheelZoom: false, worldCopyJump: true })
      .setView(start ? [start.latitude, start.longitude] : [20, 77], start ? 17 : 5);
    instance.current = view;
    tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      referrerPolicy: "origin",
    }).addTo(view);
    function choose(latitude: number, longitude: number) {
      const wrapped = latLng(latitude, longitude).wrap();
      select.current?.({ latitude: wrapped.lat, longitude: wrapped.lng });
    }
    if (editable) {
      view.on("click", ({ latlng }) => choose(latlng.lat, latlng.lng));
      view.getContainer().addEventListener("keydown", pickCenter);
    }
    function pickCenter(event: KeyboardEvent) {
      if (event.key !== "Enter" || event.target !== view.getContainer()) return;
      event.preventDefault();
      const center = view.getCenter();
      choose(center.lat, center.lng);
    }
    const layout = new ResizeObserver(() => view.invalidateSize());
    layout.observe(view.getContainer());
    return () => {
      view.getContainer().removeEventListener("keydown", pickCenter);
      layout.disconnect();
      view.remove();
      instance.current = marker.current = zone.current = null;
    };
  }, [editable]);

  useEffect(() => {
    if (focus) instance.current?.setView([focus.latitude, focus.longitude], 17);
  }, [focus]);

  useEffect(() => {
    const view = instance.current;
    if (!view) return;
    marker.current?.remove();
    zone.current?.remove();
    marker.current = zone.current = null;
    if (!point) return;
    const center = latLng(point.latitude, point.longitude);
    if (radius && radius >= 5 && radius <= 5000)
      zone.current = circle(center, { radius, color: "#5738df", weight: 2, fillOpacity: 0.12, interactive: false }).addTo(view);
    marker.current = circleMarker(center, { radius: 7, fillColor: "#5738df", color: "#fff", weight: 2, fillOpacity: 1, interactive: false }).addTo(view);
  }, [point, radius, editable]);

  return <div ref={node} className="site-pin-map" aria-label={editable ? "Site map. Pan with the arrow keys and press Enter to select the map center." : "Suggested site pin map"} />;
}

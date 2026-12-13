import { useEffect, useRef } from "react";
import { circleMarker, latLngBounds, map, tileLayer, type Map, type CircleMarker } from "leaflet";
import "leaflet/dist/leaflet.css";

export type ReportMapPoint = {
  id: number;
  latitude: number;
  longitude: number;
  title: string;
  detail: string;
  status: string;
  onOpen?: () => void;
};

function color(status: string) {
  if (status === "Completed") return "#18864b";
  if (status === "Missed") return "#bd3c43";
  if (status === "Cancelled") return "#68707d";
  if (status === "In progress") return "#b36b00";
  return "#5738df";
}

export default function ReportMap({ points }: { points: ReportMapPoint[] }) {
  const node = useRef<HTMLDivElement>(null);
  const instance = useRef<Map | null>(null);
  const markers = useRef<CircleMarker[]>([]);

  useEffect(() => {
    if (!node.current) return;
    const view = map(node.current, { scrollWheelZoom: false, worldCopyJump: true });
    instance.current = view;
    tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      referrerPolicy: "origin",
    }).addTo(view);
    const layout = new ResizeObserver(() => view.invalidateSize());
    layout.observe(view.getContainer());
    return () => {
      layout.disconnect();
      view.remove();
      instance.current = null;
      markers.current = [];
    };
  }, []);

  useEffect(() => {
    const view = instance.current;
    if (!view) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current = points.map((point) => {
      const marker = circleMarker([point.latitude, point.longitude], {
        radius: 8, fillColor: color(point.status), color: "#fff", weight: 2, fillOpacity: 0.95,
      }).addTo(view);
      marker.bindPopup(`<strong>${escapeHtml(point.title)}</strong><br>${escapeHtml(point.detail)}<br><span>${escapeHtml(point.status)}</span>`);
      if (point.onOpen) marker.on("click", point.onOpen);
      return marker;
    });
    if (points.length === 1) view.setView([points[0].latitude, points[0].longitude], 14);
    else if (points.length > 1) view.fitBounds(latLngBounds(points.map((point) => [point.latitude, point.longitude] as [number, number])), { padding: [24, 24] });
    else view.setView([20, 77], 5);
  }, [points]);

  return <div ref={node} className="site-pin-map report-map" aria-label="Visit locations map" />;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character] ?? character));
}

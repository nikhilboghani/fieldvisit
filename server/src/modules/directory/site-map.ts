import type { RequestHandler } from "express";
import { hasField } from "@fieldvisit/contracts/permissions";
import { config } from "../../config.js";
import { currentUser, HttpError, str, type User } from "../../http.js";

function requirePinAccess(user: User) {
  if (!hasField(user, "siteGeofence", "add") && !hasField(user, "siteGeofence", "edit"))
    throw new HttpError(403, "Your role cannot set site pins.");
}

function coordinates(latitude: unknown, longitude: unknown) {
  if (typeof latitude !== "number" || typeof longitude !== "number" ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
  return { latitude, longitude };
}

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, unknown>;
};
let nextDemoRequest = 0;

async function searchPhoton(address: string) {
  const now = Date.now();
  const wait = Math.max(0, nextDemoRequest - now);
  if (wait >= 2000) throw new Error("Photon demo is busy");
  nextDemoRequest = now + wait + 1000;
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  const query = new URLSearchParams({ q: address, limit: "5" });
  const response = await fetch(`https://photon.komoot.io/api/?${query}`, {
    signal: AbortSignal.timeout(5000), redirect: "error",
  });
  if (!response.ok) throw new Error("Photon search failed");
  const { features } = await response.json() as { features: PhotonFeature[] };
  return features.slice(0, 5).flatMap(({ geometry, properties = {} }) => {
    const [lon, lat] = geometry?.coordinates ?? [];
    const point = coordinates(lat, lon);
    const street = [properties.housenumber, properties.street].filter(Boolean).join(" ");
    const parts = [properties.name, street, properties.district, properties.city, properties.state, properties.postcode, properties.country];
    const label = [...new Set(parts.filter((part): part is string => typeof part === "string" && Boolean(part.trim())))].join(", ");
    return point && label && label.length <= 500 ? [{ ...point, label }] : [];
  });
}

export const searchAddress: RequestHandler = async (req, res) => {
  requirePinAccess(currentUser(req));
  const address = str(req.query.address, "Address", 500);
  if (address.length < 3) {
    res.json([]);
    return;
  }
  if (!config.geocodingKey && config.secure)
    throw new HttpError(503, "Address search is unavailable. Paste a map link or select the entrance on the map.");
  try {
    if (!config.geocodingKey) {
      res.json(await searchPhoton(address));
      return;
    }
    const query = new URLSearchParams({ text: address, format: "json", limit: "5", apiKey: config.geocodingKey });
    const response = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${query}`, {
      signal: AbortSignal.timeout(5000), redirect: "error",
    });
    if (!response.ok) throw new Error();
    const { results } = await response.json() as { results: { lat: number; lon: number; formatted: string }[] };
    res.json(results.slice(0, 5).flatMap(({ lat, lon, formatted }) => {
      const point = coordinates(lat, lon);
      return point && typeof formatted === "string" && formatted.trim() && formatted.length <= 500
        ? [{ ...point, label: formatted.trim() }] : [];
    }));
  } catch {
    throw new HttpError(502, "Address search is temporarily unavailable. Paste a map link or select the entrance on the map.");
  }
};

const shortLink = (url: URL) =>
  url.hostname === "maps.app.goo.gl" || (url.hostname === "goo.gl" && url.pathname.startsWith("/maps/"));
const googleMap = (url: URL) => (["www.google.com", "maps.google.com", "google.com"].includes(url.hostname)) &&
  (url.hostname === "maps.google.com" || /^\/maps(?:\/|$)/.test(url.pathname));
const numberPair = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/;

function safeUrl(link: string, base?: URL) {
  const url = new URL(link, base);
  if (url.protocol !== "https:" || url.username || url.password || url.port) throw new Error();
  return url;
}

export const pinFromLink: RequestHandler = async (req, res) => {
  requirePinAccess(currentUser(req));
  const link = str(req.query.link, "Map link", 2048);
  try {
    let url = safeUrl(link);
    for (let hops = 0; hops < 3 && shortLink(url); hops++) {
      const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(3500) });
      const next = response.headers.get("location");
      await response.body?.cancel();
      if (response.status < 300 || response.status >= 400 || !next) throw new Error();
      url = safeUrl(next, url);
    }
    let pin: ReturnType<typeof coordinates>;
    if (googleMap(url)) {
      const path = decodeURIComponent(url.pathname);
      const explicit = (url.searchParams.get("query") ?? url.searchParams.get("q") ?? "").match(new RegExp(`^${numberPair.source}$`));
      const place = path.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
      const center = path.match(new RegExp(`@${numberPair.source}`));
      const match = explicit ?? place ?? center;
      if (match) pin = coordinates(Number(match[1]), Number(match[2]));
    } else if (url.hostname === "maps.apple.com") {
      const match = (url.searchParams.get("ll") ?? url.searchParams.get("coordinate") ?? "").match(numberPair);
      if (match) pin = coordinates(Number(match[1]), Number(match[2]));
    } else if (["www.openstreetmap.org", "openstreetmap.org"].includes(url.hostname)) {
      const lat = url.searchParams.get("mlat");
      const lon = url.searchParams.get("mlon");
      if (lat?.trim() && lon?.trim()) pin = coordinates(Number(lat), Number(lon));
    }
    if (pin) {
      res.json(pin);
      return;
    }
  } catch {
    // The original link remains available for the user to correct.
  }
  throw new HttpError(422, "This link did not resolve to a map pin. Share a specific place or dropped pin, or choose the entrance on the map.");
};

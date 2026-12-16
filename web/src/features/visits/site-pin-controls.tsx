import { lazy, Suspense, useRef, useState } from "react";
import { Check, Link2, MapPin, Navigation, Trash2, X } from "lucide-react";
import type { VisitExecution } from "@fieldvisit/contracts";
import { ActionButton } from "../../components/layout";
import { Field } from "../../forms";
import { SiteAddress, type AddressMatch } from "./site-address";
import { api, errorText } from "../../lib";
import type { SitePoint } from "./site-pin-map";

const Map = lazy(() => import("./site-pin-map"));
export type SitePinDraft = { point: SitePoint; focus?: boolean };

export function SitePinPicker({ prefix = "", address, initialAddress, initial, editable, radius, draft, onDraftChange, searchable, chooseAddress }: {
  address: string;
  prefix?: string;
  initialAddress?: string;
  initial?: SitePoint;
  editable: boolean;
  radius: number;
  draft?: SitePinDraft;
  onDraftChange: (draft?: SitePinDraft) => void;
  searchable: boolean;
  chooseAddress: (match: AddressMatch) => void;
}) {
  const [pin, setPin] = useState(initial);
  const [pinAddress, setPinAddress] = useState(initialAddress?.trim());
  const [changed, setChanged] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const open = editorOpen || Boolean(draft);
  const [link, setLink] = useState("");
  const [query, setQuery] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"link" | "map">("map");
  const request = useRef(0);
  const addressChanged = pin && pinAddress !== address.trim();

  function resetLookup() {
    request.current++;
    setBusy(false);
    setError("");
  }

  async function previewLink() {
    const current = ++request.current;
    setBusy(true);
    setError("");
    try {
      const point = await api<SitePoint>(`/locations/pin-from-link?link=${encodeURIComponent(link.trim())}`);
      if (current === request.current) onDraftChange({ point, focus: true });
    } catch (err) {
      if (current === request.current) setError(errorText(err));
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  return (
    <section className="site-pin-controls wide" aria-label="Site arrival pin">
      <div className="site-pin-heading">
        <div><h3>Entrance pin <span className="site-pin-optional">Optional</span></h3>
          <p aria-live="polite">{addressChanged ? "Check the saved pin against the updated address."
            : pin ? "Entrance set for GPS check-in."
              : "Add it now or let the technician suggest one on arrival."}</p>
        </div>
        {(editable || pin) && <ActionButton icon={MapPin} aria-expanded={open} onClick={() => {
          if (open) { onDraftChange(); resetLookup(); }
          setEditorOpen(!open);
        }}>{open ? "Close pin tools" : pin ? (editable ? "Review pin" : "View pin") : "Find entrance on map"}</ActionButton>}
      </div>
      {editable && changed && <>
        <input name={prefix + "latitude"} type="hidden" value={pin?.latitude ?? ""} />
        <input name={prefix + "longitude"} type="hidden" value={pin?.longitude ?? ""} />
      </>}
      {draft && <input name={prefix + "unconfirmed_site_pin"} type="hidden" value="true" />}
      {open && <>
        {editable && <>
          <div className="site-pin-actions" role="group" aria-label="Ways to find the entrance">
            <ActionButton icon={MapPin} aria-pressed={method === "map"}
              onClick={() => { resetLookup(); setMethod("map"); }}>Search on map</ActionButton>
            <ActionButton icon={Link2} aria-pressed={method === "link"}
              onClick={() => { resetLookup(); setMethod("link"); }}>Paste map link</ActionButton>
          </div>
          {method === "link" && <div className="site-pin-link">
            <Field label="Link to a place or dropped pin" inputMode="url" value={link} maxLength={2048} placeholder="Paste a shared map link"
              onChange={(event) => { resetLookup(); setLink(event.target.value); }} onKeyDown={(event) => {
                if (event.key === "Enter") { event.preventDefault(); if (!busy && link.trim()) void previewLink(); }
              }} />
            <ActionButton icon={Link2} disabled={busy || !link.trim()} onClick={() => void previewLink()}>Preview link</ActionButton>
          </div>}
          {method === "map" && <SiteAddress mapSearch address={query ?? address} searchable={searchable}
            change={setQuery} choose={(match) => { setQuery(match.label); chooseAddress(match); }} />}
          {method === "link" && address.trim() && <p><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`}
            target="_blank" rel="noreferrer">Look up the address in Google Maps</a>
            <span className="muted"> · Copy the link from Share and paste it above.</span>
          </p>}
          {busy && <p role="status">Looking up the location…</p>}
          {error && <p className="field-error" role="alert">{error}</p>}
        </>}
        {(!editable || method === "map" || draft || pin) && <Suspense fallback={<p role="status">Loading map…</p>}>
          <Map point={draft?.point ?? pin} focus={draft?.focus ? draft.point : undefined} radius={radius}
            onSelect={editable ? (point) => onDraftChange({ point }) : undefined} />
        </Suspense>}
        {editable && <div className="site-pin-actions">
          {draft && <>
            <ActionButton icon={Check} className="primary" onClick={() => {
              setPin(draft.point); setPinAddress(address.trim()); onDraftChange(); setChanged(true); setEditorOpen(true);
            }}>Confirm entrance</ActionButton>
            <ActionButton icon={X} onClick={() => onDraftChange()}>Discard selection</ActionButton>
          </>}
          {!draft && pin && <ActionButton icon={Trash2} onClick={() => { setPin(undefined); setChanged(true); }}>Remove pin</ActionButton>}
          <span className="muted" aria-live="polite">{draft ? "Confirm this point or select a different entrance on the map."
            : pin ? "Pin changes apply when you save the location." : "You can save the location without a pin."}</span>
        </div>}
      </>}
    </section>
  );
}

export function SitePinReview({ execution, canDecide, decide }: {
  execution: VisitExecution;
  canDecide: boolean;
  decide: (action: "approve" | "dismiss") => Promise<unknown>;
}) {
  const reading = execution.check_in;
  const [showMap, setShowMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (execution.site_pin_review?.status !== "Pending") return null;
  const point = reading?.latitude === undefined || reading.longitude === undefined
    ? undefined : { latitude: reading.latitude, longitude: reading.longitude };

  async function apply(action: "approve" | "dismiss") {
    setError("");
    setBusy(true);
    try {
      await decide(action);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return <section className="site-pin-controls" aria-label="Suggested site pin">
    <div className="site-pin-heading">
      <div><h3>Suggested site pin</h3><p>Confirm the technician’s arrival point is the correct entrance. Approval sets the pin for future visits.</p></div>
      {point && <ActionButton icon={Navigation} aria-expanded={showMap} onClick={() => setShowMap(!showMap)}>{showMap ? "Hide map" : "Review on map"}</ActionButton>}
    </div>
    {showMap && point && <>
      <Suspense fallback={<p role="status">Loading map…</p>}><Map point={point} /></Suspense>
      <p className="muted">Reported location accuracy ±{Math.round(reading?.accuracy ?? 0)} m</p>
      {canDecide && <div className="site-pin-actions">
        <ActionButton icon={Check} className="primary" disabled={busy} onClick={() => void apply("approve")}>Approve pin</ActionButton>
        <ActionButton icon={X} disabled={busy} onClick={() => void apply("dismiss")}>Dismiss suggestion</ActionButton>
      </div>}
    </>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </section>;
}

import { useEffect, useId, useState } from "react";
import { MapPin } from "lucide-react";
import { Field } from "../../forms";
import { api } from "../../lib";
import type { SitePoint } from "./site-pin-map";

export type AddressMatch = SitePoint & { label: string };

export function SiteAddress({ address, searchable, change, choose, mapSearch = false, name = "address" }: {
  address: string;
  searchable: boolean;
  change: (value: string) => void;
  choose: (match: AddressMatch) => void;
  mapSearch?: boolean;
  name?: string;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<{ term: string; matches: AddressMatch[]; unavailable?: boolean }>();
  const term = address.trim().replace(/\s+/g, " ");
  const show = searchable && editing && term.length >= 3;
  const current = show && result?.term === term ? result : undefined;
  const matches = current?.matches ?? [];
  const noResults = result?.term === term && result.matches.length === 0;
  const label = mapSearch ? "Search places or addresses" : "Street address";
  const placeholder = mapSearch ? "e.g. Ahmedabad Junction, Ahmedabad" : "e.g. 24 Industrial Estate Road, Mumbai";

  useEffect(() => {
    if (!show) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const matches = await api<AddressMatch[]>(
          `/locations/pin-search?address=${encodeURIComponent(term)}`, "GET", undefined, controller.signal,
        );
        if (!controller.signal.aborted) setResult({ term, matches });
      } catch {
        if (!controller.signal.aborted) setResult({ term, matches: [], unavailable: true });
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [show, term]);

  function select(match: AddressMatch) {
    setEditing(false);
    setActive(-1);
    choose(match);
  }

  return <div className="site-address wide">
    {searchable ? <>
      <Field label={label} name={mapSearch ? undefined : name} required={!mapSearch} maxLength={500} autoComplete="off"
        hint="Type an address, business name, or landmark to see matches."
        placeholder={placeholder}
        role="combobox" aria-autocomplete="list" aria-expanded={matches.length > 0}
        aria-controls={matches.length ? id : undefined}
        aria-activedescendant={matches[active] ? `${id}-${active}` : undefined}
        value={address.replace(/[\r\n]+/g, ", ")}
        onChange={(event) => { setActive(-1); setEditing(true); change(event.target.value); }}
        onBlur={() => { setEditing(false); setActive(-1); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && show) {
            event.preventDefault();
            setEditing(false);
            setActive(-1);
          } else if (event.key === "Enter" && matches.length) {
            event.preventDefault();
            select(matches[Math.max(active, 0)]);
          } else if (event.key === "Enter" && mapSearch) {
            event.preventDefault();
          } else if (["ArrowDown", "ArrowUp"].includes(event.key) && term.length >= 3) {
            event.preventDefault();
            setEditing(true);
            if (matches.length) setActive(event.key === "ArrowDown"
              ? Math.min(active + 1, matches.length - 1) : active <= 0 ? matches.length - 1 : active - 1);
          }
        }} />
      {matches.length > 0 && <ul id={id} className="site-address-results" role="listbox" aria-label="Address suggestions">
        {matches.map((match, index) => <li key={index} id={`${id}-${index}`} role="option" aria-selected={active === index}
          onMouseDown={(event) => event.preventDefault()} onClick={() => select(match)}>
          <MapPin size={16} aria-hidden="true" /><span>{match.label}</span>
        </li>)}
      </ul>}
      <span role="status" className="field-hint">
        {show && (!current ? "Finding addresses…" : current.unavailable ? "Address search is unavailable. You can still enter the address manually."
          : !matches.length ? "No matches. Add the city or postal code, or enter the address manually."
            : `${matches.length} address ${matches.length === 1 ? "suggestion" : "suggestions"} available.`)}
      </span>
    </> : mapSearch ? <Field label={label} type="search" value={address} placeholder={placeholder} maxLength={500}
      hint="Enter a place to look it up in Google Maps."
      onChange={(event) => change(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
    : <Field label={label} hint="Include the city and postal code so technicians can get directions.">
      <textarea name={name} rows={2} required maxLength={500}
        placeholder={placeholder} value={address}
        onChange={(event) => change(event.target.value)} />
    </Field>}
    {(!searchable || noResults) && term.length >= 3 && <a className="site-address-fallback"
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(term)}`}
      target="_blank" rel="noreferrer">Search this address in Google Maps</a>}
  </div>;
}

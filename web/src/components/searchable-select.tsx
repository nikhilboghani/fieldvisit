import { useEffect, useId, useLayoutEffect, useRef, useState, type SelectHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";

type Choice = string | [string | number, string];

export function SearchableSelect({ label, options, first, className, id, value, defaultValue,
  disabled, required, onChange, "aria-label": ariaLabel, "aria-labelledby": labelledBy,
  "aria-describedby": describedBy, "aria-invalid": invalid, ...props }: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: Choice[];
  first?: string;
}) {
  const popupId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [localValue, setLocalValue] = useState(String(defaultValue ?? ""));
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [validation, setValidation] = useState("");
  const entries = [
    ...(first ? [{ key: "", text: first }] : []),
    ...options.map((option) => Array.isArray(option) ? { key: String(option[0]), text: option[1] } : { key: option, text: option }),
  ];
  const choice = String(value ?? localValue);
  const selected = entries.find((entry) => entry.key === choice) ?? entries[0];
  const term = query.trim().toLocaleLowerCase();
  const matches = entries.filter((entry) => entry.text.toLocaleLowerCase().includes(term));
  const activeIndex = Math.min(active, Math.max(0, matches.length - 1));
  const expanded = open && !disabled;

  function close(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  }

  function show() {
    setQuery("");
    setActive(Math.max(0, entries.findIndex((entry) => entry.key === selected?.key)));
    setOpen(true);
  }

  function choose(key: string) {
    const input = select.current;
    if (input && input.value !== key) {
      input.value = key;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    close(true);
  }

  useLayoutEffect(() => {
    if (!expanded || !popup.current || !trigger.current) return;
    const panel = popup.current;
    const anchor = trigger.current;
    panel.showPopover?.();
    function position() {
      const box = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const below = top + height - box.bottom - 8;
      const above = box.top - top - 8;
      const opensUp = below < 225 && above > below;
      const panelWidth = Math.min(Math.max(220, box.width), width - 16);
      panel.style.width = `${panelWidth}px`;
      panel.style.left = `${Math.min(Math.max(left + 8, box.left), left + width - panelWidth - 8)}px`;
      panel.style.maxHeight = `${Math.max(100, Math.min(320, opensUp ? above : below))}px`;
      panel.style.top = opensUp ? "auto" : `${box.bottom + 4}px`;
      panel.style.bottom = opensUp ? `${window.innerHeight - box.top + 4}px` : "auto";
    }
    position();
    search.current?.focus({ preventScroll: true });
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    return () => {
      if (panel.hidePopover && panel.isConnected && panel.matches(":popover-open")) panel.hidePopover();
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
    };
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: PointerEvent | FocusEvent) {
      if (event.target instanceof Node && !popup.current?.contains(event.target) && !trigger.current?.contains(event.target))
        setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
    };
  }, [expanded]);

  useEffect(() => {
    if (expanded) document.getElementById(`${popupId}-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [expanded, activeIndex, popupId, query]);

  const host = trigger.current?.closest("dialog") ?? (expanded ? document.body : null);
  return <div className={["searchable-select", className].filter(Boolean).join(" ")}>
    <select {...props} ref={select} className="searchable-select-native" tabIndex={-1} aria-hidden="true"
      disabled={disabled} required={required} value={selected?.key ?? ""}
      onFocus={() => trigger.current?.focus({ preventScroll: true })}
      onInvalid={(event) => {
        event.preventDefault();
        setValidation(event.currentTarget.validationMessage);
        trigger.current?.focus();
      }}
      onChange={(event) => {
        setLocalValue(event.target.value);
        setValidation("");
        onChange?.(event);
      }}>
      {entries.map(({ key, text }) => <option key={key} value={key}>{text}</option>)}
    </select>
    <button ref={trigger} id={id} type="button" className="searchable-select-trigger" role="combobox"
      aria-label={ariaLabel ?? (labelledBy ? undefined : label)} aria-labelledby={labelledBy}
      aria-describedby={[describedBy, validation && `${popupId}-error`].filter(Boolean).join(" ") || undefined}
      aria-invalid={validation ? true : invalid} aria-required={required} aria-expanded={expanded}
      aria-controls={expanded ? popupId : undefined} aria-haspopup="listbox" disabled={disabled}
      onClick={() => expanded ? close(false) : show()}
      onKeyDown={(event) => {
        if (["ArrowDown", "ArrowUp"].includes(event.key)) {
          event.preventDefault();
          show();
        }
      }}>
      <span className={selected?.key ? undefined : "muted"}>{selected?.text ?? "No options available"}</span>
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    {validation && <p className="field-error" id={`${popupId}-error`} role="alert">{validation}</p>}
    {expanded && host && createPortal(<div ref={popup} popover="manual" className="searchable-select-popup">
      <div className="searchable-select-search">
        <Search size={16} aria-hidden="true" />
        <input ref={search} value={query} placeholder="Search options"
          aria-label={`Search ${label}`} role="combobox" aria-expanded="true" aria-controls={popupId} aria-autocomplete="list"
          aria-activedescendant={matches.length ? `${popupId}-${activeIndex}` : undefined}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              close(true);
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (matches[activeIndex]) choose(matches[activeIndex].key);
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setActive(Math.max(0, Math.min(matches.length - 1, activeIndex + (event.key === "ArrowDown" ? 1 : -1))));
            } else if (event.key === "Tab") {
              trigger.current?.focus({ preventScroll: true });
              close(false);
            }
          }} />
      </div>
      <ul id={popupId} role="listbox" aria-label={label}>
        {matches.map(({ key, text }, index) => <li key={key} id={`${popupId}-${index}`} role="option"
          aria-selected={key === selected?.key} data-active={index === activeIndex}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(key)}>
          <span>{text}</span>{key === selected?.key && <Check size={16} aria-hidden="true" />}
        </li>)}
        {!matches.length && <li role="presentation" className="muted">No matching options</li>}
      </ul>
    </div>, host)}
  </div>;
}

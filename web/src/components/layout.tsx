import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LoaderCircle, MapPin, RotateCcw, Search, type LucideIcon } from "lucide-react";

export function Brand() {
  return (
    <div className="brand">
      <span>
        <MapPin fill="none" size={21} />
      </span>
      FieldVisit
    </div>
  );
}
export function Header({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="title-actions">{children}</div>}
    </div>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="searchbox">
      <Search size={17} />
      <input
        aria-label={placeholder}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

export function IconAction({
  icon,
  label,
  onClick,
  danger = false,
  busy = false,
  disabled = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
}) {
  const Icon = busy ? LoaderCircle : icon;
  return (
    <button type="button" className={`icon-button icon-action${danger ? " danger" : ""}`}
      aria-label={label} title={label} aria-busy={busy || undefined}
      disabled={disabled || busy} onClick={onClick}
    >
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}

export function ActionButton({
  icon: Icon,
  className = "secondary",
  type = "button",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon }) {
  return (
    <button type={type} className={className} {...props}>
      <Icon size={16} aria-hidden="true" />
      {children}
    </button>
  );
}

export function ClearFilters({ active, onClear, title }: { active: boolean; onClear: () => void; title?: string }) {
  return <ActionButton icon={RotateCcw} className="secondary clear-filters" disabled={!active} onClick={onClear} title={title}>
    Clear filters
  </ActionButton>;
}

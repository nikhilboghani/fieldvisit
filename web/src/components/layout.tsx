import type { ReactNode } from "react";
import { MapPin, Search } from "lucide-react";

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

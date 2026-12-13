export interface OperatingWindow {
  days: readonly string[];
  opening: string;
  closing: string;
  timezone: string;
}

export function operatingWindowWarning(window: OperatingWindow | undefined, at: string, duration: number): string | undefined;
export function siteOperatingWindowWarning(value: string | undefined, at: string, duration: number, timezone: string): string | undefined;

import type { SiteArrival } from "@fieldvisit/contracts";
import { phoneHref } from "@fieldvisit/contracts/phone";

export function SiteDetails({ site }: { site?: SiteArrival }) {
  if (!site || !(site.site_contact_name || site.site_contact_phone || site.arrival_instructions || site.operating_hours)) return null;
  const dial = phoneHref(site.site_contact_phone);
  return (
    <section className="site-details">
      {(site.site_contact_name || site.site_contact_phone) && (
        <div><h3>On-site contact</h3>
          {site.site_contact_name && <p>{site.site_contact_name}</p>}
          {site.site_contact_phone && <p>{dial ? <a href={dial}>{site.site_contact_phone}</a> : site.site_contact_phone}</p>}
        </div>
      )}
      {site.arrival_instructions && <div><h3>Arrival instructions</h3><p>{site.arrival_instructions}</p></div>}
      {site.operating_hours && <div><h3>Site operating hours</h3><p>{site.operating_hours}</p></div>}
    </section>
  );
}

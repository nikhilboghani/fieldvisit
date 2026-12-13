import type { VisitPhoto } from "@fieldvisit/contracts";
import { Trash2 } from "lucide-react";
import { IconAction } from "../../components/layout";

export function VisitPhotos({ photos, path, remove }: {
  photos: VisitPhoto[];
  path: string;
  remove?: (id: number) => void;
}) {
  if (!photos.length) return null;
  return (
    <ul className="visit-photos">
      {photos.map((photo, index) => {
        const url = `/api${path}/${photo.id}`;
        return (
          <li key={photo.id}>
            {photo.source === "attachment" ? <a href={url} target="_blank" rel="noopener noreferrer">Open document attachment {index + 1}</a> : <a href={url} target="_blank" rel="noopener noreferrer">
              <img src={url} alt={`Visit photo ${index + 1}`} loading="lazy" />
            </a>}
            <div className="photo-actions">
              <span>{photo.source === "camera" ? "Camera" : photo.source === "attachment" ? "Document" : "Gallery"}</span>
              {remove && <IconAction icon={Trash2} label={`Remove photo ${index + 1}`} danger onClick={() => remove(photo.id)} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

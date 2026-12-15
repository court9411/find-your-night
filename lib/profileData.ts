import { VisitRating } from "@/lib/visitSurvey";

export interface NightHistoryItem {
  id: string;
  venueName: string;
  rating: VisitRating | null;
  date: string; // event date if linked, else the visit's created_at date
}

/** /api/profile/overview — everything the signed-in You tab shows. */
export interface ProfileOverview {
  points: number;
  checkinCount: number;
  ratedNights: number;
  badges: import("@/lib/scoutProgress").Badge[];
  /** Saved events that haven't happened yet. There's no separate "going" flag (DB item) — saving = going. */
  going: GoingItem[];
  /** Saved one-off events that ended in the last few days with no rating yet. */
  howWasIt: import("@/lib/visitSurvey").PendingVisit[];
  savedSpots: SavedSpot[];
  history: NightHistoryItem[];
}

export interface GoingItem {
  id: string;
  name: string;
  /** Relative, e.g. "Tonight 10 PM", "Sat 9 PM", "On now · till 2 AM". */
  when: string;
  recurrence: string | null;
  venueName: string | null;
  venueId: string | null;
  neighborhood: string | null;
  imageUrl: string | null;
  vibeTags: string[];
}

export interface SavedSpot {
  venueId: string;
  placeId: string;
  name: string;
  neighborhood: string | null;
  venueCategory: string | null;
  types: string[] | null;
}

export interface SavedNightItem {
  id: string;
  type: "event" | "venue";
  targetId: string; // pending_events.id for events, venues.id (not place_id) for venues — matches the /venue/[id] route
  name: string;
  neighborhood: string | null;
  date: string | null;
  imageUrl: string | null;
  createdAt: string;
}

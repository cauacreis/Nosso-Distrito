import type { MatchCategoryKey } from '@/config/taxonomy';

export type ContactType = 'whatsapp' | 'linkedin' | 'url';
export type ConnectionStatus = 'initiated' | 'useful' | 'pending';
export type MatchProvider = 'gemini' | 'groq' | 'fallback';

export interface MatchItem {
  user_id: string;
  reason: string;
}

export interface MatchResult {
  direct_matches: MatchItem[];
  facilitators: MatchItem[];
  synergies: MatchItem[];
}

export interface UserProfile {
  id: string;
  name: string;
  organization: string;
  contact_info: string;
  contact_type: ContactType;
  seeking_tags: string[];
  seeking_note: string;
  seeking: string;
  offering_tags: string[];
  offering_note: string;
  offering: string;
  context: string;
  open_to_meetup: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicUserCard {
  id: string;
  name: string;
  organization: string;
  contact_info: string;
  contact_type: ContactType;
  seeking_tags: string[];
  offering_tags: string[];
  context: string;
  open_to_meetup: boolean;
  is_demo: boolean;
}

export interface ConnectionSummary {
  id: string;
  from_user_id: string;
  to_user_id: string;
  category: MatchCategoryKey;
  status: ConnectionStatus;
  is_useful: boolean;
  feedback_comment: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnrichedMatchItem {
  user_id: string;
  reason: string;
  user: PublicUserCard;
  existing_connection: ConnectionSummary | null;
}

export interface DirectoryUserCard {
  id: string;
  name: string;
  organization: string;
  seeking_tags: string[];
  offering_tags: string[];
  context: string;
  open_to_meetup: boolean;
  is_demo: boolean;
}

export interface DirectoryEntry {
  user_id: string;
  user: DirectoryUserCard;
}

export interface EnrichedMatchResponse {
  currentUser: UserProfile;
  hasAccessPin: boolean;
  matches: {
    direct_matches: EnrichedMatchItem[];
    facilitators: EnrichedMatchItem[];
    synergies: EnrichedMatchItem[];
  };
  directory: DirectoryEntry[];
  poolStats: {
    totalParticipants: number;
    realParticipants: number;
    usingDemoFallback: boolean;
    updatedAt: string;
  };
}

export interface AdminFeedbackEntry {
  id: string;
  category: MatchCategoryKey;
  status: ConnectionStatus;
  is_useful: boolean;
  feedback_comment: string | null;
  created_at: string;
  from_name: string;
  from_organization: string;
  to_name: string;
  to_organization: string;
}

export interface TagCountItem {
  tag: string;
  count: number;
}

export interface AdminMetricsPayload {
  totalRealUsers: number;
  totalDemoUsers: number;
  totalActiveUsers: number;
  meetupOpenCount: number;
  initiatedConnections: number;
  registeredConnections: number;
  usefulConnections: number;
  usefulRate: number;
  categoryCounts: Record<MatchCategoryKey, number>;
  topSeeking: TagCountItem[];
  topOffering: TagCountItem[];
  positiveFeedback: AdminFeedbackEntry[];
  updatedAt: string;
}

import rawDemoProfiles from '@/config/demo-profiles.json';
import { buildComposedField } from '@/lib/validation';
import type { ContactType } from '@/lib/types';

export interface DemoProfileSeedRow {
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
  is_demo: true;
}

export function buildDemoSeedRows(): DemoProfileSeedRow[] {
  return rawDemoProfiles.map((item) => ({
    name: item.name,
    organization: item.organization,
    contact_info: item.contact_info,
    contact_type: item.contact_type as ContactType,
    seeking_tags: item.seeking_tags,
    seeking_note: item.seeking_note,
    seeking: buildComposedField(item.seeking_tags, item.seeking_note),
    offering_tags: item.offering_tags,
    offering_note: item.offering_note,
    offering: buildComposedField(item.offering_tags, item.offering_note),
    context: item.context,
    open_to_meetup: item.open_to_meetup,
    is_demo: true,
  }));
}

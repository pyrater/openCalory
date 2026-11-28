export const QUICK_ADD_DRAFT_KEY = 'macro_quick_add_draft_v1';
export const RECIPE_DRAFT_KEY = 'macro_recipe_draft_v1';

// The existing owner keeps the drafts already saved on this browser.
export function profileDraftKey(key: string, profileId?: string) {
  return profileId && profileId !== 'owner' ? `${key}:${profileId}` : key;
}

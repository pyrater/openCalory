export const PROFILE_HEADER = 'x-opencalory-profile';
export const PROFILE_KEY_MIN_LENGTH = 4;

export interface ProfileSummary {
  id: string;
  name: string;
  isOwner: boolean;
}

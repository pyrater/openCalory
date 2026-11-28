import Dexie, { type Table } from 'dexie';
import type {
  FoodItem,
  FoodLogEntry,
  CustomRecipe,
  UserGoals,
  WeightLogEntry,
  PinnedFood,
  SyncTombstone,
} from '@/types/nutrition';
import { createCentralSyncMiddleware } from './cloud-sync';
import { getActiveProfile } from '@/lib/auth/profile-client';

export class OpenCaloryDB extends Dexie {
  foodLogs!: Table<FoodLogEntry, string>;
  foodsCache!: Table<FoodItem, string>;
  customRecipes!: Table<CustomRecipe, string>;
  userGoals!: Table<UserGoals, string>;
  weightLogs!: Table<WeightLogEntry, string>;
  pinnedFoods!: Table<PinnedFood, string>;
  tombstones!: Table<SyncTombstone, string>;

  constructor(name?: string) {
    super(name ?? (getActiveProfile() && !getActiveProfile()!.isOwner ? `openCaloryDB_profile_${getActiveProfile()!.id}` : 'openCaloryDB'));
    this.version(1).stores({
      foodLogs: 'id, date, mealSlot, foodId, createdAt',
      foodsCache: 'id, barcode, source, name, updatedAt',
      customRecipes: 'id, name, createdAt',
      userGoals: 'id, updatedAt',
    });
    this.version(2).stores({
      weightLogs: 'id, date, createdAt, updatedAt',
      pinnedFoods: 'id, kind, pinnedAt',
      tombstones: 'id, tableName, deletedAt',
    });
    this.use(createCentralSyncMiddleware(() => this));
  }
}

export { clearActiveBrowserProfile } from '@/lib/auth/profile-client';

export const generateId: () => string = () => crypto.randomUUID();

export let db = new OpenCaloryDB();

/** Select the profile's store before app children are mounted. */
export async function selectProfileDatabase(profile: import('@/lib/auth/profile-contract').ProfileSummary | null): Promise<OpenCaloryDB> {
  const { bindActiveProfile } = await import('@/lib/auth/profile-client');
  bindActiveProfile(profile);
  if (db.isOpen()) db.close();
  db = new OpenCaloryDB();
  await db.open();
  return db;
}

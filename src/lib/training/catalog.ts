import type { CustomExercise, ExerciseDefinition } from '@/types/training';

/**
 * Catálogo local de ejercicios (exercemus/exercises, MIT) servido como
 * fichero estático en /data/exercises.json y cacheado por el service worker.
 */
export interface ExerciseCatalog {
  version: number;
  source: string;
  license: string;
  muscles: Record<string, string>;
  equipment: Record<string, string>;
  categories: Record<string, string>;
  exercises: ExerciseDefinition[];
}

export const CATALOG_URL = '/data/exercises.json';

let catalogPromise: Promise<ExerciseCatalog> | null = null;

export function loadExerciseCatalog(
  fetchImpl: typeof fetch = (...args) => fetch(...args)
): Promise<ExerciseCatalog> {
  if (!catalogPromise) {
    catalogPromise = fetchImpl(CATALOG_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Could not load the exercise catalog (${res.status})`);
        return (await res.json()) as ExerciseCatalog;
      })
      .catch((err) => {
        catalogPromise = null;
        throw err;
      });
  }
  return catalogPromise;
}

export function resetExerciseCatalogForTests(): void {
  catalogPromise = null;
}

/** Quita tildes y pasa a minúsculas para buscar sin importar acentos. */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

export function displayExerciseName(ex: Pick<ExerciseDefinition, 'name'>): string {
  return ex.name;
}

export function translateMuscle(muscle: string, _catalog?: Pick<ExerciseCatalog, 'muscles'> | null): string {
  void _catalog;
  return MUSCLE_NAMES[muscle] ?? muscle;
}

export function translateEquipment(
  equipment: string,
  catalog?: Pick<ExerciseCatalog, 'equipment'> | null
): string {
  void catalog;
  return EQUIPMENT_NAMES[equipment] ?? equipment;
}

const MUSCLE_NAMES: Record<string, string> = {
  chest: 'Chest', lats: 'Lats', 'middle back': 'Mid back', 'lower back': 'Lower back', traps: 'Traps',
  shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', abs: 'Abs',
  obliques: 'Obliques', quads: 'Quads', hamstrings: 'Hamstrings', glutes: 'Glutes', calves: 'Calves',
  adductors: 'Adductors', abductors: 'Abductors', neck: 'Neck', 'serratus anterior': 'Serratus',
  brachialis: 'Brachialis', soleus: 'Soleus',
};

const EQUIPMENT_NAMES: Record<string, string> = {
  none: 'No equipment', 'ez curl bar': 'EZ curl bar', barbell: 'Barbell', dumbbell: 'Dumbbell',
  'gym mat': 'Gym mat', 'exercise ball': 'Exercise ball', 'medicine ball': 'Medicine ball',
  'pull-up bar': 'Pull-up bar', bench: 'Bench', 'incline bench': 'Incline bench', kettlebell: 'Kettlebell',
  machine: 'Machine', cable: 'Cable', bands: 'Bands', 'foam roll': 'Foam roller', other: 'Other',
};

export const FALLBACK_MUSCLES_ES = MUSCLE_NAMES;

/** Grupos de filtro rápidos (los chips del buscador). */
export const MUSCLE_FILTERS: Array<{ id: string; label: string; muscles: string[] }> = [
  { id: 'chest', label: 'Chest', muscles: ['chest', 'serratus anterior'] },
  { id: 'back', label: 'Back', muscles: ['lats', 'middle back', 'lower back', 'traps'] },
  { id: 'shoulders', label: 'Shoulders', muscles: ['shoulders'] },
  { id: 'arms', label: 'Arms', muscles: ['biceps', 'triceps', 'forearms', 'brachialis'] },
  { id: 'legs', label: 'Legs', muscles: ['quads', 'hamstrings', 'adductors', 'abductors'] },
  { id: 'glutes', label: 'Glutes', muscles: ['glutes'] },
  { id: 'calves', label: 'Calves', muscles: ['calves', 'soleus'] },
  { id: 'core', label: 'Core', muscles: ['abs', 'obliques'] },
];

export interface ExerciseSearchOptions {
  muscleFilter?: string | null;
  limit?: number;
}

/**
 * Búsqueda por palabras: todas las palabras deben aparecer en el nombre en
 * inglés, en español o en los músculos. Los nombres que empiezan por la
 * consulta y los que tienen traducción salen primero.
 */
export function searchExercises<T extends ExerciseDefinition>(
  exercises: readonly T[],
  query: string,
  options: ExerciseSearchOptions = {}
): T[] {
  const { muscleFilter = null, limit = 60 } = options;
  const filterMuscles = muscleFilter
    ? MUSCLE_FILTERS.find((f) => f.id === muscleFilter)?.muscles ?? []
    : null;
  const terms = normalizeText(query).split(/\s+/).filter(Boolean);

  const scored: Array<{ ex: T; score: number }> = [];
  for (const ex of exercises) {
    if (filterMuscles && !ex.primaryMuscles.some((m) => filterMuscles.includes(m))) {
      continue;
    }
    const es = normalizeText(ex.nameEs ?? '');
    const en = normalizeText(ex.name);
    const muscles = normalizeText(
      [...ex.primaryMuscles, ...ex.primaryMuscles.map((m) => FALLBACK_MUSCLES_ES[m] ?? '')].join(' ')
    );
    const haystack = `${es} ${en} ${muscles}`;
    if (!terms.every((t) => haystack.includes(t))) continue;

    let score = 0;
    const q = terms.join(' ');
    if (q && (es === q || en === q)) score += 50;
    if (q && (es.startsWith(q) || en.startsWith(q))) score += 50;
    if (q && (es.includes(q) || en.includes(q))) score += 20;

    if ((ex as Partial<CustomExercise>).custom) score += 30;
    if (ex.category === 'strength') score += 5;
    scored.push({ ex, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      displayExerciseName(a.ex).localeCompare(displayExerciseName(b.ex), 'en')
  );
  return scored.slice(0, limit).map((s) => s.ex);
}

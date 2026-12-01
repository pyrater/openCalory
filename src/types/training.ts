import type { MacroNutrients, WeekdayKey } from './nutrition';
import type { ManualWorkout } from '@/lib/workouts/model';

/** Ejercicio del catálogo local (exercemus, MIT) o creado por el usuario. */
export interface ExerciseDefinition {
  id: string;
  name: string;
  nameEs?: string;
  category: string;
  equipment: string[];
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions?: string[];
}

/** Ejercicio personalizado (se guarda en Dexie y se sincroniza). */
export interface CustomExercise extends ExerciseDefinition {
  custom: true;
  createdAt: number;
  updatedAt: number;
}

/** Un ejercicio dentro de una rutina, con su esquema de doble progresión. */
export interface RoutineExercise {
  id: string;
  exerciseId: string;
  exerciseName: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  /** Incremento de peso cuando se completan todas las series en repMax. */
  weightIncrementKg: number;
  notes?: string;
}

export interface WorkoutRoutine {
  id: string;
  name: string;
  /** Días de la semana a los que está asignada la rutina. */
  weekdays: WeekdayKey[];
  exercises: RoutineExercise[];
  notes?: string;
  archived?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Copia congelada de un ejercicio de la rutina en el momento de entrenar. */
export interface SessionExercise {
  id: string;
  exerciseId: string;
  exerciseName: string;
  order: number;
  targetSets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  weightIncrementKg: number;
  notes?: string;
}

export type WorkoutSessionStatus = 'active' | 'completed';

export interface WorkoutSession {
  id: string;
  routineId: string | null;
  routineName: string;
  title?: string;
  /** Fecha local YYYY-MM-DD. */
  date: string;
  status: WorkoutSessionStatus;
  startedAt: number;
  finishedAt: number | null;
  exercises: SessionExercise[];
  activities?: ManualWorkout[];
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

/** Cada serie es una fila propia: cada cambio se guarda al instante. */
export interface WorkoutSet {
  id: string;
  sessionId: string;
  sessionExerciseId: string;
  exerciseId: string;
  date: string;
  setIndex: number;
  reps: number | null;
  weightKg: number | null;
  rpe: number | null;
  completed: boolean;
  completedAt: number | null;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

/** Elemento del plan de comidas semanal. */
export interface MealPlanEntry {
  id: string;
  weekday: WeekdayKey;
  mealSlot: string;
  kind: 'recipe' | 'food';
  refId: string;
  name: string;
  /** Raciones (recetas) o múltiplos de la ración base (alimentos). */
  servings: number;
  /** Nutrición de UNA ración, congelada al añadir. */
  nutritionPerServing: MacroNutrients;
  createdAt: number;
  updatedAt: number;
}

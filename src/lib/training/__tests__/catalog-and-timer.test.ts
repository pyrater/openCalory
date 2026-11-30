import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  displayExerciseName,
  loadExerciseCatalog,
  normalizeText,
  resetExerciseCatalogForTests,
  searchExercises,
  type ExerciseCatalog,
} from '../catalog';
import { formatClock, getRemainingMs, useRestTimerStore } from '@/stores/rest-timer-store';

const catalog = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../../../public/data/exercises.json'), 'utf8')
) as ExerciseCatalog;

describe('Catálogo local de ejercicios (exercemus, MIT)', () => {
  it('displays the English exercise name even when the match is a Spanish alias', () => {
    const [crunches] = searchExercises(catalog.exercises, 'abdominales crunch');
    expect(crunches.id).toBe('ex:crunches');
    expect(displayExerciseName(crunches)).toBe('Crunches');
  });

  it('incluye el catálogo completo con licencia y traducciones', () => {
    expect(catalog.license).toBe('MIT');
    expect(catalog.exercises.length).toBeGreaterThan(800);
    expect(new Set(catalog.exercises.map((e) => e.id)).size).toBe(catalog.exercises.length);
    expect(catalog.muscles.chest).toBe('Pecho');
    expect(catalog.exercises.filter((e) => e.nameEs).length).toBeGreaterThan(70);
  });

  it('busca en español sin importar tildes ni mayúsculas', () => {
    expect(normalizeText('  Pájaros  ')).toBe('pajaros');
    expect(searchExercises(catalog.exercises, 'press banca')[0].nameEs).toMatch(/^Press banca/);
    expect(searchExercises(catalog.exercises, 'SENTADILLA').some((e) => e.id === 'ex:barbell-squat')).toBe(true);
    expect(searchExercises(catalog.exercises, 'dominadas')[0].id).toBe('ex:pullups');
    expect(searchExercises(catalog.exercises, 'bench press').length).toBeGreaterThan(3);
    expect(searchExercises(catalog.exercises, 'biceps').length).toBeGreaterThan(5);
  });

  it('filtra por grupo muscular', () => {
    const back = searchExercises(catalog.exercises, '', { muscleFilter: 'back', limit: 500 });
    expect(back.length).toBeGreaterThan(20);
    expect(back.every((e) => e.primaryMuscles.some((m) => ['lats', 'middle back', 'lower back', 'traps'].includes(m)))).toBe(true);
  });

  it('carga el catálogo una sola vez y reintenta si falla', async () => {
    resetExerciseCatalogForTests();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Response(JSON.stringify(catalog), { status: 200 }));
    await expect(loadExerciseCatalog(fetchMock)).rejects.toThrow('offline');
    const a = await loadExerciseCatalog(fetchMock);
    const b = await loadExerciseCatalog(fetchMock);
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    resetExerciseCatalogForTests();
  });
});

describe('Temporizador de descanso', () => {
  beforeEach(() => {
    useRestTimerStore.getState().stop();
  });

  it('guarda la hora de fin y sobrevive a una recarga', () => {
    useRestTimerStore.getState().start(90, 'Sentadilla', 1_000);
    expect(useRestTimerStore.getState().endsAt).toBe(91_000);
    const persisted = JSON.parse(localStorage.getItem('nachofit_rest_timer')!);
    expect(persisted).toMatchObject({ endsAt: 91_000, durationSec: 90, label: 'Sentadilla' });
    expect(getRemainingMs(91_000, 31_000)).toBe(60_000);
  });

  it('suma y resta tiempo y se detiene', () => {
    const now = Date.now();
    useRestTimerStore.getState().start(60, '', now);
    useRestTimerStore.getState().addTime(15, now);
    expect(useRestTimerStore.getState().endsAt).toBe(now + 75_000);
    useRestTimerStore.getState().addTime(-200, now);
    expect(useRestTimerStore.getState().endsAt).toBeNull();
    useRestTimerStore.getState().start(30, '', now);
    useRestTimerStore.getState().stop();
    expect(localStorage.getItem('nachofit_rest_timer')).toBeNull();
  });

  it('formatea mm:ss', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(95)).toBe('1:35');
    expect(formatClock(600)).toBe('10:00');
  });
});

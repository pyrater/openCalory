// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { resetServerDbForTests } from '@/lib/db/server-db';
import { GET, POST } from '../route';
import { GET as follow } from '@/app/s/[code]/route';

const endpoint = 'https://diary.test/api/meal-shares';
const snapshot = '#share-meal=' + Buffer.from(JSON.stringify({
  v: 1, category: 'breakfast', entries: [{ name: 'Café oats', amount: 1, unit: 'cup',
    note: 'Private note', nutritionSnapshot: { calories: 300, protein: 10, carbs: 50, fat: 6, fiber: 3, micros: {} } }],
})).toString('base64url');

function post(body: string) {
  return POST(new Request(endpoint, { method: 'POST', body, headers: { Origin: 'https://diary.test' } }));
}

function localDb() {
  vi.stubEnv('TURSO_DATABASE_URL', ':memory:');
  vi.stubEnv('PROFILE_MASTER_KEY', '');
  vi.stubEnv('SYNC_ACCESS_KEY', '');
  vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', '');
}

afterEach(() => {
  resetServerDbForTests();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it('creates a short link, omits private fields on retrieval, and stops resolving the meal after 30 days', async () => {
  localDb();
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  const created = await post(snapshot);
  expect(created.status).toBe(201);
  const { code } = await created.json();
  expect(code).toMatch(/^[A-Za-z0-9_-]{22}$/);
  const handoff = await follow(new Request(`https://diary.test/s/${code}`), { params: Promise.resolve({ code }) });
  expect(handoff.status).toBe(302);
  expect(handoff.headers.get('location')).toBe(`/log#s/${code}`);

  const fetchMeal = () => GET(new Request(`${endpoint}?code=${code}`));
  const meal = await fetchMeal();
  expect(meal.status).toBe(200);
  expect(meal.headers.get('cache-control')).toContain('no-store');
  const decoded = Buffer.from((await meal.text()).split('=')[1], 'base64url').toString('utf8');
  expect(decoded).toContain('Café oats');
  expect(decoded).not.toContain('Private note');
  vi.setSystemTime(new Date('2026-01-31T00:00:00Z'));
  expect((await fetchMeal()).status).toBe(404);
});

it('rejects invalid or oversized snapshots and does not create arbitrary redirects', async () => {
  localDb();
  expect((await post('https://unrelated.example')).status).toBe(400);
  expect((await post(snapshot + 'A'.repeat(9000))).status).toBe(400);
  const handoff = await follow(new Request('https://diary.test/s/invalid'), {
    params: Promise.resolve({ code: 'https://unrelated.example' }),
  });
  expect(handoff.status).toBe(404);
  expect(handoff.headers.get('location')).toBeNull();
});

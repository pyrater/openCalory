import { describe, expect, it } from 'vitest';
import { readAiObjectBody } from '../request-body';

describe('readAiObjectBody', () => {
  it('preserves the malformed JSON response contract', async () => {
    const result = await readAiObjectBody(new Request('http://localhost', { method: 'POST', body: '{' }));
    expect(result.error?.status).toBe(400);
    expect(await result.error?.json()).toEqual({ error: 'Invalid JSON request body' });
    expect(result.error?.headers.get('Cache-Control')).toContain('no-store');
  });

  it('rejects non-object JSON and returns object bodies unchanged', async () => {
    const invalid = await readAiObjectBody(new Request('http://localhost', { method: 'POST', body: '[]' }));
    expect(invalid.error?.status).toBe(400);
    expect(await invalid.error?.json()).toEqual({ error: 'Request body must be a JSON object' });

    const valid = await readAiObjectBody(new Request('http://localhost', { method: 'POST', body: '{"value":1}' }));
    expect(valid.body).toEqual({ value: 1 });
  });
});
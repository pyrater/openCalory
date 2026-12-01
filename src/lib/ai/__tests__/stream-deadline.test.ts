import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callVisionChatCompletionWithMeta, clearAiRuntimeCaches } from '../openai-compat';
import { readAiProgressResult } from '../meal-scan-progress';

describe('AI streaming hard deadline', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('AI_BASE_URL', 'https://provider.example/v1');
    vi.stubEnv('AI_API_KEY', 'fixture-key');
    vi.stubEnv('AI_MODEL', 'primary');
    vi.stubEnv('AI_FALLBACK_MODELS', 'backup');
    clearAiRuntimeCaches();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    clearAiRuntimeCaches();
  });

  it('cuts off a still-active stream at 55 seconds without renewing the limit', async () => {
    let providerSignal: AbortSignal | undefined;
    let writer!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start(controller) { writer = controller; } });
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      providerSignal = init.signal ?? undefined;
      providerSignal?.addEventListener('abort', () => writer.error(providerSignal?.reason), { once: true });
      return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const progress = vi.fn();
    const completion = callVisionChatCompletionWithMeta([], { skipPing: true, onOutput: progress, timeoutMs: null, signal: new AbortController().signal });
    const onError = vi.fn();
    const observed = completion.catch(onError);
    const delta = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"food"}}]}\n\n');

    await vi.advanceTimersByTimeAsync(0);
    writer.enqueue(delta);
    await vi.advanceTimersByTimeAsync(40_000);
    writer.enqueue(delta);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(progress).toHaveBeenCalledWith({ kind: 'chunk', chunks: 2 });
    expect(onError).not.toHaveBeenCalled();
    expect(providerSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 504, message: expect.stringContaining('55 seconds') }));
    expect(providerSignal?.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await observed;
  });

  it('shares the same budget across compatibility fallback and provider failover', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      if (bodies.length === 1) {
        await new Promise(resolve => setTimeout(resolve, 25_000));
        return new Response('Streaming is not supported', { status: 400 });
      }
      if (bodies.length === 2) {
        await new Promise(resolve => setTimeout(resolve, 25_000));
        return new Response('Provider unavailable', { status: 503 });
      }
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const onError = vi.fn();
    const observed = callVisionChatCompletionWithMeta([], {
      skipPing: true, timeoutMs: null, signal: new AbortController().signal, onOutput: vi.fn(),
    }).catch(onError);

    await vi.advanceTimersByTimeAsync(54_999);
    expect(bodies).toMatchObject([{ model: 'primary', stream: true }, { model: 'primary' }, { model: 'backup' }]);
    expect(bodies[1]).not.toHaveProperty('stream');
    expect(onError).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 504 }));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await observed;
  });

  it('does not downgrade streaming when a gateway mentions octet-stream while rejecting response_format', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      return body.response_format
        ? new Response('Upstream provider does not support response_format for octet-stream payload', { status: 400 })
        : new Response(JSON.stringify({ choices: [{ message: { content: 'food' } }] }), { headers: { 'Content-Type': 'application/json' } });
    }));
    await expect(callVisionChatCompletionWithMeta([], { skipPing: true, onOutput: vi.fn() })).resolves.toMatchObject({ content: 'food' });
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toMatchObject({ stream: true });
    expect(bodies[1]).not.toHaveProperty('response_format');
  });
});

it('preserves a plain-text gateway error mislabeled as JSON', async () => {
  const response = new Response('Gateway timed out', { status: 504, headers: { 'Content-Type': 'application/json' } });
  await expect(readAiProgressResult(response, vi.fn(), vi.fn(), 'meal ideas')).resolves.toEqual({
    status: 504, data: { error: 'Gateway timed out' },
  });
});

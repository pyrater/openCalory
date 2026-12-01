import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callVisionChatCompletionWithMeta, clearAiRuntimeCaches } from '../openai-compat';
import { readAiProgressResult } from '../meal-scan-progress';

describe('AI generation deadlines', () => {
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

  it('ends a silent completion at 55 seconds without a progress subscriber', async () => {
    let signal: AbortSignal | null | undefined;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      signal = init.signal;
      return new Promise<Response>((_, reject) => {
        signal?.addEventListener('abort', () => reject(signal?.reason), { once: true });
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const onError = vi.fn();
    const completion = callVisionChatCompletionWithMeta([], { skipPing: true }).catch(onError);
    await vi.advanceTimersByTimeAsync(54_999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 504, reason: 'first_output' }));
    expect(signal?.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await completion;
  });

  it('cuts off a still-active stream at 240 seconds without renewing the limit', async () => {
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
    const completion = callVisionChatCompletionWithMeta([], { skipPing: true, onOutput: progress });
    const onError = vi.fn();
    const observed = completion.catch(onError);
    const delta = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"food"}}]}\n\n');

    await vi.advanceTimersByTimeAsync(0);
    writer.enqueue(delta);
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(45_000);
      expect(providerSignal?.aborted).toBe(false);
      writer.enqueue(delta);
    }
    await vi.advanceTimersByTimeAsync(14_999);
    expect(progress).toHaveBeenCalledWith({ kind: 'chunk', chunks: 6 });
    expect(onError).not.toHaveBeenCalled();
    expect(providerSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 504, message: expect.stringContaining('240 seconds') }));
    expect(providerSignal?.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await observed;
  });

  it('counts reasoning as activity without adding it to the answer', async () => {
    let writer!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start(controller) { writer = controller; } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, {
      headers: { 'Content-Type': 'text/event-stream' },
    })));
    const progress = vi.fn();
    const completion = callVisionChatCompletionWithMeta([], { skipPing: true, onOutput: progress });
    const enc = new TextEncoder();
    await vi.advanceTimersByTimeAsync(50_000);
    writer.enqueue(enc.encode('data: {"choices":[{"delta":{"reasoning_content":"thinking"}}]}\n\n'));
    await vi.advanceTimersByTimeAsync(50_000);
    writer.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"food"}}]}\n\ndata: [DONE]\n\n'));
    await expect(completion).resolves.toMatchObject({ content: 'food' });
    expect(progress.mock.calls.map(([event]) => event)).toEqual([
      { kind: 'headers', streaming: true }, { kind: 'chunk', chunks: 1 },
    ]);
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
      const encoder = new TextEncoder();
      return new Response(new ReadableStream<Uint8Array>({ start(controller) {
        controller.enqueue(encoder.encode('{"choices":['));
        const updates = setInterval(() => controller.enqueue(encoder.encode('{"message":{"content":"food"}},')), 45_000);
        init.signal?.addEventListener('abort', () => {
          clearInterval(updates);
          controller.error(init.signal?.reason);
        }, { once: true });
      } }), { headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const onError = vi.fn();
    const observed = callVisionChatCompletionWithMeta([], {
      skipPing: true,
    }).catch(onError);

    await vi.advanceTimersByTimeAsync(239_999);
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

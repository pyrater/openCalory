// Read OpenAI-compatible SSE without exposing raw model output as UI progress.
export async function readCompletionStream(
  body: ReadableStream<Uint8Array>,
  onChunk: (count: number) => void,
  onActivity?: () => void,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let content = '';
  let finished = false;
  let chunks = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      if (pending.length + content.length > 1_048_576) throw new Error('AI response exceeded the meal scan size limit');
      let separator: RegExpExecArray | null;
      while ((separator = /\r?\n\r?\n/.exec(pending))) {
        const data = pending.slice(0, separator.index).split(/\r?\n/)
          .filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        pending = pending.slice(separator.index + separator[0].length);
        if (!data) continue;
        if (data.trim() === '[DONE]') return content;
        const event = JSON.parse(data);
        if (event?.error) throw new Error('AI provider reported an error during generation');
        const choice = event?.choices?.[0];
        const delta = choice?.delta?.content;
        const reasoning = choice?.delta?.reasoning_content ?? choice?.delta?.reasoning;
        if ((typeof delta === 'string' && delta.trim()) || (typeof reasoning === 'string' && reasoning.trim())) {
          onActivity?.();
        }
        if (typeof delta === 'string' && delta.length > 0) {
          content += delta;
          if (delta.trim()) onChunk(++chunks);
        }
        if (choice?.finish_reason != null) finished = true;
      }
    }
    if (!finished) throw new Error('AI provider closed the stream before completing the response');
    return content;
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('AI provider sent malformed streaming output');
    throw error;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

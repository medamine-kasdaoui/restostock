import { loadEnv } from './env';

type NimMessage = { role: 'system' | 'user'; content: string };

export class NvidiaNimError extends Error {}

export async function askNvidiaNim(messages: NimMessage[]): Promise<string> {
  const { nvidia } = loadEnv();
  if (!nvidia.apiKey) throw new NvidiaNimError('NVIDIA_NIM_NOT_CONFIGURED');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), nvidia.timeoutMs);
  try {
    const response = await fetch(`${nvidia.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${nvidia.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: nvidia.model,
        messages,
        temperature: 0.2,
        top_p: 0.7,
        max_tokens: 700,
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new NvidiaNimError(`NVIDIA_NIM_HTTP_${response.status}`);
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const content = body.choices?.[0]?.message?.content?.trim();
    if (!content) throw new NvidiaNimError('NVIDIA_NIM_EMPTY_RESPONSE');
    return content;
  } catch (error) {
    if (error instanceof NvidiaNimError) throw error;
    throw new NvidiaNimError('NVIDIA_NIM_UNAVAILABLE');
  } finally {
    clearTimeout(timeout);
  }
}

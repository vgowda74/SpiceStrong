import { supabase } from './supabase';

type AnthropicMessageRequest = {
  model: string;
  max_tokens: number;
  system?: string;
  messages: unknown[];
  thinking?: { type: 'adaptive' | 'disabled' };
  output_config?: { effort: 'low' | 'medium' | 'high' };
  tools?: Array<
    | { type: 'web_search_20250305'; name: 'web_search'; max_uses: number }
    | { name: string; description: string; input_schema: { type: 'object'; properties: Record<string, unknown>; required: string[] } }
  >;
  tool_choice?: { type: 'tool'; name: string };
};

export async function invokeAnthropicMessages<T = any>(payload: AnthropicMessageRequest): Promise<T> {
  const { data, error } = await supabase.functions.invoke('anthropic-proxy', {
    body: payload,
  });

  if (error) {
    const edgeMessage = await getFunctionErrorMessage(error);
    throw new Error(userFacingError(edgeMessage));
  }

  if ((data as { error?: string } | null)?.error) {
    const proxyMessage = getApiErrorMessage(data, 'Anthropic proxy failed');
    throw new Error(userFacingError(proxyMessage));
  }

  return data as T;
}

export async function requestFoodPhotoAnalysis(
  request: Pick<AnthropicMessageRequest, 'system' | 'messages'>,
): Promise<string> {
  const response = await invokeAnthropicMessages<{
    content: { type: string; text?: string }[];
  }>({
    ...request,
    model: 'claude-haiku-5-5',
    // The budget includes reasoning tokens as well as the nutrition JSON.
    max_tokens: 3200,
  });
  return response.content.filter(block => block.type === 'text').map(block => block.text).join('');
}

function getApiErrorMessage(data: any, fallback: string): string {
  if (typeof data?.error === 'string') return data.error;
  if (typeof data?.error?.message === 'string') return data.error.message;
  if (typeof data?.message === 'string') return data.message;
  return fallback;
}

async function getFunctionErrorMessage(error: any): Promise<string> {
  const fallback = error?.message || 'Anthropic proxy failed';
  try {
    const context = error?.context;
    if (!context) return fallback;
    const text = await context.text();
    if (!text) return fallback;
    try {
      const parsed = JSON.parse(text);
      return getApiErrorMessage(parsed, fallback);
    } catch {
      return text.slice(0, 220);
    }
  } catch {
    return fallback;
  }
}

function userFacingError(message?: string): string {
  if (/workspace|api.key|authentication|unauthorized|permission|credit balance|billing/i.test(message || '')) {
    return 'AI tools are temporarily unavailable because the service configuration needs attention. Please try again later.';
  }
  if (/network|fetch|connection|timeout/i.test(message || '')) {
    return 'Could not connect to the AI service. Check your internet connection and try again.';
  }
  return 'The AI service could not complete this request. Please try again in a moment.';
}

import type OpenAI from 'openai';

export interface JsonSchemaDefinition {
  name: string;
  strict?: boolean;
  schema: Record<string, unknown>;
}

/** OpenAI structured output — validates schema is present (stale shared dist often yields undefined). */
export function jsonSchemaResponseFormat(
  definition: JsonSchemaDefinition | undefined,
  label: string
): OpenAI.Chat.ChatCompletionCreateParams['response_format'] {
  if (!definition?.name || !definition.schema) {
    throw new Error(
      `[llm:${label}] JSON schema missing — run "npm run build --workspace=@ai-fitness-os/shared" and restart the API`
    );
  }
  return {
    type: 'json_schema',
    json_schema: {
      name: definition.name,
      strict: definition.strict ?? true,
      schema: definition.schema,
    },
  };
}

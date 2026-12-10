import { z } from 'zod';

// Zod contracts for Medi (code name `assistant`, MM104 API, MM107 web client).
// Mirrors media_manipulator_api internal/assistant/events.go and
// internal/handlers/assistant.go (camelCase). Every frame and response is
// parsed here, so a malformed one is dropped instead of rendered. Answer text is
// model-written markdown: render it only through components/assistant/markdown.tsx.

export const AssistantSurfaceSchema = z.enum(['guide', 'studio', 'vector', 'photo']);
export type AssistantSurface = z.infer<typeof AssistantSurfaceSchema>;

export const AssistantActionKindSchema = z.enum([
  'navigate',
  'open_tool',
  'generate_captions',
  'subject_mask',
  'heal',
  'voiceover',
  'derive_audio',
  'export',
  // MM116b: a single-tool job proposal; the card, not the model, shows the numbers.
  'confirm_job',
]);
export type AssistantActionKind = z.infer<typeof AssistantActionKindSchema>;

/**
 * MM115: the browser's meters of the current preview (`context.metrics`, `editResult.metricsBefore/After`).
 * Short identifier names, finite bounded numbers, at most 128 of them and 4 KB serialized: the same
 * limits as the API's `analyze.MetricSet.Validate`.
 */
export const ASSISTANT_METRICS_MAX_BYTES = 4096;
export const AssistantMetricsSchema = z
  .record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/), z.number().finite().min(-1e6).max(1e6))
  .refine((m) => Object.keys(m).length <= 128, 'at most 128 metrics')
  .refine((m) => JSON.stringify(m).length <= ASSISTANT_METRICS_MAX_BYTES, 'metrics are larger than 4 KB');
export type AssistantMetrics = z.infer<typeof AssistantMetricsSchema>;

// ---------------------------------------------------------------------------
// SSE events of POST /api/assistant/chat:
//   meta → (delta | tool)* → [edits | action | ask]* → usage → done
//   meta → … → error
// ---------------------------------------------------------------------------

export const AssistantStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('meta'), conversationId: z.string().nullable(), turnId: z.string(), model: z.string(), promptVersion: z.string().optional() }),
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({ type: z.literal('tool'), name: z.string(), status: z.string() }),
  z.object({ type: z.literal('edits'), callId: z.string(), summary: z.string(), reason: z.string().optional(), ops: z.unknown() }),
  z.object({
    type: z.literal('action'),
    callId: z.string(),
    kind: AssistantActionKindSchema,
    label: z.string(),
    params: z.record(z.string(), z.unknown()).nullish(),
  }),
  z.object({ type: z.literal('ask'), callId: z.string(), question: z.string(), choices: z.array(z.string()).max(4).nullish() }),
  z.object({
    type: z.literal('usage'),
    inputTokens: z.number(),
    outputTokens: z.number(),
    cachedTokens: z.number(),
    costUsd: z.number(),
  }),
  z.object({ type: z.literal('limit'), metric: z.string(), limit: z.number(), upgradePath: z.string() }),
  z.object({
    type: z.literal('done'),
    awaiting: z.literal('edit_result').optional(),
    messageId: z.string().optional(),
    // "static" (the spend-cap answer) | "out_of_scope" (the guide's scope gate); absent for a model answer.
    outcome: z.enum(['static', 'out_of_scope']).optional(),
  }),
  z.object({ type: z.literal('error'), code: z.string(), message: z.string() }),
]);
export type AssistantStreamEvent = z.infer<typeof AssistantStreamEventSchema>;
export type AssistantActionEvent = Extract<AssistantStreamEvent, { type: 'action' }>;
export type AssistantAskEvent = Extract<AssistantStreamEvent, { type: 'ask' }>;
export type AssistantEditsEvent = Extract<AssistantStreamEvent, { type: 'edits' }>;

// ---------------------------------------------------------------------------
// GET /api/assistant/capabilities
// ---------------------------------------------------------------------------

export const AssistantCapabilitiesSchema = z.union([
  z.object({
    enabled: z.literal(true),
    guide: z.object({ enabled: z.boolean() }),
    copilot: z.object({
      enabled: z.boolean(),
      surfaces: z.array(z.string()),
      signedInOnly: z.boolean(),
      editSurfaces: z.array(z.string()).nullish(),
    }),
    turns: z.object({ limit: z.number(), remaining: z.number(), resetsAt: z.string() }),
    frames: z.boolean(),
    maxFrameBytes: z.number(),
    maxMessageChars: z.number(),
    // MM210: edits "Plan my edit" and each step of "Build it" spend (the API's config; absent on an older API).
    costs: z.object({ plan: z.number().int().min(0), buildStep: z.number().int().min(0) }).optional(),
    spendCapReached: z.boolean(),
    // MM113: the build's content hash (persona + capsules + knowledge + op schemas), shown in the panel's info menu.
    promptVersion: z.string().optional(),
  }),
  z.object({ enabled: z.literal(false) }),
]);
export type AssistantCapabilities = z.infer<typeof AssistantCapabilitiesSchema>;

// ---------------------------------------------------------------------------
// Conversations (signed-in, owner only)
// ---------------------------------------------------------------------------

export const AssistantConversationSchema = z.object({
  id: z.string(),
  surface: z.string(),
  projectKind: z.string().nullish(),
  projectId: z.string().nullish(),
  title: z.string().nullish(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AssistantConversation = z.infer<typeof AssistantConversationSchema>;

export const AssistantConversationListSchema = z.object({ conversations: z.array(AssistantConversationSchema) });

/** A stored message's content jsonb (the fields a client may render). */
export const AssistantStoredContentSchema = z
  .object({
    text: z.string().optional(),
    actions: z.array(z.object({ callId: z.string(), kind: z.string(), summary: z.string().optional() })).optional(),
    error: z.string().optional(),
  })
  .passthrough();

export const AssistantStoredMessageSchema = z.object({
  id: z.string(),
  seq: z.number(),
  turnId: z.string(),
  role: z.enum(['user', 'assistant', 'tool']),
  status: z.string(),
  content: AssistantStoredContentSchema,
  createdAt: z.string(),
});
export type AssistantStoredMessage = z.infer<typeof AssistantStoredMessageSchema>;

export const AssistantConversationDetailSchema = z.object({
  conversation: AssistantConversationSchema,
  messages: z.array(AssistantStoredMessageSchema),
});
export type AssistantConversationDetail = z.infer<typeof AssistantConversationDetailSchema>;

// ---------------------------------------------------------------------------
// MM116b: the confirm_job action's params (server-computed; nothing has run)
// ---------------------------------------------------------------------------

export const ConfirmJobParamsSchema = z.object({
  tool: z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/),
  toolName: z.string().max(200).optional(),
  family: z.string().max(60).optional(),
  route: z.string().optional(),
  options: z.record(z.string(), z.unknown()).optional(),
  quota: z.object({
    metric: z.enum(['ops', 'ai_ops']),
    tier: z.string().optional(),
    unlimited: z.boolean().optional(),
    limit: z.number().optional(),
    remaining: z.number().optional(),
    resetsAt: z.string().optional(),
  }),
  queueEstimate: z.object({
    gpu: z.boolean().optional(),
    bucket: z.enum(['none', 'short', 'long', 'unknown']),
    waiting: z.number().optional(),
    running: z.number().optional(),
  }),
});
export type ConfirmJobParams = z.infer<typeof ConfirmJobParamsSchema>;

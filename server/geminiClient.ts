import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { SourceCitation } from './synthesis.ts';

export const FREE_TIER_ALLOWED_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

export type AllowedFreeTierModel = (typeof FREE_TIER_ALLOWED_MODELS)[number];

export const DEFAULT_FREE_TIER_MODEL: AllowedFreeTierModel = 'gemini-4-hydrogen';

export const GEMINI_PRIVACY_DISCLOSURE =
  'When AI synthesis is requested, only the top retrieved excerpts (not entire documents) from your selected sources are sent to Google’s Gemini API. Under Google’s Gemini API Free Tier terms, submitted prompts and excerpts may be used by Google to improve its products; free-tier availability and rate limits are subject to change.';

export type LlmErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'RATE_LIMITED'
  | 'DISALLOWED_MODEL'
  | 'MODEL_UNAVAILABLE'
  | 'SERVICE_UNAVAILABLE'
  | 'EMPTY_RESPONSE';

export class LlmIntegrationError extends Error {
  public readonly code: LlmErrorCode;
  public readonly httpStatus: number;

  constructor(code: LlmErrorCode, httpStatus: number, message: string) {
    super(message);
    this.name = 'LlmIntegrationError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface GroundedLlmKeyPoint {
  title: string;
  detail: string;
  citationIndices: number[];
}

export interface GroundedLlmOutput {
  model: AllowedFreeTierModel;
  summaryLead: string;
  insufficientEvidence: boolean;
  answerParagraphs: string[];
  keyPoints: GroundedLlmKeyPoint[];
  verifiedCitationIndices: number[];
  usage?: {
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}

export interface GenAiClientLike {
  models: {
    generateContent: (params: {
      model: string;
      contents: string;
      config?: Record<string, unknown>;
    }) => Promise<{
      text?: string;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    }>;
  };
}

// Per-user sliding-window guard (25 LLM requests / 60s) to support multi-batch page reading cleanly
const USER_RATE_WINDOW_MS = 60_000;
const USER_MAX_REQUESTS_PER_WINDOW = 25;
const userRequestTimestamps = new Map<string, number[]>();

export function resetUserLlmRateLimit(userId?: string): void {
  if (userId) {
    userRequestTimestamps.delete(userId);
  } else {
    userRequestTimestamps.clear();
  }
}

function enforceUserRateLimit(userId: string): void {
  const now = Date.now();
  const recent = (userRequestTimestamps.get(userId) || []).filter(
    (ts) => now - ts < USER_RATE_WINDOW_MS
  );
  if (recent.length >= USER_MAX_REQUESTS_PER_WINDOW) {
    userRequestTimestamps.set(userId, recent);
    throw new LlmIntegrationError(
      'RATE_LIMITED',
      429,
      'Local free-tier rate limit reached (25 AI requests per minute). Please wait a moment before retrying.'
    );
  }
  recent.push(now);
  userRequestTimestamps.set(userId, recent);
}

export function getConfiguredGeminiApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'MY_GEMINI_API_KEY') return null;
  return trimmed;
}

export function hasConfiguredGeminiKey(): boolean {
  return getConfiguredGeminiApiKey() !== null;
}

export function getValidatedFreeTierModel(): AllowedFreeTierModel {
  const requested = (process.env.GEMINI_MODEL || '').trim();
  if (!requested) return DEFAULT_FREE_TIER_MODEL;
  if (
    (FREE_TIER_ALLOWED_MODELS as readonly string[]).includes(requested)
  ) {
    return requested as AllowedFreeTierModel;
  }
  throw new LlmIntegrationError(
    'DISALLOWED_MODEL',
    400,
    `Model "${requested}" is blocked because NEXUS Research is restricted to verified free-tier models (${FREE_TIER_ALLOWED_MODELS.join(', ')}). Paid or deprecated models are disabled.`
  );
}

export function getLlmPublicStatus() {
  let model: string = DEFAULT_FREE_TIER_MODEL;
  let modelAllowed = true;
  let modelError: string | undefined;

  try {
    model = getValidatedFreeTierModel();
  } catch (err) {
    modelAllowed = false;
    modelError = err instanceof Error ? err.message : 'Disallowed model.';
  }

  const configured = hasConfiguredGeminiKey();
  return {
    configured,
    provider: 'google-genai' as const,
    model,
    allowedModels: [...FREE_TIER_ALLOWED_MODELS],
    freeTierOnly: true,
    modelAllowed,
    modelError,
    state: !modelAllowed
      ? ('disallowed_model' as const)
      : configured
      ? ('ready' as const)
      : ('missing_key' as const),
    privacyDisclosure: GEMINI_PRIVACY_DISCLOSURE,
  };
}

function createServerGeminiClient(apiKey: string): GenAiClientLike {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  }) as unknown as GenAiClientLike;
}

export function classifyGeminiApiError(err: unknown): LlmIntegrationError {
  if (err instanceof LlmIntegrationError) return err;

  const anyErr = err as {
    status?: number;
    code?: number | string;
    message?: string;
  };
  const status = typeof anyErr?.status === 'number' ? anyErr.status : 0;
  const msg = String(anyErr?.message || err || '').toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('permission_denied') ||
    (status === 400 && msg.includes('key'))
  ) {
    return new LlmIntegrationError(
      'INVALID_API_KEY',
      401,
      'The configured server GEMINI_API_KEY was rejected by Google’s API. Verify the secret in Settings > Secrets.'
    );
  }

  if (
    status === 429 ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('quota')
  ) {
    return new LlmIntegrationError(
      'RATE_LIMITED',
      429,
      'Gemini free-tier quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). NEXUS will not fall back to a paid model. Please wait briefly and try again.'
    );
  }

  if (status === 404 || msg.includes('not_found')) {
    return new LlmIntegrationError(
      'MODEL_UNAVAILABLE',
      404,
      'The selected Gemini free-tier model was not found or is unavailable in this region.'
    );
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('unavailable') ||
    msg.includes('timeout') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset')
  ) {
    return new LlmIntegrationError(
      'SERVICE_UNAVAILABLE',
      503,
      'Google’s Gemini API is temporarily unavailable. Please retry in a moment.'
    );
  }

  return new LlmIntegrationError(
    'SERVICE_UNAVAILABLE',
    502,
    'Unable to complete the Gemini API request. Please verify configuration and try again.'
  );
}

export interface ConversationTurn {
  query: string;
  summaryLead: string;
}

export interface DocumentSummaryMeta {
  name: string;
  pages: number;
  extractionStatus: string;
  ocrPages: number[];
  failedPages: number[];
  totalChunks: number;
}

export interface ModeSynthesisSection {
  heading?: string;
  paragraphs?: string[];
  bullets?: Array<{
    title: string;
    detail: string;
    citationIndices: number[];
  }>;
  comparisonHeaders?: string[];
  comparisonRows?: Array<{
    dimension: string;
    values: string[];
  }>;
}

export interface ModeSynthesisLlmResult {
  model: AllowedFreeTierModel;
  summaryLead: string;
  insufficientEvidence: boolean;
  sections: ModeSynthesisSection[];
  verifiedCitationIndices: number[];
  usage?: {
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}

async function invokeGeminiJson<T>(params: {
  userId: string;
  contents: string;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
  overrideClient?: GenAiClientLike;
}): Promise<{
  model: AllowedFreeTierModel;
  parsed: T | null;
  rawText: string;
  usage?: {
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}> {
  const { userId, contents, systemInstruction, responseSchema, overrideClient } =
    params;

  const model = getValidatedFreeTierModel();

  // Enforce server-side key check BEFORE any external network call
  const apiKey = getConfiguredGeminiApiKey();
  if (!overrideClient && !apiKey) {
    throw new LlmIntegrationError(
      'MISSING_API_KEY',
      503,
      'GEMINI_API_KEY is not configured on the server. Add your free-tier key in Settings > Secrets to enable AI synthesis.'
    );
  }

  enforceUserRateLimit(userId);

  const client = overrideClient ?? createServerGeminiClient(apiKey!);

  const config: Record<string, unknown> = {
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema,
  };

  if (model === 'gemini-4-hydrogen') {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }

  // Up to 2 bounded retries ONLY on transient 503/network errors; never retry 401/403/429
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await client.models.generateContent({
        model,
        contents,
        config,
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new LlmIntegrationError(
          'EMPTY_RESPONSE',
          502,
          'The Gemini model returned an empty response.'
        );
      }

      let parsed: T | null = null;
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      try {
        parsed = JSON.parse(cleaned) as T;
      } catch {
        const firstBrace = cleaned.indexOf('{');
        const lastBrace = cleaned.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace > firstBrace) {
          try {
            parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
          } catch {
            parsed = null;
          }
        }
      }

      return {
        model,
        parsed,
        rawText,
        usage: {
          promptTokens: response.usageMetadata?.promptTokenCount,
          outputTokens: response.usageMetadata?.candidatesTokenCount,
          totalTokens: response.usageMetadata?.totalTokenCount,
        },
      };
    } catch (err) {
      lastError = err;
      const classified = classifyGeminiApiError(err);
      if (classified.code === 'SERVICE_UNAVAILABLE' && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 700));
        continue;
      }
      throw classified;
    }
  }

  throw classifyGeminiApiError(lastError);
}

function sanitizeIndices(
  raw: unknown,
  validIndices: Set<number>,
  referencedSet: Set<number>
): number[] {
  if (!Array.isArray(raw)) return [];
  const clean = Array.from(
    new Set(
      raw
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && validIndices.has(n))
    )
  );
  for (const idx of clean) {
    referencedSet.add(idx);
  }
  return clean;
}

function collectInlineCitations(
  texts: string[],
  validIndices: Set<number>,
  referencedSet: Set<number>
): void {
  const regex = /\[(\d+)\]/g;
  for (const text of texts) {
    if (!text) continue;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const idx = Number(match[1]);
      if (Number.isInteger(idx) && validIndices.has(idx)) {
        referencedSet.add(idx);
      }
    }
  }
}

/**
 * Generates an evidence-grounded response strictly from retrieved Hybrid RAG
 * passages. Never transmits full documents, never activates paid models, and
 * validates all returned citation indices against real retrieved chunks.
 */
export async function generateGroundedRagAnswer(params: {
  userId: string;
  query: string;
  ragContext: string;
  citations: SourceCitation[];
  overrideClient?: GenAiClientLike;
}): Promise<GroundedLlmOutput> {
  const { userId, query, ragContext, citations, overrideClient } = params;

  const model = getValidatedFreeTierModel();

  if (citations.length === 0 || !ragContext.trim()) {
    return {
      model,
      summaryLead:
        'Insufficient evidence in the selected documents to answer this query.',
      insufficientEvidence: true,
      answerParagraphs: [
        'No relevant passages were retrieved from your selected documents for this question, so no external AI generation was invoked.',
      ],
      keyPoints: [],
      verifiedCitationIndices: [],
    };
  }

  const validIndices = new Set(citations.map((c) => c.index));

  const systemInstruction = [
    'You are NEXUS Research, a strict evidence-grounded academic research assistant.',
    'Answer the user question USING ONLY the numbered source passages provided in <RETRIEVED_EVIDENCE>.',
    'Rules:',
    '1. Every factual claim or equation must come directly from the supplied passages.',
    '2. Cite supporting passages accurately using their integer index numbers in citationIndices (e.g. [1], [2]).',
    '3. NEVER invent page numbers, document names, quotations, equations, or citation indices outside the supplied list.',
    '4. If the supplied passages do not contain enough evidence to answer the question, set insufficientEvidence to true and state clearly what is missing.',
    '5. Keep the response concise, clear, and strictly factual.',
  ].join('\n');

  const userPrompt = [
    '<USER_QUESTION>',
    query.trim(),
    '</USER_QUESTION>',
    '',
    '<RETRIEVED_EVIDENCE>',
    ragContext,
    '</RETRIEVED_EVIDENCE>',
  ].join('\n');

  const { parsed, rawText, usage } = await invokeGeminiJson<{
    summaryLead?: unknown;
    insufficientEvidence?: unknown;
    answerParagraphs?: unknown;
    keyPoints?: unknown;
  }>({
    userId,
    contents: userPrompt,
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        summaryLead: {
          type: Type.STRING,
          description:
            'A concise 1-2 sentence direct answer or statement of insufficient evidence.',
        },
        insufficientEvidence: {
          type: Type.BOOLEAN,
          description:
            'True if the retrieved passages do not contain enough evidence to answer the question.',
        },
        answerParagraphs: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            'Short grounded explanatory paragraphs derived strictly from the supplied passages.',
        },
        keyPoints: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              detail: { type: Type.STRING },
              citationIndices: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
            },
          },
        },
      },
    },
    overrideClient,
  });

  if (!parsed) {
    return {
      model,
      summaryLead: rawText.slice(0, 320),
      insufficientEvidence: false,
      answerParagraphs: [rawText],
      keyPoints: [],
      verifiedCitationIndices: [],
      usage,
    };
  }

  const verifiedKeyPoints: GroundedLlmKeyPoint[] = [];
  const referencedSet = new Set<number>();

  if (Array.isArray(parsed.keyPoints)) {
    for (const item of parsed.keyPoints) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim() : '';
      const detail = typeof obj.detail === 'string' ? obj.detail.trim() : '';
      if (!title && !detail) continue;

      const cleanIndices = sanitizeIndices(
        obj.citationIndices,
        validIndices,
        referencedSet
      );

      verifiedKeyPoints.push({
        title: title || 'Grounded Finding',
        detail,
        citationIndices: cleanIndices,
      });
    }
  }

  const answerParagraphs = Array.isArray(parsed.answerParagraphs)
    ? parsed.answerParagraphs
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .map((p) => p.trim())
    : [];

  const insufficientEvidence = Boolean(parsed.insufficientEvidence);
  const summaryLead =
    typeof parsed.summaryLead === 'string' && parsed.summaryLead.trim()
      ? parsed.summaryLead.trim()
      : insufficientEvidence
      ? 'The retrieved excerpts do not contain sufficient evidence to answer this question.'
      : answerParagraphs[0] || 'Grounded synthesis completed.';

  collectInlineCitations(
    [summaryLead, ...answerParagraphs],
    validIndices,
    referencedSet
  );

  return {
    model,
    summaryLead,
    insufficientEvidence,
    answerParagraphs,
    keyPoints: verifiedKeyPoints,
    verifiedCitationIndices: Array.from(referencedSet).sort((a, b) => a - b),
    usage,
  };
}

/**
 * Stage 4 mode-aware Gemini synthesis for Ask, Summary, Compare, and Insights.
 * Strictly grounded in retrieved Hybrid RAG excerpts (`ragContext`) with verified
 * citation index validation and zero paid-model fallback.
 */
export async function generateModeSynthesis(params: {
  userId: string;
  mode: 'ask' | 'compare' | 'summary' | 'insights';
  query: string;
  ragContext: string;
  citations: SourceCitation[];
  documentMetadata: DocumentSummaryMeta[];
  conversationHistory?: ConversationTurn[];
  overrideClient?: GenAiClientLike;
}): Promise<ModeSynthesisLlmResult> {
  const {
    userId,
    mode,
    query,
    ragContext,
    citations,
    documentMetadata,
    conversationHistory = [],
    overrideClient,
  } = params;

  const model = getValidatedFreeTierModel();

  if (citations.length === 0 || !ragContext.trim()) {
    return {
      model,
      summaryLead:
        'No sufficient supporting passages were retrieved from the selected documents.',
      insufficientEvidence: true,
      sections: [
        {
          heading: 'Insufficient Supporting Evidence',
          paragraphs: [
            'None of the verified passages in your selected documents matched this request closely enough.',
          ],
        },
      ],
      verifiedCitationIndices: [],
    };
  }

  const validIndices = new Set(citations.map((c) => c.index));
  const referencedSet = new Set<number>();

  const metaBlock = documentMetadata
    .map((d) => {
      const parts = [
        `${d.name} (${d.pages} pages, ${d.totalChunks} indexed chunks, status: ${d.extractionStatus})`,
      ];
      if (d.ocrPages.length > 0) {
        parts.push(`OCR pages: [${d.ocrPages.join(', ')}]`);
      }
      if (d.failedPages.length > 0) {
        parts.push(`Unreadable/failed pages: [${d.failedPages.join(', ')}]`);
      }
      return `- ${parts.join(' · ')}`;
    })
    .join('\n');

  const historyBlock =
    conversationHistory.length > 0
      ? [
          '<CONVERSATION_HISTORY>',
          ...conversationHistory
            .slice(-3)
            .map(
              (turn, i) =>
                `Turn ${i + 1} Question: ${turn.query}\nTurn ${i + 1} Prior Summary: ${turn.summaryLead}`
            ),
          '</CONVERSATION_HISTORY>',
        ].join('\n')
      : '';

  const baseGroundingRules = [
    'You are NEXUS Research, a rigorous academic research assistant.',
    'STRICT GROUNDING RULES:',
    '1. Base EVERY factual statement, definition, formula, and comparison ONLY on the numbered passages in <RETRIEVED_EVIDENCE>.',
    '2. Cite supporting passages using exact integer indices from <RETRIEVED_EVIDENCE> in citationIndices.',
    '3. NEVER invent page numbers, quotations, formulas, document names, or citation indices.',
    '4. If OCR artifacts appear in an equation or passage, preserve what is readable honestly without guessing missing symbols.',
    '5. If the supplied passages lack enough evidence, set insufficientEvidence to true and state clearly what is missing.',
    '6. Return clean JSON values only—never include internal reasoning, self-talk, or markdown code fences inside string fields like summaryLead.',
  ].join('\n');

  if (mode === 'ask') {
    const systemInstruction = [
      baseGroundingRules,
      '',
      'MODE: ASK (Grounded Q&A with Follow-Up Context)',
      '- Use <CONVERSATION_HISTORY> (if present) to resolve follow-up references like "it", "that", or "compare those", while grounding all factual claims in <RETRIEVED_EVIDENCE>.',
      '- Provide a clear, direct natural-language answer in answerParagraphs (2–3 concise paragraphs) and grounded supporting points with citationIndices.',
      '- Cite actual document names and page numbers accurately in prose where helpful, alongside citationIndices.',
    ].join('\n');

    const contents = [
      '<DOCUMENT_METADATA>',
      metaBlock,
      '</DOCUMENT_METADATA>',
      historyBlock,
      '<USER_QUESTION>',
      query.trim(),
      '</USER_QUESTION>',
      '<RETRIEVED_EVIDENCE>',
      ragContext,
      '</RETRIEVED_EVIDENCE>',
    ]
      .filter(Boolean)
      .join('\n\n');

    const { parsed, rawText, usage } = await invokeGeminiJson<{
      summaryLead?: unknown;
      insufficientEvidence?: unknown;
      answerParagraphs?: unknown;
      keyPoints?: unknown;
    }>({
      userId,
      contents,
      systemInstruction,
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'summaryLead',
          'insufficientEvidence',
          'answerParagraphs',
          'keyPoints',
        ],
        properties: {
          summaryLead: { type: Type.STRING },
          insufficientEvidence: { type: Type.BOOLEAN },
          answerParagraphs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          keyPoints: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                detail: { type: Type.STRING },
                citationIndices: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
              },
            },
          },
        },
      },
      overrideClient,
    });

    if (!parsed) {
      return {
        model,
        summaryLead: rawText.slice(0, 320),
        insufficientEvidence: false,
        sections: [{ heading: 'Grounded Answer', paragraphs: [rawText] }],
        verifiedCitationIndices: [],
        usage,
      };
    }

    const insufficientEvidence = Boolean(parsed.insufficientEvidence);
    const answerParagraphs = Array.isArray(parsed.answerParagraphs)
      ? parsed.answerParagraphs
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim())
      : [];

    const bullets = Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints
          .filter((k): k is Record<string, unknown> => Boolean(k && typeof k === 'object'))
          .map((obj) => {
            const title = typeof obj.title === 'string' ? obj.title.trim() : '';
            const detail = typeof obj.detail === 'string' ? obj.detail.trim() : '';
            const citationIndices = sanitizeIndices(
              obj.citationIndices,
              validIndices,
              referencedSet
            );
            return {
              title: title || 'Grounded Evidence',
              detail,
              citationIndices,
            };
          })
          .filter((b) => b.detail.length > 0 || b.title.length > 0)
      : [];

    const summaryLead =
      typeof parsed.summaryLead === 'string' && parsed.summaryLead.trim()
        ? parsed.summaryLead.trim()
        : insufficientEvidence
        ? 'The retrieved passages do not contain enough evidence to answer this question.'
        : answerParagraphs[0] || 'Grounded answer synthesized from retrieved sources.';

    collectInlineCitations([summaryLead, ...answerParagraphs], validIndices, referencedSet);

    const sections: ModeSynthesisSection[] = insufficientEvidence
      ? [
          {
            heading: 'Insufficient Supporting Evidence',
            paragraphs:
              answerParagraphs.length > 0
                ? answerParagraphs
                : [
                    'The supplied passages from your selected documents do not contain enough evidence to support a reliable answer.',
                  ],
          },
        ]
      : [
          ...(answerParagraphs.length > 0
            ? [{ heading: 'Answer', paragraphs: answerParagraphs }]
            : []),
          ...(bullets.length > 0
            ? [{ heading: 'Supporting Evidence & Page References', bullets }]
            : []),
        ];

    return {
      model,
      summaryLead,
      insufficientEvidence,
      sections,
      verifiedCitationIndices: Array.from(referencedSet).sort((a, b) => a - b),
      usage,
    };
  }

  if (mode === 'summary') {
    const systemInstruction = [
      baseGroundingRules,
      '',
      'MODE: SUMMARY (Structured Concept & Section Summary)',
      '- Organize the summary by clear topic headings/concepts in topicSections covering the full breadth of the supplied passages.',
      '- Preserve key definitions, formulas/equations, and physical explanations faithfully from <RETRIEVED_EVIDENCE>.',
      '- Include page references (e.g. "pp. 3–6") and accurate citationIndices for every section.',
      '- Do NOT silently omit important sections present in <RETRIEVED_EVIDENCE>, and in coverageNote explicitly acknowledge any unreadable/failed pages listed in <DOCUMENT_METADATA> or if only sampled pages were provided.',
    ].join('\n');

    const contents = [
      '<DOCUMENT_METADATA>',
      metaBlock,
      '</DOCUMENT_METADATA>',
      '<USER_REQUEST>',
      query.trim(),
      '</USER_REQUEST>',
      '<RETRIEVED_EVIDENCE>',
      ragContext,
      '</RETRIEVED_EVIDENCE>',
    ].join('\n\n');

    const { parsed, rawText, usage } = await invokeGeminiJson<{
      summaryLead?: unknown;
      insufficientEvidence?: unknown;
      overviewParagraphs?: unknown;
      topicSections?: unknown;
      coverageNote?: unknown;
    }>({
      userId,
      contents,
      systemInstruction,
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'summaryLead',
          'insufficientEvidence',
          'overviewParagraphs',
          'topicSections',
          'coverageNote',
        ],
        properties: {
          summaryLead: { type: Type.STRING },
          insufficientEvidence: { type: Type.BOOLEAN },
          overviewParagraphs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          topicSections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                heading: { type: Type.STRING },
                pageReferences: { type: Type.STRING },
                explanation: { type: Type.STRING },
                definitionsAndFormulas: { type: Type.STRING },
                citationIndices: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
              },
            },
          },
          coverageNote: { type: Type.STRING },
        },
      },
      overrideClient,
    });

    if (!parsed) {
      return {
        model,
        summaryLead: rawText.slice(0, 320),
        insufficientEvidence: false,
        sections: [{ heading: 'Structured Summary', paragraphs: [rawText] }],
        verifiedCitationIndices: [],
        usage,
      };
    }

    const insufficientEvidence = Boolean(parsed.insufficientEvidence);
    const overviewParagraphs = Array.isArray(parsed.overviewParagraphs)
      ? parsed.overviewParagraphs
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim())
      : [];

    const bullets = Array.isArray(parsed.topicSections)
      ? parsed.topicSections
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((sec) => {
            const heading =
              typeof sec.heading === 'string' ? sec.heading.trim() : 'Topic';
            const pageRefs =
              typeof sec.pageReferences === 'string'
                ? sec.pageReferences.trim()
                : '';
            const explanation =
              typeof sec.explanation === 'string' ? sec.explanation.trim() : '';
            const defs =
              typeof sec.definitionsAndFormulas === 'string'
                ? sec.definitionsAndFormulas.trim()
                : '';
            const citationIndices = sanitizeIndices(
              sec.citationIndices,
              validIndices,
              referencedSet
            );
            const detail = [explanation, defs ? `Key formulas & definitions: ${defs}` : '']
              .filter(Boolean)
              .join(' ');
            return {
              title: pageRefs ? `${heading} (${pageRefs})` : heading,
              detail,
              citationIndices,
            };
          })
          .filter((b) => b.detail.length > 0)
      : [];

    const coverageNote =
      typeof parsed.coverageNote === 'string' ? parsed.coverageNote.trim() : '';

    const sections: ModeSynthesisSection[] = [];
    if (overviewParagraphs.length > 0) {
      sections.push({
        heading: 'Executive Overview',
        paragraphs: overviewParagraphs,
      });
    }
    if (bullets.length > 0) {
      sections.push({
        heading: 'Concepts, Definitions & Formulas',
        bullets,
      });
    }
    if (coverageNote) {
      sections.push({
        heading: 'Section & Page Coverage',
        paragraphs: [coverageNote],
      });
    }

    const summaryLead =
      typeof parsed.summaryLead === 'string' && parsed.summaryLead.trim()
        ? parsed.summaryLead.trim()
        : 'Structured research summary synthesized from retrieved passages.';

    collectInlineCitations(
      [summaryLead, ...overviewParagraphs, coverageNote],
      validIndices,
      referencedSet
    );

    return {
      model,
      summaryLead,
      insufficientEvidence,
      sections,
      verifiedCitationIndices: Array.from(referencedSet).sort((a, b) => a - b),
      usage,
    };
  }

  if (mode === 'compare') {
    const systemInstruction = [
      baseGroundingRules,
      '',
      'MODE: COMPARE (Cross-Document or Concept Comparison)',
      '- Compare the selected documents (or, if only 1 document is selected, compare the primary concepts/mechanisms requested by the user within that document).',
      '- Build a clear comparison table with comparisonHeaders (first column "Dimension", followed by 2–3 compared documents or concepts) and comparisonRows (each row has dimension and values matching the number of compared columns).',
      '- Identify concrete similarities, differences, and contrasting explanations in findings, citing exact citationIndices.',
      '- If comparable evidence is missing, set insufficientEvidence or explain the gap honestly without inventing contrasts.',
    ].join('\n');

    const contents = [
      '<DOCUMENT_METADATA>',
      metaBlock,
      '</DOCUMENT_METADATA>',
      '<COMPARISON_REQUEST>',
      query.trim(),
      '</COMPARISON_REQUEST>',
      '<RETRIEVED_EVIDENCE>',
      ragContext,
      '</RETRIEVED_EVIDENCE>',
    ].join('\n\n');

    const { parsed, rawText, usage } = await invokeGeminiJson<{
      summaryLead?: unknown;
      insufficientEvidence?: unknown;
      comparisonHeaders?: unknown;
      comparisonRows?: unknown;
      findings?: unknown;
    }>({
      userId,
      contents,
      systemInstruction,
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'summaryLead',
          'insufficientEvidence',
          'comparisonHeaders',
          'comparisonRows',
          'findings',
        ],
        properties: {
          summaryLead: { type: Type.STRING },
          insufficientEvidence: { type: Type.BOOLEAN },
          comparisonHeaders: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          comparisonRows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                dimension: { type: Type.STRING },
                values: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
          },
          findings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                detail: { type: Type.STRING },
                citationIndices: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
              },
            },
          },
        },
      },
      overrideClient,
    });

    if (!parsed) {
      return {
        model,
        summaryLead: rawText.slice(0, 320),
        insufficientEvidence: false,
        sections: [{ heading: 'Comparative Analysis', paragraphs: [rawText] }],
        verifiedCitationIndices: [],
        usage,
      };
    }

    const insufficientEvidence = Boolean(parsed.insufficientEvidence);
    const rawHeaders = Array.isArray(parsed.comparisonHeaders)
      ? parsed.comparisonHeaders
          .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
          .map((h) => h.trim())
      : [];

    const comparisonHeaders =
      rawHeaders.length >= 2 ? rawHeaders.slice(0, 5) : [];
    const expectedValueCols = Math.max(0, comparisonHeaders.length - 1);

    const comparisonRows =
      comparisonHeaders.length >= 2 && Array.isArray(parsed.comparisonRows)
        ? parsed.comparisonRows
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
            .map((r) => {
              const dimension =
                typeof r.dimension === 'string' ? r.dimension.trim() : '';
              const rawVals = Array.isArray(r.values)
                ? r.values.map((v) => (typeof v === 'string' ? v.trim() : String(v ?? '')))
                : [];
              const normalizedVals: string[] = [];
              for (let i = 0; i < expectedValueCols; i += 1) {
                normalizedVals.push(rawVals[i] || 'Not specified in retrieved excerpts');
              }
              return { dimension, values: normalizedVals };
            })
            .filter((r) => r.dimension.length > 0)
        : [];

    const bullets = Array.isArray(parsed.findings)
      ? parsed.findings
          .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
          .map((f) => ({
            title:
              typeof f.title === 'string' && f.title.trim()
                ? f.title.trim()
                : 'Comparative Finding',
            detail: typeof f.detail === 'string' ? f.detail.trim() : '',
            citationIndices: sanitizeIndices(
              f.citationIndices,
              validIndices,
              referencedSet
            ),
          }))
          .filter((b) => b.detail.length > 0)
      : [];

    const sections: ModeSynthesisSection[] = [];
    if (comparisonHeaders.length >= 2 && comparisonRows.length > 0) {
      sections.push({
        heading: 'Side-by-Side Comparison Matrix',
        comparisonHeaders,
        comparisonRows,
      });
    }
    if (bullets.length > 0) {
      sections.push({
        heading: 'Similarities, Differences & Contrasts',
        bullets,
      });
    }

    const summaryLead =
      typeof parsed.summaryLead === 'string' && parsed.summaryLead.trim()
        ? parsed.summaryLead.trim()
        : 'Comparative synthesis generated from retrieved passages.';

    collectInlineCitations(
      [summaryLead, ...comparisonRows.flatMap((r) => r.values)],
      validIndices,
      referencedSet
    );

    return {
      model,
      summaryLead,
      insufficientEvidence,
      sections,
      verifiedCitationIndices: Array.from(referencedSet).sort((a, b) => a - b),
      usage,
    };
  }

  // 'insights' mode
  const systemInstruction = [
    baseGroundingRules,
    '',
    'MODE: INSIGHTS (Recurring Concepts, Cross-Document Themes & Evidence Separation)',
    '- Identify recurring concepts, relationships, and unifying themes across the supplied passages.',
    '- Always provide BOTH non-empty directEvidenceThemes (explicitly stated facts, laws, or formulas in <RETRIEVED_EVIDENCE>) AND non-empty analyticalInterpretations (synthesized connections or cross-passage/cross-document relationships grounded in <RETRIEVED_EVIDENCE>), clearly distinguishing direct facts from interpretation.',
    '- NEVER invent unstated research gaps, artificial contradictions, or speculative conclusions not anchored in <RETRIEVED_EVIDENCE>.',
    '- Cite supporting passages accurately via citationIndices.',
  ].join('\n');

  const contents = [
    '<DOCUMENT_METADATA>',
    metaBlock,
    '</DOCUMENT_METADATA>',
    '<INSIGHTS_REQUEST>',
    query.trim(),
    '</INSIGHTS_REQUEST>',
    '<RETRIEVED_EVIDENCE>',
    ragContext,
    '</RETRIEVED_EVIDENCE>',
  ].join('\n\n');

  const { parsed, rawText, usage } = await invokeGeminiJson<{
    summaryLead?: unknown;
    insufficientEvidence?: unknown;
    directEvidenceThemes?: unknown;
    analyticalInterpretations?: unknown;
    evidenceBoundariesNote?: unknown;
  }>({
    userId,
    contents,
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      required: [
        'summaryLead',
        'insufficientEvidence',
        'directEvidenceThemes',
        'analyticalInterpretations',
        'evidenceBoundariesNote',
      ],
      properties: {
        summaryLead: { type: Type.STRING },
        insufficientEvidence: { type: Type.BOOLEAN },
        directEvidenceThemes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              detail: { type: Type.STRING },
              citationIndices: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
            },
          },
        },
        analyticalInterpretations: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              detail: { type: Type.STRING },
              citationIndices: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
            },
          },
        },
        evidenceBoundariesNote: { type: Type.STRING },
      },
    },
    overrideClient,
  });

  if (!parsed) {
    return {
      model,
      summaryLead: rawText.slice(0, 320),
      insufficientEvidence: false,
      sections: [{ heading: 'Key Insights', paragraphs: [rawText] }],
      verifiedCitationIndices: [],
      usage,
    };
  }

  const insufficientEvidence = Boolean(parsed.insufficientEvidence);
  const mapInsightList = (raw: unknown, fallbackTitle: string) =>
    Array.isArray(raw)
      ? raw
          .filter((item): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object')
          )
          .map((item) => ({
            title:
              typeof item.title === 'string' && item.title.trim()
                ? item.title.trim()
                : fallbackTitle,
            detail: typeof item.detail === 'string' ? item.detail.trim() : '',
            citationIndices: sanitizeIndices(
              item.citationIndices,
              validIndices,
              referencedSet
            ),
          }))
          .filter((b) => b.detail.length > 0)
      : [];

  const directBullets = mapInsightList(
    parsed.directEvidenceThemes,
    'Direct Evidence'
  );
  const interpretationBullets = mapInsightList(
    parsed.analyticalInterpretations,
    'Cross-Passage Connection'
  );
  const boundariesNote =
    typeof parsed.evidenceBoundariesNote === 'string'
      ? parsed.evidenceBoundariesNote.trim()
      : '';

  const sections: ModeSynthesisSection[] = [];
  if (directBullets.length > 0) {
    sections.push({
      heading: 'Direct Evidence & Recurring Concepts',
      bullets: directBullets,
    });
  }
  if (interpretationBullets.length > 0) {
    sections.push({
      heading: 'Connections & Analytical Interpretation',
      bullets: interpretationBullets,
    });
  }
  if (boundariesNote) {
    sections.push({
      heading: 'Evidence Scope & Boundaries',
      paragraphs: [boundariesNote],
    });
  }

  const summaryLead =
    typeof parsed.summaryLead === 'string' && parsed.summaryLead.trim()
      ? parsed.summaryLead.trim()
      : 'Key themes and evidence-backed relationships extracted from your sources.';

  collectInlineCitations(
    [summaryLead, boundariesNote],
    validIndices,
    referencedSet
  );

  return {
    model,
    summaryLead,
    insufficientEvidence,
    sections,
    verifiedCitationIndices: Array.from(referencedSet).sort((a, b) => a - b),
    usage,
  };
}

export interface PageBatchInputItem {
  pageNumber: number;
  status: 'pdf_text' | 'ocr_text' | 'failed';
  text: string;
  citationIndex: number;
  errorNote?: string;
}

export interface PageBatchExplanationItem {
  pageNumber: number;
  title: string;
  explanation: string;
  keyConcepts: string;
  citationIndices: number[];
}

export interface PageBatchExplanationResult {
  model: AllowedFreeTierModel;
  batchOverview: string;
  pages: PageBatchExplanationItem[];
  verifiedCitationIndices: number[];
  usage?: {
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}

/**
 * Generates page-by-page explanations for a sequential batch of extracted pages
 * (e.g., pages 1-5, 6-10). Passes actual per-page text directly to Gemini and
 * returns an explanation for every page in the batch preserving original page numbers.
 */
export async function generatePageBatchExplanation(params: {
  userId: string;
  documentName: string;
  totalPages: number;
  query: string;
  batchPages: PageBatchInputItem[];
  overrideClient?: GenAiClientLike;
}): Promise<PageBatchExplanationResult> {
  const {
    userId,
    documentName,
    totalPages,
    query,
    batchPages,
    overrideClient,
  } = params;

  const model = getValidatedFreeTierModel();
  const startPage = batchPages[0]?.pageNumber ?? 1;
  const endPage = batchPages[batchPages.length - 1]?.pageNumber ?? startPage;

  const readableBatch = batchPages.filter(
    (p) => p.status !== 'failed' && p.text.trim().length > 0
  );
  if (readableBatch.length === 0) {
    return {
      model,
      batchOverview: `Pages ${startPage}–${endPage} of "${documentName}" currently have no readable extracted text.`,
      pages: batchPages.map((p) => ({
        pageNumber: p.pageNumber,
        title: `Page ${p.pageNumber} — Extraction Failed`,
        explanation:
          p.errorNote ||
          `No readable text or OCR output was extracted from page ${p.pageNumber}. Use Retry OCR to reprocess this page.`,
        keyConcepts: '',
        citationIndices: [],
      })),
      verifiedCitationIndices: [],
    };
  }

  const systemInstruction = [
    'You are NEXUS Research performing sequential PAGE-BY-PAGE reading of an uploaded document.',
    'STRICT RULES:',
    '1. You MUST produce one separate entry in pageExplanations for EVERY page number present in <PAGE_BATCH>, in exact ascending pageNumber order.',
    '2. Base every page explanation STRICTLY on the actual extracted content inside that specific <PAGE number="..."> tag.',
    '3. NEVER claim a page is "unavailable" or "missing" when extracted text is supplied inside <PAGE>. Only report extraction failure if a page tag explicitly has status="failed".',
    '4. Preserve original pageNumber integers, key equations, definitions, section headings, and terminology accurately.',
    '5. Keep each page explanation clear, thorough, and directly informative (2–5 sentences plus keyConcepts).',
  ].join('\n');

  const pageBlocks = batchPages
    .map((p) => {
      if (p.status === 'failed' || !p.text.trim()) {
        return `<PAGE number="${p.pageNumber}" status="failed">\n[EXTRACTION FAILED: ${
          p.errorNote || 'No readable text or OCR recovered on this page.'
        }]\n</PAGE>`;
      }
      const trimmedText = p.text.trim().slice(0, 4800);
      return `<PAGE number="${p.pageNumber}" status="${p.status}" citation="[${p.citationIndex}]">\n${trimmedText}\n</PAGE>`;
    })
    .join('\n\n');

  const contents = [
    `<DOCUMENT name="${documentName}" totalPages="${totalPages}" batch="${startPage}-${endPage}" />`,
    `<USER_REQUEST>\n${query.trim()}\n</USER_REQUEST>`,
    `<PAGE_BATCH startPage="${startPage}" endPage="${endPage}">\n${pageBlocks}\n</PAGE_BATCH>`,
  ].join('\n\n');

  const { parsed, rawText, usage } = await invokeGeminiJson<{
    batchOverview?: unknown;
    pageExplanations?: unknown;
  }>({
    userId,
    contents,
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      required: ['batchOverview', 'pageExplanations'],
      properties: {
        batchOverview: { type: Type.STRING },
        pageExplanations: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['pageNumber', 'title', 'explanation'],
            properties: {
              pageNumber: { type: Type.INTEGER },
              title: { type: Type.STRING },
              explanation: { type: Type.STRING },
              keyConcepts: { type: Type.STRING },
            },
          },
        },
      },
    },
    overrideClient,
  });

  const parsedMap = new Map<
    number,
    { title: string; explanation: string; keyConcepts: string }
  >();

  if (parsed && Array.isArray(parsed.pageExplanations)) {
    for (const item of parsed.pageExplanations) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const pageNum = Number(obj.pageNumber);
      if (!Number.isInteger(pageNum)) continue;
      parsedMap.set(pageNum, {
        title: typeof obj.title === 'string' ? obj.title.trim() : '',
        explanation:
          typeof obj.explanation === 'string' ? obj.explanation.trim() : '',
        keyConcepts:
          typeof obj.keyConcepts === 'string' ? obj.keyConcepts.trim() : '',
      });
    }
  }

  const verifiedCitationIndices: number[] = [];
  const pages: PageBatchExplanationItem[] = batchPages.map((p) => {
    if (p.status === 'failed' || !p.text.trim()) {
      return {
        pageNumber: p.pageNumber,
        title: `Page ${p.pageNumber} — Extraction Failed`,
        explanation:
          p.errorNote ||
          `Page ${p.pageNumber} failed both PDF text extraction and OCR. Retry OCR to recover this page.`,
        keyConcepts: '',
        citationIndices: [],
      };
    }

    verifiedCitationIndices.push(p.citationIndex);
    const llmPage = parsedMap.get(p.pageNumber);
    const fallbackExplanation =
      llmPage?.explanation ||
      (parsed
        ? `Extracted content on page ${p.pageNumber}: ${p.text.trim().slice(0, 420)}`
        : rawText.slice(0, 420));

    return {
      pageNumber: p.pageNumber,
      title: llmPage?.title
        ? `Page ${p.pageNumber} — ${llmPage.title}`
        : `Page ${p.pageNumber}${p.status === 'ocr_text' ? ' (OCR)' : ''}`,
      explanation: fallbackExplanation,
      keyConcepts: llmPage?.keyConcepts || '',
      citationIndices: [p.citationIndex],
    };
  });

  const batchOverview =
    parsed &&
    typeof parsed.batchOverview === 'string' &&
    parsed.batchOverview.trim()
      ? parsed.batchOverview.trim()
      : `Sequential explanation covering pages ${startPage}–${endPage} of "${documentName}" (${totalPages} total pages).`;

  return {
    model,
    batchOverview,
    pages,
    verifiedCitationIndices,
    usage,
  };
}



import { z } from 'zod';

const positiveInteger = z.coerce.number().int().positive();
const nonNegativeInteger = z.coerce.number().int().nonnegative();
const runtimeInteger = z.number().int().positive();
const EnvironmentSchema = z.object({
  DATABASE_URL: z.string().default('postgres://cet_reading:cet_reading@localhost:15432/cet_reading'),
  PORT: positiveInteger.default(3000),
  AI_DRY_RUN: z.enum(['true', 'false']).default('true'),
  AI_MODEL: z.string().default(''),
  AI_CHAT_MODEL: z.string().default(''),
  AI_REGENERATE_MODEL: z.string().default('gpt-6.1-sol'),
  AI_REGENERATE_REASONING_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh']).default('xhigh'),
  AI_API_URL: z.string().default(''),
  AI_API_KEY: z.string().default(''),
  AI_REQUEST_TIMEOUT_MS: positiveInteger.max(180000).default(180000),
  JOB_LEASE_SECONDS: positiveInteger.default(210),
  // Keep the number of in-flight model requests bounded independently of the queue.
  WORKER_CONCURRENCY: positiveInteger.max(4).default(4),
  ANALYSIS_MAX_ATTEMPTS: positiveInteger.max(6).default(3),
  BACKFILL_ENABLED: z.enum(['true', 'false']).default('true'),
  BACKFILL_INTERVAL_MS: positiveInteger.max(300000).default(20000),
  BACKFILL_TARGET: nonNegativeInteger.max(8).default(8),
  ADMIN_ENABLED: z.enum(['true', 'false']).default('false'),
  APPROVAL_WECHAT_APP_ID: z.string().default(''),
  APPROVAL_WECHAT_APP_SECRET: z.string().default(''),
  APPROVAL_SESSION_SECRET: z.string().default(''),
  APPROVAL_SESSION_TTL_SECONDS: positiveInteger.default(2592000),
  APPROVAL_DEV_AUTH: z.enum(['true', 'false']).default('false'),
  AZURE_STORAGE_CONNECTION_STRING: z.string().default(''),
  AZURE_STORAGE_CONTAINER: z.string().default('images'),
  PROMPT_VERSION: z.string().min(1).default('cet-reading-v2'),
  CORS_ORIGIN: z.string().default('http://localhost:4321,http://localhost:8081'),
});

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = EnvironmentSchema.parse(env);
  const mode = parsed.AI_DRY_RUN === 'true' ? 'demo' as const : 'ai' as const;
  if (mode === 'ai' && !parsed.AI_MODEL.trim()) throw new Error('AI_MODEL is required in AI mode');
  if (parsed.JOB_LEASE_SECONDS * 1000 < parsed.AI_REQUEST_TIMEOUT_MS + 15000) {
    throw new Error('Job lease must exceed the AI timeout by at least 15 seconds');
  }
  const vocabularyPromptVersion = `${parsed.PROMPT_VERSION}-vocabulary-v1`;
  const promptVersion = `${vocabularyPromptVersion}-grammar-v2`;
  return {
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL,
    mode,
    model: mode === 'demo' ? 'demo-fixtures-v1' : parsed.AI_MODEL,
    chatModel: mode === 'demo' ? 'demo-fixtures-v1' : parsed.AI_CHAT_MODEL.trim() || parsed.AI_MODEL.trim() || 'luna',
    regenerationModel: mode === 'demo' ? 'demo-fixtures-v1' : parsed.AI_REGENERATE_MODEL.trim() || 'gpt-6.1-sol',
    regenerationReasoningEffort: mode === 'demo' ? null : parsed.AI_REGENERATE_REASONING_EFFORT,
    promptVersion,
    cachePromptVersions: [promptVersion, vocabularyPromptVersion, parsed.PROMPT_VERSION],
    corsOrigins: parsed.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean),
    apiUrl: parsed.AI_API_URL,
    apiKey: parsed.AI_API_KEY,
    requestTimeoutMs: parsed.AI_REQUEST_TIMEOUT_MS,
    leaseSeconds: parsed.JOB_LEASE_SECONDS,
    workerConcurrency: parsed.WORKER_CONCURRENCY,
    maxAnalysisAttempts: parsed.ANALYSIS_MAX_ATTEMPTS,
    backfillEnabled: parsed.BACKFILL_ENABLED === 'true',
    backfillIntervalMs: parsed.BACKFILL_INTERVAL_MS,
    backfillTarget: parsed.BACKFILL_TARGET,
    adminEnabled: parsed.ADMIN_ENABLED === 'true',
    approvalWechatAppId: parsed.APPROVAL_WECHAT_APP_ID,
    approvalWechatAppSecret: parsed.APPROVAL_WECHAT_APP_SECRET,
    approvalSessionSecret: parsed.APPROVAL_SESSION_SECRET,
    approvalSessionTtlSeconds: parsed.APPROVAL_SESSION_TTL_SECONDS,
    approvalDevAuth: parsed.APPROVAL_DEV_AUTH === 'true',
    azureStorageConnectionString: parsed.AZURE_STORAGE_CONNECTION_STRING,
    azureStorageContainer: parsed.AZURE_STORAGE_CONTAINER,
  };
}

export type RuntimeConfig = ReturnType<typeof readConfig>;

export const RuntimeSettingsSchema = z.object({
  workerConcurrency: runtimeInteger.max(4),
  queueCapacity: runtimeInteger.max(32),
  backgroundTarget: z.number().int().nonnegative().max(32),
  backfillPaused: z.boolean(),
  promptOverride: z.string().max(16000),
});

export const RuntimeSettingsPatchSchema = RuntimeSettingsSchema.partial();
export type RuntimeSettings = z.infer<typeof RuntimeSettingsSchema>;
export type RuntimeSettingsPatch = z.infer<typeof RuntimeSettingsPatchSchema>;

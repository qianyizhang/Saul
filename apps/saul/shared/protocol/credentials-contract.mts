import { validConnectionKey } from '../model/connection.ts';
import { z } from 'zod';
import { MAX_IMAGE_BASE64_LENGTH } from '../model/image.ts';
import {
  validConnectionGeneration,
  validConnectionReservation,
  validConnectionToken,
  type ConnectionReservation,
} from './connection-coordination.mts';
import { validVisionImages } from './vision.mts';
import { isRecord } from '../model/value.mts';
import {
  validConnectionCatalog,
  validConnectionStatus,
  type ConnectionCatalog,
  type ConnectionStatus,
} from './connections-contract.mts';
import {
  validConnectionEndpoint,
  validImageSize,
  validImageQuality,
  IMAGE_OPTIONS,
  validSpeechVoice,
} from './shared-presets-contract.mts';
import {
  validatePlanRequest,
  validMessageParts,
  maxPromptUnits,
  validPlanAccount,
  validPlanAccounts,
  validPlanModels,
  validSuggestedAppName,
  type PlanRequest,
  type PlanResults,
} from './credential-plan.mts';

export const CREDENTIALS_VERSION = 2;
export const CREDENTIALS_HOST = 'com.saul.credentials';
export const CREDENTIALS_PORT = 'saul-credentials';
const catalogIntent = z.enum(['display', 'refresh', 'check']);
const connectionKey = z.string().refine(validConnectionKey);
const endpoint = z.string().refine(validConnectionEndpoint);
const token = z.string().refine(validConnectionToken);
const identifier = z.string().min(1).max(256);
const generation = {
  model: identifier,
  connectionKey: connectionKey.optional(),
  runGeneration: z.string().refine(validConnectionGeneration).optional(),
};

const credentialOperation = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('status') }),
  z.strictObject({ action: z.literal('connection-capabilities') }),
  z.strictObject({ action: z.literal('connection-setups') }),
  z
    .strictObject({
      action: z.literal('connection-run-hold'),
      connectionKey: connectionKey.optional(),
      accountId: identifier.optional(),
    })
    .refine((request) => !!request.connectionKey || !!request.accountId),
  z.strictObject({
    action: z.literal('connection-setup-hold'),
    connectionKey,
    accountId: identifier.optional(),
    operationId: token,
    previousToken: token.optional(),
  }),
  z.strictObject({ action: z.literal('connection-setup-release'), connectionKey, token }),
  z.strictObject({
    action: z.literal('confirm-app-name'),
    accountId: identifier,
    suggestedAppName: z.string().refine(validSuggestedAppName),
    setupToken: token.optional(),
  }),
  z.strictObject({ action: z.literal('connection-status'), connectionKey }),
  z.strictObject({
    action: z.literal('connection-catalog'),
    connectionKey,
    intent: catalogIntent.optional(),
  }),
  z.strictObject({
    action: z.literal('connection-key-save'),
    connectionKey,
    endpoint,
    key: z
      .string()
      .max(512)
      .regex(/^[!-~]*$/),
    setupToken: token.optional(),
  }),
  z.strictObject({
    action: z.literal('connection-key-remove'),
    connectionKey,
    endpoint,
    setupToken: token.optional(),
  }),
  z.strictObject({ action: z.literal('connection-key-status'), connectionKey, endpoint }),
  z
    .strictObject({
      action: z.literal('api-chat'),
      ...generation,
      systemPrompt: z.string().max(100_000),
      userPrompt: z.string().min(1).max(maxPromptUnits),
      additionalUserMessages: z.array(z.string()).optional(),
      images: z.custom<string[]>(validVisionImages).optional(),
      temperature: z.number().min(0).max(2).optional(),
      maxTokens: z.int().min(1).max(1_000_000).optional(),
    })
    .refine(
      (v) =>
        v.additionalUserMessages === undefined ||
        (!v.images && validMessageParts(v.userPrompt, v.additionalUserMessages)),
    ),
  z.strictObject({
    action: z.literal('api-realtime'),
    ...generation,
    model: identifier.regex(/^gpt-realtime(?:-[a-z0-9.]+)*$/),
    voice: z.string().refine(validSpeechVoice),
  }),
  z
    .strictObject({
      action: z.literal('api-image'),
      ...generation,
      prompt: z.string().min(1).max(32_000),
      size: z.string().refine(validImageSize),
      quality: z.string().refine(validImageQuality),
      outputFormat: z.enum(IMAGE_OPTIONS.outputFormat),
    })
    .refine(
      (request) => request.outputFormat !== 'gif' || request.model.startsWith('gpt-image-2.6-'),
    ),
]);

export type CredentialRequest =
  | Exclude<PlanRequest, { action: 'login' | 'logout' | 'generate' }>
  | (Extract<PlanRequest, { action: 'login' | 'logout' }> & { setupToken?: string })
  | (Extract<PlanRequest, { action: 'generate' }> & { runGeneration?: string })
  | z.input<typeof credentialOperation>;

type CredentialSummary = PlanResults['accounts'] & {
  apiConnected?: boolean;
  selectedAccountId?: string;
};
type CredentialResults = PlanResults & {
  status: Partial<CredentialSummary>;
  'connection-capabilities': { connectionCoordination: 1 };
  'connection-setups': { connectionSetups: ConnectionReservation[] };
  'connection-setup-release': Record<never, never>;
  'confirm-app-name': Record<never, never>;
  'connection-status': { connection: ConnectionStatus };
  'connection-catalog': { catalog: ConnectionCatalog };
  'connection-key-save': { connection: ConnectionStatus };
  'connection-key-remove': { connection: ConnectionStatus };
  'connection-key-status': { connection: ConnectionStatus };
  'api-realtime': { clientSecret: string };
  'api-image': { imageBase64: string };
};
type CredentialResultEvent = { type: 'result'; [key: string]: unknown };
export type CredentialResultRequest = CredentialRequest & { action: keyof CredentialResults };
export type CredentialResult<T extends CredentialResultRequest> = CredentialResultEvent &
  CredentialResults[T['action']];
export type NativeCredentialEnvelope = { version: typeof CREDENTIALS_VERSION; id: string } & (
  { request: CredentialRequest } | { cancel: true }
);

export type CredentialEvent =
  | { type: 'connection-held'; token: string; generation?: never }
  | { type: 'connection-held'; generation: string; token?: never }
  | { type: 'delta'; text: string }
  | { type: 'activity'; phase: 'waiting' | 'thinking' }
  | { type: 'complete' }
  | CredentialResultEvent
  | { type: 'authorize'; url: string }
  | { type: 'error'; message: string; reason?: string };

const resultFields = {
  accounts: 'accounts',
  login: 'account',
  logout: 'account',
  models: 'models',
  status: undefined, // Older helpers only guaranteed a successful status acknowledgement.
  'connection-capabilities': 'connectionCoordination',
  'connection-setups': 'connectionSetups',
  'connection-setup-release': undefined,
  'confirm-app-name': undefined,
  'connection-status': 'connection',
  'connection-catalog': 'catalog',
  'connection-key-save': 'connection',
  'connection-key-remove': 'connection',
  'connection-key-status': 'connection',
  'api-realtime': 'clientSecret',
  'api-image': 'imageBase64',
} satisfies { [K in keyof CredentialResults]: keyof CredentialResults[K] | undefined };

/** The event decoder checks field shapes. Check the result belongs to this operation. */
export function validateCredentialResult<T extends CredentialResultRequest>(
  request: T,
  event: CredentialResultEvent,
): asserts event is CredentialResult<T> {
  const field = resultFields[request.action];
  if (field !== undefined && event[field] === undefined)
    throw new Error('Saul returned an invalid credential result for this operation.');
}

const text = (value: unknown, max: number, empty = false): value is string =>
  typeof value === 'string' && (empty || value.length > 0) && value.length <= max;
export function validateCredentialRequest(value: unknown): asserts value is CredentialRequest {
  if (!isRecord(value) || typeof value.action !== 'string')
    throw new Error('Invalid Saul credential operation.');
  if (
    (Object.hasOwn(value, 'setupToken') && !validConnectionToken(value.setupToken)) ||
    (Object.hasOwn(value, 'runGeneration') && !validConnectionGeneration(value.runGeneration))
  )
    throw new Error('Invalid connection coordination request.');
  if (['accounts', 'login', 'logout', 'models', 'generate'].includes(value.action)) {
    const plan = { ...value };
    if (value.action === 'login' || value.action === 'logout') delete plan.setupToken;
    if (value.action === 'generate') delete plan.runGeneration;
    validatePlanRequest(plan);
    return;
  }
  if (credentialOperation.safeParse(value).success) return;
  // Never echo submitted credentials or raw validation issues across the bridge.
  switch (value.action) {
    case 'api-image':
      throw new Error(
        'Choose a supported Draw model and image options. GIF requires GPT Image 2.6.',
      );
    case 'api-chat':
      throw new Error('Invalid OpenAI API request.');
    case 'api-realtime':
      throw new Error('Choose a supported Realtime model and voice.');
    case 'connection-key-save':
    case 'connection-key-remove':
    case 'connection-key-status':
      throw new Error('Enter a valid endpoint and key without spaces.');
    case 'connection-catalog':
      throw new Error('Choose a saved connection and a valid catalog intent.');
    case 'confirm-app-name':
      throw new Error('Invalid ChatGPT app name confirmation.');
    case 'connection-run-hold':
    case 'connection-setup-hold':
    case 'connection-setup-release':
      throw new Error('Invalid connection coordination request.');
    default:
      throw new Error('Unsupported Saul credential operation.');
  }
}

export function validateCredentialEvent(value: unknown): asserts value is CredentialEvent {
  if (!isRecord(value) || typeof value.type !== 'string')
    throw new Error('Saul returned an invalid credential reply.');
  if (value.type === 'result') {
    // These are the only result fields the browser may receive; token record fields are never permitted.
    if (
      Object.keys(value).some(
        (key) =>
          ![
            'type',
            'accounts',
            'account',
            'selectedAccountId',
            'apiConnected',
            'models',
            'warning',
            'clientSecret',
            'imageBase64',
            'connection',
            'catalog',
            'connectionCoordination',
            'connectionSetups',
          ].includes(key),
      )
    )
      throw new Error('Saul returned an unexpected credential result.');
    if (
      value.imageBase64 !== undefined &&
      (!text(value.imageBase64, MAX_IMAGE_BASE64_LENGTH) ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(value.imageBase64))
    )
      throw new Error('Invalid image result.');
    if (
      (value.connectionCoordination !== undefined && value.connectionCoordination !== 1) ||
      (value.connectionSetups !== undefined &&
        (!Array.isArray(value.connectionSetups) ||
          !value.connectionSetups.every(validConnectionReservation))) ||
      (value.connection !== undefined && !validConnectionStatus(value.connection)) ||
      (value.catalog !== undefined && !validConnectionCatalog(value.catalog)) ||
      (value.accounts !== undefined && !validPlanAccounts(value.accounts)) ||
      (value.account !== undefined && !validPlanAccount(value.account)) ||
      (value.models !== undefined && !validPlanModels(value.models)) ||
      (value.selectedAccountId !== undefined && !text(value.selectedAccountId, 256)) ||
      (value.apiConnected !== undefined && typeof value.apiConnected !== 'boolean') ||
      (value.warning !== undefined && !text(value.warning, 4000)) ||
      (value.clientSecret !== undefined &&
        (!text(value.clientSecret, 4096) || !/^[A-Za-z0-9_-]+$/.test(value.clientSecret)))
    )
      throw new Error('Saul returned an invalid credential summary.');
    return;
  }
  const fields: Record<string, string[]> = {
    complete: [],
    'connection-held': ['token', 'generation'],
    activity: ['phase'],
    delta: ['text'],
    authorize: ['url'],
    error: ['message', 'reason'],
  };
  const eventType = value.type;
  if (
    !fields[value.type] ||
    Object.keys(value).some((k) => k !== 'type' && !fields[eventType]!.includes(k))
  )
    throw new Error('Saul returned unexpected credential event fields.');
  if (
    value.type === 'complete' ||
    (value.type === 'connection-held' &&
      ((validConnectionToken(value.token) && value.generation === undefined) ||
        (validConnectionGeneration(value.generation) && value.token === undefined))) ||
    (value.type === 'activity' && (value.phase === 'waiting' || value.phase === 'thinking')) ||
    (value.type === 'delta' && text(value.text, 2_000_000, true)) ||
    (value.type === 'authorize' && text(value.url, 32_000)) ||
    (value.type === 'error' &&
      text(value.message, 4000) &&
      (value.reason === undefined || text(value.reason, 128)))
  )
    return;
  throw new Error('Saul returned an invalid credential event.');
}

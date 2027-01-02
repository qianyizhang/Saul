import { generateImage } from './images';
import {
  executionModel,
  validateModelPrompts,
  type ModelRequest,
} from '../../shared/model/execution-route.ts';
import { streamOpenAICompatible } from './openai-compatible';
import { planEvents } from './chatgpt-plan';
import { localPdfRecovery } from './pdf-attachment';
import type { ModelEvent } from '../../shared/model/model-events.ts';
import { credentialCall } from '../native/credentials';
import {
  catalogIssue,
  validConnectionCatalog,
} from '../../shared/protocol/connections-contract.mts';
import type { PdfUrlAttachment } from '../../shared/protocol/credential-plan.mts';

export async function* streamModel(
  input: ModelRequest,
  credential: string,
  signal?: AbortSignal,
  options: {
    maxTokens?: number;
    attachments?: PdfUrlAttachment[];
    images?: string[];
    additionalUserMessages?: string[];
    runGeneration?: string;
  } = {},
): AsyncGenerator<ModelEvent> {
  signal?.throwIfAborted();
  const route = executionModel(input);
  validateModelPrompts(input);
  if (options.attachments?.length && route.provider !== 'chatgpt-plan')
    throw new Error(`PDF URL attachments need a ChatGPT plan preset. ${localPdfRecovery}`);
  const connectionKey = route.binding.kind === 'connection' ? route.binding.key : undefined;
  if (route.provider === 'chatgpt-plan') {
    for await (const event of planEvents(
      {
        action: 'generate',
        ...route.plan,
        ...(connectionKey ? { connectionKey } : {}),
        ...(options.runGeneration ? { runGeneration: options.runGeneration } : {}),
        systemPrompt: input.systemPrompt,
        userPrompt: input.userPrompt,
        ...(options.additionalUserMessages && {
          additionalUserMessages: options.additionalUserMessages,
        }),
        ...(options.attachments ? { attachments: options.attachments } : {}),
        ...(options.images ? { images: options.images } : {}),
      },
      signal,
      route.owner,
    ))
      if (event.type === 'delta' || event.type === 'complete' || event.type === 'activity')
        yield event;
    return;
  }
  if (route.capability === 'speak') throw new Error('Choose a Write or Draw preset.');
  if (connectionKey) {
    const reply = await credentialCall(
      { action: 'connection-catalog', connectionKey },
      signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
    );
    if (!validConnectionCatalog(reply.catalog))
      throw new Error('Could not verify this connection’s models. Open Settings.');
    const issue = catalogIssue(reply.catalog, route.model);
    if (issue) throw new Error(issue);
  }
  if (route.capability === 'draw') {
    yield { type: 'activity', phase: 'waiting' };
    yield {
      type: 'image',
      image: await generateImage(route, input, credential, signal, options.runGeneration),
    };
    yield { type: 'complete' };
    return;
  }
  yield* streamOpenAICompatible(
    {
      baseUrl: route.endpoint,
      model: route.model,
      temperature: route.temperature,
      ...(route.owner === 'saul'
        ? { credentialOwner: route.owner, connectionKey, apiKey: '' }
        : { apiKey: credential }),
      runGeneration: options.runGeneration,
      maxTokens: options.maxTokens,
      images: options.images,
      additionalUserMessages: options.additionalUserMessages,
    },
    input.systemPrompt,
    input.userPrompt,
    signal,
  );
}

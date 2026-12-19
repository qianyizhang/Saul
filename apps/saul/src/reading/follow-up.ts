import type { RunInput, RunResult } from '../../shared/protocol/history-types.ts';
import { answerText, parseTerms } from '../../shared/model/tag-stream-parser.ts';

// String.length and textarea.maxLength count UTF-16 code units.
export const followUpQuestionLimit = 2_000;
const conversationLimit = 120_000;
const instruction =
  'Answer the latest follow-up question directly. Use the original passage and earlier exchanges as context.';
const imageIssue = 'Select the passage and Illustrate to create another image.';
const nonblank = (text: string) => /\P{White_Space}/u.test(text);

export function validFollowUpQuestion(question: string) {
  return question.length <= followUpQuestionLimit && nonblank(question);
}

/** Use the same visible answer for display, copy and the next exchange. */
export function followUp(
  answer: Pick<RunResult, 'responseRaw' | 'status' | 'capability' | 'hasImage'>,
) {
  const segments = parseTerms(answer.responseRaw);
  const text = answerText(segments);
  const issue =
    answer.capability === 'draw' || answer.hasImage
      ? imageIssue
      : answer.capability === 'speak' || answer.status !== 'completed' || !nonblank(text)
        ? 'Wait for a completed answer before asking a follow-up.'
        : undefined;
  return {
    segments,
    text,
    issue,
    prepare(original: RunInput, question: string): RunInput {
      if (issue) throw new Error(issue);
      if (original.preset?.capability === 'draw') throw new Error(imageIssue);
      if (!validFollowUpQuestion(question))
        throw new Error(
          `Enter a follow-up question of up to ${followUpQuestionLimit.toLocaleString('en-US')} characters.`,
        );
      const userPrompt = `${original.userPrompt}\n\n--- Previous answer ---\n${text}\n\n--- Follow-up question ---\n${question}`;
      if (userPrompt.length > conversationLimit)
        throw new Error('This conversation is too long. Start a new explanation.');
      const systemPrompt = original.systemPrompt.endsWith(instruction)
        ? original.systemPrompt
        : [original.systemPrompt, instruction].filter(Boolean).join('\n\n');
      return { ...original, systemPrompt, userPrompt, followUpQuestion: question };
    },
  };
}

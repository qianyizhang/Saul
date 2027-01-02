import type { DigestItem, DigestSource, PdfProcessing } from '../../../shared/model/call-batch.ts';
import { validPdfUrlAttachment } from '../../../shared/protocol/credential-plan.mts';
import { request } from '../../platform/chrome/messages';
import { localPdfRecovery } from '../../providers/pdf-attachment';
import { DIGEST_CAPTURE, type DigestCaptureMessage, type DigestCaptureReply } from '../messages';
import { extractPdf } from './pdf';
import { captureWait } from './capture-wait';

export const CAPTURE_TIMEOUT_MS = 30_000;

export function requestDigestCapture<T extends DigestCaptureMessage>(
  message: T,
): Promise<DigestCaptureReply<T>> {
  return request(message, 'Saul did not respond during capture. Reload the extension and retry.');
}

// Runs in the existing offscreen document, never in the PDF viewer or service worker.
export async function captureSummarySource(
  item: DigestItem,
  stop?: AbortSignal,
  pdfProcessing: PdfProcessing = 'attachment',
): Promise<DigestSource> {
  const timeout = AbortSignal.timeout(CAPTURE_TIMEOUT_MS);
  const signal = stop ? AbortSignal.any([stop, timeout]) : timeout;
  let readingPdf = false;
  try {
    signal.throwIfAborted();
    const captured = await captureWait(
      requestDigestCapture({ target: DIGEST_CAPTURE, item, verifyOnly: false }),
      signal,
    );
    signal.throwIfAborted();
    if (!captured) throw new Error('Saul returned no capture. Reload the source tab and retry.');
    if (!('pdf' in captured)) return captured;
    readingPdf = true;
    if (pdfProcessing === 'attachment') {
      if (captured.pdf.unverified)
        throw new Error(
          `This tab could not be identified as a PDF. Open a direct .pdf link and start a new run. ${localPdfRecovery}`,
        );
      const url = new URL(captured.pdf.url);
      url.hash = '';
      const attachment = { type: 'pdf-url' as const, url: url.href };
      if (!validPdfUrlAttachment(attachment))
        throw new Error(`This PDF URL cannot be attached. ${localPdfRecovery}`);
      await captureWait(
        requestDigestCapture({ target: DIGEST_CAPTURE, item, verifyOnly: true }),
        signal,
      );
      signal.throwIfAborted();
      return {
        kind: 'pdf-url',
        attachment,
        title: captured.pdf.title,
        capturedAt: Date.now(),
        truncated: false,
        coverage:
          'PDF URL attachment: OpenAI is asked to read the whole document, including text and page images, subject to model and provider limits. Saul does not download, parse or store the PDF contents. No local text or page cutoff is applied. Extracted text and exact page coverage are not returned. Retry fetches the saved URL again and may read a newer version. The URL must be accessible to OpenAI without your browser sign-in.',
      };
    }
    const source = await extractPdf(captured.pdf.url, signal);
    signal.throwIfAborted();
    await captureWait(
      requestDigestCapture({ target: DIGEST_CAPTURE, item, verifyOnly: true }),
      signal,
    );
    signal.throwIfAborted();
    return source;
  } catch (error) {
    if (stop?.aborted) throw new Error('Stopped.', { cause: error });
    if (timeout.aborted)
      throw new Error(
        readingPdf
          ? 'PDF capture timed out after 30 seconds. Retry explicitly.'
          : 'Page capture timed out after 30 seconds. Reload the source tab and retry.',
        {
          cause: error,
        },
      );
    throw error;
  }
}

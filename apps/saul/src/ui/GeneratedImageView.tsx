import { useEffect, useState } from 'react';
import type { GeneratedImage } from '../../shared/model/image.ts';
import { validateGeneratedImage } from '../../shared/model/image.ts';
import { Notice } from './Notice';
import { ControlIcon } from './ControlIcon';

export function GeneratedImageView({
  runId,
  load,
}: {
  runId: string;
  load: () => Promise<GeneratedImage | undefined | null>;
}) {
  const [image, setImage] = useState<GeneratedImage>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [still, setStill] = useState<string>();
  const [playing, setPlaying] = useState(
    () => !matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => {
      if (media.matches) setPlaying(false);
    };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    let active = true;
    setImage(undefined);
    setStill(undefined);
    setError('');
    void load()
      .then(async (image) => {
        if (!image) throw new Error('The saved image is unavailable.');
        validateGeneratedImage(image);
        if (image.mediaType === 'image/gif') {
          const bitmap = await createImageBitmap(
            new Blob([Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0))], {
              type: image.mediaType,
            }),
          );
          try {
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('The animation preview is unavailable.');
            context.drawImage(bitmap, 0, 0);
            if (active) setStill(canvas.toDataURL('image/png'));
          } finally {
            bitmap.close();
          }
        }
        if (active) setImage(image);
      })
      .catch((error) => {
        if (active) setError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
    };
  }, [load, retry]);
  if (error)
    return (
      <Notice tone="danger">
        {error}{' '}
        <button className="btn" onClick={() => setRetry((n) => n + 1)}>
          Load again
        </button>
      </Notice>
    );
  if (!image) return <p role="status">Loading image…</p>;
  const animated = image.mediaType === 'image/gif';
  const format = animated ? 'GIF' : 'PNG';
  const playbackLabel = playing ? 'Pause animation' : 'Play animation';
  const url = `data:${image.mediaType};base64,${image.data}`;
  return (
    <div className="generated-image">
      <img src={animated && !playing ? still : url} alt="Generated illustration" />
      <div className="row">
        {animated && (
          <button
            type="button"
            className="btn icon"
            aria-label={playbackLabel}
            title={playbackLabel}
            onClick={() => setPlaying((value) => !value)}
          >
            <ControlIcon symbol={playing ? 'pause' : 'run'} />
          </button>
        )}
        <a
          className="btn icon"
          href={url}
          download={`Saul-${runId}.${format.toLowerCase()}`}
          aria-label={`Download ${format}`}
          title={`Download ${format}`}
        >
          <ControlIcon symbol="download" />
        </a>
        <span className="small muted">{format}</span>
      </div>
    </div>
  );
}

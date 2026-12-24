import {
  DEFAULT_IMAGE_OPTIONS,
  DEFAULT_VOICE,
  type ModelPreset,
} from '../../../shared/model/presets.ts';
import { formatOption } from '../../ui/format';
import { IMAGE_OPTIONS, SPEECH_VOICES } from '../../../shared/protocol/shared-presets-contract.mts';
import type { ConnectionModel } from '../../../shared/protocol/connections-contract.mts';
import type { Configuration } from '../../configuration/definition';
import type { SettingsEdit } from '../draft';
import { ActionLabel } from '../../ui/ActionLabel';
import { SpeechTest } from './SpeechTest';

type PresetEdit = (edit: Extract<SettingsEdit, { type: 'preset' }>) => void;
interface ModelFields {
  selectedPreset: ModelPreset;
  modelOptions: ConnectionModel[];
  editPreset: PresetEdit;
  modelField?: (field: HTMLInputElement | HTMLSelectElement | null) => void;
}
function modelChoices(modelOptions: ConnectionModel[]) {
  return modelOptions.map((m) => (
    <option key={m.id} value={m.id}>
      {m.name}
      {!m.capabilities.length ? ' · capability unverified' : ''}
    </option>
  ));
}
function ModelPicker({
  selectedPreset,
  modelOptions,
  editPreset,
  modelField,
  label,
  caption = 'Model',
  locked,
  loading,
  onSelect,
}: ModelFields & {
  label: string;
  caption?: string;
  locked?: boolean;
  loading?: boolean;
  onSelect?: (model: string) => void;
}) {
  const model = selectedPreset.model;
  return (
    <label className="field">
      {caption}
      <select
        ref={modelField}
        aria-label={label}
        value={model}
        disabled={locked}
        onChange={(e) =>
          onSelect
            ? onSelect(e.target.value)
            : editPreset({ type: 'preset', patch: { model: e.target.value } })
        }
      >
        {!modelOptions.some((m) => m.id === model) && (
          <option value={model}>
            {model || 'Choose a model'} · {loading ? 'loading' : 'unavailable'}
          </option>
        )}
        {modelChoices(modelOptions)}
      </select>
    </label>
  );
}
export function DrawPresetFields(props: ModelFields & { locked: boolean; loading: boolean }) {
  const { locked, selectedPreset, editPreset } = props;
  return (
    <div className="stack">
      <ModelPicker caption="Image model" label="Image model" {...props} />
      <details>
        <summary>Image settings</summary>
        <div className="stack settings-disclosure">
          {(['size', 'quality', 'outputFormat'] as const).map((key) => (
            <label className="field" key={key}>
              {{ size: 'Size', quality: 'Quality', outputFormat: 'Output format' }[key]}
              <select
                aria-label={
                  {
                    size: 'Image size',
                    quality: 'Image quality',
                    outputFormat: 'Image output format',
                  }[key]
                }
                disabled={locked}
                value={selectedPreset.imageOptions?.[key] ?? DEFAULT_IMAGE_OPTIONS[key]}
                onChange={(e) =>
                  editPreset({
                    type: 'preset',
                    patch: {
                      imageOptions: {
                        ...DEFAULT_IMAGE_OPTIONS,
                        ...selectedPreset.imageOptions,
                        [key]: e.target.value,
                      },
                    },
                  })
                }
              >
                {IMAGE_OPTIONS[key].map((v) => (
                  <option key={v} value={v}>
                    {formatOption(
                      v,
                      { size: 'imageSize', quality: 'imageQuality', outputFormat: 'outputFormat' }[
                        key
                      ] as 'imageSize' | 'imageQuality' | 'outputFormat',
                    )}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}
export function SpeakPresetFields(
  props: ModelFields & {
    locked: boolean;
    visible: boolean;
    saved: boolean;
    previewDisabled: boolean;
    onBusyChange: (busy: boolean) => void;
  },
) {
  const { locked, selectedPreset, editPreset, visible, saved, previewDisabled, onBusyChange } =
    props;
  return (
    <>
      <ModelPicker label="Speech model" {...props} />
      <label className="field">
        Voice
        <select
          aria-label="Speech voice"
          disabled={locked}
          value={selectedPreset.speechOptions?.voice ?? DEFAULT_VOICE}
          onChange={(e) =>
            editPreset({
              type: 'preset',
              patch: { speechOptions: { voice: e.target.value } },
            })
          }
        >
          {SPEECH_VOICES.map((v) => (
            <option key={v} value={v}>
              {formatOption(v, 'voice')}
            </option>
          ))}
        </select>
      </label>
      {visible && (
        <SpeechTest
          key={selectedPreset.id}
          preset={selectedPreset}
          saved={saved}
          disabled={previewDisabled}
          onBusyChange={onBusyChange}
        />
      )}
    </>
  );
}
export function ManagedPlanPresetFields(props: ModelFields) {
  const { selectedPreset, modelOptions, editPreset } = props;
  const current = modelOptions.find((m) => m.id === selectedPreset.model);
  return (
    <div className="stack">
      <ModelPicker
        label="ChatGPT model"
        {...props}
        onSelect={(model) => {
          const choice = modelOptions.find((m) => m.id === model);
          editPreset({
            type: 'preset',
            patch: {
              model,
              effort:
                choice?.efforts.find((e) => ['none', 'minimal', 'low'].includes(e)) ??
                choice?.defaultEffort ??
                '',
              fast: false,
            },
          });
        }}
      />
      <details>
        <summary>Options</summary>
        <div className="stack settings-disclosure">
          <label className="field">
            Effort
            <select
              value={selectedPreset.effort ?? ''}
              onChange={(e) => editPreset({ type: 'preset', patch: { effort: e.target.value } })}
            >
              <option value="">Default</option>
              {selectedPreset.effort && !current?.efforts.includes(selectedPreset.effort) && (
                <option value={selectedPreset.effort}>
                  {formatOption(selectedPreset.effort, 'effort')} · unavailable
                </option>
              )}
              {current?.efforts.map((e) => (
                <option key={e} value={e}>
                  {formatOption(e, 'effort')}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Speed
            <select
              value={String(!!selectedPreset.fast)}
              onChange={(e) =>
                editPreset({
                  type: 'preset',
                  patch: { fast: e.target.value === 'true' },
                })
              }
            >
              <option value="false">Standard</option>
              <option value="true" disabled={!current?.fastTier}>
                Fast
              </option>
            </select>
          </label>
        </div>
      </details>
    </div>
  );
}
export function ApiPresetFields({
  selectedPreset,
  modelOptions,
  editPreset,
  modelField,
  profiles,
  selectProfile,
  fallbackTemperature,
  testing,
  checkEndpoint,
  testGeneration,
}: ModelFields & {
  profiles: Configuration['profiles'];
  selectProfile: (id: string) => void;
  fallbackTemperature: number;
  testing: boolean;
  checkEndpoint?: () => void;
  testGeneration: () => void;
}) {
  return (
    <>
      {!selectedPreset.connectionKey && (
        <label className="field" htmlFor="preset-api-profile">
          API profile
          <select
            id="preset-api-profile"
            value={selectedPreset.profileId ?? ''}
            onChange={(e) => selectProfile(e.target.value)}
          >
            {!profiles?.some((p) => p.id === selectedPreset.profileId) && (
              <option value={selectedPreset.profileId ?? ''}>
                {selectedPreset.profileId ? 'Unavailable API profile' : 'Choose an API profile'}
              </option>
            )}
            {profiles?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        Model
        <input
          ref={modelField}
          aria-label="Model name"
          list="connection-model-options"
          value={selectedPreset.model}
          onChange={(e) => editPreset({ type: 'preset', patch: { model: e.target.value } })}
        />
        <datalist id="connection-model-options">{modelChoices(modelOptions)}</datalist>
      </label>
      <details>
        <summary aria-label="Model options and tests">
          <ActionLabel
            symbol="preferences"
            short="Options"
            full="Model options and tests"
            labeled
          />
        </summary>
        <div className="stack settings-disclosure">
          <label className="field">
            Temperature: {selectedPreset.temperature ?? fallbackTemperature}
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={selectedPreset.temperature ?? fallbackTemperature}
              onChange={(e) =>
                editPreset({
                  type: 'preset',
                  patch: { temperature: Number(e.target.value) },
                })
              }
            />
          </label>
          <div className="row">
            {checkEndpoint && (
              <button
                className="btn"
                disabled={testing}
                onClick={checkEndpoint}
                aria-label="Test connection"
              >
                <ActionLabel short="Check" full="Test connection" />
              </button>
            )}
            <button
              className="btn"
              disabled={testing}
              onClick={testGeneration}
              aria-label="Test generation"
            >
              <ActionLabel short="Test" full="Test generation" />
            </button>
          </div>
        </div>
      </details>
    </>
  );
}

/**
 * The Settings tab (design 1.3 E), in three cards: what On Notice checks (project, rules,
 * product type, time zone, products and nicknames), your data (the Use AI switch with what is
 * sent outside Atlassian) and sample data, then an Advanced section (collapsed) for the sample
 * dates choice. A person who is not a Jira admin or project admin (`canEdit` false) sees every
 * control read-only, with the values still easy to read.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import Toggle from '@atlaskit/toggle';
import { JobProgress } from '@kit/ui';
import { CheckCircleIcon, ChevronDownIcon, ChevronRightIcon, LockIcon } from '../../../shared/icons';
import type { Settings as SettingsData } from '../../../../src/domain/api';
import { api, call } from '../api';
import { SettingsSkeleton } from '../components/Skeletons';
import { Failed } from '../components/States';

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';
type Project = { key: string; name: string };

// ---------------------------------------------------------------- copy (design 1.3 E, word for word where quoted)

const RULES: { value: SettingsData['mode']; label: string }[] = [
  { value: 'us-consumer', label: 'US supplements, OTC medicines and cosmetics (15 business days, serious only)' },
  { value: 'eu-medicine', label: 'EU medicines (15 days if serious, 90 if not)' },
];

const PRODUCT_TYPES: { value: SettingsData['productType']; label: string }[] = [
  { value: 'supplement', label: 'Supplement' },
  { value: 'otc-drug', label: 'OTC medicine' },
  { value: 'cosmetic', label: 'Cosmetic' },
  { value: 'medicine', label: 'Medicine' },
];

const SAMPLE_DATES: { value: SettingsData['sampleDates']; label: string }[] = [
  { value: 'shifted', label: 'Shifted back to show a late case' },
  { value: 'real', label: 'Real dates, for recordings' },
];

export const AI_SWITCH_ID = 'dz-use-ai';
/** Why the switch cannot be clicked by this person (the same people who can edit the settings). */
export const AI_OWNER_NOTE = 'Only a Jira admin can change this.';
export const AI_SAVE_FAILED = 'On Notice could not change this. Try again.';

/** The "Your data" paragraph. The judge guide repeats it word for word. */
function YourData() {
  return (
    <p data-testid="dz-your-data">
      On Notice sends only the text of request descriptions and comments in the project you picked, and only to check them
      for side effects. It never sends names, emails, attachments or other projects. When <strong>Use AI</strong>{' '}
      below is off, nothing is sent; requests are then saved and wait for a person or for AI to be turned back on. Teams that
      need text to stay inside Atlassian can switch On Notice to Atlassian-hosted models (Forge LLMs), which run on the
      Atlassian platform; this option is off by default and is not yet tested at full quality.
    </p>
  );
}

// ---------------------------------------------------------------- products text <-> list

/** One product per line: "Name: nickname, nickname". */
export function productsToText(products: SettingsData['products']): string {
  return products.map((p) => (p.nicknames.length ? `${p.name}: ${p.nicknames.join(', ')}` : p.name)).join('\n');
}

export function textToProducts(text: string): SettingsData['products'] {
  const out: SettingsData['products'] = [];
  for (const line of text.split('\n')) {
    const colon = line.indexOf(':');
    const name = (colon < 0 ? line : line.slice(0, colon)).trim();
    if (!name) continue;
    const nicknames = colon < 0 ? [] : line.slice(colon + 1).split(',').map((n) => n.trim()).filter(Boolean);
    out.push({ name, nicknames });
  }
  return out;
}

function timeZones(current: string): string[] {
  let zones: string[] = [];
  try {
    zones = Intl.supportedValuesOf('timeZone');
  } catch {
    zones = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'UTC'];
  }
  return zones.includes(current) ? zones : [current, ...zones];
}

// ---------------------------------------------------------------- small layout pieces

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="dz-card dz-form">
      <h2 className="dz-section-title">{title}</h2>
      {children}
    </section>
  );
}

function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: ReactNode }) {
  return (
    <div className="dz-field">
      <label htmlFor={id} className="dz-field-label">
        {label}
      </label>
      {children}
      {help ? <p className="dz-hint">{help}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------- page

type Loaded = {
  saved: SettingsData;
  sampleCount: number;
  projects: Project[];
  /** `aiOn` from the kit's `kit.limits`; null when it could not say. */
  aiEnabled: boolean | null;
  /** Jira admin or project admin. Everyone else sees the settings read-only. */
  canEdit: boolean;
};

export const READ_ONLY_MESSAGE = 'Only a Jira admin can change On Notice settings. You can still see them here.';
type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: Loaded };

export default function Settings() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [draft, setDraft] = useState<SettingsData | null>(null);
  const [productsText, setProductsText] = useState('');
  const [save, setSave] = useState<SaveState>('idle');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [addJob, setAddJob] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleMessage, setSampleMessage] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiFailed, setAiFailed] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoad({ state: 'loading' });
    const [settings, projects, ai] = await Promise.all([
      api.getSettings(),
      api.listProjects(),
      call<{ aiOn?: unknown }>('kit.limits'),
    ]);
    if (!settings.ok || !projects.ok) {
      setLoad({ state: 'error' });
      return;
    }
    const { sampleCount, canEdit, ...saved } = settings.data;
    setDraft(saved);
    setProductsText(productsToText(saved.products));
    setLoad({
      state: 'ready',
      // Read-only unless the resolver says yes: a missing answer never unlocks the controls.
      data: { saved, sampleCount, projects: projects.data, aiEnabled: ai.ok && typeof ai.data?.aiOn === 'boolean' ? ai.data.aiOn : null, canEdit: canEdit === true },
    });
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  if (load.state === 'error') {
    return <Failed title="On Notice could not load the settings." onRetry={() => void fetchAll()} />;
  }
  if (load.state === 'loading' || !draft) return <SettingsSkeleton />;

  const { saved, sampleCount, projects, aiEnabled, canEdit } = load.data;
  const readOnly = !canEdit;
  const patch = (change: Partial<SettingsData>) => {
    setDraft({ ...draft, ...change });
    setSave('idle');
  };
  const current: SettingsData = { ...draft, products: textToProducts(productsText) };
  const dirty = JSON.stringify(current) !== JSON.stringify(saved);
  const projectName = projects.find((p) => p.key === saved.projectKey)?.name ?? saved.projectKey;

  // The kit's kit.setAiEnabled checks the same admin rule on the server (src/platform/resolver.ts).
  // The switch shows the kit's answer, never the click: a refused or failed change leaves it as it was.
  const switchAi = async () => {
    if (aiEnabled === null) return;
    setAiBusy(true);
    setAiFailed(false);
    const res = await call<{ ok?: unknown; aiOn?: unknown }>('kit.setAiEnabled', { enabled: !aiEnabled });
    setAiBusy(false);
    if (res.ok && res.data?.ok === true && typeof res.data.aiOn === 'boolean') {
      const aiOn = res.data.aiOn;
      setLoad((prev) => (prev.state === 'ready' ? { state: 'ready', data: { ...prev.data, aiEnabled: aiOn } } : prev));
    } else {
      if (res.ok) console.error('On Notice: kit.setAiEnabled refused the change', res.data);
      setAiFailed(true);
    }
  };

  const onSave = async () => {
    setSave('saving');
    const result = await api.saveSettings(current);
    if (!result.ok) {
      setSave('failed');
      return;
    }
    setDraft(result.data);
    setProductsText(productsToText(result.data.products));
    setLoad({ state: 'ready', data: { ...load.data, saved: result.data } });
    setSave('saved');
  };

  const refreshCount = async () => {
    const result = await api.getSettings();
    if (result.ok) setLoad({ state: 'ready', data: { ...load.data, sampleCount: result.data.sampleCount } });
  };

  const onAddSample = async () => {
    setSampleBusy(true);
    setSampleMessage(null);
    setConfirmRemove(false);
    const result = await api.addSampleData();
    setSampleBusy(false);
    if (!result.ok) {
      setSampleMessage('On Notice could not add the sample data. Try again.');
      return;
    }
    setAddJob(result.data.jobId);
  };

  const onRemoveSample = async () => {
    setSampleBusy(true);
    setConfirmRemove(false);
    setSampleMessage(null);
    const result = await api.removeSampleData();
    setSampleBusy(false);
    if (!result.ok) {
      setSampleMessage('On Notice could not remove the sample data. Try again.');
      return;
    }
    const { removed, cases } = result.data;
    setSampleMessage(
      `Removed ${removed} sample ${removed === 1 ? 'request' : 'requests'} and ${cases} ${cases === 1 ? 'case' : 'cases'}.`,
    );
    setLoad({ state: 'ready', data: { ...load.data, sampleCount: 0 } });
  };

  return (
    <div className="dz-settings">
      {readOnly ? (
        <div className="dz-note" data-testid="dz-read-only">
          <span aria-hidden="true">
            <LockIcon label="" />
          </span>
          <p>{READ_ONLY_MESSAGE}</p>
        </div>
      ) : null}

      <Card title="What On Notice checks">
        <Field id="dz-project" label="Service project" help="Nothing is checked and nothing is sent anywhere until you pick a project.">
          <select
            id="dz-project"
            className="dz-input"
            disabled={readOnly}
            value={draft.projectKey ?? ''}
            onChange={(e) => patch({ projectKey: e.target.value || null })}
          >
            <option value="">Choose a project</option>
            {projects.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name} ({p.key})
              </option>
            ))}
          </select>
        </Field>
        <Field id="dz-mode" label="Reporting rules">
          <select id="dz-mode" className="dz-input" disabled={readOnly} value={draft.mode} onChange={(e) => patch({ mode: e.target.value as SettingsData['mode'] })}>
            {RULES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="dz-form-row">
          <Field id="dz-product-type" label="Product type" help="Cosmetics use a different list of what counts as serious.">
            <select
              id="dz-product-type"
              className="dz-input"
              disabled={readOnly}
              value={draft.productType}
              onChange={(e) => patch({ productType: e.target.value as SettingsData['productType'] })}
            >
              {PRODUCT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="dz-time-zone" label="Time zone" help="Used to decide which day a message arrived on.">
            <select id="dz-time-zone" className="dz-input" disabled={readOnly} value={draft.timeZone} onChange={(e) => patch({ timeZone: e.target.value })}>
              {timeZones(draft.timeZone).map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field
          id="dz-products"
          label="Products and nicknames"
          help="One product per line. Add nicknames after a colon, separated by commas. For example: Daily Magnesium: magnesium, the daily pills"
        >
          <textarea
            id="dz-products"
            className="dz-input"
            rows={5}
            readOnly={readOnly}
            value={productsText}
            onChange={(e) => {
              setProductsText(e.target.value);
              setSave('idle');
            }}
          />
        </Field>
        <div className="dz-save-row">
          <Button appearance="primary" isDisabled={readOnly || !dirty || save === 'saving'} onClick={() => void onSave()}>
            Save settings
          </Button>
          {save === 'saved' ? (
            <span role="status" className="dz-ok">
              <CheckCircleIcon label="" />
              Saved.
            </span>
          ) : null}
          {save === 'failed' ? (
            <span role="alert" className="dz-alert">
              On Notice could not save the settings. Try again.
            </span>
          ) : null}
        </div>
      </Card>

      <Card title="Your data">
        <YourData />
        <div className="dz-field">
          <div className="dz-switch">
            {/* The kit's own switch (kit.setAiEnabled). The LLM_PROVIDER=off Forge variable still
                turns AI off for good, whatever this says. */}
            <Toggle
              id={AI_SWITCH_ID}
              isChecked={aiEnabled === true}
              isDisabled={readOnly || aiEnabled === null || aiBusy}
              onChange={() => void switchAi()}
            />
            <label htmlFor={AI_SWITCH_ID}>Use AI</label>
            {readOnly ? (
              <span className="dz-pill" data-tone="neutral" data-testid="dz-ai-view-only">
                <LockIcon label="" size="small" />
                View only
              </span>
            ) : null}
          </div>
          <p>
            {aiEnabled === null
              ? 'On Notice could not read this setting right now.'
              : aiEnabled
                ? 'On. Requests in the picked project are checked.'
                : 'Off. Nothing is sent. New requests are saved and checked by themselves once AI is back on.'}
            {aiEnabled !== null && readOnly ? ` ${AI_OWNER_NOTE}` : null}
          </p>
          {aiFailed ? (
            <p role="alert" className="dz-alert">
              {AI_SAVE_FAILED}
            </p>
          ) : null}
        </div>
        <div className="dz-sent">
          <h3 className="dz-sub-title">What On Notice sends outside Atlassian</h3>
          <p data-testid="dz-disclosure">
            The text of requests and comments in {projectName ?? 'the project you pick'} goes to Anthropic (api.anthropic.com) to
            be checked. On Notice does not add names, emails or attachments. Anthropic does not train on API data by default.
          </p>
        </div>
      </Card>

      <Card title="Sample data">
        <p>
          {sampleCount === 0
            ? 'No sample data on this site.'
            : `${sampleCount} sample ${sampleCount === 1 ? 'request' : 'requests'} on this site.`}
        </p>
        <div className="dz-buttons">
          <Button isDisabled={readOnly || !saved.projectKey || sampleBusy || addJob !== null} onClick={() => void onAddSample()}>
            Add sample data
          </Button>
          <Button isDisabled={readOnly || sampleCount === 0 || sampleBusy} onClick={() => setConfirmRemove(true)}>
            Remove sample data
          </Button>
        </div>
        {!saved.projectKey && !readOnly ? <p className="dz-hint">Pick and save a service project to add sample data.</p> : null}
        {confirmRemove ? (
          <div role="alertdialog" aria-label="Remove sample data" className="dz-confirm">
            <p>
              Remove the {sampleCount} sample {sampleCount === 1 ? 'request' : 'requests'} and any cases made from them?
            </p>
            <div className="dz-buttons">
              <Button appearance="danger" onClick={() => void onRemoveSample()}>
                Yes, remove them
              </Button>
              <Button onClick={() => setConfirmRemove(false)}>Keep them</Button>
            </div>
          </div>
        ) : null}
        {addJob ? (
          <JobProgress
            jobId={addJob}
            onDone={(job) => {
              setAddJob(null);
              setSampleMessage(job.status === 'done' ? 'Sample data added.' : 'On Notice could not finish adding the sample data. Try again.');
              void refreshCount();
            }}
          />
        ) : null}
        {sampleMessage ? <p role="status">{sampleMessage}</p> : null}
      </Card>

      <section className="dz-block">
        <button type="button" className="dz-toggle" aria-expanded={advancedOpen} aria-controls="dz-advanced" onClick={() => setAdvancedOpen(!advancedOpen)}>
          {advancedOpen ? <ChevronDownIcon label="" /> : <ChevronRightIcon label="" />}
          Advanced
        </button>
        {advancedOpen ? (
          <div id="dz-advanced" className="dz-card dz-form">
            <fieldset className="dz-field">
              <legend className="dz-field-label">Sample dates</legend>
              {SAMPLE_DATES.map((o) => (
                <label key={o.value} className="dz-radio">
                  <input
                    type="radio"
                    name="dz-sample-dates"
                    value={o.value}
                    checked={draft.sampleDates === o.value}
                    disabled={readOnly}
                    onChange={() => patch({ sampleDates: o.value })}
                  />
                  {o.label}
                </label>
              ))}
            </fieldset>
            <p className="dz-hint">Applies the next time you add sample data. Save settings to keep the choice.</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

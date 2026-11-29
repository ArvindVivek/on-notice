/**
 * The Settings tab (design 1.3 E): project, rules, product type, time zone, products and
 * nicknames, the Use AI switch with what is sent outside Atlassian, sample data, and an
 * Advanced section (collapsed) for the sample dates choice. A person who is not a Jira
 * admin or project admin (`canEdit` false) sees every control read-only.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import ChevronDownIcon from '@atlaskit/icon/core/chevron-down';
import ChevronRightIcon from '@atlaskit/icon/core/chevron-right';
import SectionMessage from '@atlaskit/section-message';
import Toggle from '@atlaskit/toggle';
import { ErrorState, JobProgress, LoadingState } from '@kit/ui';
import type { Settings as SettingsData } from '../../../../src/domain/api';
import { api, call } from '../api';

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

/** The "Your data" paragraph. The judge guide repeats it word for word. */
function YourData() {
  return (
    <p data-testid="dz-your-data">
      Day Zero sends only the text of request descriptions and comments in the project you picked, and only to check them
      for side effects. It never sends names, emails, attachments or other projects. Turn off <strong>Use AI</strong>{' '}
      below and nothing is sent; requests are then saved and wait for a person or for AI to be turned back on. Teams that
      need text to stay inside Atlassian can switch Day Zero to Atlassian-hosted models (Forge LLMs), which run on the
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ margin: '24px 0' }}>
      <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{title}</h2>
      {children}
    </section>
  );
}

function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: ReactNode }) {
  return (
    <div style={{ margin: '12px 0' }}>
      <label htmlFor={id} style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
        {label}
      </label>
      {children}
      {help ? <div style={{ marginTop: 4, color: 'var(--ds-text-subtle, #505258)' }}>{help}</div> : null}
    </div>
  );
}

const inputStyle = { maxWidth: 520, width: '100%', padding: 8, font: 'inherit' } as const;

// ---------------------------------------------------------------- page

type Loaded = {
  saved: SettingsData;
  sampleCount: number;
  projects: Project[];
  /** null when the resolver could not say; the switch is then shown but disabled. */
  aiEnabled: boolean | null;
  /** Jira admin or project admin. Everyone else sees the settings read-only. */
  canEdit: boolean;
};

export const READ_ONLY_MESSAGE = 'Only a Jira admin can change Day Zero settings. You can still see them here.';
type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: Loaded };

export default function Settings() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [draft, setDraft] = useState<SettingsData | null>(null);
  const [productsText, setProductsText] = useState('');
  const [save, setSave] = useState<SaveState>('idle');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiFailed, setAiFailed] = useState(false);

  const [addJob, setAddJob] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleMessage, setSampleMessage] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoad({ state: 'loading' });
    const [settings, projects, ai] = await Promise.all([
      api.getSettings(),
      api.listProjects(),
      call<{ enabled: boolean }>('kit.getAiEnabled'),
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
      data: { saved, sampleCount, projects: projects.data, aiEnabled: ai.ok ? ai.data.enabled : null, canEdit: canEdit === true },
    });
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  if (load.state === 'error') {
    return <ErrorState title="Day Zero could not load the settings." onRetry={() => void fetchAll()} />;
  }
  if (load.state === 'loading' || !draft) return <LoadingState layout="detail" rows={4} />;

  const { saved, sampleCount, projects, aiEnabled, canEdit } = load.data;
  const readOnly = !canEdit;
  const patch = (change: Partial<SettingsData>) => {
    setDraft({ ...draft, ...change });
    setSave('idle');
  };
  const current: SettingsData = { ...draft, products: textToProducts(productsText) };
  const dirty = JSON.stringify(current) !== JSON.stringify(saved);
  const projectName = projects.find((p) => p.key === saved.projectKey)?.name ?? saved.projectKey;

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

  const onToggleAi = async (enabled: boolean) => {
    setAiBusy(true);
    setAiFailed(false);
    const result = await call<{ enabled: boolean }>('kit.setAiEnabled', { enabled });
    setAiBusy(false);
    if (!result.ok) {
      setAiFailed(true);
      return;
    }
    setLoad({ state: 'ready', data: { ...load.data, aiEnabled: result.data.enabled } });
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
      setSampleMessage('Day Zero could not add the sample data. Try again.');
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
      setSampleMessage('Day Zero could not remove the sample data. Try again.');
      return;
    }
    const { removed, cases } = result.data;
    setSampleMessage(
      `Removed ${removed} sample ${removed === 1 ? 'request' : 'requests'} and ${cases} ${cases === 1 ? 'case' : 'cases'}.`,
    );
    setLoad({ state: 'ready', data: { ...load.data, sampleCount: 0 } });
  };

  return (
    <div>
      {readOnly ? (
        <div data-testid="dz-read-only" style={{ margin: '16px 0' }}>
          <SectionMessage appearance="information">
            <p>{READ_ONLY_MESSAGE}</p>
          </SectionMessage>
        </div>
      ) : null}
      <Section title="Service project">
        <Field
          id="dz-project"
          label="Service project"
          help="Nothing is checked and nothing is sent anywhere until you pick a project."
        >
          <select
            id="dz-project"
            style={inputStyle}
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
      </Section>

      <Section title="Rules">
        <Field id="dz-mode" label="Reporting rules">
          <select id="dz-mode" style={inputStyle} disabled={readOnly} value={draft.mode} onChange={(e) => patch({ mode: e.target.value as SettingsData['mode'] })}>
            {RULES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="dz-product-type" label="Product type" help="Cosmetics use a different list of what counts as serious.">
          <select
            id="dz-product-type"
            style={inputStyle}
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
          <select id="dz-time-zone" style={inputStyle} disabled={readOnly} value={draft.timeZone} onChange={(e) => patch({ timeZone: e.target.value })}>
            {timeZones(draft.timeZone).map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id="dz-products"
          label="Products and nicknames"
          help="One product per line. Add nicknames after a colon, separated by commas. For example: Daily Magnesium: magnesium, the daily pills"
        >
          <textarea
            id="dz-products"
            style={inputStyle}
            rows={5}
            readOnly={readOnly}
            value={productsText}
            onChange={(e) => {
              setProductsText(e.target.value);
              setSave('idle');
            }}
          />
        </Field>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Button appearance="primary" isDisabled={readOnly || !dirty || save === 'saving'} onClick={() => void onSave()}>
            Save settings
          </Button>
          {save === 'saved' ? <span role="status">Saved.</span> : null}
          {save === 'failed' ? <span role="alert">Day Zero could not save the settings. Try again.</span> : null}
        </div>
      </Section>

      <Section title="Your data">
        <YourData />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 0' }}>
          <Toggle
            id={AI_SWITCH_ID}
            isChecked={aiEnabled === true}
            isDisabled={readOnly || aiEnabled === null || aiBusy}
            onChange={(e) => void onToggleAi(e.target.checked)}
          />
          <label htmlFor={AI_SWITCH_ID} style={{ fontWeight: 600 }}>
            Use AI
          </label>
        </div>
        <p style={{ margin: '0 0 12px' }}>
          {aiEnabled === null
            ? 'Day Zero could not read this setting right now.'
            : aiEnabled
              ? 'On. Requests in the picked project are checked.'
              : 'Off. Nothing is sent. Requests are saved and wait.'}
        </p>
        {aiFailed ? <p role="alert">Day Zero could not change this setting. Try again.</p> : null}
        <h3 style={{ fontSize: 14, margin: '16px 0 4px' }}>What Day Zero sends outside Atlassian</h3>
        <p data-testid="dz-disclosure" style={{ margin: 0 }}>
          The text of requests and comments in {projectName ?? 'the project you pick'} goes to Anthropic (api.anthropic.com) to
          be checked. Day Zero does not add names, emails or attachments. Anthropic does not train on API data by default.
        </p>
      </Section>

      <Section title="Sample data">
        <p style={{ margin: '0 0 8px' }}>
          {sampleCount === 0
            ? 'No sample data on this site.'
            : `${sampleCount} sample ${sampleCount === 1 ? 'request' : 'requests'} on this site.`}
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button isDisabled={readOnly || !saved.projectKey || sampleBusy || addJob !== null} onClick={() => void onAddSample()}>
            Add sample data
          </Button>
          <Button isDisabled={readOnly || sampleCount === 0 || sampleBusy} onClick={() => setConfirmRemove(true)}>
            Remove sample data
          </Button>
        </div>
        {!saved.projectKey && !readOnly ? <p style={{ margin: '8px 0 0' }}>Pick and save a service project to add sample data.</p> : null}
        {confirmRemove ? (
          <div role="alertdialog" aria-label="Remove sample data" style={{ margin: '12px 0' }}>
            <p style={{ margin: '0 0 8px' }}>
              Remove the {sampleCount} sample {sampleCount === 1 ? 'request' : 'requests'} and any cases made from them?
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button appearance="danger" onClick={() => void onRemoveSample()}>
                Yes, remove them
              </Button>
              <Button onClick={() => setConfirmRemove(false)}>Keep them</Button>
            </div>
          </div>
        ) : null}
        {addJob ? (
          <div style={{ margin: '12px 0' }}>
            <JobProgress
              jobId={addJob}
              onDone={(status) => {
                setAddJob(null);
                setSampleMessage(
                  status === 'done' ? 'Sample data added.' : 'Day Zero could not finish adding the sample data. Try again.',
                );
                void refreshCount();
              }}
            />
          </div>
        ) : null}
        {sampleMessage ? (
          <p role="status" style={{ margin: '12px 0 0' }}>
            {sampleMessage}
          </p>
        ) : null}
      </Section>

      <section style={{ margin: '24px 0' }}>
        <button
          type="button"
          aria-expanded={advancedOpen}
          aria-controls="dz-advanced"
          onClick={() => setAdvancedOpen(!advancedOpen)}
          style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 0, padding: 0, font: 'inherit', fontWeight: 600, cursor: 'pointer', color: 'inherit' }}
        >
          {advancedOpen ? <ChevronDownIcon label="" /> : <ChevronRightIcon label="" />}
          Advanced
        </button>
        {advancedOpen ? (
          <div id="dz-advanced" style={{ margin: '12px 0' }}>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 600, marginBottom: 4 }}>Sample dates</legend>
              {SAMPLE_DATES.map((o) => (
                <label key={o.value} style={{ display: 'block', margin: '4px 0' }}>
                  <input
                    type="radio"
                    name="dz-sample-dates"
                    value={o.value}
                    checked={draft.sampleDates === o.value}
                    disabled={readOnly}
                    onChange={() => patch({ sampleDates: o.value })}
                  />{' '}
                  {o.label}
                </label>
              ))}
            </fieldset>
            <p style={{ margin: '8px 0 0' }}>Applies the next time you add sample data. Save settings to keep the choice.</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

/**
 * Local stand-in for the kit's `@kit/ui` (kit design section 8), with the contract's
 * component names and props. Plain frames only, like the real ones. WAITING ON THE KIT:
 * when src/kit/ui is synced, the `@kit/ui` alias in static/vite.shared.ts,
 * static/tsconfig.json and vitest.config.ts moves there and this folder is deleted.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { invoke } from '../invoke';

export function AppShell(props: { accent: string; title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="kit-app-shell" style={{ ['--app-accent' as string]: props.accent, padding: 16 }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{props.title}</h1>
        {props.actions ? <div>{props.actions}</div> : null}
      </header>
      <main>{props.children}</main>
    </div>
  );
}

export function LoadingState(props: { layout: 'list' | 'table' | 'cards' | 'detail'; rows: number }) {
  return (
    <div role="status" aria-label="Loading" aria-busy="true" data-layout={props.layout}>
      {Array.from({ length: props.rows }, (_, i) => (
        <div
          key={i}
          className="kit-skeleton-row"
          style={{
            height: props.layout === 'cards' ? 96 : props.layout === 'detail' ? 64 : 40,
            margin: '8px 0',
            borderRadius: 4,
            background: 'var(--ds-skeleton, #DCDFE4)',
          }}
        />
      ))}
    </div>
  );
}

export function EmptyState(props: { title: string; body: string; action?: ReactNode }) {
  return (
    <section style={{ textAlign: 'center', padding: '32px 16px' }}>
      <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{props.title}</h2>
      <p style={{ margin: '0 0 16px' }}>{props.body}</p>
      {props.action ?? null}
    </section>
  );
}

export function ErrorState(props: { title?: string; onRetry: () => void }) {
  return (
    <section role="alert" style={{ textAlign: 'center', padding: '32px 16px' }}>
      <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{props.title ?? 'Something went wrong.'}</h2>
      <button type="button" onClick={props.onRetry}>
        Try again
      </button>
    </section>
  );
}

export function SampleLimitReached() {
  return (
    <section role="status">
      This sample has used today&apos;s AI limit. Everything else still works. The limit resets at midnight UTC.
    </section>
  );
}

/** The kit's AI-usage line (not Day Zero's limits line). Hidden in the stand-in. */
export function LimitsLine() {
  return null;
}

export function JobProgress(props: { jobId: string; onDone: (status: 'done' | 'failed') => void }) {
  const [job, setJob] = useState<{ step: number; total: number; message: string } | null>(null);
  const done = useRef(props.onDone);
  done.current = props.onDone;
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const j = await invoke<{ status: string; step: number; total: number; message: string }>('kit.getJob', {
          jobId: props.jobId,
        });
        if (stopped) return;
        setJob(j);
        if (j.status === 'done' || j.status === 'failed') {
          done.current(j.status);
          return;
        }
      } catch (err) {
        console.error('JobProgress poll failed', err);
      }
      if (!stopped) timer = setTimeout(tick, 1500);
    };
    void tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [props.jobId]);
  const total = Math.max(job?.total ?? 1, 1);
  const step = job?.step ?? 0;
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={step}>
      <div>{job ? `Step ${Math.min(step + 1, total)} of ${total}` : 'Starting'}</div>
      {job?.message ? <div>{job.message}</div> : null}
    </div>
  );
}

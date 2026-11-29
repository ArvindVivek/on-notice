/**
 * The issue panel (design 1.3 A): On Notice inside one request. It loads the panel view for
 * the request it sits in, keeps looking while a check runs, and shows one of six states:
 * not checked yet, checking, clear, a case, the daily limit, or an error. Until the first
 * answer arrives it shows a skeleton in the layout the answer will most likely have, so the
 * panel never paints one thing and then jumps to another.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BRAND, LIMITS_LINE } from '../../../src/brand';
import type { PanelView } from '../../../src/domain/api';
import { themeCss } from '../../home/src/theme';
import { UsageLine } from '../../shared/UsageLine';
import { api } from './api';
import { CasePanel } from './components/CasePanel';
import { CaseSkeleton, Clear, Failed, LimitReached, NotChecked, QuietSkeleton } from './components/QuietStates';
import { enableTheme, readContext, type PanelContext } from './context';
import './panel.css';

export interface PanelProps {
  /** Where the panel is running. Left out, it is read from the Forge bridge. */
  context?: PanelContext;
  /** How often to look again while a check is running, in milliseconds. */
  pollMs?: number;
}

// A check takes a few seconds. Looking every 2.5 s feels live without crowding the resolver.
const POLL_MS = 2500;
// Stop after about 5 minutes (120 looks): the kit's reaper has dealt with a stuck job by then.
const MAX_POLLS = 120;

type Load = { phase: 'loading' } | { phase: 'ready'; view: PanelView } | { phase: 'failed' };

/** Remembers whether a request was a case last time, so its skeleton can be drawn in the right layout. */
const shapeKey = (issueKey: string) => `${BRAND.prefix}:panel:shape:${issueKey}`;

function readShape(issueKey: string | null): 'case' | 'quiet' {
  if (!issueKey) return 'quiet';
  try {
    return window.localStorage.getItem(shapeKey(issueKey)) === 'case' ? 'case' : 'quiet';
  } catch {
    return 'quiet';
  }
}

function saveShape(issueKey: string, view: PanelView): void {
  if (view.state === 'checking' || view.state === 'error') return;
  try {
    window.localStorage.setItem(shapeKey(issueKey), view.state === 'case' ? 'case' : 'quiet');
  } catch {
    // Storage can be blocked. The panel still works; the first skeleton is just the compact one.
  }
}

export function App(props: PanelProps) {
  const [ctx, setCtx] = useState<PanelContext | null>(props.context ?? null);
  const [load, setLoad] = useState<Load>({ phase: 'loading' });
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const latest = useRef(0);
  const pollMs = props.pollMs ?? POLL_MS;

  useEffect(() => {
    void enableTheme();
  }, []);

  useEffect(() => {
    if (props.context) {
      setCtx(props.context);
      return;
    }
    let cancelled = false;
    void readContext().then((c) => {
      if (!cancelled) setCtx(c);
    });
    return () => {
      cancelled = true;
    };
  }, [props.context]);

  const issueKey = ctx?.issueKey ?? null;
  const ctxReady = ctx !== null;

  const show = useCallback(
    (view: PanelView) => {
      latest.current += 1;
      if (issueKey) saveShape(issueKey, view);
      setLoad({ phase: 'ready', view });
    },
    [issueKey],
  );

  const refresh = useCallback(async () => {
    if (!issueKey) return;
    const mine = (latest.current += 1);
    const res = await api.getPanel({ issueKey });
    // A newer answer (a later load, or a saved change) wins over this one.
    if (mine !== latest.current) return;
    if (res.ok) {
      saveShape(issueKey, res.data);
      setLoad({ phase: 'ready', view: res.data });
    } else {
      setLoad({ phase: 'failed' });
    }
  }, [issueKey]);

  // First load, once the request is known.
  useEffect(() => {
    if (!ctxReady) return;
    if (!issueKey) {
      console.error('On Notice: the panel was opened outside a request');
      setLoad({ phase: 'failed' });
      return;
    }
    setLoad({ phase: 'loading' });
    void refresh();
  }, [ctxReady, issueKey, refresh]);

  // While a check runs, keep looking until it finishes.
  const checking = load.phase === 'ready' && load.view.state === 'checking';
  useEffect(() => {
    if (!checking || !issueKey) return;
    let stopped = false;
    let polls = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      polls += 1;
      const res = await api.getPanel({ issueKey });
      if (stopped) return;
      if (res.ok && res.data.state !== 'checking') {
        show(res.data);
        return;
      }
      // A failed look is not shown: the next one may work. Give up only after the full wait.
      if (polls >= MAX_POLLS) {
        console.error('On Notice: the check did not finish in time');
        setLoad({ phase: 'failed' });
        return;
      }
      timer = setTimeout(() => void look(), pollMs);
    };
    timer = setTimeout(() => void look(), pollMs);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [checking, issueKey, pollMs, show]);

  const checkNow = async () => {
    if (!issueKey || load.phase !== 'ready') return;
    setStarting(true);
    setStartFailed(false);
    const res = await api.checkNow({ issueKey });
    setStarting(false);
    if (res.ok) show({ ...load.view, state: 'checking' });
    else setStartFailed(true);
  };

  const retry = () => {
    setLoad({ phase: 'loading' });
    void refresh();
  };

  const timeZone = ctx?.timeZone ?? 'UTC';
  let state: string = load.phase === 'ready' ? load.view.state : load.phase === 'failed' ? 'error' : 'loading';
  let content;

  if (load.phase === 'loading') {
    content = readShape(issueKey) === 'case' ? <CaseSkeleton checking={false} /> : <QuietSkeleton />;
  } else if (load.phase === 'failed' || !ctx || !issueKey) {
    state = 'error';
    content = <Failed onRetry={retry} />;
  } else {
    const view = load.view;
    if (view.state === 'case' && view.caseRow && view.body) {
      content = <CasePanel view={view} row={view.caseRow} body={view.body} issueKey={issueKey} ctx={ctx} onView={show} />;
    } else if (view.state === 'checking') {
      content = <CaseSkeleton checking />;
    } else if (view.state === 'clear') {
      content = <Clear checkedAt={view.checkedAt} timeZone={timeZone} busy={starting} failed={startFailed} onCheck={() => void checkNow()} />;
    } else if (view.state === 'limit') {
      content = <LimitReached reason={view.limitReason} />;
    } else if (view.state === 'not-checked') {
      content = <NotChecked busy={starting} failed={startFailed} onCheck={() => void checkNow()} />;
    } else {
      // The 'error' state, or a case with no body: never a blank panel.
      state = 'error';
      content = <Failed onRetry={retry} />;
    }
  }

  // The panel's own frame, not the kit's AppShell: Jira already titles an issue panel, so the
  // name is one small row. The kit shell (v0.1.0-rc1) draws a 24px title under an accent bar
  // inside 24px of padding, about 90px before any content, and has no compact option.
  return (
    <div className="dz-panel" data-testid="dz-panel" data-state={state}>
      <style>{themeCss()}</style>
      <header className="dz-brand">
        <span className="dz-brand-mark" aria-hidden="true" />
        <h1 className="dz-brand-name">{BRAND.name}</h1>
      </header>
      <main>{content}</main>
      <footer className="dz-footer" data-testid="dz-footer">
        <p data-testid="dz-limits-line">{LIMITS_LINE}</p>
        <UsageLine timeZone={ctx?.timeZone} />
      </footer>
    </div>
  );
}

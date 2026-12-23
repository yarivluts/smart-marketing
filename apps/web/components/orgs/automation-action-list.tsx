'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { actionStatusLabelKey, diffFieldLabelKey, diffValueText, violationLabelKey, type AutomationActionView } from '@/lib/orgs/automation-view';

export interface AutomationActionListProps {
  orgId: string;
  projectId: string;
  actions: AutomationActionView[];
  canApprove: boolean;
  canExecute?: boolean;
}

function VerifyControls({ orgId, projectId, actionId }: { orgId: string; projectId: string; actionId: string }): React.ReactElement {
  const t = useTranslations('Automation');
  const router = useRouter();
  const [guardedMetricBefore, setGuardedMetricBefore] = useState('');
  const [guardedMetricAfter, setGuardedMetricAfter] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState<'server' | 'offline' | null>(null);

  async function handleVerify(): Promise<void> {
    setSubmitting(true);
    setFailed(null);
    try {
      const before = guardedMetricBefore.trim().length > 0 ? Number(guardedMetricBefore) : undefined;
      const after = guardedMetricAfter.trim().length > 0 ? Number(guardedMetricAfter) : undefined;
      const response = await fetch(`/api/orgs/${orgId}/projects/${projectId}/automation/actions/${actionId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guardedMetricBefore: before, guardedMetricAfter: after }),
      });
      if (!response.ok) {
        setFailed('server');
        return;
      }
      router.refresh();
    } catch {
      // Dropped connection: say so instead of leaving the button looking dead.
      setFailed('offline');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground" htmlFor={`verify-metric-before-${actionId}`}>
          {t('verifyGuardedMetricBeforeLabel')}
        </label>
        <Input
          id={`verify-metric-before-${actionId}`}
          type="number"
          className="h-8 w-24"
          value={guardedMetricBefore}
          onChange={(event) => setGuardedMetricBefore(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground" htmlFor={`verify-metric-after-${actionId}`}>
          {t('verifyGuardedMetricAfterLabel')}
        </label>
        <Input
          id={`verify-metric-after-${actionId}`}
          type="number"
          className="h-8 w-24"
          value={guardedMetricAfter}
          onChange={(event) => setGuardedMetricAfter(event.target.value)}
        />
      </div>
      <Button type="button" size="sm" variant="outline" disabled={submitting} onClick={handleVerify}>
        {t('verifyButton')}
      </Button>
      {failed ? (
        <p role="alert" className="w-full text-destructive">
          {t(failed === 'server' ? 'actionTransitionServerError' : 'actionTransitionError')}
        </p>
      ) : null}
    </div>
  );
}

/** A project's KAN-71 automation action queue/history — the approve/execute/verify/rollback controls for each action's current status. */
export function AutomationActionList({ orgId, projectId, actions, canApprove, canExecute = true }: AutomationActionListProps): React.ReactElement {
  const t = useTranslations('Automation');
  const router = useRouter();
  const [pendingActionId, setPendingActionId] = useState<string | null>(null);
  const [failedAction, setFailedAction] = useState<{ id: string; kind: 'server' | 'offline' } | null>(null);

  async function runTransition(actionId: string, transition: 'approve' | 'reject' | 'execute' | 'rollback'): Promise<void> {
    setPendingActionId(actionId);
    setFailedAction(null);
    try {
      const response = await fetch(`/api/orgs/${orgId}/projects/${projectId}/automation/actions/${actionId}/${transition}`, { method: 'POST' });
      if (!response.ok) {
        setFailedAction({ id: actionId, kind: 'server' });
        return;
      }
      router.refresh();
    } catch {
      // Dropped connection: say so instead of leaving the button looking dead.
      setFailedAction({ id: actionId, kind: 'offline' });
    } finally {
      setPendingActionId(null);
    }
  }

  if (actions.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('actionsEmptyNote')}</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {actions.map((action) => (
        <li key={action.id} className="flex flex-col gap-2 rounded-md border border-input px-3 py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{action.targetLabel}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{t(actionStatusLabelKey(action.status))}</span>
          </div>
          <ul className="flex flex-col gap-0.5 text-muted-foreground">
            {action.diffEntries.map((entry) => {
              const labelKey = diffFieldLabelKey(entry.key);
              return (
                <li key={entry.key}>
                  {/* A field with no previous value (a new campaign draft) is new, not "undefined -> x". */}
                  {entry.before === undefined || entry.before === null
                    ? t('diffRowLineNew', { label: labelKey ? t(labelKey) : entry.key, after: diffValueText(entry.after, t) })
                    : t('diffRowLine', {
                        label: labelKey ? t(labelKey) : entry.key,
                        before: diffValueText(entry.before, t),
                        after: diffValueText(entry.after, t),
                      })}
                </li>
              );
            })}
          </ul>
          {action.guardrailViolations.length > 0 ? (
            <ul className="list-inside list-disc text-destructive">
              {action.guardrailViolations.map((violation, index) => (
                <li key={index}>{t(violationLabelKey(violation.type))}</li>
              ))}
            </ul>
          ) : null}
          {action.failureReason ? (
            <div className="flex flex-col gap-0.5 text-destructive" data-testid={`automation-failure-${action.id}`}>
              <p>
                {/* A bare code such as quota_exceeded means nothing to a person: say the change failed without it. */}
                {/^[a-z0-9]+(_[a-z0-9]+)+$/.test(action.failureReason.trim())
                  ? t('failureNoReasonLine')
                  : t('failureReasonLine', { reason: action.failureReason })}
              </p>
              <p className="text-muted-foreground">{t('failureNextStep')}</p>
            </div>
          ) : null}
          {action.rollbackReason ? (
            <p className="text-muted-foreground" data-testid={`automation-rollback-${action.id}`}>
              {t(
                action.rollbackReason === 'manual'
                  ? 'rollbackManual'
                  : action.rollbackReason === 'guardrail_regression'
                    ? 'rollbackGuardrail'
                    : 'rollbackOther',
              )}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {action.status === 'awaiting_approval' && canApprove ? (
              <>
                <Button type="button" size="sm" disabled={pendingActionId === action.id} onClick={() => runTransition(action.id, 'approve')}>
                  {t('approveButton')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pendingActionId === action.id}
                  onClick={() => runTransition(action.id, 'reject')}
                >
                  {t('rejectButton')}
                </Button>
              </>
            ) : null}
            {action.status === 'blocked' && canApprove ? (
              <Button type="button" size="sm" variant="outline" disabled={pendingActionId === action.id} onClick={() => runTransition(action.id, 'reject')}>
                {t('rejectButton')}
              </Button>
            ) : null}
            {action.status === 'approved' && canExecute ? (
              <Button type="button" size="sm" disabled={pendingActionId === action.id} onClick={() => runTransition(action.id, 'execute')}>
                {t('executeButton')}
              </Button>
            ) : null}
            {action.status === 'executed' && canExecute ? (
              <>
                <VerifyControls orgId={orgId} projectId={projectId} actionId={action.id} />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pendingActionId === action.id}
                  onClick={() => runTransition(action.id, 'rollback')}
                >
                  {t('rollbackButton')}
                </Button>
              </>
            ) : null}
            {action.status === 'verified' && canExecute ? (
              <Button type="button" size="sm" variant="outline" disabled={pendingActionId === action.id} onClick={() => runTransition(action.id, 'rollback')}>
                {t('rollbackButton')}
              </Button>
            ) : null}
          </div>
          {failedAction?.id === action.id ? (
            <p role="alert" className="text-destructive">
              {t(failedAction.kind === 'server' ? 'actionTransitionServerError' : 'actionTransitionError')}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

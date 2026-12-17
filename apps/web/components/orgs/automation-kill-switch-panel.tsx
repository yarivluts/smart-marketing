'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AutomationKillSwitchStatus } from '@/lib/orgs/automation-view';

export interface AutomationKillSwitchPanelProps {
  orgId: string;
  status: AutomationKillSwitchStatus;
  /** Whether the caller holds org-wide `automation.execute` to engage/disengage the org-wide kill switch. Defaults to `true`. */
  canManage?: boolean;
}

/** The org's KAN-71 "pause all automation" kill switch — engage (with a required reason) or disengage. */
export function AutomationKillSwitchPanel({
  orgId,
  status,
  canManage = true,
}: AutomationKillSwitchPanelProps): React.ReactElement {
  const t = useTranslations('Automation');
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(engaged: boolean, event?: FormEvent<HTMLFormElement>): Promise<void> {
    event?.preventDefault();
    setError(null);
    if (engaged && reason.trim().length === 0) {
      setError(t('killSwitchReasonRequiredError'));
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/orgs/${orgId}/automation/kill-switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engaged, reason: engaged ? reason.trim() : undefined }),
      });
      if (!response.ok) {
        // The server answered but refused: the internet is fine, so do not blame it.
        setError(t(engaged ? 'killSwitchEngageServerError' : 'killSwitchServerError'));
        return;
      }
      setReason('');
      router.refresh();
    } catch {
      // Dropped connection: say plainly what state automation is still in.
      setError(t(engaged ? 'killSwitchEngageError' : 'killSwitchError'));
    } finally {
      setSubmitting(false);
    }
  }

  if (status.engaged) {
    return (
      <div className="flex flex-col gap-3 rounded-md border border-destructive/50 bg-destructive/10 p-4">
        <p className="text-sm font-medium text-destructive">{status.reason?.trim()
            ? t('killSwitchEngagedNote', { reason: status.reason.trim() })
            : t('killSwitchEngagedNoReasonNote')}</p>
        {canManage ? (
          <Button type="button" variant="outline" disabled={submitting} onClick={() => toggle(false)}>
            {t('killSwitchDisengageButton')}
          </Button>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  if (!canManage) {
    return <p className="text-sm text-muted-foreground">{t('killSwitchDisengagedNote')}</p>;
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => toggle(true, event)}>
      <p className="text-sm text-muted-foreground">{t('killSwitchDisengagedNote')}</p>
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium" htmlFor="kill-switch-reason">
          {t('killSwitchReasonLabel')}
        </label>
        <Input
          id="kill-switch-reason"
          value={reason}
          placeholder={t('killSwitchReasonPlaceholder')}
          aria-describedby="kill-switch-reason-hint"
          onChange={(event) => setReason(event.target.value)}
        />
        <p id="kill-switch-reason-hint" className="text-xs text-muted-foreground">
          {t('killSwitchReasonHint')}
        </p>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="destructive" disabled={submitting}>
        {t('killSwitchEngageButton')}
      </Button>
    </form>
  );
}

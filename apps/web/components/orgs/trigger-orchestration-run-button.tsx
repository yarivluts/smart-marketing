'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';

export interface TriggerOrchestrationRunButtonProps {
  orgId: string;
  projectId: string;
}

/** Manually triggers one orchestration run for a project right now (KAN-38) from the ingest-health page's orchestration section. */
export function TriggerOrchestrationRunButton({ orgId, projectId }: TriggerOrchestrationRunButtonProps): React.ReactElement {
  const t = useTranslations('IngestHealth');
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<'none' | 'failed' | 'offline'>('none');

  async function handleClick(): Promise<void> {
    setError('none');
    setSubmitting(true);
    try {
      const response = await fetch(`/api/orgs/${orgId}/projects/${projectId}/ingest-health/trigger-orchestration-run`, {
        method: 'POST',
      });
      if (!response.ok) {
        setError('failed');
        return;
      }
      router.refresh();
    } catch {
      setError('offline');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Button type="button" variant="outline" size="sm" onClick={handleClick} disabled={submitting}>
        {t('orchestrationTriggerButton')}
      </Button>
      {error !== 'none' ? (
        <p role="alert" className="text-xs text-destructive">
          {error === 'offline' ? t('orchestrationTriggerOffline') : t('orchestrationTriggerError')}
        </p>
      ) : null}
    </div>
  );
}

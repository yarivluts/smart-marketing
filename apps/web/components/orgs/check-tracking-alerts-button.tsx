'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';

export interface CheckTrackingAlertsButtonProps {
  orgId: string;
  projectId: string;
}

/** Manually checks every active event schema's volume for a project right now (KAN-36) from the schema registry's tracking-alerts section. */
export function CheckTrackingAlertsButton({ orgId, projectId }: CheckTrackingAlertsButtonProps): React.ReactElement {
  const t = useTranslations('SchemaRegistry');
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<'server' | 'offline' | null>(null);

  async function handleClick(): Promise<void> {
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch(`/api/orgs/${orgId}/projects/${projectId}/schema-defs/check-tracking-alerts`, {
        method: 'POST',
      });
      if (!response.ok) {
        setError('server');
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
        {t('trackingAlertCheckButton')}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {t(error === 'offline' ? 'trackingAlertCheckOffline' : 'trackingAlertCheckError')}
        </p>
      ) : null}
    </div>
  );
}

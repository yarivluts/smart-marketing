'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';

export interface RevokeApiKeyButtonProps {
  orgId: string;
  projectId: string;
  apiKeyId: string;
}

export function RevokeApiKeyButton({ orgId, projectId, apiKeyId }: RevokeApiKeyButtonProps): React.ReactElement {
  const t = useTranslations('ApiKeys');
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<'server' | 'network' | null>(null);

  async function handleClick(): Promise<void> {
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch(`/api/orgs/${orgId}/projects/${projectId}/keys/${apiKeyId}`, { method: 'DELETE' });
      if (!response.ok) {
        setError('server');
        return;
      }
      router.refresh();
    } catch {
      // A dropped connection rejects fetch; only this case blames the internet.
      setError('network');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" variant="destructive" size="sm" onClick={handleClick} disabled={submitting}>
        {t('revoke')}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {t(error === 'network' ? 'revokeNetworkError' : 'revokeError')}
        </p>
      ) : null}
    </div>
  );
}

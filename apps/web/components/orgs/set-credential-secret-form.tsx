'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** Why an action failed: the server said no, or the request never got through. */
type FailKind = 'server' | 'network' | null;

export interface SetCredentialSecretFormProps {
  orgId: string;
  credentialId: string;
  hasSecret: boolean;
  /**
   * Whether the stored secret is actually readable, not merely present
   * (KAN-173). `null` when there is no secret.
   */
  secretKeyState: 'current' | 'rotatable' | 'unreadable' | 'vault_not_configured' | null;
}

/**
 * Write-only secret entry for a shared credential (KAN-29): the raw secret
 * is only ever submitted, never fetched back — matches how a password field
 * behaves, and keeps the decrypted value off the wire in both directions
 * except this one submit. Also exposes rotate (re-wrap under the current KMS
 * key) and clear (KAN-134 — remove the stored secret entirely, e.g. once a
 * leaked token has to be invalidated immediately and a replacement isn't
 * ready yet) once a secret is set. Clearing confirms first, the same
 * "irreversible destructive action" posture `DismissQuarantinedRecordButton`/
 * `DeleteGoalButton` already take — it immediately breaks any plugin sync
 * relying on this credential and the removed ciphertext can't be recovered.
 */
export function SetCredentialSecretForm({ orgId, credentialId, hasSecret, secretKeyState }: SetCredentialSecretFormProps): React.ReactElement {
  const t = useTranslations('ResourceLibrary');
  const router = useRouter();
  const [secret, setSecret] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<FailKind>(null);
  const [rotating, setRotating] = useState(false);
  const [rotateError, setRotateError] = useState<FailKind>(null);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<FailKind>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch(`/api/orgs/${orgId}/resources/credentials/${credentialId}/secret`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret }),
      });
      if (!response.ok) {
        setError('server');
        return;
      }
      setSecret('');
      router.refresh();
    } catch {
      setError('network');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRotate(): Promise<void> {
    setRotateError(null);
    setRotating(true);
    try {
      const response = await fetch(`/api/orgs/${orgId}/resources/credentials/${credentialId}/secret/rotate`, {
        method: 'POST',
      });
      if (!response.ok) {
        setRotateError('server');
        return;
      }
      router.refresh();
    } catch {
      setRotateError('network');
    } finally {
      setRotating(false);
    }
  }

  async function handleClear(): Promise<void> {
    if (!window.confirm(t('clearSecretConfirm'))) {
      return;
    }
    setClearError(null);
    setClearing(true);
    try {
      const response = await fetch(`/api/orgs/${orgId}/resources/credentials/${credentialId}/secret`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        setClearError('server');
        return;
      }
      router.refresh();
    } catch {
      setClearError('network');
    } finally {
      setClearing(false);
    }
  }

  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={handleSubmit} noValidate>
      <span className="text-xs text-muted-foreground">{hasSecret ? t('secretSet') : t('secretNotSet')}</span>
      {/* Only ever shown alongside "Secret set" — the point is that the reassuring
          label was, on its own, not enough to tell a working credential from a
          broken one. */}
      {secretKeyState === 'unreadable' || secretKeyState === 'vault_not_configured' ? (
        <span className="text-xs font-medium text-destructive">
          {secretKeyState === 'unreadable' ? t('secretKeyUnreadable') : t('secretKeyVaultNotConfigured')}
        </span>
      ) : secretKeyState === 'rotatable' ? (
        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">{t('secretKeyRotatable')}</span>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium" htmlFor={`credential-secret-${credentialId}`}>
          {t('secretLabel')}
        </label>
        <Input
          id={`credential-secret-${credentialId}`}
          type="password"
          autoComplete="off"
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
        />
      </div>
      <Button type="submit" disabled={submitting || secret.trim().length === 0}>
        {hasSecret ? t('updateSecret') : t('setSecret')}
      </Button>
      {hasSecret ? (
        <Button type="button" variant="outline" disabled={rotating} onClick={handleRotate}>
          {t('rotateSecretKey')}
        </Button>
      ) : null}
      {hasSecret ? (
        <Button type="button" variant="outline" disabled={clearing} onClick={handleClear}>
          {t('clearSecret')}
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {t(`setSecretError${error === 'network' ? 'Network' : ''}`)}
        </p>
      ) : null}
      {rotateError ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {t(`rotateSecretKeyError${rotateError === 'network' ? 'Network' : ''}`)}
        </p>
      ) : null}
      {clearError ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {t(`clearSecretError${clearError === 'network' ? 'Network' : ''}`)}
        </p>
      ) : null}
    </form>
  );
}

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/auth-context';
import { Button } from '@/components/ui/button';

export interface SwitchAccountButtonProps {
  fromPath: string;
}

/** Signs the current user out and sends them back to /login, for the invite-email-mismatch case. */
export function SwitchAccountButton({ fromPath }: SwitchAccountButtonProps): React.ReactElement {
  const t = useTranslations('Invite');
  const router = useRouter();
  const { signOut } = useAuth();

  const [failed, setFailed] = useState(false);

  async function handleClick(): Promise<void> {
    setFailed(false);
    try {
      await signOut();
    } catch {
      setFailed(true);
      return;
    }
    router.push({ pathname: '/login', query: { from: fromPath } });
  }

  return (
    <div className="flex flex-col gap-1">
      <Button size="sm" variant="outline" onClick={handleClick}>
        {t('switchAccount')}
      </Button>
      {failed ? (
        <p role="alert" className="text-xs text-destructive">
          {t('signOutFailed')}
        </p>
      ) : null}
    </div>
  );
}

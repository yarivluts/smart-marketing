'use client';

import * as React from 'react';
import { useState, useTransition, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, RotateCcw, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { quickActionErrorKey } from './quick-action-error';
import { Switch } from '@/components/ui/switch';

export interface CampaignStatusToggleProps {
  orgId: string;
  projectId: string;
  targetId: string;
  campaignLabel: string;
  initialStatus: 'enabled' | 'paused' | 'removed' | 'none' | null;
  disabled?: boolean;
  onStatusChange?: (newStatus: 'enabled' | 'paused') => void;
}

interface ToastState {
  visible: boolean;
  message: string;
  actionId?: string;
  previousStatus?: 'enabled' | 'paused';
}

export function CampaignStatusToggle({
  orgId,
  projectId,
  targetId,
  campaignLabel,
  initialStatus,
  disabled = false,
  onStatusChange,
}: CampaignStatusToggleProps): React.ReactElement {
  const t = useTranslations('Campaigns');
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [currentStatus, setCurrentStatus] = useState<'enabled' | 'paused'>(
    initialStatus === 'enabled' ? 'enabled' : 'paused',
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [undone, setUndone] = useState(false);

  // Sync state if initialStatus changes
  useEffect(() => {
    if (initialStatus === 'enabled' || initialStatus === 'paused') {
      setCurrentStatus(initialStatus);
    }
  }, [initialStatus]);

  // Ephemeral toast auto-dismiss after 6 seconds
  useEffect(() => {
    if (!toast?.visible) return;
    const timer = setTimeout(() => {
      setToast((prev) => (prev ? { ...prev, visible: false } : null));
    }, 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function handleToggle(): Promise<void> {
    if (disabled || isSyncing) return;
    setUndone(false);

    const previousStatus = currentStatus;
    const nextStatus: 'enabled' | 'paused' = currentStatus === 'enabled' ? 'paused' : 'enabled';
    const actionType = nextStatus === 'enabled' ? 'campaign_activation' : 'campaign_pause';

    // 1. Optimistic update
    setCurrentStatus(nextStatus);
    setIsSyncing(true);
    setErrorMessage(null);
    if (onStatusChange) {
      onStatusChange(nextStatus);
    }

    try {
      const response = await fetch(
        `/api/orgs/${orgId}/projects/${projectId}/automation/actions/quick-execute`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ targetId, actionType }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        // Rollback state on error
        setCurrentStatus(previousStatus);
        if (onStatusChange) {
          onStatusChange(previousStatus);
        }

        setErrorMessage(t(quickActionErrorKey(response.status, data)));
        return;
      }

      // Success: show 6s Undo toast
      setToast({
        visible: true,
        message: t('actionSuccessToast', { name: campaignLabel, status: nextStatus }),
        actionId: data.id,
        previousStatus,
      });

      startTransition(() => {
        router.refresh();
      });
    } catch {
      setCurrentStatus(previousStatus);
      if (onStatusChange) {
        onStatusChange(previousStatus);
      }
      setErrorMessage(t('quickActionError'));
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleUndo(): Promise<void> {
    if (!toast?.previousStatus || isSyncing) return;

    const targetStatusToRestore = toast.previousStatus;
    const actionId = toast.actionId;
    const statusBeforeUndo = currentStatus;
    setToast(null);
    setUndone(false);
    setIsSyncing(true);
    setCurrentStatus(targetStatusToRestore);

    try {
      let undoResponse: Response;
      if (actionId) {
        undoResponse = await fetch(
          `/api/orgs/${orgId}/projects/${projectId}/automation/actions/${actionId}/rollback`,
          { method: 'POST' },
        );
      } else {
        undoResponse = await fetch(
          `/api/orgs/${orgId}/projects/${projectId}/automation/actions/quick-execute`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              targetId,
              actionType:
                targetStatusToRestore === 'enabled'
                  ? 'campaign_activation'
                  : 'campaign_pause',
            }),
          },
        );
      }

      if (!undoResponse.ok) {
        // The undo did not happen: show the state the campaign is really in.
        setCurrentStatus(statusBeforeUndo);
        setErrorMessage(t('undoServerError'));
        return;
      }

      if (onStatusChange) {
        onStatusChange(targetStatusToRestore);
      }
      setUndone(true);

      startTransition(() => {
        router.refresh();
      });
    } catch {
      setCurrentStatus(statusBeforeUndo);
      setErrorMessage(t('undoError'));
    } finally {
      setIsSyncing(false);
    }
  }

  const isEnabled = currentStatus === 'enabled';

  return (
    <div className="relative inline-flex flex-col gap-1" data-testid="campaign-status-toggle">
      <div className="flex items-center gap-2">
        <Switch
          checked={isEnabled}
          onCheckedChange={handleToggle}
          disabled={disabled || isSyncing}
          aria-label={t('statusToggleLabel', { name: campaignLabel })}
          variant="emerald"
        />

        <span
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold ${
            isEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
          }`}
        >
          {isSyncing ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" aria-hidden="true" />
              <span className="text-[11px] font-normal text-muted-foreground">
                {t('statusSyncing')}
              </span>
            </>
          ) : isEnabled ? (
            t('statusActive')
          ) : (
            t('statusPaused')
          )}
        </span>
      </div>

      {/* Inline Error alert */}
      {errorMessage ? (
        <div role="alert" className="flex items-center gap-1 text-[11px] text-destructive mt-0.5">
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {/* Confirms the undo worked, so the change back is not silent */}
      {undone ? (
        <div role="status" data-testid="undo-done" className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" aria-hidden="true" />
          <span>{t('undoSuccessToast')}</span>
        </div>
      ) : null}

      {/* Ephemeral 6s Undo Toast */}
      {toast?.visible ? (
        <div
          data-testid="undo-toast"
          role="status"
          className="fixed inset-x-4 bottom-4 z-50 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 text-xs text-card-foreground shadow-xl animate-in fade-in slide-in-from-bottom-3 sm:inset-x-auto sm:bottom-6 sm:end-6"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            <span className="max-w-[280px] break-words" dir="auto">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={handleUndo}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground transition-colors hover:bg-secondary/80 focus:outline-hidden"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>{t('undoButton')}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import enMessages from '@/messages/en.json';
import heMessages from '@/messages/he.json';
import { AutomationActionList } from './automation-action-list';
import type { AutomationActionView } from '@/lib/orgs/automation-view';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const failed: AutomationActionView = {
  id: 'a1',
  targetId: 't1',
  targetLabel: 'Spring sale',
  status: 'failed',
  diffEntries: [],
  guardrailViolations: [],
  proposedAt: '2026-10-16T08:00:00Z',
  failureReason: 'Budget too low',
};

describe('AutomationActionList failure', () => {
  it('says the change was not applied and what to do next, in English', () => {
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[failed]} canApprove />);
    const box = screen.getByTestId('automation-failure-a1');
    expect(box).toHaveTextContent('This change was not applied. The reason given: Budget too low');
    expect(box).toHaveTextContent('propose the change again');
    expect(box).not.toHaveTextContent('Execution failed');
  });

  it('is translated in Hebrew', () => {
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[failed]} canApprove />, { locale: 'he' });
    expect(screen.getByTestId('automation-failure-a1')).toHaveTextContent(heMessages.Automation.failureNextStep);
    expect(heMessages.Automation.failureReasonLine).not.toContain('פלטפורמ');
  });

  it('never pastes a raw code such as quota_exceeded into the sentence', () => {
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[{ ...failed, failureReason: 'quota_exceeded' }]} canApprove />);
    const box = screen.getByTestId('automation-failure-a1');
    expect(box).toHaveTextContent(enMessages.Automation.failureNoReasonLine);
    expect(box).not.toHaveTextContent('quota_exceeded');
    expect(box).toHaveTextContent('propose the change again');
  });

  it('shows the no-reason line in Hebrew too', () => {
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[{ ...failed, failureReason: 'rate_limited' }]} canApprove />, { locale: 'he' });
    expect(screen.getByTestId('automation-failure-a1')).toHaveTextContent(heMessages.Automation.failureNoReasonLine);
    expect(screen.getByTestId('automation-failure-a1')).not.toHaveTextContent('rate_limited');
  });

  it('shows nothing extra when nothing failed', () => {
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[{ ...failed, status: 'executed', failureReason: undefined }]} canApprove />);
    expect(screen.queryByTestId('automation-failure-a1')).toBeNull();
    expect(enMessages.Automation.failureNextStep).toBeTruthy();
  });

  it('hides execute, verify, and rollback controls when canExecute is false (KAN-151)', () => {
    const actions: AutomationActionView[] = [
      { ...failed, id: 'a-approved', status: 'approved', failureReason: undefined },
      { ...failed, id: 'a-executed', status: 'executed', failureReason: undefined },
      { ...failed, id: 'a-verified', status: 'verified', failureReason: undefined },
    ];
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={actions} canApprove={false} canExecute={false} />);
    expect(screen.queryByRole('button', { name: enMessages.Automation.executeButton })).toBeNull();
    expect(screen.queryByRole('button', { name: enMessages.Automation.verifyButton })).toBeNull();
    expect(screen.queryByRole('button', { name: enMessages.Automation.rollbackButton })).toBeNull();
  });
});

describe('AutomationActionList rollback reason', () => {
  const undone = (reason: string): AutomationActionView => ({ ...failed, status: 'rolled_back', failureReason: undefined, rollbackReason: reason });

  it('says in plain words who or what undid the change, never the raw code', () => {
    const { unmount } = renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[undone('manual')]} canApprove />);
    expect(screen.getByTestId('automation-rollback-a1')).toHaveTextContent(enMessages.Automation.rollbackManual);
    expect(screen.getByTestId('automation-rollback-a1')).not.toHaveTextContent('manual)');
    unmount();
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[undone('guardrail_regression')]} canApprove />);
    expect(screen.getByTestId('automation-rollback-a1')).toHaveTextContent('because your results got worse');
    expect(screen.getByTestId('automation-rollback-a1')).not.toHaveTextContent('guardrail_regression');
  });

  it('is translated in Hebrew and falls back to a plain line for unknown reasons', () => {
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[undone('something_new')]} canApprove />, { locale: 'he' });
    expect(screen.getByTestId('automation-rollback-a1')).toHaveTextContent(heMessages.Automation.rollbackOther);
  });
});

describe('AutomationActionList failed button press', () => {
  const awaiting: AutomationActionView = { ...failed, status: 'awaiting_approval', failureReason: undefined };

  afterEach(() => vi.unstubAllGlobals());

  it('says the change is still as it was when the request is refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[awaiting]} canApprove />);
    await userEvent.click(screen.getByRole('button', { name: enMessages.Automation.approveButton }));
    expect(await screen.findByRole('alert')).toHaveTextContent(enMessages.Automation.actionTransitionServerError);
    expect(screen.getByRole('alert')).not.toHaveTextContent(/internet/);
    expect(screen.getByRole('button', { name: enMessages.Automation.approveButton })).toBeEnabled();
  });

  it('says it too when the connection drops, in Hebrew', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[awaiting]} canApprove />, { locale: 'he' });
    await userEvent.click(screen.getByRole('button', { name: heMessages.Automation.approveButton }));
    expect(await screen.findByRole('alert')).toHaveTextContent(heMessages.Automation.actionTransitionError);
  });
});

describe('AutomationActionList refusal wording (he)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the try-again-in-a-minute line, not the internet line, for a refusal', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const awaiting: AutomationActionView = { ...failed, status: 'awaiting_approval', failureReason: undefined };
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[awaiting]} canApprove />, { locale: 'he' });
    await userEvent.click(screen.getByRole('button', { name: heMessages.Automation.approveButton }));
    expect(await screen.findByRole('alert')).toHaveTextContent(heMessages.Automation.actionTransitionServerError);
  });
});

describe('AutomationActionList check-the-result failure', () => {
  const executed: AutomationActionView = { ...failed, status: 'executed', failureReason: undefined };

  afterEach(() => vi.unstubAllGlobals());

  it('says nothing changed when the request is refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[executed]} canApprove />);
    await userEvent.click(screen.getByRole('button', { name: enMessages.Automation.verifyButton }));
    expect(await screen.findByRole('alert')).toHaveTextContent(enMessages.Automation.actionTransitionServerError);
    expect(screen.getByRole('alert')).not.toHaveTextContent(/internet/);
    expect(screen.getByRole('alert')).toHaveTextContent(/went wrong on our side/);
    expect(screen.getByRole('button', { name: enMessages.Automation.verifyButton })).toBeEnabled();
  });

  it('says it too when the connection drops, in Hebrew', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    renderWithIntl(<AutomationActionList orgId="o" projectId="p" actions={[executed]} canApprove />, { locale: 'he' });
    await userEvent.click(screen.getByRole('button', { name: heMessages.Automation.verifyButton }));
    expect(await screen.findByRole('alert')).toHaveTextContent(heMessages.Automation.actionTransitionError);
  });
});

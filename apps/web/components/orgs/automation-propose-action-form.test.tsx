import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { renderWithIntl } from '../../tests/e2e/helpers/test-harness';
import { AutomationProposeActionForm } from './automation-propose-action-form';

const refresh = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}));

const targets = [{ id: 't1', label: 'Spring ad', dailyBudgetUsd: 10 }] as never;

function submit(): void {
  renderWithIntl(<AutomationProposeActionForm orgId="o" projectId="p" targets={targets} />);
  fireEvent.change(screen.getByLabelText(/budget/i), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: 'Propose change' }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  refresh.mockReset();
});

describe('AutomationProposeActionForm failures', () => {
  it('says nothing was proposed when the connection drops', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    submit();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('was not proposed');
    expect(alert.textContent).toContain('internet connection');
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Propose change' })).not.toBeDisabled());
  });

  it('says nothing was changed when the server refuses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    submit();
    expect((await screen.findByRole('alert')).textContent).toContain('nothing was changed');
  });
});

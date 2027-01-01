import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { BoardGridEditor } from './board-grid-editor';
import type { BoardTileRow, MetricCatalogEntryRow } from './board-types';
import messages from '../../messages/en.json';
import type { TileRenderView } from '@/lib/orgs/board-view';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

const adSpendTile: BoardTileRow = {
  id: 'tile-1',
  type: 'big_number',
  title: 'Ad spend',
  layout: { x: 0, y: 0, w: 3, h: 2 },
  metricNames: ['ad_spend'],
  dimensions: [],
};

const signupsTile: BoardTileRow = {
  id: 'tile-2',
  type: 'big_number',
  title: 'Signups',
  // Deliberately a different size from `adSpendTile` — the drag-swap test
  // below asserts positions swap while each tile keeps its own size.
  layout: { x: 6, y: 0, w: 6, h: 4 },
  metricNames: ['signups'],
  dimensions: [],
};

const metricCatalog: MetricCatalogEntryRow[] = [
  { name: 'ad_spend', dimensions: ['channel'] },
  { name: 'signups', dimensions: [] },
];

const renderViews: Record<string, TileRenderView> = {
  'tile-1': { kind: 'big_number', value: 100, isEmpty: false, freshness: null },
  'tile-2': { kind: 'big_number', value: 40, isEmpty: false, freshness: null },
};

function renderEditor(
  tiles: BoardTileRow[] = [adSpendTile, signupsTile],
  catalog: MetricCatalogEntryRow[] = metricCatalog,
  readOnly = false,
): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <BoardGridEditor
        orgId="org-1"
        projectId="project-1"
        boardId="board-1"
        initialTiles={tiles}
        metricCatalog={catalog}
        renderViews={renderViews}
        readOnly={readOnly}
      />
    </NextIntlClientProvider>,
  );
}

describe('BoardGridEditor', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('renders every tile in view mode with its title and queried value', () => {
    renderEditor();
    expect(screen.getByText('Ad spend')).toBeInTheDocument();
    expect(screen.getByText('Signups')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
  });

  it('pins each tile to the grid rows its layout spans and clips its content there (KAN-217)', () => {
    renderEditor();
    const cells = screen.getAllByTestId('board-tile-cell');
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      // `min-h-0` lets the grid item shrink to its row span; `overflow-hidden` keeps anything taller from painting over the next tile.
      expect(cell).toHaveClass('min-h-0', 'overflow-hidden');
      expect(cell.style.gridRow).toMatch(/span \d+/);
      expect(within(cell).getByTestId('board-tile-body')).toHaveClass('overflow-y-auto');
    }
  });

  it('shows the empty state when there are no tiles', () => {
    renderEditor([]);
    expect(screen.getByText('This dashboard has no tiles yet. Click "Edit layout" to add one.')).toBeInTheDocument();
  });

  it('a dashboards.read-only viewer still sees every tile\'s data, but gets no "Edit layout" button (and so no way into edit mode at all)', () => {
    // Regression: a viewer previously couldn't reach this board at all (404 at the page level) —
    // now that the page lets them in, the component itself must not offer any write affordance
    // (found via session-B dogfooding QA, 2026-08-18).
    renderEditor([adSpendTile, signupsTile], metricCatalog, true);
    expect(screen.getByText('Ad spend')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit layout' })).not.toBeInTheDocument();
  });

  it('switches to edit mode, showing an editable title input per tile', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));

    const titleInputs = screen.getAllByLabelText('Tile title') as HTMLInputElement[];
    expect(titleInputs.map((input) => input.value).sort()).toEqual(['Ad spend', 'Signups']);
  });

  it('adds a new tile in edit mode, defaulting to the first catalog metric', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add tile' }));

    expect(screen.getAllByLabelText('Tile title')).toHaveLength(3);
  });

  it('removes a tile in edit mode', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    expect(screen.getAllByLabelText('Tile title')).toHaveLength(1);
  });

  it('cancel discards edits and returns to view mode', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByLabelText('Tile title')).not.toBeInTheDocument();
    expect(screen.getByText('Ad spend')).toBeInTheDocument();
    expect(screen.getByText('Signups')).toBeInTheDocument();
  });

  it('saves the edited layout (PUT the whole tiles array) and returns to view mode on success', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ board: {} }) } as Response);
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save layout' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith('/api/orgs/org-1/projects/project-1/boards/board-1/tiles', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tiles: [signupsTile] }),
    });
    expect(screen.queryByLabelText('Tile title')).not.toBeInTheDocument();
  });

  it('shows an inline error and stays in edit mode when saving fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({ error: 'invalid_board' }) } as Response);
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save layout' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That layout cannot be saved. Check that every tile has a title and a number to show, and that the tiles fit on the page. Your changes are still on screen.',
    );
    expect(screen.getAllByLabelText('Tile title')).toHaveLength(2);
  });

  it('says the layout was not saved and blames nothing else when the server refuses it', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({ error: 'server_error' }) } as Response);
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save layout' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The layout was not saved, and your changes are still on screen. Try again in a minute.');
    expect(alert).not.toHaveTextContent('internet');
    expect(screen.getAllByLabelText('Tile title')).toHaveLength(2);
  });

  it('says the layout was not saved, and stays in edit mode, when the connection is down', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save layout' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet connection');
    expect(screen.getAllByLabelText('Tile title')).toHaveLength(2);
  });

  it('swaps two tiles’ positions on drag-and-drop, without swapping their (different) sizes', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));

    const dragged = screen.getByTestId('tile-edit-card-tile-1');
    const target = screen.getByTestId('tile-edit-card-tile-2');
    const draggedParent = dragged.parentElement as HTMLElement;
    const targetParent = target.parentElement as HTMLElement;
    expect(draggedParent.style.gridColumn).toBe('1 / span 3');
    expect(draggedParent.style.gridRow).toBe('1 / span 2');
    expect(targetParent.style.gridColumn).toBe('7 / span 6');
    expect(targetParent.style.gridRow).toBe('1 / span 4');

    fireEvent.dragStart(dragged);
    fireEvent.drop(target);

    // Positions (the grid-line start) swapped...
    expect(draggedParent.style.gridColumn.split(' / ')[0]).toBe('7');
    expect(targetParent.style.gridColumn.split(' / ')[0]).toBe('1');
    // ...but each tile kept its own size (the `span` part) rather than
    // taking on the other tile's — dragging a small tile onto a large one
    // must not resize either.
    expect(draggedParent.style.gridColumn).toBe('7 / span 3');
    expect(draggedParent.style.gridRow).toBe('1 / span 2');
    expect(targetParent.style.gridColumn).toBe('1 / span 6');
    expect(targetParent.style.gridRow).toBe('1 / span 4');
  });

  describe('heatmap tile type', () => {
    const cohortCatalog: MetricCatalogEntryRow[] = [{ name: 'cohort_retention_rate', dimensions: ['period_number', 'cohort_size'] }];
    const cohortTile: BoardTileRow = {
      id: 'tile-1',
      type: 'big_number',
      title: 'Cohort retention',
      layout: { x: 0, y: 0, w: 3, h: 2 },
      metricNames: ['cohort_retention_rate'],
      dimensions: [],
    };

    it('switching a tile to heatmap auto-selects the metric’s first dimension as a single-select, not a checkbox list', () => {
      renderEditor([cohortTile], cohortCatalog);
      fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));

      fireEvent.change(screen.getByLabelText('Tile type'), { target: { value: 'heatmap' } });

      const dimensionSelect = screen.getByLabelText('Breakdown by') as HTMLSelectElement;
      expect(dimensionSelect.tagName).toBe('SELECT');
      expect(dimensionSelect.value).toBe('period_number');
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    });

    it('lets the user pick a different single dimension, replacing (not adding to) the current selection', () => {
      renderEditor([{ ...cohortTile, type: 'heatmap', dimensions: ['period_number'] }], cohortCatalog);
      fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));

      fireEvent.change(screen.getByLabelText('Breakdown by'), { target: { value: 'cohort_size' } });

      expect((screen.getByLabelText('Breakdown by') as HTMLSelectElement).value).toBe('cohort_size');
    });
  });

  describe('histogram tile type', () => {
    const engagementCatalog: MetricCatalogEntryRow[] = [{ name: 'engagement_depth_histogram', dimensions: ['days_active_bucket'] }];
    const engagementTile: BoardTileRow = {
      id: 'tile-1',
      type: 'big_number',
      title: 'Engagement depth',
      layout: { x: 0, y: 0, w: 3, h: 2 },
      metricNames: ['engagement_depth_histogram'],
      dimensions: [],
    };

    it('switching a tile to histogram auto-selects the metric’s first dimension as a single-select, not a checkbox list', () => {
      renderEditor([engagementTile], engagementCatalog);
      fireEvent.click(screen.getByRole('button', { name: 'Edit layout' }));

      fireEvent.change(screen.getByLabelText('Tile type'), { target: { value: 'histogram' } });

      const dimensionSelect = screen.getByLabelText('Breakdown by') as HTMLSelectElement;
      expect(dimensionSelect.tagName).toBe('SELECT');
      expect(dimensionSelect.value).toBe('days_active_bucket');
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    });
  });
});

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Button,
  CardDescription,
  CardTitle,
  Chip,
  Dialog,
  Icon,
  IconButton,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from '../index';

interface FakeElement {
  dataset: Record<string, string>;
  attributes: Record<string, string>;
  focus: ReturnType<typeof vi.fn>;
  getAttribute: (name: string) => string | null;
  contains: (target: unknown) => boolean;
}

function createFakeTab(value: string, selected: boolean): FakeElement {
  return {
    dataset: { tabValue: value },
    attributes: {
      role: 'tab',
      'aria-selected': String(selected),
    },
    focus: vi.fn(),
    getAttribute(name: string) {
      return this.attributes[name] ?? null;
    },
    contains(target: unknown) {
      return target === this;
    },
  };
}

function createFakeMenuItem(label: string): FakeElement {
  return {
    dataset: {},
    attributes: { role: 'menuitem', 'data-label': label },
    focus: vi.fn(),
    getAttribute(name: string) {
      return this.attributes[name] ?? null;
    },
    contains(target: unknown) {
      return target === this;
    },
  };
}

function findElement(
  node: React.ReactNode,
  predicate: (el: React.ReactElement) => boolean
): React.ReactElement | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (React.isValidElement(node)) {
    if (predicate(node)) return node;
    const props = node.props as { children?: React.ReactNode };
    return findElement(props.children, predicate);
  }
  return null;
}

function renderWithHooks<T>(renderFn: () => T): T {
  const reactAny = React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE?: {
      H: unknown;
    };
    __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?: {
      ReactCurrentDispatcher: { current: unknown };
    };
  };

  let idCounter = 0;
  const dispatcher = {
    useId: () => `:r${idCounter++}:`,
    useState: <S,>(init: S | (() => S)) => [
      typeof init === 'function' ? (init as () => S)() : init,
      vi.fn(),
    ],
    useRef: <R,>(init: R) => ({ current: init }),
    useCallback: <F,>(fn: F) => fn,
    useMemo: <M,>(factory: () => M) => factory(),
    useEffect: () => {},
    useContext: (ctx: React.Context<unknown>) =>
      (ctx as unknown as { _currentValue: unknown })._currentValue,
  };

  const clientInternals =
    reactAny.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (clientInternals) {
    const prev = clientInternals.H;
    clientInternals.H = dispatcher;
    try {
      return renderFn();
    } finally {
      clientInternals.H = prev;
    }
  }

  const secretInternals =
    reactAny.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED!;
  const prev = secretInternals.ReactCurrentDispatcher.current;
  secretInternals.ReactCurrentDispatcher.current = dispatcher;
  try {
    return renderFn();
  } finally {
    secretInternals.ReactCurrentDispatcher.current = prev;
  }
}

describe('Design-system ARIA primitives', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('Icon', () => {
    it('renders decorative Material Symbols ligature with aria-hidden="true" by default', () => {
      const html = renderToStaticMarkup(<Icon name="visibility_off" className="text-[17px]" />);
      expect(html).toContain('class="material-symbols-outlined text-[17px]"');
      expect(html).toContain('aria-hidden="true"');
      expect(html).not.toContain('role="img"');
      expect(html).not.toContain('aria-label=');
      expect(html).toContain('>visibility_off</span>');
    });

    it('exposes role="img" and aria-label without aria-hidden when label is provided', () => {
      const html = renderToStaticMarkup(<Icon name="warning" label="Warning status" />);
      expect(html).toContain('role="img"');
      expect(html).toContain('aria-label="Warning status"');
      expect(html).not.toContain('aria-hidden');
    });
  });

  describe('Button and IconButton', () => {
    it('hides startIcon and endIcon wrappers with aria-hidden="true"', () => {
      const html = renderToStaticMarkup(
        <Button startIcon={<span>star</span>} endIcon={<span>arrow_forward</span>}>
          Launch
        </Button>
      );
      const hiddenMatches = html.match(/aria-hidden="true"/g) ?? [];
      expect(hiddenMatches.length).toBe(2);
      expect(html).toContain('Launch');
    });

    it('requires aria-label on IconButton and hides its icon wrapper with aria-hidden="true"', () => {
      const html = renderToStaticMarkup(
        <IconButton aria-label="Sync live file tree from GitHub">
          <Icon name="sync" />
        </IconButton>
      );
      expect(html).toContain('aria-label="Sync live file tree from GitHub"');
      expect(html).toContain('<span aria-hidden="true"');
    });
  });

  describe('Tabs', () => {
    it('links tablist, tabs, and tabpanels via useId and applies roving tabIndex', () => {
      const html = renderToStaticMarkup(
        <Tabs value="split" onChange={() => {}}>
          <TabList aria-label="Workspace view mode">
            <Tab value="canvas">Canvas</Tab>
            <Tab value="split">Split View</Tab>
            <Tab value="preview">Full Preview</Tab>
          </TabList>
          <TabPanel value="split">Split content</TabPanel>
        </Tabs>
      );

      expect(html).toContain('role="tablist"');
      expect(html).toContain('aria-label="Workspace view mode"');

      // Active tab has aria-selected="true" and tabindex="0"
      const activeTabMatch = html.match(
        /<button[^>]*role="tab"[^>]*id="([^"]+)"[^>]*aria-selected="true"[^>]*aria-controls="([^"]+)"[^>]*tabindex="0"[^>]*>Split View<\/button>/
      );
      expect(activeTabMatch).not.toBeNull();
      const [, activeTabId, panelId] = activeTabMatch!;

      // Inactive tabs have aria-selected="false" and tabindex="-1"
      expect(html).toMatch(/aria-selected="false"[^>]*tabindex="-1"[^>]*>Canvas<\/button>/);
      expect(html).toMatch(/aria-selected="false"[^>]*tabindex="-1"[^>]*>Full Preview<\/button>/);

      // Panel matches tab's aria-controls and references tab via aria-labelledby
      expect(html).toContain(`role="tabpanel"`);
      expect(html).toContain(`id="${panelId}"`);
      expect(html).toContain(`aria-labelledby="${activeTabId}"`);
    });

    it('renders trailingAction outside role="tablist" to avoid aria-required-children violations', () => {
      const html = renderToStaticMarkup(
        <Tabs value="landing" onChange={() => {}}>
          <TabList
            aria-label="Product surface switcher"
            containerClassName="pill-wrapper"
            trailingAction={<button type="button">+ Screens / Brief</button>}
          >
            <Tab value="landing">Landing</Tab>
            <Tab value="dashboard">Dashboard</Tab>
          </TabList>
          <TabPanel value="landing">Landing surface</TabPanel>
        </Tabs>
      );

      // The trailing button must appear after the closing </div> of role="tablist"
      const tablistStart = html.indexOf('role="tablist"');
      const tablistEnd = html.indexOf('</div>', tablistStart);
      const trailingPos = html.indexOf('+ Screens / Brief');
      expect(tablistStart).toBeGreaterThan(-1);
      expect(trailingPos).toBeGreaterThan(tablistEnd);
    });

    it('handles ArrowRight, ArrowLeft, Home, and End with wrap-around and focus movement', () => {
      const onChange = vi.fn();
      const tabCanvas = createFakeTab('canvas', false);
      const tabSplit = createFakeTab('split', true);
      const tabPreview = createFakeTab('preview', false);
      const allTabs = [tabCanvas, tabSplit, tabPreview];

      const docMock = { activeElement: tabSplit as unknown };
      vi.stubGlobal('document', docMock);

      const listNode = {
        querySelectorAll: () => allTabs,
      };

      let renderedTree: React.ReactElement | null = null;
      renderWithHooks(() => {
        const tabsEl = Tabs({
          value: 'split',
          onChange,
          children: null,
        }) as React.ReactElement<{ value: unknown }>;
        const tabsType = tabsEl.type as unknown as { _context?: React.Context<unknown> };
        const ctx = tabsType._context ?? (tabsEl.type as unknown as React.Context<unknown>);
        const prevCtxVal = (ctx as unknown as { _currentValue: unknown })._currentValue;
        (ctx as unknown as { _currentValue: unknown })._currentValue = tabsEl.props.value;
        try {
          renderedTree = (TabList as unknown as { render: (p: unknown, r: unknown) => React.ReactElement }).render(
            {
              'aria-label': 'Workspace view mode',
              children: null,
            },
            null
          );
        } finally {
          (ctx as unknown as { _currentValue: unknown })._currentValue = prevCtxVal;
        }
      });

      const tabListDiv = findElement(
        renderedTree,
        (el) => (el.props as { role?: string })?.role === 'tablist'
      );
      expect(tabListDiv).not.toBeNull();

      // Attach fake DOM node via ref
      const refFn =
        (tabListDiv!.props as { ref?: (node: unknown) => void }).ref ??
        (tabListDiv as unknown as { ref?: (node: unknown) => void }).ref;
      refFn?.(listNode);

      const onKeyDown = (tabListDiv!.props as { onKeyDown: (e: unknown) => void }).onKeyDown;

      const dispatch = (key: string) => {
        const preventDefault = vi.fn();
        onKeyDown({ key, defaultPrevented: false, preventDefault });
        return preventDefault;
      };

      // ArrowRight from split -> preview
      expect(dispatch('ArrowRight')).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith('preview');
      expect(tabPreview.focus).toHaveBeenCalledTimes(1);

      // ArrowRight from preview -> wraps to canvas
      docMock.activeElement = tabPreview;
      dispatch('ArrowRight');
      expect(onChange).toHaveBeenLastCalledWith('canvas');
      expect(tabCanvas.focus).toHaveBeenCalledTimes(1);

      // ArrowLeft from canvas -> wraps to preview
      docMock.activeElement = tabCanvas;
      dispatch('ArrowLeft');
      expect(onChange).toHaveBeenLastCalledWith('preview');
      expect(tabPreview.focus).toHaveBeenCalledTimes(2);

      // Home -> canvas
      docMock.activeElement = tabSplit;
      dispatch('Home');
      expect(onChange).toHaveBeenLastCalledWith('canvas');
      expect(tabCanvas.focus).toHaveBeenCalledTimes(2);

      // End -> preview
      dispatch('End');
      expect(onChange).toHaveBeenLastCalledWith('preview');
      expect(tabPreview.focus).toHaveBeenCalledTimes(3);
    });
  });

  describe('Menu', () => {
    it('exposes aria-haspopup, aria-expanded, aria-controls, and keeps header outside role="menu"', () => {
      const closedHtml = renderToStaticMarkup(
        <Menu open={false} onOpenChange={() => {}}>
          <MenuTrigger>Account</MenuTrigger>
          <MenuContent header={<div>User Summary</div>}>
            <MenuItem>Dashboard</MenuItem>
            <MenuItem>Settings</MenuItem>
          </MenuContent>
        </Menu>
      );

      expect(closedHtml).toContain('aria-haspopup="menu"');
      expect(closedHtml).toContain('aria-expanded="false"');
      expect(closedHtml).not.toContain('role="menu"');

      const openHtml = renderToStaticMarkup(
        <Menu open={true} onOpenChange={() => {}}>
          <MenuTrigger>Account</MenuTrigger>
          <MenuContent header={<div>User Summary</div>}>
            <MenuItem>Dashboard</MenuItem>
            <MenuItem>Settings</MenuItem>
          </MenuContent>
        </Menu>
      );

      const triggerMatch = openHtml.match(
        /<button[^>]*id="([^"]+)"[^>]*aria-haspopup="menu"[^>]*aria-expanded="true"[^>]*aria-controls="([^"]+)"/
      );
      expect(triggerMatch).not.toBeNull();
      const [, triggerId, menuId] = triggerMatch!;

      expect(openHtml).toContain(`id="${menuId}"`);
      expect(openHtml).toContain(`role="menu"`);
      expect(openHtml).toContain(`aria-labelledby="${triggerId}"`);

      // Header must appear BEFORE role="menu" (outside role="menu")
      const headerPos = openHtml.indexOf('User Summary');
      const menuPos = openHtml.indexOf('role="menu"');
      expect(headerPos).toBeGreaterThan(-1);
      expect(headerPos).toBeLessThan(menuPos);

      // Items inside role="menu" have role="menuitem" and tabindex="-1"
      expect(openHtml).toContain('role="menuitem"');
      expect(openHtml).toContain('tabindex="-1"');
    });

    it('handles ArrowDown, ArrowUp, Home, End, and Escape with focus restoration to trigger', () => {
      const onOpenChange = vi.fn();
      const item1 = createFakeMenuItem('Dashboard');
      const item2 = createFakeMenuItem('Settings');
      const item3 = createFakeMenuItem('Sign out');
      const items = [item1, item2, item3];
      const triggerFocus = vi.fn();

      const docMock = { activeElement: item1 as unknown };
      vi.stubGlobal('document', docMock);

      let contentEl: React.ReactElement | null = null;
      let triggerEl: React.ReactElement | null = null;

      renderWithHooks(() => {
        const menuEl = Menu({
          open: true,
          onOpenChange,
          children: null,
        }) as React.ReactElement<{ value: unknown }>;
        const menuType = menuEl.type as unknown as { _context?: React.Context<unknown> };
        const ctx = menuType._context ?? (menuEl.type as unknown as React.Context<unknown>);
        const prevCtxVal = (ctx as unknown as { _currentValue: unknown })._currentValue;
        (ctx as unknown as { _currentValue: unknown })._currentValue = menuEl.props.value;
        try {
          triggerEl = (MenuTrigger as unknown as { render: (p: unknown, r: unknown) => React.ReactElement }).render(
            { children: 'Account' },
            null
          );
          contentEl = (MenuContent as unknown as { render: (p: unknown, r: unknown) => React.ReactElement }).render(
            { children: null },
            null
          );
        } finally {
          (ctx as unknown as { _currentValue: unknown })._currentValue = prevCtxVal;
        }
      });

      const triggerBtn = findElement(triggerEl, (el) => el.type === 'button');
      const menuDiv = findElement(
        contentEl,
        (el) => (el.props as { role?: string })?.role === 'menu'
      );
      expect(triggerBtn).not.toBeNull();
      expect(menuDiv).not.toBeNull();

      // Attach fake trigger & menu DOM refs
      const triggerRefFn =
        (triggerBtn!.props as { ref?: (node: unknown) => void }).ref ??
        (triggerBtn as unknown as { ref?: (node: unknown) => void }).ref;
      triggerRefFn?.({ focus: triggerFocus });

      const menuRefFn =
        (menuDiv!.props as { ref?: (node: unknown) => void }).ref ??
        (menuDiv as unknown as { ref?: (node: unknown) => void }).ref;
      menuRefFn?.({ querySelectorAll: () => items });

      const onKeyDown = (menuDiv!.props as { onKeyDown: (e: unknown) => void }).onKeyDown;
      const dispatch = (key: string) => {
        const preventDefault = vi.fn();
        onKeyDown({ key, defaultPrevented: false, preventDefault });
        return preventDefault;
      };

      // ArrowDown: item1 -> item2
      expect(dispatch('ArrowDown')).toHaveBeenCalledTimes(1);
      expect(item2.focus).toHaveBeenCalledTimes(1);

      // End: -> item3
      docMock.activeElement = item2;
      dispatch('End');
      expect(item3.focus).toHaveBeenCalledTimes(1);

      // ArrowDown from last -> wraps to item1
      docMock.activeElement = item3;
      dispatch('ArrowDown');
      expect(item1.focus).toHaveBeenCalledTimes(1);

      // ArrowUp from first -> wraps to item3
      docMock.activeElement = item1;
      dispatch('ArrowUp');
      expect(item3.focus).toHaveBeenCalledTimes(2);

      // Home -> item1
      docMock.activeElement = item3;
      dispatch('Home');
      expect(item1.focus).toHaveBeenCalledTimes(2);

      // Escape -> closes menu and restores focus to trigger
      expect(dispatch('Escape')).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(triggerFocus).toHaveBeenCalledTimes(1);
    });
  });
});

describe('Design system primitives', () => {
  describe('Button', () => {
    it('applies Tailwind icon size classes on spinner SVG without inline style dimensions', () => {
      const smHtml = renderToStaticMarkup(<Button size="sm" loading>Save</Button>);
      const mdHtml = renderToStaticMarkup(<Button size="md" loading>Save</Button>);
      const lgHtml = renderToStaticMarkup(<Button size="lg" loading>Save</Button>);

      expect(smHtml).toContain('animate-spin w-3.5 h-3.5');
      expect(mdHtml).toContain('animate-spin w-4 h-4');
      expect(lgHtml).toContain('animate-spin w-5 h-5');
      expect(smHtml).not.toContain('style=');
      expect(mdHtml).not.toContain('style=');
      expect(lgHtml).not.toContain('style=');
    });

    it('applies centered flex and Tailwind icon size classes on startIcon and endIcon wrappers', () => {
      const html = renderToStaticMarkup(
        <Button
          size="lg"
          startIcon={<svg data-testid="start" />}
          endIcon={<svg data-testid="end" />}
        >
          Launch
        </Button>
      );

      expect(html).toContain('inline-flex items-center justify-center shrink-0 w-5 h-5');
      expect(html).not.toContain('style=');
    });
  });

  describe('CardTitle & CardDescription', () => {
    it('renders distinct typography classes for sm, md, and lg CardTitle sizes', () => {
      const smHtml = renderToStaticMarkup(<CardTitle size="sm">Small</CardTitle>);
      const mdHtml = renderToStaticMarkup(<CardTitle size="md">Medium</CardTitle>);
      const lgHtml = renderToStaticMarkup(<CardTitle size="lg">Large</CardTitle>);

      expect(smHtml).toContain('text-label-lg');
      expect(mdHtml).toContain('text-title-md');
      expect(lgHtml).toContain('text-headline-md');
      expect(smHtml).not.toContain('text-title-md');
    });

    it('renders static line-clamp classes for lines 1 through 6 and handles fallbacks', () => {
      for (let lines = 1; lines <= 6; lines += 1) {
        const html = renderToStaticMarkup(
          <CardDescription lines={lines}>Clamped text</CardDescription>
        );
        expect(html).toContain(`line-clamp-${lines}`);
      }

      const overflowHtml = renderToStaticMarkup(
        <CardDescription lines={10}>Overflow clamped text</CardDescription>
      );
      expect(overflowHtml).toContain('line-clamp-6');

      const unclampedHtml = renderToStaticMarkup(
        <CardDescription>Unclamped text</CardDescription>
      );
      expect(unclampedHtml).not.toContain('line-clamp-');
    });
  });

  describe('Dialog', () => {
    it('generates unique ARIA title and description IDs across mounted instances', () => {
      const html = renderToStaticMarkup(
        <>
          <Dialog open onClose={() => {}} title="First" description="First description">
            Body 1
          </Dialog>
          <Dialog open onClose={() => {}} title="Second" description="Second description">
            Body 2
          </Dialog>
        </>
      );

      expect(html).not.toContain('id="dialog-title"');
      expect(html).not.toContain('id="dialog-description"');

      const labelledByMatches = Array.from(html.matchAll(/aria-labelledby="([^"]+)"/g), (m) => m[1]);
      const describedByMatches = Array.from(html.matchAll(/aria-describedby="([^"]+)"/g), (m) => m[1]);
      const headingIdMatches = Array.from(html.matchAll(/<h2 id="([^"]+)"/g), (m) => m[1]);
      const descIdMatches = Array.from(html.matchAll(/<p id="([^"]+)"/g), (m) => m[1]);

      expect(labelledByMatches).toHaveLength(2);
      expect(describedByMatches).toHaveLength(2);
      expect(labelledByMatches[0]).not.toBe(labelledByMatches[1]);
      expect(describedByMatches[0]).not.toBe(describedByMatches[1]);
      expect(headingIdMatches).toEqual(labelledByMatches);
      expect(descIdMatches).toEqual(describedByMatches);
    });

    it('omits aria-labelledby and aria-describedby when title and description are omitted', () => {
      const html = renderToStaticMarkup(
        <Dialog open onClose={() => {}}>
          Body only
        </Dialog>
      );

      expect(html).not.toContain('aria-labelledby');
      expect(html).not.toContain('aria-describedby');
    });
  });

  describe('Chip', () => {
    it('emits aria-pressed on filter chips reflecting active state', () => {
      const activeHtml = renderToStaticMarkup(
        <Chip variant="filter" active onClick={() => {}}>
          Framer Kinetic
        </Chip>
      );
      const inactiveHtml = renderToStaticMarkup(
        <Chip variant="filter" active={false} onClick={() => {}}>
          Webflow Editorial
        </Chip>
      );

      expect(activeHtml).toContain('aria-pressed="true"');
      expect(activeHtml).toContain('role="button"');
      expect(inactiveHtml).toContain('aria-pressed="false"');
      expect(inactiveHtml).toContain('role="button"');
    });

    it('omits aria-pressed on repo and action chips', () => {
      const repoHtml = renderToStaticMarkup(<Chip variant="repo">shadcn/ui</Chip>);
      const actionHtml = renderToStaticMarkup(<Chip variant="action">AI Agent Studio</Chip>);

      expect(repoHtml).not.toContain('aria-pressed');
      expect(actionHtml).not.toContain('aria-pressed');
    });
  });
});

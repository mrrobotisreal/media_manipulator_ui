/**
 * MM196 decision 3: `/motion/new?template=<kind>` (the live examples on /tools/motion) opens a
 * NEW project on that template, once; an unknown value is ignored (an empty document); an
 * existing project is never changed by a link. Through the route page, so the query parsing is
 * covered too.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';

import enPanels from '@/i18n/locales/en-us/interface/panels.json';
import { createI18nInstance } from '@/i18n';
import { getVectorDraft, putVectorDraft } from '@/lib/vector/draftStore';
import { blankDoc } from '@/lib/vector/projects';
import { FakeIDBFactory } from '@/lib/vector/testing/fakeIndexedDb';
import { useVectorStore } from '@/lib/vector/vectorStore';
import { parseVectorDoc } from '@/lib/vector/vectorTypes';

vi.mock('next/navigation', () => ({ usePathname: () => '/motion/new', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => p }));
vi.mock('@/lib/firebase', () => ({
  getCurrentIdToken: async () => null,
  onAuthStateChange: (cb: (u: unknown) => void) => {
    queueMicrotask(() => cb(null));
    return () => {};
  },
}));
// next/dynamic(ssr:false) never resolves in jsdom: render the editor directly.
vi.mock('@/components/vector/editor-client', async () => {
  const Editor = (await import('@/components/vector/editor')).default;
  return { default: (props: { projectId: string; template?: never }) => <Editor {...props} /> };
});

import MotionEditorPage from '@/app/(system)/motion/[projectId]/page';

const i18n = createI18nInstance('en-US');
i18n.addResourceBundle('en-US', 'interface', enPanels, true, true);

beforeEach(() => {
  Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true, writable: true });
  Object.assign(Element.prototype, { setPointerCapture: () => {}, releasePointerCapture: () => {} });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  useVectorStore.getState().close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open(projectId: string, query: Record<string, string | string[]>) {
  const page = await MotionEditorPage({ params: Promise.resolve({ projectId }), searchParams: Promise.resolve(query) });
  await act(async () => {
    render(<I18nextProvider i18n={i18n}>{page}</I18nextProvider>);
  });
  await waitFor(() => expect(useVectorStore.getState().doc).not.toBeNull());
  return useVectorStore.getState();
}

describe('/motion/new?template=<kind> (MM196)', () => {
  it('titlePop yields a document with the template\'s layers, named after it, with no undo step', async () => {
    const s = await open('new', { template: 'titlePop' });
    expect(s.projectId).toMatch(/^local-/);
    expect(s.doc!.layers.map((l) => [l.type, l.id])).toEqual([['text', 'title-1']]);
    const title = s.doc!.layers[0];
    expect(title.type === 'text' && title.text).toBe('Your headline');
    expect(s.doc!.animations.map((tr) => tr.property).sort()).toEqual(['opacity', 'transform.scaleX', 'transform.scaleY']);
    expect(s.name).toBe('Title pop');
    expect(s.past).toHaveLength(0);
    // Written as the draft at once, so a reload of the replaced URL reopens it.
    await waitFor(async () => expect((await getVectorDraft(s.projectId!))?.document).toEqual(s.doc));
    expect(window.location.search).toBe('');
  });

  it('logoReveal starts with the sample mark drawing on', async () => {
    const s = await open('new', { template: 'logoReveal' });
    expect(s.doc!.layers.map((l) => l.id)).toEqual(['mark-ring', 'mark-play']);
    expect(s.doc!.animations.every((tr) => tr.property === 'strokeDashoffset')).toBe(true);
  });

  it.each([['nope'], ['TITLEPOP'], ['title-pop'], ['__proto__']])('an unknown value (%s) yields an empty document', async (value) => {
    const s = await open('new', { template: value });
    expect(s.doc).toEqual(blankDoc());
    expect(s.name).toBe('Untitled drawing');
  });

  it('a repeated parameter is ignored', async () => {
    const s = await open('new', { template: ['titlePop', 'counter'] });
    expect(s.doc).toEqual(blankDoc());
  });

  it('an existing project is never changed by a link', async () => {
    const mine = parseVectorDoc({ version: 1, layers: [{ type: 'rect', id: 'a', x: 1, y: 2, width: 3, height: 4 }] });
    if (!mine.ok) throw new Error(mine.error);
    await putVectorDraft({ projectId: 'local-abcdef123456', name: 'Mine', savedAt: Date.now(), baseRevision: null, document: mine.doc });
    const page = await MotionEditorPage({ params: Promise.resolve({ projectId: 'local-abcdef123456' }), searchParams: Promise.resolve({ template: 'titlePop' }) });
    await act(async () => {
      render(<I18nextProvider i18n={i18n}>{page}</I18nextProvider>);
    });
    // The draft is offered for recovery exactly as without the parameter; nothing was applied.
    await waitFor(() => expect(document.querySelector('[data-testid="vector-recover-dialog"], [role="dialog"]')).not.toBeNull());
    const doc = useVectorStore.getState().doc;
    expect(doc?.layers.some((l) => l.id === 'title-1') ?? false).toBe(false);
    expect((await getVectorDraft('local-abcdef123456'))?.document).toEqual(mine.doc);
  });
});

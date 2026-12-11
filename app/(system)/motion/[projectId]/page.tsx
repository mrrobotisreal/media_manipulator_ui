import MotionEditorClient from '@/components/vector/editor-client';
import { parseTemplateParam, TEMPLATE_PARAM } from '@/lib/vector/templateExamples';

type Props = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * /motion/[projectId] — the Motion editor. `projectId` is `new` (blank or an
 * SVG import) or a local id (an IndexedDB draft) in MM42; server ids arrive
 * with MM44. Next 16: `params` is a Promise and is awaited here, then handed
 * to the browser-only editor.
 *
 * MM196: `/motion/new?template=<kind>` (the examples on /tools/motion) opens the
 * new project on that template. Only a known kind passes; anything else is
 * ignored, and the editor applies it to a NEW project only, never to an existing one.
 */
export default async function MotionEditorPage({ params, searchParams }: Props) {
  const { projectId } = await params;
  const template = parseTemplateParam((await searchParams)?.[TEMPLATE_PARAM]);
  return <MotionEditorClient projectId={projectId} template={template} />;
}

/**
 * A recording handed to Darkroom (MM203) waits here until the visitor opens a project; the
 * media bin of that project then uploads it through the normal asset upload, once.
 * Editor state, so Zustand (the web editors' store), not React context.
 */
import { create } from 'zustand';

interface PendingStudioRecordingState {
  file: File | null;
  set: (file: File | null) => void;
  /** Read and clear, once. */
  take: () => File | null;
}

export const usePendingStudioRecording = create<PendingStudioRecordingState>((set, get) => ({
  file: null,
  set: (file) => set({ file }),
  take: () => {
    const file = get().file;
    if (file) set({ file: null });
    return file;
  },
}));

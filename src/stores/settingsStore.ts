import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { legacyBackedStorage } from '@/stores/legacyStorage';
import type { GanttScale } from '@/features/board/gantt/timeline';
import { getInitialLanguage, type AppLanguage } from '@/utils/i18n';

export type ThemePreference = 'system' | 'light' | 'dark';
export type BoardLayout = 'list' | 'board' | 'gantt';

interface SettingsState {
  themePreference: ThemePreference;
  language: AppLanguage;
  hapticsEnabled: boolean;
  reduceMotion: boolean;
  boardLayout: BoardLayout;
  ganttScale: GanttScale;
  setThemePreference: (pref: ThemePreference) => void;
  setLanguage: (lang: AppLanguage) => void;
  setHapticsEnabled: (v: boolean) => void;
  setReduceMotion: (v: boolean) => void;
  setBoardLayout: (layout: BoardLayout) => void;
  setGanttScale: (scale: GanttScale) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      themePreference: 'system',
      language: getInitialLanguage(),
      hapticsEnabled: true,
      reduceMotion: false,
      boardLayout: 'board',
      ganttScale: 'week',
      setThemePreference: (pref) => set({ themePreference: pref }),
      setLanguage: (lang) => set({ language: lang }),
      setHapticsEnabled: (v) => set({ hapticsEnabled: v }),
      setReduceMotion: (v) => set({ reduceMotion: v }),
      setBoardLayout: (layout) => set({ boardLayout: layout }),
      setGanttScale: (scale) => set({ ganttScale: scale }),
    }),
    {
      name: 'settings-store',
      version: 1,
      migrate: (persisted) => {
        return persisted as Partial<SettingsState> | undefined;
      },
      storage: createJSONStorage(() =>
        legacyBackedStorage(['themePreference', 'language'])
      ),
      partialize: (state) => ({
        themePreference: state.themePreference,
        language: state.language,
        hapticsEnabled: state.hapticsEnabled,
        reduceMotion: state.reduceMotion,
        boardLayout: state.boardLayout,
        ganttScale: state.ganttScale,
      }),
    }
  )
);

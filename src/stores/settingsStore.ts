import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { legacyBackedStorage } from '@/stores/legacyStorage';
import type { GanttScale } from '@/features/board/gantt/timeline';
import type { StartScreen } from '@/features/start/startScreen';
import { getInitialLanguage, type AppLanguage } from '@/utils/i18n';

export type ThemePreference = 'system' | 'light' | 'dark';
export type BoardLayout = 'list' | 'board' | 'gantt';

interface SettingsState {
  themePreference: ThemePreference;
  language: AppLanguage;
  hapticsEnabled: boolean;
  reduceMotion: boolean;
  cardTrash: boolean;
  boardLayout: BoardLayout;
  ganttScale: GanttScale;
  startScreen: Record<string, StartScreen>;
  lastBoard: Record<string, string>;
  setThemePreference: (pref: ThemePreference) => void;
  setLanguage: (lang: AppLanguage) => void;
  setHapticsEnabled: (v: boolean) => void;
  setReduceMotion: (v: boolean) => void;
  setCardTrash: (v: boolean) => void;
  setBoardLayout: (layout: BoardLayout) => void;
  setGanttScale: (scale: GanttScale) => void;
  setStartScreen: (accountId: string, screen: StartScreen) => void;
  setLastBoard: (accountId: string, boardId: string) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      themePreference: 'system',
      language: getInitialLanguage(),
      hapticsEnabled: true,
      reduceMotion: false,
      cardTrash: false,
      boardLayout: 'board',
      ganttScale: 'week',
      startScreen: {},
      lastBoard: {},
      setThemePreference: (pref) => set({ themePreference: pref }),
      setLanguage: (lang) => set({ language: lang }),
      setHapticsEnabled: (v) => set({ hapticsEnabled: v }),
      setReduceMotion: (v) => set({ reduceMotion: v }),
      setCardTrash: (v) => set({ cardTrash: v }),
      setBoardLayout: (layout) => set({ boardLayout: layout }),
      setGanttScale: (scale) => set({ ganttScale: scale }),
      setStartScreen: (accountId, screen) =>
        set((state) => ({ startScreen: { ...state.startScreen, [accountId]: screen } })),
      setLastBoard: (accountId, boardId) =>
        set((state) => ({ lastBoard: { ...state.lastBoard, [accountId]: boardId } })),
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
        cardTrash: state.cardTrash,
        boardLayout: state.boardLayout,
        ganttScale: state.ganttScale,
        startScreen: state.startScreen,
        lastBoard: state.lastBoard,
      }),
    }
  )
);

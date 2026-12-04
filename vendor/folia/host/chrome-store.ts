import { create } from 'zustand';
import { PLAYER_BOTTOM_BAR_BASE_OFFSET_PX } from '../upstream-src/utils/playerBottomBarLayout';

export const usePlayerChromeSettingsStore = create(() => ({
 playerBottomBarOffset: PLAYER_BOTTOM_BAR_BASE_OFFSET_PX,
 alwaysShowTrackSwitchButtons: true,
 hidePlayerProgressBar: false,
}));

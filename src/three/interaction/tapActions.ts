export interface TapActionOption {
  id: string;
  label: string;
  isCustom: boolean;
}

export const DEFAULT_TAP_ACTION_ID = 'preset_pet';

export const PRESET_TAP_ACTIONS: readonly TapActionOption[] = [
  { id: 'preset_pet', label: '抚摸', isCustom: false },
  { id: 'preset_kiss', label: '亲', isCustom: false },
  { id: 'preset_pat', label: '轻拍', isCustom: false },
];

const CUSTOM_ACTIONS_STORAGE_KEY = 'stardust_tap_custom_actions_v1';
const SELECTED_ACTION_STORAGE_KEY = 'stardust_tap_selected_action_v1';

export function readStoredCustomTapActions(): TapActionOption[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_ACTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: TapActionOption[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const label = typeof item.label === 'string' ? item.label.trim() : '';
      if (!id || !label || seen.has(id)) continue;
      if (PRESET_TAP_ACTIONS.some((p) => p.id === id)) continue;
      seen.add(id);
      out.push({ id, label: label.slice(0, 16), isCustom: true });
    }
    return out;
  } catch {
    return [];
  }
}

export function writeStoredCustomTapActions(actions: readonly TapActionOption[]): void {
  try {
    const payload = actions
      .filter((a) => a.isCustom)
      .map((a) => ({ id: a.id, label: a.label }));
    window.localStorage.setItem(CUSTOM_ACTIONS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage write errors
  }
}

export function readStoredSelectedTapActionId(
  customActions: readonly TapActionOption[]
): string {
  try {
    const saved = window.localStorage.getItem(SELECTED_ACTION_STORAGE_KEY);
    if (!saved) return DEFAULT_TAP_ACTION_ID;
    if (PRESET_TAP_ACTIONS.some((a) => a.id === saved)) return saved;
    if (customActions.some((a) => a.id === saved)) return saved;
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_TAP_ACTION_ID;
}

export function writeStoredSelectedTapActionId(id: string): void {
  try {
    window.localStorage.setItem(SELECTED_ACTION_STORAGE_KEY, id);
  } catch {
    // Ignore storage write errors
  }
}

export function createCustomTapAction(label: string): TapActionOption {
  const clean = label.trim().slice(0, 16);
  return {
    id: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label: clean,
    isCustom: true,
  };
}

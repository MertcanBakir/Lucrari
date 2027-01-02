import { Platform } from 'react-native';
import * as NativeHaptics from 'expo-haptics';

async function safely(action: () => Promise<void>): Promise<void> {
  if (Platform.OS === 'web') return;
  try { await action(); } catch {
    // Haptics are optional; hardware/settings failures must never block an action.
  }
}

const { Light, Medium, Rigid, Heavy } = NativeHaptics.ImpactFeedbackStyle;
const impacts = {
  selection: Light, close: Light, navigation: Medium, open: Medium, action: Medium,
  toggle: Rigid, snap: Rigid, confirm: Rigid, critical: Heavy,
};

function play(event: keyof typeof impacts) {
  return safely(() => NativeHaptics.impactAsync(impacts[event]));
}

function outcome(success: boolean) {
  const { Success, Error } = NativeHaptics.NotificationFeedbackType;
  return safely(() => NativeHaptics.notificationAsync(success ? Success : Error));
}

export const haptics = {
  play, outcome,
  ImpactFeedbackStyle: NativeHaptics.ImpactFeedbackStyle,
  NotificationFeedbackType: NativeHaptics.NotificationFeedbackType,
  selectionAsync: () => safely(() => NativeHaptics.selectionAsync()),
  impactAsync: (style = NativeHaptics.ImpactFeedbackStyle.Light) => safely(() => NativeHaptics.impactAsync(style)),
  notificationAsync: (type = NativeHaptics.NotificationFeedbackType.Success) => safely(() => NativeHaptics.notificationAsync(type)),
};

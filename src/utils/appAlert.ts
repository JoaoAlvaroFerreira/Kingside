/** `Alert.alert` as the app's own dialog, drawn by `AppAlerts`, instead of Android's white one. */

import { Alert, AlertButton } from 'react-native';
import { create } from 'zustand';

export interface AppAlert {
  title: string;
  message?: string;
  buttons: AlertButton[];
}

/** Shown one at a time, oldest first. */
export const useAlerts = create<{ alerts: AppAlert[] }>(() => ({ alerts: [] }));

Alert.alert = (title, message, buttons) => {
  const alert = { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] };
  useAlerts.setState(s => ({ alerts: [...s.alerts, alert] }));
};

/** Closes the dialog before the action runs, which may well raise the next one. */
export function answerAlert(button: AlertButton): void {
  useAlerts.setState(s => ({ alerts: s.alerts.slice(1) }));
  button.onPress?.();
}

/** What the Back button answers: nothing, when each answer does something. */
export function dismissingButton({ buttons }: AppAlert): AlertButton | undefined {
  return buttons.find(b => b.style === 'cancel') ?? (buttons.length === 1 ? buttons[0] : undefined);
}

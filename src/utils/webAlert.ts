/** React Native's Alert does nothing in a browser, so there it is shown with the browser's own. */

import { Alert, AlertButton, Platform } from 'react-native';

if (Platform.OS === 'web') {
  Alert.alert = (title, message, buttons: AlertButton[] = []) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const cancel = buttons.find(button => button.style === 'cancel');
    const actions = buttons.filter(button => button !== cancel);
    if (!cancel && actions.length < 2) {
      window.alert(text);
      actions[0]?.onPress?.();
      return;
    }
    // A browser dialog has two answers, so each action is offered in turn
    for (const action of actions) {
      if (window.confirm(actions.length > 1 ? `${text}\n\n${action.text}?` : text)) {
        action.onPress?.();
        return;
      }
    }
    cancel?.onPress?.();
  };
}

jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));

import { Alert } from 'react-native';
import { answerAlert, dismissingButton, useAlerts } from '../appAlert';

const shown = () => useAlerts.getState().alerts[0];

describe('appAlert', () => {
  beforeEach(() => useAlerts.setState({ alerts: [] }));

  it('gives an alert without buttons an OK that Back also answers', () => {
    Alert.alert('Saved');
    expect(shown().buttons).toEqual([{ text: 'OK' }]);
    expect(dismissingButton(shown())).toBe(shown().buttons[0]);
  });

  it('shows alerts one after the other', () => {
    Alert.alert('First');
    Alert.alert('Second');
    expect(shown().title).toBe('First');
    answerAlert(shown().buttons[0]);
    expect(shown().title).toBe('Second');
    answerAlert(shown().buttons[0]);
    expect(shown()).toBeUndefined();
  });

  it('keeps an alert raised by the answer to another', () => {
    Alert.alert('Delete?', undefined, [{ text: 'Delete', onPress: () => Alert.alert('Deleted') }]);
    answerAlert(shown().buttons[0]);
    expect(shown().title).toBe('Deleted');
  });

  it('lets Back cancel, but never choose between actions', () => {
    const cancel = { text: 'Cancel', style: 'cancel' as const };
    Alert.alert('Delete?', undefined, [{ text: 'Delete' }, cancel]);
    expect(dismissingButton(shown())).toBe(cancel);
    answerAlert(cancel);
    Alert.alert('Session', undefined, [{ text: 'Resume' }, { text: 'Discard' }]);
    expect(dismissingButton(shown())).toBeUndefined();
  });
});

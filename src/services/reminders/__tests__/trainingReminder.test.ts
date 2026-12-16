jest.mock('react-native', () => ({ NativeModules: {} }));
jest.mock('@store', () => ({ useStore: {} }));

import { firstReminderAt } from '../trainingReminder';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 5, day, hour, minute);
const repertoires: any[] = [{ chapters: [{ id: 'ch1' }] }];
const due = (date: Date, chapterId = 'ch1'): any => ({ chapterId, nextReviewDate: date });
const settings = { enabled: true, hour: 19, minute: 0 };

describe('firstReminderAt', () => {
  it.each([
    ['due already, before the reminder time', [due(at(9, 4))], at(10, 12), at(10, 19)],
    ['due already, after the reminder time', [due(at(9, 4))], at(10, 20), at(11, 19)],
    ['due tomorrow morning', [due(at(11, 4))], at(10, 12), at(11, 19)],
    ['due in a week', [due(at(17, 4))], at(10, 12), at(17, 19)],
    ['the earliest line decides', [due(at(17, 4)), due(at(12, 4))], at(10, 12), at(12, 19)],
    ['due after that day\'s reminder time', [due(at(12, 22))], at(10, 12), at(13, 19)],
  ])('%s', (_name, stats, now, expected) => {
    expect(firstReminderAt(stats, repertoires, settings, now)).toBe(expected.getTime());
  });

  it('is off with no history', () => {
    expect(firstReminderAt([], repertoires, settings, at(10, 12))).toBeNull();
  });

  it('ignores history for chapters that no longer exist', () => {
    expect(firstReminderAt([due(at(9, 4), 'gone')], repertoires, settings, at(10, 12))).toBeNull();
  });
});

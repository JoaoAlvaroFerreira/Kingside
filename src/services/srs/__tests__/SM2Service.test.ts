import { SM2Service, SM2Progress } from '../SM2Service';

function makeCard(overrides: Partial<SM2Progress> = {}): SM2Progress {
  return {
    easeFactor: 2.5,
    interval: 0,
    repetitions: 0,
    ...overrides,
  };
}

describe('SM2Service', () => {
  describe('calculateNext', () => {
    it('quality 5 (perfect): increases interval and ease factor', () => {
      const card = makeCard({ repetitions: 2, interval: 6, easeFactor: 2.5 });
      const result = SM2Service.calculateNext(card, 5);
      expect(result.interval).toBe(Math.round(6 * 2.5));
      expect(result.easeFactor).toBeGreaterThan(2.5);
      expect(result.repetitions).toBe(3);
    });

    it('quality 4 (good): increases interval', () => {
      const card = makeCard({ repetitions: 2, interval: 6, easeFactor: 2.5 });
      const result = SM2Service.calculateNext(card, 4);
      expect(result.interval).toBe(Math.round(6 * 2.5));
      expect(result.repetitions).toBe(3);
    });

    it('quality 3 (hard): smallest passing interval', () => {
      const card = makeCard({ repetitions: 2, interval: 10, easeFactor: 2.5 });
      const result = SM2Service.calculateNext(card, 3);
      expect(result.interval).toBe(Math.round(10 * 2.5));
      expect(result.repetitions).toBe(3);
    });

    it('quality 2 (incorrect): resets repetitions and interval', () => {
      const card = makeCard({ repetitions: 5, interval: 30, easeFactor: 2.5 });
      const result = SM2Service.calculateNext(card, 2);
      expect(result.repetitions).toBe(0);
      expect(result.interval).toBe(1);
    });

    it('quality 1 (incorrect): resets and decreases ease factor', () => {
      const card = makeCard({ repetitions: 3, interval: 15, easeFactor: 2.5 });
      const result = SM2Service.calculateNext(card, 1);
      expect(result.repetitions).toBe(0);
      expect(result.interval).toBe(1);
      expect(result.easeFactor).toBeLessThan(2.5);
    });

    it('quality 0 (blackout): resets to minimum', () => {
      const card = makeCard({ repetitions: 5, interval: 30, easeFactor: 2.5 });
      const result = SM2Service.calculateNext(card, 0);
      expect(result.repetitions).toBe(0);
      expect(result.interval).toBe(1);
      expect(result.easeFactor).toBeLessThan(2.5);
    });

    it('ease factor never drops below 1.3', () => {
      // Apply worst quality repeatedly
      let card = makeCard();
      for (let i = 0; i < 10; i++) {
        const result = SM2Service.calculateNext(card, 0);
        card = { ...card, ...result };
      }
      expect(card.easeFactor).toBeGreaterThanOrEqual(1.3);
    });

    it('ease factor can increase above 2.5 with perfect ratings', () => {
      let card = makeCard({ repetitions: 2, interval: 6, easeFactor: 2.5 });
      for (let i = 0; i < 5; i++) {
        const result = SM2Service.calculateNext(card, 5);
        card = { ...card, ...result };
      }
      expect(card.easeFactor).toBeGreaterThan(2.5);
    });

    describe('interval progression', () => {
      it('first successful review: interval = 1', () => {
        const card = makeCard({ repetitions: 0, interval: 0, easeFactor: 2.5 });
        const result = SM2Service.calculateNext(card, 4);
        expect(result.interval).toBe(1);
        expect(result.repetitions).toBe(1);
      });

      it('second successful review: interval = 6', () => {
        const card = makeCard({ repetitions: 1, interval: 1, easeFactor: 2.5 });
        const result = SM2Service.calculateNext(card, 4);
        expect(result.interval).toBe(6);
        expect(result.repetitions).toBe(2);
      });

      it('third review: interval = previous * easeFactor', () => {
        const card = makeCard({ repetitions: 2, interval: 6, easeFactor: 2.5 });
        const result = SM2Service.calculateNext(card, 4);
        expect(result.interval).toBe(Math.round(6 * 2.5));
      });
    });

    it('nextReviewDate is in the future', () => {
      const before = new Date();
      const card = makeCard({ repetitions: 0 });
      const result = SM2Service.calculateNext(card, 4);
      expect(result.nextReviewDate.getTime()).toBeGreaterThanOrEqual(before.getTime());
    });
  });

  describe('due time', () => {
    afterEach(() => jest.useRealTimers());

    const dueAfterDrillAt = (now: Date) => {
      jest.useFakeTimers().setSystemTime(now);
      return SM2Service.calculateNext(makeCard({ repetitions: 0 }), 4).nextReviewDate;
    };

    it('an evening drill is due the next morning', () => {
      expect(dueAfterDrillAt(new Date(2026, 5, 10, 22, 30))).toEqual(new Date(2026, 5, 11, 4));
    });

    it('a drill after midnight belongs to the previous evening', () => {
      expect(dueAfterDrillAt(new Date(2026, 5, 11, 1, 15))).toEqual(new Date(2026, 5, 11, 4));
    });
  });
});

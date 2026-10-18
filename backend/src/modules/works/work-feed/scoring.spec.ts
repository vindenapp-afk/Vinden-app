import { scoreWork, scoreComponents, WORK_FEED_WEIGHTS, WorkScoreInput } from './scoring';

const anchor = new Date('2026-07-11T00:00:00.000Z');

function input(overrides: Partial<WorkScoreInput> = {}): WorkScoreInput {
  return {
    vouchCount: 0,
    commentCount: 0,
    viewCount: 0,
    linkClicks: 0,
    createdAt: anchor, // age 0 → recency 1
    anchor,
    isConnection: false,
    sharedCommunity: false,
    skillOverlap: 0,
    ...overrides,
  };
}

describe('work-feed scoring', () => {
  it('weights sum to 1.0', () => {
    const sum = Object.values(WORK_FEED_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('a zero-engagement, brand-new work scores only its recency component', () => {
    // age 0 ⇒ recency = 1; everything else 0 ⇒ score = recency weight.
    expect(scoreWork(input())).toBeCloseTo(WORK_FEED_WEIGHTS.recency, 10);
  });

  it('scores everything at zero for an ancient work with no engagement', () => {
    const old = new Date(anchor.getTime() - 1000 * 3_600_000); // 1000h old
    expect(scoreWork(input({ createdAt: old }))).toBeLessThan(0.01);
  });

  it('component scores are each normalized to 0..1', () => {
    const c = scoreComponents(
      input({
        vouchCount: 1000,
        commentCount: 1000,
        viewCount: 100_000,
        linkClicks: 100_000,
        isConnection: true,
        sharedCommunity: true,
        skillOverlap: 10,
      }),
    );
    for (const v of Object.values(c)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('saturates counts logarithmically (cap ⇒ ~1, no overflow past cap)', () => {
    const atCap = scoreComponents(input({ vouchCount: 50 })).vouch;
    const overCap = scoreComponents(input({ vouchCount: 5000 })).vouch;
    expect(atCap).toBeCloseTo(1, 6);
    expect(overCap).toBeLessThanOrEqual(1);
    expect(overCap).toBeGreaterThanOrEqual(atCap);
  });

  it('affinity: connection=0.6, shared-community=0.4, both=1.0', () => {
    expect(scoreComponents(input({ isConnection: true })).affinity).toBeCloseTo(0.6, 10);
    expect(scoreComponents(input({ sharedCommunity: true })).affinity).toBeCloseTo(0.4, 10);
    expect(
      scoreComponents(input({ isConnection: true, sharedCommunity: true })).affinity,
    ).toBeCloseTo(1, 10);
  });

  it('skillMatch caps at 3 overlapping skills', () => {
    expect(scoreComponents(input({ skillOverlap: 3 })).skillMatch).toBeCloseTo(1, 10);
    expect(scoreComponents(input({ skillOverlap: 9 })).skillMatch).toBeCloseTo(1, 10);
    expect(scoreComponents(input({ skillOverlap: 1 })).skillMatch).toBeCloseTo(1 / 3, 10);
  });

  it('recency decays with a 72h half-life relative to the anchor', () => {
    const at72h = scoreComponents(
      input({ createdAt: new Date(anchor.getTime() - 72 * 3_600_000) }),
    ).recency;
    expect(at72h).toBeCloseTo(Math.exp(-1), 6); // one half-life
  });

  it('an engaged work outranks a fresh zero-engagement work (ranking determinism)', () => {
    const engaged = scoreWork(
      input({
        vouchCount: 20,
        commentCount: 10,
        viewCount: 300,
        createdAt: new Date(anchor.getTime() - 24 * 3_600_000),
      }),
    );
    const fresh = scoreWork(input()); // brand new, zero engagement
    expect(engaged).toBeGreaterThan(fresh);
  });
});

import { ConflictException } from '@nestjs/common';
import { assertLegalTransition } from './jobs.service';
import { PREF_TO_COMPANY_SIZE } from './schemas/job.schema';

describe('assertLegalTransition (application pipeline)', () => {
  it('allows forward moves of any distance', () => {
    expect(() => assertLegalTransition('applied', 'under_review')).not.toThrow();
    expect(() => assertLegalTransition('applied', 'interview')).not.toThrow(); // skip steps
    expect(() => assertLegalTransition('shortlisted', 'offered')).not.toThrow();
  });

  it('allows reject from any non-terminal state', () => {
    for (const from of ['applied', 'under_review', 'shortlisted', 'interview']) {
      expect(() => assertLegalTransition(from, 'rejected')).not.toThrow();
    }
  });

  it('rejects backward moves', () => {
    expect(() => assertLegalTransition('shortlisted', 'applied')).toThrow(ConflictException);
    expect(() => assertLegalTransition('interview', 'under_review')).toThrow('illegal_transition');
  });

  it('locks terminal states (offered / rejected)', () => {
    expect(() => assertLegalTransition('offered', 'rejected')).toThrow(ConflictException);
    expect(() => assertLegalTransition('rejected', 'shortlisted')).toThrow(ConflictException);
  });
});

describe('PREF_TO_COMPANY_SIZE (WS5.3 bucket bridge)', () => {
  it('maps the small preference bucket to the overlapping company buckets', () => {
    expect(PREF_TO_COMPANY_SIZE['1-10']).toEqual(['only_me', 's1_5', 's5_10']);
    expect(PREF_TO_COMPANY_SIZE['11-50']).toEqual(['s10_20', 's20_50']);
  });

  it('collapses everything above 51-200 onto s50_plus', () => {
    for (const bucket of ['51-200', '201-500', '501-1000', '1001-5000', '5000+']) {
      expect(PREF_TO_COMPANY_SIZE[bucket]).toEqual(['s50_plus']);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { shouldOpenRadio } from '@/lib/open-radio';

// SPEC §5.1: los días de episodio la app abre en Radio. Federico (19/12): solo instalada, una vez
// por día y solo si el episodio de hoy ya salió. Hora de Buenos Aires (UTC-3).
const MONDAY_8 = new Date('2027-01-18T08:00:00-03:00');
const base = { now: MONDAY_8, standalone: true, lastOpenedDate: null, latestEpisodeDate: '2027-01-18' };

describe('shouldOpenRadio', () => {
  it('un lunes, instalada, la primera vez y con el episodio de hoy: abre Radio', () => {
    expect(shouldOpenRadio(base)).toBe(true);
  });

  it('miércoles y viernes también', () => {
    expect(shouldOpenRadio({ ...base, now: new Date('2027-01-20T09:00:00-03:00'), latestEpisodeDate: '2027-01-20' })).toBe(true);
    expect(shouldOpenRadio({ ...base, now: new Date('2027-01-22T09:00:00-03:00'), latestEpisodeDate: '2027-01-22' })).toBe(true);
  });

  it('un martes no', () => {
    expect(shouldOpenRadio({ ...base, now: new Date('2027-01-19T09:00:00-03:00'), latestEpisodeDate: '2027-01-19' })).toBe(false);
  });

  it('en una pestaña de Safari no', () => {
    expect(shouldOpenRadio({ ...base, standalone: false })).toBe(false);
  });

  it('la segunda vez el mismo día no; al otro día de episodio, sí', () => {
    expect(shouldOpenRadio({ ...base, lastOpenedDate: '2027-01-18' })).toBe(false);
    expect(shouldOpenRadio({ ...base, lastOpenedDate: '2027-01-15' })).toBe(true);
  });

  it('sin el episodio de hoy no: ni sin episodios ni con el del viernes', () => {
    expect(shouldOpenRadio({ ...base, latestEpisodeDate: null })).toBe(false);
    expect(shouldOpenRadio({ ...base, latestEpisodeDate: '2027-01-15' })).toBe(false);
  });

  it('el domingo a las 23:30 en Buenos Aires todavía es domingo, aunque en UTC ya sea lunes', () => {
    const sunday = new Date('2027-01-17T23:30:00-03:00');
    expect(sunday.getUTCDay()).toBe(1);
    expect(shouldOpenRadio({ ...base, now: sunday, latestEpisodeDate: '2027-01-18' })).toBe(false);
  });
});

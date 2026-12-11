import type { TranslationKey, TranslationValues } from '@/i18n/I18nProvider';

import { ringColour, TEAM_COLOURS, TEAM_LETTERS } from './colours';
import type { Finger, PickState } from './machine';

type Translate = (key: TranslationKey, values?: TranslationValues) => string;

/** A finger as said aloud: "Player in red", or "Ana (red)" when it carries a player's name. */
export function who(finger: Finger, t: Translate): string {
  const colour = t(`pick.colour.${ringColour(finger.colour).name}`);
  return finger.name === undefined
    ? t('pick.who.colour', { colour })
    : t('pick.who.named', { name: finger.name, colour });
}

/** The result as one sentence, for the live region and the stage: who starts, the order, or the teams. */
export function announcement(state: PickState, t: Translate): string {
  const { outcome, fingers } = state;
  if (state.phase !== 'result' || !outcome) return '';
  if (outcome.mode === 'start')
    return t('pick.announce.start', { who: who(fingers[outcome.order[0]], t) });
  if (outcome.mode === 'order')
    return t('pick.announce.order', {
      list: outcome.order
        .map((finger, position) =>
          t('pick.announce.place', {
            place: position + 1,
            who: who(fingers[finger], t),
          }),
        )
        .join(', '),
    });
  const teams = outcome.teams ?? [];
  const count = Math.max(0, ...teams) + 1;
  return t('pick.announce.teams', {
    list: Array.from({ length: count }, (_, team) =>
      t('pick.announce.team', {
        team: TEAM_LETTERS[team],
        colour: t(`pick.colour.${TEAM_COLOURS[team].name}`),
        members: fingers
          .filter((_, finger) => teams[finger] === team)
          .map((finger) => who(finger, t))
          .join(', '),
      }),
    ).join('; '),
  });
}

/** The line the stage shows: what to do, and after the pick who starts. */
export function status(state: PickState, t: Translate): string {
  const count = state.fingers.length;
  switch (state.phase) {
    case 'idle':
      return count === 0 ? t('pick.status.place') : t('pick.status.more');
    case 'settling':
      return t('pick.status.still', { count });
    case 'countdown':
      return t('pick.status.countdown');
    case 'result':
      // The order and the teams are on the rings; the stage says only what they mean. Read aloud, it is all spelled out.
      if (state.outcome?.mode === 'order') return t('pick.status.order');
      if (state.outcome?.mode === 'teams') return t('pick.status.teams');
      return announcement(state, t);
  }
}

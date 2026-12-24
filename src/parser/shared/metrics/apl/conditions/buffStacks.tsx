import type Spell from 'common/SPELLS/Spell';
import { SpellLink } from 'interface';
import { EventType } from 'parser/core/Events';

import { Condition, pluralAlt, tenseAlt } from '../index';
import { Range, formatRange } from './index';

/**
 * Stack changes logged this close to a cast are treated as caused by that cast.
 */
const SAME_CAST_WINDOW_MS = 20;

export interface BuffStacksState {
  current: number;
  /** Stack count before the most recent burst of stack changes. */
  previous: number;
  /** Timestamp of the most recent stack change. */
  changedAt: number;
}

const nextStacks = (state: BuffStacksState, stacks: number, timestamp: number) => ({
  current: stacks,
  // keep the value from before the burst if several changes land at (nearly) the same time
  previous: timestamp - state.changedAt <= SAME_CAST_WINDOW_MS ? state.previous : state.current,
  changedAt: timestamp,
});

// use getStacksBeforeCast to check the stack count from before the current cast. This is useful
// when the cast itself grants or consumes stacks and the buff events are logged before the cast
// event. Changes logged more than SAME_CAST_WINDOW_MS before the cast are not treated as part of
// the cast.
export default function buffStacks(
  spell: Spell,
  range: Range,
  getStacksBeforeCast?: boolean,
): Condition<BuffStacksState> {
  return {
    key: `buffStacks-${spell.id}`,
    init: () => ({ current: 0, previous: 0, changedAt: -Infinity }),
    update: (state, event) => {
      switch (event.type) {
        case EventType.ApplyBuffStack:
        case EventType.RemoveBuffStack:
          if (event.ability.guid === spell.id) {
            return nextStacks(state, event.stack, event.timestamp);
          }
          break;
        case EventType.ApplyBuff:
          if (event.ability.guid === spell.id) {
            return nextStacks(state, 1, event.timestamp);
          }
          break;
        case EventType.RemoveBuff:
          if (event.ability.guid === spell.id) {
            return nextStacks(state, 0, event.timestamp);
          }
          break;
      }
      return state;
    },
    validate: (state, event) => {
      const stacks =
        getStacksBeforeCast && event.timestamp - state.changedAt <= SAME_CAST_WINDOW_MS
          ? state.previous
          : state.current;
      return (
        stacks >= (range.atLeast || 0) && (range.atMost === undefined || stacks <= range.atMost)
      );
    },
    describe: (tense) => (
      <>
        you {tenseAlt(tense, 'have', 'had')} {formatRange(range)}{' '}
        <SpellLink spell={spell.id} icon />{' '}
        {pluralAlt(range.atMost ?? range.atLeast ?? 0, 'stack', 'stacks')}
      </>
    ),
  };
}

import { formatNumber, formatPercentage } from 'common/format';
import Spell from 'common/SPELLS/Spell';
import TALENTS from 'common/TALENTS/paladin';
import { SpellLink } from 'interface';
import {
  CooldownDetailsContainer,
  NoData,
  NumericColumn,
} from 'interface/guide/components/MajorDefensives/AllCooldownUsagesList';
import MajorDefensive, {
  Mitigation,
} from 'interface/guide/components/MajorDefensives/MajorDefensiveAnalyzer';
import { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { AnyEvent, EventType, HealEvent, ResourceActor } from 'parser/core/Events';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import { ReactNode } from 'react';
import { getLayOnHandsSpell } from 'analysis/retail/paladin/shared/constants';

type LayOnHandsMitigation = Mitigation<EventType.Cast, EventType.Heal>;

/** Effective heal as a share of the target's max health that counts as a well-timed cast. */
const PERFECT_HEAL_FRACTION = 0.6;
const GOOD_HEAL_FRACTION = 0.35;

const isHeal = (event: AnyEvent): event is HealEvent => event.type === EventType.Heal;

/**
 * Lay on Hands (633, or 471195 with Empyreal Ward) heals the target, you or an ally, to full.
 * 10 min cooldown (Wowhead spell data, 24 Dec 2026), 7 min with Unbreakable Spirit, and 15 sec
 * shorter for each Armament that fades with Laying Down Arms (see Abilities.tsx and
 * talents/LayingDownArms.ts).
 *
 * It is a heal, not a buff, so the window runs from the cast to its heal on the same target and
 * the "mitigation" is the effective heal (amount + absorbed, not overheal). The heal is recorded
 * from `getBuffTarget`, which the base class calls on the heal event just before it closes the
 * window; a listener added here would run after the window is already closed.
 */
export default class LayOnHands extends MajorDefensive<EventType.Cast, EventType.Heal> {
  private readonly layOnHandsSpell: Spell;

  constructor(options: Options) {
    const spell = getLayOnHandsSpell(options.owner.selectedCombatant);
    super(
      spell,
      {
        applyTrigger: Events.cast.by(SELECTED_PLAYER).spell(spell),
        removeTrigger: Events.heal.by(SELECTED_PLAYER).spell(spell),
        trackOn: ResourceActor.Source,
        isMatchingApply: (event) =>
          event.type === EventType.Cast && event.ability.guid === spell.id,
      },
      options,
    );
    this.layOnHandsSpell = spell;
    this.active = this.selectedCombatant.hasTalent(TALENTS.LAY_ON_HANDS_TALENT);
  }

  protected getBuffTarget(event: AnyEvent<EventType.Cast> | AnyEvent<EventType.Heal>) {
    if (isHeal(event) && this.defensiveActive(event)) {
      this.recordMitigation({ event, mitigatedAmount: event.amount + (event.absorbed ?? 0) });
    }
    return super.getBuffTarget(event);
  }

  private healFor(mit: LayOnHandsMitigation): HealEvent | undefined {
    const event = mit.mitigated[0]?.event;
    return event && isHeal(event) ? event : undefined;
  }

  explainPerformance(mit: LayOnHandsMitigation): {
    perf: QualitativePerformance;
    explanation?: ReactNode;
  } {
    const heal = this.healFor(mit);
    if (!heal || !heal.maxHitPoints) {
      return { perf: QualitativePerformance.Ok, explanation: 'No heal found for this cast' };
    }
    const fraction = mit.amount / heal.maxHitPoints;
    const target = heal.targetID === this.selectedCombatant.id ? 'you' : 'your target';
    if (fraction >= PERFECT_HEAL_FRACTION) {
      return {
        perf: QualitativePerformance.Perfect,
        explanation: `Healed ${formatPercentage(fraction, 0)}% of max health, cast at low health`,
      };
    }
    if (fraction >= GOOD_HEAL_FRACTION) {
      return {
        perf: QualitativePerformance.Good,
        explanation: `Healed ${formatPercentage(fraction, 0)}% of max health`,
      };
    }
    return {
      perf: QualitativePerformance.Ok,
      explanation: `Mostly overheal: ${target} only needed ${formatPercentage(fraction, 0)}% of max health`,
    };
  }

  get cooldownDetailsComponent() {
    return ({ mit }: { mit?: Mitigation }) => (
      <LayOnHandsDetails
        heal={mit ? this.healFor(mit) : undefined}
        selfId={this.selectedCombatant.id}
      />
    );
  }

  description(): ReactNode {
    return (
      <p>
        <SpellLink spell={this.layOnHandsSpell} /> heals you or an ally to full health. The amount
        shown is the effective heal. It is an emergency button: use it when someone would otherwise
        die, not to top off a player who is already safe.
      </p>
    );
  }
}

const LayOnHandsDetails = ({ heal, selfId }: { heal?: HealEvent; selfId: number }) => {
  if (!heal) {
    return (
      <CooldownDetailsContainer>
        <NoData>Click on a box in the cast breakdown to view details.</NoData>
      </CooldownDetailsContainer>
    );
  }
  const effective = heal.amount + (heal.absorbed ?? 0);
  return (
    <CooldownDetailsContainer>
      <table>
        <tbody>
          <tr>
            <td>Target</td>
            <NumericColumn>{heal.targetID === selfId ? 'Yourself' : 'An ally'}</NumericColumn>
          </tr>
          <tr>
            <td>Effective heal</td>
            <NumericColumn>{formatNumber(effective)}</NumericColumn>
          </tr>
          <tr>
            <td>Overheal</td>
            <NumericColumn>{formatNumber(heal.overheal ?? 0)}</NumericColumn>
          </tr>
          {heal.maxHitPoints ? (
            <tr>
              <td>Health before the heal</td>
              <NumericColumn>
                {formatPercentage(Math.max(0, heal.hitPoints - heal.amount) / heal.maxHitPoints, 0)}
                %
              </NumericColumn>
            </tr>
          ) : null}
        </tbody>
      </table>
    </CooldownDetailsContainer>
  );
};

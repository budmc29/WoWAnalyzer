import { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import SPELLS from 'common/SPELLS/paladin';
import TALENTS from 'common/TALENTS/paladin';
import Events, { DamageEvent } from 'parser/core/Events';
import { formatPercentage } from 'common/format';
import { SpellLink } from 'interface';
import { ReactNode } from 'react';
import {
  absoluteMitigation,
  buff,
  MajorDefensiveBuff,
} from 'interface/guide/components/MajorDefensives/MajorDefensiveAnalyzer';

const CONSECRATION_DURATION = 12000;

/**
 * Extra damage reduction from standing in Consecration in Midnight.
 *
 * The Consecration buff (188370) no longer grants armor. Its "Mod % Damage Taken" effect (#3,
 * all schools) has a base value of 0% ("Damage taken reduced by 0%" in the buff tooltip), and
 * Sanctuary (379021) modifies that effect by -5: "While in your Consecration and for 4.0 sec
 * after leaving it, your damage taken is reduced by 5%." Source: Wowhead spell data for 188370
 * and 379021, checked 24 Dec 2026 (live 12.1.x). Method's Midnight guide also notes most of
 * Consecration's defensive power moved into other abilities (more armor on Shield of the
 * Righteous).
 *
 * So Consecration is credited only with the 5% Sanctuary adds, and nothing without the talent.
 * Armor mitigation belongs to the base armor and Shield of the Righteous, not to Consecration.
 */
export const SANCTUARY_DAMAGE_REDUCTION = 0.05;

export default class ConsecrationDefensives extends MajorDefensiveBuff {
  private consecrationDurationPerCast = CONSECRATION_DURATION;
  private maximumUptime = 0;
  private readonly damageReduction: number;

  constructor(options: Options) {
    super(SPELLS.CONSECRATION_CAST, buff(SPELLS.CONSECRATION_BUFF), options);
    this.damageReduction = this.selectedCombatant.hasTalent(TALENTS.SANCTUARY_TALENT)
      ? SANCTUARY_DAMAGE_REDUCTION
      : 0;
    this.addEventListener(Events.damage.to(SELECTED_PLAYER), this.recordDamage);
    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell(SPELLS.CONSECRATION_CAST),
      this.onConsecrationCast,
    );
  }

  get uptimeInMilliseconds() {
    return this.selectedCombatant.getBuffUptime(SPELLS.CONSECRATION_BUFF.id);
  }

  get maximumUptimeInMilliseconds() {
    return this.maximumUptime;
  }

  get wastedUptimeInMilliseconds() {
    return this.maximumUptimeInMilliseconds - this.uptimeInMilliseconds;
  }

  description(): ReactNode {
    return (
      <p>
        Standing in <SpellLink spell={SPELLS.CONSECRATION_BUFF} /> no longer grants armor. With{' '}
        <SpellLink spell={TALENTS.SANCTUARY_TALENT} />, it reduces the damage you take by{' '}
        {formatPercentage(SANCTUARY_DAMAGE_REDUCTION, 0)}% while you are in it and for 4 seconds
        after you leave.
      </p>
    );
  }

  private recordDamage(event: DamageEvent) {
    if (this.damageReduction === 0 || !this.defensiveActive(event) || event.sourceIsFriendly) {
      return;
    }
    this.recordMitigation({
      event,
      mitigatedAmount: absoluteMitigation(event, this.damageReduction),
    });
  }

  private onConsecrationCast() {
    this.maximumUptime += this.consecrationDurationPerCast;
  }
}

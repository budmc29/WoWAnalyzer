import SPELLS from 'common/SPELLS';
import TALENTS from 'common/TALENTS/paladin';
import { getLayOnHandsSpell } from 'analysis/retail/paladin/shared/constants';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events from 'parser/core/Events';
import SpellUsable from 'parser/shared/modules/SpellUsable';

/** Lay on Hands cooldown reduction per Armament that fades from you (Holy's LayingDownArms.tsx). */
export const LAYING_DOWN_ARMS_REDUCTION_MS = 15000;

/**
 * Laying Down Arms (Lightsmith): each time Holy Bulwark or Sacred Weapon fades from you, the
 * cooldown of Lay on Hands is reduced by 15 sec. Applied to the Lay on Hands spell you cast (the
 * Empyreal Ward version when talented), so the death review and the defensive timeline see the
 * right cooldown.
 */
export default class LayingDownArms extends Analyzer {
  static dependencies = {
    spellUsable: SpellUsable,
  };

  declare protected spellUsable: SpellUsable;

  /** Cooldown actually removed, in ms. */
  effectiveReductionMs = 0;
  /** Reduction lost because Lay on Hands was already ready, in ms. */
  wastedReductionMs = 0;

  private readonly layOnHandsId: number;

  constructor(options: Options) {
    super(options);
    this.layOnHandsId = getLayOnHandsSpell(this.selectedCombatant).id;
    this.active =
      this.selectedCombatant.hasTalent(TALENTS.LAYING_DOWN_ARMS_TALENT) &&
      this.selectedCombatant.hasTalent(TALENTS.LAY_ON_HANDS_TALENT);
    if (!this.active) {
      return;
    }
    this.addEventListener(
      Events.removebuff
        .to(SELECTED_PLAYER)
        .spell([SPELLS.HOLY_BULWARK_BUFF, SPELLS.SACRED_WEAPON_BUFF]),
      this.onArmamentFade,
    );
  }

  private onArmamentFade() {
    const effective = this.spellUsable.reduceCooldown(
      this.layOnHandsId,
      LAYING_DOWN_ARMS_REDUCTION_MS,
    );
    this.effectiveReductionMs += effective;
    this.wastedReductionMs += LAYING_DOWN_ARMS_REDUCTION_MS - effective;
  }
}

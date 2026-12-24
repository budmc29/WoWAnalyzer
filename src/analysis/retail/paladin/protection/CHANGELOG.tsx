import { change, date } from 'common/changelog';
import { apolex, Baloop, emallson, Theo } from 'CONTRIBUTORS';

// prettier-ignore
export default [
  change(date(2026, 12, 24), 'Ignored falling and other environmental damage in the "Ardent Defender or Kings?" check, fixed duplicate defensive timeline entries when Holy Bulwark lands on you and an ally together, and switched the example report to a 12.1 log.', Theo),
  change(date(2026, 12, 24), 'Survive section now adapts to raid or Mythic+: stricter Word of Glory grading and defensives per pull in Mythic+, known boss tank hits graded stricter in raid, mode-specific tips, and room for a "top 10 median" next to each grade once benchmark data is added. Fixed a crash when loading any report.', Theo),
  change(date(2026, 12, 24), 'Added a death review: damage in the last 5 seconds, what was active and ready, and whether each death was avoidable, unlucky or a mechanic.', Theo),
  change(date(2026, 12, 24), 'Added an "Ardent Defender or Kings?" check: your biggest hits with what was active and ready, flagging Guardian of Ancient Kings left unused, Ardent Defender held over 30 seconds and both stacked on small damage.', Theo),
  change(date(2026, 12, 24), 'Added a Survive section at the top of the Guide: Shield of the Righteous coverage of physical hits (graded at 90% in raid and 95% in Mythic+) with the biggest unmitigated hits charted, and Word of Glory grading for Shining Light procs, high-health casts and missed low-health moments.', Theo),
  change(date(2026, 12, 24), 'Added a survival talent check that lists the defensive talents you skipped and how many top Mythic+ players take them.', Theo),
  change(date(2026, 12, 24), 'Added Divine Shield, Lay on Hands, Blessing of Spellwarding, Blessing of Sacrifice and Holy Bulwark as graded major defensives, fixed Sentinel crediting mitigation outside its window, and added a casts used vs possible panel for every defensive.', Theo),
  change(date(2026, 12, 24), 'Added a Lightsmith rotation check: Holy Armaments alternation between Sacred Weapon and Holy Bulwark, Blessing of the Forge, Blessed Assurance and Blessed Hammer charge rules, based on the Maxroll and Method 12.1.7 guides.', Theo),
  change(date(2026, 12, 24), 'Marked the spec as partially maintained for patch 12.1.7, rewrote the description and added a "How to survive" playbook covering Shield of the Righteous, Ardent Defender vs Guardian of Ancient Kings, Word of Glory and raid vs Mythic+ play.', Theo),
  change(date(2026, 12, 24), 'Fixed Ardent Defender and Guardian of Ancient Kings crediting mitigation outside their buff windows, made Guardian of Ancient Kings track both the Kings and Glyph of the Queen variants, and reworked Consecration to credit only the 5% damage reduction from Sanctuary instead of all armor mitigation (it no longer grants armor in Midnight).', Baloop),
  change(date(2026, 12, 24), 'Brought in the Midnight rotation, Grand Crusader, Hammer of Wrath and defensive rework. The rotation check now uses Holy Power and Divine Guidance stacks from before each cast, and Consecration is graded separately for spending capped Divine Guidance and for keeping its buff up. Ardent Defender is documented at 30% damage reduction with the 12.1 changes to Improved Ardent Defender.', Baloop),
  change(date(2026, 9, 6), 'Added missing Midnight spell data (tier set bonuses, apex talent procs, hero tree auras) and corrected Hammer of Light\'s Holy Power cost to 3.', Baloop),
  change(date(2026, 9, 6), 'Removed dead legacy modules (Light of the Protector, Sanctified Wrath, Divine Toll shim) and leftover Suggestions-era code.', Baloop),
  change(date(2026, 9, 6), 'Added Sentinel to the mitigation check, repaired the Word of Glory timing tab, and corrected the downtime grading thresholds.', Baloop),
  change(date(2026, 9, 6), 'Fixed the Lightsmith rotation warning showing for players without the Lightsmith hero tree, and refreshed the spec description and example report.', Baloop),
  change(date(2026, 7, 30), 'Re-enabled the analyzer for Midnight: removed references to talents that no longer exist (Eye of Tyr, Moment of Glory, Holy Shield, Resolute Defender, Repentance, Bastion of Light, Inmost Light, Inspiring Vanguard) and fixed the Holy Armaments rename.', apolex),
  change(date(2025, 4, 27), 'More rotational work for Templar', emallson),
  change(date(2025, 4, 26), 'Added rotational analysis for Templar', emallson),
  change(date(2025, 4, 11), 'Initial updates for The War Within.', emallson),
];

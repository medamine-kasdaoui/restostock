import { connectDb } from '../lib/db';
import { clockInReminderMessage } from '../lib/push-core';
import { STAFF_RULES, ShiftStatus, addDays, isClockInReminderDue, zonedToUtc } from '../lib/staff-core';
import { MembershipModel } from '../models/membership';
import { StaffShiftModel, StaffTimeEntryModel } from '../models/staff';
import { notifyMembership } from './push';
import { isClockedRole, orgTimezone } from './staff';

/**
 * Rappel « pensez a pointer » : pour chaque service commence depuis 10 min a 1 h sans pointage
 * d'arrivee, une notification push a l'employe. Un seul rappel par service (reminderSentAt,
 * pose de facon atomique : deux serveurs en parallele n'envoient jamais deux fois).
 * Renvoie le nombre de rappels envoyes.
 */
export async function sendClockInReminders(now = new Date()): Promise<number> {
  await connectDb();
  // Les dates des services sont dans le fuseau de chaque restaurant : hier, aujourd'hui et demain (UTC) les couvrent tous.
  const today = now.toISOString().slice(0, 10);
  const shifts = await StaffShiftModel.find({
    status: ShiftStatus.PLANNED,
    reminderSentAt: null,
    date: { $in: [addDays(today, -1), today, addDays(today, 1)] },
  }).lean();

  const tz = new Map<string, string>();
  let sent = 0;
  for (const s of shifts) {
    if (!tz.has(s.organizationId)) tz.set(s.organizationId, await orgTimezone(s.organizationId));
    const shiftStart = zonedToUtc(s.date, s.startTime, tz.get(s.organizationId)!);
    // Rapide d'abord (sans base) : la plupart des services ne sont pas dans la fenetre.
    if (!isClockInReminderDue({ shiftStart, now, clockedIn: false })) continue;

    const clockedIn = !!(await StaffTimeEntryModel.exists({
      organizationId: s.organizationId,
      membershipId: s.membershipId,
      clockInAt: { $gte: new Date(shiftStart.getTime() - STAFF_RULES.earlyClockInMinutes * 60_000) },
    }));
    const member = await MembershipModel.findOne({ _id: s.membershipId, organizationId: s.organizationId }).select('role').lean();
    if (clockedIn || !member || !isClockedRole(member.role)) continue;

    const claimed = await StaffShiftModel.updateOne({ _id: s._id, reminderSentAt: null }, { $set: { reminderSentAt: now } });
    if (!claimed.modifiedCount) continue;
    await notifyMembership(s.organizationId, s.membershipId, clockInReminderMessage({ startTime: s.startTime }));
    sent += 1;
  }
  if (sent) console.log(`[rappels] ${sent} rappel(s) de pointage envoye(s).`);
  return sent;
}

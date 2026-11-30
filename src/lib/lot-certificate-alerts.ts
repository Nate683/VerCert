import { randomUUID } from "crypto";
import { callDb } from "@/lib/inventory";
import { query } from "@/lib/db";

// Server-only. Certificate connectivity, Phase 5 (owner decision 5, 2026-11-27): a RELEASED lot without a published
// certificate for its strength + VeriCert lot number stays released — un-releasing it automatically would strand stock
// mid-order and change purchasing eligibility. Instead a persistent Executive Office alert is raised, and it stays
// until an administrator acknowledges it with a note; a human decides what happens to that stock. The same pattern as
// the certificate QUALITY ALERT (lib/coa/admin.ts raiseQualityAlert), in its own table (lot_certificate_alerts:
// scripts/lot-release-certificate.mjs), because that one must belong to a certificate and this lot has none.
//
// Nothing here changes a lot, stock, a reservation, an order or a certificate. Raising and acknowledging are both
// written to the lot's inventory history (inventory_movements, the append-only audit trail; a zero-quantity
// 'lot_updated' entry) and to the activity log.
//
// When alerts are raised: syncLotCertificateAlerts() runs whenever the Executive Office loads its alerts and in the
// daily reservations cron. One alert per release of a lot: after an acknowledgment, the same lot is alerted again only
// if it is released again (a new release_changed_at). The release gate itself makes a new uncertified release
// impossible, so this catches a certificate unpublished, deleted or revised away after its lot was released.

export const LOT_CERTIFICATE_ALERT_REASON = "RELEASED LOT WITHOUT A PUBLISHED CERTIFICATE — REVIEW INVENTORY";

export type LotCertificateAlert = {
  id: string;
  lotId: string;
  lotCode: string;
  strengthId: string;
  sku: string;
  productName: string;
  strengthLabel: string;
  vericertLotNumber: string | null;
  physical: number;
  reason: string;
  createdAt: string;
  createdBy: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  acknowledgmentNote: string | null;
};

// The published-certificate test, identical to vc_lot_update's release rule.
const CERTIFIED = `EXISTS (SELECT 1 FROM coa_records r WHERE r.strength_id = l.strength_id AND l.vericert_lot_number IS NOT NULL
                    AND upper(trim(r.lot_number)) = upper(trim(l.vericert_lot_number)) AND r.approval_status = 'approved'
                    AND r.public_visibility = 'public' AND r.published_at IS NOT NULL AND r.deleted_at IS NULL AND NOT r.is_test)`;

// Raises an alert for every released lot that has no published certificate and none for its current release yet.
// Retry-safe (one open alert per lot is also enforced by a unique index). Returns the lot codes newly alerted.
export async function syncLotCertificateAlerts(actor = "system"): Promise<string[]> {
  const now = new Date().toISOString();
  const rows = await callDb<{ lot_code: string }>(
    `WITH raised AS (
       INSERT INTO lot_certificate_alerts (id, lot_id, strength_id, lot_code, vericert_lot_number, reason, details, created_at, created_by)
       SELECT gen_random_uuid()::text, l.id, l.strength_id, l.lot_code, l.vericert_lot_number, $1,
              jsonb_build_object('sku', l.sku, 'released_at', l.release_changed_at, 'released_by', l.release_changed_by, 'physical', l.physical_quantity),
              $2, $3
         FROM inventory_lots l
        WHERE l.release_status = 'approved' AND NOT ${CERTIFIED}
          AND NOT EXISTS (SELECT 1 FROM lot_certificate_alerts a WHERE a.lot_id = l.id
                            AND (a.acknowledged_at IS NULL OR a.created_at >= COALESCE(l.release_changed_at, '')))
       ON CONFLICT (lot_id) WHERE acknowledged_at IS NULL DO NOTHING
       RETURNING id, lot_id, strength_id, lot_code, vericert_lot_number
     )
     SELECT r.lot_code,
            (vc_inv_move(r.strength_id, r.lot_id, 'lot_updated', 0, 0, 0, 0,
                         'Lot ' || r.lot_code || ': certificate alert raised — released without a published certificate for VeriCert lot ' || COALESCE(r.vericert_lot_number, '—'),
                         NULL, $3, NULL, NULL, 'lotcert:' || r.id || ':raised')).id AS movement
       FROM raised r`,
    [LOT_CERTIFICATE_ALERT_REASON, now, actor]
  );
  return rows.map((r) => r.lot_code);
}

type AlertRow = {
  id: string; lot_id: string; lot_code: string; strength_id: string; sku: string; product_name: string; strength_label: string;
  vericert_lot_number: string | null; physical: number | string; reason: string; created_at: string; created_by: string;
  acknowledged_at: string | null; acknowledged_by: string | null; acknowledgment_note: string | null;
};
const toAlert = (r: AlertRow): LotCertificateAlert => ({
  id: r.id, lotId: r.lot_id, lotCode: r.lot_code, strengthId: r.strength_id, sku: r.sku, productName: r.product_name,
  strengthLabel: r.strength_label, vericertLotNumber: r.vericert_lot_number, physical: Number(r.physical), reason: r.reason,
  createdAt: r.created_at, createdBy: r.created_by, acknowledgedAt: r.acknowledged_at, acknowledgedBy: r.acknowledged_by,
  acknowledgmentNote: r.acknowledgment_note,
});

// Open alerts first, then the most recent acknowledged ones (for the record).
export async function listLotCertificateAlerts(limit = 50): Promise<LotCertificateAlert[]> {
  const rows = await query<AlertRow>(
    `SELECT a.*, s.sku, s.label AS strength_label, p.name AS product_name, l.physical_quantity AS physical
       FROM lot_certificate_alerts a
       JOIN inventory_lots l ON l.id = a.lot_id
       JOIN product_strengths s ON s.id = a.strength_id
       JOIN products p ON p.slug = s.product_slug
      ORDER BY (a.acknowledged_at IS NULL) DESC, a.created_at DESC
      LIMIT $1`,
    [limit]
  );
  return rows.map(toAlert);
}

// An administrator's explicit acknowledgment, with a note of what was decided about the stock. Recorded on the alert
// (once — an acknowledged alert can't be acknowledged again), in the lot's inventory history and in the activity log.
export async function acknowledgeLotCertificateAlert(id: string, note: string, actor: string): Promise<LotCertificateAlert | null> {
  const rows = await callDb<AlertRow>(
    `WITH ack AS (
       UPDATE lot_certificate_alerts SET acknowledged_at = $2, acknowledged_by = $3, acknowledgment_note = $4
        WHERE id = $1 AND acknowledged_at IS NULL
        RETURNING *
     ), moved AS (
       SELECT a.id, (vc_inv_move(a.strength_id, a.lot_id, 'lot_updated', 0, 0, 0, 0,
                       'Lot ' || a.lot_code || ': certificate alert acknowledged', $4, $3, NULL, NULL, 'lotcert:' || a.id || ':ack:' || $5)).id AS movement
         FROM ack a
     )
     SELECT a.*, s.sku, s.label AS strength_label, p.name AS product_name, l.physical_quantity AS physical
       FROM ack a JOIN moved m ON m.id = a.id
       JOIN inventory_lots l ON l.id = a.lot_id
       JOIN product_strengths s ON s.id = a.strength_id
       JOIN products p ON p.slug = s.product_slug`,
    [id, new Date().toISOString(), actor, note, randomUUID()]
  );
  return rows[0] ? toAlert(rows[0]) : null;
}

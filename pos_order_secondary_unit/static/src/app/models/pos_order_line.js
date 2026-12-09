// Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
// License AGPL-3.0 or later (https://www.gnu.org/licenses/agpl).
import { PosOrderline } from "@point_of_sale/app/models/pos_order_line";
import { formatFloat } from "@web/core/utils/numbers";
import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";

patch(PosOrderline.prototype, {
    setup() {
        super.setup(...arguments);
        // Refund lines created from the ticket screen inherit the unit and the
        // pieces of the refunded line.
        const refunded = this.refunded_orderline_id;
        if (refunded?.secondary_uom_id && !this.secondary_uom_id) {
            this.update({
                secondary_uom_id: refunded.secondary_uom_id,
                secondary_uom_qty: -this.getRefundSecondaryQty(),
            });
        }
    },

    setQuantity() {
        const result = super.setQuantity(...arguments);
        // A refund line whose weight changes refunds a different number of pieces.
        if (result === true && this.isSecondaryUnitRefund) {
            this.update({ secondary_uom_qty: -this.getRefundSecondaryQty() });
        }
        return result;
    },

    /** Refund line still using the unit of the refunded line. */
    get isSecondaryUnitRefund() {
        const refundedUnit = this.refunded_orderline_id?.secondary_uom_id;
        return Boolean(refundedUnit && this.secondary_uom_id?.id === refundedUnit.id);
    },

    /**
     * Pieces (positive) given back by this refund line. Refunding all the
     * weight still to refund gives back exactly the pieces still to refund
     * (also after previous partial refunds); a partial refund is estimated in
     * whole pieces from the average weight of a piece.
     * NB: in Odoo 19 every UoM rounds to "Product Unit" (0.01), so
     * ``uom.round()`` must not be used to round pieces (2 x 2.3 / 3 = 1.53).
     */
    getRefundSecondaryQty() {
        const refunded = this.refunded_orderline_id;
        const qty = Math.abs(this.qty);
        const soldQty = Math.abs(refunded.qty);
        const soldPieces = Math.abs(refunded.secondary_uom_qty || 0);
        if (!soldPieces || this.product_id.uom_id.isZero(qty)) {
            return 0;
        }
        const otherRefunds = (refunded.refund_orderline_ids || []).filter(
            (line) => line.uuid !== this.uuid && line.order_id?.state !== "cancel"
        );
        const refundedSum = (field) =>
            otherRefunds.reduce((sum, line) => sum + Math.abs(line[field] || 0), 0);
        const remainingPieces = Math.max(soldPieces - refundedSum("secondary_uom_qty"), 0);
        const remainingQty = soldQty - refundedSum("qty");
        if (!soldQty || !this.product_id.uom_id.isNegative(qty - remainingQty)) {
            return remainingPieces;
        }
        const estimate = Math.max(Math.round((soldPieces * qty) / soldQty), 1);
        return remainingPieces ? Math.min(estimate, remainingPieces) : estimate;
    },

    /**
     * All active secondary units of the product (OCA product_secondary_unit):
     * template units plus the ones restricted to this variant.
     * Uses the indexed reverse link of ``product_tmpl_id`` instead of scanning
     * every loaded unit.
     */
    get productSecondaryUnits() {
        const template = this.product_id?.product_tmpl_id;
        if (!template) {
            return [];
        }
        return template
            .backLink("<-product.secondary.unit.product_tmpl_id")
            .filter((unit) => !unit.product_id || unit.product_id.id === this.product_id.id)
            .sort((a, b) => a.factor - b.factor || a.id - b.id);
    },

    /** Default unit: "Default secondary unit for sales" or the first one. */
    get productSecondaryUnit() {
        const units = this.productSecondaryUnits;
        const saleDefault = this.product_id?.sale_secondary_uom_id;
        return units.find((u) => u.id === saleDefault?.id) || units[0] || false;
    },

    /** The weight comes from the scale and must never be overwritten. */
    get isWeighedWithScale() {
        return Boolean(
            this.product_id?.product_tmpl_id?.to_weight && this.config?.iface_electronic_scale
        );
    },

    /** Estimated primary qty (kg) for a number of pieces. */
    getSecondaryEstimatedQty(pieces, unit = this.secondary_uom_id) {
        return this.product_id.uom_id.round(pieces * (unit?.factor || 1));
    },

    /** Whole pieces estimated from the current primary qty (3.1 kg / 1.5 = 2). */
    getSecondaryQtyFromQty(unit = this.secondary_uom_id) {
        if (!unit?.factor || this.product_id.uom_id.isZero(this.qty)) {
            return 0;
        }
        // Never show 0 pieces for a non-zero weight.
        const pieces = Math.max(Math.round(Math.abs(this.qty) / unit.factor), 1);
        return Math.sign(this.qty) * pieces;
    },

    /**
     * Whether the current qty is still the automatic estimate (pieces x factor),
     * i.e. nobody has weighed it or typed a real weight yet.
     */
    get isQtySecondaryEstimate() {
        const unit = this.secondary_uom_id;
        if (!unit || unit.dependency_type !== "dependent" || this.isWeighedWithScale) {
            return false;
        }
        const estimate = this.getSecondaryEstimatedQty(this.secondary_uom_qty);
        return this.product_id.uom_id.isZero(Math.abs(this.qty) - Math.abs(estimate));
    },

    /**
     * Set unit + number of pieces. Only "dependent" units estimate the weight
     * as pieces x factor (on a new line, or while it is still that estimate):
     * a weighed or manually typed weight is always kept.
     * With "independent" units the weight is never touched: it is typed or
     * weighed afterwards.
     */
    setSecondaryUomQty(pieces, unit = this.secondary_uom_id || this.productSecondaryUnit, { forceEstimate = false } = {}) {
        if (!unit) {
            return;
        }
        const recomputeQty =
            unit.dependency_type === "dependent" &&
            !this.isWeighedWithScale &&
            (forceEstimate || !this.secondary_uom_id || this.isQtySecondaryEstimate);
        const signedPieces = this.qty < 0 ? -Math.abs(pieces) : Math.abs(pieces);
        this.update({ secondary_uom_id: unit, secondary_uom_qty: signedPieces });
        if (recomputeQty) {
            this.setQuantity(this.getSecondaryEstimatedQty(signedPieces, unit));
            // Refund lines re-estimate the pieces in setQuantity: keep the typed ones.
            this.update({ secondary_uom_qty: signedPieces });
        }
    },

    /** e.g. "2" */
    get secondaryUomQtyStr() {
        return formatFloat(Math.abs(this.secondary_uom_qty || 0), {
            digits: [69, this.secondary_uom_id?.uom_id?.rounding < 1 ? 2 : 0],
            trailingZeros: false,
        });
    },

    /** e.g. "2 Ud" (short form, used on the pieces button) */
    get secondaryUomLabel() {
        if (!this.secondary_uom_id || !this.secondary_uom_qty) {
            return "";
        }
        return `${this.secondaryUomQtyStr} ${this.secondary_uom_id.name}`;
    },

    /** e.g. "2 Ud de 1,5 kg" (pieces + nominal weight of each piece) */
    get secondaryUomDescription() {
        const unit = this.secondary_uom_id;
        if (!unit || !this.secondary_uom_qty) {
            return "";
        }
        return _t("%(qty)s %(unit)s of %(factor)s %(uom)s", {
            qty: this.secondaryUomQtyStr,
            unit: unit.name,
            factor: formatFloat(unit.factor, { digits: [69, 3], trailingZeros: false }),
            uom: this.product_id.uom_id?.name || "",
        });
    },

    canBeMergedWith(orderline) {
        // Each line keeps its own piece count: "2 x 1.5 kg" and "1 x 3 kg"
        // must never be merged into a single "4.5 kg" line.
        if (
            this.secondary_uom_id ||
            orderline.secondary_uom_id ||
            this.productSecondaryUnit ||
            orderline.productSecondaryUnit
        ) {
            return false;
        }
        return super.canBeMergedWith(...arguments);
    },
});

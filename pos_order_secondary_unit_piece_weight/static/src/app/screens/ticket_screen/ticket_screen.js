// Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
// License AGPL-3.0 or later (https://www.gnu.org/licenses/agpl).
import { TicketScreen } from "@point_of_sale/app/screens/ticket_screen/ticket_screen";
import { makeAwaitable } from "@point_of_sale/app/utils/make_awaitable_dialog";
import { AlertDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { _t } from "@web/core/l10n/translation";
import { formatFloat } from "@web/core/utils/numbers";
import { patch } from "@web/core/utils/patch";
import { PieceWeightsPopup } from "../../components/piece_weights_popup/piece_weights_popup";

patch(TicketScreen.prototype, {
    /** Selected line of the paid order, if it is refunded by pieces. */
    get pieceWeightsLine() {
        const id = this.getSelectedOrderlineId();
        const line = this.getSelectedOrder()?.lines.find((l) => l.id == id);
        return line?.secondary_uom_id && line.product_id.product_tmpl_id.to_weight ? line : false;
    },

    /**
     * The inverse of a sale: how many pieces are returned and the weight of
     * each one. Their sum is refunded as if it had been typed.
     */
    async onClickPieceWeights() {
        const line = this.pieceWeightsLine;
        const pieces = Math.round((await this.pos.askSecondaryUnit(line))?.pieces || 0);
        if (!pieces) {
            return;
        }
        // Same limit as Odoo for the weight: sold minus already refunded.
        const refundedPieces = line.refund_orderline_ids.reduce(
            (acc, l) => (l.order_id.state !== "cancel" ? acc - l.secondary_uom_qty : acc),
            0
        );
        const maxPieces = Math.abs(line.secondary_uom_qty) - refundedPieces;
        if (pieces > maxPieces) {
            const unit = line.secondary_uom_id.name;
            this.dialog.add(AlertDialog, {
                title: _t("Maximum Exceeded"),
                body: _t(
                    "The requested quantity to be refunded is higher than the ordered quantity. %s is requested while only %s can be refunded.",
                    `${pieces} ${unit}`,
                    `${maxPieces} ${unit}`
                ),
            });
            return;
        }
        const payload = await makeAwaitable(this.dialog, PieceWeightsPopup, {
            productName: line.getFullProductName(),
            pieces,
            uomName: line.product_id.uom_id.name,
        });
        if (payload) {
            this.numberBuffer.reset();
            this._onUpdateSelectedOrderline({ buffer: formatFloat(payload.total, { digits: [69, 3] }) });
            // Only if Odoo accepted the weight.
            const detail = this.getToRefundDetail(line);
            if (this.pos.isProductQtyZero(detail.qty - payload.total)) {
                detail.secondaryUomQty = pieces;
            }
        }
    },

    _setToRefundDetail(toRefundDetail) {
        // A new quantity starts again: the pieces of the button no longer apply.
        const qty = toRefundDetail.qty;
        super._setToRefundDetail(...arguments);
        if (toRefundDetail.qty !== qty) {
            delete toRefundDetail.secondaryUomQty;
        }
    },

    async onDoRefund() {
        // The refund lines get the pieces chosen with the button.
        const details = this.pos.linesToRefund.filter((d) => d.secondaryUomQty && !d.destinationOrder);
        await super.onDoRefund(...arguments);
        for (const detail of details) {
            detail.destinationOrder?.lines
                .find((l) => l.refunded_orderline_id?.uuid === detail.line_uuid)
                ?.update({ secondary_uom_qty: -detail.secondaryUomQty });
        }
    },
});

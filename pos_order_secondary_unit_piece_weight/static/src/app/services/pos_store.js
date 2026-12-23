// Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
// License AGPL-3.0 or later (https://www.gnu.org/licenses/agpl).
import { PosStore } from "@point_of_sale/app/services/pos_store";
import { ScaleScreen } from "@point_of_sale/app/screens/scale_screen/scale_screen";
import { makeAwaitable } from "@point_of_sale/app/utils/make_awaitable_dialog";
import { AlertDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { patch } from "@web/core/utils/patch";
import { PieceWeightsPopup } from "../components/piece_weights_popup/piece_weights_popup";

patch(PosStore.prototype, {
    async addLineToOrder(vals, order, opts = {}, configure = true) {
        // Runs after pos_order_secondary_unit has asked unit and pieces.
        const line = await super.addLineToOrder(...arguments);
        if (configure && line?.secondary_uom_id) {
            if (line.isWeighedWithScale && line.secondary_uom_id.dependency_type === "dependent") {
                line.setQuantity(line.getSecondaryEstimatedQty(line.secondary_uom_qty));
            }
            await this.askPieceWeights(line);
        }
        return line;
    },

    async editSelectedLineSecondaryUomQty() {
        // Pieces button confirmed: weigh the pieces again.
        const choice = await super.editSelectedLineSecondaryUomQty(...arguments);
        const line = this.getOrder()?.getSelectedOrderline();
        if (choice && line?.secondary_uom_id) {
            await this.askPieceWeights(line);
        }
        return choice;
    },

    /**
     * "To Weigh With Scale" product: weigh each piece (on the electronic scale
     * of the PoS, or typed) and put the sum as the line weight.
     * Not for refund lines: Odoo only lets their quantity be set in the ticket
     * screen (it would reject the new weight and the pieces would be wrong).
     */
    async askPieceWeights(line) {
        if (!line.product_id.product_tmpl_id.to_weight || line.refunded_orderline_id) {
            return;
        }
        const pieces = Math.max(Math.round(Math.abs(line.secondary_uom_qty)), 1);
        const payload = await this.getPieceWeights(line, pieces);
        if (payload) {
            const result = line.setQuantity(line.qty < 0 ? -payload.total : payload.total);
            if (result !== true) {
                // Same warning as the numpad when Odoo rejects the quantity.
                this.dialog.add(AlertDialog, result);
            }
        }
    },

    async getPieceWeights(line, pieces, weights = []) {
        if (line.isWeighedWithScale) {
            const total = await this.weighPiecesWithScale(line, pieces, weights);
            if (total > 0) {
                return { total: total };
            }
            if (total !== null) {
                return;
            }
        }
        const payload = await makeAwaitable(this.dialog, PieceWeightsPopup, {
            productName: line.getFullProductName(),
            pieces: pieces,
            uomName: line.product_id.uom_id?.name || "",
            weights: weights,
            canWeighWithScale: line.isWeighedWithScale,
        });
        if (payload?.weights) {
            return this.getPieceWeights(line, pieces, payload.weights);
        }
        return payload;
    },

    weighPiecesWithScale(line, pieces, weights) {
        const decimalAccuracy = this.models["decimal.precision"].find(
            (dp) => dp.name === "Product Unit"
        ).digits;
        const overridedValues = {};
        if (line.order_id.pricelist_id) {
            overridedValues.pricelist = line.order_id.pricelist_id;
        }
        if (line.order_id.fiscal_position_id) {
            overridedValues.fiscalPosition = line.order_id.fiscal_position_id;
        }
        const unitPrice = line.product_id.getTaxDetails({ overridedValues }).total_included;
        this.scale.setProduct(line.product_id, decimalAccuracy, unitPrice);
        return new Promise((resolve) => {
            let total;
            this.dialog.add(
                ScaleScreen,
                {
                    pieces: pieces,
                    weights: weights,
                    getPayload: (value) => {
                        total = value;
                    },
                },
                { onClose: () => resolve(total) }
            );
        });
    },
});

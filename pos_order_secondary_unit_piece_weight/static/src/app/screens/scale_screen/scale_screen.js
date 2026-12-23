// Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
// License AGPL-3.0 or later (https://www.gnu.org/licenses/agpl).
import { useState } from "@odoo/owl";
import { ScaleScreen } from "@point_of_sale/app/screens/scale_screen/scale_screen";
import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";

ScaleScreen.props.pieces = { type: Number, optional: true };
ScaleScreen.props.weights = { type: Array, optional: true };

patch(ScaleScreen.prototype, {
    setup() {
        super.setup(...arguments);
        this.pieceState = useState({ current: 1 });
        if (this.props.weights) {
            this.pieceState.current = this.props.weights.length + 1;
        }
    },

    get isLastPiece() {
        return !this.props.pieces || this.pieceState.current === this.props.pieces;
    },

    get pieceLabel() {
        return _t("Piece %(piece)s of %(pieces)s", {
            piece: this.pieceState.current,
            pieces: this.props.pieces,
        });
    },

    previous() {
        this.props.weights.pop();
        this.pieceState.current = this.props.weights.length + 1;
    },

    confirm() {
        if (!this.props.pieces) {
            return super.confirm();
        }
        this.props.weights.push(this.scale.confirmWeight());
        if (this.props.weights.length < this.props.pieces) {
            this.pieceState.current = this.props.weights.length + 1;
            return;
        }
        const total = this.props.weights.reduce((sum, weight) => sum + weight, 0);
        this.props.getPayload(total);
        this.props.close();
    },
});

// Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
// License AGPL-3.0 or later (https://www.gnu.org/licenses/agpl).
import { Component, useState } from "@odoo/owl";
import { Dialog } from "@web/core/dialog/dialog";
import { useHotkey } from "@web/core/hotkeys/hotkey_hook";
import { _t } from "@web/core/l10n/translation";
import { formatFloat } from "@web/core/utils/numbers";
import { useService } from "@web/core/utils/hooks";
import { parseFloat } from "@web/views/fields/parsers";
import { Numpad } from "@point_of_sale/app/components/numpad/numpad";

/**
 * Type the weight of each piece, weighed one by one on a scale that is not
 * connected to the PoS. 0 skips a piece already weighed together with the
 * previous one. A piece already weighed can be weighed again with *Previous*
 * or by clicking it. Resolves with { total } once every piece is done, or
 * with { weights } to go on weighing on the scale.
 */
export class PieceWeightsPopup extends Component {
    static template = "pos_order_secondary_unit_piece_weight.PieceWeightsPopup";
    static components = { Dialog, Numpad };
    static props = {
        productName: String,
        pieces: Number,
        uomName: { type: String, optional: true },
        weights: { type: Array, optional: true },
        canWeighWithScale: { type: Boolean, optional: true },
        getPayload: Function,
        close: Function,
    };
    static defaultProps = { uomName: "", weights: [], canWeighWithScale: false };

    setup() {
        this.numberBuffer = useService("number_buffer");
        this.numberBuffer.use({
            triggerAtInput: ({ buffer }) => (this.state.buffer = buffer),
        });
        useHotkey("enter", () => this.next());
        useHotkey("escape", () => this.props.close());
        // weights: pieces weighed so far (always 1..n); index: piece on screen.
        this.state = useState({
            buffer: "",
            weights: [...this.props.weights],
            index: this.props.weights.length,
        });
    }

    get title() {
        return _t("%s: weight of each piece", this.props.productName);
    }

    /** e.g. "Piece 2 of 3" */
    get pieceLabel() {
        return _t("Piece %(piece)s of %(pieces)s", {
            piece: this.state.index + 1,
            pieces: this.props.pieces,
        });
    }

    /** Weighing again a piece already weighed (not the next one). */
    get isEditing() {
        return this.state.index < this.state.weights.length;
    }

    /** Accepting the weight on screen completes every piece. */
    get isLastPiece() {
        return this.state.weights.length + (this.isEditing ? 0 : 1) >= this.props.pieces;
    }

    /** Typed weight; 0 is allowed (piece weighed with the previous one). */
    get weight() {
        if (`${this.state.buffer ?? ""}`.trim() === "") {
            return NaN;
        }
        try {
            return parseFloat(`${this.state.buffer}`);
        } catch {
            return NaN;
        }
    }

    get total() {
        return this.state.weights.reduce((sum, weight) => sum + weight, 0);
    }

    /** The last piece cannot leave the whole line at 0. */
    get isValid() {
        if (!(this.weight >= 0)) {
            return false;
        }
        const previous = this.isEditing ? this.state.weights[this.state.index] : 0;
        return !this.isLastPiece || this.total - previous + this.weight > 0;
    }

    get totalLabel() {
        return _t("Total: %s", this.formatWeight(this.total));
    }

    formatWeight(value) {
        const number = formatFloat(value, { digits: [69, 3], trailingZeros: false });
        return `${number} ${this.props.uomName}`;
    }

    /** Show a piece already weighed: its weight stays unless another is typed. */
    goTo(index) {
        if (index < 0 || index >= this.state.weights.length) {
            return;
        }
        this.numberBuffer.reset();
        this.state.index = index;
        this.state.buffer = formatFloat(this.state.weights[index], {
            digits: [69, 3],
            trailingZeros: false,
        });
    }

    previous() {
        this.goTo(this.state.index - 1);
    }

    /** Accept the weight on screen and go to the next piece still to weigh. */
    next() {
        if (!this.isValid) {
            return;
        }
        if (this.isEditing) {
            this.state.weights[this.state.index] = this.weight;
        } else {
            this.state.weights.push(this.weight);
        }
        this.numberBuffer.reset();
        this.state.buffer = "";
        this.state.index = this.state.weights.length;
        if (this.state.weights.length >= this.props.pieces) {
            this.props.getPayload({ total: this.total });
            this.props.close();
        }
    }

    weighWithScale() {
        this.props.getPayload({ weights: [...this.state.weights] });
        this.props.close();
    }
}

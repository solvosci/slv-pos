# Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
# License AGPL-3.0 or later (https://www.gnu.org/licenses/agpl).
from odoo import api, fields, models
from odoo.tools import float_compare, float_is_zero, float_round


class PosOrderLine(models.Model):
    _inherit = "pos.order.line"

    # Deliberately NOT based on ``product.secondary.unit.mixin``: in the PoS the
    # weight (qty) is the real, weighed or corrected figure and the number of
    # pieces is entered by the cashier. The mixin would recompute the pieces
    # from the weight on every write (3.1 kg / 1.5 = 2.07 pieces).
    secondary_uom_id = fields.Many2one(
        comodel_name="product.secondary.unit",
        string="Second unit",
        ondelete="restrict",
    )
    secondary_uom_qty = fields.Float(
        string="Secondary Qty",
        digits="Product Unit",
    )

    @api.model
    def _load_pos_data_fields(self, config):
        return super()._load_pos_data_fields(config) + [
            "secondary_uom_id",
            "secondary_uom_qty",
        ]

    def _format_secondary_number(self, value):
        """1.5 -> '1,5' (decimal separator of the user's language, no zeros)."""
        lang = self.env["res.lang"]._get_data(code=self.env.lang or "en_US")
        return f"{value:g}".replace(".", lang.decimal_point or ".")

    def _get_secondary_uom_label(self):
        """Human readable pieces, e.g. '2 Ud de 1,5 kg' (empty if not applicable)."""
        self.ensure_one()
        unit = self.secondary_uom_id
        if not unit or not self.secondary_uom_qty:
            return ""
        qty = float_round(
            abs(self.secondary_uom_qty),
            precision_rounding=unit.uom_id.rounding or 0.01,
        )
        return self.env._(
            "%(qty)s %(unit)s of %(factor)s %(uom)s",
            qty=self._format_secondary_number(qty),
            unit=unit.name,
            factor=self._format_secondary_number(unit.factor),
            uom=self.product_uom_id.name or self.product_id.uom_id.name or "",
        )

    def _get_refund_secondary_uom_qty(self, refund_qty):
        """Pieces (positive) given back when refunding ``refund_qty`` (positive,
        primary unit). Refunding all the qty still to refund gives back exactly
        the pieces still to refund (also after previous partial refunds); a
        partial refund is estimated in whole pieces. Same rule as
        ``getRefundSecondaryQty`` in the PoS.
        NB: every UoM rounds to "Product Unit" (0.01) in Odoo 19, so the UoM
        rounding must not be used for pieces (2 x 2.3 / 3 = 1.53).
        """
        self.ensure_one()
        sold_pieces = abs(self.secondary_uom_qty)
        digits = self.env["decimal.precision"].precision_get("Product Unit")
        if not sold_pieces or float_is_zero(refund_qty, precision_digits=digits):
            return 0.0
        refunds = self.refund_orderline_ids.filtered(
            lambda line: line.order_id.state != "cancel"
        )
        remaining_pieces = max(
            sold_pieces - sum(abs(q) for q in refunds.mapped("secondary_uom_qty")), 0.0
        )
        remaining_qty = abs(self.qty) - sum(abs(q) for q in refunds.mapped("qty"))
        if (
            not self.qty
            or float_compare(refund_qty, remaining_qty, precision_digits=digits) >= 0
        ):
            return remaining_pieces
        estimate = max(
            float_round(sold_pieces * refund_qty / abs(self.qty), precision_digits=0),
            1.0,
        )
        return min(estimate, remaining_pieces) if remaining_pieces else estimate

    def _prepare_refund_data(self, refund_order, PosPackOperationLot):
        vals = super()._prepare_refund_data(refund_order, PosPackOperationLot)
        if self.secondary_uom_id:
            vals["secondary_uom_id"] = self.secondary_uom_id.id
            vals["secondary_uom_qty"] = -self._get_refund_secondary_uom_qty(
                abs(vals.get("qty", 0.0))
            )
        return vals


class PosOrder(models.Model):
    _inherit = "pos.order"

    def _get_invoice_lines_values(self, line_values, pos_line, move_type):
        vals = super()._get_invoice_lines_values(line_values, pos_line, move_type)
        label = pos_line._get_secondary_uom_label()
        if label and vals.get("display_type") != "line_section":
            vals["name"] = f"{vals.get('name') or ''}\n({label})".strip()
        return vals

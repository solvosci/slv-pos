# Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
# License LGPL-3.0 or later (https://www.gnu.org/licenses/lgpl).
from odoo import api, fields, models


class ResConfigSettings(models.TransientModel):
    _inherit = "res.config.settings"

    pos_iface_scale_webusb = fields.Boolean(
        related="pos_config_id.iface_scale_webusb", readonly=False
    )

    @api.depends("pos_is_posbox", "pos_iface_scale_webusb", "pos_config_id")
    def _compute_pos_iface_electronic_scale(self):
        super()._compute_pos_iface_electronic_scale()
        for res_config in self:
            if res_config.pos_iface_scale_webusb:
                res_config.pos_iface_electronic_scale = True

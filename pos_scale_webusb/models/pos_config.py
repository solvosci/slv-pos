# Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
# License LGPL-3.0 or later (https://www.gnu.org/licenses/lgpl).
from odoo import fields, models


class PosConfig(models.Model):
    _inherit = "pos.config"

    iface_scale_webusb = fields.Boolean(
        string="USB Scale",
        help="Weigh with a scale connected by USB to the device that runs "
        "the Point of Sale, without an IoT Box.",
    )

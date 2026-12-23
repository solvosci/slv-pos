# Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
# License AGPL-3.0 or later (https://www.gnu.org/licenses/agpl).
{
    "name": "POS Order Secondary Unit Piece Weight",
    "summary": "Weigh each piece separately in the Point of Sale and "
    "add up the weights in the same line",
    "version": "19.0.1.0.0",
    "development_status": "Beta",
    "category": "Sales/Point of Sale",
    "website": "https://github.com/solvosci/slv-pos",
    "author": "Solvos, Odoo Community Association (OCA)",
    "license": "AGPL-3",
    "installable": True,
    "depends": ["pos_order_secondary_unit"],
    "assets": {
        "point_of_sale._assets_pos": [
            "pos_order_secondary_unit_piece_weight/static/src/**/*",
        ],
    },
}

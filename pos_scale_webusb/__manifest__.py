# Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
# License LGPL-3.0 or later (https://www.gnu.org/licenses/lgpl).
{
    "name": "POS Scale WebUSB",
    "summary": "Weigh in the Point of Sale with a USB scale read from the "
    "browser, without an IoT Box",
    "version": "19.0.1.0.0",
    "category": "Sales/Point of Sale",
    "website": "https://github.com/solvosci/slv-pos",
    "author": "Solvos",
    "license": "LGPL-3",
    "application": False,
    "installable": True,
    "depends": ["point_of_sale"],
    "data": ["views/res_config_settings_views.xml"],
    "assets": {
        "point_of_sale._assets_pos": [
            "pos_scale_webusb/static/src/**/*",
        ],
    },
}

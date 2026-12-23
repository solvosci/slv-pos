// Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
// License AGPL-3.0 or later (https://www.gnu.org/licenses/agpl).
import { ProductTemplate } from "@point_of_sale/app/models/product_template";
import { patch } from "@web/core/utils/patch";

patch(ProductTemplate.prototype, {
    get isScaleAvailable() {
        if (this.backLink("<-product.secondary.unit.product_tmpl_id").length) {
            return false;
        }
        return super.isScaleAvailable;
    },
});

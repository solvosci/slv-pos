// Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
// License LGPL-3.0 or later (https://www.gnu.org/licenses/lgpl).
import { ScaleScreen } from "@point_of_sale/app/screens/scale_screen/scale_screen";
import { patch } from "@web/core/utils/patch";

patch(ScaleScreen.prototype, {
    weighByHand() {
        this.props.getPayload(null);
        this.props.close();
    },
});

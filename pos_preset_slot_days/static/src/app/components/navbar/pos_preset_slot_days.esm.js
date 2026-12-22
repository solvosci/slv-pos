import { Navbar } from "@point_of_sale/app/components/navbar/navbar";
import { patch } from "@web/core/utils/patch";

patch(Navbar.prototype, {
    getOrderTabs() {
        const currentId = this.pos.getOrder()?.id;
        return super.getOrderTabs().filter((order) => !order.preset_time || order.id === currentId);
    },
});

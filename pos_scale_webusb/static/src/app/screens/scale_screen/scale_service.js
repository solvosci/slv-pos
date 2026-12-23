// Copyright 2026 Solvos Consultoría Informática, S.L. (<https://www.solvos.es>)
// License LGPL-3.0 or later (https://www.gnu.org/licenses/lgpl).
import { PosScaleService } from "@point_of_sale/app/screens/scale_screen/scale_service";
import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";

const CDC_CONTROL_CLASS = 2;
const CDC_DATA_CLASS = 10;
const SET_LINE_CODING = 0x20;
const SET_CONTROL_LINE_STATE = 0x22;
const LINE_CODING_9600_8N1 = new Uint8Array([0x80, 0x25, 0x00, 0x00, 0x00, 0x00, 0x08]);
const WEIGHT_REQUEST = "98000001\r\n";
const ANSWER_LENGTH = 18;
const ANSWER_TIMEOUT_MS = 2000;

patch(PosScaleService.prototype, {
    setup() {
        super.setup(...arguments);
        this.usbScaleMissing = false;
    },

    get isUsbScale() {
        return Boolean(this.env.services.pos.config.iface_scale_webusb);
    },

    _checkScaleIsConnected() {
        if (!this.isUsbScale) {
            return super._checkScaleIsConnected();
        }
        if (!navigator.usb) {
            throw new Error(
                _t("This browser cannot use USB devices: open the Point of Sale in Chrome.")
            );
        }
    },

    async _getWeightFromScale() {
        if (!this.isUsbScale) {
            return super._getWeightFromScale();
        }
        const devices = await navigator.usb.getDevices();
        if (!devices.length) {
            this.usbScaleMissing = true;
            return 0;
        }
        this.usbScaleMissing = false;
        const device = devices[0];
        try {
            if (!device.opened) {
                await this.openUsbScale(device);
            }
            return await this.readUsbScale(device);
        } catch (error) {
            if (device.opened) {
                await device.close();
            }
            throw new Error(_t("Cannot read the USB scale: %s", error.message));
        }
    },

    async connectUsbScale() {
        try {
            await navigator.usb.requestDevice({ filters: [{ classCode: CDC_DATA_CLASS }] });
        } catch {
            return;
        }
        this.usbScaleMissing = false;
    },

    getUsbInterface(device, interfaceClass) {
        return device.configuration.interfaces.find(
            (usbInterface) => usbInterface.alternate.interfaceClass === interfaceClass
        );
    },

    async openUsbScale(device) {
        await device.open();
        if (!device.configuration) {
            await device.selectConfiguration(1);
        }
        const controlInterface = this.getUsbInterface(device, CDC_CONTROL_CLASS);
        const dataInterface = this.getUsbInterface(device, CDC_DATA_CLASS);
        await device.claimInterface(controlInterface.interfaceNumber);
        await device.claimInterface(dataInterface.interfaceNumber);
        await device.controlTransferOut(
            {
                requestType: "class",
                recipient: "interface",
                request: SET_LINE_CODING,
                value: 0,
                index: controlInterface.interfaceNumber,
            },
            LINE_CODING_9600_8N1
        );
        await device.controlTransferOut({
            requestType: "class",
            recipient: "interface",
            request: SET_CONTROL_LINE_STATE,
            value: 3,
            index: controlInterface.interfaceNumber,
        });
    },

    async readUsbScale(device) {
        const dataInterface = this.getUsbInterface(device, CDC_DATA_CLASS);
        const endpoints = dataInterface.alternate.endpoints;
        const endpointIn = endpoints.find((endpoint) => endpoint.direction === "in");
        const endpointOut = endpoints.find((endpoint) => endpoint.direction === "out");
        const request = new TextEncoder().encode(WEIGHT_REQUEST);
        await device.transferOut(endpointOut.endpointNumber, request);
        const timeout = new Promise((resolve, reject) => {
            setTimeout(() => reject(new Error(_t("the scale does not answer"))), ANSWER_TIMEOUT_MS);
        });
        const answer = await Promise.race([this.readUsbAnswer(device, endpointIn), timeout]);
        return this.parseTisaAnswer(answer);
    },

    async readUsbAnswer(device, endpoint) {
        const bytes = [];
        while (bytes.length < ANSWER_LENGTH) {
            const result = await device.transferIn(endpoint.endpointNumber, endpoint.packetSize);
            for (let index = 0; index < result.data.byteLength; index++) {
                bytes.push(result.data.getUint8(index));
            }
        }
        return bytes;
    },

    parseTisaAnswer(bytes) {
        const frame = bytes
            .slice(0, 16)
            .map((byte) => String.fromCharCode(byte))
            .join("");
        let checksum = 0;
        for (let index = 0; index < 15; index++) {
            checksum = checksum ^ bytes[index];
        }
        if (!frame.startsWith("99") || checksum !== bytes[15]) {
            throw new Error(_t("unexpected answer %s", frame));
        }
        if (frame[2] !== "0") {
            return 0;
        }
        return parseInt(frame.slice(3, 8), 10) / 1000;
    },
});

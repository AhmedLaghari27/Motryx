# Experimental Honda Civic CVT fluid temperature

This opt-in Live Data card uses a provisional Honda definition; it is not a confirmed Pakistan-spec 2023 Civic Oriel measurement. It is separate from standard Mode 01 sensors and is not recorded or presented as verified telemetry.

Source: https://github.com/OBDb/Honda-Civic/blob/main/signalsets/v3/default.json
Parameter: CIVIC_CVTF_T, DID 2301, transmission address DA1E, response 1E.
The source explicitly describes the field placement as inferred from position and range, not confirmed against a standard reading. Definition consulted December 8, 2026.

Attribution: OBDb contributors / Clutch Engineering. The referenced definition is CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). The adapted definition in src/core/obd/honda/cvt.ts retains that attribution and license. The source's shipping notice requests contacting support@clutch.engineering before launching a product with its data.

Request CAN ID: 18DA1EF1. Expected response: 18DAF11E.
Request bytes: 22 23 01. Response prefix: 62 23 01.
Candidate temperature: data byte 26 after the response prefix, minus 40 degrees Celsius.

Only existing 29-bit ISO 15765 connections (protocol 7 or 9) are used. No protocol switching or write-to-ECU commands are performed. Requests run under the adapter's exclusive queue lock; the standard functional header and headers-off mode are restored before other commands resume. Restoration failure disposes the client and disconnects. The UI refreshes every 30 seconds while focused and enabled, stops on errors, and discards readings on tab exit/disconnect.

Validation still needed: compare simultaneous readings from this vehicle with Honda HDS or another verified scanner across several fluid temperatures. A plausible response or a passing software test alone does not verify the field's meaning.

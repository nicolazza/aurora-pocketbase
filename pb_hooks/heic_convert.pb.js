/// <reference path="../pb_data/types.d.ts" />

// ─── HEIC/HEIF → JPEG auto-conversion ──────────────────────────────
// Fires after any pm_card_attachments or photos record is created.
// Uses require() inside each handler for goja isolation.
//
// Prerequisites: apt install libheif-examples
// ────────────────────────────────────────────────────────────────────

// pm_card_attachments (PM uploads, Trello imports, WhatsApp)
onRecordAfterCreateRequest((e) => {
    if (!e.record) return
    try {
        var lib = require(__hooks + "/heic_lib.js")
        var col = $app.dao().findCollectionByNameOrId("pm_card_attachments")
        lib.convertHeicToJpeg($app, e.record, col)
    } catch (err) {
        $app.logger().error("HEIC hook error (pm_card_attachments)", "error", "" + err)
    }
}, "pm_card_attachments")

// photos (GM photo uploads)
onRecordAfterCreateRequest((e) => {
    if (!e.record) return
    try {
        var lib = require(__hooks + "/heic_lib.js")
        var col = $app.dao().findCollectionByNameOrId("photos")
        lib.convertHeicToJpeg($app, e.record, col)
    } catch (err) {
        $app.logger().error("HEIC hook error (photos)", "error", "" + err)
    }
}, "photos")

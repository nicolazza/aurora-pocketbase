/// <reference path="../pb_data/types.d.ts" />

// ─── WhatsApp Bridge (PocketBase v0.22 hook) ─────────────────────────
// Whapi.cloud gateway for WhatsApp group integration.
// All helpers loaded via require() inside each handler (goja isolation).
// ──────────────────────────────────────────────────────────────────────

// Echo prevention: from_me flag (webhook) + whatsapp_from field (outgoing hook)

// ── POST /api/whatsapp/create-group ─────────────────────────────────

routerAdd("POST", "/api/whatsapp/create-group", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord) throw new UnauthorizedError("Authentication required")

    var lib = require(__hooks + "/whatsapp_lib.js")
    var config = lib.getWhapiConfig()
    if (!config) throw new BadRequestError("WhatsApp integration is not configured. Set the API token in PM Settings.")

    var body = $apis.requestInfo(c).data
    var threadId = body.threadId
    var participants = body.participants
    var groupName = body.groupName

    if (!threadId || !participants || !groupName) throw new BadRequestError("threadId, participants, and groupName are required")

    var phones = []
    for (var i = 0; i < participants.length; i++) {
        var phone = ("" + participants[i].phone).replace(/[^0-9+]/g, "")
        if (phone.charAt(0) === "+") phone = phone.substring(1)
        if (phone) phones.push(phone)
    }
    if (phones.length === 0) throw new BadRequestError("At least one participant with a valid phone number is required")

    var groupResult = lib.whapiRequest(config.token, "POST", "/groups", {
        subject: groupName,
        participants: phones
    })
    if (!groupResult || !groupResult.group_id) throw new BadRequestError("Failed to create WhatsApp group. Check your Whapi configuration.")

    var groupId = groupResult.group_id

    var thread = $app.dao().findRecordById("pm_threads", threadId)
    thread.set("whatsapp_group_id", groupId)
    $app.dao().saveRecord(thread)

    // Also save group ID on the tier record (if this thread is linked to a GM tier)
    var gmTier = "" + (thread.get("gm_tier") || "")
    if (gmTier) {
        try {
            var tierForGroup = $app.dao().findRecordById("tiers", gmTier)
            tierForGroup.set("whatsapp_group_id", groupId)
            $app.dao().saveRecord(tierForGroup)
        } catch (e) {
            $app.logger().error("WhatsApp: failed to save group ID on tier", "tier", gmTier, "error", "" + e)
        }
    }

    try {
        var projectTitle = "", stepLevel = "", intervention = ""
        if (gmTier) {
            try {
                var tierRec = $app.dao().findRecordById("tiers", gmTier)
                stepLevel = "" + (tierRec.get("level") || "")
                intervention = "" + (tierRec.get("intervention") || "")
                var projId = "" + (tierRec.get("project") || "")
                if (projId) {
                    var projRec = $app.dao().findRecordById("projects", projId)
                    projectTitle = "" + (projRec.get("title") || "")
                }
            } catch (e) {}
        }
        var records = $app.dao().findRecordsByFilter("pm_settings", "1=1", "", 1, 0)
        var tpl = "Welcome! This group has been created for project '{project}', step {step}.\nIntervention: {intervention}"
        if (records && records.length > 0) {
            var val = "" + (records[0].get("wa_tpl_group_created") || "")
            if (val) tpl = val
        }
        var msg = tpl.replace(/\{project\}/g, projectTitle).replace(/\{step\}/g, stepLevel).replace(/\{intervention\}/g, intervention)
        if (msg) lib.whapiRequest(config.token, "POST", "/messages/text", { to: groupId, body: msg })
    } catch (e) {
        $app.logger().error("WhatsApp welcome message failed", "error", "" + e)
    }

    return c.json(200, { groupId: groupId })
})

// ── POST /api/whatsapp/manage-group ─────────────────────────────────

routerAdd("POST", "/api/whatsapp/manage-group", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord) throw new UnauthorizedError("Authentication required")

    var lib = require(__hooks + "/whatsapp_lib.js")
    var config = lib.getWhapiConfig()
    if (!config) throw new BadRequestError("WhatsApp integration is not configured.")

    var body = $apis.requestInfo(c).data
    var threadId = body.threadId
    var action = body.action
    var participants = body.participants

    if (!threadId || !action || !participants) throw new BadRequestError("threadId, action, and participants are required")

    var thread = $app.dao().findRecordById("pm_threads", threadId)
    var groupId = "" + (thread.get("whatsapp_group_id") || "")
    if (!groupId) throw new BadRequestError("This thread is not linked to a WhatsApp group")

    var phones = []
    for (var i = 0; i < participants.length; i++) {
        var phone = ("" + participants[i].phone).replace(/[^0-9+]/g, "")
        if (phone.charAt(0) === "+") phone = phone.substring(1)
        if (phone) phones.push(phone)
    }
    if (phones.length === 0) throw new BadRequestError("No valid phone numbers provided")

    var result = lib.whapiRequest(config.token, "PATCH", "/groups/" + groupId + "/participants", {
        participants: phones, action: action
    })
    if (!result) throw new BadRequestError("Failed to " + action + " participants")

    return c.json(200, { success: true })
})

// ── GET /api/whatsapp/group-info ─────────────────────────────────────

routerAdd("GET", "/api/whatsapp/group-info", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord) throw new UnauthorizedError("Authentication required")

    var lib = require(__hooks + "/whatsapp_lib.js")
    var config = lib.getWhapiConfig()
    if (!config) throw new BadRequestError("WhatsApp integration is not configured.")

    var threadId = c.queryParam("threadId")
    if (!threadId) throw new BadRequestError("threadId query parameter is required")

    var thread = $app.dao().findRecordById("pm_threads", threadId)
    var groupId = "" + (thread.get("whatsapp_group_id") || "")
    if (!groupId) throw new BadRequestError("This thread is not linked to a WhatsApp group")

    var result = lib.whapiRequest(config.token, "GET", "/groups/" + groupId, null)
    if (!result) throw new BadRequestError("Failed to fetch group info from WhatsApp")

    var participants = []
    var rawP = result.participants || []
    for (var i = 0; i < rawP.length; i++) {
        participants.push({
            phone: "" + (rawP[i].id || "").replace(/@.*$/, ""),
            name: "" + (rawP[i].name || rawP[i].pushname || ""),
            isAdmin: !!(rawP[i].admin || rawP[i].superadmin)
        })
    }

    return c.json(200, { groupId: groupId, subject: "" + (result.subject || ""), participants: participants })
})

// ── POST /api/whatsapp/check-status ─────────────────────────────────

routerAdd("POST", "/api/whatsapp/check-status", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord) throw new UnauthorizedError("Authentication required")

    try {
        var lib = require(__hooks + "/whatsapp_lib.js")
        var config = lib.getWhapiConfig()
        if (!config) return c.json(200, { connected: false, reason: "not_configured", debug: "no config found" })

        var result = lib.whapiRequest(config.token, "GET", "/settings", null)
        return c.json(200, { connected: !!result, debug: result ? "ok" : "whapiRequest returned null", tokenLen: config.token.length })
    } catch (err) {
        return c.json(200, { connected: false, debug: "error: " + (err.message || err), stack: "" + err })
    }
})

// ── GET /api/whatsapp/webhook (verification/health check) ───────────

routerAdd("GET", "/api/whatsapp/webhook", (c) => {
    return c.json(200, { status: "ok" })
})

// ── POST /api/whatsapp/webhook ──────────────────────────────────────

routerAdd("POST", "/api/whatsapp/webhook", (c) => {
    try {
        var body = $apis.requestInfo(c).data
        if (!body) return c.json(200, { status: "ok" })

        if (body.messages && Array.isArray(body.messages)) {
            var lib = require(__hooks + "/whatsapp_lib.js")
            var config = lib.getWhapiConfig()
            if (!config || !config.systemUserId) return c.json(200, { status: "ok" })

            for (var i = 0; i < body.messages.length; i++) {
                try {
                    var msg = body.messages[i]
                    if (msg.from_me) continue

                    var chatId = "" + (msg.chat_id || "")
                    if (!chatId) continue

                    var threads = []
                    try {
                        threads = $app.dao().findRecordsByFilter("pm_threads", 'whatsapp_group_id = "' + chatId + '"', "", 1, 0)
                    } catch (e) { continue }
                    if (!threads || threads.length === 0) continue

                    var thread = threads[0]
                    var threadId = thread.getId()

                    var fromName = "" + (msg.from_name || "")
                    var fromNumber = "" + (msg.from || "")
                    var senderDisplay = fromName || fromNumber

                    var content = "", mediaUrl = "", mediaType = ""

                    // Helper: resolve media URL from link field or fetch via /media/{id}
                    var resolveMediaUrl = function(mediaObj) {
                        if (!mediaObj) return ""
                        var url = "" + (mediaObj.link || "")
                        if (url) return url
                        var mediaId = "" + (mediaObj.id || "")
                        if (mediaId) {
                            try {
                                var mediaResult = lib.whapiRequest(config.token, "GET", "/media/" + mediaId, null)
                                if (mediaResult && mediaResult.link) return "" + mediaResult.link
                            } catch (ex) {
                                $app.logger().warn("WA webhook: media fetch failed", "mediaId", mediaId, "error", "" + ex)
                            }
                        }
                        return ""
                    }

                    if (msg.type === "text" && msg.text) {
                        content = "<p>" + ("" + (msg.text.body || "")).replace(/\n/g, "<br>") + "</p>"
                    } else if (msg.type === "image" && msg.image) {
                        content = msg.image.caption ? "<p>" + ("" + msg.image.caption).replace(/\n/g, "<br>") + "</p>" : "<p></p>"
                        mediaUrl = resolveMediaUrl(msg.image)
                        mediaType = "image"
                    } else if (msg.type === "video" && msg.video) {
                        content = msg.video.caption ? "<p>" + ("" + msg.video.caption).replace(/\n/g, "<br>") + "</p>" : "<p>[Video]</p>"
                        mediaUrl = resolveMediaUrl(msg.video)
                        mediaType = "video"
                    } else if (msg.type === "document" && msg.document) {
                        content = "<p>[Document: " + (msg.document.filename || "file") + "]</p>"
                        mediaUrl = resolveMediaUrl(msg.document)
                        mediaType = "document"
                    } else if (msg.type === "audio" || msg.type === "ptt" || msg.type === "voice") {
                        content = "<p>[Voice message]</p>"
                        var audioData = msg.voice || msg.audio || msg.ptt
                        mediaUrl = resolveMediaUrl(audioData)
                        mediaType = "audio"
                    } else {
                        content = "<p>[" + (msg.type || "unknown") + " message]</p>"
                    }

                    var cardId = "" + (thread.get("card") || "")
                    var gmTier = "" + (thread.get("gm_tier") || "")

                    var commentCol = $app.dao().findCollectionByNameOrId("pm_card_comments")
                    var comment = new Record(commentCol)
                    var formData = {
                        "user": config.systemUserId,
                        "content": content,
                        "thread": threadId,
                        "whatsapp_from": senderDisplay
                    }
                    if (gmTier) formData["gm_tier"] = gmTier
                    else if (cardId) formData["card"] = cardId

                    var form = new RecordUpsertForm($app, comment)
                    form.loadData(formData)
                    form.submit()

                    if (mediaUrl) {
                        try {
                            var updatedContent = "" + (comment.get("content") || "")
                            if (mediaType === "image") {
                                updatedContent += '<p><a href="' + mediaUrl + '" target="_blank" data-wa-image="true"><img src="' + mediaUrl + '" alt="WhatsApp image" /></a></p>'
                            } else if (mediaType === "video") {
                                updatedContent += '<p><video src="' + mediaUrl + '" controls playsinline preload="metadata"></video></p>'
                            } else if (mediaType === "audio") {
                                updatedContent += '<p><audio src="' + mediaUrl + '" controls preload="metadata"></audio></p>'
                            } else {
                                updatedContent += '<p><a href="' + mediaUrl + '" target="_blank">📎 ' + (mediaType || "file") + '</a></p>'
                            }
                            comment.set("content", updatedContent)
                            var updateForm = new RecordUpsertForm($app, comment)
                            updateForm.loadData({ "content": updatedContent })
                            updateForm.submit()
                        } catch (mediaErr) {
                            $app.logger().error("WA webhook: media update failed", "error", "" + mediaErr, "mediaUrl", mediaUrl, "commentId", comment.getId())
                        }
                    }

                    try {
                        thread.set("lastReplyAt", new Date().toISOString())
                        $app.dao().saveRecord(thread)
                    } catch (e) {}
                } catch (msgErr) {
                    $app.logger().error("WhatsApp webhook message processing error", "error", "" + msgErr)
                }
            }
        }

        return c.json(200, { status: "ok" })
    } catch (outerErr) {
        $app.logger().error("WhatsApp webhook error", "error", "" + outerErr)
        return c.json(200, { status: "ok" })
    }
})

// ── Event Hook: Auto-send PM comments to WhatsApp ──────────────────

onRecordAfterCreateRequest((e) => {
    var record = e.record
    if (!record) return

    var threadId = "" + (record.get("thread") || "")
    if (!threadId) return

    var waFrom = "" + (record.get("whatsapp_from") || "")
    if (waFrom) return

    var thread = null
    try { thread = $app.dao().findRecordById("pm_threads", threadId) } catch (e) { return }

    var groupId = "" + (thread.get("whatsapp_group_id") || "")
    if (!groupId) return

    var lib = require(__hooks + "/whatsapp_lib.js")
    var config = lib.getWhapiConfig()
    if (!config) return

    var authorName = "PM User"
    var userId = "" + (record.get("user") || "")
    if (userId) {
        try {
            var user = $app.dao().findRecordById("users", userId)
            authorName = "" + (user.get("name") || user.get("email") || "PM User")
        } catch (e) {}
    }

    var content = lib.stripHtml("" + (record.get("content") || ""))
    if (!content) return

    var waMessage = "*[" + authorName + "]* " + content
    lib.whapiRequest(config.token, "POST", "/messages/text", { to: groupId, body: waMessage })

}, "pm_card_comments")

// ── Event Hook: Forward PM attachments to WhatsApp ──────────────────

onRecordAfterCreateRequest((e) => {
    var record = e.record
    if (!record) return

    var commentId = "" + (record.get("comment") || "")
    if (!commentId) return

    var comment = null
    try { comment = $app.dao().findRecordById("pm_card_comments", commentId) } catch (ex) { return }

    var waFrom = "" + (comment.get("whatsapp_from") || "")
    if (waFrom) return

    var threadId = "" + (comment.get("thread") || "")
    if (!threadId) return

    var thread = null
    try { thread = $app.dao().findRecordById("pm_threads", threadId) } catch (ex) { return }

    var groupId = "" + (thread.get("whatsapp_group_id") || "")
    if (!groupId) return

    var lib = require(__hooks + "/whatsapp_lib.js")
    var config = lib.getWhapiConfig()
    if (!config) return

    var authorName = "PM User"
    var userId = "" + (comment.get("user") || "")
    if (userId) {
        try {
            var user = $app.dao().findRecordById("users", userId)
            authorName = "" + (user.get("name") || user.get("email") || "PM User")
        } catch (ex) {}
    }

    var filename = "" + (record.get("file") || "")
    if (!filename) return

    var col = $app.dao().findCollectionByNameOrId("pm_card_attachments")
    var appUrl = "" + ($app.settings().meta.appUrl || "")
    if (appUrl === "http://127.0.0.1:8090" || appUrl === "http://localhost:8090") {
        appUrl = "https://your-domain.com"
    }
    var fileUrl = appUrl + "/api/files/" + col.getId() + "/" + record.getId() + "/" + filename
    var attName = "" + (record.get("name") || filename)
    var lower = attName.toLowerCase()

    try {
        if (lower.match(/\.(jpg|jpeg|png|webp|gif|heic|heif)$/)) {
            lib.whapiRequest(config.token, "POST", "/messages/image", { to: groupId, media: fileUrl, caption: "*[" + authorName + "]*" })
        } else if (lower.match(/\.(mp4|mov|avi|webm)$/)) {
            lib.whapiRequest(config.token, "POST", "/messages/video", { to: groupId, media: fileUrl, caption: "*[" + authorName + "]*" })
        } else {
            lib.whapiRequest(config.token, "POST", "/messages/document", { to: groupId, media: fileUrl, filename: attName })
        }
    } catch (sendErr) {
        $app.logger().error("WhatsApp attachment forward failed", "error", "" + sendErr, "fileUrl", fileUrl)
    }

}, "pm_card_attachments")

// ── Event Hook: Send step notification to WhatsApp group on tier status change ──

onRecordAfterUpdateRequest((e) => {
    var record = e.record
    if (!record) return

    var newStatus = "" + (record.get("status") || "")
    if (newStatus !== "in_progress" && newStatus !== "completed") return

    // Only fire when status actually changed (not on other tier field updates)
    var oldRecord = record.originalCopy()
    var oldStatus = oldRecord ? ("" + (oldRecord.get("status") || "")) : ""
    if (oldStatus === newStatus) return

    var lib = require(__hooks + "/whatsapp_lib.js")
    var config = lib.getWhapiConfig()
    if (!config) return

    var tierId = record.getId()
    var projId = "" + (record.get("project") || "")
    if (!projId) return

    var project = null
    try { project = $app.dao().findRecordById("projects", projId) } catch (ex) { return }

    var projectTitle = "" + (project.get("title") || "")
    var stepLevel = "" + (record.get("level") || "")
    var intervention = "" + (record.get("intervention") || "")

    // Build notification message from template
    var tplField = newStatus === "in_progress" ? "wa_tpl_step_started" : "wa_tpl_step_completed"
    var fallback = newStatus === "in_progress"
        ? "Hello! Step {step} for project '{project}' has started.\nIntervention: {intervention}"
        : "Hello! Step {step} for project '{project}' has been completed.\nIntervention: {intervention}"

    var settingsRecords = $app.dao().findRecordsByFilter("pm_settings", "1=1", "", 1, 0)
    var tpl = fallback
    if (settingsRecords && settingsRecords.length > 0) {
        var val = "" + (settingsRecords[0].get(tplField) || "")
        if (val) tpl = val
    }
    var msg = tpl.replace(/\{project\}/g, projectTitle).replace(/\{step\}/g, stepLevel).replace(/\{intervention\}/g, intervention)
    if (!msg) return

    var groupId = "" + (record.get("whatsapp_group_id") || "")

    // If no group exists yet, auto-create one with project contacts
    if (!groupId) {
        var contactsRaw = "" + (project.get("contacts") || "")
        var contacts = []
        if (contactsRaw) {
            try { contacts = JSON.parse(contactsRaw) } catch (ex) { contacts = [] }
        }
        if (!Array.isArray(contacts)) contacts = []

        var phones = []
        if (contacts && contacts.length > 0) {
            for (var i = 0; i < contacts.length; i++) {
                var phone = "" + (contacts[i].phone || "")
                phone = phone.replace(/[^0-9+]/g, "")
                if (phone.charAt(0) === "+") phone = phone.substring(1)
                if (phone) phones.push(phone)
            }
        }
        if (phones.length === 0) return

        var groupName = "Step " + stepLevel + " - " + projectTitle
        var groupResult = null
        try {
            groupResult = lib.whapiRequest(config.token, "POST", "/groups", {
                subject: groupName,
                participants: phones
            })
        } catch (createErr) {
            $app.logger().error("WhatsApp auto-create group failed", "tier", tierId, "error", "" + createErr)
            return
        }
        if (!groupResult || !groupResult.group_id) return

        groupId = groupResult.group_id

        // Save group ID on the tier
        try {
            record.set("whatsapp_group_id", groupId)
            $app.dao().saveRecord(record)
        } catch (saveErr) {
            $app.logger().error("WhatsApp: failed to save group ID on tier", "tier", tierId, "error", "" + saveErr)
        }

        // Create a dedicated WhatsApp thread for this tier
        try {
            var threadCol = $app.dao().findCollectionByNameOrId("pm_threads")
            var waThread = new Record(threadCol)
            waThread.set("gm_tier", tierId)
            waThread.set("user", config.systemUserId)
            waThread.set("title", groupName)
            waThread.set("whatsapp_group_id", groupId)
            waThread.set("lastReplyAt", new Date().toISOString())
            $app.dao().saveRecord(waThread)
        } catch (threadErr) {
            $app.logger().error("WhatsApp: failed to create thread for auto-created group", "tier", tierId, "error", "" + threadErr)
        }

        // Send welcome message
        try {
            var welcomeTpl = "Welcome! This group has been created for project '{project}', step {step}.\nIntervention: {intervention}"
            if (settingsRecords && settingsRecords.length > 0) {
                var welcomeVal = "" + (settingsRecords[0].get("wa_tpl_group_created") || "")
                if (welcomeVal) welcomeTpl = welcomeVal
            }
            var welcomeMsg = welcomeTpl.replace(/\{project\}/g, projectTitle).replace(/\{step\}/g, stepLevel).replace(/\{intervention\}/g, intervention)
            if (welcomeMsg) lib.whapiRequest(config.token, "POST", "/messages/text", { to: groupId, body: welcomeMsg })
        } catch (welcomeErr) {}
    }

    // Send the step notification to the group
    try {
        lib.whapiRequest(config.token, "POST", "/messages/text", { to: groupId, body: msg })
    } catch (sendErr) {
        $app.logger().error("WhatsApp group notify failed", "group", groupId, "tier", tierId, "error", "" + sendErr)
    }

}, "tiers")

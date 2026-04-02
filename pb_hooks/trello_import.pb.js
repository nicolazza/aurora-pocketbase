/// <reference path="../pb_data/types.d.ts" />

// ─── Trello Import (PocketBase hooks) ────────────────────────────────
// GET  /api/trello/lists   — fetch lists + card counts from a Trello board
// POST /api/trello/import  — import a Trello list into a PM board+list
// Auth: admin only
// ─────────────────────────────────────────────────────────────────────

// trelloGet loaded via require() inside each handler (goja hook isolation)

// ─── GET /api/trello/boards ──────────────────────────────────────────

routerAdd("GET", "/api/trello/boards", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord || authRecord.getString("role") !== "admin") {
        return c.json(403, { debug: "not admin or not authenticated", hasAuth: !!authRecord })
    }

    var key = c.queryParam("key") || ""
    var token = c.queryParam("token") || ""

    if (!key || !token) {
        return c.json(400, { debug: "missing key or token", keyLen: key.length, tokenLen: token.length })
    }

    var lib = require(__hooks + "/trello_lib.js")
    var boards = lib.trelloGet("/members/me/boards", key, token, "fields=id,name,url,shortUrl")

    var result = []
    for (var i = 0; i < boards.length; i++) {
        result.push({
            id: boards[i].id,
            name: boards[i].name,
            url: boards[i].url || boards[i].shortUrl || ""
        })
    }
    return c.json(200, { boards: result })
})

// ─── GET /api/trello/lists ───────────────────────────────────────────

routerAdd("GET", "/api/trello/lists", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord || authRecord.getString("role") !== "admin") {
        throw new ForbiddenError("Admin only")
    }

    var key = c.queryParam("key") || ""
    var token = c.queryParam("token") || ""
    var boardId = c.queryParam("boardId") || ""

    if (!key || !token || !boardId) {
        throw new BadRequestError("key, token, and boardId are required")
    }

    var lib = require(__hooks + "/trello_lib.js")
    var lists = lib.trelloGet("/boards/" + boardId + "/lists", key, token, "filter=all&fields=id,name,pos")

    var result = []
    for (var i = 0; i < lists.length; i++) {
        var cards = lib.trelloGet("/lists/" + lists[i].id + "/cards", key, token, "fields=id")
        result.push({
            id: lists[i].id,
            name: lists[i].name,
            cardCount: cards.length
        })
    }

    return c.json(200, { lists: result })
})

// ─── POST /api/trello/import ─────────────────────────────────────────

routerAdd("POST", "/api/trello/import", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord || authRecord.getString("role") !== "admin") {
        throw new ForbiddenError("Admin only")
    }

    var body = $apis.requestInfo(c).data
    var key = body.key || ""
    var token = body.token || ""
    var trelloListId = body.trelloListId || ""
    var pmBoardId = body.pmBoardId || ""
    var pmListId = body.pmListId || ""
    var assignMemberId = body.assignMemberId || ""

    if (!key || !token || !trelloListId || !pmBoardId || !pmListId) {
        throw new BadRequestError("key, token, trelloListId, pmBoardId, pmListId are required")
    }

    var dao = $app.dao()
    var lib = require(__hooks + "/trello_lib.js")

    var cards = lib.trelloGet(
        "/lists/" + trelloListId + "/cards",
        key, token,
        "attachments=true&checklists=all&fields=name,desc,due,labels,pos,cover"
    )

    var pmList = dao.findRecordById("pm_lists", pmListId)
    var cardOrder = []
    try {
        var existing = JSON.parse(pmList.getString("card_order") || "[]")
        if (Array.isArray(existing)) cardOrder = existing
    } catch (e) {}

    var cardsCreated = 0
    var attachmentsUploaded = 0
    var errors = []

    for (var ci = 0; ci < cards.length; ci++) {
        var tc = cards[ci]

        try {
            var checklists = []
            if (tc.checklists && tc.checklists.length > 0) {
                for (var cli = 0; cli < tc.checklists.length; cli++) {
                    var tcl = tc.checklists[cli]
                    var items = []
                    var checkItems = tcl.checkItems || []
                    checkItems.sort(function(a, b) { return (a.pos || 0) - (b.pos || 0) })
                    for (var ii = 0; ii < checkItems.length; ii++) {
                        items.push({
                            id: $security.randomString(15),
                            text: checkItems[ii].name || "",
                            completed: checkItems[ii].state === "complete"
                        })
                    }
                    checklists.push({
                        id: $security.randomString(15),
                        title: tcl.name || "Checklist",
                        items: items
                    })
                }
            }

            var dueDate = ""
            if (tc.due) {
                dueDate = tc.due.substring(0, 10) + " 12:00:00.000Z"
            }

            var description = lib.mdToHtml(tc.desc || "")

            var cardCol = dao.findCollectionByNameOrId("pm_cards")
            var cardRec = new Record(cardCol)
            var cardId = $security.randomString(15)
            cardRec.set("id", cardId)
            cardRec.set("board", pmBoardId)
            cardRec.set("list", pmListId)
            cardRec.set("title", tc.name || "Untitled")
            cardRec.set("description", description)
            cardRec.set("labels", [])
            cardRec.set("due_date", dueDate)
            cardRec.set("start_date", "")
            cardRec.set("dueDateDone", false)
            cardRec.set("due_date_done_at", "")
            cardRec.set("checklists", checklists)
            cardRec.set("show_transactions", false)
            cardRec.set("show_conversation", false)
            cardRec.set("gm_tier", "")
            cardRec.set("is_general_info", false)
            cardRec.set("research_card_type", "")
            cardRec.set("metadata", { trelloCardId: tc.id })
            cardRec.set("members", assignMemberId ? [assignMemberId] : [])
            cardRec.set("is_image_card", false)
            cardRec.set("show_start_date", false)
            cardRec.set("show_label_name", false)
            cardRec.set("tile_badges", [])
            cardRec.set("mirror_of", "")
            cardRec.set("created_by", authRecord.id)
            dao.saveRecord(cardRec)

            cardOrder.push(cardId)
            cardsCreated++

            var coverAttId = (tc.cover && tc.cover.idAttachment) ? tc.cover.idAttachment : null
            var coverPhotoUrl = null
            var coverPhotoId = null

            if (tc.attachments && tc.attachments.length > 0) {
                // Upload cover attachment first so it's the primary photo
                var sortedAtts = tc.attachments.slice()
                if (coverAttId) {
                    sortedAtts.sort(function(a, b) {
                        if (a.id === coverAttId) return -1
                        if (b.id === coverAttId) return 1
                        return 0
                    })
                }

                for (var ai = 0; ai < sortedAtts.length; ai++) {
                    var att = sortedAtts[ai]
                    if (!att.url) continue

                    try {
                        var attUrl = att.url
                        if (!attUrl) continue

                        attUrl = attUrl.replace("https://trello.com/1/", "https://api.trello.com/1/")

                        var fileName = att.name || att.fileName || ("attachment_" + ai)
                        var safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_")
                        var tmpPath = $os.tempDir() + "/trello_" + $security.randomString(10) + "_" + safeFileName

                        $os.cmd(
                            "curl", "-sS", "-L", "-o", tmpPath,
                            "-H", "Authorization: OAuth oauth_consumer_key=\"" + key + "\", oauth_token=\"" + token + "\"",
                            "--max-time", "120",
                            attUrl
                        ).run()

                        var fileBytes = $os.readFile(tmpPath)
                        var bytesLen = fileBytes ? (fileBytes.length || 0) : 0
                        if (bytesLen === 0) {
                            errors.push("Att empty '" + tc.name + "': 0 bytes from " + attUrl.substring(0, 80))
                            try { $os.remove(tmpPath) } catch(ce) {}
                            continue
                        }
                        // Convert HEIC/HEIF to JPEG before uploading
                        var lowerName = safeFileName.toLowerCase()
                        if (lowerName.endsWith(".heic") || lowerName.endsWith(".heif")) {
                            var jpegPath = tmpPath.replace(/\.(heic|heif)$/i, ".jpg")
                            try {
                                $os.cmd("convert", tmpPath, "-auto-orient", "-quality", "90", jpegPath).run()
                                fileBytes = $os.readFile(jpegPath)
                                safeFileName = safeFileName.replace(/\.(heic|heif)$/i, ".jpg")
                                fileName = fileName.replace(/\.(heic|heif)$/i, ".jpg")
                                lowerName = safeFileName.toLowerCase()
                                try { $os.remove(jpegPath) } catch (ce) {}
                            } catch (convErr) {
                                errors.push("HEIC convert failed for '" + tc.name + "': " + convErr)
                            }
                        }

                        var fileObj = $filesystem.fileFromBytes(fileBytes, safeFileName)

                        var attCol = dao.findCollectionByNameOrId("pm_card_attachments")
                        var attRec = new Record(attCol)
                        var form = new RecordUpsertForm($app, attRec)
                        var isImage = lowerName.match(/\.(jpg|jpeg|png|webp|gif|bmp|tiff?)$/)
                        form.loadData({
                            "card": cardId,
                            "user": authRecord.id,
                            "name": fileName,
                            "attachment_type": isImage ? "photo" : "attachment",
                            "tier": "",
                            "gm_project": "",
                            "comment": ""
                        })
                        form.addFiles("file", fileObj)
                        form.submit()
                        attachmentsUploaded++

                        if (att.id === coverAttId && !coverPhotoUrl) {
                            var savedRec = dao.findRecordById("pm_card_attachments", attRec.getId())
                            var savedFile = savedRec.getString("file")
                            if (savedFile) {
                                coverPhotoId = savedRec.getId()
                                coverPhotoUrl = "/api/files/" + attCol.getId() + "/" + savedRec.getId() + "/" + savedFile
                            }
                        }

                        try { $os.remove(tmpPath) } catch(cleanErr) {}
                    } catch (attErr) {
                        errors.push("Attachment error for card '" + tc.name + "': " + (attErr.message || attErr))
                    }
                }
            }

            if (coverPhotoUrl) {
                cardRec.set("metadata", { trelloCardId: tc.id, coverPhotoId: coverPhotoId, coverPhotoUrl: coverPhotoUrl, coverThumbUrl: coverPhotoUrl })
                dao.saveRecord(cardRec)
            }
        } catch (cardErr) {
            errors.push("Card '" + (tc.name || "?") + "': " + (cardErr.message || cardErr))
        }
    }

    pmList.set("card_order", JSON.stringify(cardOrder))
    dao.saveRecord(pmList)

    return c.json(200, {
        cardsCreated: cardsCreated,
        attachmentsUploaded: attachmentsUploaded,
        errors: errors
    })
})

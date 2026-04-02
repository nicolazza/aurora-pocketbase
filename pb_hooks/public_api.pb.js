/// <reference path="../pb_data/types.d.ts" />

// ─── Public API for Map Builder (PocketBase v0.22 hook) ─────────────
// Unauthenticated endpoints for serving card data from public boards.
// Used by the interactive map's generated code on both PM and Tilda.
// ─────────────────────────────────────────────────────────────────────

// GET /api/public/card/:id
// Returns card data (title, description, photos, labels) if the card's board has is_public=true.
routerAdd("GET", "/api/public/card/:id", (c) => {
    c.response().header().set("Access-Control-Allow-Origin", "*")
    c.response().header().set("Access-Control-Allow-Methods", "GET, OPTIONS")
    c.response().header().set("Access-Control-Allow-Headers", "Content-Type")

    var cardId = c.pathParam("id")
    if (!cardId) {
        throw new BadRequestError("Card ID is required")
    }

    var card
    try {
        card = $app.dao().findRecordById("pm_cards", cardId)
    } catch (e) {
        throw new NotFoundError("Card not found")
    }

    var boardId = card.getString("board")
    var board
    try {
        board = $app.dao().findRecordById("pm_boards", boardId)
    } catch (e) {
        throw new NotFoundError("Board not found")
    }

    if (!board.getBool("is_public")) {
        throw new ForbiddenError("This card is not on a public board")
    }

    // Parse bilingual description
    var rawDesc = card.getString("description") || ""
    var descEN = rawDesc
    var descES = rawDesc
    var enMarker = "---EN---"
    var esMarker = "---ES---"

    if (rawDesc.indexOf(enMarker) !== -1 && rawDesc.indexOf(esMarker) !== -1) {
        var enIdx = rawDesc.indexOf(enMarker)
        var esIdx = rawDesc.indexOf(esMarker)
        if (enIdx < esIdx) {
            descEN = rawDesc.substring(enIdx + enMarker.length, esIdx).trim()
            descES = rawDesc.substring(esIdx + esMarker.length).trim()
        } else {
            descES = rawDesc.substring(esIdx + esMarker.length, enIdx).trim()
            descEN = rawDesc.substring(enIdx + enMarker.length).trim()
        }
    } else if (rawDesc.indexOf(enMarker) !== -1) {
        var parts = rawDesc.split(enMarker)
        descEN = parts[1] ? parts[1].trim() : rawDesc
        descES = parts[0] ? parts[0].trim() : rawDesc
    } else if (rawDesc.indexOf(esMarker) !== -1) {
        var parts = rawDesc.split(esMarker)
        descES = parts[1] ? parts[1].trim() : rawDesc
        descEN = parts[0] ? parts[0].trim() : rawDesc
    }

    // Fetch photos (pm_card_attachments where isImage-like)
    var photos = []
    try {
        var attachments = $app.dao().findRecordsByFilter(
            "pm_card_attachments",
            'card = {:cardId} && comment = "" && attachment_type != "other"',
            "-created",
            50,
            0,
            { cardId: cardId }
        )
        for (var i = 0; i < attachments.length; i++) {
            var att = attachments[i]
            var fileName = att.getString("file")
            if (fileName) {
                photos.push({
                    id: att.getId(),
                    name: att.getString("name") || fileName,
                    url: "/api/files/" + att.collection().id + "/" + att.getId() + "/" + fileName,
                    thumb: "/api/files/" + att.collection().id + "/" + att.getId() + "/" + fileName + "?thumb=400x400",
                })
            }
        }
    } catch (e) { /* no attachments */ }

    // Also fetch GM photos if card has gm_tier
    var gmTier = card.getString("gm_tier")
    if (gmTier) {
        try {
            var gmPhotos = $app.dao().findRecordsByFilter(
                "photos",
                'tier = {:tierId}',
                "-created",
                50,
                0,
                { tierId: gmTier }
            )
            for (var i = 0; i < gmPhotos.length; i++) {
                var p = gmPhotos[i]
                var img = p.getString("image")
                if (img) {
                    photos.push({
                        id: p.getId(),
                        name: img,
                        url: "/api/files/" + p.collection().id + "/" + p.getId() + "/" + img,
                        thumb: "/api/files/" + p.collection().id + "/" + p.getId() + "/" + img + "?thumb=400x400",
                    })
                }
            }
        } catch (e) { /* no GM photos */ }
    }

    // Fetch labels
    var labelIds = card.get("labels") || []
    var labels = []
    if (labelIds.length > 0) {
        try {
            var labelRecords = $app.dao().findRecordsByFilter(
                "pm_labels",
                'board = {:boardId}',
                "",
                100,
                0,
                { boardId: boardId }
            )
            for (var i = 0; i < labelRecords.length; i++) {
                var lr = labelRecords[i]
                for (var j = 0; j < labelIds.length; j++) {
                    if (lr.getId() === labelIds[j]) {
                        labels.push({ id: lr.getId(), name: lr.getString("name"), color: lr.getString("color") })
                    }
                }
            }
        } catch (e) { /* no labels */ }
    }

    var metadata = card.get("metadata") || {}

    return c.json(200, {
        id: card.getId(),
        title: card.getString("title"),
        description: rawDesc,
        descriptionEN: descEN,
        descriptionES: descES,
        startDate: card.getString("start_date") || null,
        dueDate: card.getString("due_date") || null,
        dueDateDone: card.getBool("dueDateDone"),
        photos: photos,
        labels: labels,
        metadata: metadata,
        coverPhotoUrl: metadata.coverPhotoUrl || null,
        boardId: boardId,
        boardTitle: board.getString("title"),
    })
})

// GET /api/public/board/:id/cards
// Returns all cards in a public board (used by the builder's card picker for preview).
routerAdd("GET", "/api/public/board/:id/cards", (c) => {
    c.response().header().set("Access-Control-Allow-Origin", "*")
    c.response().header().set("Access-Control-Allow-Methods", "GET, OPTIONS")
    c.response().header().set("Access-Control-Allow-Headers", "Content-Type")

    var boardId = c.pathParam("id")
    if (!boardId) {
        throw new BadRequestError("Board ID is required")
    }

    var board
    try {
        board = $app.dao().findRecordById("pm_boards", boardId)
    } catch (e) {
        throw new NotFoundError("Board not found")
    }

    if (!board.getBool("is_public")) {
        throw new ForbiddenError("This board is not public")
    }

    var lists = []
    try {
        var listRecords = $app.dao().findRecordsByFilter(
            "pm_lists",
            'board = {:boardId} && is_separator = false',
            "",
            100,
            0,
            { boardId: boardId }
        )
        var listOrder = board.get("list_order") || []

        for (var li = 0; li < listRecords.length; li++) {
            var lr = listRecords[li]
            var cardOrder = lr.get("card_order") || []

            var cards = []
            if (cardOrder.length > 0) {
                try {
                    var cardRecords = $app.dao().findRecordsByFilter(
                        "pm_cards",
                        'board = {:boardId} && list = {:listId}',
                        "",
                        500,
                        0,
                        { boardId: boardId, listId: lr.getId() }
                    )
                    var cardMap = {}
                    for (var ci = 0; ci < cardRecords.length; ci++) {
                        cardMap[cardRecords[ci].getId()] = cardRecords[ci]
                    }
                    for (var oi = 0; oi < cardOrder.length; oi++) {
                        var cr = cardMap[cardOrder[oi]]
                        if (cr) {
                            cards.push({
                                id: cr.getId(),
                                title: cr.getString("title"),
                                hasDescription: !!cr.getString("description"),
                            })
                        }
                    }
                } catch (e) { /* no cards */ }
            }

            lists.push({
                id: lr.getId(),
                title: lr.getString("title"),
                cards: cards,
                order: listOrder.indexOf(lr.getId()),
            })
        }

        lists.sort(function(a, b) { return a.order - b.order })
    } catch (e) { /* no lists */ }

    return c.json(200, {
        id: board.getId(),
        title: board.getString("title"),
        lists: lists,
    })
})

// OPTIONS preflight handler for CORS
routerAdd("OPTIONS", "/api/public/*", (c) => {
    c.response().header().set("Access-Control-Allow-Origin", "*")
    c.response().header().set("Access-Control-Allow-Methods", "GET, OPTIONS")
    c.response().header().set("Access-Control-Allow-Headers", "Content-Type")
    return c.noContent(204)
})

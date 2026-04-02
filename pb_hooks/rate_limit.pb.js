/// <reference path="../pb_data/types.d.ts" />

// ─── Rate Limiter + Cleanup (PocketBase v0.22) ──────────────────────
// Uses require() for shared logic (goja hook isolation workaround).
// Auth extraction must be inline in each callback.
// Hooks are registered individually (not looped) due to goja limitations.
// ─────────────────────────────────────────────────────────────────────

// ═══════════════════════════════════════════════════════════════════════
// Rate limit hooks for PM collections (creates)
// ═══════════════════════════════════════════════════════════════════════

onRecordBeforeCreateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var userId = auth.getId()
    var dao = $app.dao()
    var blockErr = lib.checkBlock(dao, userId)
    if (blockErr) throw new ForbiddenError(blockErr)
    var result = lib.checkLimit(dao, userId, "pm_cards")
    if (result && result.blocked) {
        try {
            var col = dao.findCollectionByNameOrId("rate_limit_blocks")
            var rec = new Record(col)
            rec.set("user", userId)
            rec.set("reason", result.reason)
            rec.set("collection", result.collection)
            rec.set("count", result.count)
            dao.saveRecord(rec)
        } catch (x) {}
        throw new ForbiddenError(result.reason)
    }
}, "pm_cards")

onRecordBeforeCreateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var userId = auth.getId()
    var dao = $app.dao()
    var blockErr = lib.checkBlock(dao, userId)
    if (blockErr) throw new ForbiddenError(blockErr)
    var result = lib.checkLimit(dao, userId, "pm_lists")
    if (result && result.blocked) {
        try {
            var col = dao.findCollectionByNameOrId("rate_limit_blocks")
            var rec = new Record(col)
            rec.set("user", userId)
            rec.set("reason", result.reason)
            rec.set("collection", result.collection)
            rec.set("count", result.count)
            dao.saveRecord(rec)
        } catch (x) {}
        throw new ForbiddenError(result.reason)
    }
}, "pm_lists")

onRecordBeforeCreateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var userId = auth.getId()
    var dao = $app.dao()
    var blockErr = lib.checkBlock(dao, userId)
    if (blockErr) throw new ForbiddenError(blockErr)
    var result = lib.checkLimit(dao, userId, "pm_card_comments")
    if (result && result.blocked) {
        try {
            var col = dao.findCollectionByNameOrId("rate_limit_blocks")
            var rec = new Record(col)
            rec.set("user", userId)
            rec.set("reason", result.reason)
            rec.set("collection", result.collection)
            rec.set("count", result.count)
            dao.saveRecord(rec)
        } catch (x) {}
        throw new ForbiddenError(result.reason)
    }
}, "pm_card_comments")

onRecordBeforeCreateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var userId = auth.getId()
    var dao = $app.dao()
    var blockErr = lib.checkBlock(dao, userId)
    if (blockErr) throw new ForbiddenError(blockErr)
    var result = lib.checkLimit(dao, userId, "pm_card_attachments")
    if (result && result.blocked) {
        try {
            var col = dao.findCollectionByNameOrId("rate_limit_blocks")
            var rec = new Record(col)
            rec.set("user", userId)
            rec.set("reason", result.reason)
            rec.set("collection", result.collection)
            rec.set("count", result.count)
            dao.saveRecord(rec)
        } catch (x) {}
        throw new ForbiddenError(result.reason)
    }
}, "pm_card_attachments")

onRecordBeforeCreateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var userId = auth.getId()
    var dao = $app.dao()
    var blockErr = lib.checkBlock(dao, userId)
    if (blockErr) throw new ForbiddenError(blockErr)
    var result = lib.checkLimit(dao, userId, "pm_custom_fields")
    if (result && result.blocked) {
        try {
            var col = dao.findCollectionByNameOrId("rate_limit_blocks")
            var rec = new Record(col)
            rec.set("user", userId)
            rec.set("reason", result.reason)
            rec.set("collection", result.collection)
            rec.set("count", result.count)
            dao.saveRecord(rec)
        } catch (x) {}
        throw new ForbiddenError(result.reason)
    }
}, "pm_custom_fields")

onRecordBeforeCreateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var userId = auth.getId()
    var dao = $app.dao()
    var blockErr = lib.checkBlock(dao, userId)
    if (blockErr) throw new ForbiddenError(blockErr)
    var result = lib.checkLimit(dao, userId, "pm_mindmaps")
    if (result && result.blocked) {
        try {
            var col = dao.findCollectionByNameOrId("rate_limit_blocks")
            var rec = new Record(col)
            rec.set("user", userId)
            rec.set("reason", result.reason)
            rec.set("collection", result.collection)
            rec.set("count", result.count)
            dao.saveRecord(rec)
        } catch (x) {}
        throw new ForbiddenError(result.reason)
    }
}, "pm_mindmaps")

onRecordBeforeCreateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var userId = auth.getId()
    var dao = $app.dao()
    var blockErr = lib.checkBlock(dao, userId)
    if (blockErr) throw new ForbiddenError(blockErr)
    var result = lib.checkLimit(dao, userId, "photos")
    if (result && result.blocked) {
        try {
            var col = dao.findCollectionByNameOrId("rate_limit_blocks")
            var rec = new Record(col)
            rec.set("user", userId)
            rec.set("reason", result.reason)
            rec.set("collection", result.collection)
            rec.set("count", result.count)
            dao.saveRecord(rec)
        } catch (x) {}
        throw new ForbiddenError(result.reason)
    }
}, "photos")

// ═══════════════════════════════════════════════════════════════════════
// Block check on updates (prevent vandalism after being blocked)
// All rate-limited collections checked for active blocks on update
// ═══════════════════════════════════════════════════════════════════════

onRecordBeforeUpdateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var blockErr = lib.checkBlock($app.dao(), auth.getId())
    if (blockErr) throw new ForbiddenError(blockErr)
}, "pm_cards")

onRecordBeforeUpdateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var blockErr = lib.checkBlock($app.dao(), auth.getId())
    if (blockErr) throw new ForbiddenError(blockErr)
}, "pm_lists")

onRecordBeforeUpdateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var blockErr = lib.checkBlock($app.dao(), auth.getId())
    if (blockErr) throw new ForbiddenError(blockErr)
}, "pm_card_comments")

onRecordBeforeUpdateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var blockErr = lib.checkBlock($app.dao(), auth.getId())
    if (blockErr) throw new ForbiddenError(blockErr)
}, "pm_card_attachments")

onRecordBeforeUpdateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var blockErr = lib.checkBlock($app.dao(), auth.getId())
    if (blockErr) throw new ForbiddenError(blockErr)
}, "pm_custom_fields")

onRecordBeforeUpdateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var blockErr = lib.checkBlock($app.dao(), auth.getId())
    if (blockErr) throw new ForbiddenError(blockErr)
}, "pm_mindmaps")

onRecordBeforeUpdateRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth || auth.getString("role") === "admin") return
    var lib = require(__hooks + "/rate_limit_lib.js")
    var blockErr = lib.checkBlock($app.dao(), auth.getId())
    if (blockErr) throw new ForbiddenError(blockErr)
}, "photos")

// ═══════════════════════════════════════════════════════════════════════
// Cleanup endpoint: POST /api/admin/cleanup-user
// ═══════════════════════════════════════════════════════════════════════

routerAdd("POST", "/api/admin/cleanup-user", function(c) {
    var auth = c.get("authRecord")
    if (!auth || auth.getString("role") !== "admin") {
        throw new ForbiddenError("Admin access required")
    }

    var body = $apis.requestInfo(c).data
    var userId = body.userId
    var since = body.since
    var preview = body.preview !== false

    if (!userId) throw new BadRequestError("userId is required")
    if (!since) throw new BadRequestError("since timestamp is required (ISO 8601)")

    // Sanitize inputs to prevent filter injection
    var safeUserId = userId.replace(/'/g, "")
    var safeSince = since.replace(/'/g, "").replace("T", " ")

    var dao = $app.dao()
    var results = {}
    var totalDeleted = 0

    var createdByCollections = ["pm_cards", "pm_lists", "pm_custom_fields", "pm_mindmaps", "photos"]
    for (var i = 0; i < createdByCollections.length; i++) {
        var col = createdByCollections[i]
        try {
            var records = dao.findRecordsByFilter(col, "created_by = '" + safeUserId + "' && created > '" + safeSince + "'", "", 10000, 0)
            results[col] = records.length
            if (!preview) {
                for (var r = 0; r < records.length; r++) {
                    dao.deleteRecord(records[r])
                }
                totalDeleted += records.length
            }
        } catch (err) {
            results[col] = "error: " + err.message
        }
    }

    var userFieldCollections = ["pm_card_comments", "pm_card_attachments"]
    for (var j = 0; j < userFieldCollections.length; j++) {
        var col2 = userFieldCollections[j]
        try {
            var records2 = dao.findRecordsByFilter(col2, "user = '" + safeUserId + "' && created > '" + safeSince + "'", "", 10000, 0)
            results[col2] = records2.length
            if (!preview) {
                for (var r2 = 0; r2 < records2.length; r2++) {
                    dao.deleteRecord(records2[r2])
                }
                totalDeleted += records2.length
            }
        } catch (err2) {
            results[col2] = "error: " + err2.message
        }
    }

    var fmCollections = ["fm_transactions", "fm_labor_logs"]
    for (var k = 0; k < fmCollections.length; k++) {
        var col3 = fmCollections[k]
        try {
            var records3 = dao.findRecordsByFilter(col3, "created_by = '" + safeUserId + "' && created > '" + safeSince + "'", "", 10000, 0)
            results[col3] = records3.length
            if (!preview) {
                for (var r3 = 0; r3 < records3.length; r3++) {
                    dao.deleteRecord(records3[r3])
                }
                totalDeleted += records3.length
            }
        } catch (err3) {
            results[col3] = "error: " + err3.message
        }
    }

    return c.json(200, {
        mode: preview ? "preview" : "execute",
        userId: userId,
        since: since,
        collections: results,
        totalDeleted: preview ? null : totalDeleted
    })
})

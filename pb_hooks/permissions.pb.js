/// <reference path="../pb_data/types.d.ts" />

// ─── Permission Enforcement Hook (PocketBase v0.22) ──────────────────
// Enforces granular per-user permissions for GM and FM collections.
//
// IMPORTANT: PB v0.22 goja runs each hook in an isolated context.
// Top-level functions are NOT accessible inside callbacks.
// Shared logic loaded via require() from permissions_lib.js.
// ─────────────────────────────────────────────────────────────────────

// Helper: extracts role + perms from the hook event (must be inline)
// Then calls lib.check() and throws ForbiddenError if denied.
// This pattern is repeated in every hook because goja isolation
// prevents sharing code any other way.

// ═══════════════════════════════════════════════════════════════════════
// GM (Grant Management) Hooks
// ═══════════════════════════════════════════════════════════════════════

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var type = (e.record.getString("type") || "").toLowerCase()
    var key = type === "scholarship" ? "gm.createScholarship" : "gm.createProjects"
    var err = lib.check(role, perms, key)
    if (err) throw new ForbiddenError(err)
}, "projects")

onRecordBeforeUpdateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.checkAny(role, perms, ["gm.editProjectMeta", "gm.editProjectFull"])
    if (err) throw new ForbiddenError(err)
}, "projects")

onRecordBeforeDeleteRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.check(role, perms, "gm.deleteProjects")
    if (err) throw new ForbiddenError(err)
}, "projects")

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.check(role, perms, "gm.createProjects")
    if (err) throw new ForbiddenError(err)
}, "tiers")

onRecordBeforeUpdateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var newStatus = e.record.getString("status") || ""
    var oldRecord = null
    try { oldRecord = $app.dao().findRecordById("tiers", e.record.getId()) } catch (err) {}
    var oldStatus = oldRecord ? (oldRecord.getString("status") || "") : ""
    var key = "gm.editProjectFull"
    if (newStatus !== oldStatus) {
        if (newStatus === "in_progress") key = "gm.startStep"
        else if (newStatus === "completed") key = "gm.completeStep"
    } else {
        var newAllocMC = e.record.getFloat("allocatedMonetaryCost") || 0
        var oldAllocMC = oldRecord ? (oldRecord.getFloat("allocatedMonetaryCost") || 0) : 0
        var newAllocAmt = e.record.getFloat("allocatedAmount") || 0
        var oldAllocAmt = oldRecord ? (oldRecord.getFloat("allocatedAmount") || 0) : 0
        if (newAllocMC !== oldAllocMC || newAllocAmt !== oldAllocAmt) key = "gm.runAlgorithm"
    }
    var err = lib.check(role, perms, key)
    if (err) throw new ForbiddenError(err)
}, "tiers")

onRecordBeforeDeleteRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.check(role, perms, "gm.deleteProjects")
    if (err) throw new ForbiddenError(err)
}, "tiers")

onRecordBeforeUpdateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.checkAny(role, perms, ["gm.editSettings", "gm.completeStep", "gm.createProjects", "gm.createScholarship"])
    if (err) throw new ForbiddenError(err)
}, "settings")

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.checkAny(role, perms, ["gm.confirmSelections", "gm.startStep", "gm.completeStep", "gm.createScholarship"])
    if (err) throw new ForbiddenError(err)
}, "gm_budget_events")

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.checkAny(role, perms, ["gm.confirmSelections", "gm.startStep", "gm.completeStep", "gm.createScholarship"])
    if (err) throw new ForbiddenError(err)
}, "transactions")

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.check(role, perms, "gm.editSettings")
    if (err) throw new ForbiddenError(err)
}, "categories")

onRecordBeforeUpdateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.check(role, perms, "gm.editSettings")
    if (err) throw new ForbiddenError(err)
}, "categories")

onRecordBeforeDeleteRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.check(role, perms, "gm.editSettings")
    if (err) throw new ForbiddenError(err)
}, "categories")

// ═══════════════════════════════════════════════════════════════════════
// FM (Finance Management) Hooks
// ═══════════════════════════════════════════════════════════════════════

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var wid = String(e.record.get("wallet") || "")
    if (wid) {
        var err = lib.check(role, perms, "fm.tx.create." + wid)
        if (err) throw new ForbiddenError(err)
    }
}, "fm_transactions")

onRecordBeforeUpdateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var wid = String(e.record.get("wallet") || "")
    if (wid) {
        var err = lib.check(role, perms, "fm.tx.edit." + wid)
        if (err) throw new ForbiddenError(err)
    }
}, "fm_transactions")

onRecordBeforeDeleteRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var wid = String(e.record.get("wallet") || "")
    if (wid) {
        var err = lib.check(role, perms, "fm.tx.delete." + wid)
        if (err) throw new ForbiddenError(err)
    }
}, "fm_transactions")

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.check(role, perms, "fm.createWallets")
    if (err) throw new ForbiddenError(err)
}, "fm_wallets")

onRecordBeforeUpdateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var oldRecord = null
    try { oldRecord = $app.dao().findRecordById("fm_wallets", e.record.getId()) } catch (x) {}
    var oldArchived = oldRecord ? oldRecord.getBool("archived") : false
    var newArchived = e.record.getBool("archived")
    var oldName = oldRecord ? (oldRecord.getString("name") || "") : ""
    var newName = e.record.getString("name") || ""
    if (newArchived !== oldArchived) {
        var err = lib.check(role, perms, "fm.archiveWallets")
        if (err) throw new ForbiddenError(err)
    } else if (newName !== oldName) {
        var err = lib.check(role, perms, "fm.editWallets")
        if (err) throw new ForbiddenError(err)
    }
    // Balance-only updates (from transaction create/edit/delete) pass through without permission check
}, "fm_wallets")

onRecordBeforeDeleteRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var err = lib.check(role, perms, "fm.archiveWallets")
    if (err) throw new ForbiddenError(err)
}, "fm_wallets")

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var t = String(e.record.get("type") || "").toLowerCase()
    var key = (t === "community") ? "fm.labor.addCommunity" : "fm.labor.addInkind"
    var err = lib.check(role, perms, key)
    if (err) throw new ForbiddenError(err)
}, "fm_labor_logs")

onRecordBeforeUpdateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var t = String(e.record.get("type") || "").toLowerCase()
    var key = (t === "community") ? "fm.labor.editCommunity" : "fm.labor.editInkind"
    var err = lib.check(role, perms, key)
    if (err) throw new ForbiddenError(err)
}, "fm_labor_logs")

onRecordBeforeDeleteRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var t = String(e.record.get("type") || "").toLowerCase()
    var key = (t === "community") ? "fm.labor.deleteCommunity" : "fm.labor.deleteInkind"
    var err = lib.check(role, perms, key)
    if (err) throw new ForbiddenError(err)
}, "fm_labor_logs")

onRecordBeforeCreateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var wid = String(e.record.get("wallet") || "")
    if (wid) {
        var err = lib.check(role, perms, "fm.categories." + wid)
        if (err) throw new ForbiddenError(err)
    }
}, "fm_wallet_categories")

onRecordBeforeUpdateRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var wid = String(e.record.get("wallet") || "")
    if (wid) {
        var err = lib.check(role, perms, "fm.categories." + wid)
        if (err) throw new ForbiddenError(err)
    }
}, "fm_wallet_categories")

onRecordBeforeDeleteRequest((e) => {
    var lib = require(__hooks + "/permissions_lib.js")
    var auth = e.httpContext.get("authRecord")
    if (!auth) return
    var role = auth.getString("role") || ""
    var perms = {}
    try { perms = JSON.parse(auth.getString("permissions") || "{}") } catch(x) { perms = {} }
    var wid = String(e.record.get("wallet") || "")
    if (wid) {
        var err = lib.check(role, perms, "fm.categories." + wid)
        if (err) throw new ForbiddenError(err)
    }
}, "fm_wallet_categories")

// ═══════════════════════════════════════════════════════════════════════
// PM + Photos: admin-only deletes
// ═══════════════════════════════════════════════════════════════════════

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_boards")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_lists")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_cards")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_labels")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_models")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_card_comments")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_card_attachments")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_threads")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_custom_fields")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "pm_mindmaps")

onRecordBeforeDeleteRequest(function(e) {
    var auth = e.httpContext.get("authRecord")
    if (!auth) throw new UnauthorizedError("Authentication required")
    if ((auth.getString("role") || "") !== "admin") throw new ForbiddenError("Only admins can delete")
}, "photos")

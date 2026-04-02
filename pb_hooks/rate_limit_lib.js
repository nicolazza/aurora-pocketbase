// Rate limit shared logic -- loaded via require() from hook handlers.
// Returns error strings (not throws) since ForbiddenError is only
// available in the hook callback context.

var HOURLY_LIMITS = {
    "pm_cards": 15,
    "pm_lists": 10,
    "pm_card_comments": 30,
    "pm_card_attachments": 10,
    "pm_custom_fields": 30,
    "pm_mindmaps": 10,
    "photos": 30
}
var DAILY_LIMITS = {
    "pm_cards": 50,
    "pm_lists": 30,
    "pm_card_comments": 100,
    "pm_card_attachments": 30,
    "pm_custom_fields": 80,
    "pm_mindmaps": 30,
    "photos": 80
}
var GLOBAL_HOURLY = 90
var GLOBAL_DAILY = 250
var CREATED_BY_COLS = ["pm_cards", "pm_lists", "pm_custom_fields", "pm_mindmaps", "photos"]
var USER_FIELD_COLS = ["pm_card_comments", "pm_card_attachments"]

function countRecords(dao, collectionName, userId, since, max) {
    var userField = USER_FIELD_COLS.indexOf(collectionName) >= 0 ? "user" : "created_by"
    try {
        var records = dao.findRecordsByFilter(
            collectionName,
            userField + " = '" + userId + "' && created > '" + since + "'",
            "", max + 1, 0
        )
        return records.length
    } catch (err) {
        return 0
    }
}

function countGlobal(dao, userId, since, max) {
    var total = 0
    for (var i = 0; i < CREATED_BY_COLS.length; i++) {
        total += countRecords(dao, CREATED_BY_COLS[i], userId, since, max - total)
        if (total >= max) return total
    }
    for (var j = 0; j < USER_FIELD_COLS.length; j++) {
        total += countRecords(dao, USER_FIELD_COLS[j], userId, since, max - total)
        if (total >= max) return total
    }
    return total
}

module.exports = {
    checkBlock: function(dao, userId) {
        try {
            var block = dao.findFirstRecordByFilter("rate_limit_blocks", "user = '" + userId + "'")
            if (block) return "You are temporarily blocked: " + (block.getString("reason") || "rate limit exceeded")
        } catch (err) {}
        return null
    },

    checkLimit: function(dao, userId, collectionName) {
        var oneHourAgo = new Date(Date.now() - 3600000).toISOString().replace("T", " ")
        var oneDayAgo = new Date(Date.now() - 86400000).toISOString().replace("T", " ")

        // Per-collection hourly check
        var hourlyLimit = HOURLY_LIMITS[collectionName] || 30
        var hourlyCount = countRecords(dao, collectionName, userId, oneHourAgo, hourlyLimit)
        if (hourlyCount >= hourlyLimit) {
            return {
                blocked: true,
                reason: "Hourly limit exceeded: " + hourlyCount + " " + collectionName + " creates in 1 hour (limit: " + hourlyLimit + ")",
                collection: collectionName,
                count: hourlyCount
            }
        }

        // Per-collection daily check
        var dailyLimit = DAILY_LIMITS[collectionName] || 100
        var dailyCount = countRecords(dao, collectionName, userId, oneDayAgo, dailyLimit)
        if (dailyCount >= dailyLimit) {
            return {
                blocked: true,
                reason: "Daily limit exceeded: " + dailyCount + " " + collectionName + " creates in 24 hours (limit: " + dailyLimit + ")",
                collection: collectionName,
                count: dailyCount
            }
        }

        // Global hourly check
        var globalHourly = countGlobal(dao, userId, oneHourAgo, GLOBAL_HOURLY)
        if (globalHourly >= GLOBAL_HOURLY) {
            return {
                blocked: true,
                reason: "Global hourly limit exceeded: " + globalHourly + " total creates in 1 hour (limit: " + GLOBAL_HOURLY + ")",
                collection: "global",
                count: globalHourly
            }
        }

        // Global daily check
        var globalDaily = countGlobal(dao, userId, oneDayAgo, GLOBAL_DAILY)
        if (globalDaily >= GLOBAL_DAILY) {
            return {
                blocked: true,
                reason: "Global daily limit exceeded: " + globalDaily + " total creates in 24 hours (limit: " + GLOBAL_DAILY + ")",
                collection: "global",
                count: globalDaily
            }
        }

        return null
    }
}

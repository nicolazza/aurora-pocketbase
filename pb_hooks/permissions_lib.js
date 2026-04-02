// Shared permission helpers - loaded via require() from hook handlers.
// Cannot throw PB errors (ForbiddenError etc) from here since those
// are only available in the hook context. Returns result instead.

module.exports = {
    check: function(role, perms, permKey) {
        if (role === "admin") return null
        if (role !== "staff") return "Insufficient role"
        if (!perms || perms[permKey] !== true) return "Permission denied: " + permKey
        return null
    },
    checkAny: function(role, perms, permKeys) {
        if (role === "admin") return null
        if (role !== "staff") return "Insufficient role"
        for (var i = 0; i < permKeys.length; i++) {
            if (perms && perms[permKeys[i]] === true) return null
        }
        return "Permission denied: " + permKeys.join(" or ")
    }
}

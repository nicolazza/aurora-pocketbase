// Shared WhatsApp/Whapi helpers for PB hooks (goja isolation workaround)

function getWhapiConfig() {
    var records = $app.dao().findRecordsByFilter("pm_settings", "1=1", "", 1, 0)
    if (!records || records.length === 0) return null
    var rec = records[0]
    var token = "" + (rec.get("whapi_api_token") || "")
    var userId = "" + (rec.get("whatsapp_user_id") || "")
    if (!token) return null
    return { token: token, systemUserId: userId }
}

function whapiRequest(token, method, path, body) {
    var opts = {
        url: "https://gate.whapi.cloud" + path,
        method: method,
        headers: {
            "content-type": "application/json",
            "authorization": "Bearer " + token
        },
        timeout: 30
    }
    if (body) {
        opts.body = JSON.stringify(body)
    }
    var res = $http.send(opts)
    if (res.statusCode < 200 || res.statusCode >= 300) {
        var errBody = ""
        try { errBody = JSON.stringify(res.json || {}) } catch(e) { errBody = res.raw || "" }
        $app.logger().error("Whapi request failed", "path", path, "status", "" + res.statusCode, "body", errBody)
        throw new BadRequestError("Whapi " + method + " " + path + " failed: HTTP " + res.statusCode + " " + errBody.substring(0, 200))
    }
    return res.json
}

function stripHtml(html) {
    if (!html) return ""
    var text = ("" + html)
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>/gi, "\n")
        .replace(/<\/div>/gi, "\n")
        .replace(/<strong>(.*?)<\/strong>/gi, "*$1*")
        .replace(/<b>(.*?)<\/b>/gi, "*$1*")
        .replace(/<em>(.*?)<\/em>/gi, "_$1_")
        .replace(/<i>(.*?)<\/i>/gi, "_$1_")
        .replace(/<[^>]*>/g, "")
        .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
        .replace(/\n{3,}/g, "\n\n")
    return text.replace(/^\s+|\s+$/g, "")
}

module.exports = {
    getWhapiConfig: getWhapiConfig,
    whapiRequest: whapiRequest,
    stripHtml: stripHtml
}

var TRELLO_BASE = "https://api.trello.com/1"

function trelloGet(path, key, token, extraParams) {
    var url = TRELLO_BASE + path + "?key=" + key + "&token=" + token
    if (extraParams) url += "&" + extraParams
    var res
    try {
        res = $http.send({ url: url, method: "GET", headers: { "accept": "application/json" }, timeout: 30 })
    } catch (httpErr) {
        throw new BadRequestError("Trello HTTP error: " + (httpErr.message || httpErr))
    }
    if (res.statusCode !== 200) {
        var body = ""
        try { body = JSON.stringify(res.json) } catch(e) { body = res.raw || "" }
        throw new BadRequestError("Trello API " + res.statusCode + ": " + body)
    }
    return res.json
}

function mdToHtml(md) {
    if (!md) return ""
    var html = md
    // escape HTML
    html = html.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    // bold
    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    html = html.replace(/__(.+?)__/g, "<strong>$1</strong>")
    // italic
    html = html.replace(/\*(.+?)\*/g, "<em>$1</em>")
    html = html.replace(/_(.+?)_/g, "<em>$1</em>")
    // strikethrough
    html = html.replace(/~~(.+?)~~/g, "<s>$1</s>")
    // inline code
    html = html.replace(/`(.+?)`/g, "<code>$1</code>")
    // links
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    // headings
    html = html.replace(/^### (.+)$/gm, "<h3>$1</h3>")
    html = html.replace(/^## (.+)$/gm, "<h2>$1</h2>")
    html = html.replace(/^# (.+)$/gm, "<h1>$1</h1>")
    // unordered lists
    html = html.replace(/^[*-] (.+)$/gm, "<li>$1</li>")
    // checkboxes
    html = html.replace(/^- \[x\] (.+)$/gm, "<li>✅ $1</li>")
    html = html.replace(/^- \[ \] (.+)$/gm, "<li>☐ $1</li>")
    // wrap consecutive <li> in <ul>
    html = html.replace(/((?:<li>.*<\/li>\n?)+)/g, "<ul>$1</ul>")
    // paragraphs: split by double newlines
    var parts = html.split(/\n\n+/)
    var result = []
    for (var i = 0; i < parts.length; i++) {
        var p = parts[i].replace(/^\s+|\s+$/g, "")
        if (!p) continue
        if (p.indexOf("<h") === 0 || p.indexOf("<ul") === 0) {
            result.push(p)
        } else {
            result.push("<p>" + p.replace(/\n/g, "<br>") + "</p>")
        }
    }
    return result.join("")
}

module.exports = {
    trelloGet: trelloGet,
    mdToHtml: mdToHtml
}

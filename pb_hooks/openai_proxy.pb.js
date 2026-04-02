/// <reference path="../pb_data/types.d.ts" />

// ─── OpenAI Proxy (PocketBase hook) ──────────────────────────────────
// POST /api/openai-proxy
//   Auth: required (must be authenticated)
//   Body: { messages: [...], temperature?, max_tokens?, response_format? }
//   Returns: { reply: string }
//
// Keeps the OpenAI API key server-side. Clients send prompts here
// instead of calling api.openai.com directly.
// ─────────────────────────────────────────────────────────────────────

routerAdd("POST", "/api/openai-proxy", (c) => {

    // 1. Require authentication
    var authRecord = c.get("authRecord")
    if (!authRecord) {
        throw new UnauthorizedError("Authentication required")
    }

    // 2. Parse request body
    var body = $apis.requestInfo(c).data
    var messages = body.messages

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
        throw new BadRequestError("messages array is required")
    }

    // 3. Read OpenAI key from settings
    var apiKey = ""
    try {
        var settingsRecords = $app.dao().findRecordsByFilter("settings", "1=1", "", 1, 0)
        if (settingsRecords.length > 0) {
            apiKey = "" + (settingsRecords[0].get("openai_api_key") || "")
        }
    } catch (err) {
        $app.logger().error("OpenAI proxy: failed to read settings", "error", "" + err)
    }

    if (!apiKey) {
        throw new BadRequestError("OpenAI API key not configured. Ask an administrator to set it in Settings.")
    }

    // 4. Sanitize messages
    var sanitized = []
    for (var i = 0; i < messages.length; i++) {
        var m = messages[i]
        if (m.role === "system" || m.role === "user" || m.role === "assistant") {
            sanitized.push({ role: m.role, content: "" + (m.content || "") })
        }
    }

    // 5. Build OpenAI request
    var openaiBody = {
        model: body.model || "gpt-4o-mini",
        messages: sanitized,
        temperature: typeof body.temperature === "number" ? body.temperature : 0.4,
        max_tokens: typeof body.max_tokens === "number" ? body.max_tokens : 4000
    }
    if (body.response_format) {
        openaiBody.response_format = body.response_format
    }

    // 6. Call OpenAI
    var res = $http.send({
        url: "https://api.openai.com/v1/chat/completions",
        method: "POST",
        headers: {
            "content-type": "application/json",
            "authorization": "Bearer " + apiKey
        },
        body: JSON.stringify(openaiBody),
        timeout: 120
    })

    if (res.statusCode !== 200) {
        $app.logger().error(
            "OpenAI proxy: API error",
            "status", "" + res.statusCode,
            "body", JSON.stringify(res.json || {})
        )
        throw new BadRequestError("OpenAI API returned an error. Please try again.")
    }

    var data = res.json
    var reply = ""
    if (data && data.choices && data.choices.length > 0) {
        reply = data.choices[0].message.content || ""
    }

    return c.json(200, { reply: reply })
})

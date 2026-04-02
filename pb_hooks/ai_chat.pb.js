/// <reference path="../pb_data/types.d.ts" />

// ─── AI Chat Proxy (PocketBase v0.22 hook) ──────────────────────────────
// POST /api/aurora/chat
//   Body: { messages: [{ role: "user"|"assistant", content: string }] }
//   Auth: optional — logged-in users get no rate limit; guests are rate-limited
//   Returns: { reply: string }
// ─────────────────────────────────────────────────────────────────────────

routerAdd("POST", "/api/aurora/chat", (c) => {

    // ── Rate limiter (in-memory, resets on PB restart) ──────
    var guestLimits = $app.dao().findRecordsByFilter  // just to keep var in scope — overwritten below
    guestLimits = {}
    var GUEST_MAX = 20
    var GUEST_WINDOW = 3600000

    // ── System prompt (read from DB, fallback to default) ──
    var SYSTEM_PROMPT = "You are the AI support assistant for this platform. Please configure the AI system prompt in the settings collection."

    // 1. Parse request body
    var body = $apis.requestInfo(c).data
    var messages = body.messages

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
        throw new BadRequestError("messages array is required")
    }

    // Limit conversation length to avoid excessive token usage
    var MAX_MESSAGES = 40
    var trimmedMessages = messages.length > MAX_MESSAGES
        ? messages.slice(messages.length - MAX_MESSAGES)
        : messages

    // 2. Check auth vs guest rate limit
    var authRecord = c.get("authRecord")
    if (!authRecord) {
        var ip = c.realIP()
        var now = Date.now()
        var entry = guestLimits[ip]
        if (!entry || now > entry.resetAt) {
            guestLimits[ip] = { count: 1, resetAt: now + GUEST_WINDOW }
        } else {
            entry.count++
            if (entry.count > GUEST_MAX) {
                throw new TooManyRequestsError(
                    "Rate limit exceeded. Please wait before sending more messages."
                )
            }
        }
    }

    // 3. Fetch OpenAI API key + system prompt from the settings collection
    var apiKey = ""
    try {
        var settingsRecords = $app.dao().findRecordsByFilter(
            "settings", "1=1", "", 1, 0
        )
        if (settingsRecords.length > 0) {
            apiKey = "" + (settingsRecords[0].get("openai_api_key") || "")
            var dbPrompt = "" + (settingsRecords[0].get("ai_system_prompt") || "")
            if (dbPrompt) {
                SYSTEM_PROMPT = dbPrompt
            }
        }
    } catch (err) {
        $app.logger().error("AI Chat: failed to read settings", "error", "" + err)
    }

    if (!apiKey) {
        throw new BadRequestError(
            "AI assistant is not configured. Please ask an administrator to set the OpenAI API key in Settings."
        )
    }

    // 4. Build OpenAI messages array (system prompt + user conversation)
    var openaiMessages = [
        { role: "system", content: SYSTEM_PROMPT }
    ]
    for (var i = 0; i < trimmedMessages.length; i++) {
        var m = trimmedMessages[i]
        if (m.role === "user" || m.role === "assistant") {
            openaiMessages.push({ role: m.role, content: "" + (m.content || "") })
        }
    }

    // 5. Call OpenAI API
    var aiReply = ""
    var res = $http.send({
        url:     "https://api.openai.com/v1/chat/completions",
        method:  "POST",
        headers: {
            "content-type":  "application/json",
            "authorization": "Bearer " + apiKey
        },
        body: JSON.stringify({
            model:       "gpt-4o-mini",
            temperature: 0.4,
            max_tokens:  4000,
            messages:    openaiMessages
        }),
        timeout: 60
    })

    if (res.statusCode !== 200) {
        $app.logger().error(
            "AI Chat: OpenAI API error",
            "status", "" + res.statusCode,
            "body", JSON.stringify(res.json || {})
        )
        throw new BadRequestError(
            "AI service returned an error. Please try again later."
        )
    }

    var data = res.json
    if (data && data.choices && data.choices.length > 0) {
        aiReply = data.choices[0].message.content || ""
    }

    // 6. Return the reply
    return c.json(200, { reply: aiReply })
})
